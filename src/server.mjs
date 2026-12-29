import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import './env.mjs';
import { ROOT_DIR } from './env.mjs';
import {
  listExams,
  loadExamConfig,
  loadTheoryForExam,
  getQuestionsDir,
} from './configLoader.mjs';
import { getDb, getBankSummary, upsertQuestions, rowToQuestion, runInTransaction } from './db.mjs';
import { isAIConfigured } from './aiClient.mjs';
import {
  generatePaper,
  getPaperById,
  listPapers,
  deletePaper,
  generateAndVerifyForTopic,
  getWeakTopicsForExam,
} from './paperEngine.mjs';
import {
  startAttempt,
  submitAttempt,
  saveAttemptProgress,
  listInProgressAttempts,
  getAttemptResumeState,
  getAttemptAnalytics,
  getOverallProgress,
  updateQuestionAnswerKey,
  updateAttemptUserAnswer,
  deleteAttempt,
} from './analyticsEngine.mjs';
import {
  hydrateSqliteFromSupabase,
  isSupabaseConfigured,
  syncUserStateToSupabase,
  pullSavedNotesFromSupabase,
  syncSavedNoteToSupabase,
  deleteSavedNoteFromSupabase,
  syncSavedDiagramToSupabase,
  deleteSavedDiagramFromSupabase,
} from './supabaseStore.mjs';
import { syncImportedTests } from './importedTests.mjs';
import { syncPyqPapers, listPyqPapers } from './pyqPapers.mjs';
import {
  runMultiAgentAssistant,
  analyzeNewspaperContent,
  searchGoogleNews,
  searchWikipedia,
  searchWebDuckDuckGo,
} from './webAgents.mjs';
import { generateVisualDiagram, PRESET_DIAGRAMS } from './diagramEngine.mjs';

const PORT = Number(process.env.PORT || 3080);
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 25_000_000) {
        reject(new Error('Request body too large'));
      }
    });
    req.on('end', () => {
      if (!raw.trim()) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Invalid JSON payload'));
      }
    });
    req.on('error', reject);
  });
}

function syncDiskBankToDb(examId) {
  const dir = getQuestionsDir(examId);
  if (!fs.existsSync(dir)) return 0;
  let count = 0;
  for (const file of fs.readdirSync(dir)) {
    if (!file.endsWith('.json')) continue;
    try {
      const doc = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
      const qs = (doc.questions || []).filter((q) => q.verified !== false);
      if (qs.length) count += upsertQuestions(qs);
    } catch {
      // ignore partial file during background write
    }
  }
  return count;
}

function serveStatic(req, res, pathname) {
  let rel = pathname === '/' ? '/index.html' : pathname;
  rel = path.normalize(rel).replace(/^(\.\.[/\\])+/, '');
  const fullPath = path.join(PUBLIC_DIR, rel);
  if (!fullPath.startsWith(PUBLIC_DIR) || !fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
    const fallback = path.join(PUBLIC_DIR, 'index.html');
    if (fs.existsSync(fallback)) {
      const html = fs.readFileSync(fallback);
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(html);
      return;
    }
    sendJson(res, 404, { error: 'Not found' });
    return;
  }
  const ext = path.extname(fullPath);
  const content = fs.readFileSync(fullPath);
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
  res.end(content);
}

async function handleApi(req, res, url) {
  const method = req.method;
  const p = url.pathname;

  // Health check
  if (method === 'GET' && p === '/api/health') {
    return sendJson(res, 200, {
      ok: true,
      aiConfigured: isAIConfigured(),
      supabaseConfigured: isSupabaseConfigured(),
      timestamp: new Date().toISOString(),
    });
  }

  // List registered exams
  if (method === 'GET' && p === '/api/exams') {
    return sendJson(res, 200, { exams: listExams() });
  }

  // Blueprint + Bank health stats
  let m = p.match(/^\/api\/exams\/([^/]+)\/blueprint$/);
  if (method === 'GET' && m) {
    const examId = decodeURIComponent(m[1]);
    const cfg = loadExamConfig(examId);
    const bank = getBankSummary(examId);
    const theory = loadTheoryForExam(examId);

    const subMap = new Map(bank.bySubject.map((s) => [s.subject_id, s]));
    const topMap = new Map(bank.byTopic.map((t) => [t.topic_id, t]));

    const enrichedSections = cfg.sections.map((sec) => ({
      ...sec,
      subjects: sec.subjects.map((sub) => {
        const sb = subMap.get(sub.id) || { total: 0, verifiedCount: 0, unseenCount: 0 };
        const topics = sub.topics.map((t) => {
          const tb = topMap.get(t.id) || { total: 0, verifiedCount: 0, unseenCount: 0 };
          return {
            ...t,
            bankTotal: tb.total || 0,
            verifiedCount: tb.verifiedCount || 0,
            unseenCount: tb.unseenCount || 0,
            hasTheory: Boolean(theory[sub.id]?.topics?.some((x) => x.topicId === t.id)),
          };
        });
        const nonRepeatingPapers = topics.length
          ? Math.min(...topics.map((t) => Math.floor(t.verifiedCount / Math.max(1, t.quota))))
          : 0;
        return {
          ...sub,
          bankTotal: sb.total || 0,
          verifiedCount: sb.verifiedCount || 0,
          unseenCount: sb.unseenCount || 0,
          nonRepeatingPapers,
          hasTheory: Boolean(theory[sub.id]),
          topics,
        };
      }),
    }));

    const fullPapersPossible = enrichedSections.flatMap((s) => s.subjects).length
      ? Math.min(...enrichedSections.flatMap((s) => s.subjects).map((sub) => sub.nonRepeatingPapers))
      : 0;

    return sendJson(res, 200, {
      exam: {
        id: cfg.id,
        name: cfg.name,
        nameHi: cfg.nameHi,
        conductingBody: cfg.conductingBody,
        subjectCode: cfg.subjectCode,
        advtReference: cfg.advtReference,
        examPattern: cfg.examPattern,
        difficultyDistribution: cfg.difficultyDistribution,
        questionTypeDistribution: cfg.questionTypeDistribution,
      },
      aiConfigured: isAIConfigured(),
      bankTotals: {
        total: bank.totals?.total || 0,
        verifiedCount: bank.totals?.verifiedCount || 0,
        unseenCount: bank.totals?.unseenCount || 0,
        liveAiCount: bank.totals?.liveAiCount || 0,
        fullPapersPossible,
        byDifficulty: bank.byDifficulty,
        byType: bank.byType,
      },
      sections: enrichedSections,
    });
  }

  // Reload disk question bank into SQLite
  m = p.match(/^\/api\/exams\/([^/]+)\/bank\/reload$/);
  if (method === 'POST' && m) {
    const examId = decodeURIComponent(m[1]);
    const loaded = syncDiskBankToDb(examId);
    return sendJson(res, 200, { ok: true, syncedQuestions: loaded });
  }

  // Theory Library
  m = p.match(/^\/api\/exams\/([^/]+)\/theory$/);
  if (method === 'GET' && m) {
    const examId = decodeURIComponent(m[1]);
    const theory = loadTheoryForExam(examId);
    return sendJson(res, 200, { examId, subjects: Object.values(theory) });
  }

  // Progress & Longitudinal Analytics
  m = p.match(/^\/api\/exams\/([^/]+)\/progress$/);
  if (method === 'GET' && m) {
    const examId = decodeURIComponent(m[1]);
    return sendJson(res, 200, {
      ...getOverallProgress(examId),
      weakTopics: getWeakTopicsForExam(examId, 10),
    });
  }

  // Browse / Search Question Bank
  m = p.match(/^\/api\/exams\/([^/]+)\/questions$/);
  if (method === 'GET' && m) {
    const examId = decodeURIComponent(m[1]);
    const db = getDb();
    const subjectId = url.searchParams.get('subjectId') || '';
    const topicId = url.searchParams.get('topicId') || '';
    const difficulty = url.searchParams.get('difficulty') || '';
    const qType = url.searchParams.get('questionType') || '';
    const search = (url.searchParams.get('search') || '').trim();
    const howManyOnly = url.searchParams.get('howMany') === '1';
    const isRandom = url.searchParams.get('random') === '1';
    const limit = Math.min(200, Math.max(1, Number(url.searchParams.get('limit') || 30)));
    const offset = Math.max(0, Number(url.searchParams.get('offset') || 0));

    const where = ['exam_id = ?', 'verified = 1'];
    const params = [examId];
    if (subjectId) {
      where.push('subject_id = ?');
      params.push(subjectId);
    }
    if (topicId) {
      where.push('topic_id = ?');
      params.push(topicId);
    }
    if (difficulty) {
      where.push('difficulty = ?');
      params.push(difficulty);
    }
    if (qType) {
      where.push('question_type = ?');
      params.push(qType);
    }
    if (howManyOnly) {
      where.push("(question_en LIKE '%How many%' OR question_en LIKE '%how many%' OR question_en LIKE '%Only one%' OR option_a_en LIKE '%Only one%')");
    }
    if (search) {
      where.push('(question_en LIKE ? OR question_hi LIKE ? OR subtopic_tag LIKE ?)');
      params.push(`%${search}%`, `%${search}%`, `%${search}%`);
    }

    const total = db.prepare(`SELECT COUNT(*) AS c FROM questions WHERE ${where.join(' AND ')}`).get(...params).c;
    const orderSql = isRandom ? 'ORDER BY RANDOM()' : 'ORDER BY created_at DESC';
    const rows = db
      .prepare(
        `SELECT * FROM questions WHERE ${where.join(' AND ')}
         ${orderSql} LIMIT ? OFFSET ?`
      )
      .all(...params, limit, offset);

    return sendJson(res, 200, {
      total,
      limit,
      offset,
      questions: rows.map((r) => rowToQuestion(r, true)),
    });
  }

  // On-demand AI top-up for a specific topic
  m = p.match(/^\/api\/exams\/([^/]+)\/questions\/topup$/);
  if (method === 'POST' && m) {
    const examId = decodeURIComponent(m[1]);
    const body = await readJsonBody(req);
    const examCfg = loadExamConfig(examId);
    const topicMeta = examCfg._lookups.topicMap.get(body.topicId);
    if (!topicMeta) return sendJson(res, 400, { error: 'Invalid topicId' });
    const subMeta = examCfg._lookups.subjectMap.get(topicMeta.subjectId);
    const secMeta = examCfg._lookups.sectionMap.get(topicMeta.sectionId);
    const db = getDb();
    const existingStems = db
      .prepare('SELECT question_en FROM questions WHERE exam_id = ? AND topic_id = ?')
      .all(examId, topicMeta.id)
      .map((r) => r.question_en);

    const added = await generateAndVerifyForTopic({
      examCfg,
      section: secMeta,
      subject: subMeta,
      topic: topicMeta,
      neededCount: Math.min(15, Math.max(3, Number(body.count) || 5)),
      existingStems,
    });
    return sendJson(res, 200, { ok: true, addedCount: added.length, questions: added });
  }

  // List generated papers
  m = p.match(/^\/api\/exams\/([^/]+)\/papers$/);
  if (method === 'GET' && m) {
    const examId = decodeURIComponent(m[1]);
    return sendJson(res, 200, { papers: listPapers(examId) });
  }

  // Generate new paper
  m = p.match(/^\/api\/exams\/([^/]+)\/papers\/generate$/);
  if (method === 'POST' && m) {
    const examId = decodeURIComponent(m[1]);
    const body = await readJsonBody(req);
    const paper = await generatePaper({
      examId,
      mode: body.mode || 'full_mock',
      title: body.title,
      autoAiFallback: body.autoAiFallback !== false,
      subjectIds: Array.isArray(body.subjectIds) ? body.subjectIds : [],
      topicIds: Array.isArray(body.topicIds) ? body.topicIds : [],
      questionCount: body.questionCount ? Number(body.questionCount) : undefined,
      durationMinutes: body.durationMinutes ? Number(body.durationMinutes) : undefined,
      difficulty: body.difficulty || 'balanced',
    });
    return sendJson(res, 201, { paper });
  }

  // Fetch or delete single paper
  m = p.match(/^\/api\/papers\/([^/]+)$/);
  if (method === 'GET' && m) {
    const paperId = decodeURIComponent(m[1]);
    const withAnswers = url.searchParams.get('withAnswers') === '1';
    const paper = getPaperById(paperId, withAnswers);
    if (!paper) return sendJson(res, 404, { error: 'Paper not found' });
    return sendJson(res, 200, { paper });
  }
  if (method === 'DELETE' && m) {
    const paperId = decodeURIComponent(m[1]);
    return sendJson(res, 200, deletePaper(paperId));
  }

  // Start test attempt
  m = p.match(/^\/api\/papers\/([^/]+)\/attempts$/);
  if (method === 'POST' && m) {
    const paperId = decodeURIComponent(m[1]);
    const attempt = startAttempt(paperId);
    const paper = getPaperById(paperId, false);
    return sendJson(res, 201, { attempt, paper });
  }

  // List resumable in-progress attempts for an exam
  m = p.match(/^\/api\/exams\/([^/]+)\/attempts\/in-progress$/);
  if (method === 'GET' && m) {
    const examId = decodeURIComponent(m[1]);
    return sendJson(res, 200, { attempts: listInProgressAttempts(examId) });
  }

  // Auto-save in-progress exam state + keep-alive heartbeat
  m = p.match(/^\/api\/attempts\/([^/]+)\/progress$/);
  if ((method === 'PATCH' || method === 'POST') && m) {
    const attemptId = decodeURIComponent(m[1]);
    const body = await readJsonBody(req);
    const saved = await saveAttemptProgress(attemptId, body);
    return sendJson(res, 200, saved);
  }

  // Submit test attempt -> compute deep analytics
  m = p.match(/^\/api\/attempts\/([^/]+)\/submit$/);
  if (method === 'POST' && m) {
    const attemptId = decodeURIComponent(m[1]);
    const body = await readJsonBody(req);
    const analytics = await submitAttempt(attemptId, body);
    return sendJson(res, 200, { analytics });
  }

  // Fetch or delete a test attempt (GET resumes an in-progress attempt with its paper & saved answers)
  m = p.match(/^\/api\/attempts\/([^/]+)$/);
  if (method === 'GET' && m) {
    const attemptId = decodeURIComponent(m[1]);
    const resumeState = getAttemptResumeState(attemptId);
    if (!resumeState) return sendJson(res, 404, { error: 'Attempt not found' });
    if (resumeState.status === 'submitted') {
      return sendJson(res, 200, { attempt: resumeState, analytics: getAttemptAnalytics(attemptId) });
    }
    const paper = getPaperById(resumeState.paperId, false);
    return sendJson(res, 200, { attempt: resumeState, paper });
  }
  if (method === 'DELETE' && m) {
    const attemptId = decodeURIComponent(m[1]);
    return sendJson(res, 200, deleteAttempt(attemptId));
  }

  // Get past attempt analytics
  m = p.match(/^\/api\/attempts\/([^/]+)\/analytics$/);
  if (method === 'GET' && m) {
    const attemptId = decodeURIComponent(m[1]);
    const analytics = getAttemptAnalytics(attemptId);
    if (!analytics) return sendJson(res, 404, { error: 'Attempt analytics not found' });
    return sendJson(res, 200, { analytics });
  }

  // Update user's marked answer / confidence tag on a submitted attempt (e.g., OMR correction) & recalculate score
  m = p.match(/^\/api\/attempts\/([^/]+)\/answers\/([^/]+)$/);
  if ((method === 'PATCH' || method === 'POST') && m) {
    const attemptId = decodeURIComponent(m[1]);
    const questionId = decodeURIComponent(m[2]);
    const body = await readJsonBody(req);
    const result = await updateAttemptUserAnswer(attemptId, questionId, {
      selectedOption: body.selectedOption,
      confidenceTag: body.confidenceTag,
    });
    return sendJson(res, 200, result);
  }

  // Update question answer key & recalculate all affected test attempts
  m = p.match(/^\/api\/questions\/([^/]+)\/answer-key$/);
  if ((method === 'PATCH' || method === 'POST') && m) {
    const questionId = decodeURIComponent(m[1]);
    const body = await readJsonBody(req);
    const result = updateQuestionAnswerKey(questionId, {
      correctOption: body.correctOption,
      explanationEn: body.explanationEn,
      explanationHi: body.explanationHi,
      activeAttemptId: body.activeAttemptId,
    });
    return sendJson(res, 200, result);
  }

  // ==================== UPSC PYQ PAPERS, MULTI-AGENT AI, NEWS, WIKI & DIAGRAMS ====================
  if (method === 'GET' && p === '/api/pyq-papers') {
    const examId = url.searchParams.get('examId') || null;
    return sendJson(res, 200, { papers: listPyqPapers(examId) });
  }

  // Multi-Agent ExamForge AI Assistant (Web + Wikipedia + Google News + Local Syllabus + Vision + Diagrams)
  if (method === 'POST' && p === '/api/ai/assistant') {
    const body = await readJsonBody(req);
    const result = await runMultiAgentAssistant({
      question: body.question || '',
      history: body.history || [],
      imageDataUrl: body.imageDataUrl || null,
      track: body.track || 'upsc',
      includeWeb: body.includeWeb !== false,
      includeWiki: body.includeWiki !== false,
      includeNews: body.includeNews !== false,
      generateDiagram: Boolean(body.generateDiagram),
    });
    if (result.diagram?.svg) {
      const diagRecord = {
        id: `diag_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        title: result.diagram.title || result.diagramTopic || body.question || 'AI Diagram',
        style: result.diagram.style || 'auto',
        track: body.track || 'upsc',
        svg: result.diagram.svg,
        createdAt: result.diagram.createdAt || new Date().toISOString(),
      };
      runInTransaction((txDb) => {
        txDb
          .prepare(
            `INSERT INTO saved_diagrams (id, title, style, track, svg, created_at)
             VALUES (?, ?, ?, ?, ?, ?)`
          )
          .run(diagRecord.id, diagRecord.title, diagRecord.style, diagRecord.track, diagRecord.svg, diagRecord.createdAt);
      });
      await syncSavedDiagramToSupabase(diagRecord);
      result.diagram = diagRecord;
    }
    return sendJson(res, 200, result);
  }

  // Live Google News RSS endpoint
  if (method === 'GET' && p === '/api/news/live') {
    const q = url.searchParams.get('q') || 'India polity economy environment science UPSC';
    const limit = Math.min(25, Math.max(3, Number(url.searchParams.get('limit') || 12)));
    const articles = await searchGoogleNews(q, limit);
    return sendJson(res, 200, { query: q, articles });
  }

  // Live Wikipedia lookup endpoint
  if (method === 'GET' && p === '/api/wiki/search') {
    const q = url.searchParams.get('q') || '';
    if (!q.trim()) return sendJson(res, 400, { error: 'Query parameter q is required' });
    const articles = await searchWikipedia(q, 4);
    return sendJson(res, 200, { query: q, articles });
  }

  // Live DuckDuckGo web search endpoint
  if (method === 'GET' && p === '/api/web/search') {
    const q = url.searchParams.get('q') || '';
    if (!q.trim()) return sendJson(res, 400, { error: 'Query parameter q is required' });
    const results = await searchWebDuckDuckGo(q, 6);
    return sendJson(res, 200, { query: q, results });
  }

  // ==================== SUPABASE-BACKED STATE MANAGEMENT (user_state, saved_notes, saved_diagrams) ====================
  if (method === 'GET' && p === '/api/state') {
    const db = getDb();
    const rows = db.prepare('SELECT state_key, value_json, updated_at FROM user_state').all();
    const stateObj = {};
    for (const r of rows) {
      try {
        stateObj[r.state_key] = JSON.parse(r.value_json);
      } catch {
        stateObj[r.state_key] = r.value_json;
      }
    }
    return sendJson(res, 200, { supabaseConfigured: isSupabaseConfigured(), state: stateObj });
  }

  m = p.match(/^\/api\/state\/([^/]+)$/);
  if ((method === 'PUT' || method === 'POST') && m) {
    const stateKey = decodeURIComponent(m[1]).replace(/[^a-z0-9_:-]/gi, '').slice(0, 64);
    if (!stateKey) return sendJson(res, 400, { error: 'Invalid state key' });
    const body = await readJsonBody(req);
    const val = body.value !== undefined ? body.value : body;
    const now = new Date().toISOString();
    runInTransaction((txDb) => {
      txDb
        .prepare(
          `INSERT INTO user_state (state_key, value_json, updated_at)
           VALUES (?, ?, ?)
           ON CONFLICT(state_key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`
        )
        .run(stateKey, JSON.stringify(val ?? {}), now);
    });
    await syncUserStateToSupabase(stateKey, val ?? {});
    return sendJson(res, 200, { ok: true, key: stateKey, updatedAt: now, cloudSynced: isSupabaseConfigured() });
  }

  // Saved Newspaper Analyses (Prelims + Mains + Quiz)
  if (method === 'GET' && p === '/api/news/saved') {
    const refresh = url.searchParams.get('refresh') === '1';
    let syncError = null;
    if (refresh && isSupabaseConfigured()) {
      const pullRes = await pullSavedNotesFromSupabase();
      if (!pullRes.ok) syncError = pullRes.error || 'Refresh failed';
    }
    const rows = getDb()
      .prepare('SELECT id, edition_title, focus_area, executive_summary, analysis_json, created_at FROM saved_notes ORDER BY created_at DESC LIMIT 40')
      .all();
    return sendJson(res, 200, {
      cloudSynced: isSupabaseConfigured() && !syncError,
      syncError,
      notes: rows.map((r) => ({
        id: r.id,
        editionTitle: r.edition_title,
        focusArea: r.focus_area,
        executiveSummary: r.executive_summary,
        analysis: JSON.parse(r.analysis_json || '{}'),
        createdAt: r.created_at,
      })),
    });
  }
  m = p.match(/^\/api\/news\/saved\/([^/]+)$/);
  if ((method === 'PATCH' || method === 'PUT') && m) {
    const id = decodeURIComponent(m[1]);
    const body = await readJsonBody(req);
    const newTitle = String(body.editionTitle || body.title || '').trim().slice(0, 160);
    if (!newTitle) return sendJson(res, 400, { error: 'Edition title cannot be empty' });

    const updated = runInTransaction((txDb) => {
      const row = txDb.prepare('SELECT * FROM saved_notes WHERE id = ?').get(id);
      if (!row) return null;
      let parsedAnalysis = {};
      try {
        parsedAnalysis = JSON.parse(row.analysis_json || '{}');
      } catch {
        parsedAnalysis = {};
      }
      parsedAnalysis.editionTitle = newTitle;
      txDb
        .prepare('UPDATE saved_notes SET edition_title = ?, analysis_json = ? WHERE id = ?')
        .run(newTitle, JSON.stringify(parsedAnalysis), id);
      return {
        id: row.id,
        editionTitle: newTitle,
        focusArea: row.focus_area || '',
        executiveSummary: row.executive_summary || '',
        analysis: parsedAnalysis,
        createdAt: row.created_at,
      };
    });
    if (!updated) return sendJson(res, 404, { error: 'Saved note not found' });
    const syncRes = await syncSavedNoteToSupabase(updated);
    return sendJson(res, 200, {
      ok: true,
      note: updated,
      cloudSynced: Boolean(syncRes?.ok),
      syncError: syncRes?.error || null,
    });
  }
  if (method === 'DELETE' && m) {
    const id = decodeURIComponent(m[1]);
    runInTransaction((txDb) => txDb.prepare('DELETE FROM saved_notes WHERE id = ?').run(id));
    const syncRes = await deleteSavedNoteFromSupabase(id);
    return sendJson(res, 200, { ok: true, deletedId: id, cloudSynced: Boolean(syncRes?.ok) });
  }

  // Newspaper PDF / Text / Live News Analyzer (auto-saves to Supabase + SQLite!)
  if (method === 'POST' && p === '/api/news/analyze') {
    const body = await readJsonBody(req);
    const analysis = await analyzeNewspaperContent({
      text: body.text || '',
      pageImages: Array.isArray(body.pageImages) ? body.pageImages : [],
      title: body.title || 'Daily Newspaper Edition',
      quizCount: Number(body.quizCount || 10),
      enrichLiveNews: Boolean(body.enrichLiveNews),
      focusArea: body.focusArea || '',
    });
    const noteId = `note_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const createdAt = new Date().toISOString();
    const record = {
      id: noteId,
      editionTitle: analysis.editionTitle || body.title || 'Daily Edition',
      focusArea: body.focusArea || '',
      executiveSummary: analysis.executiveSummary || '',
      analysis,
      createdAt,
    };
    runInTransaction((txDb) => {
      txDb
        .prepare(
          `INSERT INTO saved_notes (id, edition_title, focus_area, executive_summary, analysis_json, created_at)
           VALUES (?, ?, ?, ?, ?, ?)`
        )
        .run(record.id, record.editionTitle, record.focusArea, record.executiveSummary, JSON.stringify(analysis), createdAt);
    });
    const syncRes = await syncSavedNoteToSupabase(record);
    return sendJson(res, 200, {
      analysis,
      savedNoteId: noteId,
      createdAt,
      cloudSynced: Boolean(syncRes?.ok),
      syncError: syncRes?.error || null,
    });
  }

  // Code-to-Diagram Visual Explainer Studio (presets + saved custom diagrams in Supabase!)
  if (method === 'GET' && p === '/api/diagrams/presets') {
    const savedRows = getDb()
      .prepare('SELECT id, title, style, track, svg, created_at FROM saved_diagrams ORDER BY created_at DESC LIMIT 40')
      .all();
    return sendJson(res, 200, {
      presets: PRESET_DIAGRAMS,
      saved: savedRows.map((d) => ({
        id: d.id,
        title: d.title,
        style: d.style,
        track: d.track,
        svg: d.svg,
        createdAt: d.created_at,
      })),
    });
  }
  if (method === 'POST' && p === '/api/diagrams/generate') {
    const body = await readJsonBody(req);
    const diagram = await generateVisualDiagram({
      topic: body.topic || '',
      style: body.style || 'auto',
      track: body.track || 'upsc',
    });
    const diagRecord = {
      id: `diag_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      title: diagram.title,
      style: diagram.style,
      track: body.track || 'upsc',
      svg: diagram.svg,
      createdAt: diagram.createdAt,
    };
    runInTransaction((txDb) => {
      txDb
        .prepare(
          `INSERT INTO saved_diagrams (id, title, style, track, svg, created_at)
           VALUES (?, ?, ?, ?, ?, ?)`
        )
        .run(diagRecord.id, diagRecord.title, diagRecord.style, diagRecord.track, diagRecord.svg, diagRecord.createdAt);
    });
    await syncSavedDiagramToSupabase(diagRecord);
    return sendJson(res, 200, { diagram: diagRecord });
  }
  m = p.match(/^\/api\/diagrams\/saved\/([^/]+)$/);
  if (method === 'DELETE' && m) {
    const id = decodeURIComponent(m[1]);
    runInTransaction((txDb) => txDb.prepare('DELETE FROM saved_diagrams WHERE id = ?').run(id));
    await deleteSavedDiagramFromSupabase(id);
    return sendJson(res, 200, { ok: true, deletedId: id });
  }

  // Reference Atlas JSONs (Constitution Articles w/ Clauses, All 12 Schedules, All 38+ Env Conventions)
  m = p.match(/^\/api\/reference\/(articles|schedules|conventions)$/);
  if (method === 'GET' && m) {
    const fileMap = {
      articles: 'constitution_articles.json',
      schedules: 'schedules.json',
      conventions: 'environment_conventions.json',
    };
    const fp = path.resolve(process.cwd(), 'data/reference', fileMap[m[1]]);
    if (!fs.existsSync(fp)) {
      return sendJson(res, 200, { ready: false, parts: [], schedules: [], conventions: [] });
    }
    const payload = JSON.parse(fs.readFileSync(fp, 'utf8'));
    return sendJson(res, 200, { ready: true, ...payload });
  }

  // Quick topic/subject flashcards for interactive recall games (Theory + Constitution Articles + Schedules + Env Conventions!)
  if (method === 'GET' && p === '/api/flashcards') {
    const track = url.searchParams.get('track') || 'upsc';
    const examIds = track === 'upsc' ? ['upsc-prelims-gs1', 'upsc-csat'] : ['up-tgt-commerce', 'up-tgt-gs-2026'];
    const cards = [];
    for (const eid of examIds) {
      const theoryMap = loadTheoryForExam(eid);
      for (const sub of Object.values(theoryMap)) {
        for (const t of sub.topics || []) {
          for (const fc of t.flashcards || []) {
            if (fc.front && fc.back) {
              cards.push({ deck: sub.subjectName.split(',')[0].slice(0, 26), subject: sub.subjectName, topic: t.title, front: fc.front, back: fc.back });
            }
          }
          if (!(t.flashcards || []).length && (t.commonTraps || []).length) {
            cards.push({
              deck: sub.subjectName.split(',')[0].slice(0, 26),
              subject: sub.subjectName,
              topic: t.title,
              front: `What is a key exam trap in "${t.title}"?`,
              back: t.commonTraps[0],
            });
          }
        }
      }
    }

    // Add rich UPSC Reference flashcards (All 12 Schedules, All 38+ Env Conventions, Constitution Articles!)
    if (track === 'upsc') {
      const refDir = path.resolve(process.cwd(), 'data/reference');
      try {
        const sch = JSON.parse(fs.readFileSync(path.join(refDir, 'schedules.json'), 'utf8'));
        for (const s of sch.schedules || []) {
          cards.push({
            deck: 'Schedules',
            subject: 'Constitution Schedules',
            topic: `Schedule ${s.number}`,
            front: `What is the ${s.title.split('—')[0].trim()} of the Constitution? (${s.articles})`,
            back: `${s.summary}${s.traps?.[0] ? `\n\n⚠ Trap: ${s.traps[0]}` : ''}`,
          });
          if (s.addedOrAmendedBy && !s.addedOrAmendedBy.startsWith('Original (1950); updated')) {
            cards.push({
              deck: 'Schedules',
              subject: 'Constitution Schedules',
              topic: `Schedule ${s.number} Amendment`,
              front: `Which Constitutional Amendment added/shaped the ${s.number}th Schedule?`,
              back: `${s.addedOrAmendedBy}`,
            });
          }
        }
      } catch { /* ignore */ }

      try {
        const env = JSON.parse(fs.readFileSync(path.join(refDir, 'environment_conventions.json'), 'utf8'));
        for (const c of env.conventions || []) {
          cards.push({
            deck: 'Env Conventions',
            subject: c.category,
            topic: `${c.name} (${c.year})`,
            front: `${c.name} (${c.year}, ${c.city}) — Core focus & India status?`,
            back: `${c.keyProvisions}\n\nIndia: ${c.india}\n⚠ Trap: ${c.trap}`,
          });
        }
      } catch { /* ignore */ }

      try {
        const art = JSON.parse(fs.readFileSync(path.join(refDir, 'constitution_articles.json'), 'utf8'));
        for (const part of art.parts || []) {
          for (const a of part.articles || []) {
            if (!a.art || !a.title) continue;
            cards.push({
              deck: 'Constitution Articles',
              subject: `${part.part}: ${part.title}`,
              topic: a.art,
              front: `${a.art} (${part.part}): What does it provide?`,
              back: `${a.title}\n${a.summary || ''}${a.clauses?.length ? `\n\nKey Clause: ${a.clauses.slice(0, 2).join(' | ')}` : ''}${a.trap ? `\n\n⚠ Trap: ${a.trap}` : ''}`,
            });
          }
        }
      } catch { /* ignore */ }
    }

    const deckCounts = {};
    for (const c of cards) {
      deckCounts[c.deck] = (deckCounts[c.deck] || 0) + 1;
    }
    return sendJson(res, 200, { count: cards.length, deckCounts, cards });
  }

  return sendJson(res, 404, { error: `Unknown API route: ${method} ${p}` });
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    if (url.pathname.startsWith('/api/')) {
      await handleApi(req, res, url);
    } else {
      serveStatic(req, res, url.pathname);
    }
  } catch (err) {
    console.error('[Server Error]', err);
    if (!res.headersSent) {
      sendJson(res, 500, { error: err.message || 'Internal server error' });
    }
  }
});

// Auto-seed verified banks for all active exams from disk, then hydrate papers/attempts/overrides from Supabase
async function bootstrap() {
  try {
    for (const exam of listExams()) {
      if (exam.status !== 'active') continue;
      const synced = syncDiskBankToDb(exam.id);
      if (synced > 0) console.log(`[Server] Synced ${synced} verified questions for ${exam.id} into SQLite.`);
    }
  } catch (err) {
    console.warn('[Server] Initial sync warning:', err.message);
  }

  await hydrateSqliteFromSupabase();
  const pyqCount = syncPyqPapers();
  if (pyqCount > 0) console.log(`[Server] Synced ${pyqCount} official UPSC PYQ papers into SQLite.`);
  await syncImportedTests();

  const HOST = process.env.HOST || '0.0.0.0';
  server.listen(PORT, HOST, () => {
    console.log(`\n🚀 ExamForge Server running at http://localhost:${PORT} (bound to ${HOST})`);
    console.log(`   Active Exam: UP TGT Commerce (UPESSC 2026 Revised Pattern)`);
    console.log(`   Azure OpenAI GPT-5: ${isAIConfigured() ? 'CONNECTED' : 'NOT CONFIGURED'}`);
    console.log(`   Supabase Cloud DB : ${isSupabaseConfigured() ? 'CONNECTED' : 'LOCAL SQLITE FALLBACK'}\n`);
  });
}

bootstrap();
