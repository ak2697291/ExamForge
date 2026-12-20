import fs from 'node:fs';
import path from 'node:path';
import '../src/env.mjs';
import { loadExamConfig, getQuestionsDir } from '../src/configLoader.mjs';
import { isValidQuestionShape } from '../src/aiClient.mjs';

const examId = process.argv[2] || 'up-tgt-commerce';
const examCfg = loadExamConfig(examId);
const qDir = getQuestionsDir(examId);

function normalizeStem(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const globalStems = new Set();
let totalScanned = 0;
let totalValid = 0;
let totalCrossDupes = 0;
let totalInvalid = 0;
let missingHindi = 0;

for (const sec of examCfg.sections) {
  for (const sub of sec.subjects) {
    const filePath = path.join(qDir, `${sub.id}.json`);
    if (!fs.existsSync(filePath)) continue;
    const doc = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    const kept = [];

    for (const q of doc.questions || []) {
      totalScanned++;
      if (!isValidQuestionShape(q) || !q.verified) {
        totalInvalid++;
        continue;
      }
      const norm = normalizeStem(q.questionEn);
      if (globalStems.has(norm)) {
        totalCrossDupes++;
        continue;
      }
      globalStems.add(norm);
      if (!q.questionHi || !/[\u0900-\u097F]/.test(q.questionHi)) {
        missingHindi++;
      }
      kept.push(q);
      totalValid++;
    }

    if (kept.length !== (doc.questions || []).length) {
      doc.questions = kept;
      doc.auditedAt = new Date().toISOString();
      fs.writeFileSync(filePath, JSON.stringify(doc, null, 2));
    }
  }
}

console.log(`\n[Verify Audit] Exam: ${examId}`);
console.log(`  Scanned            : ${totalScanned}`);
console.log(`  Valid & Verified   : ${totalValid}`);
console.log(`  Removed Invalid    : ${totalInvalid}`);
console.log(`  Removed Cross-Dupes: ${totalCrossDupes}`);
console.log(`  Missing Devanagari : ${missingHindi}\n`);

if (totalValid === 0) {
  process.exit(1);
}
