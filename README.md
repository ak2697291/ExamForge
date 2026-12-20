# ExamForge — Extensible AI Exam Paper Generator & Calibration Analytics Platform

Built for **UPESSC UP TGT Commerce (2026 Revised Pattern — 120 MCQs, 360 Marks, +3 / −1 / 0)** and architected as a config-driven platform that scales effortlessly to **UP PGT Commerce**, **UPPSC LT Grade**, **UGC NET**, or any other objective competitive exam.

---

## Key Capabilities

1. **Structured Theory & Formula Knowledge Base (`data/theory/up-tgt-commerce/`)**
   - Covers all **13 subjects** (7 General Studies + 6 Commerce Units) and **69 syllabus topics**.
   - Includes concise summaries, high-yield key points, formulas & journal rules, landmark acts/legal cases, and common `+3 / -1` negative-marking traps.
   - Powers both in-app revision and grounded AI question generation.

2. **Blind-Verified, Balanced Bilingual Question Bank (`data/questions/up-tgt-commerce/`)**
   - **Thousands of bilingual (English + Hindi) MCQs** evenly balanced across all 13 subjects and 69 topics proportional to official UPESSC blueprint quotas.
   - Mixes **Conceptual**, **Multi-Statement (I, II, III)**, **Numerical / Case-Study**, and **Match / Classification** styles matching the latest Dec 2026 UPESSC papers.
   - **Zero-Trust Answer Verification Gate:** Every generated batch passes through an independent blind GPT-5 solver (which does *not* see the claimed key). Only questions with **100% blind-solver agreement**, **high confidence**, and **zero ambiguity flags** are admitted into the active bank.

3. **Smart Paper Generation Engine (`src/paperEngine.mjs`)**
   - **Full 120-Q UPESSC 2026 Mock:** 30 GS + 90 Commerce, strictly respecting per-topic quotas and avoiding previously seen questions.
   - **Automatic AI Fallback:** Whenever unseen bank questions run short for any topic (or when **Fresh AI Paper** mode is selected), the engine invokes Azure OpenAI GPT-5 grounded in saved theory files + existing paper stems, blind-verifies each generated question, persists it permanently to SQLite + JSON, and completes the paper.
   - **Part II Commerce-Only (90 Qs)**, **Weak-Topic Targeted Drill**, and **Custom Subject/Topic Builder**.
   - **Printable Paper + Verified Answer Key** export.

4. **CBT Exam Arena & Confident vs. Guess Calibration Analytics (`src/analyticsEngine.mjs`)**
   - Exact **+3 Correct / −1 Incorrect / 0 Unattempted** scoring.
   - Bilingual toggle (`EN + HI`, `English`, `हिन्दी`), section switcher, countdown timer, question palette, per-question time tracking, and keyboard shortcuts (`1-4` options, `C` Confident, `G` Guess, `←/→` navigate).
   - **Dual Calibration Analysis:**
     - **2×2 Matrix:** *Confident & Correct* (Mastery), *Confident & Wrong* (Dangerous Misconceptions), *Guess & Correct* (Fragile Knowledge), *Guess & Wrong* (Negative-Marking Leak).
     - **Guessing ROI & What-If Simulator:** Measures Guess Accuracy against the **25% break-even threshold** for `+3/−1` marking, showing exact marks gained/lost from guessing vs skipping.
     - **Priority Practice Prescription:** Ranks subjects and topics that need more practice, diagnoses misconception vs. coverage gaps, and provides 1-click links to Theory Notes and Weak-Topic Drills.

---

## Quick Start

```bash
# 1. Ensure .env contains your Azure OpenAI credentials (see .env.example)
# 2. Seed SQLite from verified JSON bank (also happens automatically on server start)
npm run seed

# 3. Start ExamForge server (default: http://localhost:3080)
npm start
```

### Useful CLI Scripts
```bash
npm run stats               # Print subject/topic balance & verification audit report
npm run generate:theory     # Generate/update theory JSON files for an exam
npm run generate:questions  # Expand & blind-verify question bank for an exam
npm run seed                # Sync verified JSON bank into SQLite
```

---

## Extending to New Exams (e.g., UP PGT Commerce, LT Grade, UGC NET)

ExamForge has **zero hardcoded exam logic**. To add a new exam:

1. Copy `config/exams/up-pgt-commerce.template.json` to `config/exams/<your-exam-id>.json` and define its `examPattern` (question count, duration, marking scheme) and `sections -> subjects -> topics` with per-topic `quota` and `targetBankSize`.
2. Register it in `config/exams/index.json` with `"status": "active"`.
3. Run the pipeline for your new exam ID:
   ```bash
   node scripts/generate_theory.mjs <your-exam-id>
   node scripts/generate_questions.mjs <your-exam-id> 8 1
   node scripts/seed_db.mjs <your-exam-id>
   ```
Your new exam will immediately appear in the top Exam Switcher with full Paper Studio, CBT Arena, Theory Library, Question Bank Explorer, and Calibration Analytics!
