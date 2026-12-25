import fs from 'node:fs';
import path from 'node:path';
import { ROOT_DIR } from './env.mjs';
import { getDb, upsertQuestions, runInTransaction } from './db.mjs';
import { submitAttempt } from './analyticsEngine.mjs';
import { syncPaperToSupabase, syncCustomQuestionsToSupabase } from './supabaseStore.mjs';

const IMPORTED_DIR = path.join(ROOT_DIR, 'data', 'imported_tests');

/**
 * Idempotently imports bundled real-exam attempts from data/imported_tests/*.json into SQLite & Supabase.
 * Runs AFTER hydrateSqliteFromSupabase() so user edits stored in Supabase/SQLite are NEVER overwritten!
 */
export async function syncImportedTests() {
  if (!fs.existsSync(IMPORTED_DIR)) return 0;
  const files = fs.readdirSync(IMPORTED_DIR).filter((f) => f.endsWith('.json')).sort();
  if (!files.length) return 0;

  const db = getDb();
  let importedCount = 0;

  for (const file of files) {
    try {
      const bundle = JSON.parse(fs.readFileSync(path.join(IMPORTED_DIR, file), 'utf8'));
      const { paper, attempt, questions, answers } = bundle;
      if (!paper?.id || !attempt?.id || !Array.isArray(questions) || !questions.length) continue;

      // Ensure questions exist (insert ONLY missing ones so user-edited keys are preserved!)
      const existingQIds = new Set(
        db
          .prepare(`SELECT id FROM questions WHERE id IN (${questions.map(() => '?').join(',')})`)
          .all(...questions.map((q) => q.id))
          .map((r) => r.id)
      );
      const missingQs = questions.filter((q) => !existingQIds.has(q.id));
      if (missingQs.length) {
        upsertQuestions(missingQs);
        syncCustomQuestionsToSupabase(missingQs).catch(() => {});
      }

      // Skip if this imported attempt already exists in SQLite/Supabase (preserve user's edits or deletion!)
      const existingAtt = db.prepare('SELECT id FROM attempts WHERE id = ?').get(attempt.id);
      const existingPaper = db.prepare('SELECT id FROM papers WHERE id = ?').get(paper.id);
      if (existingAtt || existingPaper) continue;

      runInTransaction((txDb) => {
        txDb.prepare(
          `INSERT INTO papers (
            id, exam_id, title, mode, total_questions, duration_minutes,
            max_marks, marks_correct, marks_incorrect,
            ai_generated_count, bank_used_count, metadata_json, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`
        ).run(
          paper.id,
          paper.examId,
          paper.title,
          paper.mode || 'real_exam_import',
          questions.length,
          paper.durationMinutes || 120,
          paper.maxMarks || questions.length * (paper.marksCorrect || 3),
          paper.marksCorrect ?? 3,
          paper.marksIncorrect ?? -1,
          questions.length,
          JSON.stringify(paper.metadata || { imported: true }),
          paper.createdAt || new Date().toISOString()
        );

        const insPq = txDb.prepare('INSERT INTO paper_questions (paper_id, q_order, question_id) VALUES (?, ?, ?)');
        questions.forEach((q, idx) => insPq.run(paper.id, q.qOrder || idx + 1, q.id));

        txDb.prepare(
          `INSERT INTO attempts (
            id, paper_id, exam_id, status, started_at, last_saved_at,
            current_index, remaining_sec, lang_mode, max_marks
          ) VALUES (?, ?, ?, 'in_progress', ?, ?, 0, 0, 'bilingual', ?)`
        ).run(
          attempt.id,
          paper.id,
          paper.examId,
          attempt.startedAt || paper.createdAt || new Date().toISOString(),
          attempt.submittedAt || new Date().toISOString(),
          paper.maxMarks || questions.length * (paper.marksCorrect || 3)
        );
      });

      await syncPaperToSupabase(paper.id);
      await submitAttempt(attempt.id, {
        answers: answers || [],
        totalTimeSpentSec: attempt.totalTimeSpentSec || 7200,
      });

      // Preserve the real exam date on submitted_at if provided
      if (attempt.submittedAt) {
        runInTransaction((txDb) => {
          txDb.prepare('UPDATE attempts SET submitted_at = ? WHERE id = ?').run(attempt.submittedAt, attempt.id);
        });
      }

      importedCount++;
      console.log(`[Import] Loaded real exam attempt "${paper.title}" (${questions.length} Qs) into SQLite.`);
    } catch (err) {
      console.warn(`[Import] Failed to import ${file}:`, err.message);
    }
  }
  return importedCount;
}
