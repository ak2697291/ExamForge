// ExamForge Interactive UPSC Prep Arcade & Full Constitutional/Environment Reference Atlas
// Features:
// 1. Constitution Articles (Parts I–XXII, Art. 1–395 w/ clauses & sub-clauses) + Match Sprints
// 2. All 12 Schedules Explorer ("TEARS OF OLD PM") + Match Deck
// 3. All 38+ Environment Conventions & Indian Environmental Laws Explorer + Match Decks
// 4. 14 History, Polity, Economy, Environment & ISRO Chronology Builder Eras
// 5. 500–700+ Card 3D Active-Recall Flashcard Arena (Deck filters, Keyboard shortcuts, Review Queue)
// 6. UPSC Elimination & Rapid-Fire Lab (5 Modes, Subject Filter, 10/20/30/50 Qs, Timed Blitz, Missed Q Review)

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
let _gamesRerender = null;
let _blitzTimer = null;

function stopBlitzTimer() {
  if (_blitzTimer) {
    clearInterval(_blitzTimer);
    _blitzTimer = null;
  }
}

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
  fr_rights: {
    name: 'Fundamental Rights (Art. 12–35)',
    short: 'FRs',
    pairs: [
      ['Art. 14', 'Equality before Law & Equal Protection'],
      ['Art. 15', 'No Discrimination (Religion/Race/Caste/Sex/PoB)'],
      ['Art. 16', 'Equal Opportunity in Public Employment'],
      ['Art. 17', 'Abolition of Untouchability'],
      ['Art. 19(1)(a)', 'Freedom of Speech & Expression'],
      ['Art. 20(3)', 'Protection against Self-Incrimination'],
      ['Art. 21', 'Right to Life & Personal Liberty'],
      ['Art. 21A', 'Free Education (6–14 yrs, 86th Amend)'],
      ['Art. 25', 'Freedom of Conscience & Religion'],
      ['Art. 32', 'Constitutional Remedies (5 Writs)'],
    ],
  },
  dpsp_duties: {
    name: 'DPSP & Fundamental Duties (Art. 36–51A)',
    short: 'DPSP',
    pairs: [
      ['Art. 39A', 'Equal Justice & Free Legal Aid (42nd)'],
      ['Art. 40', 'Organisation of Village Panchayats'],
      ['Art. 41', 'Right to Work, Education & Public Assistance'],
      ['Art. 43A', 'Workers in Management of Industries'],
      ['Art. 43B', 'Promotion of Cooperative Societies (97th)'],
      ['Art. 44', 'Uniform Civil Code'],
      ['Art. 45', 'Early Childhood Care (Below 6 yrs)'],
      ['Art. 48A', 'Protect Environment, Forests & Wildlife'],
      ['Art. 50', 'Separate Judiciary from Executive'],
      ['Art. 51', 'Promote International Peace & Security'],
    ],
  },
  union_parliament: {
    name: 'Union Executive & Parliament (Art. 52–123)',
    short: 'Parliament',
    pairs: [
      ['Art. 61', 'Impeachment of the President'],
      ['Art. 72', 'Presidential Pardoning Power'],
      ['Art. 74', 'Council of Ministers to Aid & Advise'],
      ['Art. 76', 'Attorney General of India'],
      ['Art. 108', 'Joint Sitting of Both Houses'],
      ['Art. 110', 'Definition of Money Bills'],
      ['Art. 112', 'Annual Financial Statement (Budget)'],
      ['Art. 117', 'Special Provisions — Financial Bills'],
      ['Art. 123', 'Presidential Ordinance Power'],
      ['Art. 148', 'Comptroller & Auditor General (CAG)'],
    ],
  },
  judiciary_federal: {
    name: 'Judiciary, States & Federalism (Art. 124–280)',
    short: 'Judiciary',
    pairs: [
      ['Art. 131', 'Original Jurisdiction of Supreme Court'],
      ['Art. 136', 'Special Leave to Appeal (SLP)'],
      ['Art. 142', 'Complete Justice Power of SC'],
      ['Art. 143', 'Advisory Jurisdiction of SC'],
      ['Art. 213', 'Governor’s Ordinance Power'],
      ['Art. 226', 'High Court Writ Jurisdiction'],
      ['Art. 246A', 'Special GST Provision (101st Amend)'],
      ['Art. 249', 'Rajya Sabha: State List in National Interest'],
      ['Art. 262', 'Inter-State River Water Disputes'],
      ['Art. 263', 'Inter-State Council'],
    ],
  },
  emergency_bodies: {
    name: 'Emergency, Bodies & Amendments (Art. 280–371J)',
    short: 'Emergency',
    pairs: [
      ['Art. 280', 'Finance Commission'],
      ['Art. 312', 'All-India Services (RS 2/3rd)'],
      ['Art. 315', 'UPSC & State PSCs'],
      ['Art. 324', 'Election Commission of India'],
      ['Art. 338B', 'NCBC (102nd Amend 2018)'],
      ['Art. 352', 'National Emergency'],
      ['Art. 356', 'President’s Rule in States'],
      ['Art. 360', 'Financial Emergency (Never imposed)'],
      ['Art. 368', 'Constitutional Amendment Procedure'],
      ['Art. 371A', 'Special Provisions — Nagaland'],
    ],
  },
  schedules_all: {
    name: 'All 12 Schedules of the Constitution',
    short: 'Schedules',
    pairs: [
      ['1st Schedule', '28 States & 8 UTs Extent'],
      ['2nd Schedule', 'Emoluments & Allowances'],
      ['3rd Schedule', 'Oaths & Affirmations (Excl. Pres/VP/Gov)'],
      ['4th Schedule', 'Rajya Sabha Seat Allocation'],
      ['5th Schedule', 'Scheduled Areas (10 States, TAC)'],
      ['6th Schedule', 'AMTM Tribal Areas (ADCs)'],
      ['7th Schedule', 'Union, State & Concurrent Lists'],
      ['8th Schedule', '22 Recognized Official Languages'],
      ['9th Schedule', 'Validated Acts (1st Amend, I.R. Coelho)'],
      ['10th Schedule', 'Anti-Defection Law (52nd/91st)'],
      ['11th Schedule', 'Panchayats — 29 Subjects (73rd)'],
      ['12th Schedule', 'Municipalities — 18 Subjects (74th)'],
    ],
  },
  env_climate: {
    name: 'Climate, Ozone & Energy Conventions',
    short: 'Climate',
    pairs: [
      ['Stockholm (1972)', '1st UN Env Summit → UNEP'],
      ['Vienna (1985)', 'Ozone Layer Framework'],
      ['Montreal (1987)', 'ODS Phase-out (CFC/Halons)'],
      ['Kigali (2016)', 'HFC Phase-down (High GWP)'],
      ['UNFCCC (1992)', 'CBDR-RC Climate Framework'],
      ['Kyoto (1997)', 'CDM, JI & Annex-I Caps'],
      ['Paris (2015)', '1.5°C Goal & 5-Yr NDCs'],
      ['Global Methane Pledge', '30% Cut by 2030 (India NOT Party)'],
      ['ISA (2015)', 'Gurugram HQ Solar Alliance'],
    ],
  },
  env_biodiversity: {
    name: 'Biodiversity, Wildlife & Wetlands Treaties',
    short: 'Biodiversity',
    pairs: [
      ['Ramsar (1971)', 'Wetlands & Montreux Record'],
      ['WHC (1972)', 'Natural/Cultural/Mixed Heritage'],
      ['CITES (1973)', 'Cross-border Wildlife Trade'],
      ['CMS / Bonn (1979)', 'Migratory Species Conservation'],
      ['CBD (1992)', 'Conservation, Use & ABS'],
      ['Cartagena (2000)', 'Biosafety of LMOs / GMOs'],
      ['Nagoya (2010)', 'Access & Benefit Sharing (PIC/MAT)'],
      ['Kunming-Montreal (2022)', '30×30 Biodiversity Targets'],
      ['UNCCD (1994)', 'Land Degradation Neutrality 2030'],
    ],
  },
  env_pollution_laws: {
    name: 'Pollution, Marine & Indian Env Acts',
    short: 'Acts & Laws',
    pairs: [
      ['Basel (1989)', 'Hazardous & E-Waste Movement'],
      ['Rotterdam (1998)', 'PIC for Hazardous Chemicals Trade'],
      ['Stockholm POPs (2001)', 'Dirty Dozen Phase-out'],
      ['Minamata (2013)', 'Mercury Pollution Control'],
      ['UNCLOS (1982)', '12 NM / 24 NM / 200 NM EEZ'],
      ['BBNJ (2023)', 'High Seas Biodiversity Treaty'],
      ['Sendai (2015)', 'Disaster Risk Reduction (2015–30)'],
      ['WPA 1972 (Amend 2022)', '4 Schedules incl. CITES Sch IV'],
      ['EPA 1986', 'Umbrella Act → ESZ, EIA & CRZ'],
      ['FRA 2006', 'Nodal: Ministry of Tribal Affairs'],
    ],
  },
};

const CHRONO_SETS = [
  {
    name: 'Indus Valley to Mauryan Empire',
    tag: 'Ancient',
    events: [
      { label: 'Mature Harappan Civilization Peak', year: -2600 },
      { label: 'Rigvedic Period Begins', year: -1500 },
      { label: 'Birth of Gautama Buddha', year: -563 },
      { label: 'Alexander’s Invasion (Battle of Hydaspes)', year: -326 },
      { label: 'Founding of Mauryan Empire (Chandragupta)', year: -322 },
      { label: 'Kalinga War (Ashoka)', year: -261 },
      { label: 'Third Buddhist Council (Pataliputra)', year: -250 },
      { label: 'Shunga Dynasty Replaces Mauryas', year: -185 },
    ],
  },
  {
    name: 'Post-Mauryan, Gupta & Sangam Age',
    tag: 'Ancient',
    events: [
      { label: 'Vikrama Era Founded', year: -57 },
      { label: 'Accession of Kanishka (Saka Era)', year: 78 },
      { label: 'Accession of Chandragupta I (Gupta Era)', year: 319 },
      { label: 'Samudragupta’s Prayaga Prashasti', year: 350 },
      { label: 'Visit of Fa-Hien (Chandragupta II)', year: 399 },
      { label: 'Founding of Nalanda Mahavihara', year: 427 },
      { label: 'Reign of Harshavardhana (Kannauj)', year: 606 },
      { label: 'Visit of Xuanzang (Hiuen Tsang)', year: 629 },
    ],
  },
  {
    name: 'Early Medieval, Cholas & Delhi Sultanate',
    tag: 'Medieval',
    events: [
      { label: 'Battle of Takkolam (Rashtrakutas vs Cholas)', year: 949 },
      { label: 'Brihadisvara Temple Built (Rajaraja I)', year: 1010 },
      { label: 'First Battle of Tarain', year: 1191 },
      { label: 'Founding of Delhi Sultanate (Qutbuddin Aibak)', year: 1206 },
      { label: 'Reign of Razia Sultan', year: 1236 },
      { label: 'Alauddin Khalji Market Reforms', year: 1296 },
      { label: 'Token Currency by Muhammad bin Tughlaq', year: 1329 },
      { label: 'Invasion of Timur (Delhi)', year: 1398 },
    ],
  },
  {
    name: 'Vijayanagara, Bahmani & Bhakti-Sufi',
    tag: 'Medieval',
    events: [
      { label: 'Ramanujacharya (Vishishtadvaita)', year: 1017 },
      { label: 'Khwaja Moinuddin Chishti Arrives in Ajmer', year: 1192 },
      { label: 'Founding of Vijayanagara Empire', year: 1336 },
      { label: 'Founding of Bahmani Kingdom', year: 1347 },
      { label: 'Reign of Krishnadevaraya (Tuluva)', year: 1509 },
      { label: 'Birth of Guru Nanak Dev', year: 1469 },
      { label: 'Battle of Talikota (Rakshasi-Tangadi)', year: 1565 },
      { label: 'Saint Tukaram & Abhangas', year: 1608 },
    ],
  },
  {
    name: 'Mughal Empire & Maratha Rise (1526–1761)',
    tag: 'Medieval',
    events: [
      { label: 'First Battle of Panipat (Babur)', year: 1526 },
      { label: 'Battle of Kanauj (Sher Shah Suri)', year: 1540 },
      { label: 'Second Battle of Panipat (Akbar)', year: 1556 },
      { label: 'Din-i-Ilahi Proclaimed by Akbar', year: 1582 },
      { label: 'Arrival of Sir Thomas Roe (Jahangir)', year: 1615 },
      { label: 'Coronation of Chhatrapati Shivaji Maharaj', year: 1674 },
      { label: 'Invasion of Nadir Shah', year: 1739 },
      { label: 'Third Battle of Panipat', year: 1761 },
    ],
  },
  {
    name: 'British Expansion & Tribal/Peasant Uprisings',
    tag: 'Modern',
    events: [
      { label: 'Battle of Plassey', year: 1757 },
      { label: 'Battle of Buxar & Diwani Rights', year: 1764 },
      { label: 'Permanent Settlement (Cornwallis)', year: 1793 },
      { label: 'Subsidiary Alliance (Wellesley)', year: 1798 },
      { label: 'Paika Rebellion (Odisha)', year: 1817 },
      { label: 'Kol Uprising (Chotanagpur)', year: 1831 },
      { label: 'Santhal Rebellion (Sidhu & Kanhu)', year: 1855 },
      { label: 'Revolt of 1857 (First War of Independence)', year: 1857 },
    ],
  },
  {
    name: 'Socio-Religious Reform Movements (1815–1910)',
    tag: 'Modern',
    events: [
      { label: 'Atmiya Sabha (Raja Ram Mohan Roy)', year: 1815 },
      { label: 'Brahmo Samaj Founded', year: 1828 },
      { label: 'Abolition of Sati (Regulation XVII)', year: 1829 },
      { label: 'Hindu Widows’ Remarriage Act', year: 1856 },
      { label: 'Prarthana Samaj (Bombay)', year: 1867 },
      { label: 'Satyashodhak Samaj (Jyotirao Phule)', year: 1873 },
      { label: 'Arya Samaj (Dayananda Saraswati)', year: 1875 },
      { label: 'Ramakrishna Mission (Swami Vivekananda)', year: 1897 },
    ],
  },
  {
    name: 'Freedom Struggle I: Early INC & Swadeshi',
    tag: 'Modern',
    events: [
      { label: 'Indian National Congress Founded (Bombay)', year: 1885 },
      { label: 'Partition of Bengal & Swadeshi Movement', year: 1905 },
      { label: 'All-India Muslim League Formed (Dhaka)', year: 1906 },
      { label: 'Surat Split (Moderates vs Extremists)', year: 1907 },
      { label: 'Morley-Minto Reforms (Separate Electorates)', year: 1909 },
      { label: 'Ghadar Party Founded (San Francisco)', year: 1913 },
      { label: 'Home Rule Leagues (Tilak & Besant)', year: 1916 },
      { label: 'Lucknow Pact (INC & Muslim League)', year: 1916 },
    ],
  },
  {
    name: 'Gandhian Era & Freedom Struggle II (1917–1947)',
    tag: 'Modern',
    events: [
      { label: 'Champaran Satyagraha', year: 1917 },
      { label: 'Rowlatt Act & Jallianwala Bagh Massacre', year: 1919 },
      { label: 'Chauri Chaura Incident (NCM Called Off)', year: 1922 },
      { label: 'Lahore Session — Purna Swaraj Resolution', year: 1929 },
      { label: 'Dandi March / Civil Disobedience', year: 1930 },
      { label: 'Poona Pact (Gandhi & Ambedkar)', year: 1932 },
      { label: 'Quit India Movement (Do or Die)', year: 1942 },
      { label: 'Cabinet Mission Plan', year: 1946 },
    ],
  },
  {
    name: 'Constitutional Acts & Landmark Amendments',
    tag: 'Polity',
    events: [
      { label: 'Regulating Act (SC Calcutta)', year: 1773 },
      { label: 'Charter Act 1833 (GG of India)', year: 1833 },
      { label: 'Government of India Act 1919 (Dyarchy)', year: 1919 },
      { label: 'Government of India Act 1935 (Federation)', year: 1935 },
      { label: '1st Amendment (9th Schedule)', year: 1951 },
      { label: '42nd Amendment (Mini Constitution)', year: 1976 },
      { label: '73rd & 74th Amendments (PRIs & ULBs)', year: 1992 },
      { label: '101st Amendment (GST) & 106th (Nari Shakti)', year: 2016 },
    ],
  },
  {
    name: 'Landmark Supreme Court Judgments',
    tag: 'Polity',
    events: [
      { label: 'A.K. Gopalan v. State of Madras', year: 1950 },
      { label: 'Shankari Prasad Case', year: 1951 },
      { label: 'Golaknath v. State of Punjab', year: 1967 },
      { label: 'Kesavananda Bharati (Basic Structure)', year: 1973 },
      { label: 'Maneka Gandhi v. Union of India', year: 1978 },
      { label: 'Minerva Mills Case', year: 1980 },
      { label: 'S.R. Bommai v. Union of India', year: 1994 },
      { label: 'K.S. Puttaswamy (Right to Privacy)', year: 2017 },
    ],
  },
  {
    name: 'Indian Economy & Banking Milestones',
    tag: 'Economy',
    events: [
      { label: 'Reserve Bank of India Established', year: 1935 },
      { label: 'First Five-Year Plan (Harrod-Domar)', year: 1951 },
      { label: 'Nationalization of 14 Major Banks', year: 1969 },
      { label: 'NABARD Established (Sivaraman Comm.)', year: 1982 },
      { label: 'LPG Economic Reforms & BoP Crisis', year: 1991 },
      { label: 'FRBM Act Enacted', year: 2003 },
      { label: 'MPC Inflation Targeting & IBC 2016', year: 2016 },
      { label: 'Goods & Services Tax (GST) Rolled Out', year: 2017 },
    ],
  },
  {
    name: 'Global Environment Conventions & Summits',
    tag: 'Environment',
    events: [
      { label: 'Ramsar Convention on Wetlands', year: 1971 },
      { label: 'Stockholm UNCHE & CITES (1973)', year: 1972 },
      { label: 'Montreal Protocol on ODS', year: 1987 },
      { label: 'Rio Earth Summit (UNFCCC & CBD)', year: 1992 },
      { label: 'Kyoto Protocol Adopted', year: 1997 },
      { label: 'Minamata Convention on Mercury', year: 2013 },
      { label: 'Paris Agreement & Sendai Framework', year: 2015 },
      { label: 'Kunming-Montreal GBF (30×30) & BBNJ', year: 2022 },
    ],
  },
  {
    name: 'ISRO Space & Defence Milestones',
    tag: 'Sci-Tech',
    events: [
      { label: 'ISRO Formed (Replacing INCOSPAR)', year: 1969 },
      { label: 'Aryabhata Satellite Launched', year: 1975 },
      { label: 'First Successful PSLV Flight (D2)', year: 1994 },
      { label: 'Chandrayaan-1 (Water on Moon)', year: 2008 },
      { label: 'Mars Orbiter Mission (Mangalyaan)', year: 2013 },
      { label: 'Mission Shakti ASAT & Chandrayaan-2', year: 2019 },
      { label: 'Chandrayaan-3 South Pole Soft Landing', year: 2023 },
      { label: 'Aditya-L1 & SpaDeX Docking Mission', year: 2024 },
    ],
  },
];

const UPSC_SUBJECT_FILTERS = [
  ['', 'All Subjects'],
  ['upsc_polity', 'Polity'],
  ['upsc_economy', 'Economy'],
  ['upsc_history_ancient_med', 'Ancient & Art'],
  ['upsc_history_modern', 'Modern History'],
  ['upsc_geography', 'Geography'],
  ['upsc_environment', 'Environment'],
  ['upsc_scitech', 'Sci-Tech'],
  ['upsc_ir_current', 'IR & Current'],
];

export const gamesState = {
  activeGame: 'hub', // hub | match | chrono | flashcards | blitz | ref_articles | ref_schedules | ref_conventions
  // Reference Atlas caches
  refArticles: null,
  refSchedules: null,
  refConventions: null,
  refSearch: '',
  refPartFilter: 'All',
  refConvCategory: 'All',
  openArticleKeys: new Set(),
  // Match sprint
  matchSetKey: 'fr_rights',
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
  allFlashcards: [],
  fcDeckCounts: {},
  fcDeckFilter: 'All',
  fcReviewOnly: false,
  fcReviewQueue: [],
  flashcards: [],
  fcIndex: 0,
  fcFlipped: false,
  fcKnown: 0,
  fcReview: 0,
  // Rapid-fire blitz
  blitzQuestions: [],
  blitzMissed: [],
  blitzIndex: 0,
  blitzScore: 0,
  blitzStreak: 0,
  blitzAnswered: null,
  blitzFinished: false,
  blitzMode: 'how_many', // how_many | multi_statement | match_classification | conceptual | mixed
  blitzSubject: '',
  blitzCount: 10,
  blitzTimed: false,
  blitzTimeLeft: 60,
  blitzLoading: false,
  blitzBankTotal: 0,
};

function renderRefArticles(root) {
  const g = gamesState;
  const data = g.refArticles;
  if (!data) {
    root.innerHTML = `<div class="card empty-state"><div class="spinner dark"></div><p>Loading Constitution Articles (Parts I–XXII, Art. 1–395 with Clauses & Sub-Clauses)...</p></div>`;
    return;
  }
  const parts = data.parts || [];
  if (!parts.length) {
    root.innerHTML = `
      <div class="page-header">
        <h1 class="page-title">📜 Constitution Articles & Clauses</h1>
        <button class="btn btn-outline btn-sm" onclick="Games.backToHub()">← Games Hub</button>
      </div>
      <div class="card empty-state"><div class="spinner dark"></div><p>Generating all 395+ Articles with clauses & sub-clauses in the background — check back in a moment!</p><button class="btn btn-primary btn-sm" onclick="Games.openRefArticles(true)">↻ Refresh</button></div>`;
    return;
  }

  const q = g.refSearch.trim().toLowerCase();
  const filteredParts = parts
    .filter((p) => g.refPartFilter === 'All' || p.part === g.refPartFilter)
    .map((p) => ({
      ...p,
      articles: (p.articles || []).filter((a) =>
        !q ? true : `${a.art} ${a.title} ${a.summary} ${(a.clauses || []).join(' ')} ${a.landmarkCase || ''} ${a.trap || ''}`.toLowerCase().includes(q)
      ),
    }))
    .filter((p) => p.articles.length > 0);

  const visibleCount = filteredParts.reduce((acc, p) => acc + p.articles.length, 0);

  root.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">📜 Constitution of India — All Articles, Clauses & Sub-Clauses</h1>
        <p class="page-desc"><strong>${data.totalArticles || visibleCount}</strong> Articles across <strong>${parts.length}</strong> Parts with exact clause/sub-clause breakdowns, amendments, landmark SC cases & Prelims traps.</p>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button class="btn btn-primary btn-sm" onclick="Games.startMatch('fr_rights')">🔗 Practice Match Sprint</button>
        <button class="btn btn-outline btn-sm" onclick="Games.backToHub()">← Games Hub</button>
      </div>
    </div>

    <div class="card" style="margin-bottom:16px;">
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px;">
        <input id="refSearchInput" class="input" style="flex:1;min-width:220px;" placeholder="🔍 Search any Article (e.g., Art. 19, 21A, 110, 246A, 356, 371A, Habeas, GST)..." value="${esc(g.refSearch)}" oninput="Games.setRefSearch(this.value)" />
      </div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;">
        <button class="pill-filter ${g.refPartFilter === 'All' ? 'active' : ''}" onclick="Games.setRefPartFilter('All')">All Parts (${data.totalArticles || visibleCount})</button>
        ${parts.map((p) => `<button class="pill-filter ${g.refPartFilter === p.part ? 'active' : ''}" onclick="Games.setRefPartFilter('${esc(p.part)}')">${esc(p.part)} (${(p.articles || []).length})</button>`).join('')}
      </div>
    </div>

    ${filteredParts
      .map(
        (p) => `
      <div class="card" style="margin-bottom:16px;">
        <div class="card-title">
          <span>${esc(p.part)}: ${esc(p.title)}</span>
          <span class="badge badge-indigo">${esc(p.range)}</span>
        </div>
        ${p.articles
          .map(
            (a) => `
          <div class="ref-card">
            <div class="ref-card-head">
              <div>
                <span class="badge badge-emerald" style="margin-right:6px;">${esc(a.art)}</span>
                <strong style="font-size:14.2px;">${esc(a.title)}</strong>
              </div>
              ${a.amendedBy ? `<span class="badge badge-slate" style="font-size:10.5px;">${esc(a.amendedBy)}</span>` : ''}
            </div>
            ${a.summary ? `<div style="font-size:13px;color:var(--text-muted);margin-bottom:4px;">${esc(a.summary)}</div>` : ''}
            ${a.clauses?.length ? `<ul class="ref-clause-list">${a.clauses.map((c) => `<li>${esc(c)}</li>`).join('')}</ul>` : ''}
            ${a.landmarkCase ? `<div style="font-size:12px;color:var(--primary);margin-top:6px;"><strong>⚖ Case:</strong> ${esc(a.landmarkCase)}</div>` : ''}
            ${a.trap ? `<div class="trap-box" style="margin-top:6px;padding:7px 10px;font-size:12px;"><strong>⚠ Prelims Trap:</strong> ${esc(a.trap)}</div>` : ''}
          </div>`
          )
          .join('')}
      </div>`
      )
      .join('')}
    ${!filteredParts.length ? `<div class="card empty-state">No articles match "${esc(g.refSearch)}".</div>` : ''}
  `;
}

function renderRefSchedules(root) {
  const g = gamesState;
  const data = g.refSchedules;
  if (!data) {
    root.innerHTML = `<div class="card empty-state"><div class="spinner dark"></div><p>Loading All 12 Schedules...</p></div>`;
    return;
  }
  root.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">📋 All 12 Schedules of the Indian Constitution</h1>
        <p class="page-desc">Complete breakdown including all <strong>22 Languages</strong>, all <strong>29 Panchayat subjects</strong>, all <strong>18 Municipality subjects</strong>, 5th vs 6th Schedule & Landmark Amendments.</p>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button class="btn btn-primary btn-sm" onclick="Games.startMatch('schedules_all')">🔗 Play Schedules Match Sprint</button>
        <button class="btn btn-outline btn-sm" onclick="Games.backToHub()">← Games Hub</button>
      </div>
    </div>

    <div class="card" style="margin-bottom:16px;background:var(--hero-gradient);color:#fff;">
      <div style="font-size:12px;font-weight:800;opacity:0.9;">CLASSIC UPSC MNEMONIC</div>
      <div style="font-size:24px;font-weight:900;letter-spacing:1.2px;margin:4px 0 8px;">${esc(data.mnemonic || 'TEARS OF OLD PM')}</div>
      <div style="display:flex;flex-wrap:wrap;gap:6px;">
        ${(data.mnemonicBreakdown || []).map((x) => `<span style="background:rgba(255,255,255,0.16);border:1px solid rgba(255,255,255,0.28);padding:4px 9px;border-radius:8px;font-size:11.5px;font-weight:650;">${esc(x)}</span>`).join('')}
      </div>
    </div>

    ${(data.schedules || [])
      .map(
        (s) => `
      <div class="ref-card">
        <div class="ref-card-head">
          <div>
            <span class="badge badge-indigo" style="margin-right:8px;">Schedule ${s.number}</span>
            <strong style="font-size:15.5px;">${esc(s.title)}</strong>
          </div>
          <span class="badge badge-emerald">${esc(s.articles)}</span>
        </div>
        <div style="font-size:12px;color:var(--text-soft);margin-bottom:6px;"><strong>Amendments:</strong> ${esc(s.addedOrAmendedBy)}</div>
        <p style="margin:0 0 6px;font-size:13.5px;color:var(--text);">${esc(s.summary)}</p>
        <ul class="ref-clause-list">${(s.subDetails || []).map((d) => `<li>${esc(d)}</li>`).join('')}</ul>
        ${(s.traps || []).map((t) => `<div class="trap-box" style="margin-top:8px;padding:7px 10px;font-size:12.2px;"><strong>⚠ Prelims Trap:</strong> ${esc(t)}</div>`).join('')}
      </div>`
      )
      .join('')}
  `;
}

function renderRefConventions(root) {
  const g = gamesState;
  const data = g.refConventions;
  if (!data) {
    root.innerHTML = `<div class="card empty-state"><div class="spinner dark"></div><p>Loading Environment Conventions & Indian Laws...</p></div>`;
    return;
  }
  const cats = data.categories || ['All'];
  const q = g.refSearch.trim().toLowerCase();
  const list = (data.conventions || []).filter((c) => {
    if (g.refConvCategory !== 'All' && c.category !== g.refConvCategory) return false;
    if (!q) return true;
    return `${c.name} ${c.city} ${c.category} ${c.india} ${c.body} ${c.keyProvisions} ${c.trap}`.toLowerCase().includes(q);
  });

  root.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">🌍 Environment Conventions, Protocols & Indian Laws (${(data.conventions || []).length})</h1>
        <p class="page-desc">Every major global treaty & Indian statute tested by UPSC Prelims: year, city, binding status, India’s status, secretariat & #1 trap.</p>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button class="btn btn-primary btn-sm" onclick="Games.startMatch('env_biodiversity')">🔗 Match Sprint</button>
        <button class="btn btn-outline btn-sm" onclick="Games.backToHub()">← Games Hub</button>
      </div>
    </div>

    <div class="card" style="margin-bottom:16px;">
      <input id="refSearchInput" class="input" style="width:100%;margin-bottom:10px;" placeholder="🔍 Search convention, pollutant, year, or law (e.g., Ramsar, Montreal, HFC, NGT, FRA, CPCB, 2022)..." value="${esc(g.refSearch)}" oninput="Games.setRefSearch(this.value)" />
      <div style="display:flex;gap:6px;flex-wrap:wrap;">
        ${cats.map((c) => `<button class="pill-filter ${g.refConvCategory === c ? 'active' : ''}" onclick="Games.setRefConvCat('${esc(c)}')">${esc(c)}</button>`).join('')}
      </div>
    </div>

    <div class="grid-2">
      ${list
        .map(
          (c) => `
        <div class="ref-card" style="margin-bottom:0;">
          <div class="ref-card-head">
            <strong style="font-size:14.5px;color:var(--text);">${esc(c.name)}</strong>
            <span class="badge badge-indigo">${esc(c.year)}</span>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:7px;">
            <span class="badge badge-slate" style="font-size:10.5px;">${esc(c.category)}</span>
            <span class="badge badge-emerald" style="font-size:10.5px;">${esc(c.binding)}</span>
            <span class="badge badge-amber" style="font-size:10.5px;">📍 ${esc(c.city)}</span>
          </div>
          <div style="font-size:12.5px;color:var(--text-muted);margin-bottom:5px;"><strong>India:</strong> ${esc(c.india)}</div>
          <div style="font-size:12.2px;color:var(--text-muted);margin-bottom:5px;"><strong>Body / Secretariat:</strong> ${esc(c.body)}</div>
          <div style="font-size:12.8px;color:var(--text);line-height:1.45;">${esc(c.keyProvisions)}</div>
          ${c.trap ? `<div class="trap-box" style="margin-top:8px;padding:7px 10px;font-size:12px;"><strong>⚠ Prelims Trap:</strong> ${esc(c.trap)}</div>` : ''}
        </div>`
        )
        .join('')}
    </div>
    ${!list.length ? `<div class="card empty-state">No conventions match your filter.</div>` : ''}
  `;
}

export function renderGamesView(root) {
  const xpData = loadXp();
  const level = Math.floor(xpData.xp / 250) + 1;
  const g = gamesState;

  if (g.activeGame === 'ref_articles') return renderRefArticles(root);
  if (g.activeGame === 'ref_schedules') return renderRefSchedules(root);
  if (g.activeGame === 'ref_conventions') return renderRefConventions(root);

  if (g.activeGame === 'hub') {
    root.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Interactive UPSC Prep Arcade & Reference Vault</h1>
          <p class="page-desc">Active recall arenas, complete Constitution Articles (1–395 w/ clauses), All 12 Schedules, All 38+ Environment Conventions, 14 Chronology Eras & 500+ Flashcards!</p>
        </div>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
          <span class="xp-pill">⚡ Lv.${level} • ${xpData.xp} XP</span>
          <span class="badge badge-indigo">🔥 Best Streak: ${xpData.bestStreak}</span>
        </div>
      </div>

      <h3 style="margin:6px 0 10px;font-size:14px;color:var(--text-muted);text-transform:uppercase;letter-spacing:0.5px;">🎮 Practice & Active-Recall Games</h3>
      <div class="grid-2" style="margin-bottom:22px;">
        <div class="upsc-pillar-card" onclick="Games.startBlitz('how_many')">
          <div class="upsc-pillar-icon">🧠</div>
          <h3 style="margin:0;">UPSC Elimination & Rapid-Fire Lab</h3>
          <p style="margin:0;font-size:13px;color:var(--text-muted);">5 modes (<strong>"How Many Correct?"</strong>, Multi-Statement, Match, Conceptual, Mixed) + Subject filter + 10/20/30/50 Qs + Optional 60s Timer + Missed Q Review!</p>
          <span class="badge badge-emerald" style="align-self:flex-start;">5 Modes • +20 XP / Correct</span>
        </div>

        <div class="upsc-pillar-card" onclick="Games.startMatch('fr_rights')">
          <div class="upsc-pillar-icon">🔗</div>
          <h3 style="margin:0;">Article, Schedule & Convention Match Sprint</h3>
          <p style="margin:0;font-size:13px;color:var(--text-muted);">9 high-yield pairing decks spanning FRs, DPSP, Parliament, Judiciary, Emergency, <strong>All 12 Schedules</strong>, Climate, Biodiversity & Indian Env Acts!</p>
          <span class="badge badge-indigo" style="align-self:flex-start;">9 Curated Decks</span>
        </div>

        <div class="upsc-pillar-card" onclick="Games.startChrono(0)">
          <div class="upsc-pillar-icon">⏳</div>
          <h3 style="margin:0;">History, Polity & Economy Chronology Builder</h3>
          <p style="margin:0;font-size:13px;color:var(--text-muted);"><strong>14 full timeline eras</strong> from Indus Valley & Cholas to Freedom Struggle, Amendments, SC Judgments, Economy, Conventions & ISRO Missions!</p>
          <span class="badge badge-amber" style="align-self:flex-start;">14 Timeline Eras</span>
        </div>

        <div class="upsc-pillar-card" onclick="Games.startFlashcards()">
          <div class="upsc-pillar-icon">🃏</div>
          <h3 style="margin:0;">3D Active-Recall Flashcard Arena</h3>
          <p style="margin:0;font-size:13px;color:var(--text-muted);"><strong>500+ smart cards</strong> auto-loaded from Theory Atlas, Constitution Articles, All 12 Schedules & Environment Conventions — with deck filters, keyboard shortcuts & Review Queue!</p>
          <span class="badge badge-purple" style="align-self:flex-start;">500+ Cards • Spaced Recall</span>
        </div>
      </div>

      <h3 style="margin:6px 0 10px;font-size:14px;color:var(--text-muted);text-transform:uppercase;letter-spacing:0.5px;">📚 Complete Bare-Act & Convention Reference Atlas</h3>
      <div class="grid-3">
        <div class="upsc-pillar-card" onclick="Games.openRefArticles()">
          <div class="upsc-pillar-icon">📜</div>
          <h3 style="margin:0;">All Constitution Articles (w/ Clauses)</h3>
          <p style="margin:0;font-size:12.8px;color:var(--text-muted);">Parts I–XXII (Art. 1–395 + inserted articles) with clause/sub-clause details, amendments, landmark cases & traps.</p>
          <span class="badge badge-emerald" style="align-self:flex-start;">Searchable Encyclopedia</span>
        </div>

        <div class="upsc-pillar-card" onclick="Games.openRefSchedules()">
          <div class="upsc-pillar-icon">📋</div>
          <h3 style="margin:0;">All 12 Schedules Atlas</h3>
          <p style="margin:0;font-size:12.8px;color:var(--text-muted);">TEARS OF OLD PM mnemonic + 22 languages + 29 Panchayat items + 18 Municipality items + 5th/6th/7th details.</p>
          <span class="badge badge-indigo" style="align-self:flex-start;">Schedules 1–12 Complete</span>
        </div>

        <div class="upsc-pillar-card" onclick="Games.openRefConventions()">
          <div class="upsc-pillar-icon">🌍</div>
          <h3 style="margin:0;">All Environment Conventions & Acts</h3>
          <p style="margin:0;font-size:12.8px;color:var(--text-muted);">38+ global treaties (Ramsar, Paris, CBD, CITES, Kigali, BBNJ, POPs, Minamata) + Indian laws (WPA, EPA, FRA, NGT).</p>
          <span class="badge badge-amber" style="align-self:flex-start;">38+ Treaties & Statutes</span>
        </div>
      </div>
    `;
    return;
  }

  if (g.activeGame === 'match') {
    const deck = MATCH_SETS[g.matchSetKey] || MATCH_SETS.fr_rights;
    const done = g.matchMatched.size === deck.pairs.length;
    root.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">🔗 ${esc(deck.name)}</h1>
          <p class="page-desc">Tap Left → matching Right. Score: <strong>${g.matchScore}</strong> • Streak: <strong>${g.matchStreak}🔥</strong> • Matched: <strong>${g.matchMatched.size}/${deck.pairs.length}</strong></p>
        </div>
        <button class="btn btn-outline btn-sm" onclick="Games.backToHub()">← Games Hub</button>
      </div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:14px;">
        ${Object.entries(MATCH_SETS)
          .map(([k, d]) => `<button class="pill-filter ${g.matchSetKey === k ? 'active' : ''}" onclick="Games.startMatch('${k}')">${esc(d.short)}</button>`)
          .join('')}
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
          <h1 class="page-title">⏳ Chronology Builder (${g.chronoIdx + 1}/${CHRONO_SETS.length}): ${esc(set.name)}</h1>
          <p class="page-desc">Arrange events from <strong>EARLIEST → LATEST</strong> using ▲ / ▼ buttons, then verify your sequence.</p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
          <button class="btn btn-primary btn-sm" onclick="Games.startChrono(Math.floor(Math.random()*${CHRONO_SETS.length}))">🎲 Random Era</button>
          <button class="btn btn-outline btn-sm" onclick="Games.backToHub()">← Games Hub</button>
        </div>
      </div>

      <div class="card" style="margin-bottom:14px;padding:12px;">
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
          <select class="select" style="flex:1;min-width:240px;" onchange="Games.startChrono(Number(this.value))">
            ${CHRONO_SETS.map((s, idx) => `<option value="${idx}" ${g.chronoIdx === idx ? 'selected' : ''}>${idx + 1}. [${s.tag}] ${esc(s.name)}</option>`).join('')}
          </select>
          <button class="btn btn-outline btn-sm" onclick="Games.startChrono(${(g.chronoIdx + CHRONO_SETS.length - 1) % CHRONO_SETS.length})">← Prev</button>
          <button class="btn btn-outline btn-sm" onclick="Games.startChrono(${(g.chronoIdx + 1) % CHRONO_SETS.length})">Next →</button>
        </div>
      </div>

      <div class="game-arena">
        ${g.chronoItems
          .map((ev, i) => {
            const isRight = g.chronoChecked && ev.year === sortedYears[i].year;
            const isWrong = g.chronoChecked && ev.year !== sortedYears[i].year;
            return `
              <div class="chrono-item ${isRight ? 'correct' : isWrong ? 'wrong' : ''}">
                <div style="display:flex;align-items:center;gap:12px;min-width:0;flex:1;">
                  <span class="badge badge-indigo">${i + 1}</span>
                  <div style="min-width:0;">
                    <div style="font-weight:700;">${esc(ev.label)}</div>
                    ${g.chronoChecked ? `<div style="font-size:12px;color:var(--text-soft);">Year: <strong>${ev.year < 0 ? Math.abs(ev.year) + ' BCE' : ev.year + ' CE'}</strong>${isWrong ? ` • Slot ${i + 1} should be: <em>${esc(sortedYears[i].label)}</em>` : ''}</div>` : ''}
                  </div>
                </div>
                <div style="display:flex;gap:4px;flex-shrink:0;">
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
    const deckNames = ['All', ...Object.keys(g.fcDeckCounts || {})];
    const progressPct = g.flashcards.length ? Math.round(((g.fcIndex + 1) / g.flashcards.length) * 100) : 0;

    root.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">🃏 3D Active-Recall Flashcard Arena (${g.allFlashcards.length} Cards)</h1>
          <p class="page-desc">Tap card or press <code>Space</code> to flip • <code>←</code> Review Again • <code>→</code> Got It. Mastered: <strong>${g.fcKnown}</strong> • Queue: <strong>${g.fcReviewQueue.length}</strong></p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button class="btn btn-outline btn-sm" onclick="Games.shuffleFc()">↻ Shuffle</button>
          <button class="btn ${g.fcReviewOnly ? 'btn-amber' : 'btn-outline'} btn-sm" onclick="Games.toggleFcReviewOnly()">${g.fcReviewOnly ? 'Showing Review Queue' : `Review Queue (${g.fcReviewQueue.length})`}</button>
          <button class="btn btn-outline btn-sm" onclick="Games.backToHub()">← Games Hub</button>
        </div>
      </div>

      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:14px;">
        ${deckNames
          .map((d) => {
            const cnt = d === 'All' ? g.allFlashcards.length : g.fcDeckCounts[d] || 0;
            return `<button class="pill-filter ${g.fcDeckFilter === d ? 'active' : ''}" onclick="Games.setFcDeck('${esc(d)}')">${esc(d)} (${cnt})</button>`;
          })
          .join('')}
      </div>

      ${
        !fc
          ? `<div class="card empty-state"><div class="spinner dark"></div><p>${g.fcReviewOnly ? 'No cards in Review Queue yet! Mark any tricky card "Review Again" first.' : 'Loading 500+ flashcards...'}</p></div>`
          : `<div class="game-arena" style="max-width:740px;margin:0 auto;">
               <div class="fc-progress-track"><div class="fc-progress-fill" style="width:${progressPct}%;"></div></div>
               <div style="display:flex;justify-content:space-between;font-size:12.5px;color:var(--text-soft);margin-bottom:10px;gap:8px;flex-wrap:wrap;">
                 <span><span class="badge badge-indigo" style="margin-right:6px;">${esc(fc.deck || 'Deck')}</span><strong>${esc(fc.subject)}</strong> • ${esc(fc.topic)}</span>
                 <span>Card <strong>${g.fcIndex + 1}</strong> / ${g.flashcards.length}</span>
               </div>
               <div class="flashcard ${g.fcFlipped ? 'flipped' : ''}" style="min-height:250px;" onclick="Games.flipFc()">
                 <div class="flashcard-inner" style="min-height:250px;">
                   <div class="flashcard-face flashcard-front" style="justify-content:center;text-align:center;">
                     <div style="font-size:11px;font-weight:800;color:var(--primary);margin-bottom:10px;">QUESTION (TAP OR PRESS SPACE TO FLIP)</div>
                     <div style="font-size:17px;font-weight:750;line-height:1.45;">${esc(fc.front)}</div>
                   </div>
                   <div class="flashcard-face flashcard-back" style="justify-content:center;text-align:center;">
                     <div style="font-size:11px;font-weight:800;opacity:0.9;margin-bottom:10px;">ANSWER</div>
                     <div style="font-size:14.5px;font-weight:650;line-height:1.5;white-space:pre-line;">${esc(fc.back)}</div>
                   </div>
                 </div>
               </div>
               <div style="display:flex;gap:12px;justify-content:center;margin-top:16px;flex-wrap:wrap;">
                 <button class="btn btn-outline" onclick="Games.prevFc()">← Prev</button>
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
    const modeLabels = [
      ['how_many', '"How Many Correct?"'],
      ['multi_statement', 'Multi-Statement'],
      ['match_classification', 'Match / Pairs'],
      ['conceptual', 'Conceptual'],
      ['mixed', 'Mixed Full Bank'],
    ];

    root.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">🧠 UPSC Elimination & Rapid-Fire Lab</h1>
          <p class="page-desc">Bank Pool: <strong>${g.blitzBankTotal || '—'}</strong> verified Qs • Score: <strong>${Math.round(g.blitzScore * 100) / 100}</strong> • Streak: <strong>${g.blitzStreak}🔥</strong> (+2 / −0.67 exact UPSC)</p>
        </div>
        <button class="btn btn-outline btn-sm" onclick="Games.backToHub()">← Games Hub</button>
      </div>

      <div class="card" style="margin-bottom:14px;padding:12px;">
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:8px;">
          ${modeLabels.map(([k, l]) => `<button class="pill-filter ${g.blitzMode === k ? 'active' : ''}" onclick="Games.configureBlitz({ mode: '${k}' })">${l}</button>`).join('')}
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
          <select class="select" onchange="Games.configureBlitz({ subject: this.value })">
            ${UPSC_SUBJECT_FILTERS.map(([v, l]) => `<option value="${v}" ${g.blitzSubject === v ? 'selected' : ''}>${l}</option>`).join('')}
          </select>
          <select class="select" onchange="Games.configureBlitz({ count: Number(this.value) })">
            ${[10, 20, 30, 50].map((n) => `<option value="${n}" ${g.blitzCount === n ? 'selected' : ''}>${n} Questions</option>`).join('')}
          </select>
          <label style="display:inline-flex;align-items:center;gap:5px;font-size:12.5px;font-weight:700;cursor:pointer;">
            <input type="checkbox" ${g.blitzTimed ? 'checked' : ''} onchange="Games.configureBlitz({ timed: this.checked })" /> ⏱ 60s/Q Timer
          </label>
          <button class="btn btn-primary btn-sm" onclick="Games.startBlitz(gamesState.blitzMode)">↻ New Round</button>
        </div>
      </div>

      ${
        g.blitzLoading
          ? `<div class="game-arena empty-state"><div class="spinner dark"></div><p>Drawing fresh random questions from bank...</p></div>`
          : g.blitzFinished || !q
          ? `<div class="game-arena">
               <div class="empty-state" style="padding:20px;">
                 <div style="font-size:44px;">🎯</div>
                 <h2>Session Complete!</h2>
                 <p>Net Score: <strong>${Math.round(g.blitzScore * 100) / 100} / ${g.blitzQuestions.length * 2}</strong> • Missed: <strong>${g.blitzMissed.length}</strong></p>
                 <button class="btn btn-primary" onclick="Games.startBlitz('${g.blitzMode}')">Play Next ${g.blitzCount} Qs</button>
               </div>
               ${
                 g.blitzMissed.length
                   ? `<h3 style="margin:12px 0 8px;">Review Missed Questions (${g.blitzMissed.length})</h3>
                      ${g.blitzMissed
                        .map(
                          (mq) => `
                        <div class="ref-card">
                          <div style="font-weight:700;font-size:13.5px;margin-bottom:4px;white-space:pre-line;">${esc(mq.questionEn)}</div>
                          <div style="font-size:12.5px;color:var(--emerald);font-weight:700;">Correct: (${mq.correctOption}) ${esc(mq.optionsEn[mq.correctOption])}</div>
                          <div style="font-size:12px;color:var(--text-muted);margin-top:4px;">${esc(mq.explanationEn || '')}</div>
                        </div>`
                        )
                        .join('')}`
                   : ''
               }
             </div>`
          : `<div class="game-arena">
               <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;gap:8px;flex-wrap:wrap;">
                 <div style="display:flex;gap:6px;align-items:center;">
                   <span class="badge badge-indigo">Q.${g.blitzIndex + 1} / ${g.blitzQuestions.length}</span>
                   <span class="badge badge-slate">${esc(q.subjectId)} • ${esc(q.difficulty)}</span>
                 </div>
                 ${g.blitzTimed ? `<span class="badge ${g.blitzTimeLeft <= 15 ? 'badge-crimson' : 'badge-amber'}" id="blitzTimerBadge">⏱ ${g.blitzTimeLeft}s</span>` : ''}
               </div>
               <div style="font-size:15.5px;font-weight:650;white-space:pre-line;margin-bottom:16px;">${esc(q.questionEn)}</div>
               <div style="display:flex;flex-direction:column;gap:8px;">
                 ${['A', 'B', 'C', 'D']
                   .map((k) => {
                     let cls = 'option-item';
                     if (g.blitzAnswered && k === q.correctOption) cls += ' selected';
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
                        <strong>${g.blitzAnswered === q.correctOption ? '✅ Spot On! (+2 marks, +20 XP)' : g.blitzAnswered === 'TIMEOUT' ? `⏱ Time Up! (0 marks) • Correct: (${q.correctOption})` : `❌ Wrong (−0.67 marks) • Correct: (${q.correctOption})`}</strong>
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

function startQuestionTimer() {
  stopBlitzTimer();
  if (!gamesState.blitzTimed || gamesState.blitzAnswered || gamesState.blitzFinished) return;
  gamesState.blitzTimeLeft = 60;
  _blitzTimer = setInterval(() => {
    gamesState.blitzTimeLeft--;
    const badge = document.getElementById('blitzTimerBadge');
    if (badge) {
      badge.textContent = `⏱ ${Math.max(0, gamesState.blitzTimeLeft)}s`;
      badge.className = `badge ${gamesState.blitzTimeLeft <= 15 ? 'badge-crimson' : 'badge-amber'}`;
    }
    if (gamesState.blitzTimeLeft <= 0) {
      stopBlitzTimer();
      const q = gamesState.blitzQuestions[gamesState.blitzIndex];
      if (q && !gamesState.blitzAnswered) {
        gamesState.blitzAnswered = 'TIMEOUT';
        gamesState.blitzStreak = 0;
        gamesState.blitzMissed.push(q);
        if (_gamesRerender) _gamesRerender();
      }
    }
  }, 1000);
}

function applyFcFilter() {
  const g = gamesState;
  let pool = g.fcReviewOnly ? [...g.fcReviewQueue] : [...g.allFlashcards];
  if (g.fcDeckFilter !== 'All') {
    pool = pool.filter((c) => c.deck === g.fcDeckFilter);
  }
  g.flashcards = pool;
  g.fcIndex = 0;
  g.fcFlipped = false;
}

export function attachGamesGlobals({ api, toast, getTrack, rerender }) {
  _gamesApi = api;
  _gamesRerender = rerender;
  window.gamesState = gamesState;

  document.addEventListener('keydown', (e) => {
    if (gamesState.activeGame !== 'flashcards') return;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
    if (e.code === 'Space') {
      e.preventDefault();
      window.Games.flipFc();
    } else if (e.code === 'ArrowRight') {
      e.preventDefault();
      window.Games.rateFc(true);
    } else if (e.code === 'ArrowLeft') {
      e.preventDefault();
      window.Games.rateFc(false);
    }
  });

  window.Games = {
    backToHub() {
      stopBlitzTimer();
      gamesState.activeGame = 'hub';
      rerender();
    },
    async openRefArticles(force = false) {
      gamesState.activeGame = 'ref_articles';
      gamesState.refSearch = '';
      rerender();
      if (!gamesState.refArticles || force) {
        try {
          gamesState.refArticles = await api('/api/reference/articles');
        } catch (err) {
          toast(`Could not load articles: ${err.message}`, 'error');
        }
        rerender();
      }
    },
    async openRefSchedules() {
      gamesState.activeGame = 'ref_schedules';
      gamesState.refSearch = '';
      rerender();
      if (!gamesState.refSchedules) {
        try {
          gamesState.refSchedules = await api('/api/reference/schedules');
        } catch (err) {
          toast(`Could not load schedules: ${err.message}`, 'error');
        }
        rerender();
      }
    },
    async openRefConventions() {
      gamesState.activeGame = 'ref_conventions';
      gamesState.refSearch = '';
      rerender();
      if (!gamesState.refConventions) {
        try {
          gamesState.refConventions = await api('/api/reference/conventions');
        } catch (err) {
          toast(`Could not load conventions: ${err.message}`, 'error');
        }
        rerender();
      }
    },
    setRefSearch(v) {
      gamesState.refSearch = v;
      rerender();
      const el = document.getElementById('refSearchInput');
      if (el) {
        el.focus();
        try {
          el.setSelectionRange(v.length, v.length);
        } catch {
          // ignore
        }
      }
    },
    setRefPartFilter(p) {
      gamesState.refPartFilter = p;
      rerender();
    },
    setRefConvCat(c) {
      gamesState.refConvCategory = c;
      rerender();
    },
    startMatch(key) {
      stopBlitzTimer();
      const deck = MATCH_SETS[key] || MATCH_SETS.fr_rights;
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
      stopBlitzTimer();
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
      stopBlitzTimer();
      gamesState.activeGame = 'flashcards';
      gamesState.fcDeckFilter = 'All';
      gamesState.fcReviewOnly = false;
      gamesState.fcKnown = 0;
      gamesState.fcReview = 0;
      rerender();
      try {
        const res = await api(`/api/flashcards?track=${getTrack()}`);
        gamesState.allFlashcards = shuffle(res.cards || []);
        gamesState.fcDeckCounts = res.deckCounts || {};
        applyFcFilter();
      } catch {
        gamesState.allFlashcards = [];
        gamesState.flashcards = [];
      }
      rerender();
    },
    setFcDeck(d) {
      gamesState.fcDeckFilter = d;
      applyFcFilter();
      rerender();
    },
    shuffleFc() {
      gamesState.flashcards = shuffle(gamesState.flashcards);
      gamesState.fcIndex = 0;
      gamesState.fcFlipped = false;
      rerender();
    },
    toggleFcReviewOnly() {
      gamesState.fcReviewOnly = !gamesState.fcReviewOnly;
      applyFcFilter();
      rerender();
    },
    flipFc() {
      gamesState.fcFlipped = !gamesState.fcFlipped;
      rerender();
    },
    prevFc() {
      if (!gamesState.flashcards.length) return;
      gamesState.fcFlipped = false;
      gamesState.fcIndex = (gamesState.fcIndex + gamesState.flashcards.length - 1) % gamesState.flashcards.length;
      rerender();
    },
    rateFc(known) {
      if (!gamesState.flashcards.length) return;
      const cur = gamesState.flashcards[gamesState.fcIndex];
      if (known) {
        gamesState.fcKnown++;
        gamesState.fcReviewQueue = gamesState.fcReviewQueue.filter((x) => x.front !== cur.front);
        addXp(10);
      } else {
        gamesState.fcReview++;
        if (cur && !gamesState.fcReviewQueue.some((x) => x.front === cur.front)) {
          gamesState.fcReviewQueue.push(cur);
        }
      }
      gamesState.fcFlipped = false;
      gamesState.fcIndex = (gamesState.fcIndex + 1) % Math.max(1, gamesState.flashcards.length);
      rerender();
    },
    configureBlitz({ mode, subject, count, timed }) {
      if (mode !== undefined) gamesState.blitzMode = mode;
      if (subject !== undefined) gamesState.blitzSubject = subject;
      if (count !== undefined) gamesState.blitzCount = count;
      if (timed !== undefined) gamesState.blitzTimed = timed;
      window.Games.startBlitz(gamesState.blitzMode);
    },
    async startBlitz(mode = 'how_many') {
      stopBlitzTimer();
      gamesState.activeGame = 'blitz';
      gamesState.blitzMode = mode;
      gamesState.blitzIndex = 0;
      gamesState.blitzScore = 0;
      gamesState.blitzStreak = 0;
      gamesState.blitzAnswered = null;
      gamesState.blitzMissed = [];
      gamesState.blitzFinished = false;
      gamesState.blitzLoading = true;
      rerender();
      try {
        const eid = getTrack() === 'upsc' ? 'upsc-prelims-gs1' : 'up-tgt-commerce';
        const params = new URLSearchParams({ limit: String(gamesState.blitzCount), random: '1' });
        if (gamesState.blitzSubject && getTrack() === 'upsc') params.set('subjectId', gamesState.blitzSubject);
        if (mode === 'how_many') params.set('howMany', '1');
        else if (['multi_statement', 'match_classification', 'conceptual'].includes(mode)) params.set('questionType', mode);

        const res = await api(`/api/exams/${eid}/questions?${params.toString()}`);
        gamesState.blitzBankTotal = res.total || 0;
        gamesState.blitzQuestions = res.questions || [];
        if (!gamesState.blitzQuestions.length) {
          const fb = await api(`/api/exams/${eid}/questions?limit=${gamesState.blitzCount}&random=1${gamesState.blitzSubject ? `&subjectId=${gamesState.blitzSubject}` : ''}`);
          gamesState.blitzQuestions = fb.questions || [];
          gamesState.blitzBankTotal = fb.total || 0;
          toast('Showing random mixed questions for this filter.', 'info');
        }
      } catch (err) {
        toast(`Could not load questions: ${err.message}`, 'error');
        gamesState.blitzQuestions = [];
      } finally {
        gamesState.blitzLoading = false;
        rerender();
        startQuestionTimer();
      }
    },
    answerBlitz(k) {
      const q = gamesState.blitzQuestions[gamesState.blitzIndex];
      if (!q || gamesState.blitzAnswered) return;
      stopBlitzTimer();
      gamesState.blitzAnswered = k;
      if (k === q.correctOption) {
        gamesState.blitzScore += 2;
        gamesState.blitzStreak++;
        addXp(20, gamesState.blitzStreak);
      } else {
        gamesState.blitzScore -= 0.6667;
        gamesState.blitzStreak = 0;
        gamesState.blitzMissed.push(q);
      }
      rerender();
    },
    nextBlitz() {
      if (gamesState.blitzIndex + 1 >= gamesState.blitzQuestions.length) {
        stopBlitzTimer();
        gamesState.blitzFinished = true;
        rerender();
      } else {
        gamesState.blitzIndex++;
        gamesState.blitzAnswered = null;
        rerender();
        startQuestionTimer();
      }
    },
  };
}
