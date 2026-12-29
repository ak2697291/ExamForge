// ExamForge Interactive Prep Games Suite (XP, Streaks, High Scores persisted in localStorage)

const XP_KEY = 'examforge_games_xp_v1';

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function shuffle(arr) {
  const c = [...arr];
  for (let i = c.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [c[i], c[j]] = [c[j], c[i]];
  }
  return c;
}

function loadXp() {
  try {
    return JSON.parse(localStorage.getItem(XP_KEY)) || { xp: 0, bestStreak: 0, gamesPlayed: 0 };
  } catch {
    return { xp: 0, bestStreak: 0, gamesPlayed: 0 };
  }
}

let _gamesApi = null;
function addXp(points, streak = 0) {
  const data = loadXp();
  data.xp += Math.max(0, points);
  if (streak > data.bestStreak) data.bestStreak = streak;
  try {
    localStorage.setItem(XP_KEY, JSON.stringify(data));
  } catch {
    // ignore
  }
  if (_gamesApi) {
    _gamesApi('/api/state/games_xp', {
      method: 'PUT',
      body: JSON.stringify({ value: data }),
    }).catch(() => {});
  }
  return data;
}

export function hydrateGamesXp(cloudVal) {
  if (cloudVal && typeof cloudVal.xp === 'number') {
    const local = loadXp();
    const merged = {
      xp: Math.max(local.xp || 0, cloudVal.xp || 0),
      bestStreak: Math.max(local.bestStreak || 0, cloudVal.bestStreak || 0),
      gamesPlayed: Math.max(local.gamesPlayed || 0, cloudVal.gamesPlayed || 0),
    };
    try {
      localStorage.setItem(XP_KEY, JSON.stringify(merged));
    } catch {
      // ignore
    }
  }
}

const MATCH_SETS = {
  polity_articles: {
    name: 'Constitution Articles & Provisions',
    pairs: [
      ['Art. 14', 'Equality before Law'],
      ['Art. 21', 'Right to Life & Liberty'],
      ['Art. 32', 'Constitutional Remedies (Writs)'],
      ['Art. 44', 'Uniform Civil Code'],
      ['Art. 110', 'Definition of Money Bills'],
      ['Art. 123', 'Presidential Ordinance'],
      ['Art. 280', 'Finance Commission'],
      ['Art. 368', 'Constitutional Amendment'],
    ],
  },
  schedules: {
    name: 'Schedules of the Constitution',
    pairs: [
      ['4th Schedule', 'Rajya Sabha Seat Allocation'],
      ['7th Schedule', 'Union, State & Concurrent Lists'],
      ['8th Schedule', '22 Recognized Languages'],
      ['9th Schedule', '1st Amendment (Land Reforms)'],
      ['10th Schedule', 'Anti-Defection Law (52nd Amend)'],
      ['11th Schedule', 'Panchayati Raj (29 Subjects)'],
      ['12th Schedule', 'Municipalities (18 Subjects)'],
    ],
  },
  env_conventions: {
    name: 'Environment Conventions & Focus',
    pairs: [
      ['Ramsar (1971)', 'Wetlands of Intl Importance'],
      ['CITES (1973)', 'Wildlife Trade Regulation'],
      ['Montreal (1987)', 'Ozone-Depleting Substances'],
      ['Basel (1989)', 'Hazardous Waste Movement'],
      ['Minamata (2013)', 'Mercury Pollution Control'],
      ['Sendai (2015)', 'Disaster Risk Reduction'],
      ['Kunming-Montreal', '30×30 Biodiversity Target'],
    ],
  },
};

const CHRONO_SETS = [
  {
    name: 'Modern Indian Freedom Struggle (1905–1942)',
    events: [
      { label: 'Partition of Bengal & Swadeshi Movement', year: 1905 },
      { label: 'Surat Split of Indian National Congress', year: 1907 },
      { label: 'Lucknow Pact (INC & Muslim League)', year: 1916 },
      { label: 'Rowlatt Act & Jallianwala Bagh Massacre', year: 1919 },
      { label: 'Chauri Chaura Incident', year: 1922 },
      { label: 'Lahore Session — Purna Swaraj Resolution', year: 1929 },
      { label: 'Poona Pact (Gandhi & Ambedkar)', year: 1932 },
      { label: 'Quit India Movement (Do or Die)', year: 1942 },
    ],
  },
  {
    name: 'Ancient & Medieval Turning Points',
    events: [
      { label: 'Kalinga War (Ashoka)', year: -261 },
      { label: 'Accession of Kanishka (Saka Era)', year: 78 },
      { label: 'Visit of Fa-Hien (Chandragupta II)', year: 399 },
      { label: 'First Battle of Tarain', year: 1191 },
      { label: 'Founding of Vijayanagara Empire', year: 1336 },
      { label: 'First Battle of Panipat (Babur)', year: 1526 },
      { label: 'Battle of Plassey', year: 1757 },
    ],
  },
  {
    name: 'Constitutional & Economic Milestones',
    events: [
      { label: 'Montagu-Chelmsford Reforms (Dyarchy)', year: 1919 },
      { label: 'Reserve Bank of India Established', year: 1935 },
      { label: '1st Constitutional Amendment Act', year: 1951 },
      { label: 'Nationalization of 14 Major Banks', year: 1969 },
      { label: 'Kesavananda Bharati (Basic Structure)', year: 1973 },
      { label: 'LPG Economic Reforms & BoP Crisis', year: 1991 },
      { label: '73rd & 74th Constitutional Amendments', year: 1992 },
    ],
  },
];

export const gamesState = {
  activeGame: 'hub', // hub | match | chrono | flashcards | blitz
  // Match sprint
  matchSetKey: 'polity_articles',
  matchLeft: [],
  matchRight: [],
  matchSelectedLeft: null,
  matchMatched: new Set(),
  matchWrongPair: null,
  matchScore: 0,
  matchStreak: 0,
  // Chronology builder
  chronoIdx: 0,
  chronoItems: [],
  chronoChecked: false,
  chronoCorrectCount: 0,
  // Flashcards
  flashcards: [],
  fcIndex: 0,
  fcFlipped: false,
  fcKnown: 0,
  fcReview: 0,
  // Rapid-fire blitz
  blitzQuestions: [],
  blitzIndex: 0,
  blitzScore: 0,
  blitzStreak: 0,
  blitzAnswered: null,
  blitzFinished: false,
  blitzMode: 'statement', // statement | random
};

export function renderGamesView(root) {
  const xpData = loadXp();
  const level = Math.floor(xpData.xp / 250) + 1;
  const g = gamesState;

  if (g.activeGame === 'hub') {
    root.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Interactive UPSC Prep Games & Recall Arcade</h1>
          <p class="page-desc">Active recall, elimination instincts, chronology mastery, and Article matching — earn XP while cementing high-yield Prelims facts!</p>
        </div>
        <div style="display:flex;gap:8px;align-items:center;">
          <span class="xp-pill">⚡ Lv.${level} • ${xpData.xp} XP</span>
          <span class="badge badge-indigo">🔥 Best Streak: ${xpData.bestStreak}</span>
        </div>
      </div>

      <div class="grid-2">
        <div class="upsc-pillar-card" onclick="Games.startBlitz('statement')">
          <div class="upsc-pillar-icon">🧠</div>
          <h3 style="margin:0;">"How Many Correct?" Elimination Lab</h3>
          <p style="margin:0;font-size:13px;color:var(--text-muted);">Practice the toughest UPSC 2023–2026 statement-based questions ("Only one / Only two / All three / None") with exact +2 / −0.67 risk feedback & streaks.</p>
          <span class="badge badge-emerald" style="align-self:flex-start;">+20 XP / Correct</span>
        </div>

        <div class="upsc-pillar-card" onclick="Games.startMatch('polity_articles')">
          <div class="upsc-pillar-icon">🔗</div>
          <h3 style="margin:0;">Article, Schedule & Convention Match Sprint</h3>
          <p style="margin:0;font-size:13px;color:var(--text-muted);">Pair Constitution Articles, Schedules, and Environmental Conventions rapidly with combo streak multipliers!</p>
          <span class="badge badge-indigo" style="align-self:flex-start;">3 Curated Decks</span>
        </div>

        <div class="upsc-pillar-card" onclick="Games.startChrono(0)">
          <div class="upsc-pillar-icon">⏳</div>
          <h3 style="margin:0;">History & Polity Chronology Builder</h3>
          <p style="margin:0;font-size:13px;color:var(--text-muted);">Reorder landmark Ancient, Medieval, Modern History & Constitutional milestones into exact chronological sequence (guaranteed UPSC PYQ staple!).</p>
          <span class="badge badge-amber" style="align-self:flex-start;">3 Timeline Eras</span>
        </div>

        <div class="upsc-pillar-card" onclick="Games.startFlashcards()">
          <div class="upsc-pillar-icon">🃏</div>
          <h3 style="margin:0;">3D Active-Recall Flashcard Arena</h3>
          <p style="margin:0;font-size:13px;color:var(--text-muted);">Flip smart flashcards auto-loaded from your UPSC & UP TGT Theory Atlas. Mark "Know It" or "Review Again" to master every chapter.</p>
          <span class="badge badge-purple" style="align-self:flex-start;">Spaced Recall</span>
        </div>
      </div>
    `;
    return;
  }

  if (g.activeGame === 'match') {
    const deck = MATCH_SETS[g.matchSetKey];
    const done = g.matchMatched.size === deck.pairs.length;
    root.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">🔗 ${esc(deck.name)}</h1>
          <p class="page-desc">Tap one item on the Left, then its exact match on the Right. Score: <strong>${g.matchScore}</strong> • Streak: <strong>${g.matchStreak}🔥</strong></p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          ${Object.entries(MATCH_SETS)
            .map(([k, d]) => `<button class="pill-filter ${g.matchSetKey === k ? 'active' : ''}" onclick="Games.startMatch('${k}')">${esc(d.name.split(' ')[0])}</button>`)
            .join('')}
          <button class="btn btn-outline btn-sm" onclick="Games.backToHub()">← Games Hub</button>
        </div>
      </div>
      <div class="game-arena">
        ${
          done
            ? `<div class="empty-state">
                 <div style="font-size:44px;">🏆</div>
                 <h2>Deck Cleared!</h2>
                 <p>Score: <strong>${g.matchScore}</strong> • Best Streak: <strong>${g.matchStreak}</strong></p>
                 <button class="btn btn-primary" onclick="Games.startMatch('${g.matchSetKey}')">Play Again</button>
               </div>`
            : `<div class="match-grid">
                 <div style="display:flex;flex-direction:column;gap:8px;">
                   ${g.matchLeft
                     .map(
                       (item) =>
                         `<button class="match-tile ${g.matchMatched.has(item.id) ? 'matched' : g.matchSelectedLeft === item.id ? 'selected' : ''}" ${g.matchMatched.has(item.id) ? 'disabled' : ''} onclick="Games.pickLeft('${esc(item.id)}')">${esc(item.label)}</button>`
                     )
                     .join('')}
                 </div>
                 <div style="display:flex;flex-direction:column;gap:8px;">
                   ${g.matchRight
                     .map(
                       (item) =>
                         `<button class="match-tile ${g.matchMatched.has(item.id) ? 'matched' : g.matchWrongPair === item.id ? 'wrong' : ''}" ${g.matchMatched.has(item.id) ? 'disabled' : ''} onclick="Games.pickRight('${esc(item.id)}')">${esc(item.label)}</button>`
                     )
                     .join('')}
                 </div>
               </div>`
        }
      </div>
    `;
    return;
  }

  if (g.activeGame === 'chrono') {
    const set = CHRONO_SETS[g.chronoIdx];
    const sortedYears = [...set.events].sort((a, b) => a.year - b.year);
    root.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">⏳ Chronology Builder: ${esc(set.name)}</h1>
          <p class="page-desc">Use ▲ / ▼ buttons to arrange events from <strong>EARLIEST → LATEST</strong>, then check your sequence.</p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          ${CHRONO_SETS.map((s, idx) => `<button class="pill-filter ${g.chronoIdx === idx ? 'active' : ''}" onclick="Games.startChrono(${idx})">Era ${idx + 1}</button>`).join('')}
          <button class="btn btn-outline btn-sm" onclick="Games.backToHub()">← Games Hub</button>
        </div>
      </div>
      <div class="game-arena">
        ${g.chronoItems
          .map((ev, i) => {
            const isRight = g.chronoChecked && ev.year === sortedYears[i].year;
            const isWrong = g.chronoChecked && ev.year !== sortedYears[i].year;
            return `
              <div class="chrono-item ${isRight ? 'correct' : isWrong ? 'wrong' : ''}">
                <div style="display:flex;align-items:center;gap:12px;">
                  <span class="badge badge-indigo">${i + 1}</span>
                  <div>
                    <div style="font-weight:700;">${esc(ev.label)}</div>
                    ${g.chronoChecked ? `<div style="font-size:12px;color:var(--text-soft);">Year: <strong>${ev.year < 0 ? Math.abs(ev.year) + ' BCE' : ev.year + ' CE'}</strong>${isWrong ? ` • Should be around: ${sortedYears[i].label}` : ''}</div>` : ''}
                  </div>
                </div>
                <div style="display:flex;gap:4px;">
                  <button class="btn btn-outline btn-sm" ${i === 0 ? 'disabled' : ''} onclick="Games.moveChrono(${i}, -1)">▲</button>
                  <button class="btn btn-outline btn-sm" ${i === g.chronoItems.length - 1 ? 'disabled' : ''} onclick="Games.moveChrono(${i}, 1)">▼</button>
                </div>
              </div>`;
          })
          .join('')}
        <div style="display:flex;gap:10px;margin-top:14px;align-items:center;flex-wrap:wrap;">
          <button class="btn btn-emerald" onclick="Games.checkChrono()">✓ Check Chronological Order</button>
          <button class="btn btn-outline" onclick="Games.startChrono(${g.chronoIdx})">↻ Shuffle Again</button>
          ${g.chronoChecked ? `<span class="badge ${g.chronoCorrectCount === set.events.length ? 'badge-emerald' : 'badge-amber'}" style="font-size:13px;padding:6px 12px;">${g.chronoCorrectCount} / ${set.events.length} in exact slot!</span>` : ''}
        </div>
      </div>
    `;
    return;
  }

  if (g.activeGame === 'flashcards') {
    const fc = g.flashcards[g.fcIndex];
    root.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">🃏 3D Active-Recall Flashcard Arena</h1>
          <p class="page-desc">Tap the card to flip. Mastered: <strong>${g.fcKnown}</strong> • Review Queue: <strong>${g.fcReview}</strong></p>
        </div>
        <button class="btn btn-outline btn-sm" onclick="Games.backToHub()">← Games Hub</button>
      </div>
      ${
        !fc
          ? `<div class="card empty-state"><div class="spinner dark"></div><p>Loading flashcards from Theory Atlas...</p></div>`
          : `<div class="game-arena" style="max-width:680px;margin:0 auto;">
               <div style="display:flex;justify-content:space-between;font-size:12.5px;color:var(--text-soft);margin-bottom:10px;">
                 <span><strong>${esc(fc.subject)}</strong> • ${esc(fc.topic)}</span>
                 <span>Card ${g.fcIndex + 1} / ${g.flashcards.length}</span>
               </div>
               <div class="flashcard ${g.fcFlipped ? 'flipped' : ''}" style="min-height:220px;" onclick="Games.flipFc()">
                 <div class="flashcard-inner" style="min-height:220px;">
                   <div class="flashcard-face flashcard-front" style="justify-content:center;text-align:center;">
                     <div style="font-size:11px;font-weight:800;color:var(--primary);margin-bottom:10px;">QUESTION (TAP TO FLIP)</div>
                     <div style="font-size:17px;font-weight:750;">${esc(fc.front)}</div>
                   </div>
                   <div class="flashcard-face flashcard-back" style="justify-content:center;text-align:center;">
                     <div style="font-size:11px;font-weight:800;color:#ccfbf1;margin-bottom:10px;">ANSWER</div>
                     <div style="font-size:15.5px;font-weight:650;line-height:1.5;">${esc(fc.back)}</div>
                   </div>
                 </div>
               </div>
               <div style="display:flex;gap:12px;justify-content:center;margin-top:16px;flex-wrap:wrap;">
                 <button class="btn btn-outline" style="color:var(--crimson);border-color:var(--crimson-border);" onclick="Games.rateFc(false)">↻ Review Again</button>
                 <button class="btn btn-emerald" onclick="Games.rateFc(true)">✓ Got It (+10 XP)</button>
               </div>
             </div>`
      }
    `;
    return;
  }

  if (g.activeGame === 'blitz') {
    const q = g.blitzQuestions[g.blitzIndex];
    root.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">🧠 UPSC Elimination & Rapid-Fire Lab</h1>
          <p class="page-desc">Score: <strong>${Math.round(g.blitzScore * 100) / 100}</strong> • Streak: <strong>${g.blitzStreak}🔥</strong> (+2 / −0.67 exact UPSC marking)</p>
        </div>
        <button class="btn btn-outline btn-sm" onclick="Games.backToHub()">← Games Hub</button>
      </div>
      ${
        g.blitzFinished || !q
          ? `<div class="game-arena empty-state">
               <div style="font-size:44px;">🎯</div>
               <h2>Session Complete!</h2>
               <p>Net Score: <strong>${Math.round(g.blitzScore * 100) / 100} / ${g.blitzQuestions.length * 2}</strong></p>
               <button class="btn btn-primary" onclick="Games.startBlitz('${g.blitzMode}')">Play Next 10 Qs</button>
             </div>`
          : `<div class="game-arena">
               <div style="display:flex;justify-content:space-between;margin-bottom:10px;">
                 <span class="badge badge-indigo">Q.${g.blitzIndex + 1} / ${g.blitzQuestions.length}</span>
                 <span class="badge badge-slate">${esc(q.subjectId)} • ${esc(q.difficulty)}</span>
               </div>
               <div style="font-size:15.5px;font-weight:650;white-space:pre-line;margin-bottom:16px;">${esc(q.questionEn)}</div>
               <div style="display:flex;flex-direction:column;gap:8px;">
                 ${['A', 'B', 'C', 'D']
                   .map((k) => {
                     let cls = 'option-item';
                     if (g.blitzAnswered) {
                       if (k === q.correctOption) cls += ' selected';
                     }
                     const bg =
                       g.blitzAnswered && k === q.correctOption
                         ? 'background:var(--emerald-bg);border-color:var(--emerald);'
                         : g.blitzAnswered && k === g.blitzAnswered && k !== q.correctOption
                           ? 'background:var(--crimson-bg);border-color:var(--crimson);'
                           : '';
                     return `<button class="${cls}" style="${bg}" ${g.blitzAnswered ? 'disabled' : ''} onclick="Games.answerBlitz('${k}')">
                       <div class="option-key">${k}</div>
                       <div class="option-text-en">${esc(q.optionsEn[k])}</div>
                     </button>`;
                   })
                   .join('')}
               </div>
               ${
                 g.blitzAnswered
                   ? `<div class="explanation-box" style="margin-top:14px;">
                        <strong>${g.blitzAnswered === q.correctOption ? '✅ Spot On! (+2 marks, +20 XP)' : `❌ Wrong (−0.67 marks) • Correct: (${q.correctOption})`}</strong>
                        <div style="margin-top:6px;">${esc(q.explanationEn || '')}</div>
                        <button class="btn btn-primary btn-sm" style="margin-top:10px;" onclick="Games.nextBlitz()">Next Question →</button>
                      </div>`
                   : ''
               }
             </div>`
      }
    `;
  }
}

export function attachGamesGlobals({ api, toast, getTrack, rerender }) {
  _gamesApi = api;
  window.Games = {
    backToHub() {
      gamesState.activeGame = 'hub';
      rerender();
    },
    startMatch(key) {
      const deck = MATCH_SETS[key] || MATCH_SETS.polity_articles;
      gamesState.activeGame = 'match';
      gamesState.matchSetKey = key;
      gamesState.matchLeft = shuffle(deck.pairs.map(([l], i) => ({ id: String(i), label: l })));
      gamesState.matchRight = shuffle(deck.pairs.map(([, r], i) => ({ id: String(i), label: r })));
      gamesState.matchSelectedLeft = null;
      gamesState.matchMatched = new Set();
      gamesState.matchWrongPair = null;
      gamesState.matchScore = 0;
      gamesState.matchStreak = 0;
      rerender();
    },
    pickLeft(id) {
      gamesState.matchSelectedLeft = id;
      gamesState.matchWrongPair = null;
      rerender();
    },
    pickRight(id) {
      if (!gamesState.matchSelectedLeft) return;
      if (gamesState.matchSelectedLeft === id) {
        gamesState.matchMatched.add(id);
        gamesState.matchStreak++;
        gamesState.matchScore += 10 * gamesState.matchStreak;
        addXp(10 * Math.min(3, gamesState.matchStreak), gamesState.matchStreak);
        gamesState.matchSelectedLeft = null;
        gamesState.matchWrongPair = null;
      } else {
        gamesState.matchStreak = 0;
        gamesState.matchWrongPair = id;
      }
      rerender();
    },
    startChrono(idx) {
      const set = CHRONO_SETS[idx] || CHRONO_SETS[0];
      gamesState.activeGame = 'chrono';
      gamesState.chronoIdx = idx;
      gamesState.chronoItems = shuffle(set.events);
      gamesState.chronoChecked = false;
      gamesState.chronoCorrectCount = 0;
      rerender();
    },
    moveChrono(idx, delta) {
      const arr = gamesState.chronoItems;
      const target = idx + delta;
      if (target < 0 || target >= arr.length) return;
      [arr[idx], arr[target]] = [arr[target], arr[idx]];
      gamesState.chronoChecked = false;
      rerender();
    },
    checkChrono() {
      const set = CHRONO_SETS[gamesState.chronoIdx];
      const sorted = [...set.events].sort((a, b) => a.year - b.year);
      let ok = 0;
      gamesState.chronoItems.forEach((ev, i) => {
        if (ev.year === sorted[i].year) ok++;
      });
      gamesState.chronoCorrectCount = ok;
      gamesState.chronoChecked = true;
      addXp(ok * 12, ok === set.events.length ? ok : 0);
      toast(`${ok}/${set.events.length} events placed in exact chronological order!`, ok === set.events.length ? 'success' : 'info');
      rerender();
    },
    async startFlashcards() {
      gamesState.activeGame = 'flashcards';
      gamesState.fcIndex = 0;
      gamesState.fcFlipped = false;
      gamesState.fcKnown = 0;
      gamesState.fcReview = 0;
      rerender();
      try {
        const res = await api(`/api/flashcards?track=${getTrack()}`);
        gamesState.flashcards = shuffle(res.cards || []);
      } catch {
        gamesState.flashcards = [];
      }
      rerender();
    },
    flipFc() {
      gamesState.fcFlipped = !gamesState.fcFlipped;
      rerender();
    },
    rateFc(known) {
      if (known) {
        gamesState.fcKnown++;
        addXp(10);
      } else {
        gamesState.fcReview++;
        // Re-queue card slightly later
        const cur = gamesState.flashcards[gamesState.fcIndex];
        if (cur) gamesState.flashcards.push(cur);
      }
      gamesState.fcFlipped = false;
      gamesState.fcIndex = (gamesState.fcIndex + 1) % Math.max(1, gamesState.flashcards.length);
      rerender();
    },
    async startBlitz(mode = 'statement') {
      gamesState.activeGame = 'blitz';
      gamesState.blitzMode = mode;
      gamesState.blitzIndex = 0;
      gamesState.blitzScore = 0;
      gamesState.blitzStreak = 0;
      gamesState.blitzAnswered = null;
      gamesState.blitzFinished = false;
      rerender();
      try {
        const eid = getTrack() === 'upsc' ? 'upsc-prelims-gs1' : 'up-tgt-commerce';
        const qType = mode === 'statement' ? '&questionType=multi_statement' : '';
        const res = await api(`/api/exams/${eid}/questions?limit=40${qType}`);
        gamesState.blitzQuestions = shuffle(res.questions || []).slice(0, 10);
        if (!gamesState.blitzQuestions.length) {
          const fb = await api(`/api/exams/${eid}/questions?limit=25`);
          gamesState.blitzQuestions = shuffle(fb.questions || []).slice(0, 10);
        }
      } catch (err) {
        toast(`Could not load questions: ${err.message}`, 'error');
        gamesState.blitzQuestions = [];
      }
      rerender();
    },
    answerBlitz(k) {
      const q = gamesState.blitzQuestions[gamesState.blitzIndex];
      if (!q || gamesState.blitzAnswered) return;
      gamesState.blitzAnswered = k;
      if (k === q.correctOption) {
        gamesState.blitzScore += 2;
        gamesState.blitzStreak++;
        addXp(20, gamesState.blitzStreak);
      } else {
        gamesState.blitzScore -= 0.6667;
        gamesState.blitzStreak = 0;
      }
      rerender();
    },
    nextBlitz() {
      if (gamesState.blitzIndex + 1 >= gamesState.blitzQuestions.length) {
        gamesState.blitzFinished = true;
      } else {
        gamesState.blitzIndex++;
        gamesState.blitzAnswered = null;
      }
      rerender();
    },
  };
}
