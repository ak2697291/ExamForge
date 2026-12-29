// ExamForge UPSC Preparation Hub:
// - UPSC Hub Overview (Quick Actions, Readiness, Exact PYQ Preview, Tools Launcher)
// - Official PYQ Papers Vault (Exact Prelims GS-1 & CSAT previous-year exams!)
// - Interactive Visual Theory Atlas (Collapsible Chapters, Flow Strips, Contrast Tables, 3D Flashcards, Checklist, Diagram & Quiz Links)

const PROGRESS_KEY = 'examforge_upsc_mastered_topics_v1';

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function loadMastered() {
  try {
    return new Set(JSON.parse(localStorage.getItem(PROGRESS_KEY) || '[]'));
  } catch {
    return new Set();
  }
}

let _saveStateApi = null;
function pushCloudState(key, value) {
  if (!_saveStateApi) return;
  _saveStateApi(`/api/state/${encodeURIComponent(key)}`, {
    method: 'PUT',
    body: JSON.stringify({ value }),
  }).catch(() => {});
}

function saveMastered(set) {
  const arr = [...set];
  try {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(arr));
  } catch {
    // ignore
  }
  pushCloudState('upsc_mastered_topics', arr);
}

export function hydrateUpscMastery(arr) {
  if (Array.isArray(arr)) {
    upscState.masteredTopics = new Set(arr);
    try {
      localStorage.setItem(PROGRESS_KEY, JSON.stringify(arr));
    } catch {
      // ignore
    }
  }
}

export const upscState = {
  pyqPapers: [],
  gs1Blueprint: null,
  csatBlueprint: null,
  gs1Progress: null,
  csatProgress: null,
  gs1Theory: [],
  csatTheory: [],
  loaded: false,
  loading: false,
  activeAtlasExam: 'upsc-prelims-gs1',
  activeAtlasSubjectId: null,
  openChapterIds: new Set(),
  flippedCards: new Set(),
  masteredTopics: loadMastered(),
};

export async function loadUpscData(api) {
  upscState.loading = true;
  try {
    const [pyqRes, gs1Bp, csatBp, gs1Prog, csatProg, gs1Th, csatTh] = await Promise.all([
      api('/api/pyq-papers').catch(() => ({ papers: [] })),
      api('/api/exams/upsc-prelims-gs1/blueprint'),
      api('/api/exams/upsc-csat/blueprint'),
      api('/api/exams/upsc-prelims-gs1/progress'),
      api('/api/exams/upsc-csat/progress'),
      api('/api/exams/upsc-prelims-gs1/theory'),
      api('/api/exams/upsc-csat/theory'),
    ]);
    upscState.pyqPapers = pyqRes.papers || [];
    upscState.gs1Blueprint = gs1Bp;
    upscState.csatBlueprint = csatBp;
    upscState.gs1Progress = gs1Prog;
    upscState.csatProgress = csatProg;
    upscState.gs1Theory = gs1Th.subjects || [];
    upscState.csatTheory = csatTh.subjects || [];
    if (!upscState.activeAtlasSubjectId && upscState.gs1Theory.length) {
      upscState.activeAtlasSubjectId = upscState.gs1Theory[0].subjectId;
      const firstTopic = upscState.gs1Theory[0].topics?.[0]?.topicId;
      if (firstTopic) upscState.openChapterIds.add(firstTopic);
    }
    upscState.loaded = true;
  } finally {
    upscState.loading = false;
  }
}

export function renderUpscHub(root) {
  if (!upscState.loaded && upscState.loading) {
    root.innerHTML = `<div class="empty-state"><div class="spinner dark"></div><p>Loading UPSC Command Center...</p></div>`;
    return;
  }
  const u = upscState;
  const gs1Q = u.gs1Blueprint?.bankTotals?.verifiedCount || 0;
  const csatQ = u.csatBlueprint?.bankTotals?.verifiedCount || 0;
  const totalChapters =
    u.gs1Theory.reduce((a, s) => a + (s.topics || []).length, 0) +
    u.csatTheory.reduce((a, s) => a + (s.topics || []).length, 0);
  const masteredCount = u.masteredTopics.size;
  const masteryPct = totalChapters ? Math.round((masteredCount / totalChapters) * 100) : 0;

  root.innerHTML = `
    <div class="upsc-hero">
      <div>
        <span class="badge" style="background:rgba(255,255,255,0.18);color:#fff;margin-bottom:10px;">ONE-STOP UPSC CSE COMMAND CENTER</span>
        <h1 style="margin:0 0 8px;font-size:28px;font-weight:900;line-height:1.15;">UPSC Prelims, CSAT & Mains Prep Hub</h1>
        <p style="margin:0 0 16px;font-size:14px;color:#ccfbf1;">Exact Official PYQ Papers (2023–2026) • AI Mock Generator • Interactive Theory Atlas • Newspaper PDF Analyzer • Multi-Agent Web/Wiki/News AI • Code-to-Diagram Studio • Prep Games</p>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button class="btn" style="background:#fff;color:#0f172a;" onclick="App.navigate('upsc_pyq')">📜 Attempt Official PYQs</button>
          <button class="btn" style="background:rgba(255,255,255,0.18);color:#fff;border:1px solid rgba(255,255,255,0.32);" onclick="App.navigate('news')">📰 Analyze Newspaper PDF</button>
          <button class="btn" style="background:rgba(255,255,255,0.18);color:#fff;border:1px solid rgba(255,255,255,0.32);" onclick="App.navigate('ai_assistant')">🤖 Ask Multi-Agent AI</button>
        </div>
      </div>

      <div class="hero-metrics">
        <div class="hero-stat">
          <div class="hero-stat-label">Official PYQ Papers</div>
          <div class="hero-stat-val">${u.pyqPapers.length}</div>
          <div style="font-size:11px;color:#ccfbf1;">GS-1 & CSAT exact exams</div>
        </div>
        <div class="hero-stat">
          <div class="hero-stat-label">UPSC Bank</div>
          <div class="hero-stat-val">${(gs1Q + csatQ).toLocaleString()}</div>
          <div style="font-size:11px;color:#ccfbf1;">GS-1: ${gs1Q} • CSAT: ${csatQ}</div>
        </div>
        <div class="hero-stat">
          <div class="hero-stat-label">Syllabus Mastery</div>
          <div class="hero-stat-val">${masteryPct}%</div>
          <div style="font-size:11px;color:#ccfbf1;">${masteredCount} / ${totalChapters} chapters</div>
        </div>
        <div class="hero-stat">
          <div class="hero-stat-label">Tests Completed</div>
          <div class="hero-stat-val">${(u.gs1Progress?.totalAttempts || 0) + (u.csatProgress?.totalAttempts || 0)}</div>
          <div style="font-size:11px;color:#ccfbf1;">+2/−0.67 & +2.5/−0.83</div>
        </div>
      </div>
    </div>

    <div class="grid-3" style="margin-bottom:20px;">
      <div class="upsc-pillar-card" onclick="App.navigate('upsc_pyq')">
        <div class="upsc-pillar-icon">📜</div>
        <h3 style="margin:0;">Exact Previous Year Papers</h3>
        <p style="margin:0;font-size:13px;color:var(--text-muted);">Attempt verbatim <strong>UPSC Prelims GS-1 (2023–2026)</strong> & <strong>CSAT (2023–2024)</strong> under real 2-hour exam timer, Confident/Guess calibration & full explanations.</p>
      </div>

      <div class="upsc-pillar-card" onclick="App.navigate('upsc_atlas')">
        <div class="upsc-pillar-icon">🧭</div>
        <h3 style="margin:0;">Interactive Theory Atlas</h3>
        <p style="margin:0;font-size:13px;color:var(--text-muted);">Chapter-wise & topic-wise notes with <strong>visual flows</strong>, <strong>comparison tables</strong>, <strong>3D flip flashcards</strong>, Mains angles, and 1-click chapter quizzes.</p>
      </div>

      <div class="upsc-pillar-card" onclick="App.navigate('news')">
        <div class="upsc-pillar-icon">📰</div>
        <h3 style="margin:0;">Newspaper PDF Analyzer</h3>
        <p style="margin:0;font-size:13px;color:var(--text-muted);">Upload The Hindu / Indian Express PDF or fetch live Google News — get <strong>Prelims facts</strong>, <strong>Mains GS1–4 editorials</strong>, exportable notes & instant MCQ quiz.</p>
      </div>

      <div class="upsc-pillar-card" onclick="App.navigate('ai_assistant')">
        <div class="upsc-pillar-icon">🤖</div>
        <h3 style="margin:0;">Multi-Agent ExamForge AI</h3>
        <p style="margin:0;font-size:13px;color:var(--text-muted);">5 parallel agents searching <strong>Live Web, Wikipedia, Google News & Syllabus</strong> — plus upload/paste <strong>screenshots</strong> for Vision solving!</p>
      </div>

      <div class="upsc-pillar-card" onclick="App.navigate('diagrams')">
        <div class="upsc-pillar-icon">🎨</div>
        <h3 style="margin:0;">Code-to-Diagram Studio</h3>
        <p style="margin:0;font-size:13px;color:var(--text-muted);">Generate crisp SVG flowcharts, cycles, timelines, and comparison infographics straight from code — edit & export high-res PNG/SVG.</p>
      </div>

      <div class="upsc-pillar-card" onclick="App.navigate('games')">
        <div class="upsc-pillar-icon">🎮</div>
        <h3 style="margin:0;">Interactive Prep Games</h3>
        <p style="margin:0;font-size:13px;color:var(--text-muted);">"How Many Correct?" Elimination Lab, Article/Schedule Match Sprint, History Chronology Builder, and 3D Recall Flashcards with XP & streaks.</p>
      </div>
    </div>

    <div class="grid-2">
      <div class="card">
        <div class="card-title">
          <span>Quick Generate New UPSC Mock Paper</span>
          <span class="badge badge-emerald">AI + Verified Bank</span>
        </div>
        <div style="display:flex;flex-direction:column;gap:10px;">
          <button class="btn btn-primary" onclick="Upsc.generateMock('upsc-prelims-gs1', 'full_mock')">⚡ Generate Full GS Paper I Mock (100 Qs • 200M • +2/−0.67)</button>
          <button class="btn btn-emerald" onclick="Upsc.generateMock('upsc-csat', 'full_mock')">🧮 Generate Full CSAT Paper II Mock (80 Qs • 200M • 33% Qualify)</button>
          <button class="btn btn-outline" onclick="Upsc.generateMock('upsc-prelims-gs1', 'fresh_ai', 25)">✨ Brand-New Live AI Prelims Test (25 Statement-Heavy Qs)</button>
          <button class="btn btn-outline" onclick="Upsc.generateMock('upsc-prelims-gs1', 'weak_topic_drill', 20)">🎯 Weak-Topic Targeted GS-1 Drill (20 Qs)</button>
        </div>
      </div>

      <div class="card">
        <div class="card-title">
          <span>Syllabus Progress Overview</span>
          <button class="btn btn-outline btn-sm" onclick="App.navigate('upsc_atlas')">Open Atlas →</button>
        </div>
        <div style="display:flex;flex-direction:column;gap:10px;max-height:240px;overflow-y:auto;">
          ${[...u.gs1Theory, ...u.csatTheory]
            .map((sub) => {
              const total = (sub.topics || []).length;
              const done = (sub.topics || []).filter((t) => u.masteredTopics.has(t.topicId)).length;
              const pct = total ? Math.round((done / total) * 100) : 0;
              return `
                <div>
                  <div style="display:flex;justify-content:space-between;font-size:12.5px;margin-bottom:3px;">
                    <span style="font-weight:650;">${esc(sub.subjectName)}</span>
                    <span style="color:var(--primary);font-weight:700;">${done}/${total}</span>
                  </div>
                  <div class="bar-track"><div class="bar-fill" style="width:${Math.max(3, pct)}%;background:var(--primary);"></div></div>
                </div>`;
            })
            .join('')}
        </div>
      </div>
    </div>
  `;
}

export function renderUpscPyqVault(root) {
  const papers = upscState.pyqPapers || [];
  const gs1 = papers.filter((p) => p.metadata?.paperType === 'gs1' || p.examId === 'upsc-prelims-gs1');
  const csat = papers.filter((p) => p.metadata?.paperType === 'csat' || p.examId === 'upsc-csat');

  const cardHtml = (p) => `
    <div class="card" style="display:flex;flex-direction:column;justify-content:space-between;gap:12px;">
      <div>
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
          <span class="badge ${p.examId === 'upsc-csat' ? 'badge-amber' : 'badge-indigo'}">${esc(p.metadata?.year || '')} • ${p.examId === 'upsc-csat' ? 'CSAT Paper II' : 'GS Paper I'}</span>
          <span class="badge badge-emerald">Exact Official PYQ</span>
        </div>
        <h3 style="margin:0 0 6px;font-size:15.5px;">${esc(p.title)}</h3>
        <div style="font-size:12.5px;color:var(--text-muted);">
          <strong>${p.totalQuestions} Qs</strong> • ${p.maxMarks} Marks • ${p.durationMinutes} min • +${p.marksCorrect} / ${p.marksIncorrect}
          ${p.examId === 'upsc-csat' ? ' • <em>33% Qualifying (66M)</em>' : ''}
        </div>
        <div style="font-size:12px;color:var(--text-soft);margin-top:4px;">
          ${p.attemptCount > 0 ? `Attempted ${p.attemptCount}x • Best: <strong>${p.bestScore}/${p.maxMarks}</strong>` : 'Not attempted yet'}
        </div>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button class="btn btn-primary btn-sm" onclick="App.startPaperAttempt('${esc(p.id)}')">▶ Start Exact Exam</button>
        <button class="btn btn-outline btn-sm" onclick="App.openPrintable('${esc(p.id)}')">Print / Answer Key</button>
      </div>
    </div>`;

  root.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">Official UPSC Previous Year Question Papers</h1>
        <p class="page-desc">Verbatim extracted official UPSC CSE Prelims GS Paper I & CSAT Paper II exams with exact marking (+2/−0.67 and +2.5/−0.83), solutions & editable keys.</p>
      </div>
      <button class="btn btn-outline" onclick="Upsc.generateMock('upsc-prelims-gs1', 'full_mock')">⚡ Generate New PYQ-Style Mock</button>
    </div>

    ${
      papers.length === 0
        ? `<div class="card empty-state"><p>No official PYQ papers loaded yet. Restart server after extraction completes.</p></div>`
        : `<h2 style="font-size:18px;margin:0 0 12px;">📘 General Studies Paper I (${gs1.length} Official Papers)</h2>
           <div class="grid-2" style="margin-bottom:24px;">${gs1.map(cardHtml).join('')}</div>
           <h2 style="font-size:18px;margin:0 0 12px;">🧮 CSAT — Aptitude Paper II (${csat.length} Official Papers)</h2>
           <div class="grid-2">${csat.map(cardHtml).join('')}</div>`
    }
  `;
}

export function renderUpscTheoryAtlas(root) {
  const u = upscState;
  const subjects = u.activeAtlasExam === 'upsc-csat' ? u.csatTheory : u.gs1Theory;
  const activeSub = subjects.find((s) => s.subjectId === u.activeAtlasSubjectId) || subjects[0];

  root.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">Interactive UPSC Theory Atlas (Chapter-Wise & Topic-Wise)</h1>
        <p class="page-desc">Built from your 65-page Syllabus Compilation — collapsible chapters, visual flow strips, comparison tables, 3D flip flashcards, diagram triggers & 1-click quizzes.</p>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button class="pill-filter ${u.activeAtlasExam === 'upsc-prelims-gs1' ? 'active' : ''}" onclick="Upsc.switchAtlasExam('upsc-prelims-gs1')">GS Paper I & Mains (${u.gs1Theory.length})</button>
        <button class="pill-filter ${u.activeAtlasExam === 'upsc-csat' ? 'active' : ''}" onclick="Upsc.switchAtlasExam('upsc-csat')">CSAT Aptitude (${u.csatTheory.length})</button>
      </div>
    </div>

    ${
      !activeSub
        ? `<div class="card empty-state">Theory chapters are loading...</div>`
        : `<div class="theory-layout">
             <div class="card theory-sidebar">
               <div style="font-size:11.5px;font-weight:800;color:var(--text-soft);padding:4px 8px 6px;text-transform:uppercase;">Subjects (${subjects.length})</div>
               <div class="theory-subject-list">
                 ${subjects
                   .map((s) => {
                     const total = (s.topics || []).length;
                     const done = (s.topics || []).filter((t) => u.masteredTopics.has(t.topicId)).length;
                     return `<button class="nav-btn ${s.subjectId === activeSub.subjectId ? 'active' : ''}" style="text-align:left;width:100%;" onclick="Upsc.selectAtlasSubject('${esc(s.subjectId)}')">
                       <div>${esc(s.subjectName)}</div>
                       <div style="font-size:11px;opacity:0.8;">${done}/${total} mastered</div>
                     </button>`;
                   })
                   .join('')}
               </div>
             </div>

             <div>
               <div class="card" style="margin-bottom:16px;background:var(--primary-light);border-color:#99f6e4;">
                 <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;">
                   <div>
                     <h2 style="margin:0 0 4px;font-size:20px;color:var(--primary);">${esc(activeSub.subjectName)}</h2>
                     <div style="font-size:12.5px;color:#115e59;margin-bottom:8px;">${esc(activeSub.subjectNameHi || '')}</div>
                     <p style="margin:0;font-size:13.5px;color:#134e4a;">${esc(activeSub.overview || '')}</p>
                   </div>
                   <button class="btn btn-primary btn-sm" onclick="Upsc.quizSubject('${esc(u.activeAtlasExam)}', '${esc(activeSub.subjectId)}', '${esc(activeSub.subjectName)}')">🎯 15-Q Subject Quiz</button>
                 </div>
               </div>

               ${(activeSub.topics || [])
                 .map((t, idx) => {
                   const isOpen = u.openChapterIds.has(t.topicId);
                   const isDone = u.masteredTopics.has(t.topicId);
                   return `
                     <div class="chapter-accordion ${isOpen ? 'open' : ''}">
                       <div class="chapter-header" onclick="Upsc.toggleChapter('${esc(t.topicId)}')">
                         <div style="display:flex;align-items:center;gap:12px;min-width:0;">
                           <input type="checkbox" ${isDone ? 'checked' : ''} onclick="event.stopPropagation(); Upsc.toggleMastered('${esc(t.topicId)}')" title="Mark chapter mastered" style="width:18px;height:18px;cursor:pointer;" />
                           <div style="min-width:0;">
                             <div style="font-weight:800;font-size:15px;">Ch.${idx + 1}: ${esc(t.title)}</div>
                             <div style="font-size:12px;color:var(--text-soft);">${esc(t.weightage || 'High')} Weightage • ~${t.readMinutes || 10} min read ${isDone ? '• ✅ Mastered' : ''}</div>
                           </div>
                         </div>
                         <span style="font-size:18px;color:var(--primary);">${isOpen ? '−' : '+'}</span>
                       </div>

                       ${
                         isOpen
                           ? `<div class="chapter-body">
                                <p style="font-size:14px;color:var(--text);margin:14px 0;">${esc(t.summary || '')}</p>

                                <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px;">
                                  <button class="btn btn-primary btn-sm" onclick="Upsc.quizTopic('${esc(u.activeAtlasExam)}', '${esc(t.topicId)}', '${esc(t.title)}')">🎯 Quiz 10 Qs</button>
                                  <button class="btn btn-outline btn-sm" onclick="Tools.openDiagramForTopic('${esc(t.diagramPrompt || t.title)}')">🎨 Visualize Diagram</button>
                                  <button class="btn btn-outline btn-sm" onclick="Tools.toggleAiDrawer(true); Tools.quickAskAi('Explain ${esc(t.title)} with Prelims traps & Mains points');">🤖 Ask AI Mentor</button>
                                  <button class="btn btn-outline btn-sm" onclick="Tools.lookupWikipedia('${esc(t.title.split(',')[0])}'); App.navigate('news');">📚 Wikipedia</button>
                                </div>

                                ${
                                  t.visualFlow?.length
                                    ? `<div class="theory-section-label">Visual Process / Concept Flow</div>
                                       <div class="visual-flow-strip">
                                         ${t.visualFlow
                                           .map(
                                             (step, si) =>
                                               `<div class="flow-step">${esc(step)}</div>${si < t.visualFlow.length - 1 ? '<span class="flow-arrow">→</span>' : ''}`
                                           )
                                           .join('')}
                                       </div>`
                                    : ''
                                }

                                ${
                                  t.keyPoints?.length
                                    ? `<div class="theory-section-label">High-Yield Prelims & Mains Key Points</div>
                                       <ul class="theory-list">${t.keyPoints.map((kp) => `<li>${esc(kp)}</li>`).join('')}</ul>`
                                    : ''
                                }

                                ${
                                  t.comparisonTable?.rows?.length
                                    ? `<div class="theory-section-label">${esc(t.comparisonTable.title || 'Comparison Matrix')}</div>
                                       <div class="table-scroll" style="margin:6px 0 12px;">
                                         <table class="data-table">
                                           <thead><tr>${(t.comparisonTable.headers || []).map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead>
                                           <tbody>
                                             ${t.comparisonTable.rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}
                                           </tbody>
                                         </table>
                                       </div>`
                                    : ''
                                }

                                ${
                                  t.formulasOrRules?.length
                                    ? `<div class="theory-section-label">Core Rules, Tests & Shortcuts</div>
                                       <ul class="theory-list">${t.formulasOrRules.map((f) => `<li><code>${esc(f)}</code></li>`).join('')}</ul>`
                                    : ''
                                }

                                ${
                                  t.landmarkFacts?.length
                                    ? `<div class="theory-section-label">Landmark Judgments, Acts, Reports & PYQ Facts</div>
                                       <ul class="theory-list">${t.landmarkFacts.map((lf) => `<li>${esc(lf)}</li>`).join('')}</ul>`
                                    : ''
                                }

                                ${
                                  t.mainsAngle
                                    ? `<div style="margin-top:12px;padding:12px 14px;border-radius:10px;background:#eef2ff;border:1px solid #c7d2fe;font-size:13px;">
                                         <strong style="color:#3730a3;">📝 Mains Analytical Angle:</strong> ${esc(t.mainsAngle)}
                                       </div>`
                                    : ''
                                }

                                ${
                                  t.commonTraps?.length
                                    ? `<div class="trap-box">
                                         <div style="font-size:12px;font-weight:800;color:var(--amber);margin-bottom:4px;">⚠ COMMON PRELIMS ELIMINATION TRAPS</div>
                                         <ul class="theory-list">${t.commonTraps.map((tr) => `<li>${esc(tr)}</li>`).join('')}</ul>
                                       </div>`
                                    : ''
                                }

                                ${
                                  t.flashcards?.length
                                    ? `<div class="theory-section-label">Active-Recall Flashcards (Tap to Flip!)</div>
                                       <div class="flashcard-grid">
                                         ${t.flashcards
                                           .map((fc, fi) => {
                                             const cid = `${t.topicId}_${fi}`;
                                             const flipped = u.flippedCards.has(cid);
                                             return `
                                               <div class="flashcard ${flipped ? 'flipped' : ''}" onclick="Upsc.flipCard('${esc(cid)}')">
                                                 <div class="flashcard-inner">
                                                   <div class="flashcard-face flashcard-front">
                                                     <span style="font-size:10.5px;font-weight:800;color:#4338ca;">TAP TO REVEAL</span>
                                                     <div style="font-weight:700;font-size:13px;margin:6px 0;">${esc(fc.front)}</div>
                                                   </div>
                                                   <div class="flashcard-face flashcard-back">
                                                     <span style="font-size:10.5px;font-weight:800;color:#ccfbf1;">ANSWER</span>
                                                     <div style="font-size:12.5px;font-weight:600;margin:6px 0;">${esc(fc.back)}</div>
                                                   </div>
                                                 </div>
                                               </div>`;
                                           })
                                           .join('')}
                                       </div>`
                                    : ''
                                }
                              </div>`
                           : ''
                       }
                     </div>`;
                 })
                 .join('')}
             </div>
           </div>`
    }
  `;
}

export function attachUpscGlobals({ api, toast, startPaperAttempt, rerender }) {
  _saveStateApi = api;
  window.Upsc = {
    switchAtlasExam(examId) {
      upscState.activeAtlasExam = examId;
      const list = examId === 'upsc-csat' ? upscState.csatTheory : upscState.gs1Theory;
      upscState.activeAtlasSubjectId = list[0]?.subjectId || null;
      if (list[0]?.topics?.[0]?.topicId) upscState.openChapterIds.add(list[0].topics[0].topicId);
      rerender();
    },
    selectAtlasSubject(subjectId) {
      upscState.activeAtlasSubjectId = subjectId;
      const list = upscState.activeAtlasExam === 'upsc-csat' ? upscState.csatTheory : upscState.gs1Theory;
      const sub = list.find((s) => s.subjectId === subjectId);
      if (sub?.topics?.[0]?.topicId) upscState.openChapterIds.add(sub.topics[0].topicId);
      rerender();
    },
    toggleChapter(topicId) {
      if (upscState.openChapterIds.has(topicId)) upscState.openChapterIds.delete(topicId);
      else upscState.openChapterIds.add(topicId);
      rerender();
    },
    toggleMastered(topicId) {
      if (upscState.masteredTopics.has(topicId)) upscState.masteredTopics.delete(topicId);
      else upscState.masteredTopics.add(topicId);
      saveMastered(upscState.masteredTopics);
      rerender();
    },
    flipCard(cid) {
      if (upscState.flippedCards.has(cid)) upscState.flippedCards.delete(cid);
      else upscState.flippedCards.add(cid);
      rerender();
    },
    async generateMock(examId, mode, questionCount) {
      toast(mode === 'fresh_ai' ? 'Generating live blind-verified UPSC mock via GPT-5 (~30–60s)...' : 'Assembling UPSC mock paper...', 'info');
      try {
        const { paper } = await api(`/api/exams/${examId}/papers/generate`, {
          method: 'POST',
          body: JSON.stringify({ mode, questionCount, autoAiFallback: true }),
        });
        toast(`Created "${paper.title}" (${paper.totalQuestions} Qs)!`, 'success');
        await startPaperAttempt(paper.id);
      } catch (err) {
        toast(err.message, 'error');
      }
    },
    async quizSubject(examId, subjectId, subjectName) {
      toast(`Building 15-Q quiz on ${subjectName}...`, 'info');
      try {
        const { paper } = await api(`/api/exams/${examId}/papers/generate`, {
          method: 'POST',
          body: JSON.stringify({
            mode: 'custom_subject',
            subjectIds: [subjectId],
            questionCount: 15,
            title: `UPSC Subject Quiz: ${subjectName}`,
            autoAiFallback: true,
          }),
        });
        await startPaperAttempt(paper.id);
      } catch (err) {
        toast(err.message, 'error');
      }
    },
    async quizTopic(examId, topicId, title) {
      toast(`Building 10-Q chapter quiz on ${title}...`, 'info');
      try {
        const { paper } = await api(`/api/exams/${examId}/papers/generate`, {
          method: 'POST',
          body: JSON.stringify({
            mode: 'custom_subject',
            topicIds: [topicId],
            questionCount: 10,
            title: `Chapter Quiz: ${title}`,
            autoAiFallback: true,
          }),
        });
        await startPaperAttempt(paper.id);
      } catch (err) {
        toast(err.message, 'error');
      }
    },
  };
}
