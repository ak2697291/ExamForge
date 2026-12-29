import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { loadExamConfig, loadTopicTheory, getQuestionsDir } from './configLoader.mjs';
import { getDb, upsertQuestions, rowToQuestion, runInTransaction } from './db.mjs';
import { generateQuestionsBatch, verifyQuestionsBatch, isAIConfigured } from './aiClient.mjs';
import {
  syncPaperToSupabase,
  syncCustomQuestionsToSupabase,
  deletePaperFromSupabase,
} from './supabaseStore.mjs';

function shuffle(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function makeQuestionId(examId, topicId, stem) {
  const norm = String(stem || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
  const hash = crypto.createHash('sha1').update(`${examId}|${topicId}|${norm}`).digest('hex').slice(0, 12);
  return `${examId}_${topicId}_${hash}`;
}

function appendToSubjectJson(examId, subjectId, subjectName, newQuestions) {
  if (!newQuestions.length) return;
  try {
    const dir = getQuestionsDir(examId);
    fs.mkdirSync(dir, { recursive: true });
    const filePath = path.join(dir, `${subjectId}.json`);
    let doc = { subjectId, subjectName, questions: [], stats: { totalGenerated: 0, totalVerified: 0 } };
    if (fs.existsSync(filePath)) {
      doc = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    }
    const existingIds = new Set((doc.questions || []).map((q) => q.id));
    for (const q of newQuestions) {
      if (!existingIds.has(q.id)) {
        doc.questions.push(q);
        existingIds.add(q.id);
      }
    }
    doc.updatedAt = new Date().toISOString();
    fs.writeFileSync(filePath, JSON.stringify(doc, null, 2));
  } catch {
    // non-fatal disk sync
  }
}

/**
 * Generates & blind-verifies fresh questions for a specific topic using GPT-5
 * grounded in saved theory files + existing stems from DB/papers.
 */
export async function generateAndVerifyForTopic({
  examCfg,
  section,
  subject,
  topic,
  neededCount,
  existingStems = [],
}) {
  if (!isAIConfigured()) return [];
  const theoryCtx = loadTopicTheory(examCfg.id, subject.id, topic.id);
  const requestCount = Math.min(18, Math.max(neededCount + 2, Math.ceil(neededCount * 1.4)));

  const generated = await generateQuestionsBatch({
    examCfg,
    section,
    subject,
    topic,
    count: requestCount,
    theoryContext: theoryCtx,
    existingStems,
    difficultyMix: {
      easy: Math.max(1, Math.round(requestCount * 0.25)),
      medium: Math.max(2, Math.round(requestCount * 0.5)),
      hard: Math.max(1, requestCount - Math.round(requestCount * 0.75)),
    },
    sourceTag: 'ai_live_generated',
  });

  if (!generated.length) return [];

  // Blind verification pass: ONLY include questions where blind GPT-5 solver agrees with high confidence
  const verdicts = await verifyQuestionsBatch(generated);
  const verified = verdicts
    .filter((v) => v.passed)
    .map((v) => ({
      ...v.question,
      id: makeQuestionId(examCfg.id, topic.id, v.question.questionEn),
      createdAt: new Date().toISOString(),
    }));

  if (verified.length) {
    upsertQuestions(verified);
    appendToSubjectJson(examCfg.id, subject.id, subject.name, verified);
    syncCustomQuestionsToSupabase(verified).catch(() => {});
  }
  return verified;
}

/**
 * Select balanced questions from candidates matching difficulty diversity & lowest times_served.
 */
function pickBalancedCandidates(rows, quota, difficultyPref = 'balanced') {
  if (!rows.length || quota <= 0) return [];
  // Sort primarily by times_served ASC, with random tie-break inside each served tier
  const byTier = new Map();
  for (const r of rows) {
    const tier = r.times_served || 0;
    if (!byTier.has(tier)) byTier.set(tier, []);
    byTier.get(tier).push(r);
  }
  const ordered = [];
  for (const tier of [...byTier.keys()].sort((a, b) => a - b)) {
    ordered.push(...shuffle(byTier.get(tier)));
  }

  if (difficultyPref !== 'balanced') {
    const preferred = ordered.filter((r) => r.difficulty === difficultyPref);
    const others = ordered.filter((r) => r.difficulty !== difficultyPref);
    return [...preferred, ...others].slice(0, quota);
  }

  // Aim for balanced difficulty across easy/medium/hard
  const buckets = {
    easy: ordered.filter((r) => r.difficulty === 'easy'),
    medium: ordered.filter((r) => r.difficulty === 'medium'),
    hard: ordered.filter((r) => r.difficulty === 'hard'),
  };
  const targets = {
    medium: Math.ceil(quota * 0.5),
    easy: Math.floor(quota * 0.25),
    hard: Math.max(0, quota - Math.ceil(quota * 0.5) - Math.floor(quota * 0.25)),
  };

  const picked = [];
  const pickedIds = new Set();
  for (const diff of ['medium', 'easy', 'hard']) {
    for (const row of buckets[diff]) {
      if (picked.length >= quota) break;
      if (picked.filter((p) => p.difficulty === diff).length >= targets[diff]) break;
      if (!pickedIds.has(row.id)) {
        picked.push(row);
        pickedIds.add(row.id);
      }
    }
  }
  for (const row of ordered) {
    if (picked.length >= quota) break;
    if (!pickedIds.has(row.id)) {
      picked.push(row);
      pickedIds.add(row.id);
    }
  }
  return picked;
}

/**
 * Determine weak topics from past submitted attempts for weak_topic_drill mode.
 */
export function getWeakTopicsForExam(examId, limit = 10) {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT q.topic_id, q.subject_id, q.section_id,
              COUNT(*) AS total,
              SUM(CASE WHEN aa.is_correct = 1 THEN 1 ELSE 0 END) AS correct,
              SUM(CASE WHEN aa.is_correct = 0 THEN 1 ELSE 0 END) AS wrong,
              SUM(CASE WHEN aa.selected_option IS NULL THEN 1 ELSE 0 END) AS unattempted,
              SUM(CASE WHEN aa.confidence_tag = 'confident' AND aa.is_correct = 0 THEN 1 ELSE 0 END) AS confident_wrong,
              SUM(CASE WHEN aa.confidence_tag = 'guess' AND aa.selected_option IS NOT NULL THEN 1 ELSE 0 END) AS guesses
       FROM attempt_answers aa
       JOIN attempts a ON a.id = aa.attempt_id
       JOIN questions q ON q.id = aa.question_id
       WHERE a.exam_id = ? AND a.status = 'submitted'
       GROUP BY q.topic_id, q.subject_id, q.section_id`
    )
    .all(examId);

  if (!rows.length) return [];

  const scored = rows.map((r) => {
    const accuracy = r.total > 0 ? r.correct / r.total : 0;
    const misconceptionRate = r.total > 0 ? r.confident_wrong / r.total : 0;
    const guessRate = r.total > 0 ? r.guesses / r.total : 0;
    const priority = (1 - accuracy) * 60 + misconceptionRate * 30 + guessRate * 10;
    return { ...r, priority };
  });

  scored.sort((a, b) => b.priority - a.priority);
  return scored.slice(0, limit);
}

/**
 * Build topic quota plan based on requested mode.
 */
function buildTopicPlan(examCfg, options) {
  const {
    mode = 'full_mock',
    subjectIds = [],
    topicIds = [],
    questionCount = examCfg.examPattern.totalQuestions,
  } = options;

  const plan = []; // [{ section, subject, topic, quota }]

  if (mode === 'full_mock' || mode === 'hybrid_ai' || mode === 'fresh_ai') {
    const targetTotal =
      mode === 'fresh_ai' ? Math.min(questionCount || 30, examCfg.examPattern.totalQuestions) : examCfg.examPattern.totalQuestions;
    const fullTotal = examCfg.examPattern.totalQuestions;

    if (targetTotal === fullTotal) {
      for (const sec of examCfg.sections) {
        for (const sub of sec.subjects) {
          for (const topic of sub.topics) {
            plan.push({ section: sec, subject: sub, topic, quota: topic.quota });
          }
        }
      }
      return plan;
    }

    // Proportional scaling when generating a shorter fresh_ai paper (e.g., 30 or 60 Qs)
    const allTopics = [];
    for (const sec of examCfg.sections) {
      for (const sub of sec.subjects) {
        for (const topic of sub.topics) {
          allTopics.push({ section: sec, subject: sub, topic, weight: topic.quota / fullTotal });
        }
      }
    }
    // Distribute targetTotal evenly across subjects/topics
    const shuffled = shuffle(allTopics);
    let assigned = 0;
    const map = new Map();
    // First give 1 to distinct subjects proportional to their share
    for (const sec of examCfg.sections) {
      const secShare = Math.max(1, Math.round((sec.questionCount / fullTotal) * targetTotal));
      let secAssigned = 0;
      for (const sub of sec.subjects) {
        const subShare = Math.max(1, Math.round((sub.questionCount / sec.questionCount) * secShare));
        const subTopics = shuffle(sub.topics);
        for (let i = 0; i < subShare && assigned < targetTotal && secAssigned < secShare; i++) {
          const t = subTopics[i % subTopics.length];
          const key = t.id;
          if (!map.has(key)) map.set(key, { section: sec, subject: sub, topic: t, quota: 0 });
          map.get(key).quota++;
          assigned++;
          secAssigned++;
        }
      }
    }
    let k = 0;
    while (assigned < targetTotal && k < shuffled.length * 2) {
      const item = shuffled[k++ % shuffled.length];
      if (!map.has(item.topic.id)) map.set(item.topic.id, { section: item.section, subject: item.subject, topic: item.topic, quota: 0 });
      map.get(item.topic.id).quota++;
      assigned++;
    }
    return [...map.values()].filter((x) => x.quota > 0);
  }

  if (mode === 'commerce_only_90') {
    const commerceSec = examCfg.sections.find((s) => s.id === 'part_2_commerce') || examCfg.sections[examCfg.sections.length - 1];
    for (const sub of commerceSec.subjects) {
      for (const topic of sub.topics) {
        plan.push({ section: commerceSec, subject: sub, topic, quota: topic.quota });
      }
    }
    return plan;
  }

  if (mode === 'weak_topic_drill') {
    const total = Math.max(10, Math.min(60, Number(questionCount) || 25));
    const weak = getWeakTopicsForExam(examCfg.id, 10);
    let chosenTopics = [];

    if (weak.length > 0) {
      for (const w of weak) {
        const tMeta = examCfg._lookups.topicMap.get(w.topic_id);
        const sMeta = examCfg._lookups.subjectMap.get(w.subject_id);
        const secMeta = examCfg._lookups.sectionMap.get(w.section_id);
        if (tMeta && sMeta && secMeta) {
          chosenTopics.push({ section: secMeta, subject: sMeta, topic: tMeta });
        }
      }
    }
    // If no prior attempts yet, pick 1 topic from each Commerce unit + top GS subjects
    if (chosenTopics.length === 0) {
      for (const sec of examCfg.sections) {
        for (const sub of sec.subjects) {
          chosenTopics.push({ section: sec, subject: sub, topic: sub.topics[0] });
        }
      }
    }

    const base = Math.floor(total / chosenTopics.length);
    let rem = total % chosenTopics.length;
    for (const item of chosenTopics) {
      const q = base + (rem > 0 ? 1 : 0);
      if (rem > 0) rem--;
      if (q > 0) plan.push({ ...item, quota: q });
    }
    return plan;
  }

  // custom_subject mode
  const total = Math.max(10, Math.min(120, Number(questionCount) || 30));
  const selectedTopics = [];
  for (const sec of examCfg.sections) {
    for (const sub of sec.subjects) {
      for (const topic of sub.topics) {
        const topicMatch = topicIds.length > 0 && topicIds.includes(topic.id);
        const subjectMatch = topicIds.length === 0 && (subjectIds.length === 0 || subjectIds.includes(sub.id));
        if (topicMatch || subjectMatch) {
          selectedTopics.push({ section: sec, subject: sub, topic });
        }
      }
    }
  }
  if (!selectedTopics.length) {
    throw new Error('No matching subjects or topics selected for custom paper.');
  }

  const base = Math.floor(total / selectedTopics.length);
  let rem = total % selectedTopics.length;
  const ordered = shuffle(selectedTopics);
  for (const item of ordered) {
    const q = base + (rem > 0 ? 1 : 0);
    if (rem > 0) rem--;
    if (q > 0) plan.push({ ...item, quota: q });
  }
  return plan;
}

/**
 * Main Paper Generation Engine:
 * Generates a strictly balanced, non-repeating exam paper.
 * Supports automatic AI fallback when bank runs short of unseen questions (grounded in saved theory + existing papers).
 */
export async function generatePaper(options = {}) {
  const examId = options.examId || 'up-tgt-commerce';
  const mode = options.mode || 'full_mock';
  const autoAiFallback = options.autoAiFallback !== false;
  const difficultyPref = options.difficulty || 'balanced';
  const examCfg = loadExamConfig(examId);
  const db = getDb();

  const topicPlan = buildTopicPlan(examCfg, options);
  const selectedQuestions = [];
  const usedIds = new Set();
  let aiGeneratedCount = 0;
  let bankUsedCount = 0;
  const generationNotes = [];

  const selectUnseenStmt = db.prepare(
    `SELECT * FROM questions
     WHERE exam_id = ? AND topic_id = ? AND verified = 1 AND times_served = 0`
  );
  const selectAllTopicStmt = db.prepare(
    `SELECT * FROM questions
     WHERE exam_id = ? AND topic_id = ? AND verified = 1`
  );
  const selectSubjectFallbackStmt = db.prepare(
    `SELECT * FROM questions
     WHERE exam_id = ? AND subject_id = ? AND verified = 1`
  );

  // Process topics; for fresh_ai or AI fallback batches, run AI generation with limited concurrency
  const aiTasks = [];

  for (const item of topicPlan) {
    const { section, subject, topic, quota } = item;

    if (mode === 'fresh_ai') {
      aiTasks.push({ section, subject, topic, needed: quota, existingPicked: [] });
      continue;
    }

    const unseenRows = selectUnseenStmt.all(examId, topic.id).filter((r) => !usedIds.has(r.id));
    let picked = pickBalancedCandidates(unseenRows, quota, difficultyPref);
    for (const p of picked) {
      usedIds.add(p.id);
      bankUsedCount++;
    }

    const shortfall = quota - picked.length;
    if (shortfall > 0) {
      if (autoAiFallback && isAIConfigured() && (mode === 'hybrid_ai' || options.preferAiOnExhausted !== false)) {
        // Trigger AI generation grounded in saved theory + existing stems!
        aiTasks.push({ section, subject, topic, needed: shortfall, existingPicked: picked });
      } else {
        // Fallback to least-served verified questions from this topic, then subject
        const topicAll = selectAllTopicStmt.all(examId, topic.id).filter((r) => !usedIds.has(r.id));
        const extra = pickBalancedCandidates(topicAll, shortfall, difficultyPref);
        for (const p of extra) {
          usedIds.add(p.id);
          picked.push(p);
          bankUsedCount++;
        }
        if (picked.length < quota) {
          const subAll = selectSubjectFallbackStmt.all(examId, subject.id).filter((r) => !usedIds.has(r.id));
          const extraSub = pickBalancedCandidates(subAll, quota - picked.length, difficultyPref);
          for (const p of extraSub) {
            usedIds.add(p.id);
            picked.push(p);
            bankUsedCount++;
          }
        }
        selectedQuestions.push(...picked);
      }
    } else {
      selectedQuestions.push(...picked);
    }
  }

  // Run AI generation tasks in parallel (concurrency 5) when bank lacked unseen questions or fresh_ai requested
  if (aiTasks.length > 0) {
    let idx = 0;
    const limit = 5;
    async function worker() {
      while (idx < aiTasks.length) {
        const task = aiTasks[idx++];
        const { section, subject, topic, needed, existingPicked } = task;
        const topicRows = selectAllTopicStmt.all(examId, topic.id);
        const existingStems = topicRows.map((r) => r.question_en);
        const picked = [...existingPicked];

        try {
          const aiQs = await generateAndVerifyForTopic({
            examCfg,
            section,
            subject,
            topic,
            neededCount: needed,
            existingStems,
          });
          for (const q of aiQs.slice(0, needed)) {
            const dbRow = db.prepare('SELECT * FROM questions WHERE id = ?').get(q.id);
            if (dbRow && !usedIds.has(dbRow.id)) {
              usedIds.add(dbRow.id);
              picked.push(dbRow);
              aiGeneratedCount++;
            }
          }
          generationNotes.push(
            `AI generated & verified ${Math.min(aiQs.length, needed)} fresh Qs for ${topic.name} from saved theory.`
          );
        } catch (err) {
          generationNotes.push(`AI fallback skipped for ${topic.name} (${err.message}); used verified bank.`);
        }

        // Fill any remaining shortfall cleanly from verified bank
        const rem = existingPicked.length + needed - picked.length;
        if (rem > 0) {
          const remainingTopic = topicRows.filter((r) => !usedIds.has(r.id));
          const extra = pickBalancedCandidates(remainingTopic, rem, difficultyPref);
          for (const p of extra) {
            usedIds.add(p.id);
            picked.push(p);
            bankUsedCount++;
          }
        }
        selectedQuestions.push(...picked);
      }
    }
    await Promise.all(Array.from({ length: Math.min(limit, aiTasks.length) }, worker));
  }

  if (selectedQuestions.length === 0) {
    throw new Error('Could not assemble questions for this exam. Ensure the question bank is seeded or AI is configured.');
  }

  // Order questions cleanly by Section order -> Subject order (just like official UPESSC paper!)
  const secOrder = new Map(examCfg.sections.map((s, i) => [s.id, i]));
  const subOrder = new Map();
  let subIdx = 0;
  for (const sec of examCfg.sections) {
    for (const sub of sec.subjects) subOrder.set(sub.id, subIdx++);
  }

  selectedQuestions.sort((a, b) => {
    const sd = (secOrder.get(a.section_id) ?? 99) - (secOrder.get(b.section_id) ?? 99);
    if (sd !== 0) return sd;
    return (subOrder.get(a.subject_id) ?? 99) - (subOrder.get(b.subject_id) ?? 99);
  });

  // Compute paper metadata
  const totalQ = selectedQuestions.length;
  const durationMinutes =
    options.durationMinutes ||
    Math.max(15, Math.round((totalQ / examCfg.examPattern.totalQuestions) * examCfg.examPattern.durationMinutes));
  const marksCorrect = examCfg.examPattern.marksCorrect;
  const marksIncorrect = examCfg.examPattern.marksIncorrect;
  const maxMarks = totalQ * marksCorrect;

  const paperCountRow = db.prepare('SELECT COUNT(*) AS c FROM papers WHERE exam_id = ?').get(examId);
  const seqNum = (paperCountRow?.c || 0) + 1;
  const shortName =
    examCfg.id === 'up-tgt-gs-2026'
      ? 'UP TGT 2026 GS Special'
      : examCfg.id === 'upsc-prelims-gs1'
        ? 'UPSC Prelims GS-1'
        : examCfg.id === 'upsc-csat'
          ? 'UPSC CSAT Paper II'
          : examCfg.name.split('(')[0].trim();
  const modeLabels = {
    full_mock: `${shortName} Full Mock Test #${seqNum}`,
    hybrid_ai: `${shortName} Hybrid AI Mock #${seqNum}`,
    fresh_ai: `${shortName} Fresh AI Paper #${seqNum}`,
    commerce_only_90: `Part II Commerce-Only Full Test #${seqNum}`,
    weak_topic_drill: `${shortName} Weak-Topic Drill #${seqNum}`,
    custom_subject: `${shortName} Practice Paper #${seqNum}`,
  };
  const title = options.title?.trim() || modeLabels[mode] || `Generated Paper #${seqNum}`;
  const paperId = `paper_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;

  // Subject balance breakdown for metadata
  const subjectBreakdown = {};
  for (const q of selectedQuestions) {
    subjectBreakdown[q.subject_id] = (subjectBreakdown[q.subject_id] || 0) + 1;
  }

  const now = new Date().toISOString();
  runInTransaction((txDb) => {
    txDb.prepare(
      `INSERT INTO papers (
        id, exam_id, title, mode, total_questions, duration_minutes,
        max_marks, marks_correct, marks_incorrect,
        ai_generated_count, bank_used_count, metadata_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      paperId,
      examId,
      title,
      mode,
      totalQ,
      durationMinutes,
      maxMarks,
      marksCorrect,
      marksIncorrect,
      aiGeneratedCount,
      bankUsedCount,
      JSON.stringify({ subjectBreakdown, generationNotes, difficultyPref }),
      now
    );

    const insertPq = txDb.prepare('INSERT INTO paper_questions (paper_id, q_order, question_id) VALUES (?, ?, ?)');
    const bumpServed = txDb.prepare('UPDATE questions SET times_served = times_served + 1 WHERE id = ?');

    selectedQuestions.forEach((q, idx) => {
      insertPq.run(paperId, idx + 1, q.id);
      bumpServed.run(q.id);
    });
  });

  await syncPaperToSupabase(paperId);
  return getPaperById(paperId, false);
}

export function getPaperById(paperId, includeAnswers = false) {
  const db = getDb();
  const paper = db.prepare('SELECT * FROM papers WHERE id = ?').get(paperId);
  if (!paper) return null;
  const examCfg = loadExamConfig(paper.exam_id);
  const rows = db
    .prepare(
      `SELECT pq.q_order, q.*
       FROM paper_questions pq
       JOIN questions q ON q.id = pq.question_id
       WHERE pq.paper_id = ?
       ORDER BY pq.q_order ASC`
    )
    .all(paperId);

  return {
    id: paper.id,
    examId: paper.exam_id,
    examName: examCfg.name,
    title: paper.title,
    mode: paper.mode,
    totalQuestions: paper.total_questions,
    durationMinutes: paper.duration_minutes,
    maxMarks: paper.max_marks,
    marksCorrect: paper.marks_correct,
    marksIncorrect: paper.marks_incorrect,
    aiGeneratedCount: paper.ai_generated_count,
    bankUsedCount: paper.bank_used_count,
    metadata: JSON.parse(paper.metadata_json || '{}'),
    createdAt: paper.created_at,
    questions: rows.map((r) => {
      const q = rowToQuestion(r, includeAnswers);
      const subMeta = examCfg._lookups.subjectMap.get(r.subject_id);
      const topMeta = examCfg._lookups.topicMap.get(r.topic_id);
      const secMeta = examCfg._lookups.sectionMap.get(r.section_id);
      return {
        ...q,
        qOrder: r.q_order,
        sectionName: secMeta?.name || r.section_id,
        sectionNameHi: secMeta?.nameHi || '',
        subjectName: subMeta?.name || r.subject_id,
        subjectNameHi: subMeta?.nameHi || '',
        topicName: topMeta?.name || r.topic_id,
        topicNameHi: topMeta?.nameHi || '',
      };
    }),
  };
}

export function listPapers(examId, limit = 30) {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT p.*,
              (SELECT COUNT(*) FROM attempts a WHERE a.paper_id = p.id AND a.status = 'submitted') AS attempt_count,
              (SELECT MAX(a.score) FROM attempts a WHERE a.paper_id = p.id AND a.status = 'submitted') AS best_score
       FROM papers p
       WHERE p.exam_id = ?
       ORDER BY p.created_at DESC
       LIMIT ?`
    )
    .all(examId, limit);

  return rows.map((p) => ({
    id: p.id,
    examId: p.exam_id,
    title: p.title,
    mode: p.mode,
    totalQuestions: p.total_questions,
    durationMinutes: p.duration_minutes,
    maxMarks: p.max_marks,
    marksCorrect: p.marks_correct,
    marksIncorrect: p.marks_incorrect,
    aiGeneratedCount: p.ai_generated_count,
    bankUsedCount: p.bank_used_count,
    attemptCount: p.attempt_count || 0,
    bestScore: p.best_score,
    metadata: JSON.parse(p.metadata_json || '{}'),
    createdAt: p.created_at,
  }));
}

/**
 * Deletes a generated paper and all its attempts, rolling back times_served / times_attempted / times_correct
 * so demo papers return their questions cleanly to the unseen pool.
 */
export function deletePaper(paperId) {
  return runInTransaction((db) => {
    const paper = db.prepare('SELECT * FROM papers WHERE id = ?').get(paperId);
    if (!paper) throw new Error('Paper not found');

    const pqs = db.prepare('SELECT question_id FROM paper_questions WHERE paper_id = ?').all(paperId);
    const rollbackServed = db.prepare('UPDATE questions SET times_served = MAX(0, times_served - 1) WHERE id = ?');
    for (const r of pqs) rollbackServed.run(r.question_id);

    const attempts = db.prepare('SELECT id FROM attempts WHERE paper_id = ?').all(paperId);
    const rollbackStats = db.prepare(
      `UPDATE questions
       SET times_attempted = MAX(0, times_attempted - ?),
           times_correct = MAX(0, times_correct - ?)
       WHERE id = ?`
    );
    for (const att of attempts) {
      const answers = db
        .prepare('SELECT question_id, selected_option, is_correct FROM attempt_answers WHERE attempt_id = ?')
        .all(att.id);
      for (const a of answers) {
        if (a.selected_option !== null) {
          rollbackStats.run(1, a.is_correct === 1 ? 1 : 0, a.question_id);
        }
      }
      db.prepare('DELETE FROM attempt_answers WHERE attempt_id = ?').run(att.id);
    }

    db.prepare('DELETE FROM attempts WHERE paper_id = ?').run(paperId);
    db.prepare('DELETE FROM paper_questions WHERE paper_id = ?').run(paperId);
    db.prepare('DELETE FROM papers WHERE id = ?').run(paperId);

    deletePaperFromSupabase(paperId).catch(() => {});
    return { ok: true, deletedPaperId: paperId, deletedAttempts: attempts.length };
  });
}
