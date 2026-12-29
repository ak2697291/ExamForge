import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import '../src/env.mjs';
import { loadExamConfig, getQuestionsDir, loadTopicTheory } from '../src/configLoader.mjs';
import { generateQuestionsBatch, verifyQuestionsBatch } from '../src/aiClient.mjs';

const examId = process.argv[2] || 'up-tgt-commerce';
const concurrency = Number(process.argv[3] || 6);
const targetMultiplier = Number(process.argv[4] || 1); // 1 = full targetBankSize (~2860 Qs)

function normalizeStem(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenize(text) {
  const stop = new Set([
    'the', 'is', 'of', 'in', 'to', 'a', 'an', 'and', 'or', 'for', 'with', 'which', 'following',
    'what', 'are', 'be', 'by', 'on', 'as', 'at', 'from', 'that', 'this', 'under', 'consider', 'statements'
  ]);
  return new Set(
    normalizeStem(text)
      .split(' ')
      .filter((w) => w.length > 2 && !stop.has(w))
  );
}

function jaccard(setA, setB) {
  if (!setA.size || !setB.size) return 0;
  let inter = 0;
  for (const w of setA) if (setB.has(w)) inter++;
  return inter / (setA.size + setB.size - inter);
}

function makeQuestionId(examId, topicId, stem) {
  const hash = crypto.createHash('sha1').update(`${examId}|${topicId}|${normalizeStem(stem)}`).digest('hex').slice(0, 12);
  return `${examId}_${topicId}_${hash}`;
}

function loadSubjectFile(filePath, subject) {
  if (!fs.existsSync(filePath)) {
    return {
      subjectId: subject.id,
      subjectName: subject.name,
      questions: [],
      stats: { totalGenerated: 0, totalVerified: 0, totalRejected: 0, totalDupes: 0 },
    };
  }
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function saveSubjectFileAtomic(filePath, data) {
  const tmp = `${filePath}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, filePath);
}

// Per-subject write lock to safely save from concurrent topic workers
const subjectLocks = new Map();
async function withSubjectLock(subjectId, fn) {
  const prev = subjectLocks.get(subjectId) || Promise.resolve();
  let release;
  const next = new Promise((r) => (release = r));
  subjectLocks.set(subjectId, prev.then(() => next));
  await prev;
  try {
    return await fn();
  } finally {
    release();
  }
}

async function runPool(items, limit, worker) {
  let idx = 0;
  async function next() {
    while (idx < items.length) {
      const i = idx++;
      await worker(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, next));
}

async function main() {
  const examCfg = loadExamConfig(examId);
  const outDir = getQuestionsDir(examId);
  fs.mkdirSync(outDir, { recursive: true });

  // Build per-topic targets proportional to exam blueprint quota
  const tasks = [];
  for (const sec of examCfg.sections) {
    for (const sub of sec.subjects) {
      const subjectTarget = Math.round(sub.targetBankSize * targetMultiplier);
      const totalQuota = sub.topics.reduce((a, t) => a + t.quota, 0);
      for (const topic of sub.topics) {
        const topicTarget = Math.max(15, Math.round((topic.quota / totalQuota) * subjectTarget));
        tasks.push({ sec, sub, topic, topicTarget });
      }
    }
  }

  console.log(
    `[Questions] Generating & blind-verifying balanced bank for ${examId}: ${tasks.length} topics, target ~${tasks.reduce(
      (a, t) => a + t.topicTarget,
      0
    )} verified MCQs (concurrency=${concurrency})...`
  );

  let completedTopics = 0;
  const startTime = Date.now();

  await runPool(tasks, concurrency, async ({ sec, sub, topic, topicTarget }) => {
    const filePath = path.join(outDir, `${sub.id}.json`);
    const theoryCtx = loadTopicTheory(examId, sub.id, topic.id);

    let attempts = 0;
    const maxAttempts = 12;

    while (attempts < maxAttempts) {
      // Read current count for this topic
      const snapshot = await withSubjectLock(sub.id, () => {
        const doc = loadSubjectFile(filePath, sub);
        const topicQs = doc.questions.filter((q) => q.topicId === topic.id);
        return {
          count: topicQs.length,
          stems: topicQs.map((q) => q.questionEn),
          tokenSets: topicQs.map((q) => tokenize(q.questionEn)),
          normSet: new Set(topicQs.map((q) => normalizeStem(q.questionEn))),
        };
      });

      if (snapshot.count >= topicTarget) {
        break;
      }

      attempts++;
      const remaining = topicTarget - snapshot.count;
      // Request slightly more to account for blind-verification filtering
      const batchSize = Math.min(20, Math.max(10, Math.ceil(remaining * 1.25)));
      const diffMix = {
        easy: Math.max(2, Math.round(batchSize * 0.25)),
        medium: Math.max(4, Math.round(batchSize * 0.5)),
        hard: Math.max(2, batchSize - Math.round(batchSize * 0.75)),
      };

      try {
        const generated = await generateQuestionsBatch({
          examCfg,
          section: sec,
          subject: sub,
          topic,
          count: batchSize,
          theoryContext: theoryCtx,
          existingStems: snapshot.stems,
          difficultyMix: diffMix,
          sourceTag: 'ai_verified_bank',
        });

        // Pre-deduplicate before sending to blind verifier
        const freshCandidates = [];
        let dupes = 0;
        const localTokenSets = [...snapshot.tokenSets];
        const localNorms = new Set(snapshot.normSet);

        for (const q of generated) {
          const norm = normalizeStem(q.questionEn);
          if (localNorms.has(norm)) {
            dupes++;
            continue;
          }
          const tset = tokenize(q.questionEn);
          let isNearDupe = false;
          for (const existingSet of localTokenSets) {
            if (jaccard(tset, existingSet) > 0.72) {
              isNearDupe = true;
              break;
            }
          }
          if (isNearDupe) {
            dupes++;
            continue;
          }
          localNorms.add(norm);
          localTokenSets.push(tset);
          freshCandidates.push(q);
        }

        // Independent blind verification pass (only high-confidence agreements survive!)
        const verdicts = await verifyQuestionsBatch(freshCandidates);
        const passed = verdicts.filter((v) => v.passed).map((v) => ({
          ...v.question,
          id: makeQuestionId(examId, topic.id, v.question.questionEn),
          createdAt: new Date().toISOString(),
        }));
        const rejected = verdicts.length - passed.length;

        const newTotal = await withSubjectLock(sub.id, () => {
          const doc = loadSubjectFile(filePath, sub);
          const existingIds = new Set(doc.questions.map((q) => q.id));
          let added = 0;
          for (const q of passed) {
            if (!existingIds.has(q.id)) {
              doc.questions.push(q);
              existingIds.add(q.id);
              added++;
            }
          }
          doc.stats = doc.stats || { totalGenerated: 0, totalVerified: 0, totalRejected: 0, totalDupes: 0 };
          doc.stats.totalGenerated += generated.length;
          doc.stats.totalVerified += added;
          doc.stats.totalRejected += rejected;
          doc.stats.totalDupes += dupes;
          doc.updatedAt = new Date().toISOString();
          saveSubjectFileAtomic(filePath, doc);
          return doc.questions.filter((q) => q.topicId === topic.id).length;
        });

        console.log(
          `  [${sub.id}/${topic.id}] batch#${attempts}: gen=${generated.length} pass=${passed.length} rej=${rejected} dup=${dupes} -> ${newTotal}/${topicTarget}`
        );

        if (newTotal >= topicTarget) break;
      } catch (err) {
        console.error(`  [ERR ${sub.id}/${topic.id} batch#${attempts}]:`, err.message);
      }
    }

    completedTopics++;
    if (completedTopics % 5 === 0 || completedTopics === tasks.length) {
      const elapsed = ((Date.now() - startTime) / 1000).toFixed(0);
      console.log(`=== Progress: ${completedTopics}/${tasks.length} topics done (${elapsed}s) ===`);
    }
  });

  console.log('[Questions] Generation & blind verification complete!');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
