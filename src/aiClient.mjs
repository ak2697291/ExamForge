import './env.mjs';

const ENDPOINT = process.env.AZURE_OPENAI_ENDPOINT;
const API_KEY = process.env.AZURE_OPENAI_API_KEY;
const MAX_TOKENS = Number(process.env.AZURE_OPENAI_MAX_TOKENS || 10000);

export function isAIConfigured() {
  return Boolean(ENDPOINT && API_KEY);
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function extractJSON(raw) {
  if (!raw || typeof raw !== 'string') throw new Error('Empty AI response');
  let cleaned = raw.trim();
  // Strip ```json ... ``` fences if present
  const fenceMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch) cleaned = fenceMatch[1].trim();

  // Try direct parse first
  try {
    return JSON.parse(cleaned);
  } catch {
    // Fallback: locate outermost { ... } or [ ... ]
    const firstObj = cleaned.indexOf('{');
    const firstArr = cleaned.indexOf('[');
    let start = -1;
    let end = -1;
    if (firstObj !== -1 && (firstArr === -1 || firstObj < firstArr)) {
      start = firstObj;
      end = cleaned.lastIndexOf('}');
    } else if (firstArr !== -1) {
      start = firstArr;
      end = cleaned.lastIndexOf(']');
    }
    if (start !== -1 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1));
    }
    throw new Error(`Failed to parse JSON from AI output: ${cleaned.slice(0, 300)}`);
  }
}

export async function callGPT(messages, { maxTokens = MAX_TOKENS, retries = 4, timeoutMs = 120000 } = {}) {
  if (!isAIConfigured()) {
    throw new Error('Azure OpenAI credentials are not configured in .env');
  }

  let lastErr;
  for (let attempt = 1; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'api-key': API_KEY,
        },
        body: JSON.stringify({
          messages,
          max_completion_tokens: maxTokens,
        }),
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (!res.ok) {
        const body = await res.text().catch(() => '');
        const retryable = res.status === 429 || res.status >= 500;
        lastErr = new Error(`Azure OpenAI HTTP ${res.status}: ${body.slice(0, 300)}`);
        if (retryable && attempt < retries) {
          await sleep(1500 * attempt * attempt);
          continue;
        }
        throw lastErr;
      }

      const data = await res.json();
      const content = data?.choices?.[0]?.message?.content;
      if (!content) {
        lastErr = new Error(`Empty choices content: ${JSON.stringify(data).slice(0, 200)}`);
        if (attempt < retries) {
          await sleep(1500 * attempt);
          continue;
        }
        throw lastErr;
      }
      return content;
    } catch (err) {
      clearTimeout(timer);
      lastErr = err;
      if (attempt < retries) {
        await sleep(1500 * attempt * attempt);
        continue;
      }
    }
  }
  throw lastErr;
}

export async function generateTheoryForSubject(examCfg, subject) {
  const topicList = subject.topics
    .map((t, i) => `${i + 1}. id="${t.id}" | EN: ${t.name} | HI: ${t.nameHi}`)
    .join('\n');

  const systemPrompt = `You are a senior Indian academic professor & UPESSC UP TGT/PGT exam paper setter.
Create a crisp, authoritative, 100% factually accurate structured revision & theory reference JSON for the given subject and every listed topic.
Output ONLY valid JSON (no markdown commentary outside JSON).`;

  const userPrompt = `Exam: ${examCfg.name} (${examCfg.advtReference})
Subject ID: ${subject.id}
Subject Name: ${subject.name} (${subject.nameHi})

Topics to cover (ALL must be included with exact topicId):
${topicList}

Return JSON with this exact schema:
{
  "examId": "${examCfg.id}",
  "subjectId": "${subject.id}",
  "subjectName": "${subject.name}",
  "subjectNameHi": "${subject.nameHi}",
  "overview": "2-3 sentence high-yield overview of how this subject is tested in UPESSC 2026 revised pattern",
  "topics": [
    {
      "topicId": "<exact id from list>",
      "title": "<topic name EN>",
      "titleHi": "<topic name HI>",
      "summary": "Concise conceptual summary (3-5 sentences)",
      "keyPoints": ["6 to 10 high-yield factual/conceptual bullet points with exact statutory sections, years, economists, rules, or definitions"],
      "formulasOrRules": ["Key formulas, journal entry rules, ratios, equations, or legal criteria (empty array if purely qualitative)"],
      "landmarkFacts": ["Important acts, landmark legal cases, committees, years, or comparisons frequently tested in UP TGT/PGT"],
      "commonTraps": ["3-4 common misconceptions or negative-marking traps examiners exploit in +3/-1 analytical MCQs"]
    }
  ]
}`;

  const raw = await callGPT(
    [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ],
    { maxTokens: 9500 }
  );
  return extractJSON(raw);
}

export async function generateQuestionsBatch({
  examCfg,
  section,
  subject,
  topic,
  count = 15,
  theoryContext = null,
  existingStems = [],
  difficultyMix = { easy: 4, medium: 7, hard: 4 },
  sourceTag = 'ai_bank',
}) {
  const theorySnippet = theoryContext
    ? `SAVED THEORY REFERENCE FOR THIS TOPIC:
Summary: ${theoryContext.summary || ''}
Key Points: ${(theoryContext.keyPoints || []).join(' | ')}
Formulas/Rules: ${(theoryContext.formulasOrRules || []).join(' | ')}
Landmark Facts: ${(theoryContext.landmarkFacts || []).join(' | ')}
Common Exam Traps: ${(theoryContext.commonTraps || []).join(' | ')}`
    : 'Use authoritative Indian university/NCERT/ICAI/UPESSC standard syllabus facts.';

  const avoidSnippet =
    existingStems.length > 0
      ? `\nDO NOT repeat or closely paraphrase any of these already-existing question stems:\n${existingStems
          .slice(0, 35)
          .map((s, i) => `${i + 1}. ${s.slice(0, 140)}`)
          .join('\n')}`
      : '';

  const systemPrompt = `You are an elite UPESSC UP TGT Commerce 2026 examination paper setter.
You MUST craft 100% factually & mathematically UNAMBIGUOUS, high-rigor bilingual (English + Hindi) MCQs matching the latest UPESSC 2026 revised analytical pattern (+3 correct, -1 incorrect).

STRICT ACCURACY & QUALITY RULES:
1. ONLY include questions where there is ONE indisputable, textbook-verified correct answer among A, B, C, D. Double-check every calculation, statutory section, year, journal entry, economic law, and statistical formula BEFORE finalizing.
2. Balance question types across the batch:
   - "conceptual": Direct high-precision conceptual / "NOT correct" elimination questions
   - "multi_statement": Analytical "Consider the following statements I, II, III..." questions (very prominent in UPESSC Dec 2026 paper!)
   - "numerical_case": Short calculation / practical scenario / journal entry / ratio / statistics / depreciation / elasticity problems (make numbers clean and verify exact arithmetic!)
   - "match_classification": Classification, pairing, sequence, or assertion-reason style MCQs
3. Every question MUST have crisp, natural English AND accurate Hindi (Devanagari) for the question and all 4 options (A, B, C, D).
4. Vary the correct option fairly across A, B, C, and D (never bias toward A or B).
5. Include a concise, crystal-clear explanation proving WHY the correct option is right and why key distractors are wrong.
6. Output ONLY valid JSON.`;

  const gs26StyleGuide =
    examCfg.id === 'up-tgt-gs-2026'
      ? `\nREAL UP TGT DEC 2026 PART-I GK STYLE CALIBRATION:
- Write CRISP, direct, high-precision 1–2 sentence questions exactly like the actual UPESSC Dec 2026 Part-I GK paper (avoid overly long essay stems).
- For National Income numericals, give clean round numbers (GDPmp, Depreciation, Net Indirect Taxes, NFIA, Population) so Per Capita Income / NNPfc works out to an EXACT clean rupee figure, and double-check all arithmetic step-by-step!
- For Biology/Health, Higher Ed (UGC/CEC/NAAC/INFLIBNET/SWAYAM/ARPIT/NEP 2020), Govt Apps (Meghdoot/Damini/UMANG/VLTD/DigiLocker), ICT modes (Simplex/Half-duplex/Full-duplex), Orbits (LEO/MEO/GEO/HEO), Defence platforms, Geography, and History/Acts, ONLY use 100% indisputable, textbook/official facts (NEVER invent fictional appointments, fake IPOs, or speculative unverified news!).`
      : '';

  const upscStyleGuide =
    examCfg.id === 'upsc-prelims-gs1'
      ? `\nREAL UPSC CSE PRELIMS GS-1 STYLE (2023–2026):
- Heavily use modern UPSC analytical formats:
  • "How many of the above statements are correct?" (Only one / Only two / All three / None)
  • "Statement-I / Statement-II" (both correct & II explains I / both correct & II does not explain I / I correct II incorrect / I incorrect II correct)
  • "How many of the above pairs are correctly matched?"
  • Conceptual nuance, institutional powers, exceptions, species habitats, economic mechanisms, and geographic linkages.
- Note: For UPSC Prelims GS-1, keep questionHi concise/equivalent (English is primary).`
      : examCfg.id === 'upsc-csat'
        ? `\nREAL UPSC CSE PRELIMS CSAT (PAPER II) STYLE:
- For Reading Comprehension topics, include a crisp, realistic 90–140 word analytical passage INSIDE questionEn followed by a logical inference/assumption/crux/corollary question.
- For Quantitative Aptitude topics, verify EVERY arithmetic, divisibility, remainder, P&C, probability, or percentage calculation step-by-step so the answer is 100% mathematically indisputable!
- For Logical Reasoning topics, include crisp syllogisms, data sufficiency, seating, directions, clocks, or calendars with exact verified logic.`
        : '';

  const userPrompt = `Generate exactly ${count} UNIQUE, verified bilingual MCQs for:
- Exam: ${examCfg.name} (${examCfg.advtReference})
- Section: ${section.name}
- Subject: ${subject.name} (${subject.nameHi})
- Topic: ${topic.name} (${topic.nameHi}) [topicId="${topic.id}"]
- Target Difficulty Mix: ~${difficultyMix.easy} easy, ~${difficultyMix.medium} medium, ~${difficultyMix.hard} hard
${gs26StyleGuide}${upscStyleGuide}

${theorySnippet}
${avoidSnippet}

Return ONLY a JSON object with this exact schema:
{
  "questions": [
    {
      "questionEn": "Full English question text (include numbered statements I, II, III if multi_statement)",
      "questionHi": "Accurate Hindi (Devanagari) translation of the question",
      "optionsEn": { "A": "...", "B": "...", "C": "...", "D": "..." },
      "optionsHi": { "A": "...", "B": "...", "C": "...", "D": "..." },
      "correctOption": "A",
      "explanationEn": "Clear step-by-step justification (with calculation if numerical)",
      "explanationHi": "संक्षिप्त हिंदी व्याख्या",
      "difficulty": "easy | medium | hard",
      "questionType": "conceptual | multi_statement | numerical_case | match_classification",
      "subtopicTag": "specific 2-4 word micro-concept tested"
    }
  ]
}`;

  const raw = await callGPT(
    [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ],
    { maxTokens: 9800 }
  );

  const parsed = extractJSON(raw);
  const items = Array.isArray(parsed) ? parsed : parsed.questions || [];

  return items
    .filter((q) => isValidQuestionShape(q))
    .map((q) => ({
      examId: examCfg.id,
      sectionId: section.id,
      subjectId: subject.id,
      topicId: topic.id,
      questionEn: q.questionEn.trim(),
      questionHi: (q.questionHi || q.questionEn).trim(),
      optionsEn: {
        A: String(q.optionsEn.A).trim(),
        B: String(q.optionsEn.B).trim(),
        C: String(q.optionsEn.C).trim(),
        D: String(q.optionsEn.D).trim(),
      },
      optionsHi: {
        A: String(q.optionsHi?.A ?? q.optionsEn.A).trim(),
        B: String(q.optionsHi?.B ?? q.optionsEn.B).trim(),
        C: String(q.optionsHi?.C ?? q.optionsEn.C).trim(),
        D: String(q.optionsHi?.D ?? q.optionsEn.D).trim(),
      },
      correctOption: String(q.correctOption).trim().toUpperCase(),
      explanationEn: String(q.explanationEn || '').trim(),
      explanationHi: String(q.explanationHi || '').trim(),
      difficulty: ['easy', 'medium', 'hard'].includes(q.difficulty) ? q.difficulty : 'medium',
      questionType: ['conceptual', 'multi_statement', 'numerical_case', 'match_classification'].includes(
        q.questionType
      )
        ? q.questionType
        : 'conceptual',
      subtopicTag: String(q.subtopicTag || topic.name).trim().slice(0, 80),
      source: sourceTag,
      verified: false,
      confidenceScore: 0,
    }));
}

export function isValidQuestionShape(q) {
  if (!q || typeof q !== 'object') return false;
  if (!q.questionEn || typeof q.questionEn !== 'string' || q.questionEn.trim().length < 15) return false;
  if (!q.optionsEn || typeof q.optionsEn !== 'object') return false;
  for (const key of ['A', 'B', 'C', 'D']) {
    if (!q.optionsEn[key] || String(q.optionsEn[key]).trim().length === 0) return false;
  }
  const ans = String(q.correctOption || '').trim().toUpperCase();
  if (!['A', 'B', 'C', 'D'].includes(ans)) return false;
  // Ensure all 4 English options are distinct
  const normOpts = ['A', 'B', 'C', 'D'].map((k) => String(q.optionsEn[k]).trim().toLowerCase());
  if (new Set(normOpts).size < 4) return false;
  return true;
}

/**
 * Independent Blind Verification Pass:
 * Sends ONLY the question and 4 options (NO claimed answer key) to GPT-5.
 * A question passes ONLY when the blind solver independently gets the exact same option
 * with "high" confidence and flags no ambiguity/error.
 */
export async function verifyQuestionsBatch(questions) {
  if (!questions.length) return [];

  const payload = questions.map((q, idx) => ({
    idx,
    q: q.questionEn,
    A: q.optionsEn.A,
    B: q.optionsEn.B,
    C: q.optionsEn.C,
    D: q.optionsEn.D,
  }));

  const systemPrompt = `You are a strict, independent exam answer-key auditor for UPESSC UP TGT Commerce & GS.
Solve each MCQ independently from first principles (perform all math step-by-step mentally before choosing).
You are NOT given the original key. Flag ANY ambiguity, outdated/wrong law, calculation flaw, or multiple valid answers in "issue".
Set confidence to "high" ONLY if you are 99%+ certain of a single unambiguous correct option.
Output ONLY valid JSON.`;

  const userPrompt = `Independently solve and audit these ${payload.length} MCQs:
${JSON.stringify(payload)}

Return JSON:
{
  "verdicts": [
    { "idx": 0, "answer": "A", "confidence": "high | medium | low", "issue": "" }
  ]
}`;

  const raw = await callGPT(
    [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ],
    { maxTokens: 6000 }
  );

  const parsed = extractJSON(raw);
  const verdicts = Array.isArray(parsed) ? parsed : parsed.verdicts || [];
  const verdictMap = new Map(verdicts.map((v) => [Number(v.idx), v]));

  return questions.map((q, idx) => {
    const v = verdictMap.get(idx);
    if (!v) return { question: q, passed: false, reason: 'missing_verdict' };
    const solved = String(v.answer || '').trim().toUpperCase();
    const conf = String(v.confidence || '').trim().toLowerCase();
    const issue = String(v.issue || '').trim();
    const matches = solved === q.correctOption;
    const passed = matches && conf === 'high' && issue.length === 0;
    return {
      question: {
        ...q,
        verified: passed,
        confidenceScore: passed ? 0.99 : matches && conf === 'medium' ? 0.7 : 0.2,
      },
      passed,
      reason: passed
        ? 'verified'
        : !matches
          ? `mismatch(key=${q.correctOption},solved=${solved})`
          : issue
            ? `issue:${issue.slice(0, 80)}`
            : `low_conf(${conf})`,
    };
  });
}
