# ExamForge — Dual-Track AI Preparation Platform (UP TGT & UPSC CSE)

An extensible, cloud-persistent competitive exam platform supporting **two full preparation tracks** toggleable instantly from the top header:

- **UP TGT Track:** UP TGT Commerce (2026 Revised 120-Q Pattern, `+3 / −1`), UP TGT 2026 GS Special (30-Q Dec 2026 Pattern), and your imported real UP TGT 2026 Exam (`OMR AS1226A`).
- **UPSC CSE Track:** Exact Official **Prelims GS Paper I (2023–2026)** & **CSAT Paper II (2023–2024)** PYQ Papers, AI Mock Studio, Interactive Chapter-wise **Theory Atlas**, **Newspaper PDF Analyzer**, **Multi-Agent AI Mentor** (Web + Wikipedia + Google News + Screenshot Vision), **Code-to-Diagram Visual Studio**, and **Interactive Prep Games**.

---

## Core Features

1. **Dual-Track Global Switch (`UP TGT` ⇄ `UPSC CSE`)**
   - Instantly toggles navigation tabs, theme palette, exam registry, mock generator, and analytics.
2. **Exact Official PYQ Papers (`data/pyq_papers/upsc/`)**
   - Attempt verbatim **UPSC Prelims GS Paper I** (`+2 / −0.67`, 200 Marks, 120 Min) and **CSAT Paper II** (`+2.5 / −0.83`, 200 Marks, 33% Qualifying) papers under full CBT exam mode with Confident/Guess calibration, **`✎ Edit Key`**, and **`✎ Edit My Pick`**.
3. **Interactive Theory Atlas (`data/theory/upsc-prelims-gs1/`, `upsc-csat/`)**
   - Built from the 65-page UPSC Syllabus Compilation with collapsible chapters, mastery checkboxes, visual process flows, comparison tables, **3D flip flashcards**, Mains analytical angles, Prelims elimination traps, and 1-click chapter quizzes.
4. **ExamForge Multi-Agent AI Mentor (`src/webAgents.mjs`)**
   - Accessible as a floating drawer from any screen (`🤖 ExamForge AI`) or dedicated full-page tab.
   - Runs **5+ parallel specialist agents**: *Planner & Vision Router*, *Live Web Agent (DuckDuckGo)*, *Wikipedia Fact Agent*, *Google News Agent*, *Local Syllabus Agent*, and *Mentor Synthesizer*.
   - Supports **image / screenshot upload & `Ctrl+V` clipboard paste** analyzed via GPT-5 Vision, with clickable citations & live agent execution trace chips.
5. **Newspaper PDF Analyzer & Live News-to-Quiz**
   - Upload **The Hindu / Indian Express / PIB PDFs** (client-side `pdf.js` text extraction + scanned-page Vision fallback), paste text, or click **Fetch Live Google News**.
   - Produces **Prelims High-Yield Facts**, **Mains GS1–GS4 Editorial Analysis**, **Wikipedia Static Links**, exportable **Markdown/Printable Notes**, and an **instant MCQ Quiz** directly from the news.
6. **Code-to-Diagram Visual Explainer Studio (`src/diagramEngine.mjs`)**
   - Generates crisp, sanitized inline **SVG infographics** (flowcharts, cycles, timelines, comparisons, mindmaps, pyramids) directly from code — with editable SVG source, preset gallery, and **SVG / High-Res PNG download**.
7. **Interactive Prep Games (`public/games.js`)**
   - *"How Many Correct?" Elimination Lab*, *Article/Schedule/Convention Match Sprint*, *History & Polity Chronology Builder*, and *3D Active-Recall Flashcard Arena* with persistent XP & streaks.
8. **Cloud Persistence & Mobile/Tablet Ready**
   - Full **Supabase PostgreSQL** sync + SQLite auto-hydration, 3-minute keep-alive heartbeat, tab-refresh instant resume (`#exam/<attemptId>`), delete-demo-test rollback, and full responsiveness for **Redmi Pad 2 Pro** & mobile phones.

---

## Quick Start

```bash
# Ensure .env has Azure OpenAI (+ optional Supabase keys)
npm start   # http://localhost:3080
```

## Extending to New Exams
Copy any blueprint inside `config/exams/`, register it in `config/exams/index.json` with `"track": "uptgt"` or `"track": "upsc"`, run `scripts/generate_theory.mjs` / `scripts/generate_questions.mjs`, and restart.
