import fs from 'node:fs';
import path from 'node:path';
import '../src/env.mjs';
import { loadExamConfig, getTheoryDir } from '../src/configLoader.mjs';
import { callGPT } from '../src/aiClient.mjs';

function extractJSON(raw) {
  let cleaned = String(raw || '').trim();
  const fence = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) cleaned = fence[1].trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const a = cleaned.indexOf('{');
    const b = cleaned.lastIndexOf('}');
    if (a !== -1 && b > a) return JSON.parse(cleaned.slice(a, b + 1));
    throw new Error('JSON parse failed: ' + cleaned.slice(0, 200));
  }
}

async function runPool(items, limit, worker) {
  let idx = 0;
  async function next() {
    while (idx < items.length) {
      const i = idx++;
      await worker(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, next));
}

// Optional condensed syllabus excerpt map from the user's 65-page SYLLABUS-COMPILATION-book-complete.pdf
function loadSyllabusExcerpt(subjectId) {
  const sylPath = '/Users/B0272508/.gemini/antigravity/brain/30b973a2-930a-4e9a-9a54-fad8df5b89ce/scratch/upsc/syllabus_clean.txt';
  if (!fs.existsSync(sylPath)) return '';
  const text = fs.readFileSync(sylPath, 'utf8');
  const pages = text.split('--- PAGE ');
  const pageRanges = {
    upsc_history_ancient_med: [2, 6, 11, 13],
    upsc_history_modern: [7, 8],
    upsc_geography: [14, 25],
    upsc_polity: [28, 38],
    upsc_ir_current: [39, 42],
    upsc_economy: [43, 49],
    upsc_scitech: [50, 55],
    upsc_environment: [56, 61],
  };
  const range = pageRanges[subjectId];
  if (!range) return '';
  const chunks = [];
  for (let i = 0; i < range.length; i += 2) {
    const s = range[i], e = range[i + 1];
    for (let p = s; p <= e && p < pages.length; p++) chunks.push(pages[p]);
  }
  return chunks.join('\n').replace(/\s+/g, ' ').slice(0, 3500);
}

async function generateRichSubjectTheory(examCfg, subject) {
  const topicList = subject.topics
    .map((t, i) => `${i + 1}. id="${t.id}" | ${t.name}`)
    .join('\n');
  const sylSnippet = loadSyllabusExcerpt(subject.id);

  const systemPrompt = `You are India's #1 UPSC Civil Services educator (combining Laxmikanth, Spectrum, NCERT, Shankar IAS, Ramesh Singh, and Vision/Vajiram precision).
Produce a VISUALLY RICH, interactive chapter-wise & topic-wise UPSC Theory Atlas JSON covering Prelims + Mains dimensions, exact Articles/Acts/Dates/Reports, structured Comparison Tables, Visual Flow Steps, Active-Recall Flashcards, and Prelims Traps.
Output ONLY valid JSON.`;

  const userPrompt = `Exam: ${examCfg.name}
Subject ID: ${subject.id}
Subject Name: ${subject.name}
${sylSnippet ? `\nOFFICIAL SYLLABUS EXCERPT:\n${sylSnippet}\n` : ''}
Topics (ALL must be included with EXACT topicId):
${topicList}

Return JSON with this exact schema:
{
  "examId": "${examCfg.id}",
  "subjectId": "${subject.id}",
  "subjectName": "${subject.name}",
  "subjectNameHi": "${subject.nameHi}",
  "overview": "3-sentence strategic weightage & trend overview for UPSC Prelims + Mains",
  "chaptersCount": ${subject.topics.length},
  "topics": [
    {
      "topicId": "<exact id>",
      "title": "<topic title>",
      "titleHi": "<hindi title>",
      "weightage": "High | Very High | Medium",
      "readMinutes": 12,
      "summary": "Crisp 4-5 sentence conceptual anchor explaining the core framework and why UPSC loves testing it.",
      "keyPoints": ["8 to 10 high-yield factual & conceptual points with exact Articles/Committees/Years/Examples"],
      "formulasOrRules": ["Key constitutional tests, economic formulas, geographic rules, scientific principles, or CSAT shortcuts"],
      "landmarkFacts": ["5 to 7 landmark judgments, reports, acts, species, sites, or PYQ-recurring facts"],
      "commonTraps": ["4 tricky Prelims elimination traps (extreme words, swapped bodies, inverted trends, wrong dates)"],
      "comparisonTable": {
        "title": "Quick Contrast Table",
        "headers": ["Dimension", "Concept A", "Concept B"],
        "rows": [["...", "...", "..."], ["...", "...", "..."], ["...", "...", "..."]]
      },
      "visualFlow": ["Step 1: ...", "Step 2: ...", "Step 3: ...", "Step 4: ..."],
      "mainsAngle": "1 concise GS paper linkage + analytical Mains question angle (keywords + way forward)",
      "flashcards": [
        { "front": "Active-recall question 1?", "back": "Crisp exact answer" },
        { "front": "Active-recall question 2?", "back": "Crisp exact answer" },
        { "front": "Active-recall question 3?", "back": "Crisp exact answer" }
      ],
      "diagramPrompt": "Short vivid prompt for Code-to-Diagram Studio to visualize this chapter"
    }
  ]
}`;

  const raw = await callGPT(
    [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ],
    { maxTokens: 10000, retries: 3, timeoutMs: 140000 }
  );
  return extractJSON(raw);
}

async function main() {
  const examIds = process.argv.slice(2);
  const targets = examIds.length ? examIds : ['upsc-prelims-gs1', 'upsc-csat'];

  for (const examId of targets) {
    const cfg = loadExamConfig(examId);
    const outDir = getTheoryDir(examId);
    fs.mkdirSync(outDir, { recursive: true });
    const subjects = cfg.sections.flatMap((s) => s.subjects);
    console.log(`[UPSC Theory] Building interactive Theory Atlas for ${examId} (${subjects.length} subjects)...`);

    await runPool(subjects, 5, async (sub) => {
      const fp = path.join(outDir, `${sub.id}.json`);
      if (fs.existsSync(fp)) {
        const ex = JSON.parse(fs.readFileSync(fp, 'utf8'));
        if ((ex.topics || []).length === sub.topics.length && ex.topics[0]?.flashcards?.length) {
          console.log(`  [skip] ${sub.id} already rich & complete`);
          return;
        }
      }
      const t0 = Date.now();
      try {
        const data = await generateRichSubjectTheory(cfg, sub);
        const mapped = {
          examId: cfg.id,
          subjectId: sub.id,
          subjectName: sub.name,
          subjectNameHi: sub.nameHi,
          overview: data.overview || '',
          generatedAt: new Date().toISOString(),
          topics: sub.topics.map((t) => {
            const f = (data.topics || []).find((x) => x.topicId === t.id) || {};
            return {
              topicId: t.id,
              title: f.title || t.name,
              titleHi: f.titleHi || t.nameHi,
              weightage: f.weightage || 'High',
              readMinutes: f.readMinutes || 10,
              summary: f.summary || '',
              keyPoints: Array.isArray(f.keyPoints) ? f.keyPoints : [],
              formulasOrRules: Array.isArray(f.formulasOrRules) ? f.formulasOrRules : [],
              landmarkFacts: Array.isArray(f.landmarkFacts) ? f.landmarkFacts : [],
              commonTraps: Array.isArray(f.commonTraps) ? f.commonTraps : [],
              comparisonTable: f.comparisonTable || null,
              visualFlow: Array.isArray(f.visualFlow) ? f.visualFlow : [],
              mainsAngle: f.mainsAngle || '',
              flashcards: Array.isArray(f.flashcards) ? f.flashcards : [],
              diagramPrompt: f.diagramPrompt || `${t.name} for UPSC`,
            };
          }),
        };
        fs.writeFileSync(fp, JSON.stringify(mapped, null, 2));
        console.log(`  [done] ${sub.id} -> ${mapped.topics.length} rich chapters (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
      } catch (err) {
        console.error(`  [ERR] ${sub.id}:`, err.message);
      }
    });
  }
  console.log('[UPSC Theory] COMPLETE!');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
