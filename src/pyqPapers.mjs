import fs from 'node:fs';
import path from 'node:path';
import { ROOT_DIR } from './env.mjs';
import { getDb, upsertQuestions, runInTransaction } from './db.mjs';

const PYQ_DIR = path.join(ROOT_DIR, 'data', 'pyq_papers', 'upsc');

/**
 * Auto-syncs exact official UPSC PYQ paper bundles from data/pyq_papers/upsc/*.json
 * into SQLite so every previous-year paper is immediately attemptable as a full CBT mock!
 * Never overwrites user-edited answer keys.
 */
export function syncPyqPapers() {
  if (!fs.existsSync(PYQ_DIR)) return 0;
  const files = fs.readdirSync(PYQ_DIR).filter((f) => f.endsWith('.json')).sort();
  if (!files.length) return 0;

  const db = getDb();
  let syncedPapers = 0;

  for (const file of files) {
    try {
      const bundle = JSON.parse(fs.readFileSync(path.join(PYQ_DIR, file), 'utf8'));
      const qs = bundle.questions || [];
      if (!bundle.paperId || !qs.length) continue;

      // Insert only missing questions so user-edited answer keys stay intact
      const existingQIds = new Set(
        db
          .prepare(`SELECT id FROM questions WHERE id IN (${qs.map(() => '?').join(',')})`)
          .all(...qs.map((q) => q.id))
          .map((r) => r.id)
      );
      const missingQs = qs.filter((q) => !existingQIds.has(q.id));
      if (missingQs.length) upsertQuestions(missingQs);

      const existingPaper = db.prepare('SELECT id, total_questions FROM papers WHERE id = ?').get(bundle.paperId);
      if (existingPaper && existingPaper.total_questions >= qs.length) continue;

      runInTransaction((txDb) => {
        if (existingPaper) {
          txDb.prepare('DELETE FROM paper_questions WHERE paper_id = ?').run(bundle.paperId);
          txDb.prepare(
            `UPDATE papers SET title = ?, total_questions = ?, metadata_json = ? WHERE id = ?`
          ).run(
            bundle.title,
            qs.length,
            JSON.stringify({
              isPyq: true,
              year: bundle.year,
              paperType: bundle.paperType,
              expectedQuestions: bundle.expectedQuestions || qs.length,
              missingQuestionNumbers: bundle.missingQuestionNumbers || [],
            }),
            bundle.paperId
          );
        } else {
          txDb.prepare(
            `INSERT INTO papers (
              id, exam_id, title, mode, total_questions, duration_minutes,
              max_marks, marks_correct, marks_incorrect,
              ai_generated_count, bank_used_count, metadata_json, created_at
            ) VALUES (?, ?, ?, 'official_pyq', ?, ?, ?, ?, ?, 0, ?, ?, ?)`
          ).run(
            bundle.paperId,
            bundle.examId,
            bundle.title,
            qs.length,
            bundle.durationMinutes || 120,
            qs.length * (bundle.marksCorrect || 2),
            bundle.marksCorrect ?? 2,
            bundle.marksIncorrect ?? -0.6667,
            qs.length,
            JSON.stringify({
              isPyq: true,
              year: bundle.year,
              paperType: bundle.paperType,
              expectedQuestions: bundle.expectedQuestions || qs.length,
              missingQuestionNumbers: bundle.missingQuestionNumbers || [],
            }),
            `${bundle.year || 2024}-06-01T00:00:00.000Z`
          );
        }

        const insPq = txDb.prepare('INSERT OR IGNORE INTO paper_questions (paper_id, q_order, question_id) VALUES (?, ?, ?)');
        qs.forEach((q, idx) => insPq.run(bundle.paperId, q.qOrder || idx + 1, q.id));
      });
      syncedPapers++;
    } catch (err) {
      console.warn(`[PYQ Sync] Warning for ${file}:`, err.message);
    }
  }
  return syncedPapers;
}

export function listPyqPapers(examId = null) {
  const db = getDb();
  const where = examId ? `p.mode = 'official_pyq' AND p.exam_id = ?` : `p.mode = 'official_pyq'`;
  const params = examId ? [examId] : [];
  const rows = db
    .prepare(
      `SELECT p.*,
              (SELECT COUNT(*) FROM attempts a WHERE a.paper_id = p.id AND a.status = 'submitted') AS attempt_count,
              (SELECT MAX(a.score) FROM attempts a WHERE a.paper_id = p.id AND a.status = 'submitted') AS best_score
       FROM papers p
       WHERE ${where}
       ORDER BY p.created_at DESC`
    )
    .all(...params);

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
    attemptCount: p.attempt_count || 0,
    bestScore: p.best_score,
    metadata: JSON.parse(p.metadata_json || '{}'),
    createdAt: p.created_at,
  }));
}
