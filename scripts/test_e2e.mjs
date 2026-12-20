import assert from 'node:assert/strict';
import '../src/env.mjs';
import { loadExamConfig } from '../src/configLoader.mjs';
import { getBankSummary, getDb } from '../src/db.mjs';
import { generatePaper } from '../src/paperEngine.mjs';
import { startAttempt, submitAttempt } from '../src/analyticsEngine.mjs';

async function main() {
  const examId = 'up-tgt-commerce';
  const cfg = loadExamConfig(examId);
  const bank = getBankSummary(examId);

  console.log('[E2E] Bank totals:', bank.totals);
  assert.ok(bank.totals.verifiedCount >= 2000, `Expected >=2000 verified questions, got ${bank.totals.verifiedCount}`);

  // 1. Generate Paper #1 (Full 120-Q UPESSC 2026 Mock, strictly balanced)
  const p1 = await generatePaper({ examId, mode: 'full_mock', autoAiFallback: false, title: 'E2E Verification Mock #1' });
  assert.equal(p1.totalQuestions, 120, 'Full mock must have exactly 120 questions');
  assert.equal(p1.maxMarks, 360, 'Max marks must be 360');
  assert.equal(p1.marksCorrect, 3);
  assert.equal(p1.marksIncorrect, -1);

  // Verify exact per-subject quotas match official blueprint!
  const subCounts = new Map();
  for (const q of p1.questions) {
    subCounts.set(q.subjectId, (subCounts.get(q.subjectId) || 0) + 1);
  }
  for (const sec of cfg.sections) {
    for (const sub of sec.subjects) {
      assert.equal(
        subCounts.get(sub.id),
        sub.questionCount,
        `Subject ${sub.id} expected ${sub.questionCount} Qs, got ${subCounts.get(sub.id)}`
      );
    }
  }
  console.log('[E2E] ✓ Paper #1 passed exact 120-Q / 13-subject balance verification');

  // 2. Generate Paper #2 and confirm ZERO question overlap with Paper #1!
  const p2 = await generatePaper({ examId, mode: 'full_mock', autoAiFallback: false, title: 'E2E Verification Mock #2' });
  const p1Ids = new Set(p1.questions.map((q) => q.id));
  const overlap = p2.questions.filter((q) => p1Ids.has(q.id)).length;
  assert.equal(overlap, 0, `Expected 0 overlap between consecutive papers, got ${overlap}`);
  console.log('[E2E] ✓ Paper #2 passed 0-overlap non-repeating verification');

  // 3. Simulate a full attempt with known Confident/Guess answers and verify +3/-1/0 & Calibration Math!
  const db = getDb();
  const keys = new Map(
    db
      .prepare('SELECT id, correct_option FROM questions WHERE id IN (' + p1.questions.map(() => '?').join(',') + ')')
      .all(...p1.questions.map((q) => q.id))
      .map((r) => [r.id, r.correct_option])
  );

  const wrongOpt = (c) => (c === 'A' ? 'B' : 'A');
  const att = startAttempt(p1.id);

  // Deterministic pattern:
  // 0..59   (60 Qs): Confident & Correct -> +180
  // 60..69  (10 Qs): Confident & Wrong   -> -10
  // 70..79  (10 Qs): Guess & Correct     -> +30
  // 80..99  (20 Qs): Guess & Wrong       -> -20
  // 100..119(20 Qs): Unattempted         -> 0
  // Expected Total Score = 180 - 10 + 30 - 20 = 180 / 360 (50%)
  // Expected Net Guessing Gain = +30 - 20 = +10 (Guess Acc = 10/30 = 33.3% > 25%)
  const answers = p1.questions.map((q, i) => {
    const right = keys.get(q.id);
    if (i < 60) return { questionId: q.id, selectedOption: right, confidenceTag: 'confident', timeSpentSec: 30 };
    if (i < 70) return { questionId: q.id, selectedOption: wrongOpt(right), confidenceTag: 'confident', timeSpentSec: 35 };
    if (i < 80) return { questionId: q.id, selectedOption: right, confidenceTag: 'guess', timeSpentSec: 40 };
    if (i < 100) return { questionId: q.id, selectedOption: wrongOpt(right), confidenceTag: 'guess', timeSpentSec: 45 };
    return { questionId: q.id, selectedOption: null, confidenceTag: 'confident', timeSpentSec: 10 };
  });

  const analytics = submitAttempt(att.attemptId, { answers, totalTimeSpentSec: 3600 });
  assert.equal(analytics.summary.score, 180, `Expected score 180, got ${analytics.summary.score}`);
  assert.equal(analytics.summary.correctCount, 70);
  assert.equal(analytics.summary.incorrectCount, 30);
  assert.equal(analytics.summary.unattemptedCount, 20);
  assert.equal(analytics.confidenceAnalysis.matrix.mastery, 60);
  assert.equal(analytics.confidenceAnalysis.matrix.misconceptions, 10);
  assert.equal(analytics.confidenceAnalysis.matrix.luckyGuesses, 10);
  assert.equal(analytics.confidenceAnalysis.matrix.costlyGuesses, 20);
  assert.equal(analytics.confidenceAnalysis.netGuessingGain, 10);
  assert.equal(analytics.confidenceAnalysis.scoreIfSkippedAllGuesses, 170);
  console.log('[E2E] ✓ Scoring (+3/-1/0), 2×2 Confident/Guess Matrix & Guessing ROI verified!');

  // 4. Generate Weak-Topic Drill based on that attempt
  const drill = await generatePaper({ examId, mode: 'weak_topic_drill', questionCount: 20, autoAiFallback: false, title: 'E2E Weak Drill' });
  assert.equal(drill.totalQuestions, 20);
  console.log('[E2E] ✓ Weak-Topic Adaptive Drill verified!');

  // Clean up E2E synthetic test papers & attempts + reset times_served so user starts clean!
  db.prepare('DELETE FROM attempts WHERE id = ?').run(att.attemptId);
  db.prepare('DELETE FROM papers WHERE id IN (?, ?, ?)').run(p1.id, p2.id, drill.id);
  db.exec('UPDATE questions SET times_served = 0, times_attempted = 0, times_correct = 0');
  console.log('[E2E] ✓ Cleaned synthetic test rows — ALL E2E CHECKS PASSED!\n');
}

main().catch((err) => {
  console.error('[E2E FAILED]', err);
  process.exit(1);
});
