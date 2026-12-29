import './env.mjs';
import { runInTransaction, getDb } from './db.mjs';

const DEFAULT_SUPABASE_URL = 'https://rudjdpnltcenvipuqerf.supabase.co';

function getConfig() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY || '';
  const url = (process.env.SUPABASE_URL || (key ? DEFAULT_SUPABASE_URL : '')).replace(/\/+$/, '');
  return { url, key };
}

export function isSupabaseConfigured() {
  const { url, key } = getConfig();
  return Boolean(url && key);
}

async function sbFetch(pathAndQuery, { method = 'GET', body, headers = {}, retries = 2 } = {}) {
  const { url, key } = getConfig();
  if (!url || !key) return null;

  let lastErr;
  for (let attempt = 1; attempt <= retries + 1; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const res = await fetch(`${url}/rest/v1/${pathAndQuery}`, {
        method,
        headers: {
          apikey: key,
          Authorization: `Bearer ${key}`,
          'Content-Type': 'application/json',
          ...headers,
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (!res.ok) {
        const text = await res.text().catch(() => '');
        const err = new Error(`Supabase ${method} ${pathAndQuery} -> HTTP ${res.status}: ${text.slice(0, 240)}`);
        if ((res.status === 429 || res.status >= 500) && attempt <= retries) {
          await new Promise((r) => setTimeout(r, 600 * attempt));
          lastErr = err;
          continue;
        }
        throw err;
      }

      if (res.status === 204) return null;
      const text = await res.text();
      return text ? JSON.parse(text) : null;
    } catch (err) {
      clearTimeout(timer);
      lastErr = err;
      if (attempt <= retries) {
        await new Promise((r) => setTimeout(r, 600 * attempt));
        continue;
      }
    }
  }
  throw lastErr;
}

async function fetchAllRows(table, orderCol = null) {
  const pageSize = 1000;
  let offset = 0;
  const all = [];
  while (true) {
    const q = orderCol ? `${table}?select=*&order=${encodeURIComponent(orderCol)}` : `${table}?select=*`;
    const rows = await sbFetch(q, {
      headers: {
        Range: `${offset}-${offset + pageSize - 1}`,
        'Range-Unit': 'items',
      },
    });
    if (!Array.isArray(rows) || rows.length === 0) break;
    all.push(...rows);
    if (rows.length < pageSize) break;
    offset += pageSize;
  }
  return all;
}

/**
 * Hydrates local SQLite from Supabase on startup (after Render cold-start/redeploy).
 * Restores custom/edited questions, generated papers, in-progress attempts, and submitted history.
 */
export async function hydrateSqliteFromSupabase() {
  if (!isSupabaseConfigured()) {
    return { configured: false, papers: 0, attempts: 0, customQuestions: 0 };
  }

  try {
    const [customQs, papers, paperQs, attempts, attemptAnswers, userStateRows, savedNotes, savedDiagrams] = await Promise.all([
      fetchAllRows('ef_questions_custom'),
      fetchAllRows('ef_papers', 'created_at.asc'),
      fetchAllRows('ef_paper_questions'),
      fetchAllRows('ef_attempts', 'started_at.asc'),
      fetchAllRows('ef_attempt_answers'),
      fetchAllRows('ef_user_state').catch(() => []),
      fetchAllRows('ef_saved_notes', 'created_at.desc').catch(() => []),
      fetchAllRows('ef_saved_diagrams', 'created_at.desc').catch(() => []),
    ]);

    runInTransaction((db) => {
      if (customQs.length) {
        const qStmt = db.prepare(`
          INSERT INTO questions (
            id, exam_id, section_id, subject_id, topic_id,
            question_en, question_hi,
            option_a_en, option_b_en, option_c_en, option_d_en,
            option_a_hi, option_b_hi, option_c_hi, option_d_hi,
            correct_option, explanation_en, explanation_hi,
            difficulty, question_type, subtopic_tag,
            source, verified, confidence_score, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            correct_option = excluded.correct_option,
            explanation_en = excluded.explanation_en,
            explanation_hi = excluded.explanation_hi,
            source = excluded.source,
            verified = excluded.verified,
            confidence_score = excluded.confidence_score
        `);
        for (const q of customQs) {
          qStmt.run(
            q.id, q.exam_id, q.section_id, q.subject_id, q.topic_id,
            q.question_en, q.question_hi,
            q.option_a_en, q.option_b_en, q.option_c_en, q.option_d_en,
            q.option_a_hi, q.option_b_hi, q.option_c_hi, q.option_d_hi,
            q.correct_option, q.explanation_en || '', q.explanation_hi || '',
            q.difficulty || 'medium', q.question_type || 'conceptual', q.subtopic_tag || '',
            q.source || 'user_verified', q.verified ?? 1, q.confidence_score ?? 1.0,
            q.updated_at || new Date().toISOString()
          );
        }
      }

      if (papers.length) {
        const pStmt = db.prepare(`
          INSERT INTO papers (
            id, exam_id, title, mode, total_questions, duration_minutes,
            max_marks, marks_correct, marks_incorrect,
            ai_generated_count, bank_used_count, metadata_json, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            title = excluded.title,
            metadata_json = excluded.metadata_json
        `);
        for (const p of papers) {
          pStmt.run(
            p.id, p.exam_id, p.title, p.mode, p.total_questions, p.duration_minutes,
            p.max_marks, p.marks_correct, p.marks_incorrect,
            p.ai_generated_count || 0, p.bank_used_count || 0,
            p.metadata_json || '{}', p.created_at
          );
        }
      }

      if (paperQs.length) {
        const pqStmt = db.prepare(`
          INSERT OR IGNORE INTO paper_questions (paper_id, q_order, question_id)
          VALUES (?, ?, ?)
        `);
        const existsQ = db.prepare('SELECT 1 FROM questions WHERE id = ?');
        for (const pq of paperQs) {
          if (existsQ.get(pq.question_id)) {
            pqStmt.run(pq.paper_id, pq.q_order, pq.question_id);
          }
        }
      }

      if (attempts.length) {
        const aStmt = db.prepare(`
          INSERT INTO attempts (
            id, paper_id, exam_id, status, started_at, submitted_at,
            last_saved_at, current_index, remaining_sec, lang_mode,
            time_spent_sec, score, max_marks, correct_count, incorrect_count,
            unattempted_count, accuracy_pct, analytics_json
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            status = excluded.status,
            submitted_at = excluded.submitted_at,
            last_saved_at = excluded.last_saved_at,
            current_index = excluded.current_index,
            remaining_sec = excluded.remaining_sec,
            lang_mode = excluded.lang_mode,
            time_spent_sec = excluded.time_spent_sec,
            score = excluded.score,
            correct_count = excluded.correct_count,
            incorrect_count = excluded.incorrect_count,
            unattempted_count = excluded.unattempted_count,
            accuracy_pct = excluded.accuracy_pct,
            analytics_json = excluded.analytics_json
        `);
        for (const a of attempts) {
          aStmt.run(
            a.id, a.paper_id, a.exam_id, a.status, a.started_at, a.submitted_at || null,
            a.last_saved_at || a.started_at, a.current_index || 0, a.remaining_sec ?? null,
            a.lang_mode || 'bilingual', a.time_spent_sec || 0, a.score ?? null,
            a.max_marks ?? null, a.correct_count ?? null, a.incorrect_count ?? null,
            a.unattempted_count ?? null, a.accuracy_pct ?? null, a.analytics_json || null
          );
        }
      }

      if (attemptAnswers.length) {
        const aaStmt = db.prepare(`
          INSERT INTO attempt_answers (
            attempt_id, question_id, q_order, selected_option, confidence_tag,
            marked_for_review, time_spent_sec, is_correct, marks_awarded
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(attempt_id, question_id) DO UPDATE SET
            selected_option = excluded.selected_option,
            confidence_tag = excluded.confidence_tag,
            marked_for_review = excluded.marked_for_review,
            time_spent_sec = excluded.time_spent_sec,
            is_correct = excluded.is_correct,
            marks_awarded = excluded.marks_awarded
        `);
        const existsQ = db.prepare('SELECT 1 FROM questions WHERE id = ?');
        for (const aa of attemptAnswers) {
          if (existsQ.get(aa.question_id)) {
            aaStmt.run(
              aa.attempt_id, aa.question_id, aa.q_order, aa.selected_option || null,
              aa.confidence_tag || 'confident', aa.marked_for_review ? 1 : 0,
              aa.time_spent_sec || 0, aa.is_correct ?? null, aa.marks_awarded ?? null
            );
          }
        }
      }

      if (userStateRows.length) {
        const stStmt = db.prepare(`
          INSERT INTO user_state (state_key, value_json, updated_at)
          VALUES (?, ?, ?)
          ON CONFLICT(state_key) DO UPDATE SET
            value_json = excluded.value_json,
            updated_at = excluded.updated_at
        `);
        for (const r of userStateRows) {
          stStmt.run(
            r.state_key,
            typeof r.value_json === 'string' ? r.value_json : JSON.stringify(r.value_json ?? {}),
            r.updated_at || new Date().toISOString()
          );
        }
      }

      if (savedNotes.length) {
        const nStmt = db.prepare(`
          INSERT INTO saved_notes (id, edition_title, focus_area, executive_summary, analysis_json, created_at)
          VALUES (?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            edition_title = excluded.edition_title,
            focus_area = excluded.focus_area,
            executive_summary = excluded.executive_summary,
            analysis_json = excluded.analysis_json
        `);
        for (const n of savedNotes) {
          nStmt.run(
            n.id,
            n.edition_title,
            n.focus_area || '',
            n.executive_summary || '',
            typeof n.analysis_json === 'string' ? n.analysis_json : JSON.stringify(n.analysis_json ?? {}),
            n.created_at || new Date().toISOString()
          );
        }
      }

      if (savedDiagrams.length) {
        const dStmt = db.prepare(`
          INSERT INTO saved_diagrams (id, title, style, track, svg, created_at)
          VALUES (?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            title = excluded.title,
            style = excluded.style,
            track = excluded.track,
            svg = excluded.svg
        `);
        for (const d of savedDiagrams) {
          dStmt.run(d.id, d.title, d.style || 'auto', d.track || 'upsc', d.svg, d.created_at || new Date().toISOString());
        }
      }

      // Recompute served/attempted/correct counts cleanly from restored history
      db.exec(`
        UPDATE questions SET
          times_served = (SELECT COUNT(*) FROM paper_questions pq WHERE pq.question_id = questions.id),
          times_attempted = (
            SELECT COUNT(*) FROM attempt_answers aa
            JOIN attempts a ON a.id = aa.attempt_id
            WHERE aa.question_id = questions.id AND a.status = 'submitted' AND aa.selected_option IS NOT NULL
          ),
          times_correct = (
            SELECT COUNT(*) FROM attempt_answers aa
            JOIN attempts a ON a.id = aa.attempt_id
            WHERE aa.question_id = questions.id AND a.status = 'submitted' AND aa.is_correct = 1
          );
      `);
    });

    console.log(
      `[Supabase] Hydrated SQLite cleanly: ${papers.length} papers, ${attempts.length} attempts, ${customQs.length} custom/edited Qs, ${userStateRows.length} state keys, ${savedNotes.length} notes, ${savedDiagrams.length} diagrams.`
    );
    return {
      configured: true,
      papers: papers.length,
      attempts: attempts.length,
      customQuestions: customQs.length,
      stateKeys: userStateRows.length,
      savedNotes: savedNotes.length,
      savedDiagrams: savedDiagrams.length,
    };
  } catch (err) {
    console.error('[Supabase] Hydration warning (continuing with local SQLite):', err.message);
    return { configured: true, error: err.message };
  }
}

export async function syncCustomQuestionsToSupabase(questionRows) {
  if (!isSupabaseConfigured() || !questionRows?.length) return;
  try {
    const payload = questionRows.map((q) => ({
      id: q.id,
      exam_id: q.exam_id ?? q.examId,
      section_id: q.section_id ?? q.sectionId,
      subject_id: q.subject_id ?? q.subjectId,
      topic_id: q.topic_id ?? q.topicId,
      question_en: q.question_en ?? q.questionEn,
      question_hi: q.question_hi ?? q.questionHi,
      option_a_en: q.option_a_en ?? q.optionsEn?.A,
      option_b_en: q.option_b_en ?? q.optionsEn?.B,
      option_c_en: q.option_c_en ?? q.optionsEn?.C,
      option_d_en: q.option_d_en ?? q.optionsEn?.D,
      option_a_hi: q.option_a_hi ?? q.optionsHi?.A,
      option_b_hi: q.option_b_hi ?? q.optionsHi?.B,
      option_c_hi: q.option_c_hi ?? q.optionsHi?.C,
      option_d_hi: q.option_d_hi ?? q.optionsHi?.D,
      correct_option: q.correct_option ?? q.correctOption,
      explanation_en: q.explanation_en ?? q.explanationEn ?? '',
      explanation_hi: q.explanation_hi ?? q.explanationHi ?? '',
      difficulty: q.difficulty || 'medium',
      question_type: q.question_type ?? q.questionType ?? 'conceptual',
      subtopic_tag: q.subtopic_tag ?? q.subtopicTag ?? '',
      source: q.source || 'user_verified',
      verified: q.verified ? 1 : 0,
      confidence_score: q.confidence_score ?? q.confidenceScore ?? 1.0,
      updated_at: new Date().toISOString(),
    }));
    await sbFetch('ef_questions_custom?on_conflict=id', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: payload,
    });
  } catch (err) {
    console.warn('[Supabase] syncCustomQuestions error:', err.message);
  }
}

export async function syncPaperToSupabase(paperId) {
  if (!isSupabaseConfigured()) return;
  try {
    const db = getDb();
    const paper = db.prepare('SELECT * FROM papers WHERE id = ?').get(paperId);
    if (!paper) return;
    const pqs = db.prepare('SELECT paper_id, q_order, question_id FROM paper_questions WHERE paper_id = ?').all(paperId);

    await sbFetch('ef_papers?on_conflict=id', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: [paper],
    });
    if (pqs.length) {
      await sbFetch('ef_paper_questions?on_conflict=paper_id,q_order', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: pqs,
      });
    }
  } catch (err) {
    console.warn('[Supabase] syncPaper error:', err.message);
  }
}

export async function syncAttemptToSupabase(attemptId) {
  if (!isSupabaseConfigured()) return;
  try {
    const db = getDb();
    const attempt = db.prepare('SELECT * FROM attempts WHERE id = ?').get(attemptId);
    if (!attempt) return;
    const answers = db.prepare('SELECT * FROM attempt_answers WHERE attempt_id = ?').all(attemptId);

    // Ensure parent paper exists in Supabase first
    const paper = db.prepare('SELECT * FROM papers WHERE id = ?').get(attempt.paper_id);
    if (paper) {
      await sbFetch('ef_papers?on_conflict=id', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: [paper],
      });
      const pqs = db
        .prepare('SELECT paper_id, q_order, question_id FROM paper_questions WHERE paper_id = ?')
        .all(attempt.paper_id);
      if (pqs.length) {
        await sbFetch('ef_paper_questions?on_conflict=paper_id,q_order', {
          method: 'POST',
          headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
          body: pqs,
        });
      }
    }

    await sbFetch('ef_attempts?on_conflict=id', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: [attempt],
    });

    if (answers.length) {
      await sbFetch('ef_attempt_answers?on_conflict=attempt_id,question_id', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: answers,
      });
    }
  } catch (err) {
    console.warn('[Supabase] syncAttempt error:', err.message);
  }
}

export async function deleteAttemptFromSupabase(attemptId) {
  if (!isSupabaseConfigured()) return;
  try {
    await sbFetch(`ef_attempts?id=eq.${encodeURIComponent(attemptId)}`, { method: 'DELETE' });
  } catch (err) {
    console.warn('[Supabase] deleteAttempt error:', err.message);
  }
}

export async function deletePaperFromSupabase(paperId) {
  if (!isSupabaseConfigured()) return;
  try {
    await sbFetch(`ef_papers?id=eq.${encodeURIComponent(paperId)}`, { method: 'DELETE' });
  } catch (err) {
    console.warn('[Supabase] deletePaper error:', err.message);
  }
}

/* ==================== UNIFIED CLOUD STATE (ef_user_state, ef_saved_notes, ef_saved_diagrams) ==================== */

export async function syncUserStateToSupabase(stateKey, valueObj) {
  if (!isSupabaseConfigured()) return;
  try {
    await sbFetch('ef_user_state?on_conflict=state_key', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: [
        {
          state_key: stateKey,
          value_json: valueObj ?? {},
          updated_at: new Date().toISOString(),
        },
      ],
    });
  } catch (err) {
    console.warn('[Supabase] syncUserState error:', err.message);
  }
}

export async function pullSavedNotesFromSupabase() {
  if (!isSupabaseConfigured()) return { ok: false, configured: false };
  try {
    const savedNotes = await fetchAllRows('ef_saved_notes', 'created_at.desc');
    runInTransaction((db) => {
      const nStmt = db.prepare(`
        INSERT INTO saved_notes (id, edition_title, focus_area, executive_summary, analysis_json, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          edition_title = excluded.edition_title,
          focus_area = excluded.focus_area,
          executive_summary = excluded.executive_summary,
          analysis_json = excluded.analysis_json
      `);
      for (const n of savedNotes) {
        nStmt.run(
          n.id,
          n.edition_title,
          n.focus_area || '',
          n.executive_summary || '',
          typeof n.analysis_json === 'string' ? n.analysis_json : JSON.stringify(n.analysis_json ?? {}),
          n.created_at || new Date().toISOString()
        );
      }
    });
    return { ok: true, count: savedNotes.length };
  } catch (err) {
    console.warn('[Supabase] pullSavedNotes error:', err.message);
    return { ok: false, error: err.message };
  }
}

export async function syncSavedNoteToSupabase(note) {
  if (!isSupabaseConfigured() || !note?.id) return { ok: false, configured: false };
  try {
    await sbFetch('ef_saved_notes?on_conflict=id', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: [
        {
          id: note.id,
          edition_title: note.editionTitle || note.edition_title || 'Daily Edition',
          focus_area: note.focusArea || note.focus_area || '',
          executive_summary: note.executiveSummary || note.executive_summary || '',
          analysis_json: note.analysis || note.analysis_json || {},
          created_at: note.createdAt || note.created_at || new Date().toISOString(),
        },
      ],
    });
    return { ok: true };
  } catch (err) {
    console.warn('[Supabase] syncSavedNote error:', err.message);
    return { ok: false, error: err.message };
  }
}

export async function deleteSavedNoteFromSupabase(noteId) {
  if (!isSupabaseConfigured()) return { ok: false, configured: false };
  try {
    await sbFetch(`ef_saved_notes?id=eq.${encodeURIComponent(noteId)}`, { method: 'DELETE' });
    return { ok: true };
  } catch (err) {
    console.warn('[Supabase] deleteSavedNote error:', err.message);
    return { ok: false, error: err.message };
  }
}

export async function syncSavedDiagramToSupabase(diagram) {
  if (!isSupabaseConfigured() || !diagram?.id) return;
  try {
    await sbFetch('ef_saved_diagrams?on_conflict=id', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: [
        {
          id: diagram.id,
          title: diagram.title || 'Diagram',
          style: diagram.style || 'auto',
          track: diagram.track || 'upsc',
          svg: diagram.svg,
          created_at: diagram.createdAt || diagram.created_at || new Date().toISOString(),
        },
      ],
    });
  } catch (err) {
    console.warn('[Supabase] syncSavedDiagram error:', err.message);
  }
}

export async function deleteSavedDiagramFromSupabase(diagramId) {
  if (!isSupabaseConfigured()) return;
  try {
    await sbFetch(`ef_saved_diagrams?id=eq.${encodeURIComponent(diagramId)}`, { method: 'DELETE' });
  } catch (err) {
    console.warn('[Supabase] deleteSavedDiagram error:', err.message);
  }
}
