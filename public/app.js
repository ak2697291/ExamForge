// ExamForge SPA — Dual-Track (UP TGT & UPSC CSE) AI Exam Generator, Multi-Agent Mentor & Calibration Analytics
import {
  renderAiDrawer,
  renderAiPageView,
  renderNewspaperAnalyzer,
  renderDiagramStudio,
  hydrateAiChat,
  hydrateAiFabPos,
  attachToolsGlobals,
} from './tools.js';
import { renderGamesView, hydrateGamesXp, attachGamesGlobals } from './games.js';
import {
  loadUpscData,
  renderUpscHub,
  renderUpscPyqVault,
  renderUpscTheoryAtlas,
  hydrateUpscMastery,
  attachUpscGlobals,
} from './upsc.js';

const LOCAL_SESSION_KEY = 'examforge_active_session_v1';
const TRACK_KEY = 'examforge_active_track_v1';

const state = {
  track: (() => {
    try {
      return localStorage.getItem(TRACK_KEY) === 'upsc' ? 'upsc' : 'uptgt';
    } catch {
      return 'uptgt';
    }
  })(),
  exams: [],
  activeExamId: 'up-tgt-commerce',
  blueprint: null,
  progress: null,
  inProgressAttempts: [],
  papers: [],
  theory: [],
  gs2026Data: null,
  gs2026Loading: false,
  supabaseConfigured: false,
  currentView: 'dashboard',
  // Paper Studio
  selectedMode: 'full_mock',
  selectedSubjectIds: new Set(),
  customCount: 30,
  customDifficulty: 'balanced',
  autoAiFallback: true,
  generatingPaper: false,
  // CBT Exam Session
  examSession: null, // { attemptId, paper, currentIndex, langMode, answers: Map, startedAt, elapsedBaseSec, sessionStartMs, remainingSec, timerHandle, heartbeatHandle, saveDebounceHandle, qEnteredMs, saveStatus, submitting }
  mobilePaletteOpen: false,
  // Analytics
  activeAnalytics: null,
  reviewFilter: 'all',
  reviewSubjectFilter: 'all',
  editingKeyQuestionId: null,
  editingKeyDraftOption: null,
  savingKey: false,
  editingPickQuestionId: null,
  editingPickDraftOption: null,
  editingPickDraftConf: 'confident',
  savingPick: false,
  // Theory
  activeTheorySubjectId: null,
  // Bank Explorer
  bankFilters: { subjectId: '', topicId: '', difficulty: '', questionType: '', search: '', offset: 0 },
  bankPage: null,
};

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtTime(sec) {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (h > 0) return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

function toast(msg, type = 'info') {
  const box = document.getElementById('toastContainer');
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = msg;
  box.appendChild(el);
  setTimeout(() => el.remove(), 4200);
}

async function api(url, opts = {}) {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
    ...opts,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

function renderNavForTrack() {
  document.body.classList.toggle('track-upsc', state.track === 'upsc');
  document.getElementById('trackBtnUptgt')?.classList.toggle('active', state.track === 'uptgt');
  document.getElementById('trackBtnUpsc')?.classList.toggle('active', state.track === 'upsc');

  const tabs =
    state.track === 'upsc'
      ? [
          ['upsc_hub', 'UPSC Hub'],
          ['upsc_pyq', 'PYQ Papers'],
          ['studio', 'Mock Studio'],
          ['upsc_atlas', 'Theory Atlas'],
          ['news', 'News Analyzer'],
          ['diagrams', 'Diagrams'],
          ['games', 'Games'],
          ['ai_assistant', 'AI Mentor'],
          ['analytics', 'Analysis'],
        ]
      : [
          ['dashboard', 'Overview'],
          ['gs2026', 'GS 2026'],
          ['studio', 'Generate Paper'],
          ['theory', 'Theory'],
          ['bank', 'Q Bank'],
          ['news', 'News AI'],
          ['diagrams', 'Diagrams'],
          ['analytics', 'Analysis'],
        ];

  const nav = document.getElementById('mainNav');
  if (nav) {
    nav.innerHTML = tabs
      .map(
        ([view, label]) =>
          `<button class="nav-btn ${state.currentView === view ? 'active' : ''}" data-view="${view}" onclick="App.navigate('${view}')">${label}</button>`
      )
      .join('');
  }

  // Filter Exam Switcher dropdown to current track's exams
  const sel = document.getElementById('examSwitcher');
  if (sel && state.exams.length) {
    const filtered = state.exams.filter((e) => (e.track || 'uptgt') === state.track);
    const list = filtered.length ? filtered : state.exams;
    sel.innerHTML = list
      .map(
        (e) =>
          `<option value="${esc(e.id)}" ${e.id === state.activeExamId ? 'selected' : ''}>${esc(e.name)}${
            e.status === 'template' ? ' (Template)' : ''
          }</option>`
      )
      .join('');
  }
}

async function init() {
  try {
    const [{ exams }, health, cloudStateRes] = await Promise.all([
      api('/api/exams'),
      api('/api/health'),
      api('/api/state').catch(() => ({ state: {} })),
    ]);
    state.exams = exams;
    state.supabaseConfigured = Boolean(health.supabaseConfigured);

    // Hydrate cross-device state from Supabase (active track, mastered chapters, game XP, AI chat history)
    const cs = cloudStateRes.state || {};
    if (cs.upsc_mastered_topics) hydrateUpscMastery(cs.upsc_mastered_topics);
    if (cs.games_xp) hydrateGamesXp(cs.games_xp);
    if (cs.ai_chat_history) hydrateAiChat(cs.ai_chat_history);
    if (cs.ai_fab_pos) hydrateAiFabPos(cs.ai_fab_pos);
    if (!localStorage.getItem(TRACK_KEY) && (cs.active_track === 'upsc' || cs.active_track === 'uptgt')) {
      state.track = cs.active_track;
    }

    const pill = document.getElementById('aiStatusPill');
    if (health.aiConfigured) {
      pill.textContent = state.supabaseConfigured ? 'AI + Cloud DB' : 'AI: GPT-5 Connected';
      pill.classList.remove('offline');
    } else {
      pill.textContent = state.supabaseConfigured ? 'Cloud DB Active' : 'AI: Bank-Only Mode';
      pill.classList.add('offline');
    }

    if (state.track === 'upsc') {
      state.activeExamId = 'upsc-prelims-gs1';
      state.currentView = 'upsc_hub';
      loadUpscData(api).then(() => render()).catch(() => {});
    }

    renderNavForTrack();
    await loadExamData(state.activeExamId);

    // Auto-resume seamlessly if user refreshed the tab during an active exam (#exam/<attemptId>)
    const hashMatch = window.location.hash.match(/^#exam\/([^/?#]+)/);
    if (hashMatch) {
      const resumed = await resumeAttemptById(decodeURIComponent(hashMatch[1]), true);
      if (resumed) return;
    }

    render();
  } catch (err) {
    document.getElementById('viewContainer').innerHTML = `<div class="card"><h3>Failed to initialize ExamForge</h3><p>${esc(err.message)}</p></div>`;
  }
}

async function loadExamData(examId) {
  const [blueprint, progress, papersRes, theoryRes, inProgRes] = await Promise.all([
    api(`/api/exams/${examId}/blueprint`),
    api(`/api/exams/${examId}/progress`),
    api(`/api/exams/${examId}/papers`),
    api(`/api/exams/${examId}/theory`),
    api(`/api/exams/${examId}/attempts/in-progress`).catch(() => ({ attempts: [] })),
  ]);
  state.blueprint = blueprint;
  state.progress = progress;
  state.papers = papersRes.papers || [];
  state.theory = theoryRes.subjects || [];
  state.inProgressAttempts = mergeLocalBackupIntoInProgress(examId, inProgRes.attempts || []);
  if (!state.activeTheorySubjectId && state.theory.length) {
    state.activeTheorySubjectId = state.theory[0].subjectId;
  }
  document.getElementById('activeExamSubtitle').textContent = `${blueprint.exam.name} • +${blueprint.exam.examPattern.marksCorrect} / ${blueprint.exam.examPattern.marksIncorrect}`;
}

function readLocalBackup() {
  try {
    const raw = localStorage.getItem(LOCAL_SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeLocalBackup(sess) {
  if (!sess) return;
  try {
    const answers = sess.paper.questions
      .map((q) => {
        const a = sess.answers.get(q.id);
        if (!a) return null;
        if (!a.selectedOption && !a.markedForReview && !a.timeSpentSec) return null;
        return {
          questionId: q.id,
          selectedOption: a.selectedOption || null,
          confidenceTag: a.confidenceTag || 'confident',
          markedForReview: Boolean(a.markedForReview),
          timeSpentSec: a.timeSpentSec || 0,
        };
      })
      .filter(Boolean);

    const payload = {
      attemptId: sess.attemptId,
      paperId: sess.paper.id,
      examId: sess.paper.examId,
      paperTitle: sess.paper.title,
      mode: sess.paper.mode,
      totalQuestions: sess.paper.questions.length,
      durationMinutes: sess.paper.durationMinutes,
      marksCorrect: sess.paper.marksCorrect,
      marksIncorrect: sess.paper.marksIncorrect,
      questionIds: sess.paper.questions.map((q) => q.id),
      currentIndex: sess.currentIndex,
      langMode: sess.langMode,
      remainingSec: sess.remainingSec,
      totalTimeSpentSec: getTotalElapsedSec(sess),
      startedAt: sess.startedAt,
      answers,
      updatedAt: new Date().toISOString(),
    };
    localStorage.setItem(LOCAL_SESSION_KEY, JSON.stringify(payload));
  } catch {
    // ignore storage quota errors
  }
}

function clearLocalBackup(attemptId = null) {
  try {
    if (!attemptId) {
      localStorage.removeItem(LOCAL_SESSION_KEY);
      return;
    }
    const existing = readLocalBackup();
    if (existing && existing.attemptId === attemptId) {
      localStorage.removeItem(LOCAL_SESSION_KEY);
    }
  } catch {
    // ignore
  }
}

function mergeLocalBackupIntoInProgress(examId, serverList) {
  const list = [...serverList];
  const local = readLocalBackup();
  if (local && local.examId === examId && local.attemptId) {
    const idx = list.findIndex((x) => x.attemptId === local.attemptId);
    const answeredCount = (local.answers || []).filter((a) => a.selectedOption).length;
    if (idx === -1) {
      list.unshift({
        attemptId: local.attemptId,
        paperId: local.paperId,
        examId: local.examId,
        paperTitle: local.paperTitle,
        totalQuestions: local.totalQuestions,
        answeredCount,
        durationMinutes: local.durationMinutes,
        currentIndex: local.currentIndex || 0,
        remainingSec: local.remainingSec,
        langMode: local.langMode || 'bilingual',
        startedAt: local.startedAt,
        lastSavedAt: local.updatedAt,
        fromLocalBackup: true,
      });
    } else {
      // Show fresher count/timer if local backup is newer
      const srvTs = new Date(list[idx].lastSavedAt || 0).getTime();
      const locTs = new Date(local.updatedAt || 0).getTime();
      if (locTs > srvTs) {
        list[idx] = {
          ...list[idx],
          answeredCount: Math.max(list[idx].answeredCount, answeredCount),
          currentIndex: local.currentIndex ?? list[idx].currentIndex,
          remainingSec: local.remainingSec ?? list[idx].remainingSec,
          lastSavedAt: local.updatedAt,
        };
      }
    }
  }
  return list;
}

async function switchTrack(track) {
  if (state.examSession) {
    if (!confirm('Pause your current exam and switch tracks? Your progress is auto-saved.')) return;
    recordTimeOnCurrentQuestion();
    writeLocalBackup(state.examSession);
    syncProgressToServer(state.examSession, true).catch(() => {});
    stopExamTimers();
    state.examSession = null;
    if (window.location.hash.startsWith('#exam/')) history.replaceState(null, '', window.location.pathname);
  }
  state.track = track === 'upsc' ? 'upsc' : 'uptgt';
  try {
    localStorage.setItem(TRACK_KEY, state.track);
  } catch {
    // ignore
  }
  api('/api/state/active_track', { method: 'PUT', body: JSON.stringify({ value: state.track }) }).catch(() => {});
  const targetExam = state.track === 'upsc' ? 'upsc-prelims-gs1' : 'up-tgt-commerce';
  state.activeExamId = targetExam;
  state.activeTheorySubjectId = null;
  state.bankPage = null;
  state.currentView = state.track === 'upsc' ? 'upsc_hub' : 'dashboard';
  renderNavForTrack();
  render();
  await Promise.all([
    loadExamData(targetExam),
    state.track === 'upsc' ? loadUpscData(api) : Promise.resolve(),
  ]);
  render();
}

function goHome() {
  navigate(state.track === 'upsc' ? 'upsc_hub' : 'dashboard');
}

function setActiveNav(view) {
  document.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === view);
  });
}

function navigate(view) {
  if (state.examSession && view !== 'exam') {
    if (!confirm('Pause and leave the exam screen? Your answers & timer are auto-saved — you can resume anytime from Overview.')) return;
    recordTimeOnCurrentQuestion();
    writeLocalBackup(state.examSession);
    syncProgressToServer(state.examSession, true).catch(() => {});
    stopExamTimers();
    state.examSession = null;
    if (window.location.hash.startsWith('#exam/')) {
      history.replaceState(null, '', window.location.pathname);
    }
    loadExamData(state.activeExamId).then(() => render()).catch(() => render());
  }
  state.currentView = view;
  renderNavForTrack();
  setActiveNav(view);
  if (view === 'bank' && !state.bankPage) {
    loadBankQuestions();
  }
  if (view === 'gs2026') {
    loadGs2026Data();
  }
  if (['upsc_hub', 'upsc_pyq', 'upsc_atlas'].includes(view)) {
    loadUpscData(api).then(() => render()).catch(() => {});
  }
  render();
  if (typeof window !== 'undefined' && window.scrollTo) {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }
}

async function loadGs2026Data() {
  state.gs2026Loading = true;
  render();
  try {
    const [blueprint, progress, papersRes, inProgRes] = await Promise.all([
      api('/api/exams/up-tgt-gs-2026/blueprint'),
      api('/api/exams/up-tgt-gs-2026/progress'),
      api('/api/exams/up-tgt-gs-2026/papers'),
      api('/api/exams/up-tgt-gs-2026/attempts/in-progress').catch(() => ({ attempts: [] })),
    ]);
    state.gs2026Data = {
      blueprint,
      progress,
      papers: papersRes.papers || [],
      inProgress: mergeLocalBackupIntoInProgress('up-tgt-gs-2026', inProgRes.attempts || []),
    };
  } catch (err) {
    toast(`Failed to load GS 2026 section: ${err.message}`, 'error');
  } finally {
    state.gs2026Loading = false;
    render();
  }
}

async function switchExam(examId) {
  const target = state.exams.find((e) => e.id === examId);
  if (target && target.status === 'template') {
    toast(`${target.name} is an extensible template! Add data/theory/${examId} & run generate scripts to activate it.`, 'info');
  }
  state.activeExamId = examId;
  state.activeTheorySubjectId = null;
  state.bankPage = null;
  await loadExamData(examId);
  render();
}

function render() {
  // Always keep floating AI Assistant drawer synced
  const drawerHost = document.getElementById('aiDrawerHost');
  if (drawerHost) drawerHost.innerHTML = renderAiDrawer();

  const root = document.getElementById('viewContainer');
  document.body.classList.toggle('in-exam', state.currentView === 'exam' && Boolean(state.examSession));
  if (!state.blueprint && !['ai_assistant', 'news', 'diagrams', 'games'].includes(state.currentView)) {
    root.innerHTML = `<div class="empty-state"><div class="spinner dark"></div><p>Loading ExamForge...</p></div>`;
    return;
  }
  if (state.currentView === 'exam' && state.examSession) {
    renderExamArena(root);
    return;
  }
  switch (state.currentView) {
    case 'dashboard':
      renderDashboard(root);
      break;
    case 'upsc_hub':
      renderUpscHub(root);
      break;
    case 'upsc_pyq':
      renderUpscPyqVault(root);
      break;
    case 'upsc_atlas':
      renderUpscTheoryAtlas(root);
      break;
    case 'ai_assistant':
      renderAiPageView(root);
      break;
    case 'news':
      renderNewspaperAnalyzer(root);
      break;
    case 'diagrams':
      renderDiagramStudio(root, api);
      break;
    case 'games':
      renderGamesView(root);
      break;
    case 'gs2026':
      renderGs2026Special(root);
      break;
    case 'studio':
      renderStudio(root);
      break;
    case 'theory':
      renderTheory(root);
      break;
    case 'bank':
      renderBank(root);
      break;
    case 'analytics':
      renderAnalytics(root);
      break;
    case 'printable':
      renderPrintablePaper(root);
      break;
    default:
      renderDashboard(root);
  }
}

/* ==================== 1. DASHBOARD VIEW ==================== */
function renderDashboard(root) {
  const { exam, bankTotals, sections } = state.blueprint;
  const prog = state.progress || { totalAttempts: 0, avgScorePct: 0, avgAccuracyPct: 0, recentAttempts: [], subjectMastery: [] };
  const allSubjects = sections.flatMap((s) => s.subjects.map((sub) => ({ ...sub, sectionName: s.name })));
  const maxBank = Math.max(1, ...allSubjects.map((s) => s.verifiedCount));

  root.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">${esc(exam.name)}</h1>
        <p class="page-desc">${esc(exam.conductingBody)} • ${esc(exam.advtReference)} • Marking: <strong>+${exam.examPattern.marksCorrect}</strong> Correct, <strong>${exam.examPattern.marksIncorrect}</strong> Incorrect, <strong>0</strong> Unattempted</p>
      </div>
      <div style="display:flex;gap:10px;flex-wrap:wrap;">
        <button class="btn btn-primary" onclick="App.quickGenerate('full_mock')">⚡ Generate Full ${exam.examPattern.totalQuestions}-Q Mock</button>
        <button class="btn btn-emerald" onclick="App.quickGenerate('weak_topic_drill')">🎯 Weak-Topic Practice Drill</button>
        <button class="btn btn-outline" onclick="App.navigate('studio')">Custom / AI Paper Studio</button>
      </div>
    </div>

    ${
      state.inProgressAttempts.length > 0
        ? `<div class="card" style="margin-bottom:20px;background:linear-gradient(135deg,#eef2ff,#f5f3ff);border:1.5px solid #818cf8;">
            <div class="card-title" style="margin-bottom:10px;">
              <span style="color:var(--primary);">⏸ In-Progress Tests (Auto-Saved — Continue Where You Left Off)</span>
              <span class="badge badge-indigo">Refresh & Idle Safe</span>
            </div>
            <div style="display:flex;flex-direction:column;gap:10px;">
              ${state.inProgressAttempts
                .slice(0, 3)
                .map(
                  (ip) => `
                <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;background:#fff;padding:12px 14px;border-radius:10px;border:1px solid #c7d2fe;">
                  <div>
                    <div style="font-weight:750;font-size:14.5px;">${esc(ip.paperTitle)}</div>
                    <div style="font-size:12.5px;color:var(--text-muted);">
                      Answered <strong>${ip.answeredCount}/${ip.totalQuestions}</strong> • On <strong>Q.${(ip.currentIndex || 0) + 1}</strong> • Time Left: <strong>${fmtTime(ip.remainingSec || 0)}</strong> • Saved ${new Date(ip.lastSavedAt).toLocaleTimeString()}
                    </div>
                  </div>
                  <div style="display:flex;gap:8px;flex-wrap:wrap;">
                    <button class="btn btn-primary btn-sm" onclick="App.resumeAttemptById('${esc(ip.attemptId)}')">▶ Resume Test</button>
                    <button class="btn btn-outline btn-sm" style="color:var(--crimson);border-color:var(--crimson-border);" onclick="App.deleteAttemptById('${esc(ip.attemptId)}', '${esc(ip.paperTitle)}')">🗑 Discard</button>
                  </div>
                </div>`
                )
                .join('')}
            </div>
          </div>`
        : ''
    }

    <div class="grid-4" style="margin-bottom:20px;">
      <div class="kpi-card">
        <div class="kpi-label">Verified Question Bank</div>
        <div class="kpi-value">${bankTotals.verifiedCount.toLocaleString()}</div>
        <div class="kpi-sub">${bankTotals.unseenCount.toLocaleString()} fresh unseen • Blind-verified</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Non-Repeating Full Papers</div>
        <div class="kpi-value">${bankTotals.fullPapersPossible}+</div>
        <div class="kpi-sub">Plus unlimited auto-AI generation</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Tests Completed</div>
        <div class="kpi-value">${prog.totalAttempts}</div>
        <div class="kpi-sub">${state.papers.length} papers generated so far</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Average Score & Accuracy</div>
        <div class="kpi-value">${prog.totalAttempts ? prog.avgScorePct + '%' : '—'}</div>
        <div class="kpi-sub">${prog.totalAttempts ? `Accuracy: ${prog.avgAccuracyPct}% • Target: ${exam.examPattern.selectionBenchmarkPct}%` : 'Take your first mock to unlock analytics'}</div>
      </div>
    </div>

    <div class="grid-2" style="margin-bottom:20px;">
      <div class="card">
        <div class="card-title">
          <span>Balanced Syllabus Coverage (13 Subjects • 69 Topics)</span>
          <button class="btn btn-outline btn-sm" onclick="App.reloadBank()">↻ Sync Bank</button>
        </div>
        <div style="display:flex;flex-direction:column;gap:10px;max-height:410px;overflow-y:auto;padding-right:4px;">
          ${allSubjects
            .map((sub) => {
              const pctW = Math.min(100, Math.round((sub.verifiedCount / Math.max(1, sub.targetBankSize)) * 100));
              const color = sub.sectionId === 'part_1_gs' ? '#6366f1' : '#059669';
              return `
                <div>
                  <div style="display:flex;justify-content:space-between;font-size:12.5px;margin-bottom:4px;">
                    <span style="font-weight:650;">${esc(sub.name)} <span style="color:var(--text-soft);font-weight:500;">(${sub.questionCount} Qs/paper)</span></span>
                    <span style="font-weight:700;color:${color};">${sub.verifiedCount} verified <span style="color:var(--text-soft);font-weight:500;">(${sub.nonRepeatingPapers} papers)</span></span>
                  </div>
                  <div class="bar-track">
                    <div class="bar-fill" style="width:${Math.max(4, pctW)}%;background:${color};"></div>
                  </div>
                </div>`;
            })
            .join('')}
        </div>
      </div>

      <div class="card">
        <div class="card-title">
          <span>Recent Test Attempts & Calibration History</span>
          <span class="badge badge-indigo">Confident vs Guess Tracked</span>
        </div>
        ${
          prog.recentAttempts.length === 0
            ? `<div class="empty-state">
                <p style="font-size:15px;font-weight:650;color:var(--text);">No tests submitted yet</p>
                <p>Generate a balanced 120-question UP TGT Commerce paper, tag each question as <strong>Confident</strong> or <strong>Guess</strong>, and get deep calibration & weak-subject analytics.</p>
                <button class="btn btn-primary" onclick="App.quickGenerate('full_mock')">Generate & Start First Mock</button>
              </div>`
            : `<div class="table-scroll"><table class="data-table">
                <thead>
                  <tr>
                    <th>Paper</th>
                    <th>Score</th>
                    <th>Accuracy</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  ${prog.recentAttempts
                    .slice(0, 8)
                    .map(
                      (a) => `
                    <tr>
                      <td>
                        <div style="font-weight:650;">${esc(a.title)}</div>
                        <div style="font-size:11.5px;color:var(--text-soft);">${new Date(a.submitted_at).toLocaleString()}</div>
                      </td>
                      <td>
                        <strong>${a.score}/${a.max_marks}</strong>
                        <span class="badge ${a.scorePct >= 75 ? 'badge-emerald' : a.scorePct >= 55 ? 'badge-amber' : 'badge-crimson'}">${a.scorePct}%</span>
                      </td>
                      <td>${a.accuracy_pct}%</td>
                      <td style="display:flex;gap:6px;flex-wrap:wrap;">
                        <button class="btn btn-outline btn-sm" onclick="App.openAttemptAnalytics('${esc(a.id)}')">Analyze →</button>
                        <button class="btn btn-outline btn-sm" style="color:var(--crimson);border-color:var(--crimson-border);" title="Delete demo/test attempt from analytics" onclick="App.deleteAttemptById('${esc(a.id)}', '${esc(a.title)}')">🗑</button>
                      </td>
                    </tr>`
                    )
                    .join('')}
                </tbody>
              </table></div>`
        }
      </div>
    </div>

    ${
      prog.subjectMastery.length > 0
        ? `<div class="card">
            <div class="card-title">
              <span>Cumulative Subject Mastery (Needs More Practice → Strongest)</span>
              <button class="btn btn-emerald btn-sm" onclick="App.quickGenerate('weak_topic_drill')">🎯 Drill Weakest Topics</button>
            </div>
            <div class="table-scroll"><table class="data-table">
              <thead>
                <tr>
                  <th>Subject</th>
                  <th>Attempted / Total</th>
                  <th>Score %</th>
                  <th>Overall Accuracy</th>
                  <th>Confident Acc</th>
                  <th>Guess Acc</th>
                  <th>Confident Errors</th>
                </tr>
              </thead>
              <tbody>
                ${prog.subjectMastery
                  .map(
                    (s) => `
                  <tr>
                    <td><strong>${esc(s.subjectName)}</strong></td>
                    <td>${s.attempted} / ${s.total}</td>
                    <td><span class="badge ${s.scorePct >= 75 ? 'badge-emerald' : s.scorePct >= 55 ? 'badge-amber' : 'badge-crimson'}">${s.scorePct}%</span></td>
                    <td>${s.accuracyPct}%</td>
                    <td>${s.confidentAccuracyPct}%</td>
                    <td>${s.guessAccuracyPct}%</td>
                    <td>${s.confidentWrong > 0 ? `<span class="badge badge-crimson">${s.confidentWrong} misconceptions</span>` : '<span class="badge badge-emerald">0</span>'}</td>
                  </tr>`
                  )
                  .join('')}
              </tbody>
            </table></div>
          </div>`
        : ''
    }
  `;
}

/* ==================== 2. PAPER GENERATOR STUDIO ==================== */
function renderStudio(root) {
  const { exam, sections } = state.blueprint;
  const allSubjects = sections.flatMap((s) => s.subjects.map((sub) => ({ ...sub, sectionName: s.name })));

  const modes = [
    {
      id: 'full_mock',
      title: `Full ${exam.examPattern.totalQuestions}-Q ${exam.id === 'up-tgt-gs-2026' ? 'UP TGT GS' : 'UPESSC 2026'} Mock`,
      badge: 'Recommended',
      badgeCls: 'badge-indigo',
      desc:
        exam.id === 'up-tgt-gs-2026'
          ? 'Exact 30-question Part-I GK blueprint modeled on the Dec 2026 UP TGT paper (30 min, 90 marks, +3/-1). Auto-expands via GPT-5 if unseen Qs run low.'
          : 'Exact 30 GS + 90 Commerce balanced across all 13 subjects & 69 topics. Uses unseen verified bank first; auto-generates via GPT-5 if unseen Qs run short.',
    },
    ...(exam.id === 'up-tgt-commerce'
      ? [
          {
            id: 'commerce_only_90',
            title: 'Part II Commerce-Only Full Test (90 Qs)',
            badge: '270 Marks',
            badgeCls: 'badge-emerald',
            desc: 'Focused 90-minute test strictly balanced across Accounting (20), BOM (18), Economics (16), Money & Banking (14), Statistics (12), and Auditing (10).',
          },
        ]
      : []),
    {
      id: 'fresh_ai',
      title: 'Brand-New AI Paper (GPT-5 Live)',
      badge: 'Live AI + Blind Verified',
      badgeCls: 'badge-purple',
      desc: 'Creates 100% brand-new bilingual questions live using GPT-5 grounded in your saved Theory files + existing papers, blind-verifies every answer, and saves to bank.',
    },
    {
      id: 'weak_topic_drill',
      title: 'Weak-Topic Smart Practice Drill',
      badge: 'Adaptive',
      badgeCls: 'badge-amber',
      desc: 'Automatically inspects your past test history & Confident-Wrong misconceptions to assemble a laser-focused improvement drill.',
    },
    {
      id: 'custom_subject',
      title: 'Custom Subject / Topic Paper',
      badge: 'Flexible',
      badgeCls: 'badge-slate',
      desc: 'Pick specific subjects, question count (10–120), and difficulty level for tailored practice.',
    },
  ];

  const showCountControl = ['fresh_ai', 'weak_topic_drill', 'custom_subject'].includes(state.selectedMode);

  root.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">Paper Generation Studio</h1>
        <p class="page-desc">Generate strictly balanced, non-repeating exam papers with automatic AI fallback grounded in your saved theory library.</p>
      </div>
    </div>

    <div class="grid-3" style="margin-bottom:20px;">
      ${modes
        .map(
          (m) => `
        <div class="mode-card ${state.selectedMode === m.id ? 'selected' : ''}" onclick="App.selectMode('${m.id}')">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <h3>${esc(m.title)}</h3>
            <span class="badge ${m.badgeCls}">${esc(m.badge)}</span>
          </div>
          <p>${esc(m.desc)}</p>
        </div>`
        )
        .join('')}
    </div>

    <div class="card" style="margin-bottom:22px;">
      <div class="card-title">Paper Configuration</div>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:16px;margin-bottom:16px;">
        <div>
          <label style="display:block;font-size:12px;font-weight:700;margin-bottom:5px;color:var(--text-soft);">PAPER TITLE (OPTIONAL)</label>
          <input id="paperTitleInput" class="input" style="width:100%;" placeholder="Auto-named if left blank" />
        </div>
        ${
          showCountControl
            ? `<div>
                <label style="display:block;font-size:12px;font-weight:700;margin-bottom:5px;color:var(--text-soft);">NUMBER OF QUESTIONS</label>
                <input id="customCountInput" type="number" min="10" max="120" value="${state.customCount}" class="input" style="width:100%;" onchange="App.setCustomCount(this.value)" />
              </div>`
            : ''
        }
        <div>
          <label style="display:block;font-size:12px;font-weight:700;margin-bottom:5px;color:var(--text-soft);">DIFFICULTY PROFILE</label>
          <select class="select" style="width:100%;" onchange="App.setDifficulty(this.value)">
            <option value="balanced" ${state.customDifficulty === 'balanced' ? 'selected' : ''}>UPESSC Balanced (25% Easy / 50% Med / 25% Hard)</option>
            <option value="easy" ${state.customDifficulty === 'easy' ? 'selected' : ''}>Foundation First (Easy-leaning)</option>
            <option value="medium" ${state.customDifficulty === 'medium' ? 'selected' : ''}>Standard Analytical (Medium-leaning)</option>
            <option value="hard" ${state.customDifficulty === 'hard' ? 'selected' : ''}>Toughest Rank Booster (Hard-leaning)</option>
          </select>
        </div>
        <div style="display:flex;align-items:flex-end;">
          <label style="display:flex;align-items:center;gap:8px;font-size:13px;font-weight:650;cursor:pointer;padding:8px 0;">
            <input type="checkbox" ${state.autoAiFallback ? 'checked' : ''} onchange="App.toggleAutoAi(this.checked)" />
            Auto-generate via GPT-5 when unseen bank Qs run short
          </label>
        </div>
      </div>

      ${
        state.selectedMode === 'custom_subject'
          ? `<div style="margin-bottom:16px;">
              <div style="font-size:12px;font-weight:700;color:var(--text-soft);margin-bottom:8px;">SELECT SUBJECTS (Leave none selected to include all balanced)</div>
              <div style="display:flex;flex-wrap:wrap;gap:8px;">
                ${allSubjects
                  .map(
                    (s) => `
                  <button class="pill-filter ${state.selectedSubjectIds.has(s.id) ? 'active' : ''}" onclick="App.toggleSubject('${s.id}')">
                    ${esc(s.name)} (${s.verifiedCount})
                  </button>`
                  )
                  .join('')}
              </div>
            </div>`
          : ''
      }

      <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;">
        <button class="btn btn-primary" ${state.generatingPaper ? 'disabled' : ''} onclick="App.generateFromStudio(true)">
          ${state.generatingPaper ? '<span class="spinner"></span> Generating & Verifying Paper...' : '🚀 Generate Paper & Start Test Now'}
        </button>
        <button class="btn btn-outline" ${state.generatingPaper ? 'disabled' : ''} onclick="App.generateFromStudio(false)">
          Save Paper to Vault Only
        </button>
        ${
          state.selectedMode === 'fresh_ai'
            ? '<span style="font-size:12.5px;color:var(--text-muted);">Live GPT-5 generation + blind answer verification takes ~15–45 seconds depending on question count.</span>'
            : ''
        }
      </div>
    </div>

    <div class="card">
      <div class="card-title">
        <span>Generated Papers Vault (${state.papers.length})</span>
      </div>
      ${
        state.papers.length === 0
          ? `<div class="empty-state">No papers generated yet. Click "Generate Paper & Start Test Now" above!</div>`
          : `<div class="table-scroll"><table class="data-table">
              <thead>
                <tr>
                  <th>Paper Title</th>
                  <th>Format</th>
                  <th>Source Mix</th>
                  <th>Attempts / Best</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                ${state.papers
                  .map(
                    (p) => `
                  <tr>
                    <td>
                      <div style="font-weight:700;">${esc(p.title)}</div>
                      <div style="font-size:11.5px;color:var(--text-soft);">${new Date(p.createdAt).toLocaleString()}</div>
                    </td>
                    <td>${p.totalQuestions} Qs • ${p.maxMarks} Marks • ${p.durationMinutes} min</td>
                    <td>
                      <span class="badge badge-slate">Bank: ${p.bankUsedCount}</span>
                      ${p.aiGeneratedCount > 0 ? `<span class="badge badge-purple">Live AI: ${p.aiGeneratedCount}</span>` : ''}
                    </td>
                    <td>${p.attemptCount > 0 ? `${p.attemptCount}x (Best: ${p.bestScore}/${p.maxMarks})` : 'Not attempted'}</td>
                    <td style="display:flex;gap:6px;flex-wrap:wrap;">
                      <button class="btn btn-primary btn-sm" onclick="App.startPaperAttempt('${esc(p.id)}')">Take Test</button>
                      <button class="btn btn-outline btn-sm" onclick="App.openPrintable('${esc(p.id)}')">Print / Key</button>
                      <button class="btn btn-outline btn-sm" style="color:var(--crimson);border-color:var(--crimson-border);" title="Delete paper & restore questions to unseen" onclick="App.deletePaperById('${esc(p.id)}', '${esc(p.title)}')">🗑</button>
                    </td>
                  </tr>`
                  )
                  .join('')}
              </tbody>
            </table></div>`
      }
    </div>
  `;
}

/* ==================== 3. LIVE CBT EXAM ARENA ==================== */
function renderExamArena(root) {
  const sess = state.examSession;
  const { paper, currentIndex, langMode, answers, remainingSec } = sess;
  const q = paper.questions[currentIndex];
  const ans = answers.get(q.id) || { selectedOption: null, confidenceTag: 'confident', markedForReview: false, timeSpentSec: 0 };

  let confCount = 0, guessCount = 0, reviewCount = 0;
  for (const a of answers.values()) {
    if (a.selectedOption) {
      if (a.confidenceTag === 'guess') guessCount++;
      else confCount++;
    }
    if (a.markedForReview) reviewCount++;
  }
  const unattemptedCount = paper.questions.length - confCount - guessCount;

  // Group sections for section switcher
  const sectionsSeen = [];
  const secFirstIdx = new Map();
  paper.questions.forEach((pq, idx) => {
    if (!secFirstIdx.has(pq.sectionId)) {
      secFirstIdx.set(pq.sectionId, idx);
      sectionsSeen.push({ id: pq.sectionId, name: pq.sectionName, firstIdx: idx });
    }
  });

  const timerClass = remainingSec < 180 ? 'danger' : remainingSec < 600 ? 'warn' : '';

  root.innerHTML = `
    <div class="exam-arena-header">
      <div>
        <div style="font-weight:800;font-size:16px;">${esc(paper.title)}</div>
        <div style="font-size:12px;color:#cbd5e1;">+${paper.marksCorrect} Correct • ${paper.marksIncorrect} Incorrect • 0 Unattempted <span class="desktop-only-hint">• Shortcuts: 1-4 Options, C=Confident, G=Guess, M=Review, ←/→ Nav</span></div>
      </div>

      <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
        <div class="lang-toggle">
          <button class="${langMode === 'bilingual' ? 'active' : ''}" onclick="App.setLangMode('bilingual')">EN + HI</button>
          <button class="${langMode === 'en' ? 'active' : ''}" onclick="App.setLangMode('en')">EN</button>
          <button class="${langMode === 'hi' ? 'active' : ''}" onclick="App.setLangMode('hi')">हिन्दी</button>
        </div>
        <button class="btn btn-outline btn-sm mobile-palette-toggle" style="background:rgba(255,255,255,0.14);color:#fff;border-color:rgba(255,255,255,0.28);" onclick="App.toggleMobilePalette()">
          ${state.mobilePaletteOpen ? '✕ Hide Palette' : `☰ Palette (${confCount + guessCount}/${paper.questions.length})`}
        </button>
        <span id="examSaveStatus" style="font-size:11.5px;font-weight:700;padding:4px 9px;border-radius:999px;background:rgba(255,255,255,0.12);color:${sess.saveStatus === 'saved' ? '#6ee7b7' : sess.saveStatus === 'local' ? '#fcd34d' : '#cbd5e1'};">
          ${sess.saveStatus === 'saving' ? '↻ Saving...' : sess.saveStatus === 'local' ? '💾 Local Backup' : '☁ Auto-Saved'}
        </span>
        <div class="timer-box ${timerClass}" id="examTimerDisplay">⏱ ${fmtTime(remainingSec)}</div>
        <button class="btn btn-emerald" ${sess.submitting ? 'disabled' : ''} onclick="App.confirmSubmitExam()">${sess.submitting ? 'Submitting...' : 'Submit'}</button>
      </div>
    </div>

    ${
      sectionsSeen.length > 1
        ? `<div class="filter-bar" style="margin-bottom:14px;">
            ${sectionsSeen
              .map(
                (s) =>
                  `<button class="pill-filter ${q.sectionId === s.id ? 'active' : ''}" onclick="App.jumpToQuestion(${s.firstIdx})">${esc(s.name)}</button>`
              )
              .join('')}
          </div>`
        : ''
    }

    <div class="exam-layout">
      <div class="question-stage">
        <div class="q-meta-bar">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <span class="badge badge-indigo" style="font-size:13px;padding:4px 11px;">Q.${currentIndex + 1} / ${paper.questions.length}</span>
            <span class="badge badge-slate">${esc(q.subjectName)}</span>
            <span style="font-size:12.5px;color:var(--text-soft);">${esc(q.topicName)}</span>
          </div>
          <div style="display:flex;gap:6px;align-items:center;">
            <span class="badge ${q.difficulty === 'hard' ? 'badge-crimson' : q.difficulty === 'easy' ? 'badge-emerald' : 'badge-amber'}">${esc(q.difficulty)}</span>
            <span class="badge badge-slate">+${paper.marksCorrect} / ${paper.marksIncorrect}</span>
          </div>
        </div>

        ${langMode !== 'hi' ? `<div class="q-stem-en">${esc(q.questionEn)}</div>` : ''}
        ${langMode !== 'en' && q.questionHi && q.questionHi !== q.questionEn ? `<div class="q-stem-hi">${esc(q.questionHi)}</div>` : ''}

        <div class="options-list">
          ${['A', 'B', 'C', 'D']
            .map(
              (key) => `
            <button class="option-item ${ans.selectedOption === key ? 'selected' : ''}" onclick="App.selectOption('${key}')">
              <div class="option-key">${key}</div>
              <div>
                ${langMode !== 'hi' ? `<div class="option-text-en">${esc(q.optionsEn[key])}</div>` : ''}
                ${langMode !== 'en' && q.optionsHi?.[key] && q.optionsHi[key] !== q.optionsEn[key] ? `<div class="option-text-hi">${esc(q.optionsHi[key])}</div>` : ''}
              </div>
            </button>`
            )
            .join('')}
        </div>

        <!-- PROMINENT CONFIDENT vs GUESS TAGGER -->
        <div class="confidence-bar">
          <div>
            <div style="font-size:13px;font-weight:800;color:var(--text);">Answer Certainty Tag (Used for Calibration & Negative-Marking Analysis)</div>
            <div style="font-size:12px;color:var(--text-soft);">Tag whether you are <strong>Confident</strong> in this answer or making an educated <strong>Guess</strong>.</div>
          </div>
          <div class="confidence-btns">
            <button class="conf-btn confident ${ans.confidenceTag === 'confident' ? 'active' : ''}" onclick="App.setConfidence('confident')">
              ✓ Confident
            </button>
            <button class="conf-btn guess ${ans.confidenceTag === 'guess' ? 'active' : ''}" onclick="App.setConfidence('guess')">
              ? Guess
            </button>
          </div>
        </div>

        <div class="q-footer-actions">
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button class="btn btn-outline" ${currentIndex === 0 ? 'disabled' : ''} onclick="App.jumpToQuestion(${currentIndex - 1})">← Previous</button>
            <button class="btn btn-outline" onclick="App.clearAnswer()">Clear</button>
            <button class="btn btn-outline" style="${ans.markedForReview ? 'border-color:var(--purple);color:var(--purple);background:var(--purple-bg);' : ''}" onclick="App.toggleReview()">
              ${ans.markedForReview ? '★ Marked for Review' : '☆ Mark for Review'}
            </button>
          </div>
          <button class="btn btn-primary" onclick="App.jumpToQuestion(${Math.min(paper.questions.length - 1, currentIndex + 1)})">
            ${currentIndex === paper.questions.length - 1 ? 'Stay on Last Q' : 'Save & Next →'}
          </button>
        </div>
      </div>

      <aside class="palette-card ${state.mobilePaletteOpen ? '' : 'collapsed-mobile'}">
        <div style="font-weight:800;font-size:14px;margin-bottom:10px;">Question Palette</div>
        <div class="palette-legend">
          <div><span class="legend-dot" style="background:var(--emerald);"></span>Confident (${confCount})</div>
          <div><span class="legend-dot" style="background:var(--amber);"></span>Guess (${guessCount})</div>
          <div><span class="legend-dot" style="background:#e2e8f0;border:1px solid #94a3b8;"></span>Unattempted (${unattemptedCount})</div>
          <div><span class="legend-dot" style="background:var(--purple);"></span>Review (${reviewCount})</div>
        </div>
        <div class="palette-grid">
          ${paper.questions
            .map((pq, idx) => {
              const a = answers.get(pq.id);
              const cls = [
                'pal-btn',
                idx === currentIndex ? 'current' : '',
                a?.selectedOption ? (a.confidenceTag === 'guess' ? 'ans-guess' : 'ans-confident') : '',
                a?.markedForReview ? 'review' : '',
              ].join(' ');
              return `<button class="${cls}" onclick="App.jumpToQuestion(${idx})">${idx + 1}</button>`;
            })
            .join('')}
        </div>
        <button class="btn btn-emerald" style="width:100%;margin-top:14px;" onclick="App.confirmSubmitExam()">Finish & Analyze Test</button>
      </aside>
    </div>
  `;
}

/* ==================== 4. DEEP TEST ANALYSIS DASHBOARD ==================== */
function renderAnalytics(root) {
  const data = state.activeAnalytics;
  if (!data) {
    const rec = state.progress?.recentAttempts || [];
    root.innerHTML = `
      <div class="card">
        <div class="card-title">Test Analysis Center</div>
        ${
          rec.length === 0
            ? `<div class="empty-state">
                <p style="font-weight:700;color:var(--text);">No submitted test analysis yet.</p>
                <p>Complete a test paper to unlock your +3/−1 Scorecard, Confident vs. Guess 2×2 Calibration Matrix, Guessing ROI, and Weak-Subject Prescription.</p>
                <button class="btn btn-primary" onclick="App.navigate('studio')">Go to Paper Generator</button>
              </div>`
            : `<p style="color:var(--text-muted);margin-top:0;">Select any completed test below to inspect its full diagnostic report:</p>
               <div class="table-scroll"><table class="data-table">
                 <thead><tr><th>Paper</th><th>Score</th><th>Accuracy</th><th>Date</th><th></th></tr></thead>
                 <tbody>
                   ${rec
                     .map(
                       (a) => `
                     <tr>
                       <td><strong>${esc(a.title)}</strong></td>
                       <td>${a.score}/${a.max_marks} (${a.scorePct}%)</td>
                       <td>${a.accuracy_pct}%</td>
                       <td>${new Date(a.submitted_at).toLocaleString()}</td>
                       <td style="display:flex;gap:6px;flex-wrap:wrap;">
                         <button class="btn btn-primary btn-sm" onclick="App.openAttemptAnalytics('${esc(a.id)}')">Open Report</button>
                         <button class="btn btn-outline btn-sm" style="color:var(--crimson);border-color:var(--crimson-border);" onclick="App.deleteAttemptById('${esc(a.id)}', '${esc(a.title)}')">🗑 Delete</button>
                       </td>
                     </tr>`
                     )
                     .join('')}
                 </tbody>
               </table></div>`
        }
      </div>`;
    return;
  }

  const s = data.summary;
  const c = data.confidenceAnalysis;
  const m = c.matrix;

  // Filtered question reviews
  const reviews = data.questionReviews.filter((r) => {
    const matchQuad = state.reviewFilter === 'all' || r.quadrant === state.reviewFilter;
    const matchSub = state.reviewSubjectFilter === 'all' || r.subjectId === state.reviewSubjectFilter;
    return matchQuad && matchSub;
  });

  root.innerHTML = `
    <div class="page-header no-print">
      <div>
        <h1 class="page-title">Deep Diagnostic Test Analysis</h1>
        <p class="page-desc">${esc(data.paperTitle)} • Submitted ${new Date(data.submittedAt).toLocaleString()}</p>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button class="btn btn-emerald" onclick="App.quickGenerate('weak_topic_drill')">🎯 Practice Weak Topics</button>
        <button class="btn btn-outline" onclick="window.print()">🖨 Print Report</button>
        <button class="btn btn-outline" style="color:var(--crimson);border-color:var(--crimson-border);" onclick="App.deleteAttemptById('${esc(data.attemptId)}', '${esc(data.paperTitle)}')">🗑 Delete Attempt</button>
        <button class="btn btn-outline" onclick="App.navigate('dashboard')">← Back to Overview</button>
      </div>
    </div>

    <!-- SCORE HERO -->
    <div class="score-hero">
      <div>
        <div style="font-size:12px;text-transform:uppercase;letter-spacing:0.6px;color:#c7d2fe;font-weight:700;">Final Net Score (+${data.markingScheme.correct} / ${data.markingScheme.incorrect})</div>
        <div class="score-big">${s.score} <span style="font-size:22px;opacity:0.7;">/ ${s.maxMarks}</span></div>
        <div style="margin-top:8px;display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
          <span class="badge" style="background:rgba(255,255,255,0.2);color:#fff;font-size:13px;padding:4px 12px;">${s.scorePct}%</span>
          <span class="badge" style="background:#10b981;color:#fff;font-size:12.5px;padding:4px 12px;">${esc(s.readinessBand)}</span>
        </div>
      </div>

      <div class="hero-metrics">
        <div class="hero-stat">
          <div class="hero-stat-label">Accuracy</div>
          <div class="hero-stat-val">${s.accuracyPct}%</div>
          <div style="font-size:11px;color:#c7d2fe;">${s.correctCount} / ${s.attemptedCount} attempted</div>
        </div>
        <div class="hero-stat">
          <div class="hero-stat-label">Correctness</div>
          <div class="hero-stat-val">${s.correctnessPct}%</div>
          <div style="font-size:11px;color:#c7d2fe;">${s.correctCount} / ${s.totalQuestions} total Qs</div>
        </div>
        <div class="hero-stat">
          <div class="hero-stat-label">Negative Penalty</div>
          <div class="hero-stat-val" style="color:#fca5a5;">-${s.marksLostToNegative}</div>
          <div style="font-size:11px;color:#c7d2fe;">${s.incorrectCount} wrong • ${s.unattemptedCount} skipped</div>
        </div>
        <div class="hero-stat">
          <div class="hero-stat-label">Time & Pace</div>
          <div class="hero-stat-val">${fmtTime(s.totalTimeSec)}</div>
          <div style="font-size:11px;color:#c7d2fe;">Avg ${s.avgTimePerQSec}s / Q</div>
        </div>
      </div>
    </div>

    <!-- DUAL ANALYSIS: CONFIDENT VS GUESS 2x2 CALIBRATION MATRIX -->
    <div class="grid-2" style="margin-bottom:20px;">
      <div class="card">
        <div class="card-title">
          <span>Confident vs. Guess 2×2 Calibration Matrix</span>
          <span class="badge badge-indigo">Calibration: ${c.calibrationScore}/100</span>
        </div>
        <div class="matrix-grid" style="margin-bottom:14px;">
          <div class="matrix-cell mastery" style="cursor:pointer;" onclick="App.filterReview('confident_correct')">
            <div class="matrix-num" style="color:var(--emerald);">${m.mastery}</div>
            <div class="matrix-label" style="color:var(--emerald);">✓ Confident & Correct</div>
            <div class="matrix-desc">True Mastery (+${m.mastery * data.markingScheme.correct} marks)</div>
          </div>
          <div class="matrix-cell misconception" style="cursor:pointer;" onclick="App.filterReview('confident_wrong')">
            <div class="matrix-num" style="color:var(--crimson);">${m.misconceptions}</div>
            <div class="matrix-label" style="color:var(--crimson);">⚠ Confident & Wrong</div>
            <div class="matrix-desc">Dangerous Misconceptions (-${m.misconceptions} marks • Fix first!)</div>
          </div>
          <div class="matrix-cell lucky" style="cursor:pointer;" onclick="App.filterReview('guess_correct')">
            <div class="matrix-num" style="color:var(--amber);">${m.luckyGuesses}</div>
            <div class="matrix-label" style="color:var(--amber);">? Guess & Correct</div>
            <div class="matrix-desc">Fragile Knowledge (+${m.luckyGuesses * data.markingScheme.correct} marks • Revise!)</div>
          </div>
          <div class="matrix-cell costly" style="cursor:pointer;" onclick="App.filterReview('guess_wrong')">
            <div class="matrix-num" style="color:#e11d48;">${m.costlyGuesses}</div>
            <div class="matrix-label" style="color:#e11d48;">✕ Guess & Wrong</div>
            <div class="matrix-desc">Negative Marking Leak (-${m.costlyGuesses} marks)</div>
          </div>
        </div>
        <div style="font-size:12px;color:var(--text-soft);">Click any quadrant above to jump directly to those questions in the Solution Explorer below.</div>
      </div>

      <div class="card">
        <div class="card-title">
          <span>Guessing ROI & What-If Score Simulator</span>
          <span class="badge ${c.netGuessingGain >= 0 ? 'badge-emerald' : 'badge-crimson'}">Guess Net: ${c.netGuessingGain >= 0 ? '+' : ''}${c.netGuessingGain} Marks</span>
        </div>
        <div class="grid-2" style="gap:10px;margin-bottom:14px;">
          <div style="background:var(--surface-alt);padding:12px;border-radius:8px;border:1px solid var(--border);">
            <div style="font-size:11.5px;font-weight:700;color:var(--text-soft);">CONFIDENT ACCURACY</div>
            <div style="font-size:24px;font-weight:850;color:var(--emerald);">${c.confident.accuracyPct}%</div>
            <div style="font-size:12px;color:var(--text-muted);">${c.confident.correct}/${c.confident.total} right • Net ${c.confident.netMarks >= 0 ? '+' : ''}${c.confident.netMarks}</div>
          </div>
          <div style="background:var(--surface-alt);padding:12px;border-radius:8px;border:1px solid var(--border);">
            <div style="font-size:11.5px;font-weight:700;color:var(--text-soft);">GUESS ACCURACY (Break-Even: 25%)</div>
            <div style="font-size:24px;font-weight:850;color:${c.guess.accuracyPct >= 25 ? 'var(--emerald)' : 'var(--crimson)'};">${c.guess.accuracyPct}%</div>
            <div style="font-size:12px;color:var(--text-muted);">${c.guess.correct}/${c.guess.total} right • Net ${c.guess.netMarks >= 0 ? '+' : ''}${c.guess.netMarks}</div>
          </div>
        </div>
        <div style="padding:12px 14px;border-radius:9px;background:${c.netGuessingGain >= 0 ? 'var(--emerald-bg)' : 'var(--crimson-bg)'};border:1px solid ${c.netGuessingGain >= 0 ? 'var(--emerald-border)' : 'var(--crimson-border)'};font-size:13px;font-weight:600;margin-bottom:12px;">
          ${esc(c.guessingVerdict)}
        </div>
        <div style="display:flex;justify-content:space-between;font-size:13px;padding:6px 0;border-bottom:1px solid var(--border);">
          <span>If you had <strong>skipped all guesses</strong>:</span>
          <strong>${c.scoreIfSkippedAllGuesses} / ${s.maxMarks}</strong>
        </div>
        <div style="display:flex;justify-content:space-between;font-size:13px;padding:6px 0;">
          <span>If you fixed your <strong>${m.misconceptions} Confident-Wrong misconceptions</strong>:</span>
          <strong style="color:var(--emerald);">${c.scoreIfNoConfidentErrors} / ${s.maxMarks}</strong>
        </div>
      </div>
    </div>

    <!-- NEEDS MORE PRACTICE ACTION PLAN -->
    <div class="card" style="margin-bottom:20px;">
      <div class="card-title">
        <span>Priority Practice Prescription — Which Subjects & Topics Need More Practice</span>
        <button class="btn btn-emerald btn-sm no-print" onclick="App.quickGenerate('weak_topic_drill')">🎯 Generate Drill on Weak Topics</button>
      </div>
      ${
        data.recommendations.weakSubjects.length === 0
          ? `<div class="badge badge-emerald" style="font-size:13px;padding:8px 14px;">Outstanding! Every tested subject scored in the Strong Mastery zone.</div>`
          : `<div class="grid-3">
              ${data.recommendations.weakSubjects
                .map(
                  (sub) => `
                <div style="border:1px solid var(--border);border-radius:10px;padding:14px;background:var(--surface-alt);">
                  <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;margin-bottom:6px;">
                    <strong style="font-size:14px;">${esc(sub.name)}</strong>
                    <span class="badge ${sub.status === 'critical' ? 'badge-crimson' : sub.status === 'needs_practice' ? 'badge-amber' : 'badge-indigo'}">${esc(sub.status.replace('_', ' '))}</span>
                  </div>
                  <div style="font-size:12.5px;color:var(--text-muted);margin-bottom:8px;">${esc(sub.diagnosis)}</div>
                  <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:6px;">
                    <span>Score: <strong>${sub.score}/${sub.maxMarks} (${sub.scorePct}%)</strong></span>
                    <span>Acc: <strong>${sub.accuracyPct}%</strong></span>
                  </div>
                  <div class="bar-track" style="margin-bottom:10px;">
                    <div class="bar-fill" style="width:${Math.max(4, Math.max(0, sub.scorePct))}%;background:${sub.scorePct < 45 ? 'var(--crimson)' : sub.scorePct < 65 ? 'var(--amber)' : 'var(--primary)'};"></div>
                  </div>
                  <div style="display:flex;gap:6px;" class="no-print">
                    <button class="btn btn-outline btn-sm" onclick="App.openTheorySubject('${esc(sub.id)}')">📖 Study Theory</button>
                    <button class="btn btn-primary btn-sm" onclick="App.practiceSingleSubject('${esc(sub.id)}')">Practice 15 Qs</button>
                  </div>
                </div>`
                )
                .join('')}
            </div>`
      }
    </div>

    <!-- WEAKEST SPECIFIC TOPICS DRILL-DOWN -->
    ${
      data.recommendations.weakTopics?.length
        ? `<div class="card" style="margin-bottom:20px;">
            <div class="card-title">
              <span>Weakest Specific Topics (Pinpoint Revision Targets)</span>
              <span class="badge badge-amber">Ranked by Error + Misconception Priority</span>
            </div>
            <div style="overflow-x:auto;">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Topic</th>
                    <th>Subject</th>
                    <th>Score</th>
                    <th>Accuracy</th>
                    <th>Confident Errors</th>
                    <th>Guesses</th>
                    <th class="no-print">Action</th>
                  </tr>
                </thead>
                <tbody>
                  ${data.recommendations.weakTopics
                    .map(
                      (t) => `
                    <tr>
                      <td><strong>${esc(t.name)}</strong></td>
                      <td style="font-size:12px;color:var(--text-soft);">${esc(t.subjectName)}</td>
                      <td><strong>${t.score}/${t.maxMarks}</strong> (${t.scorePct}%)</td>
                      <td>${t.accuracyPct}%</td>
                      <td>${t.confidentWrong > 0 ? `<span class="badge badge-crimson">${t.confidentWrong}</span>` : '0'}</td>
                      <td>${t.guessTotal}</td>
                      <td class="no-print">
                        <button class="btn btn-outline btn-sm" onclick="App.practiceSingleTopic('${esc(t.id)}', '${esc(t.name)}')">🎯 Quiz 10 Qs</button>
                      </td>
                    </tr>`
                    )
                    .join('')}
                </tbody>
              </table>
            </div>
          </div>`
        : ''
    }

    <!-- SUBJECT-WISE PERFORMANCE TABLE -->
    <div class="card" style="margin-bottom:20px;">
      <div class="card-title">Complete Subject-Wise Breakdown (Accuracy, Correctness & Confidence)</div>
      <div style="overflow-x:auto;">
        <table class="data-table">
          <thead>
            <tr>
              <th>Subject</th>
              <th>Correct / Att / Total</th>
              <th>Net Score</th>
              <th>Accuracy</th>
              <th>Correctness</th>
              <th>Confident Acc</th>
              <th>Guess Acc</th>
              <th>Avg Time</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            ${data.subjects
              .map(
                (sub) => `
              <tr>
                <td>
                  <strong>${esc(sub.name)}</strong>
                  <div style="font-size:11px;color:var(--text-soft);">${esc(sub.sectionName)}</div>
                </td>
                <td>${sub.correct} / ${sub.attempted} / ${sub.total}</td>
                <td><strong>${sub.score}</strong> / ${sub.maxMarks} (${sub.scorePct}%)</td>
                <td>${sub.accuracyPct}%</td>
                <td>${sub.correctnessPct}%</td>
                <td>${sub.confidentTotal ? `${sub.confidentAccuracyPct}% (${sub.confidentCorrect}/${sub.confidentTotal})` : '—'}</td>
                <td>${sub.guessTotal ? `${sub.guessAccuracyPct}% (${sub.guessCorrect}/${sub.guessTotal})` : '—'}</td>
                <td>${sub.avgTimeSec}s</td>
                <td><span class="badge ${sub.status === 'strong' ? 'badge-emerald' : sub.status === 'critical' ? 'badge-crimson' : sub.status === 'needs_practice' ? 'badge-amber' : 'badge-indigo'}">${esc(sub.status.replace('_', ' '))}</span></td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </div>
    </div>

    <!-- DIFFICULTY & QUESTION TYPE BREAKDOWN -->
    <div class="grid-2" style="margin-bottom:20px;">
      <div class="card">
        <div class="card-title">Performance by Difficulty</div>
        <div class="table-scroll"><table class="data-table">
          <thead><tr><th>Level</th><th>Correct / Att / Total</th><th>Accuracy</th><th>Net Score</th></tr></thead>
          <tbody>
            ${data.difficultyBreakdown
              .map(
                (d) => `
              <tr>
                <td><span class="badge ${d.level === 'hard' ? 'badge-crimson' : d.level === 'easy' ? 'badge-emerald' : 'badge-amber'}">${esc(d.level)}</span></td>
                <td>${d.correct} / ${d.attempted} / ${d.total}</td>
                <td><strong>${d.accuracyPct}%</strong></td>
                <td>${d.score >= 0 ? '+' : ''}${d.score}</td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table></div>
      </div>
      <div class="card">
        <div class="card-title">Performance by Question Style (UPESSC 2026 Format)</div>
        <div class="table-scroll"><table class="data-table">
          <thead><tr><th>Style</th><th>Correct / Att / Total</th><th>Accuracy</th><th>Net Score</th></tr></thead>
          <tbody>
            ${data.questionTypeBreakdown
              .map(
                (t) => `
              <tr>
                <td><strong>${esc(t.type.replace('_', ' '))}</strong></td>
                <td>${t.correct} / ${t.attempted} / ${t.total}</td>
                <td><strong>${t.accuracyPct}%</strong></td>
                <td>${t.score >= 0 ? '+' : ''}${t.score}</td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table></div>
      </div>
    </div>

    <!-- QUESTION-BY-QUESTION SOLUTION EXPLORER -->
    <div class="card" id="solutionExplorer">
      <div class="card-title">
        <span>Question-by-Question Solution Explorer (${reviews.length} shown)</span>
      </div>
      <div class="filter-bar no-print">
        ${[
          ['all', 'All Questions'],
          ['confident_wrong', `⚠ Confident & Wrong (${m.misconceptions})`],
          ['guess_wrong', `✕ Guess & Wrong (${m.costlyGuesses})`],
          ['guess_correct', `? Guess & Correct (${m.luckyGuesses})`],
          ['confident_correct', `✓ Confident & Correct (${m.mastery})`],
          ['unattempted', `○ Unattempted (${s.unattemptedCount})`],
        ]
          .map(
            ([val, label]) =>
              `<button class="pill-filter ${state.reviewFilter === val ? 'active' : ''}" onclick="App.filterReview('${val}', false)">${label}</button>`
          )
          .join('')}
        <select class="select" onchange="App.filterReviewSubject(this.value)">
          <option value="all">All Subjects</option>
          ${data.subjects
            .map(
              (sub) =>
                `<option value="${esc(sub.id)}" ${state.reviewSubjectFilter === sub.id ? 'selected' : ''}>${esc(sub.name)}</option>`
            )
            .join('')}
        </select>
      </div>

      ${reviews
        .map(
          (r) => `
        <div class="review-item quad-${esc(r.quadrant)}">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px;">
            <div style="display:flex;gap:7px;align-items:center;flex-wrap:wrap;">
              <strong>Q.${r.qOrder}</strong>
              <span class="badge badge-slate">${esc(r.subjectName)}</span>
              <span style="font-size:12px;color:var(--text-soft);">${esc(r.topicName)}</span>
            </div>
            <div style="display:flex;gap:6px;align-items:center;">
              ${
                r.confidenceTag
                  ? `<span class="badge ${r.confidenceTag === 'confident' ? 'badge-emerald' : 'badge-amber'}">${r.confidenceTag === 'confident' ? '✓ Confident' : '? Guess'}</span>`
                  : '<span class="badge badge-slate">Unattempted</span>'
              }
              <span class="badge ${r.marksAwarded > 0 ? 'badge-emerald' : r.marksAwarded < 0 ? 'badge-crimson' : 'badge-slate'}">
                ${r.marksAwarded > 0 ? '+' + r.marksAwarded : r.marksAwarded} marks
              </span>
              <span style="font-size:11.5px;color:var(--text-soft);">${r.timeSpentSec}s</span>
              ${r.source === 'user_verified' ? '<span class="badge badge-indigo">✓ Key Edited</span>' : ''}
              <button class="btn btn-outline btn-sm no-print" style="padding:3px 9px;font-size:11.5px;" onclick="App.openPickEditor('${esc(r.questionId)}', '${esc(r.selectedOption || '')}', '${esc(r.confidenceTag || 'confident')}')">
                ✎ Edit My Pick
              </button>
              <button class="btn btn-outline btn-sm no-print" style="padding:3px 9px;font-size:11.5px;" onclick="App.openKeyEditor('${esc(r.questionId)}', '${esc(r.correctOption)}')">
                ✎ Edit Key
              </button>
            </div>
          </div>
          ${
            state.editingPickQuestionId === r.questionId
              ? `<div class="no-print" style="margin:10px 0 12px;padding:14px;border-radius:10px;background:#ecfdf5;border:1.5px solid #34d399;">
                  <div style="font-size:13px;font-weight:800;color:#065f46;margin-bottom:8px;">
                    Edit Your Marked Answer / Confidence for Q.${r.qOrder} (Instantly recalculates your score & analytics)
                  </div>
                  <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px;">
                    ${['A', 'B', 'C', 'D', '']
                      .map((opt) => {
                        const activeOpt = (state.editingPickDraftOption ?? '') === opt;
                        const label = opt ? `Option (${opt})${opt === r.correctOption ? ' [Key]' : ''}` : 'Unattempted (0)';
                        return `<button class="btn btn-sm ${activeOpt ? 'btn-emerald' : 'btn-outline'}" onclick="App.selectDraftPickOption('${opt}')">${label}</button>`;
                      })
                      .join('')}
                  </div>
                  <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:10px;">
                    <span style="font-size:12px;font-weight:700;color:#065f46;">Certainty Tag:</span>
                    <button class="btn btn-sm ${state.editingPickDraftConf === 'confident' ? 'btn-emerald' : 'btn-outline'}" onclick="App.selectDraftPickConf('confident')">✓ Confident</button>
                    <button class="btn btn-sm ${state.editingPickDraftConf === 'guess' ? 'btn-primary' : 'btn-outline'}" onclick="App.selectDraftPickConf('guess')">? Guess</button>
                  </div>
                  <div style="display:flex;gap:8px;align-items:center;">
                    <button class="btn btn-emerald btn-sm" ${state.savingPick ? 'disabled' : ''} onclick="App.saveEditedPick('${esc(r.questionId)}')">
                      ${state.savingPick ? 'Recalculating...' : '✓ Save My Pick & Recalculate Total'}
                    </button>
                    <button class="btn btn-outline btn-sm" onclick="App.closePickEditor()">Cancel</button>
                  </div>
                </div>`
              : ''
          }
          ${
            state.editingKeyQuestionId === r.questionId
              ? `<div class="no-print" style="margin:10px 0 12px;padding:14px;border-radius:10px;background:#eef2ff;border:1.5px solid #818cf8;">
                  <div style="font-size:13px;font-weight:800;color:var(--primary);margin-bottom:8px;">
                    Correct Answer Key for Q.${r.qOrder} (Saves permanently & recalculates your total score, accuracy & calibration)
                  </div>
                  <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px;">
                    ${['A', 'B', 'C', 'D']
                      .map((opt) => {
                        const activeOpt = (state.editingKeyDraftOption || r.correctOption) === opt;
                        const tag =
                          opt === r.selectedOption && opt === r.correctOption
                            ? ' (Your Pick & Current)'
                            : opt === r.selectedOption
                              ? ' (Your Pick)'
                              : opt === r.correctOption
                                ? ' (Current Key)'
                                : '';
                        return `<button class="btn btn-sm ${activeOpt ? 'btn-primary' : 'btn-outline'}" onclick="App.selectDraftKeyOption('${opt}')">
                          Option (${opt})${tag}
                        </button>`;
                      })
                      .join('')}
                  </div>
                  <div style="margin-bottom:10px;">
                    <label style="display:block;font-size:11.5px;font-weight:700;color:var(--text-muted);margin-bottom:4px;">EXPLANATION (OPTIONAL UPDATE)</label>
                    <textarea id="editKeyExpInput" class="input" rows="2" style="width:100%;font-family:inherit;">${esc(r.explanationEn || '')}</textarea>
                  </div>
                  <div style="display:flex;gap:8px;align-items:center;">
                    <button class="btn btn-emerald btn-sm" ${state.savingKey ? 'disabled' : ''} onclick="App.saveEditedKey('${esc(r.questionId)}', true)">
                      ${state.savingKey ? 'Recalculating...' : '✓ Save Key & Recalculate Total'}
                    </button>
                    <button class="btn btn-outline btn-sm" onclick="App.closeKeyEditor()">Cancel</button>
                  </div>
                </div>`
              : ''
          }
          <div style="font-weight:600;margin-bottom:4px;white-space:pre-line;">${esc(r.questionEn)}</div>
          ${r.questionHi && r.questionHi !== r.questionEn ? `<div style="font-size:13.5px;color:var(--text-muted);margin-bottom:10px;white-space:pre-line;">${esc(r.questionHi)}</div>` : ''}
          <div>
            ${['A', 'B', 'C', 'D']
              .map((k) => {
                const isRight = k === r.correctOption;
                const isWrongPick = r.selectedOption === k && !isRight;
                const hiSuffix = r.optionsHi?.[k] && r.optionsHi[k] !== r.optionsEn[k] ? ` <span style="color:var(--text-soft);">/ ${esc(r.optionsHi[k])}</span>` : '';
                return `<div class="review-opt ${isRight ? 'is-correct' : ''} ${isWrongPick ? 'is-wrong-pick' : ''}">
                  <strong>(${k})</strong> ${esc(r.optionsEn[k])}${hiSuffix}
                  ${isRight ? ' <strong style="color:var(--emerald);">[Correct Answer]</strong>' : ''}
                  ${isWrongPick ? ' <strong style="color:var(--crimson);">[Your Pick]</strong>' : ''}
                </div>`;
              })
              .join('')}
          </div>
          ${
            r.explanationEn
              ? `<div class="explanation-box">
                  <strong>Explanation:</strong> ${esc(r.explanationEn)}
                  ${r.explanationHi ? `<div style="margin-top:4px;color:var(--text-soft);">${esc(r.explanationHi)}</div>` : ''}
                </div>`
              : ''
          }
        </div>`
        )
        .join('')}
    </div>
  `;
}

/* ==================== DEDICATED GS 2026 SPECIAL SECTION ==================== */
function renderGs2026Special(root) {
  if (state.gs2026Loading && !state.gs2026Data) {
    root.innerHTML = `<div class="empty-state"><div class="spinner dark"></div><p>Loading UP TGT 2026 GS Special Arena...</p></div>`;
    return;
  }
  const gs = state.gs2026Data;
  if (!gs) {
    root.innerHTML = `<div class="card empty-state"><p>GS 2026 Special data unavailable.</p><button class="btn btn-primary" onclick="App.navigate('gs2026')">Retry</button></div>`;
    return;
  }
  const { blueprint, progress, papers, inProgress } = gs;
  const { exam, bankTotals, sections } = blueprint;
  const pillars = sections.flatMap((s) => s.subjects);

  root.innerHTML = `
    <div class="score-hero" style="background:linear-gradient(135deg,#0f172a 0%,#1e3a8a 55%,#047857 100%);margin-bottom:20px;">
      <div>
        <span class="badge" style="background:rgba(255,255,255,0.2);color:#fff;margin-bottom:8px;">SEPARATE PART-I GK ARENA • ACTUAL DEC 2026 PATTERN</span>
        <h1 style="margin:0 0 6px;font-size:26px;font-weight:900;line-height:1.15;">UP TGT 2026 GS Special</h1>
        <p style="margin:0;font-size:13.5px;color:#e0e7ff;">Attempt standalone <strong>30-Question / 90-Mark / 30-Minute</strong> General Knowledge papers modeled directly on the actual Dec 2026 UP TGT Part-I GK exam — kept separate from your 120-Q Commerce mocks.</p>
      </div>
      <div class="hero-metrics">
        <div class="hero-stat">
          <div class="hero-stat-label">Verified GS Bank</div>
          <div class="hero-stat-val">${bankTotals.verifiedCount}</div>
          <div style="font-size:11px;color:#c7d2fe;">${bankTotals.unseenCount} unseen • Blind-verified</div>
        </div>
        <div class="hero-stat">
          <div class="hero-stat-label">Full GS Papers</div>
          <div class="hero-stat-val">${bankTotals.fullPapersPossible}+</div>
          <div style="font-size:11px;color:#c7d2fe;">Non-repeating 30-Q sets</div>
        </div>
        <div class="hero-stat">
          <div class="hero-stat-label">GS Tests Taken</div>
          <div class="hero-stat-val">${progress.totalAttempts}</div>
          <div style="font-size:11px;color:#c7d2fe;">Isolated GS tracking</div>
        </div>
        <div class="hero-stat">
          <div class="hero-stat-label">GS Avg Score</div>
          <div class="hero-stat-val">${progress.totalAttempts ? progress.avgScorePct + '%' : '—'}</div>
          <div style="font-size:11px;color:#c7d2fe;">${progress.totalAttempts ? `Acc: ${progress.avgAccuracyPct}%` : 'Target: 80%+ (72/90)'}</div>
        </div>
      </div>
    </div>

    ${
      inProgress.length > 0
        ? `<div class="card" style="margin-bottom:20px;background:linear-gradient(135deg,#eef2ff,#ecfdf5);border:1.5px solid #34d399;">
            <div class="card-title" style="margin-bottom:10px;">
              <span style="color:#065f46;">⏸ Resume In-Progress GS Test</span>
              <span class="badge badge-emerald">Auto-Saved</span>
            </div>
            <div style="display:flex;flex-direction:column;gap:8px;">
              ${inProgress
                .slice(0, 2)
                .map(
                  (ip) => `
                <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;background:#fff;padding:12px 14px;border-radius:10px;border:1px solid #a7f3d0;">
                  <div>
                    <div style="font-weight:750;">${esc(ip.paperTitle)}</div>
                    <div style="font-size:12.5px;color:var(--text-muted);">Answered <strong>${ip.answeredCount}/${ip.totalQuestions}</strong> • On Q.${(ip.currentIndex || 0) + 1} • Left: <strong>${fmtTime(ip.remainingSec || 0)}</strong></div>
                  </div>
                  <div style="display:flex;gap:8px;">
                    <button class="btn btn-emerald btn-sm" onclick="App.resumeAttemptById('${esc(ip.attemptId)}')">▶ Resume GS Test</button>
                    <button class="btn btn-outline btn-sm" style="color:var(--crimson);border-color:var(--crimson-border);" onclick="App.deleteAttemptById('${esc(ip.attemptId)}', '${esc(ip.paperTitle)}')">🗑 Discard</button>
                  </div>
                </div>`
                )
                .join('')}
            </div>
          </div>`
        : ''
    }

    <div class="grid-3" style="margin-bottom:20px;">
      <div class="card" style="border:2px solid var(--primary);background:#fafbff;display:flex;flex-direction:column;justify-content:space-between;gap:12px;">
        <div>
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
            <strong style="font-size:15.5px;">⚡ 30-Q UP TGT GS Mock</strong>
            <span class="badge badge-indigo">30 min • 90 Marks</span>
          </div>
          <p style="margin:0;font-size:13px;color:var(--text-muted);">Exact Dec 2026 distribution: Biology/Health (6), Higher Ed/UGC/ICT/Apps (6), Space/Defence/Sports/Reports (6), History/Acts (4), Geography/UP Infra (4), Econ/NI Numericals (4).</p>
        </div>
        <button class="btn btn-primary" onclick="App.launchGs2026Paper('full_mock')">🚀 Generate & Start 30-Q GS Mock</button>
      </div>

      <div class="card" style="display:flex;flex-direction:column;justify-content:space-between;gap:12px;">
        <div>
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
            <strong style="font-size:15.5px;">✨ Fresh AI GS Paper (GPT-5)</strong>
            <span class="badge badge-purple">Live Blind-Verified</span>
          </div>
          <p style="margin:0;font-size:13px;color:var(--text-muted);">Creates 30 brand-new bilingual Dec-2026-style GS questions live using GPT-5 grounded in saved GS theory notes and blind-verifies every answer.</p>
        </div>
        <button class="btn btn-outline" onclick="App.launchGs2026Paper('fresh_ai', 30)">✨ Generate Live AI GS Paper</button>
      </div>

      <div class="card" style="display:flex;flex-direction:column;justify-content:space-between;gap:12px;">
        <div>
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
            <strong style="font-size:15.5px;">🎯 Weak GS Pillar Drill</strong>
            <span class="badge badge-amber">15 Qs • Adaptive</span>
          </div>
          <p style="margin:0;font-size:13px;color:var(--text-muted);">Automatically focuses on your lowest-accuracy & Confident-Wrong GS topics from past GS attempts.</p>
        </div>
        <button class="btn btn-emerald" onclick="App.launchGs2026Paper('weak_topic_drill', 15)">🎯 Launch 15-Q Weak GS Drill</button>
      </div>
    </div>

    <div class="card" style="margin-bottom:20px;">
      <div class="card-title">
        <span>6 High-Weightage Pillars (Dec 2026 UP TGT GS Pattern) — Practice Any Pillar Separately</span>
        <span class="badge badge-slate">Total: 30 Qs / Paper</span>
      </div>
      <div class="grid-3">
        ${pillars
          .map(
            (sub) => `
          <div style="border:1px solid var(--border);border-radius:10px;padding:14px;background:var(--surface-alt);display:flex;flex-direction:column;justify-content:space-between;gap:10px;">
            <div>
              <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;margin-bottom:4px;">
                <strong style="font-size:14px;">${esc(sub.name)}</strong>
                <span class="badge badge-indigo">${sub.questionCount} Qs/paper</span>
              </div>
              <div style="font-size:12px;color:var(--text-soft);margin-bottom:8px;">${esc(sub.nameHi)}</div>
              <div style="font-size:12px;color:var(--text-muted);margin-bottom:8px;">
                ${sub.topics.map((t) => `• ${esc(t.name.split('(')[0].trim())}`).join('<br/>')}
              </div>
            </div>
            <div>
              <div style="display:flex;justify-content:space-between;font-size:11.5px;color:var(--text-soft);margin-bottom:8px;">
                <span>Bank: <strong>${sub.verifiedCount} verified</strong></span>
                <span>${sub.nonRepeatingPapers} full sets</span>
              </div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                <button class="btn btn-primary btn-sm" onclick="App.practiceGsPillar('${esc(sub.id)}', '${esc(sub.name)}')">Practice 10 Qs</button>
                <button class="btn btn-outline btn-sm" onclick="App.openGsTheory('${esc(sub.id)}')">📖 Theory</button>
              </div>
            </div>
          </div>`
          )
          .join('')}
      </div>
    </div>

    <div class="grid-2">
      <div class="card">
        <div class="card-title">Your GS 2026 Test History (${progress.recentAttempts.length})</div>
        ${
          progress.recentAttempts.length === 0
            ? `<div class="empty-state">No standalone GS tests submitted yet. Click <strong>Generate & Start 30-Q GS Mock</strong> above!</div>`
            : `<div class="table-scroll"><table class="data-table">
                <thead><tr><th>GS Paper</th><th>Score</th><th>Acc</th><th>Action</th></tr></thead>
                <tbody>
                  ${progress.recentAttempts
                    .slice(0, 10)
                    .map(
                      (a) => `
                    <tr>
                      <td>
                        <div style="font-weight:650;">${esc(a.title)}</div>
                        <div style="font-size:11px;color:var(--text-soft);">${new Date(a.submitted_at).toLocaleString()}</div>
                      </td>
                      <td><strong>${a.score}/${a.max_marks}</strong> <span class="badge ${a.scorePct >= 75 ? 'badge-emerald' : a.scorePct >= 55 ? 'badge-amber' : 'badge-crimson'}">${a.scorePct}%</span></td>
                      <td>${a.accuracy_pct}%</td>
                      <td style="display:flex;gap:6px;flex-wrap:wrap;">
                        <button class="btn btn-outline btn-sm" onclick="App.openAttemptAnalytics('${esc(a.id)}')">Analyze →</button>
                        <button class="btn btn-outline btn-sm" style="color:var(--crimson);border-color:var(--crimson-border);" onclick="App.deleteAttemptById('${esc(a.id)}', '${esc(a.title)}')">🗑</button>
                      </td>
                    </tr>`
                    )
                    .join('')}
                </tbody>
              </table></div>`
        }
      </div>

      <div class="card">
        <div class="card-title">Generated GS 2026 Papers Vault (${papers.length})</div>
        ${
          papers.length === 0
            ? `<div class="empty-state">No GS 2026 papers generated yet.</div>`
            : `<div class="table-scroll"><table class="data-table">
                <thead><tr><th>Title</th><th>Format</th><th>Actions</th></tr></thead>
                <tbody>
                  ${papers
                    .slice(0, 10)
                    .map(
                      (p) => `
                    <tr>
                      <td>
                        <div style="font-weight:650;">${esc(p.title)}</div>
                        <div style="font-size:11px;color:var(--text-soft);">${new Date(p.createdAt).toLocaleString()}</div>
                      </td>
                      <td>${p.totalQuestions} Qs • ${p.maxMarks}M</td>
                      <td style="display:flex;gap:6px;flex-wrap:wrap;">
                        <button class="btn btn-primary btn-sm" onclick="App.startPaperAttempt('${esc(p.id)}')">Take</button>
                        <button class="btn btn-outline btn-sm" onclick="App.openPrintable('${esc(p.id)}')">Print</button>
                        <button class="btn btn-outline btn-sm" style="color:var(--crimson);border-color:var(--crimson-border);" onclick="App.deletePaperById('${esc(p.id)}', '${esc(p.title)}')">🗑</button>
                      </td>
                    </tr>`
                    )
                    .join('')}
                </tbody>
              </table></div>`
        }
      </div>
    </div>
  `;
}

/* ==================== 5. THEORY & FORMULA LIBRARY ==================== */
function renderTheory(root) {
  const subjects = state.theory || [];
  if (!subjects.length) {
    root.innerHTML = `<div class="card empty-state">Theory files are still generating or not found for this exam.</div>`;
    return;
  }
  const active = subjects.find((s) => s.subjectId === state.activeTheorySubjectId) || subjects[0];

  root.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">Structured Theory, Formulas & Exam Traps Library</h1>
        <p class="page-desc">This saved knowledge base powers both your revision and ExamForge's AI Question Generator.</p>
      </div>
      <button class="btn btn-primary" onclick="App.practiceSingleSubject('${esc(active.subjectId)}')">Practice 15 Qs on ${esc(active.subjectName)}</button>
    </div>

    <div class="theory-layout">
      <div class="card theory-sidebar">
        <div style="font-size:11.5px;font-weight:800;color:var(--text-soft);padding:4px 8px 6px;text-transform:uppercase;">All ${subjects.length} Subjects</div>
        <div class="theory-subject-list">
          ${subjects
            .map(
              (s) => `
            <button class="nav-btn ${s.subjectId === active.subjectId ? 'active' : ''}" style="text-align:left;width:100%;" onclick="App.openTheorySubject('${esc(s.subjectId)}')">
              <div>${esc(s.subjectName)}</div>
              <div style="font-size:11px;opacity:0.78;">${(s.topics || []).length} topics</div>
            </button>`
            )
            .join('')}
        </div>
      </div>

      <div>
        <div class="card" style="margin-bottom:16px;background:var(--primary-light);border-color:#c7d2fe;">
          <h2 style="margin:0 0 6px;font-size:19px;color:var(--primary);">${esc(active.subjectName)}</h2>
          <div style="font-size:13.5px;color:#312e81;margin-bottom:8px;">${esc(active.subjectNameHi || '')}</div>
          <p style="margin:0;font-size:13.5px;color:#1e1b4b;">${esc(active.overview || '')}</p>
        </div>

        ${(active.topics || [])
          .map(
            (t) => `
          <div class="theory-topic-card">
            <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;">
              <div>
                <h3 style="margin:0;font-size:16.5px;">${esc(t.title)}</h3>
                <div style="font-size:13px;color:var(--text-soft);">${esc(t.titleHi || '')}</div>
              </div>
              <button class="btn btn-outline btn-sm" onclick="App.practiceSingleTopic('${esc(t.topicId)}', '${esc(t.title)}')">🎯 Quiz 10 Qs</button>
            </div>
            <p style="font-size:14px;color:var(--text);margin:10px 0;">${esc(t.summary || '')}</p>

            ${
              t.keyPoints?.length
                ? `<div class="theory-section-label">High-Yield Key Points</div>
                   <ul class="theory-list">${t.keyPoints.map((kp) => `<li>${esc(kp)}</li>`).join('')}</ul>`
                : ''
            }
            ${
              t.formulasOrRules?.length
                ? `<div class="theory-section-label">Formulas, Rules & Journal Entries</div>
                   <ul class="theory-list">${t.formulasOrRules.map((f) => `<li><code>${esc(f)}</code></li>`).join('')}</ul>`
                : ''
            }
            ${
              t.landmarkFacts?.length
                ? `<div class="theory-section-label">Landmark Acts, Cases & Exam Facts</div>
                   <ul class="theory-list">${t.landmarkFacts.map((lf) => `<li>${esc(lf)}</li>`).join('')}</ul>`
                : ''
            }
            ${
              t.commonTraps?.length
                ? `<div class="trap-box">
                     <div style="font-size:12px;font-weight:800;color:var(--amber);margin-bottom:4px;">⚠ COMMON +3/−1 EXAM TRAPS TO AVOID</div>
                     <ul class="theory-list">${t.commonTraps.map((tr) => `<li>${esc(tr)}</li>`).join('')}</ul>
                   </div>`
                : ''
            }
          </div>`
          )
          .join('')}
      </div>
    </div>
  `;
}

/* ==================== 6. QUESTION BANK EXPLORER ==================== */
async function loadBankQuestions() {
  const f = state.bankFilters;
  const qs = new URLSearchParams({
    subjectId: f.subjectId,
    topicId: f.topicId,
    difficulty: f.difficulty,
    questionType: f.questionType,
    search: f.search,
    limit: '25',
    offset: String(f.offset),
  });
  state.bankPage = await api(`/api/exams/${state.activeExamId}/questions?${qs.toString()}`);
  render();
}

function renderBank(root) {
  const { sections, bankTotals } = state.blueprint;
  const allSubjects = sections.flatMap((s) => s.subjects);
  const f = state.bankFilters;
  const bp = state.bankPage;

  const selectedSub = allSubjects.find((s) => s.id === f.subjectId);

  root.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">Verified Question Bank Explorer</h1>
        <p class="page-desc">${bankTotals.verifiedCount.toLocaleString()} blind-verified bilingual MCQs balanced across all 69 UP TGT Commerce topics.</p>
      </div>
      <div style="display:flex;gap:8px;">
        <button class="btn btn-outline" onclick="App.reloadBank()">↻ Sync Latest Disk Questions</button>
      </div>
    </div>

    <div class="card" style="margin-bottom:16px;">
      <div class="filter-bar" style="margin-bottom:0;">
        <select class="select" onchange="App.updateBankFilter('subjectId', this.value)">
          <option value="">All 13 Subjects</option>
          ${allSubjects.map((s) => `<option value="${esc(s.id)}" ${f.subjectId === s.id ? 'selected' : ''}>${esc(s.name)} (${s.verifiedCount})</option>`).join('')}
        </select>
        ${
          selectedSub
            ? `<select class="select" onchange="App.updateBankFilter('topicId', this.value)">
                <option value="">All Topics in ${esc(selectedSub.name)}</option>
                ${selectedSub.topics.map((t) => `<option value="${esc(t.id)}" ${f.topicId === t.id ? 'selected' : ''}>${esc(t.name)} (${t.verifiedCount})</option>`).join('')}
              </select>`
            : ''
        }
        <select class="select" onchange="App.updateBankFilter('difficulty', this.value)">
          <option value="">All Difficulties</option>
          <option value="easy" ${f.difficulty === 'easy' ? 'selected' : ''}>Easy</option>
          <option value="medium" ${f.difficulty === 'medium' ? 'selected' : ''}>Medium</option>
          <option value="hard" ${f.difficulty === 'hard' ? 'selected' : ''}>Hard</option>
        </select>
        <input id="bankSearchInput" class="input" style="flex:1 1 200px;min-width:0;" placeholder="Search English / Hindi text..." value="${esc(f.search)}" oninput="App.debouncedBankSearch(this.value)" onkeydown="if(event.key==='Enter') App.updateBankFilter('search', this.value)" />
        <button class="btn btn-outline btn-sm" onclick="App.updateBankFilter('search', document.getElementById('bankSearchInput')?.value || '')">Search</button>
        ${
          f.topicId
            ? `<button class="btn btn-primary btn-sm" onclick="App.topUpTopic('${esc(f.topicId)}')">✨ AI Top-Up (+5 Verified Qs)</button>`
            : ''
        }
      </div>
    </div>

    ${
      !bp
        ? `<div class="empty-state"><div class="spinner dark"></div><p>Loading question bank...</p></div>`
        : `<div style="margin-bottom:10px;font-size:13px;color:var(--text-muted);display:flex;justify-content:space-between;align-items:center;">
             <span>Showing ${bp.questions.length} of <strong>${bp.total.toLocaleString()}</strong> matching verified questions</span>
             <div style="display:flex;gap:8px;">
               <button class="btn btn-outline btn-sm" ${f.offset === 0 ? 'disabled' : ''} onclick="App.pageBank(-25)">← Prev</button>
               <button class="btn btn-outline btn-sm" ${f.offset + 25 >= bp.total ? 'disabled' : ''} onclick="App.pageBank(25)">Next →</button>
             </div>
           </div>
           ${bp.questions
             .map(
               (q, i) => `
             <div class="review-item">
               <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
                 <div style="display:flex;gap:6px;flex-wrap:wrap;">
                   <span class="badge badge-indigo">#${f.offset + i + 1}</span>
                   <span class="badge badge-slate">${esc(q.subjectId)}</span>
                   <span class="badge badge-emerald">✓ Verified (${Math.round((q.confidenceScore || 0.99) * 100)}%)</span>
                   <span class="badge badge-amber">${esc(q.difficulty)} • ${esc(q.questionType)}</span>
                 </div>
                 <div style="display:flex;gap:8px;align-items:center;">
                   <span style="font-size:12px;color:var(--text-soft);">Served ${q.timesServed}x • Key: <strong>${q.correctOption}</strong></span>
                   <button class="btn btn-outline btn-sm" style="padding:3px 9px;font-size:11.5px;" onclick="App.openKeyEditor('${esc(q.id)}', '${esc(q.correctOption)}')">✎ Edit Key</button>
                 </div>
               </div>
               ${
                 state.editingKeyQuestionId === q.id
                   ? `<div style="margin:8px 0 12px;padding:12px;border-radius:10px;background:#eef2ff;border:1.5px solid #818cf8;">
                       <div style="font-size:12.5px;font-weight:800;color:var(--primary);margin-bottom:8px;">Edit Answer Key (Updates Bank & Recalculates All Past Tests)</div>
                       <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px;">
                         ${['A', 'B', 'C', 'D']
                           .map(
                             (opt) =>
                               `<button class="btn btn-sm ${(state.editingKeyDraftOption || q.correctOption) === opt ? 'btn-primary' : 'btn-outline'}" onclick="App.selectDraftKeyOption('${opt}')">Option (${opt})</button>`
                           )
                           .join('')}
                       </div>
                       <textarea id="editKeyExpInput" class="input" rows="2" style="width:100%;font-family:inherit;margin-bottom:8px;">${esc(q.explanationEn || '')}</textarea>
                       <div style="display:flex;gap:8px;">
                         <button class="btn btn-emerald btn-sm" ${state.savingKey ? 'disabled' : ''} onclick="App.saveEditedKey('${esc(q.id)}', false)">✓ Save Key</button>
                         <button class="btn btn-outline btn-sm" onclick="App.closeKeyEditor()">Cancel</button>
                       </div>
                     </div>`
                   : ''
               }
               <div style="font-weight:600;margin-bottom:4px;white-space:pre-line;">${esc(q.questionEn)}</div>
               <div style="font-size:13px;color:var(--text-muted);margin-bottom:8px;white-space:pre-line;">${esc(q.questionHi)}</div>
               <div class="options-grid-2">
                 ${['A', 'B', 'C', 'D']
                   .map(
                     (k) => `<div class="review-opt ${k === q.correctOption ? 'is-correct' : ''}"><strong>(${k})</strong> ${esc(q.optionsEn[k])}</div>`
                   )
                   .join('')}
               </div>
               ${q.explanationEn ? `<div class="explanation-box"><strong>Solution:</strong> ${esc(q.explanationEn)}</div>` : ''}
             </div>`
             )
             .join('')}`
    }
  `;
}

/* ==================== PRINTABLE QUESTION PAPER + KEY ==================== */
function renderPrintablePaper(root) {
  const p = state.printablePaper;
  if (!p) return navigate('studio');
  root.innerHTML = `
    <div class="page-header no-print">
      <div>
        <h1 class="page-title">${esc(p.title)} — Printable Paper & Answer Key</h1>
        <p class="page-desc">${p.totalQuestions} Bilingual MCQs • ${p.maxMarks} Marks • +${p.marksCorrect}/${p.marksIncorrect}</p>
      </div>
      <div style="display:flex;gap:8px;">
        <button class="btn btn-primary" onclick="window.print()">🖨 Print / Save PDF</button>
        <button class="btn btn-emerald" onclick="App.startPaperAttempt('${esc(p.id)}')">Take as Live Test</button>
        <button class="btn btn-outline" onclick="App.navigate('studio')">← Back</button>
      </div>
    </div>

    <div class="card" style="margin-bottom:20px;">
      <h2 style="margin:0 0 6px;">${esc(p.title)}</h2>
      <p style="margin:0 0 18px;font-size:13px;color:var(--text-muted);">Time: ${p.durationMinutes} Minutes | Max Marks: ${p.maxMarks} | Marking: +${p.marksCorrect} for Correct, ${p.marksIncorrect} for Incorrect</p>
      ${p.questions
        .map(
          (q) => `
        <div style="padding:12px 0;border-bottom:1px solid var(--border);break-inside:avoid;">
          <div style="font-weight:700;margin-bottom:3px;white-space:pre-line;">Q.${q.qOrder}. ${esc(q.questionEn)}</div>
          <div style="font-size:13.5px;color:var(--text-muted);margin-bottom:6px;white-space:pre-line;">${esc(q.questionHi)}</div>
          <div class="options-grid-2">
            ${['A', 'B', 'C', 'D'].map((k) => `<div><strong>(${k})</strong> ${esc(q.optionsEn[k])} / ${esc(q.optionsHi[k])}</div>`).join('')}
          </div>
        </div>`
        )
        .join('')}
    </div>

    <div class="card">
      <h3 style="margin-top:0;">Verified Answer Key</h3>
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(90px,1fr));gap:6px;font-size:13px;">
        ${p.questions.map((q) => `<div style="padding:5px 8px;border:1px solid var(--border);border-radius:6px;"><strong>Q.${q.qOrder}:</strong> ${q.correctOption}</div>`).join('')}
      </div>
    </div>
  `;
}

/* ==================== ACTIONS & EXAM CONTROLLER ==================== */
function getTotalElapsedSec(sess) {
  if (!sess) return 0;
  return (sess.elapsedBaseSec || 0) + Math.max(0, Math.round((Date.now() - sess.sessionStartMs) / 1000));
}

function buildPaperRecovery(sess) {
  return {
    paperId: sess.paper.id,
    examId: sess.paper.examId,
    title: sess.paper.title,
    mode: sess.paper.mode,
    durationMinutes: sess.paper.durationMinutes,
    marksCorrect: sess.paper.marksCorrect,
    marksIncorrect: sess.paper.marksIncorrect,
    questionIds: sess.paper.questions.map((q) => q.id),
    startedAt: sess.startedAt,
    currentIndex: sess.currentIndex,
    remainingSec: sess.remainingSec,
    langMode: sess.langMode,
    totalTimeSpentSec: getTotalElapsedSec(sess),
  };
}

function buildAnswersArray(sess) {
  return sess.paper.questions.map((q) => {
    const a = sess.answers.get(q.id) || {};
    return {
      questionId: q.id,
      selectedOption: a.selectedOption || null,
      confidenceTag: a.confidenceTag || 'confident',
      markedForReview: Boolean(a.markedForReview),
      timeSpentSec: a.timeSpentSec || 0,
    };
  });
}

function updateSaveIndicator(status) {
  if (!state.examSession) return;
  state.examSession.saveStatus = status;
  const el = document.getElementById('examSaveStatus');
  if (!el) return;
  if (status === 'saving') {
    el.textContent = '↻ Saving...';
    el.style.color = '#cbd5e1';
  } else if (status === 'local') {
    el.textContent = '💾 Local Backup';
    el.style.color = '#fcd34d';
  } else {
    el.textContent = '☁ Auto-Saved';
    el.style.color = '#6ee7b7';
  }
}

async function syncProgressToServer(sess, keepalive = false) {
  if (!sess || sess.submitting) return;
  updateSaveIndicator('saving');
  const body = JSON.stringify({
    currentIndex: sess.currentIndex,
    remainingSec: sess.remainingSec,
    langMode: sess.langMode,
    totalTimeSpentSec: getTotalElapsedSec(sess),
    answers: buildAnswersArray(sess).filter((a) => a.selectedOption || a.markedForReview || a.timeSpentSec > 0),
    paperRecovery: buildPaperRecovery(sess),
  });
  try {
    const res = await fetch(`/api/attempts/${encodeURIComponent(sess.attemptId)}/progress`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body,
      keepalive,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    updateSaveIndicator('saved');
  } catch {
    updateSaveIndicator('local');
  }
}

function scheduleCloudSave() {
  const sess = state.examSession;
  if (!sess) return;
  writeLocalBackup(sess);
  clearTimeout(sess.saveDebounceHandle);
  sess.saveDebounceHandle = setTimeout(() => {
    if (state.examSession && state.examSession.attemptId === sess.attemptId) {
      syncProgressToServer(state.examSession).catch(() => {});
    }
  }, 1500);
}

function recordTimeOnCurrentQuestion() {
  const sess = state.examSession;
  if (!sess) return;
  const q = sess.paper.questions[sess.currentIndex];
  const elapsed = Math.round((Date.now() - sess.qEnteredMs) / 1000);
  if (elapsed > 0) {
    const cur = sess.answers.get(q.id) || { selectedOption: null, confidenceTag: 'confident', markedForReview: false, timeSpentSec: 0 };
    cur.timeSpentSec += elapsed;
    sess.answers.set(q.id, cur);
  }
  sess.qEnteredMs = Date.now();
}

function stopExamTimers() {
  const sess = state.examSession;
  if (!sess) return;
  if (sess.timerHandle) clearInterval(sess.timerHandle);
  if (sess.heartbeatHandle) clearInterval(sess.heartbeatHandle);
  if (sess.saveDebounceHandle) clearTimeout(sess.saveDebounceHandle);
  sess.timerHandle = null;
  sess.heartbeatHandle = null;
  sess.saveDebounceHandle = null;
}

function mountExamSession({ attemptId, paper, currentIndex = 0, langMode = 'bilingual', remainingSec, elapsedBaseSec = 0, startedAt, answersMap }) {
  stopExamTimers();
  const safeIndex = Math.max(0, Math.min(paper.questions.length - 1, Number(currentIndex) || 0));
  const safeRemaining = remainingSec !== undefined && remainingSec !== null ? Math.max(1, Number(remainingSec)) : paper.durationMinutes * 60;

  let tickCounter = 0;
  const sess = {
    attemptId,
    paper,
    currentIndex: safeIndex,
    langMode: ['bilingual', 'en', 'hi'].includes(langMode) ? langMode : 'bilingual',
    answers: answersMap || new Map(),
    startedAt: startedAt || new Date().toISOString(),
    elapsedBaseSec,
    sessionStartMs: Date.now(),
    qEnteredMs: Date.now(),
    remainingSec: safeRemaining,
    saveStatus: 'saved',
    submitting: false,
    timerHandle: null,
    heartbeatHandle: null,
    saveDebounceHandle: null,
  };
  state.examSession = sess;
  window.location.hash = `#exam/${encodeURIComponent(attemptId)}`;
  writeLocalBackup(sess);

  // 1-second exam countdown + 10-second localStorage backup
  sess.timerHandle = setInterval(() => {
    if (!state.examSession || state.examSession.attemptId !== attemptId) return;
    state.examSession.remainingSec--;
    tickCounter++;
    const el = document.getElementById('examTimerDisplay');
    if (el) {
      el.textContent = `⏱ ${fmtTime(state.examSession.remainingSec)}`;
      if (state.examSession.remainingSec < 180) el.className = 'timer-box danger';
      else if (state.examSession.remainingSec < 600) el.className = 'timer-box warn';
    }
    if (tickCounter % 10 === 0) {
      writeLocalBackup(state.examSession);
    }
    if (state.examSession.remainingSec <= 0) {
      submitExamNow();
    }
  }, 1000);

  // 3-minute cloud auto-save & keep-alive heartbeat (prevents Render 15-min idle sleep during 2-hr exams!)
  sess.heartbeatHandle = setInterval(() => {
    if (!state.examSession || state.examSession.attemptId !== attemptId) return;
    recordTimeOnCurrentQuestion();
    writeLocalBackup(state.examSession);
    syncProgressToServer(state.examSession).catch(() => {});
  }, 180_000);

  state.currentView = 'exam';
  render();
}

async function startPaperAttempt(paperId) {
  try {
    const { attempt, paper } = await api(`/api/papers/${paperId}/attempts`, { method: 'POST', body: '{}' });
    mountExamSession({
      attemptId: attempt.attemptId,
      paper,
      currentIndex: 0,
      langMode: paper.examId?.startsWith('upsc-') ? 'en' : 'bilingual',
      remainingSec: attempt.remainingSec ?? paper.durationMinutes * 60,
      elapsedBaseSec: 0,
      startedAt: attempt.startedAt,
      answersMap: new Map(),
    });
  } catch (err) {
    toast(err.message, 'error');
  }
}

async function resumeAttemptById(attemptId, silentIfMissing = false) {
  const local = readLocalBackup();
  const hasMatchingLocal = local && local.attemptId === attemptId;

  try {
    const data = await api(`/api/attempts/${encodeURIComponent(attemptId)}`);
    if (data.attempt?.status === 'submitted' && data.analytics) {
      clearLocalBackup(attemptId);
      state.activeAnalytics = data.analytics;
      state.currentView = 'analytics';
      setActiveNav('analytics');
      if (window.location.hash.startsWith('#exam/')) history.replaceState(null, '', window.location.pathname);
      render();
      return true;
    }

    const att = data.attempt;
    const paper = data.paper;
    const answersMap = new Map();
    for (const a of att.answers || []) {
      answersMap.set(a.questionId, {
        selectedOption: a.selectedOption || null,
        confidenceTag: a.confidenceTag || 'confident',
        markedForReview: Boolean(a.markedForReview),
        timeSpentSec: a.timeSpentSec || 0,
      });
    }

    // Merge fresher localStorage backup if browser had unsynced clicks right before refresh
    let curIdx = att.currentIndex || 0;
    let remSec = att.remainingSec ?? paper.durationMinutes * 60;
    let langMode = att.langMode || 'bilingual';
    let elapsedBase = att.timeSpentSec || 0;

    if (hasMatchingLocal) {
      const srvTs = new Date(att.lastSavedAt || 0).getTime();
      const locTs = new Date(local.updatedAt || 0).getTime();
      if (locTs >= srvTs) {
        curIdx = local.currentIndex ?? curIdx;
        remSec = local.remainingSec ?? remSec;
        langMode = local.langMode || langMode;
        elapsedBase = Math.max(elapsedBase, local.totalTimeSpentSec || 0);
        for (const a of local.answers || []) {
          answersMap.set(a.questionId, {
            selectedOption: a.selectedOption || null,
            confidenceTag: a.confidenceTag || 'confident',
            markedForReview: Boolean(a.markedForReview),
            timeSpentSec: a.timeSpentSec || 0,
          });
        }
      }
    }

    mountExamSession({
      attemptId: att.attemptId,
      paper,
      currentIndex: curIdx,
      langMode,
      remainingSec: remSec,
      elapsedBaseSec: elapsedBase,
      startedAt: att.startedAt,
      answersMap,
    });
    toast(`Resumed "${paper.title}" at Q.${curIdx + 1} (${fmtTime(remSec)} left)`, 'success');
    return true;
  } catch (err) {
    // Self-healing fallback: if Render restarted without Supabase yet, recover paper & attempt via localStorage!
    if (hasMatchingLocal) {
      try {
        await api(`/api/attempts/${encodeURIComponent(attemptId)}/progress`, {
          method: 'PATCH',
          body: JSON.stringify({
            currentIndex: local.currentIndex,
            remainingSec: local.remainingSec,
            langMode: local.langMode,
            totalTimeSpentSec: local.totalTimeSpentSec,
            answers: local.answers,
            paperRecovery: local,
          }),
        });
        return await resumeAttemptById(attemptId, silentIfMissing);
      } catch {
        // fall through
      }
    }
    if (!silentIfMissing) {
      toast(`Could not resume test: ${err.message}`, 'error');
    }
    if (window.location.hash.startsWith('#exam/')) history.replaceState(null, '', window.location.pathname);
    return false;
  }
}

async function submitExamNow() {
  const sess = state.examSession;
  if (!sess || sess.submitting) return;
  recordTimeOnCurrentQuestion();
  writeLocalBackup(sess);
  sess.submitting = true;
  stopExamTimers();
  render();

  const payload = {
    answers: buildAnswersArray(sess),
    totalTimeSpentSec: getTotalElapsedSec(sess),
    paperRecovery: buildPaperRecovery(sess),
  };

  // Automatic retry loop (handles Render cold-start wakeups cleanly without losing a 2-hour exam!)
  let lastErr;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const { analytics } = await api(`/api/attempts/${encodeURIComponent(sess.attemptId)}/submit`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      clearLocalBackup(sess.attemptId);
      state.examSession = null;
      state.activeAnalytics = analytics;
      state.reviewFilter = 'all';
      state.reviewSubjectFilter = 'all';
      if (window.location.hash.startsWith('#exam/')) history.replaceState(null, '', window.location.pathname);
      await loadExamData(state.activeExamId);
      state.currentView = 'analytics';
      setActiveNav('analytics');
      toast(`Test submitted & saved! Score: ${analytics.summary.score}/${analytics.summary.maxMarks}`, 'success');
      render();
      return;
    } catch (err) {
      lastErr = err;
      if (attempt < 3) {
        toast(`Server waking up... retrying submit (${attempt + 1}/3)`, 'info');
        await new Promise((r) => setTimeout(r, 2500 * attempt));
      }
    }
  }

  // Keep user's session & localStorage intact so nothing is ever lost!
  sess.submitting = false;
  toast(`Submit paused (${lastErr.message}). Your answers are safely backed up — click Submit again!`, 'error');
  mountExamSession({
    attemptId: sess.attemptId,
    paper: sess.paper,
    currentIndex: sess.currentIndex,
    langMode: sess.langMode,
    remainingSec: Math.max(60, sess.remainingSec),
    elapsedBaseSec: getTotalElapsedSec(sess),
    startedAt: sess.startedAt,
    answersMap: sess.answers,
  });
}

// Persist immediately when switching tabs / locking Redmi Pad screen / closing tab
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden' && state.examSession && !state.examSession.submitting) {
    recordTimeOnCurrentQuestion();
    writeLocalBackup(state.examSession);
    syncProgressToServer(state.examSession, true).catch(() => {});
  }
});

window.addEventListener('pagehide', () => {
  if (state.examSession && !state.examSession.submitting) {
    recordTimeOnCurrentQuestion();
    writeLocalBackup(state.examSession);
    syncProgressToServer(state.examSession, true).catch(() => {});
  }
});

// Keyboard shortcuts inside live CBT exam
window.addEventListener('keydown', (e) => {
  if (state.currentView !== 'exam' || !state.examSession) return;
  if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const k = e.key.toUpperCase();
  if (k === '1') App.selectOption('A');
  else if (k === '2') App.selectOption('B');
  else if (k === '3') App.selectOption('C');
  else if (k === '4') App.selectOption('D');
  else if (k === 'C') App.setConfidence('confident');
  else if (k === 'G') App.setConfidence('guess');
  else if (k === 'M') App.toggleReview();
  else if (e.key === 'ArrowRight') App.jumpToQuestion(Math.min(state.examSession.paper.questions.length - 1, state.examSession.currentIndex + 1));
  else if (e.key === 'ArrowLeft') App.jumpToQuestion(Math.max(0, state.examSession.currentIndex - 1));
});

window.App = {
  navigate,
  switchTrack,
  goHome,
  switchExam,
  selectMode(mode) {
    state.selectedMode = mode;
    render();
  },
  setCustomCount(val) {
    state.customCount = Math.max(10, Math.min(120, Number(val) || 30));
  },
  setDifficulty(val) {
    state.customDifficulty = val;
  },
  toggleAutoAi(checked) {
    state.autoAiFallback = checked;
  },
  toggleSubject(id) {
    if (state.selectedSubjectIds.has(id)) state.selectedSubjectIds.delete(id);
    else state.selectedSubjectIds.add(id);
    render();
  },
  async quickGenerate(mode) {
    toast('Generating balanced paper...', 'info');
    try {
      const { paper } = await api(`/api/exams/${state.activeExamId}/papers/generate`, {
        method: 'POST',
        body: JSON.stringify({ mode, autoAiFallback: true }),
      });
      await loadExamData(state.activeExamId);
      toast(`Created "${paper.title}" (${paper.totalQuestions} Qs)!`, 'success');
      await startPaperAttempt(paper.id);
    } catch (err) {
      toast(err.message, 'error');
    }
  },
  async generateFromStudio(startImmediately) {
    state.generatingPaper = true;
    render();
    try {
      const title = document.getElementById('paperTitleInput')?.value?.trim() || '';
      const payload = {
        mode: state.selectedMode,
        title,
        autoAiFallback: state.autoAiFallback,
        difficulty: state.customDifficulty,
        questionCount: state.customCount,
        subjectIds: [...state.selectedSubjectIds],
      };
      const { paper } = await api(`/api/exams/${state.activeExamId}/papers/generate`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      await loadExamData(state.activeExamId);
      state.generatingPaper = false;
      toast(`Generated "${paper.title}" (Bank: ${paper.bankUsedCount}, Live AI: ${paper.aiGeneratedCount})`, 'success');
      if (startImmediately) {
        await startPaperAttempt(paper.id);
      } else {
        render();
      }
    } catch (err) {
      state.generatingPaper = false;
      toast(err.message, 'error');
      render();
    }
  },
  startPaperAttempt,
  resumeAttemptById,
  async openPrintable(paperId) {
    try {
      const { paper } = await api(`/api/papers/${paperId}?withAnswers=1`);
      state.printablePaper = paper;
      state.currentView = 'printable';
      render();
    } catch (err) {
      toast(err.message, 'error');
    }
  },
  setLangMode(mode) {
    if (!state.examSession) return;
    state.examSession.langMode = mode;
    scheduleCloudSave();
    render();
  },
  jumpToQuestion(idx) {
    if (!state.examSession) return;
    recordTimeOnCurrentQuestion();
    state.examSession.currentIndex = idx;
    state.mobilePaletteOpen = false;
    scheduleCloudSave();
    render();
  },
  toggleMobilePalette() {
    state.mobilePaletteOpen = !state.mobilePaletteOpen;
    render();
  },
  selectOption(key) {
    const sess = state.examSession;
    if (!sess) return;
    const q = sess.paper.questions[sess.currentIndex];
    const cur = sess.answers.get(q.id) || { selectedOption: null, confidenceTag: 'confident', markedForReview: false, timeSpentSec: 0 };
    cur.selectedOption = key;
    sess.answers.set(q.id, cur);
    scheduleCloudSave();
    render();
  },
  setConfidence(tag) {
    const sess = state.examSession;
    if (!sess) return;
    const q = sess.paper.questions[sess.currentIndex];
    const cur = sess.answers.get(q.id) || { selectedOption: null, confidenceTag: 'confident', markedForReview: false, timeSpentSec: 0 };
    cur.confidenceTag = tag;
    sess.answers.set(q.id, cur);
    scheduleCloudSave();
    render();
  },
  clearAnswer() {
    const sess = state.examSession;
    if (!sess) return;
    const q = sess.paper.questions[sess.currentIndex];
    const cur = sess.answers.get(q.id);
    if (cur) {
      cur.selectedOption = null;
      sess.answers.set(q.id, cur);
    }
    scheduleCloudSave();
    render();
  },
  toggleReview() {
    const sess = state.examSession;
    if (!sess) return;
    const q = sess.paper.questions[sess.currentIndex];
    const cur = sess.answers.get(q.id) || { selectedOption: null, confidenceTag: 'confident', markedForReview: false, timeSpentSec: 0 };
    cur.markedForReview = !cur.markedForReview;
    sess.answers.set(q.id, cur);
    scheduleCloudSave();
    render();
  },
  confirmSubmitExam() {
    const sess = state.examSession;
    if (!sess) return;
    let attempted = 0, guesses = 0;
    for (const a of sess.answers.values()) {
      if (a.selectedOption) {
        attempted++;
        if (a.confidenceTag === 'guess') guesses++;
      }
    }
    const ok = confirm(
      `Submit "${sess.paper.title}" now?\n\nAttempted: ${attempted} / ${sess.paper.questions.length} (${attempted - guesses} Confident, ${guesses} Guess)\nUnattempted: ${sess.paper.questions.length - attempted}`
    );
    if (ok) submitExamNow();
  },
  async openAttemptAnalytics(attemptId) {
    try {
      const { analytics } = await api(`/api/attempts/${attemptId}/analytics`);
      state.activeAnalytics = analytics;
      state.reviewFilter = 'all';
      state.reviewSubjectFilter = 'all';
      state.currentView = 'analytics';
      setActiveNav('analytics');
      render();
    } catch (err) {
      toast(err.message, 'error');
    }
  },
  async deleteAttemptById(attemptId, title = 'this test attempt') {
    const ok = confirm(
      `Delete attempt for "${title}"?\n\nThis removes it permanently from your test count, average score, subject mastery, and weak-topic analytics.`
    );
    if (!ok) return;
    try {
      await api(`/api/attempts/${encodeURIComponent(attemptId)}`, { method: 'DELETE' }).catch(() => {});
      clearLocalBackup(attemptId);
      if (state.activeAnalytics?.attemptId === attemptId) {
        state.activeAnalytics = null;
      }
      await loadExamData(state.activeExamId);
      if (state.gs2026Data) await loadGs2026Data();
      toast('Test attempt deleted — analytics updated cleanly.', 'success');
      render();
    } catch (err) {
      toast(`Delete failed: ${err.message}`, 'error');
    }
  },
  async deletePaperById(paperId, title = 'this paper') {
    const ok = confirm(
      `Delete paper "${title}" and any attempts on it?\n\nIts questions will be restored to your unseen pool and any attempts on it will be removed from analytics.`
    );
    if (!ok) return;
    try {
      await api(`/api/papers/${encodeURIComponent(paperId)}`, { method: 'DELETE' });
      if (state.activeAnalytics?.paperId === paperId) {
        state.activeAnalytics = null;
      }
      await loadExamData(state.activeExamId);
      if (state.gs2026Data) await loadGs2026Data();
      toast('Paper deleted and questions returned to unseen pool.', 'success');
      render();
    } catch (err) {
      toast(`Delete failed: ${err.message}`, 'error');
    }
  },
  async launchGs2026Paper(mode, questionCount) {
    toast(mode === 'fresh_ai' ? 'Generating & blind-verifying 30 fresh GS questions via GPT-5 (~20–40s)...' : 'Generating balanced UP TGT 2026 GS paper...', 'info');
    try {
      const { paper } = await api('/api/exams/up-tgt-gs-2026/papers/generate', {
        method: 'POST',
        body: JSON.stringify({ mode, questionCount, autoAiFallback: true }),
      });
      await loadGs2026Data();
      toast(`Created "${paper.title}" (${paper.totalQuestions} Qs)!`, 'success');
      await startPaperAttempt(paper.id);
    } catch (err) {
      toast(err.message, 'error');
    }
  },
  async practiceGsPillar(subjectId, subjectName) {
    toast(`Building 10-Q drill on ${subjectName}...`, 'info');
    try {
      const { paper } = await api('/api/exams/up-tgt-gs-2026/papers/generate', {
        method: 'POST',
        body: JSON.stringify({
          mode: 'custom_subject',
          subjectIds: [subjectId],
          questionCount: 10,
          title: `GS 2026 Drill: ${subjectName}`,
          autoAiFallback: true,
        }),
      });
      await loadGs2026Data();
      await startPaperAttempt(paper.id);
    } catch (err) {
      toast(err.message, 'error');
    }
  },
  async openGsTheory(subjectId) {
    state.activeExamId = 'up-tgt-gs-2026';
    const sel = document.getElementById('examSwitcher');
    if (sel) sel.value = 'up-tgt-gs-2026';
    await loadExamData('up-tgt-gs-2026');
    state.activeTheorySubjectId = subjectId;
    state.currentView = 'theory';
    setActiveNav('theory');
    render();
  },
  filterReview(quad, scroll = true) {
    state.reviewFilter = quad;
    render();
    if (scroll) {
      document.getElementById('solutionExplorer')?.scrollIntoView({ behavior: 'smooth' });
    }
  },
  filterReviewSubject(subId) {
    state.reviewSubjectFilter = subId;
    render();
  },
  openKeyEditor(questionId, currentOption) {
    state.editingPickQuestionId = null;
    state.editingKeyQuestionId = questionId;
    state.editingKeyDraftOption = currentOption;
    render();
  },
  openPickEditor(questionId, currentSelected, currentConf) {
    state.editingKeyQuestionId = null;
    state.editingPickQuestionId = questionId;
    state.editingPickDraftOption = currentSelected || '';
    state.editingPickDraftConf = currentConf === 'guess' ? 'guess' : 'confident';
    render();
  },
  selectDraftPickOption(opt) {
    state.editingPickDraftOption = opt;
    render();
  },
  selectDraftPickConf(conf) {
    state.editingPickDraftConf = conf;
    render();
  },
  closePickEditor() {
    state.editingPickQuestionId = null;
    state.editingPickDraftOption = null;
    render();
  },
  async saveEditedPick(questionId) {
    if (!state.activeAnalytics?.attemptId) return;
    const oldScore = state.activeAnalytics.summary.score;
    state.savingPick = true;
    render();
    try {
      const res = await api(
        `/api/attempts/${encodeURIComponent(state.activeAnalytics.attemptId)}/answers/${encodeURIComponent(questionId)}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            selectedOption: state.editingPickDraftOption || null,
            confidenceTag: state.editingPickDraftConf,
          }),
        }
      );
      state.savingPick = false;
      state.editingPickQuestionId = null;
      state.editingPickDraftOption = null;
      if (res.analytics) {
        state.activeAnalytics = res.analytics;
        const newScore = res.analytics.summary.score;
        const maxM = res.analytics.summary.maxMarks;
        const delta = newScore - oldScore;
        const deltaText =
          delta === 0 ? 'Score unchanged' : `Score updated: ${oldScore} → ${newScore}/${maxM} (${delta > 0 ? '+' : ''}${delta} marks)`;
        toast(`Your pick saved as ${res.selectedOption ? '(' + res.selectedOption + ')' : 'Unattempted'}! ${deltaText}`, 'success');
      }
      await loadExamData(state.activeExamId);
      if (state.gs2026Data) await loadGs2026Data();
      render();
    } catch (err) {
      state.savingPick = false;
      toast(`Failed to update pick: ${err.message}`, 'error');
      render();
    }
  },
  selectDraftKeyOption(opt) {
    state.editingKeyDraftOption = opt;
    render();
  },
  closeKeyEditor() {
    state.editingKeyQuestionId = null;
    state.editingKeyDraftOption = null;
    render();
  },
  async saveEditedKey(questionId, fromAnalytics) {
    if (!state.editingKeyDraftOption) return;
    const oldScore = state.activeAnalytics?.summary?.score;
    const explanationEn = document.getElementById('editKeyExpInput')?.value;
    state.savingKey = true;
    render();
    try {
      const res = await api(`/api/questions/${encodeURIComponent(questionId)}/answer-key`, {
        method: 'PATCH',
        body: JSON.stringify({
          correctOption: state.editingKeyDraftOption,
          explanationEn,
          activeAttemptId: fromAnalytics ? state.activeAnalytics?.attemptId : undefined,
        }),
      });
      state.savingKey = false;
      state.editingKeyQuestionId = null;
      state.editingKeyDraftOption = null;
      if (fromAnalytics && res.analytics) {
        state.activeAnalytics = res.analytics;
        const newScore = res.analytics.summary.score;
        const maxM = res.analytics.summary.maxMarks;
        const delta = newScore - oldScore;
        const deltaText = delta === 0 ? 'Score unchanged' : `Score updated: ${oldScore} → ${newScore}/${maxM} (${delta > 0 ? '+' : ''}${delta} marks)`;
        toast(`Key saved as (${res.correctOption})! ${deltaText}`, 'success');
      } else {
        toast(`Key saved as (${res.correctOption})! Recalculated ${res.recalculatedAttemptsCount} test(s).`, 'success');
        if (state.currentView === 'bank') await loadBankQuestions();
      }
      await loadExamData(state.activeExamId);
      render();
    } catch (err) {
      state.savingKey = false;
      toast(`Failed to update key: ${err.message}`, 'error');
      render();
    }
  },
  openTheorySubject(subjectId) {
    state.activeTheorySubjectId = subjectId;
    state.currentView = 'theory';
    setActiveNav('theory');
    render();
  },
  async practiceSingleSubject(subjectId) {
    try {
      const { paper } = await api(`/api/exams/${state.activeExamId}/papers/generate`, {
        method: 'POST',
        body: JSON.stringify({ mode: 'custom_subject', subjectIds: [subjectId], questionCount: 15, autoAiFallback: true }),
      });
      await loadExamData(state.activeExamId);
      await startPaperAttempt(paper.id);
    } catch (err) {
      toast(err.message, 'error');
    }
  },
  async practiceSingleTopic(topicId, title) {
    try {
      const { paper } = await api(`/api/exams/${state.activeExamId}/papers/generate`, {
        method: 'POST',
        body: JSON.stringify({
          mode: 'custom_subject',
          topicIds: [topicId],
          questionCount: 10,
          title: `Topic Quiz: ${title}`,
          autoAiFallback: true,
        }),
      });
      await loadExamData(state.activeExamId);
      await startPaperAttempt(paper.id);
    } catch (err) {
      toast(err.message, 'error');
    }
  },
  updateBankFilter(key, val) {
    state.bankFilters[key] = val;
    if (key === 'subjectId') state.bankFilters.topicId = '';
    state.bankFilters.offset = 0;
    loadBankQuestions();
  },
  debouncedBankSearch(val) {
    clearTimeout(state._bankSearchTimer);
    state._bankSearchTimer = setTimeout(() => {
      state.bankFilters.search = val;
      state.bankFilters.offset = 0;
      loadBankQuestions();
    }, 320);
  },
  pageBank(delta) {
    state.bankFilters.offset = Math.max(0, state.bankFilters.offset + delta);
    loadBankQuestions();
  },
  async reloadBank() {
    try {
      const res = await api(`/api/exams/${state.activeExamId}/bank/reload`, { method: 'POST', body: '{}' });
      await loadExamData(state.activeExamId);
      toast(`Synced ${res.syncedQuestions.toLocaleString()} verified questions into SQLite.`, 'success');
      if (state.currentView === 'bank') await loadBankQuestions();
      else render();
    } catch (err) {
      toast(err.message, 'error');
    }
  },
  async topUpTopic(topicId) {
    toast('Calling GPT-5 to generate & blind-verify 5 fresh questions...', 'info');
    try {
      const res = await api(`/api/exams/${state.activeExamId}/questions/topup`, {
        method: 'POST',
        body: JSON.stringify({ topicId, count: 5 }),
      });
      await loadExamData(state.activeExamId);
      toast(`Added ${res.addedCount} blind-verified AI questions!`, 'success');
      await loadBankQuestions();
    } catch (err) {
      toast(err.message, 'error');
    }
  },
};

attachToolsGlobals({ api, toast, getTrack: () => state.track, navigate, rerender: render });
attachGamesGlobals({ api, toast, getTrack: () => state.track, rerender: render });
attachUpscGlobals({ api, toast, startPaperAttempt, rerender: render });

init();
