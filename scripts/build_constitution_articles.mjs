import fs from 'node:fs';
import path from 'node:path';
import '../src/env.mjs';
import { callGPT } from '../src/aiClient.mjs';

const OUT_PATH = path.resolve('data/reference/constitution_articles.json');

const PARTS = [
  { part: 'Part I', range: 'Articles 1–4', title: 'The Union and Its Territory', articles: '1, 2, 2A(repealed), 3, 4' },
  { part: 'Part II', range: 'Articles 5–11', title: 'Citizenship', articles: '5, 6, 7, 8, 9, 10, 11' },
  { part: 'Part III', range: 'Articles 12–35', title: 'Fundamental Rights', articles: '12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 21A, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31(repealed), 31A, 31B, 31C, 32, 33, 34, 35' },
  { part: 'Part IV', range: 'Articles 36–51', title: 'Directive Principles of State Policy (DPSP)', articles: '36, 37, 38, 39, 39A, 40, 41, 42, 43, 43A, 43B, 44, 45, 46, 47, 48, 48A, 49, 50, 51' },
  { part: 'Part IVA', range: 'Article 51A', title: 'Fundamental Duties', articles: '51A (all sub-clauses (a) to (k) individually explained)' },
  { part: 'Part V (Ch I–II)', range: 'Articles 52–106', title: 'The Union: Executive & Parliament (Composition/Procedure)', articles: '52–78 (President, VP, PM, CoM, AG) and 79–106 (Parliament, Sessions, Disqualifications, Privileges)' },
  { part: 'Part V (Ch II–V)', range: 'Articles 107–151', title: 'Union Legislative Bills, Ordinances, Judiciary & CAG', articles: '107–122 (Bills, Money Bill, Budget, Procedure), 123 (Ordinance), 124–147 (Supreme Court), 148–151 (CAG)' },
  { part: 'Part VI (Ch I–III)', range: 'Articles 152–213', title: 'The States: Executive, Legislature & Governor Ordinance', articles: '152–167 (Governor, CM, CoM, Advocate General), 168–212 (State Legislature, Bills, Budget), 213 (Ordinance)' },
  { part: 'Part VI (Ch V–VI) & VIII', range: 'Articles 214–242', title: 'High Courts, Subordinate Courts & Union Territories', articles: '214–231 (High Courts), 233–237 (Subordinate Courts), 239, 239A, 239AA, 239AB, 239B, 240, 241' },
  { part: 'Part IX, IXA, IXB & X', range: 'Articles 243–244A', title: 'Panchayats, Municipalities, Cooperatives & Tribal Areas', articles: '243–243O (Panchayats), 243P–243ZG (Municipalities), 243ZH–243ZT (Cooperatives), 244, 244A' },
  { part: 'Part XI', range: 'Articles 245–263', title: 'Relations between the Union and the States', articles: '245, 246, 246A, 247, 248, 249, 250, 251, 252, 253, 254, 255, 256, 257, 258, 258A, 260, 261, 262, 263' },
  { part: 'Part XII', range: 'Articles 264–300A', title: 'Finance, Property, Contracts, Suits & Right to Property', articles: '264–290A (Consolidated/Contingency Fund, GST, 269A, 275, 279A, 280, 281, 282), 292–293 (Borrowing), 294–300, 300A' },
  { part: 'Part XIII & XIV & XIVA', range: 'Articles 301–323B', title: 'Trade & Commerce, Services, UPSC & Tribunals', articles: '301–307 (Trade), 308–314 (Services, 311, 312), 315–323 (PSC/UPSC), 323A–323B (Tribunals)' },
  { part: 'Part XV & XVI', range: 'Articles 324–342A', title: 'Elections & Special Provisions for Certain Classes', articles: '324–329 (ECI, Adult Suffrage), 330–342A (SC/ST/OBC Reservation, 338, 338A, 338B, 340, 342, 342A)' },
  { part: 'Part XVII & XVIII', range: 'Articles 343–360', title: 'Official Languages & Emergency Provisions', articles: '343–351 (Official Languages, SC/HC language, 350A–B), 352, 353, 354, 355, 356, 357, 358, 359, 360' },
  { part: 'Part XIX–XXII', range: 'Articles 361–395', title: 'Miscellaneous, Amendment, Transitional & Short Title', articles: '361–367 (Immunity, Definitions), 368 (Amendment), 369–371J (Special States!), 372–395 (Commencement & Repeals)' },
];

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
    throw new Error('JSON parse failed');
  }
}

async function generatePart(p) {
  const sys = `You are a Constitutional Law Professor & UPSC Polity authority (Laxmikanth + Bare Act precision).
Return strictly valid JSON describing EVERY article in the requested Part/Range with exact clauses and sub-clauses.`;

  const usr = `Generate complete, accurate Bare-Act style entries for:
**${p.part}: ${p.title} (${p.range})**
Must include ALL articles: ${p.articles}.
Do NOT skip articles! Include exact clauses (e.g. (1), (2), (3)) and sub-clauses (e.g. (a), (b), (c)) especially for Fundamental Rights, DPSP, Art. 51A, Executive, Parliament, Bills, Judiciary, Federalism, Finance, Services, Elections, Emergency, 368, 371A–J.

JSON schema:
{
  "part": "${p.part}",
  "range": "${p.range}",
  "title": "${p.title}",
  "articles": [
    {
      "art": "Article 19",
      "title": "Protection of certain rights regarding freedom of speech, etc.",
      "summary": "Crisp 1–2 line core meaning",
      "clauses": [
        "19(1)(a): Freedom of speech and expression",
        "19(1)(b): Assemble peaceably and without arms",
        "..."
      ],
      "amendedBy": "e.g., 1st Amend (1951), 44th Amend (1978) (or empty string)",
      "landmarkCase": "e.g., Shreya Singhal v. Union of India (2015) (or empty string)",
      "trap": "Sharpest UPSC Prelims trap on this article (optional concise line)"
    }
  ]
}
Keep each clause line crisp, legally accurate, and concise. Output ONLY valid JSON.`;

  const raw = await callGPT(
    [
      { role: 'system', content: sys },
      { role: 'user', content: usr },
    ],
    { maxTokens: 12000, retries: 3, timeoutMs: 160000 }
  );
  const data = extractJSON(raw);
  if (!Array.isArray(data.articles) || !data.articles.length) {
    throw new Error(`Empty articles array for ${p.part}`);
  }
  return data;
}

async function main() {
  fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
  let existing = [];
  if (fs.existsSync(OUT_PATH)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(OUT_PATH, 'utf8'));
      existing = parsed.parts || [];
    } catch {
      existing = [];
    }
  }
  const doneKeys = new Set(existing.map((x) => `${x.part}|${x.range}`));
  const pending = PARTS.filter((p) => !doneKeys.has(`${p.part}|${p.range}`));

  console.log(`[Constitution] ${existing.length}/${PARTS.length} parts already built; generating ${pending.length} remaining in batches of 4...`);

  const batchSize = 4;
  for (let i = 0; i < pending.length; i += batchSize) {
    const chunk = pending.slice(i, i + batchSize);
    const results = await Promise.all(
      chunk.map(async (p) => {
        try {
          const res = await generatePart(p);
          console.log(`  ✓ ${p.part} (${p.range}): ${res.articles.length} articles`);
          return res;
        } catch (err) {
          console.error(`  ✕ ${p.part}: ${err.message}`);
          return null;
        }
      })
    );
    for (const r of results) {
      if (r) existing.push(r);
    }
    const ordered = PARTS.map((p) => existing.find((x) => x.part === p.part && x.range === p.range)).filter(Boolean);
    const totalArticles = ordered.reduce((acc, x) => acc + (x.articles?.length || 0), 0);
    fs.writeFileSync(OUT_PATH, JSON.stringify({ totalParts: ordered.length, totalArticles, updatedAt: new Date().toISOString(), parts: ordered }, null, 2));
    console.log(`[Constitution] Saved progress: ${ordered.length}/${PARTS.length} parts, ${totalArticles} articles.`);
  }
  console.log('[Constitution] Done!');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
