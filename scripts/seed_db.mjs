import fs from 'node:fs';
import path from 'node:path';
import '../src/env.mjs';
import { getQuestionsDir } from '../src/configLoader.mjs';
import { upsertQuestions, getBankSummary } from '../src/db.mjs';

const examId = process.argv[2] || 'up-tgt-commerce';
const dir = getQuestionsDir(examId);

if (!fs.existsSync(dir)) {
  console.log(`No questions directory found at ${dir}`);
  process.exit(0);
}

let totalLoaded = 0;
for (const file of fs.readdirSync(dir).sort()) {
  if (!file.endsWith('.json')) continue;
  const doc = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
  const qs = (doc.questions || []).filter((q) => q.verified !== false);
  if (qs.length) {
    totalLoaded += upsertQuestions(qs);
  }
}

const summary = getBankSummary(examId);
console.log(`[Seed] Upserted ${totalLoaded} verified questions into SQLite for ${examId}.`);
console.log(`[Seed] DB Totals:`, summary.totals);
