import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { ROOT_DIR } from './env.mjs';

const DB_PATH = path.join(ROOT_DIR, 'data', 'examforge.db');
let dbInstance = null;

export function getDb() {
  if (dbInstance) return dbInstance;
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  const db = new DatabaseSync(DB_PATH);
  // Use DELETE journal mode (no -wal/-shm mmap files) so cloud-synced folders like OneDrive never break locks
  db.exec('PRAGMA journal_mode = DELETE;');
  db.exec('PRAGMA synchronous = NORMAL;');
  db.exec('PRAGMA busy_timeout = 5000;');
  db.exec('PRAGMA foreign_keys = ON;');
  initSchema(db);
  dbInstance = db;
  return db;
}

export function resetDbConnection() {
  if (dbInstance) {
    try {
      dbInstance.close();
    } catch {
      // ignore close errors
    }
    dbInstance = null;
  }
  return getDb();
}

export function runInTransaction(fn) {
  for (let attempt = 1; attempt <= 2; attempt++) {
    const db = getDb();
    let inTx = false;
    try {
      db.exec('BEGIN IMMEDIATE');
      inTx = true;
      const result = fn(db);
      db.exec('COMMIT');
      inTx = false;
      return result;
    } catch (err) {
      if (inTx) {
        try {
          db.exec('ROLLBACK');
        } catch {
          // SQLite may have already auto-rolled back on busy/io error; preserve original err
        }
      }
      const msg = String(err?.message || '');
      const recoverable =
        attempt === 1 &&
        (msg.includes('readonly') || msg.includes('disk I/O') || msg.includes('busy') || msg.includes('locked'));
      if (recoverable) {
        resetDbConnection();
        continue;
      }
      throw err;
    }
  }
}

function initSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS questions (
      id TEXT PRIMARY KEY,
      exam_id TEXT NOT NULL,
      section_id TEXT NOT NULL,
      subject_id TEXT NOT NULL,
      topic_id TEXT NOT NULL,
      question_en TEXT NOT NULL,
      question_hi TEXT NOT NULL,
      option_a_en TEXT NOT NULL,
      option_b_en TEXT NOT NULL,
      option_c_en TEXT NOT NULL,
      option_d_en TEXT NOT NULL,
      option_a_hi TEXT NOT NULL,
      option_b_hi TEXT NOT NULL,
      option_c_hi TEXT NOT NULL,
      option_d_hi TEXT NOT NULL,
      correct_option TEXT NOT NULL,
      explanation_en TEXT DEFAULT '',
      explanation_hi TEXT DEFAULT '',
      difficulty TEXT NOT NULL DEFAULT 'medium',
      question_type TEXT NOT NULL DEFAULT 'conceptual',
      subtopic_tag TEXT DEFAULT '',
      source TEXT NOT NULL DEFAULT 'ai_verified_bank',
      verified INTEGER NOT NULL DEFAULT 1,
      confidence_score REAL NOT NULL DEFAULT 0.99,
      times_served INTEGER NOT NULL DEFAULT 0,
      times_attempted INTEGER NOT NULL DEFAULT 0,
      times_correct INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_q_exam_sub_topic
      ON questions(exam_id, subject_id, topic_id, verified);
    CREATE INDEX IF NOT EXISTS idx_q_exam_served
      ON questions(exam_id, verified, times_served);

    CREATE TABLE IF NOT EXISTS papers (
      id TEXT PRIMARY KEY,
      exam_id TEXT NOT NULL,
      title TEXT NOT NULL,
      mode TEXT NOT NULL,
      total_questions INTEGER NOT NULL,
      duration_minutes INTEGER NOT NULL,
      max_marks REAL NOT NULL,
      marks_correct REAL NOT NULL,
      marks_incorrect REAL NOT NULL,
      ai_generated_count INTEGER NOT NULL DEFAULT 0,
      bank_used_count INTEGER NOT NULL DEFAULT 0,
      metadata_json TEXT DEFAULT '{}',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS paper_questions (
      paper_id TEXT NOT NULL,
      q_order INTEGER NOT NULL,
      question_id TEXT NOT NULL,
      PRIMARY KEY (paper_id, q_order),
      FOREIGN KEY (paper_id) REFERENCES papers(id) ON DELETE CASCADE,
      FOREIGN KEY (question_id) REFERENCES questions(id)
    );

    CREATE TABLE IF NOT EXISTS attempts (
      id TEXT PRIMARY KEY,
      paper_id TEXT NOT NULL,
      exam_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'in_progress',
      started_at TEXT NOT NULL,
      submitted_at TEXT,
      last_saved_at TEXT,
      current_index INTEGER NOT NULL DEFAULT 0,
      remaining_sec INTEGER,
      lang_mode TEXT NOT NULL DEFAULT 'bilingual',
      time_spent_sec INTEGER NOT NULL DEFAULT 0,
      score REAL,
      max_marks REAL,
      correct_count INTEGER,
      incorrect_count INTEGER,
      unattempted_count INTEGER,
      accuracy_pct REAL,
      analytics_json TEXT,
      FOREIGN KEY (paper_id) REFERENCES papers(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS attempt_answers (
      attempt_id TEXT NOT NULL,
      question_id TEXT NOT NULL,
      q_order INTEGER NOT NULL,
      selected_option TEXT,
      confidence_tag TEXT NOT NULL DEFAULT 'confident',
      marked_for_review INTEGER NOT NULL DEFAULT 0,
      time_spent_sec INTEGER NOT NULL DEFAULT 0,
      is_correct INTEGER,
      marks_awarded REAL,
      PRIMARY KEY (attempt_id, question_id),
      FOREIGN KEY (attempt_id) REFERENCES attempts(id) ON DELETE CASCADE,
      FOREIGN KEY (question_id) REFERENCES questions(id)
    );

    CREATE TABLE IF NOT EXISTS user_state (
      state_key TEXT PRIMARY KEY,
      value_json TEXT NOT NULL DEFAULT '{}',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS saved_notes (
      id TEXT PRIMARY KEY,
      edition_title TEXT NOT NULL,
      focus_area TEXT NOT NULL DEFAULT '',
      executive_summary TEXT NOT NULL DEFAULT '',
      analysis_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS saved_diagrams (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      style TEXT NOT NULL DEFAULT 'auto',
      track TEXT NOT NULL DEFAULT 'upsc',
      svg TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);

  // Safe migrations for existing SQLite databases created before auto-save columns were added
  const cols = new Set(db.prepare('PRAGMA table_info(attempts)').all().map((c) => c.name));
  if (!cols.has('last_saved_at')) db.exec('ALTER TABLE attempts ADD COLUMN last_saved_at TEXT');
  if (!cols.has('current_index')) db.exec('ALTER TABLE attempts ADD COLUMN current_index INTEGER NOT NULL DEFAULT 0');
  if (!cols.has('remaining_sec')) db.exec('ALTER TABLE attempts ADD COLUMN remaining_sec INTEGER');
  if (!cols.has('lang_mode')) db.exec("ALTER TABLE attempts ADD COLUMN lang_mode TEXT NOT NULL DEFAULT 'bilingual'");
}

export function upsertQuestions(questions) {
  return runInTransaction((db) => {
    const stmt = db.prepare(`
      INSERT INTO questions (
        id, exam_id, section_id, subject_id, topic_id,
        question_en, question_hi,
        option_a_en, option_b_en, option_c_en, option_d_en,
        option_a_hi, option_b_hi, option_c_hi, option_d_hi,
        correct_option, explanation_en, explanation_hi,
        difficulty, question_type, subtopic_tag,
        source, verified, confidence_score, created_at
      ) VALUES (
        ?, ?, ?, ?, ?,
        ?, ?,
        ?, ?, ?, ?,
        ?, ?, ?, ?,
        ?, ?, ?,
        ?, ?, ?,
        ?, ?, ?, ?
      )
      ON CONFLICT(id) DO UPDATE SET
        correct_option = excluded.correct_option,
        verified = excluded.verified,
        confidence_score = excluded.confidence_score,
        explanation_en = excluded.explanation_en,
        explanation_hi = excluded.explanation_hi
    `);

    let inserted = 0;
    for (const q of questions) {
      stmt.run(
        q.id,
        q.examId,
        q.sectionId,
        q.subjectId,
        q.topicId,
        q.questionEn,
        q.questionHi || q.questionEn,
        q.optionsEn.A,
        q.optionsEn.B,
        q.optionsEn.C,
        q.optionsEn.D,
        q.optionsHi?.A ?? q.optionsEn.A,
        q.optionsHi?.B ?? q.optionsEn.B,
        q.optionsHi?.C ?? q.optionsEn.C,
        q.optionsHi?.D ?? q.optionsEn.D,
        q.correctOption,
        q.explanationEn || '',
        q.explanationHi || '',
        q.difficulty || 'medium',
        q.questionType || 'conceptual',
        q.subtopicTag || '',
        q.source || 'ai_verified_bank',
        q.verified ? 1 : 0,
        q.confidenceScore ?? 0.99,
        q.createdAt || new Date().toISOString()
      );
      inserted++;
    }
    return inserted;
  });
}

export function rowToQuestion(row, includeAnswer = true) {
  const base = {
    id: row.id,
    examId: row.exam_id,
    sectionId: row.section_id,
    subjectId: row.subject_id,
    topicId: row.topic_id,
    questionEn: row.question_en,
    questionHi: row.question_hi,
    optionsEn: { A: row.option_a_en, B: row.option_b_en, C: row.option_c_en, D: row.option_d_en },
    optionsHi: { A: row.option_a_hi, B: row.option_b_hi, C: row.option_c_hi, D: row.option_d_hi },
    difficulty: row.difficulty,
    questionType: row.question_type,
    subtopicTag: row.subtopic_tag,
    source: row.source,
    verified: Boolean(row.verified),
    confidenceScore: row.confidence_score,
    timesServed: row.times_served,
  };
  if (includeAnswer) {
    base.correctOption = row.correct_option;
    base.explanationEn = row.explanation_en;
    base.explanationHi = row.explanation_hi;
  }
  return base;
}

export function getBankSummary(examId) {
  const db = getDb();
  const totals = db
    .prepare(
      `SELECT COUNT(*) AS total,
              SUM(CASE WHEN verified = 1 THEN 1 ELSE 0 END) AS verifiedCount,
              SUM(CASE WHEN times_served = 0 AND verified = 1 THEN 1 ELSE 0 END) AS unseenCount,
              SUM(CASE WHEN source = 'ai_live_generated' THEN 1 ELSE 0 END) AS liveAiCount
       FROM questions WHERE exam_id = ?`
    )
    .get(examId);

  const bySubject = db
    .prepare(
      `SELECT subject_id, section_id,
              COUNT(*) AS total,
              SUM(CASE WHEN verified = 1 THEN 1 ELSE 0 END) AS verifiedCount,
              SUM(CASE WHEN times_served = 0 AND verified = 1 THEN 1 ELSE 0 END) AS unseenCount
       FROM questions WHERE exam_id = ?
       GROUP BY subject_id, section_id`
    )
    .all(examId);

  const byTopic = db
    .prepare(
      `SELECT topic_id, subject_id,
              COUNT(*) AS total,
              SUM(CASE WHEN verified = 1 THEN 1 ELSE 0 END) AS verifiedCount,
              SUM(CASE WHEN times_served = 0 AND verified = 1 THEN 1 ELSE 0 END) AS unseenCount
       FROM questions WHERE exam_id = ?
       GROUP BY topic_id, subject_id`
    )
    .all(examId);

  const byDifficulty = db
    .prepare(
      `SELECT difficulty, COUNT(*) AS count
       FROM questions WHERE exam_id = ? AND verified = 1
       GROUP BY difficulty`
    )
    .all(examId);

  const byType = db
    .prepare(
      `SELECT question_type, COUNT(*) AS count
       FROM questions WHERE exam_id = ? AND verified = 1
       GROUP BY question_type`
    )
    .all(examId);

  return { totals, bySubject, byTopic, byDifficulty, byType };
}
