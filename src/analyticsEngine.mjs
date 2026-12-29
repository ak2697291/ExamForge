import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { getDb, runInTransaction } from './db.mjs';
import { loadExamConfig, getQuestionsDir } from './configLoader.mjs';
import {
  syncAttemptToSupabase,
  syncCustomQuestionsToSupabase,
  deleteAttemptFromSupabase,
} from './supabaseStore.mjs';

function round1(n) {
  return Math.round((Number(n) || 0) * 10) / 10;
}

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function pct(num, den) {
  if (!den) return 0;
  return round1((num / den) * 100);
}

function classifySubjectStatus(scorePct, accuracyPct, confidentWrong, attempted, total) {
  const attemptRate = total ? (attempted / total) * 100 : 0;
  if (scorePct >= 75 && accuracyPct >= 82 && confidentWrong <= 1) {
    return { status: 'strong', diagnosis: 'Strong Mastery — Maintain with periodic revision' };
  }
  if (confidentWrong >= 2 && confidentWrong / Math.max(1, attempted) >= 0.15) {
    return { status: 'critical', diagnosis: 'High Concept Misconceptions (Confident Errors) — Immediate theory revision needed' };
  }
  if (scorePct < 45) {
    if (attemptRate < 50) {
      return { status: 'critical', diagnosis: 'Low Syllabus Coverage — Study core theory notes & practice basics' };
    }
    return { status: 'critical', diagnosis: 'Weak Accuracy & Negative Marking Loss — Rebuild fundamentals' };
  }
  if (scorePct < 65) {
    return { status: 'needs_practice', diagnosis: 'Needs More Practice — Strengthen problem-solving & reduce guesses' };
  }
  return { status: 'moderate', diagnosis: 'Moderate Proficiency — Push into 80%+ selection zone with drills' };
}

export function startAttempt(paperId) {
  const db = getDb();
  const paper = db.prepare('SELECT * FROM papers WHERE id = ?').get(paperId);
  if (!paper) throw new Error('Paper not found');

  const attemptId = `att_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  const now = new Date().toISOString();
  const remainingSec = paper.duration_minutes * 60;

  runInTransaction((txDb) => {
    txDb.prepare(
      `INSERT INTO attempts (
        id, paper_id, exam_id, status, started_at, last_saved_at,
        current_index, remaining_sec, lang_mode, max_marks
      ) VALUES (?, ?, ?, 'in_progress', ?, ?, 0, ?, 'bilingual', ?)`
    ).run(attemptId, paperId, paper.exam_id, now, now, remainingSec, paper.max_marks);
  });

  syncAttemptToSupabase(attemptId).catch(() => {});

  return { attemptId, paperId, examId: paper.exam_id, startedAt: now, remainingSec };
}

/**
 * Self-healing recovery: if Render restarted with an ephemeral disk while a 2-hour test was open
 * (and before Supabase was configured), reconstructs the paper + attempt transparently from the
 * client's localStorage recovery snapshot using the verified question bank IDs!
 */
export function recoverPaperAndAttemptIfMissing(attemptId, recovery) {
  const db = getDb();
  const existing = db.prepare('SELECT * FROM attempts WHERE id = ?').get(attemptId);
  if (existing) return existing;
  if (!recovery || !recovery.paperId || !Array.isArray(recovery.questionIds) || !recovery.questionIds.length) {
    return null;
  }

  const examId = recovery.examId || 'up-tgt-commerce';
  const examCfg = loadExamConfig(examId);
  const marksCorrect = Number(recovery.marksCorrect) || examCfg.examPattern.marksCorrect;
  const marksIncorrect = Number(recovery.marksIncorrect ?? examCfg.examPattern.marksIncorrect);
  const durationMinutes = Number(recovery.durationMinutes) || examCfg.examPattern.durationMinutes;
  const now = new Date().toISOString();

  runInTransaction((txDb) => {
    const validIds = [];
    const checkQ = txDb.prepare('SELECT id FROM questions WHERE id = ?');
    for (const qid of recovery.questionIds) {
      if (checkQ.get(qid)) validIds.push(qid);
    }
    if (!validIds.length) return;

    const maxMarks = validIds.length * marksCorrect;
    const existingPaper = txDb.prepare('SELECT id FROM papers WHERE id = ?').get(recovery.paperId);
    if (!existingPaper) {
      txDb.prepare(
        `INSERT INTO papers (
          id, exam_id, title, mode, total_questions, duration_minutes,
          max_marks, marks_correct, marks_incorrect,
          ai_generated_count, bank_used_count, metadata_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`
      ).run(
        recovery.paperId,
        examId,
        recovery.title || 'Recovered Exam Paper',
        recovery.mode || 'full_mock',
        validIds.length,
        durationMinutes,
        maxMarks,
        marksCorrect,
        marksIncorrect,
        validIds.length,
        JSON.stringify({ recovered: true }),
        recovery.startedAt || now
      );

      const insPq = txDb.prepare('INSERT OR IGNORE INTO paper_questions (paper_id, q_order, question_id) VALUES (?, ?, ?)');
      validIds.forEach((qid, idx) => insPq.run(recovery.paperId, idx + 1, qid));
    }

    txDb.prepare(
      `INSERT OR IGNORE INTO attempts (
        id, paper_id, exam_id, status, started_at, last_saved_at,
        current_index, remaining_sec, lang_mode, time_spent_sec, max_marks
      ) VALUES (?, ?, ?, 'in_progress', ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      attemptId,
      recovery.paperId,
      examId,
      recovery.startedAt || now,
      now,
      Number(recovery.currentIndex) || 0,
      recovery.remainingSec ?? durationMinutes * 60,
      recovery.langMode || 'bilingual',
      Number(recovery.totalTimeSpentSec) || 0,
      maxMarks
    );
  });

  return db.prepare('SELECT * FROM attempts WHERE id = ?').get(attemptId);
}

/**
 * Auto-saves in-progress exam state (current question, remaining timer, language, all answers & Confident/Guess tags)
 * to SQLite AND Supabase so tab refreshes, browser restarts, and Render sleep cycles never lose progress!
 */
export async function saveAttemptProgress(attemptId, payload = {}) {
  let attempt = recoverPaperAndAttemptIfMissing(attemptId, payload.paperRecovery);
  if (!attempt) throw new Error('Attempt not found');
  if (attempt.status === 'submitted') {
    return { ok: true, attemptId, alreadySubmitted: true };
  }

  const db = getDb();
  const qOrderMap = new Map(
    db
      .prepare('SELECT question_id, q_order FROM paper_questions WHERE paper_id = ?')
      .all(attempt.paper_id)
      .map((r) => [r.question_id, r.q_order])
  );

  const now = new Date().toISOString();
  const currentIndex = Math.max(0, Number(payload.currentIndex) || 0);
  const remainingSec =
    payload.remainingSec !== undefined && payload.remainingSec !== null
      ? Math.max(0, Math.floor(Number(payload.remainingSec)))
      : attempt.remaining_sec;
  const langMode = ['bilingual', 'en', 'hi'].includes(payload.langMode) ? payload.langMode : attempt.lang_mode || 'bilingual';
  const totalTimeSec = Math.max(0, Math.floor(Number(payload.totalTimeSpentSec) || attempt.time_spent_sec || 0));
  const answers = Array.isArray(payload.answers) ? payload.answers : [];

  let answeredCount = 0;

  runInTransaction((txDb) => {
    txDb.prepare(
      `UPDATE attempts
       SET last_saved_at = ?,
           current_index = ?,
           remaining_sec = ?,
           lang_mode = ?,
           time_spent_sec = ?
       WHERE id = ? AND status = 'in_progress'`
    ).run(now, currentIndex, remainingSec, langMode, totalTimeSec, attemptId);

    const upsertAns = txDb.prepare(
      `INSERT INTO attempt_answers (
        attempt_id, question_id, q_order, selected_option, confidence_tag,
        marked_for_review, time_spent_sec
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(attempt_id, question_id) DO UPDATE SET
        selected_option = excluded.selected_option,
        confidence_tag = excluded.confidence_tag,
        marked_for_review = excluded.marked_for_review,
        time_spent_sec = excluded.time_spent_sec`
    );

    for (const a of answers) {
      const qOrder = qOrderMap.get(a.questionId);
      if (!qOrder) continue;
      const sel = ['A', 'B', 'C', 'D'].includes(a.selectedOption) ? a.selectedOption : null;
      if (sel) answeredCount++;
      const conf = a.confidenceTag === 'guess' ? 'guess' : 'confident';
      const rev = a.markedForReview ? 1 : 0;
      const tSec = Math.max(0, Math.floor(Number(a.timeSpentSec) || 0));
      upsertAns.run(attemptId, a.questionId, qOrder, sel, conf, rev, tSec);
    }
  });

  await syncAttemptToSupabase(attemptId);
  return { ok: true, attemptId, savedAt: now, answeredCount, remainingSec };
}

export function listInProgressAttempts(examId) {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT a.id, a.paper_id, a.exam_id, a.started_at, a.last_saved_at,
              a.current_index, a.remaining_sec, a.lang_mode, a.time_spent_sec,
              p.title, p.total_questions, p.duration_minutes, p.max_marks,
              (SELECT COUNT(*) FROM attempt_answers aa WHERE aa.attempt_id = a.id AND aa.selected_option IS NOT NULL) AS answered_count
       FROM attempts a
       JOIN papers p ON p.id = a.paper_id
       WHERE a.exam_id = ? AND a.status = 'in_progress'
       ORDER BY COALESCE(a.last_saved_at, a.started_at) DESC
       LIMIT 10`
    )
    .all(examId);

  return rows.map((r) => ({
    attemptId: r.id,
    paperId: r.paper_id,
    examId: r.exam_id,
    paperTitle: r.title,
    totalQuestions: r.total_questions,
    answeredCount: r.answered_count || 0,
    durationMinutes: r.duration_minutes,
    maxMarks: r.max_marks,
    currentIndex: r.current_index || 0,
    remainingSec: r.remaining_sec ?? r.duration_minutes * 60,
    langMode: r.lang_mode || 'bilingual',
    timeSpentSec: r.time_spent_sec || 0,
    startedAt: r.started_at,
    lastSavedAt: r.last_saved_at || r.started_at,
  }));
}

export function getAttemptResumeState(attemptId) {
  const db = getDb();
  const att = db.prepare('SELECT * FROM attempts WHERE id = ?').get(attemptId);
  if (!att) return null;
  const answers = db
    .prepare('SELECT * FROM attempt_answers WHERE attempt_id = ? ORDER BY q_order ASC')
    .all(attemptId)
    .map((r) => ({
      questionId: r.question_id,
      qOrder: r.q_order,
      selectedOption: r.selected_option,
      confidenceTag: r.confidence_tag || 'confident',
      markedForReview: Boolean(r.marked_for_review),
      timeSpentSec: r.time_spent_sec || 0,
    }));

  return {
    attemptId: att.id,
    paperId: att.paper_id,
    examId: att.exam_id,
    status: att.status,
    startedAt: att.started_at,
    lastSavedAt: att.last_saved_at || att.started_at,
    currentIndex: att.current_index || 0,
    remainingSec: att.remaining_sec,
    langMode: att.lang_mode || 'bilingual',
    timeSpentSec: att.time_spent_sec || 0,
    answers,
  };
}

/**
 * Evaluates a submitted test attempt (+3 correct, -1 incorrect, 0 unattempted),
 * persists per-question results & confidence tags (in SQLite + Supabase), and generates comprehensive
 * dual analytics (Performance + Confident vs Guess Calibration + Weak Subject/Topic Diagnosis).
 */
export async function submitAttempt(attemptId, payload = {}) {
  const existing = recoverPaperAndAttemptIfMissing(attemptId, payload.paperRecovery);
  if (!existing) throw new Error('Attempt not found');
  if (existing.status === 'submitted' && existing.analytics_json) {
    return JSON.parse(existing.analytics_json);
  }
  const analytics = computeAndSaveAttempt(attemptId, payload.answers || [], payload.totalTimeSpentSec, true);
  await syncAttemptToSupabase(attemptId);
  return analytics;
}

function computeAndSaveAttempt(attemptId, answersInput, totalTimeSpentSecInput, bumpQuestionCounters) {
  const db = getDb();
  const attempt = db.prepare('SELECT * FROM attempts WHERE id = ?').get(attemptId);
  if (!attempt) throw new Error('Attempt not found');

  const paper = db.prepare('SELECT * FROM papers WHERE id = ?').get(attempt.paper_id);
  const examCfg = loadExamConfig(paper.exam_id);
  const marksCorrect = paper.marks_correct; // +3
  const marksIncorrect = paper.marks_incorrect; // -1

  const paperQuestions = db
    .prepare(
      `SELECT pq.q_order, q.*
       FROM paper_questions pq
       JOIN questions q ON q.id = pq.question_id
       WHERE pq.paper_id = ?
       ORDER BY pq.q_order ASC`
    )
    .all(paper.id);

  const answersMap = new Map();
  for (const a of answersInput) {
    answersMap.set(a.questionId, a);
  }

  let correctCount = 0;
  let incorrectCount = 0;
  let unattemptedCount = 0;
  let totalScore = 0;

  // Confident vs Guess buckets
  const confStats = {
    confident: { total: 0, correct: 0, wrong: 0, netMarks: 0, totalTimeSec: 0 },
    guess: { total: 0, correct: 0, wrong: 0, netMarks: 0, totalTimeSec: 0 },
  };

  const sectionBuckets = new Map();
  const subjectBuckets = new Map();
  const topicBuckets = new Map();
  const difficultyBuckets = {
    easy: { total: 0, attempted: 0, correct: 0, wrong: 0, score: 0 },
    medium: { total: 0, attempted: 0, correct: 0, wrong: 0, score: 0 },
    hard: { total: 0, attempted: 0, correct: 0, wrong: 0, score: 0 },
  };
  const typeBuckets = {};

  const questionReviews = [];

  function ensureBucket(map, id, meta) {
    if (!map.has(id)) {
      map.set(id, {
        id,
        ...meta,
        total: 0,
        attempted: 0,
        correct: 0,
        incorrect: 0,
        unattempted: 0,
        score: 0,
        maxMarks: 0,
        confidentTotal: 0,
        confidentCorrect: 0,
        confidentWrong: 0,
        guessTotal: 0,
        guessCorrect: 0,
        guessWrong: 0,
        totalTimeSec: 0,
      });
    }
    return map.get(id);
  }

  return runInTransaction((txDb) => {
    txDb.prepare('DELETE FROM attempt_answers WHERE attempt_id = ?').run(attemptId);

    const insertAns = txDb.prepare(
      `INSERT INTO attempt_answers (
        attempt_id, question_id, q_order, selected_option, confidence_tag,
        marked_for_review, time_spent_sec, is_correct, marks_awarded
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const updateQStats = txDb.prepare(
      `UPDATE questions
       SET times_attempted = times_attempted + ?,
           times_correct = times_correct + ?
       WHERE id = ?`
    );

    for (const q of paperQuestions) {
      const userAns = answersMap.get(q.id) || {};
      const selected = ['A', 'B', 'C', 'D'].includes(userAns.selectedOption) ? userAns.selectedOption : null;
      const confTag = userAns.confidenceTag === 'guess' ? 'guess' : 'confident';
      const markedReview = userAns.markedForReview ? 1 : 0;
      const timeSec = Math.max(0, Number(userAns.timeSpentSec) || 0);

      let isCorrect = null;
      let marks = 0;

      if (selected === null) {
        unattemptedCount++;
      } else if (selected === q.correct_option) {
        isCorrect = 1;
        marks = marksCorrect;
        correctCount++;
      } else {
        isCorrect = 0;
        marks = marksIncorrect;
        incorrectCount++;
      }
      totalScore += marks;

      insertAns.run(attemptId, q.id, q.q_order, selected, confTag, markedReview, timeSec, isCorrect, marks);
      if (bumpQuestionCounters && selected !== null) {
        updateQStats.run(1, isCorrect === 1 ? 1 : 0, q.id);
      }

      // Accumulate confident vs guess
      if (selected !== null) {
        const cb = confStats[confTag];
        cb.total++;
        if (isCorrect === 1) cb.correct++;
        else cb.wrong++;
        cb.netMarks += marks;
        cb.totalTimeSec += timeSec;
      }

      const secMeta = examCfg._lookups.sectionMap.get(q.section_id);
      const subMeta = examCfg._lookups.subjectMap.get(q.subject_id);
      const topMeta = examCfg._lookups.topicMap.get(q.topic_id);

      const secB = ensureBucket(sectionBuckets, q.section_id, {
        name: secMeta?.name || q.section_id,
        nameHi: secMeta?.nameHi || '',
      });
      const subB = ensureBucket(subjectBuckets, q.subject_id, {
        name: subMeta?.name || q.subject_id,
        nameHi: subMeta?.nameHi || '',
        sectionId: q.section_id,
        sectionName: secMeta?.name || q.section_id,
      });
      const topB = ensureBucket(topicBuckets, q.topic_id, {
        name: topMeta?.name || q.topic_id,
        nameHi: topMeta?.nameHi || '',
        subjectId: q.subject_id,
        subjectName: subMeta?.name || q.subject_id,
        sectionId: q.section_id,
      });

      for (const b of [secB, subB, topB]) {
        b.total++;
        b.maxMarks += marksCorrect;
        b.score += marks;
        b.totalTimeSec += timeSec;
        if (selected === null) {
          b.unattempted++;
        } else {
          b.attempted++;
          if (isCorrect === 1) b.correct++;
          else b.incorrect++;
          if (confTag === 'confident') {
            b.confidentTotal++;
            if (isCorrect === 1) b.confidentCorrect++;
            else b.confidentWrong++;
          } else {
            b.guessTotal++;
            if (isCorrect === 1) b.guessCorrect++;
            else b.guessWrong++;
          }
        }
      }

      const dbkt = difficultyBuckets[q.difficulty] || difficultyBuckets.medium;
      dbkt.total++;
      dbkt.score += marks;
      if (selected !== null) {
        dbkt.attempted++;
        if (isCorrect === 1) dbkt.correct++;
        else dbkt.wrong++;
      }

      if (!typeBuckets[q.question_type]) {
        typeBuckets[q.question_type] = { type: q.question_type, total: 0, attempted: 0, correct: 0, wrong: 0, score: 0 };
      }
      const tbkt = typeBuckets[q.question_type];
      tbkt.total++;
      tbkt.score += marks;
      if (selected !== null) {
        tbkt.attempted++;
        if (isCorrect === 1) tbkt.correct++;
        else tbkt.wrong++;
      }

      let quadrant = 'unattempted';
      if (selected !== null) {
        if (confTag === 'confident' && isCorrect === 1) quadrant = 'confident_correct';
        else if (confTag === 'confident' && isCorrect === 0) quadrant = 'confident_wrong';
        else if (confTag === 'guess' && isCorrect === 1) quadrant = 'guess_correct';
        else quadrant = 'guess_wrong';
      }

      questionReviews.push({
        qOrder: q.q_order,
        questionId: q.id,
        sectionId: q.section_id,
        subjectId: q.subject_id,
        subjectName: subMeta?.name || q.subject_id,
        topicId: q.topic_id,
        topicName: topMeta?.name || q.topic_id,
        questionEn: q.question_en,
        questionHi: q.question_hi,
        optionsEn: { A: q.option_a_en, B: q.option_b_en, C: q.option_c_en, D: q.option_d_en },
        optionsHi: { A: q.option_a_hi, B: q.option_b_hi, C: q.option_c_hi, D: q.option_d_hi },
        correctOption: q.correct_option,
        selectedOption: selected,
        confidenceTag: selected !== null ? confTag : null,
        quadrant,
        isCorrect: isCorrect === 1,
        marksAwarded: round2(marks),
        timeSpentSec: timeSec,
        difficulty: q.difficulty,
        questionType: q.question_type,
        subtopicTag: q.subtopic_tag,
        source: q.source,
        explanationEn: q.explanation_en,
        explanationHi: q.explanation_hi,
      });
    }

    const totalQ = paperQuestions.length;
    totalScore = round2(totalScore);
    const attemptedCount = correctCount + incorrectCount;
    const accuracyPct = pct(correctCount, attemptedCount);
    const correctnessPct = pct(correctCount, totalQ);
    const scorePct = pct(totalScore, paper.max_marks);
    const totalTimeSec = Math.max(
      0,
      Number(totalTimeSpentSecInput) || attempt.time_spent_sec || questionReviews.reduce((a, r) => a + r.timeSpentSec, 0)
    );

    function finalizeGroup(map) {
      return [...map.values()].map((b) => {
        const roundedScore = round2(b.score);
        const acc = pct(b.correct, b.attempted);
        const corr = pct(b.correct, b.total);
        const sp = pct(roundedScore, b.maxMarks);
        const confAcc = pct(b.confidentCorrect, b.confidentTotal);
        const guessAcc = pct(b.guessCorrect, b.guessTotal);
        const misRate = b.attempted ? b.confidentWrong / b.attempted : 0;
        const guessRel = b.attempted ? b.guessTotal / b.attempted : 0;
        const practicePriority = round1(
          Math.max(0, Math.min(100, (100 - Math.max(0, sp)) * 0.55 + misRate * 100 * 0.30 + guessRel * 100 * 0.15))
        );
        const cls = classifySubjectStatus(sp, acc, b.confidentWrong, b.attempted, b.total);
        return {
          ...b,
          score: roundedScore,
          scorePct: sp,
          accuracyPct: acc,
          correctnessPct: corr,
          attemptRatePct: pct(b.attempted, b.total),
          confidentAccuracyPct: confAcc,
          guessAccuracyPct: guessAcc,
          avgTimeSec: b.total ? round1(b.totalTimeSec / b.total) : 0,
          practicePriority,
          status: cls.status,
          diagnosis: cls.diagnosis,
        };
      });
    }

    const sections = finalizeGroup(sectionBuckets);
    const subjects = finalizeGroup(subjectBuckets);
    const topics = finalizeGroup(topicBuckets);

    const confAccPct = pct(confStats.confident.correct, confStats.confident.total);
    const guessAccPct = pct(confStats.guess.correct, confStats.guess.total);
    const overconfidencePct = pct(confStats.confident.wrong, confStats.confident.total);
    confStats.confident.netMarks = round2(confStats.confident.netMarks);
    confStats.guess.netMarks = round2(confStats.guess.netMarks);
    const netGuessingGain = confStats.guess.netMarks;
    const scoreIfSkippedAllGuesses = round2(totalScore - netGuessingGain);
    const scoreIfNoConfidentErrors = round2(totalScore + confStats.confident.wrong * (marksCorrect - marksIncorrect));

    let calibrationScore = 100;
    if (attemptedCount > 0) {
      const confPenalty = overconfidencePct * 0.85;
      const underconfPenalty = confStats.guess.total > 0 && guessAccPct > 75 ? (guessAccPct - 75) * 0.4 : 0;
      calibrationScore = round1(Math.max(0, Math.min(100, 100 - confPenalty - underconfPenalty)));
    }

    const schemeLabel = `+${round2(marksCorrect)}/−${round2(Math.abs(marksIncorrect))}`;
    let guessingVerdict = 'No guesses recorded in this test.';
    if (confStats.guess.total > 0) {
      if (guessAccPct >= 35) {
        guessingVerdict = `Smart Elimination (+${netGuessingGain} marks gained): Your ${guessAccPct}% guess accuracy beats the 25% break-even threshold for ${schemeLabel} marking.`;
      } else if (guessAccPct >= 25) {
        guessingVerdict = `Break-Even Guessing (${netGuessingGain >= 0 ? '+' : ''}${netGuessingGain} marks): Your ${guessAccPct}% guess accuracy hovers right near the 25% break-even point. Only guess when you can eliminate 2+ options.`;
      } else {
        guessingVerdict = `Negative Marking Leak (${netGuessingGain} marks lost): Your ${guessAccPct}% guess accuracy is below the 25% break-even mark. Skipping those guesses would have boosted your score to ${scoreIfSkippedAllGuesses}/${paper.max_marks}.`;
      }
    }

    let readinessBand = 'Foundation Building';
    if (examCfg.examPattern.qualifyingOnly) {
      readinessBand =
        scorePct >= examCfg.examPattern.passingBenchmarkPct
          ? `QUALIFIED (${scorePct}% ≥ ${examCfg.examPattern.passingBenchmarkPct}%)`
          : `NOT QUALIFIED (${scorePct}% < ${examCfg.examPattern.passingBenchmarkPct}%)`;
    } else {
      if (scorePct >= examCfg.examPattern.selectionBenchmarkPct) readinessBand = 'Selection Zone (Top Merit)';
      else if (scorePct >= examCfg.examPattern.passingBenchmarkPct) readinessBand = 'Competitive Zone';
      else if (scorePct >= 50) readinessBand = 'Developing (Needs Targeted Practice)';
    }

    const weakSubjects = [...subjects]
      .sort((a, b) => b.practicePriority - a.practicePriority)
      .filter((s) => s.status !== 'strong')
      .slice(0, 6);

    const weakTopics = [...topics]
      .sort((a, b) => b.practicePriority - a.practicePriority)
      .filter((t) => t.scorePct < 75 || t.confidentWrong > 0)
      .slice(0, 10);

    const strongSubjects = [...subjects]
      .sort((a, b) => b.scorePct - a.scorePct)
      .filter((s) => s.scorePct >= 70)
      .slice(0, 5);

    const submittedAt = attempt.submitted_at || new Date().toISOString();

    const analytics = {
      attemptId,
      paperId: paper.id,
      paperTitle: paper.title,
      examId: paper.exam_id,
      examName: examCfg.name,
      submittedAt,
      markingScheme: { correct: marksCorrect, incorrect: marksIncorrect, unattempted: 0 },
      summary: {
        score: totalScore,
        maxMarks: paper.max_marks,
        scorePct,
        totalQuestions: totalQ,
        attemptedCount,
        correctCount,
        incorrectCount,
        unattemptedCount,
        accuracyPct,
        correctnessPct,
        attemptRatePct: pct(attemptedCount, totalQ),
        marksFromCorrect: round2(correctCount * marksCorrect),
        marksLostToNegative: round2(incorrectCount * Math.abs(marksIncorrect)),
        totalTimeSec,
        avgTimePerQSec: totalQ ? round1(totalTimeSec / totalQ) : 0,
        readinessBand,
        selectionTargetPct: examCfg.examPattern.selectionBenchmarkPct,
      },
      confidenceAnalysis: {
        confident: {
          ...confStats.confident,
          accuracyPct: confAccPct,
          avgTimeSec: confStats.confident.total ? round1(confStats.confident.totalTimeSec / confStats.confident.total) : 0,
        },
        guess: {
          ...confStats.guess,
          accuracyPct: guessAccPct,
          avgTimeSec: confStats.guess.total ? round1(confStats.guess.totalTimeSec / confStats.guess.total) : 0,
        },
        matrix: {
          mastery: confStats.confident.correct,
          misconceptions: confStats.confident.wrong,
          luckyGuesses: confStats.guess.correct,
          costlyGuesses: confStats.guess.wrong,
        },
        calibrationScore,
        overconfidencePct,
        netGuessingGain,
        breakEvenGuessPct: 25,
        scoreIfSkippedAllGuesses,
        scoreIfNoConfidentErrors,
        guessingVerdict,
      },
      sections,
      subjects,
      topics,
      difficultyBreakdown: Object.entries(difficultyBuckets).map(([level, b]) => ({
        level,
        ...b,
        score: round2(b.score),
        accuracyPct: pct(b.correct, b.attempted),
        correctnessPct: pct(b.correct, b.total),
      })),
      questionTypeBreakdown: Object.values(typeBuckets).map((b) => ({
        ...b,
        score: round2(b.score),
        accuracyPct: pct(b.correct, b.attempted),
        correctnessPct: pct(b.correct, b.total),
      })),
      recommendations: {
        weakSubjects,
        weakTopics,
        strongSubjects,
      },
      questionReviews,
    };

    txDb.prepare(
      `UPDATE attempts
       SET status = 'submitted',
           submitted_at = ?,
           time_spent_sec = ?,
           score = ?,
           correct_count = ?,
           incorrect_count = ?,
           unattempted_count = ?,
           accuracy_pct = ?,
           analytics_json = ?
       WHERE id = ?`
    ).run(
      submittedAt,
      totalTimeSec,
      totalScore,
      correctCount,
      incorrectCount,
      unattemptedCount,
      accuracyPct,
      JSON.stringify(analytics),
      attemptId
    );

    return analytics;
  });
}

export function recalculateAttempt(attemptId) {
  const db = getDb();
  const attempt = db.prepare('SELECT * FROM attempts WHERE id = ?').get(attemptId);
  if (!attempt || attempt.status !== 'submitted') return null;

  const savedRows = db
    .prepare('SELECT * FROM attempt_answers WHERE attempt_id = ? ORDER BY q_order ASC')
    .all(attemptId);

  const answers = savedRows.map((r) => ({
    questionId: r.question_id,
    selectedOption: r.selected_option,
    confidenceTag: r.confidence_tag,
    markedForReview: Boolean(r.marked_for_review),
    timeSpentSec: r.time_spent_sec,
  }));

  return computeAndSaveAttempt(attemptId, answers, attempt.time_spent_sec, false);
}

/**
 * Permanently updates a question's correct answer key (and optional explanation) in SQLite + disk JSON,
 * then recalculates ALL submitted attempts containing this question so scores & analytics stay 100% accurate!
 */
export function updateQuestionAnswerKey(questionId, { correctOption, explanationEn, explanationHi, activeAttemptId } = {}) {
  const cleanOpt = String(correctOption || '').trim().toUpperCase();
  if (!['A', 'B', 'C', 'D'].includes(cleanOpt)) {
    throw new Error('correctOption must be A, B, C, or D');
  }

  const db = getDb();
  const qRow = db.prepare('SELECT * FROM questions WHERE id = ?').get(questionId);
  if (!qRow) throw new Error('Question not found');

  const newExpEn = explanationEn !== undefined ? String(explanationEn).trim() : qRow.explanation_en;
  const newExpHi = explanationHi !== undefined ? String(explanationHi).trim() : qRow.explanation_hi;

  runInTransaction((txDb) => {
    txDb.prepare(
      `UPDATE questions
       SET correct_option = ?,
           explanation_en = ?,
           explanation_hi = ?,
           confidence_score = 1.0,
           source = 'user_verified'
       WHERE id = ?`
    ).run(cleanOpt, newExpEn, newExpHi, questionId);
  });

  // Persist permanently back to data/questions/<examId>/<subjectId>.json so re-seeding keeps the fix!
  try {
    const filePath = path.join(getQuestionsDir(qRow.exam_id), `${qRow.subject_id}.json`);
    if (fs.existsSync(filePath)) {
      const doc = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      const item = (doc.questions || []).find((q) => q.id === questionId);
      if (item) {
        item.correctOption = cleanOpt;
        item.explanationEn = newExpEn;
        item.explanationHi = newExpHi;
        item.confidenceScore = 1.0;
        item.source = 'user_verified';
        doc.updatedAt = new Date().toISOString();
        fs.writeFileSync(filePath, JSON.stringify(doc, null, 2));
      }
    }
  } catch {
    // non-fatal disk sync
  }

  // Find every submitted attempt containing this question and recalculate exact scores & calibration analytics
  const affected = db
    .prepare(
      `SELECT DISTINCT a.id
       FROM attempts a
       JOIN attempt_answers aa ON aa.attempt_id = a.id
       WHERE aa.question_id = ? AND a.status = 'submitted'`
    )
    .all(questionId);

  let activeAnalytics = null;
  for (const row of affected) {
    const updated = recalculateAttempt(row.id);
    syncAttemptToSupabase(row.id).catch(() => {});
    if (activeAttemptId && row.id === activeAttemptId) {
      activeAnalytics = updated;
    }
  }
  const updatedQ = db.prepare('SELECT * FROM questions WHERE id = ?').get(questionId);
  if (updatedQ) syncCustomQuestionsToSupabase([updatedQ]).catch(() => {});
  if (activeAttemptId && !activeAnalytics) {
    activeAnalytics = getAttemptAnalytics(activeAttemptId);
  }

  return {
    ok: true,
    questionId,
    previousOption: qRow.correct_option,
    correctOption: cleanOpt,
    recalculatedAttemptsCount: affected.length,
    analytics: activeAnalytics,
  };
}

/**
 * Updates the user's own selected option (A/B/C/D or null for unattempted) and/or confidence tag
 * (confident/guess) on a submitted attempt (ideal for correcting OMR scans or tagging hindsight confidence),
 * then recalculates the full attempt score, accuracy & calibration analytics and syncs to Supabase!
 */
export async function updateAttemptUserAnswer(attemptId, questionId, { selectedOption, confidenceTag } = {}) {
  const db = getDb();
  const attempt = db.prepare('SELECT * FROM attempts WHERE id = ?').get(attemptId);
  if (!attempt || attempt.status !== 'submitted') {
    throw new Error('Submitted attempt not found');
  }

  const row = db
    .prepare('SELECT * FROM attempt_answers WHERE attempt_id = ? AND question_id = ?')
    .get(attemptId, questionId);
  if (!row) throw new Error('Answer row not found for this question in attempt');

  let cleanSelected = row.selected_option;
  if (selectedOption !== undefined) {
    if (selectedOption === null || selectedOption === '' || String(selectedOption).toLowerCase() === 'null') {
      cleanSelected = null;
    } else {
      const up = String(selectedOption).trim().toUpperCase();
      if (!['A', 'B', 'C', 'D'].includes(up)) throw new Error('selectedOption must be A, B, C, D, or null');
      cleanSelected = up;
    }
  }
  const cleanConf =
    confidenceTag !== undefined
      ? confidenceTag === 'guess'
        ? 'guess'
        : 'confident'
      : row.confidence_tag || 'confident';

  runInTransaction((txDb) => {
    txDb.prepare(
      `UPDATE attempt_answers
       SET selected_option = ?,
           confidence_tag = ?
       WHERE attempt_id = ? AND question_id = ?`
    ).run(cleanSelected, cleanConf, attemptId, questionId);
  });

  const analytics = recalculateAttempt(attemptId);
  await syncAttemptToSupabase(attemptId);
  return {
    ok: true,
    attemptId,
    questionId,
    selectedOption: cleanSelected,
    confidenceTag: cleanConf,
    analytics,
  };
}

export function getAttemptAnalytics(attemptId) {
  const db = getDb();
  const row = db.prepare('SELECT analytics_json FROM attempts WHERE id = ?').get(attemptId);
  if (!row || !row.analytics_json) return null;
  return JSON.parse(row.analytics_json);
}

/**
 * Deletes a test attempt completely and rolls back per-question attempt/correct counters
 * so demo or practice attempts never pollute real test analytics.
 */
export function deleteAttempt(attemptId) {
  return runInTransaction((db) => {
    const attempt = db.prepare('SELECT * FROM attempts WHERE id = ?').get(attemptId);
    if (!attempt) throw new Error('Attempt not found');

    const answers = db
      .prepare('SELECT question_id, selected_option, is_correct FROM attempt_answers WHERE attempt_id = ?')
      .all(attemptId);

    const rollbackQ = db.prepare(
      `UPDATE questions
       SET times_attempted = MAX(0, times_attempted - ?),
           times_correct = MAX(0, times_correct - ?)
       WHERE id = ?`
    );

    for (const a of answers) {
      if (a.selected_option !== null) {
        rollbackQ.run(1, a.is_correct === 1 ? 1 : 0, a.question_id);
      }
    }

    db.prepare('DELETE FROM attempt_answers WHERE attempt_id = ?').run(attemptId);
    db.prepare('DELETE FROM attempts WHERE id = ?').run(attemptId);
    deleteAttemptFromSupabase(attemptId).catch(() => {});
    return { ok: true, deletedAttemptId: attemptId, paperId: attempt.paper_id };
  });
}

export function getOverallProgress(examId) {
  const db = getDb();
  const examCfg = loadExamConfig(examId);

  const attempts = db
    .prepare(
      `SELECT a.id, a.paper_id, p.title, p.mode, p.total_questions,
              a.submitted_at, a.score, a.max_marks, a.correct_count, a.incorrect_count,
              a.unattempted_count, a.accuracy_pct, a.time_spent_sec
       FROM attempts a
       JOIN papers p ON p.id = a.paper_id
       WHERE a.exam_id = ? AND a.status = 'submitted'
       ORDER BY a.submitted_at DESC
       LIMIT 30`
    )
    .all(examId);

  const subjectAgg = db
    .prepare(
      `SELECT q.subject_id,
              COUNT(*) AS total,
              SUM(CASE WHEN aa.selected_option IS NOT NULL THEN 1 ELSE 0 END) AS attempted,
              SUM(CASE WHEN aa.is_correct = 1 THEN 1 ELSE 0 END) AS correct,
              SUM(CASE WHEN aa.is_correct = 0 THEN 1 ELSE 0 END) AS wrong,
              SUM(COALESCE(aa.marks_awarded, 0)) AS score,
              SUM(CASE WHEN aa.confidence_tag = 'confident' AND aa.selected_option IS NOT NULL THEN 1 ELSE 0 END) AS conf_total,
              SUM(CASE WHEN aa.confidence_tag = 'confident' AND aa.is_correct = 1 THEN 1 ELSE 0 END) AS conf_correct,
              SUM(CASE WHEN aa.confidence_tag = 'confident' AND aa.is_correct = 0 THEN 1 ELSE 0 END) AS conf_wrong,
              SUM(CASE WHEN aa.confidence_tag = 'guess' AND aa.selected_option IS NOT NULL THEN 1 ELSE 0 END) AS guess_total,
              SUM(CASE WHEN aa.confidence_tag = 'guess' AND aa.is_correct = 1 THEN 1 ELSE 0 END) AS guess_correct
       FROM attempt_answers aa
       JOIN attempts a ON a.id = aa.attempt_id
       JOIN questions q ON q.id = aa.question_id
       WHERE a.exam_id = ? AND a.status = 'submitted'
       GROUP BY q.subject_id`
    )
    .all(examId);

  const subjectMastery = subjectAgg.map((r) => {
    const meta = examCfg._lookups.subjectMap.get(r.subject_id);
    const acc = pct(r.correct, r.attempted);
    const sp = pct(r.score, r.total * examCfg.examPattern.marksCorrect);
    return {
      subjectId: r.subject_id,
      subjectName: meta?.name || r.subject_id,
      sectionId: meta?.sectionId || '',
      total: r.total,
      attempted: r.attempted,
      correct: r.correct,
      wrong: r.wrong,
      accuracyPct: acc,
      scorePct: sp,
      confidentAccuracyPct: pct(r.conf_correct, r.conf_total),
      guessAccuracyPct: pct(r.guess_correct, r.guess_total),
      confidentWrong: r.conf_wrong,
    };
  });

  subjectMastery.sort((a, b) => a.scorePct - b.scorePct);

  return {
    totalAttempts: attempts.length,
    avgScorePct: attempts.length
      ? round1(attempts.reduce((a, r) => a + pct(r.score, r.max_marks), 0) / attempts.length)
      : 0,
    avgAccuracyPct: attempts.length
      ? round1(attempts.reduce((a, r) => a + (r.accuracy_pct || 0), 0) / attempts.length)
      : 0,
    recentAttempts: attempts.map((a) => ({
      ...a,
      scorePct: pct(a.score, a.max_marks),
    })),
    subjectMastery,
  };
}
