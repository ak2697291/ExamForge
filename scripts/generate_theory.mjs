import fs from 'node:fs';
import path from 'node:path';
import '../src/env.mjs';
import { loadExamConfig, getTheoryDir } from '../src/configLoader.mjs';
import { generateTheoryForSubject } from '../src/aiClient.mjs';

const examId = process.argv[2] || 'up-tgt-commerce';
const concurrency = Number(process.argv[3] || 5);

async function runPool(items, limit, worker) {
  const results = [];
  let idx = 0;
  async function next() {
    while (idx < items.length) {
      const i = idx++;
      results[i] = await worker(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, next));
  return results;
}

async function main() {
  const examCfg = loadExamConfig(examId);
  const outDir = getTheoryDir(examId);
  fs.mkdirSync(outDir, { recursive: true });

  const subjects = examCfg.sections.flatMap((sec) =>
    sec.subjects.map((sub) => ({ sec, sub }))
  );

  console.log(`[Theory] Building theory library for ${examId} (${subjects.length} subjects)...`);

  await runPool(subjects, concurrency, async ({ sub }) => {
    const filePath = path.join(outDir, `${sub.id}.json`);
    if (fs.existsSync(filePath)) {
      try {
        const existing = JSON.parse(fs.readFileSync(filePath, 'utf8'));
        const existingIds = new Set((existing.topics || []).map((t) => t.topicId));
        if (sub.topics.every((t) => existingIds.has(t.id))) {
          console.log(`  [skip] ${sub.id} (${existing.topics.length} topics already complete)`);
          return;
        }
      } catch {
        // regenerate
      }
    }

    const t0 = Date.now();
    try {
      const theory = await generateTheoryForSubject(examCfg, sub);
      // Ensure all expected topicIds are mapped cleanly
      const mapped = {
        examId: examCfg.id,
        subjectId: sub.id,
        subjectName: sub.name,
        subjectNameHi: sub.nameHi,
        overview: theory.overview || '',
        generatedAt: new Date().toISOString(),
        topics: sub.topics.map((t) => {
          const found =
            (theory.topics || []).find((x) => x.topicId === t.id) ||
            (theory.topics || []).find((x) => x.title?.toLowerCase().includes(t.name.toLowerCase().slice(0, 15)));
          return {
            topicId: t.id,
            title: found?.title || t.name,
            titleHi: found?.titleHi || t.nameHi,
            summary: found?.summary || '',
            keyPoints: Array.isArray(found?.keyPoints) ? found.keyPoints : [],
            formulasOrRules: Array.isArray(found?.formulasOrRules) ? found.formulasOrRules : [],
            landmarkFacts: Array.isArray(found?.landmarkFacts) ? found.landmarkFacts : [],
            commonTraps: Array.isArray(found?.commonTraps) ? found.commonTraps : [],
          };
        }),
      };
      fs.writeFileSync(filePath, JSON.stringify(mapped, null, 2));
      console.log(
        `  [done] ${sub.id} -> ${mapped.topics.length} topics (${((Date.now() - t0) / 1000).toFixed(1)}s)`
      );
    } catch (err) {
      console.error(`  [ERR] ${sub.id}:`, err.message);
    }
  });

  console.log('[Theory] Finished.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
