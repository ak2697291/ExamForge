import fs from 'node:fs';
import path from 'node:path';
import '../src/env.mjs';
import { loadExamConfig, getQuestionsDir, getTheoryDir } from '../src/configLoader.mjs';

const examId = process.argv[2] || 'up-tgt-commerce';
const examCfg = loadExamConfig(examId);
const qDir = getQuestionsDir(examId);
const tDir = getTheoryDir(examId);

let grandTotal = 0;
let totalVerified = 0;
const optionDist = { A: 0, B: 0, C: 0, D: 0 };
const diffDist = { easy: 0, medium: 0, hard: 0 };
const typeDist = { conceptual: 0, multi_statement: 0, numerical_case: 0, match_classification: 0 };
let theoryTopics = 0;

console.log(`\n========== BANK AUDIT REPORT: ${examCfg.name} ==========\n`);

for (const sec of examCfg.sections) {
  console.log(`--- ${sec.name} (Paper Quota: ${sec.questionCount} Qs) ---`);
  for (const sub of sec.subjects) {
    const tFile = path.join(tDir, `${sub.id}.json`);
    if (fs.existsSync(tFile)) {
      const td = JSON.parse(fs.readFileSync(tFile, 'utf8'));
      theoryTopics += (td.topics || []).length;
    }

    const qFile = path.join(qDir, `${sub.id}.json`);
    const qs = fs.existsSync(qFile) ? JSON.parse(fs.readFileSync(qFile, 'utf8')).questions || [] : [];
    const byTopic = new Map();
    for (const q of qs) {
      byTopic.set(q.topicId, (byTopic.get(q.topicId) || 0) + 1);
      grandTotal++;
      if (q.verified) totalVerified++;
      if (optionDist[q.correctOption] !== undefined) optionDist[q.correctOption]++;
      if (diffDist[q.difficulty] !== undefined) diffDist[q.difficulty]++;
      if (typeDist[q.questionType] !== undefined) typeDist[q.questionType]++;
    }

    const minTopic = Math.min(...sub.topics.map((t) => byTopic.get(t.id) || 0));
    const maxTopic = Math.max(...sub.topics.map((t) => byTopic.get(t.id) || 0));
    const papersPossible = Math.min(
      ...sub.topics.map((t) => Math.floor((byTopic.get(t.id) || 0) / t.quota))
    );
    console.log(
      `  ${sub.id.padEnd(20)} | Qs: ${String(qs.length).padStart(4)} / ${String(sub.targetBankSize).padStart(4)} | Topics: ${sub.topics.length} (min=${minTopic}, max=${maxTopic}) | Non-repeating papers: ${papersPossible}`
    );
  }
}

console.log('\n--- SUMMARY ---');
console.log(`Theory Topics Saved : ${theoryTopics} / 69`);
console.log(`Total Questions     : ${grandTotal} (Verified: ${totalVerified})`);
console.log(`Answer Distribution : A=${optionDist.A}, B=${optionDist.B}, C=${optionDist.C}, D=${optionDist.D}`);
console.log(`Difficulty Mix      : easy=${diffDist.easy}, medium=${diffDist.medium}, hard=${diffDist.hard}`);
console.log(`Question Types      : ${JSON.stringify(typeDist)}`);
console.log('================================================================\n');
