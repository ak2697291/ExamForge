import { callGPT, isAIConfigured } from './aiClient.mjs';
import { loadTheoryForExam } from './configLoader.mjs';
import { generateVisualDiagram } from './diagramEngine.mjs';

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

function decodeXml(str) {
  return String(str || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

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
    throw new Error('Could not parse JSON from AI response');
  }
}

/**
 * Live Web Search (DuckDuckGo Lite primary + Bing RSS fallback — zero API keys needed!)
 */
export async function searchWebDuckDuckGo(query, maxResults = 6) {
  // 1. Primary: DuckDuckGo Lite HTML (crisp, highly relevant exact-match results)
  try {
    const url = `https://lite.duckduckgo.com/lite/?q=${encodeURIComponent(query)}`;
    const res = await fetch(url, {
      headers: { 'User-Agent': UA, Accept: 'text/html' },
      signal: AbortSignal.timeout(9000),
    });
    if (res.ok) {
      const html = await res.text();
      const results = [];
      const links = [...html.matchAll(/<a[^>]*class=['"]result-link['"][^>]*href=['"]([^'"]+)['"][^>]*>([\s\S]*?)<\/a>/gi)];
      const snips = [...html.matchAll(/<td[^>]*class=['"]result-snippet['"][^>]*>([\s\S]*?)<\/td>/gi)];
      for (let i = 0; i < links.length && results.length < maxResults; i++) {
        let href = decodeXml(links[i][1]);
        const uddg = href.match(/uddg=([^&]+)/);
        if (uddg) {
          try {
            href = decodeURIComponent(uddg[1]);
          } catch {
            // keep original
          }
        }
        const title = decodeXml(links[i][2]);
        const snippet = snips[i] ? decodeXml(snips[i][1]).slice(0, 280) : '';
        if (title && /^https?:\/\//i.test(href)) {
          results.push({ title, url: href, snippet, source: 'web' });
        }
      }
      if (results.length) return results;
    }
  } catch {
    // try fallback
  }

  // 2. Fallback: Bing RSS
  try {
    const bingUrl = `https://www.bing.com/search?format=rss&q=${encodeURIComponent(query)}`;
    const res = await fetch(bingUrl, {
      headers: { 'User-Agent': UA, Accept: 'application/rss+xml, application/xml, text/xml' },
      signal: AbortSignal.timeout(9000),
    });
    if (!res.ok) return [];
    const xml = await res.text();
    const items = xml.match(/<item>[\s\S]*?<\/item>/gi) || [];
    const results = [];
    for (const itemXml of items) {
      if (results.length >= maxResults) break;
      const t = itemXml.match(/<title>([\s\S]*?)<\/title>/i);
      const l = itemXml.match(/<link>([\s\S]*?)<\/link>/i);
      const d = itemXml.match(/<description>([\s\S]*?)<\/description>/i);
      if (!t || !l) continue;
      const href = decodeXml(l[1]);
      const title = decodeXml(t[1]);
      const snippet = d ? decodeXml(d[1]).slice(0, 280) : '';
      if (title && /^https?:\/\//i.test(href)) {
        results.push({ title, url: href, snippet, source: 'web' });
      }
    }
    return results;
  } catch {
    return [];
  }
}

/**
 * Live Wikipedia Search + REST Summary fetcher
 */
export async function searchWikipedia(query, maxResults = 4) {
  try {
    const searchUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&format=json&srlimit=${maxResults}`;
    const res = await fetch(searchUrl, {
      headers: { 'User-Agent': UA },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return [];
    const data = await res.json();
    const hits = data?.query?.search || [];
    const articles = await Promise.all(
      hits.slice(0, maxResults).map(async (hit) => {
        const title = hit.title;
        try {
          const sumRes = await fetch(
            `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/\s+/g, '_'))}`,
            { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(6000) }
          );
          if (sumRes.ok) {
            const sum = await sumRes.json();
            return {
              title: sum.title || title,
              url: sum.content_urls?.desktop?.page || `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/\s+/g, '_'))}`,
              extract: (sum.extract || decodeXml(hit.snippet)).slice(0, 900),
              description: sum.description || '',
              source: 'wikipedia',
            };
          }
        } catch {
          // fallback to search snippet
        }
        return {
          title,
          url: `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/\s+/g, '_'))}`,
          extract: decodeXml(hit.snippet),
          description: '',
          source: 'wikipedia',
        };
      })
    );
    return articles;
  } catch {
    return [];
  }
}

/**
 * Live Google News RSS fetcher (India edition search + Top Stories fallback)
 */
export async function searchGoogleNews(query, maxResults = 10) {
  const cleanQ = (query || 'India policy economy').trim();
  const urls = [
    `https://news.google.com/rss/search?q=${encodeURIComponent(cleanQ)}&hl=en-IN&gl=IN&ceid=IN:en`,
    `https://news.google.com/rss?hl=en-IN&gl=IN&ceid=IN:en`,
  ];
  for (const url of urls) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': UA, Accept: 'application/rss+xml, application/xml, text/xml' },
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) continue;
      const xml = await res.text();
      const items = [];
      const matches = xml.match(/<item>[\s\S]*?<\/item>/gi) || [];
      for (const itemXml of matches) {
        if (items.length >= maxResults) break;
        const tMatch = itemXml.match(/<title>([\s\S]*?)<\/title>/i);
        const lMatch = itemXml.match(/<link>([\s\S]*?)<\/link>/i);
        const dMatch = itemXml.match(/<pubDate>([\s\S]*?)<\/pubDate>/i);
        const sMatch = itemXml.match(/<source[^>]*>([\s\S]*?)<\/source>/i);
        const descMatch = itemXml.match(/<description>([\s\S]*?)<\/description>/i);
        if (!tMatch || !lMatch) continue;
        items.push({
          title: decodeXml(tMatch[1]),
          url: decodeXml(lMatch[1]),
          pubDate: dMatch ? decodeXml(dMatch[1]) : '',
          publisher: sMatch ? decodeXml(sMatch[1]) : 'Google News',
          snippet: descMatch ? decodeXml(descMatch[1]).slice(0, 320) : '',
          source: 'google_news',
        });
      }
      if (items.length) return items;
    } catch {
      // try next URL
    }
  }
  return [];
}

/**
 * Searches our local saved Theory Library (both UPSC and UP TGT) to ground answers in ExamForge syllabus notes!
 */
export function searchLocalSyllabus(query, track = 'upsc', maxHits = 4) {
  const examIds = track === 'upsc' ? ['upsc-prelims-gs1', 'upsc-csat'] : ['up-tgt-commerce', 'up-tgt-gs-2026'];
  const terms = String(query || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 3 && !['what', 'which', 'explain', 'about', 'with', 'from', 'that', 'this', 'does', 'how', 'when', 'where', 'upsc', 'prelims', 'mains'].includes(w));
  if (!terms.length) return [];

  const scored = [];
  for (const examId of examIds) {
    const theoryMap = loadTheoryForExam(examId);
    for (const sub of Object.values(theoryMap)) {
      for (const topic of sub.topics || []) {
        const hay = `${sub.subjectName} ${topic.title} ${topic.summary || ''} ${(topic.keyPoints || []).join(' ')}`.toLowerCase();
        let score = 0;
        for (const t of terms) {
          if (hay.includes(t)) score += topic.title?.toLowerCase().includes(t) ? 4 : 1;
        }
        if (score > 0) {
          scored.push({
            examId,
            subjectId: sub.subjectId,
            subjectName: sub.subjectName,
            topicId: topic.topicId,
            title: topic.title,
            summary: (topic.summary || '').slice(0, 420),
            keyPoints: (topic.keyPoints || []).slice(0, 4),
            score,
          });
        }
      }
    }
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, maxHits);
}

/**
 * Multi-Agent ExamForge AI Orchestrator:
 * Runs specialized agents in parallel (Planner -> Web + Wikipedia + Google News + Local Syllabus + Visual Diagram -> Synthesizer)
 * Supports text + screenshot/image analysis via GPT-5 Vision!
 */
export async function runMultiAgentAssistant({
  question = '',
  history = [],
  imageDataUrl = null,
  track = 'upsc',
  includeWeb = true,
  includeWiki = true,
  includeNews = true,
  generateDiagram = false,
}) {
  if (!isAIConfigured()) {
    throw new Error('Azure OpenAI GPT-5 credentials are not configured on this server.');
  }

  const startedAt = Date.now();
  const agentTrace = [];

  const explicitDiagramIntent = /\b(diagram|flowchart|flow\s*chart|mind\s*map|cycle|chart|visual(?:ly|ize|isation|ization)?|draw|sketch|illustrate|concept\s*map|infographic|comparison\s*matrix|hierarchy|timeline|architecture)\b/i.test(question);

  // AGENT 1: Planner & Query Decomposer (sees image too if attached!)
  const tPlan = Date.now();
  let plan = {
    searchQuery: question.slice(0, 120),
    wikiQuery: question.slice(0, 80),
    newsQuery: question.slice(0, 80),
    needsDiagram: Boolean(generateDiagram || explicitDiagramIntent),
    diagramTopic: question.slice(0, 90),
    diagramStyle: 'auto',
    examFocus: track === 'upsc' ? 'UPSC CSE Prelims & Mains' : 'UP TGT Commerce & GS',
    intent: 'concept_explanation',
  };

  try {
    const plannerUserContent = imageDataUrl
      ? [
          {
            type: 'text',
            text: `User question (with attached image/screenshot): "${question || 'Analyze this image/screenshot in detail for exam preparation.'}"
Track: ${track.toUpperCase()}
Extract the core topic/question from the text + image and return ONLY JSON:
{"searchQuery":"concise web search query","wikiQuery":"concise Wikipedia topic title","newsQuery":"concise recent news query","examFocus":"Prelims/Mains GS paper tag","intent":"concept|pyq_solve|image_analysis|current_affairs|mains_answer","shouldDrawDiagram":false,"diagramTopic":"clean diagram title","diagramStyle":"hub_spoke|flowchart|comparison|timeline|hierarchy|cycle"}`,
          },
          { type: 'image_url', image_url: { url: imageDataUrl } },
        ]
      : `User question: "${question}"
Track: ${track.toUpperCase()}
Return ONLY JSON:
{"searchQuery":"concise web search query (<=8 words)","wikiQuery":"best Wikipedia article title","newsQuery":"concise India news query","examFocus":"Prelims/Mains GS paper tag","intent":"concept|pyq_solve|current_affairs|mains_answer","shouldDrawDiagram":true,"diagramTopic":"clean diagram title","diagramStyle":"hub_spoke|flowchart|comparison|timeline|hierarchy|cycle"}`;

    const rawPlan = await callGPT(
      [
        { role: 'system', content: 'You are the Query Planner Agent for ExamForge AI. Output strictly JSON.' },
        { role: 'user', content: plannerUserContent },
      ],
      { maxTokens: 450, retries: 2, timeoutMs: 30000 }
    );
    const parsed = extractJSON(rawPlan);
    plan = {
      ...plan,
      searchQuery: parsed.searchQuery || plan.searchQuery,
      wikiQuery: parsed.wikiQuery || plan.wikiQuery,
      newsQuery: parsed.newsQuery || plan.newsQuery,
      examFocus: parsed.examFocus || plan.examFocus,
      intent: parsed.intent || plan.intent,
      diagramTopic: parsed.diagramTopic || plan.diagramTopic,
      diagramStyle: parsed.diagramStyle || 'auto',
      needsDiagram: Boolean(generateDiagram || explicitDiagramIntent),
    };
  } catch {
    // Graceful fallback to direct question queries
  }
  agentTrace.push({
    agent: 'Planner & Vision Router',
    icon: '🧭',
    status: 'done',
    ms: Date.now() - tPlan,
    summary: `Routed as "${plan.intent}" (${plan.examFocus}) • Queries ready`,
  });

  // AGENTS 2, 3, 4, 5: Parallel Live Research Fan-Out!
  const [webRes, wikiRes, newsRes, syllabusHits] = await Promise.all([
    includeWeb && plan.searchQuery
      ? (async () => {
          const t = Date.now();
          const data = await searchWebDuckDuckGo(`${plan.searchQuery} India`, 5);
          agentTrace.push({
            agent: 'Live Web Agent',
            icon: '🌐',
            status: data.length ? 'done' : 'empty',
            ms: Date.now() - t,
            summary: data.length ? `Fetched ${data.length} live web sources` : 'No web results returned',
          });
          return data;
        })()
      : Promise.resolve([]),
    includeWiki && plan.wikiQuery
      ? (async () => {
          const t = Date.now();
          const data = await searchWikipedia(plan.wikiQuery, 3);
          agentTrace.push({
            agent: 'Wikipedia Fact Agent',
            icon: '📚',
            status: data.length ? 'done' : 'empty',
            ms: Date.now() - t,
            summary: data.length ? `Retrieved ${data.length} Wikipedia summaries (${data.map((d) => d.title).join(', ')})` : 'No Wikipedia match',
          });
          return data;
        })()
      : Promise.resolve([]),
    includeNews && plan.newsQuery
      ? (async () => {
          const t = Date.now();
          const data = await searchGoogleNews(plan.newsQuery, 5);
          agentTrace.push({
            agent: 'Google News Agent',
            icon: '📰',
            status: data.length ? 'done' : 'empty',
            ms: Date.now() - t,
            summary: data.length ? `Pulled ${data.length} latest Google News headlines` : 'No recent news hits',
          });
          return data;
        })()
      : Promise.resolve([]),
    (async () => {
      const t = Date.now();
      const hits = searchLocalSyllabus(plan.searchQuery || question, track, 3);
      agentTrace.push({
        agent: 'Syllabus Theory Agent',
        icon: '🗂',
        status: hits.length ? 'done' : 'empty',
        ms: Date.now() - t,
        summary: hits.length ? `Matched ${hits.length} ExamForge chapters (${hits.map((h) => h.title.split(':')[0].slice(0, 26)).join(', ')})` : 'Using general knowledge',
      });
      return hits;
    })(),
  ]);

  // Compile grounded context
  const contextBlocks = [];
  if (syllabusHits.length) {
    contextBlocks.push(
      `EXAMFORGE SAVED SYLLABUS NOTES:\n${syllabusHits
        .map((h) => `- [${h.subjectName} > ${h.title}]: ${h.summary} | Key: ${h.keyPoints.join('; ')}`)
        .join('\n')}`
    );
  }
  if (wikiRes.length) {
    contextBlocks.push(
      `WIKIPEDIA SUMMARIES:\n${wikiRes.map((w) => `- ${w.title} (${w.url}): ${w.extract}`).join('\n')}`
    );
  }
  if (webRes.length) {
    contextBlocks.push(
      `LIVE WEB RESULTS:\n${webRes.map((w) => `- ${w.title} (${w.url}): ${w.snippet}`).join('\n')}`
    );
  }
  if (newsRes.length) {
    contextBlocks.push(
      `GOOGLE NEWS (LIVE):\n${newsRes.map((n) => `- ${n.title} [${n.publisher}, ${n.pubDate}] (${n.url})`).join('\n')}`
    );
  }

  // AGENT 6 (+ optional AGENT 7 Visual Diagram in parallel!): Structured Mentor Synthesizer
  const tSynth = Date.now();
  const recentHistory = (Array.isArray(history) ? history : []).slice(-6).map((m) => ({
    role: m.role === 'assistant' ? 'assistant' : 'user',
    content: String(m.content || '').slice(0, 900),
  }));

  const isUpsc = track === 'upsc';
  const systemPrompt = `You are ExamForge AI — an elite multi-agent ${isUpsc ? 'UPSC Civil Services (Prelims + Mains + CSAT)' : 'UP TGT Commerce & GS'} mentor.
You have been supplied with live Wikipedia summaries, live web results, Google News headlines, and ExamForge syllabus notes.

OUTPUT STRICTLY VALID JSON with this exact schema (so the UI renders rich structured study cards and SPOILER-FREE interactive MCQs):
{
  "title": "Crisp topic heading",
  "examBadge": "${isUpsc ? 'Prelims & Mains GS-II / GS-III / etc.' : 'UP TGT Commerce / GS'}",
  "coreTakeaway": "2–3 crisp sentences giving the direct answer / big-picture takeaway.",
  "keyFacts": [
    { "label": "Short tag (e.g. Art. 52 / Year / Formula)", "value": "Concise high-yield fact" }
  ],
  "sections": [
    {
      "heading": "Clear section heading",
      "badge": "Concept | Prelims | Comparison | Provisions | Formula",
      "summary": "Optional 1-line intro",
      "bullets": ["Crisp scannable bullet points (use **bold** for key terms/Articles/exceptions)"],
      "table": { "headers": ["Col 1", "Col 2"], "rows": [["Cell 1", "Cell 2"]] },
      "callout": { "type": "tip | article | mains", "text": "Optional short highlight" }
    }
  ],
  "examTrap": "Single sharpest misconception or exam trap students get wrong",
  "mainsAngle": {
    "gsPaper": "GS-II (or empty string if pure factual/UP TGT)",
    "arguments": ["2–3 concise analytical points"],
    "wayForward": ["2–3 reforms / policy pointers"],
    "keywords": ["4–5 crisp keywords"],
    "practiceQuestion": "1 short 150-word practice question (or empty string)"
  },
  "mcqs": [
    {
      "question": "High-quality ${isUpsc ? 'UPSC Prelims' : 'UP TGT'} practice MCQ stem (DO NOT include the answer inside question text!)",
      "statements": ["Optional statement 1", "Optional statement 2"],
      "options": { "A": "...", "B": "...", "C": "...", "D": "..." },
      "correctOption": "A",
      "explanation": "Clear explanation shown ONLY after user clicks an option or reveals answer",
      "tag": "Topic tag",
      "difficulty": "easy | medium | hard"
    }
  ]
}

STRICT RULES:
1. If an image/screenshot is attached, carefully transcribe/read it first and solve every question or analyze every visual element accurately.
2. Include 3–6 high-yield keyFacts, 2–5 well-structured sections (include a "table" whenever comparing two concepts, types, bodies, or provisions!), and 1–3 interactive MCQs inside "mcqs" ONLY (never spoil answers inside "sections", "coreTakeaway", or "question"!).
3. If the user asks for ONLY MCQs or ONLY a quiz, return 5–10 MCQs in "mcqs" and keep sections minimal.
4. Cite Wikipedia/web/news facts accurately. Never fabricate fake news or unverified statistics.
5. Output ONLY valid JSON — no extra prose outside the JSON braces.`;

  const userPayloadText = `${contextBlocks.length ? contextBlocks.join('\n\n') + '\n\n---\n\n' : ''}USER QUESTION:\n${question || 'Please analyze the attached image/screenshot in full detail for my exam preparation.'}`;

  const userMessageContent = imageDataUrl
    ? [
        { type: 'text', text: userPayloadText },
        { type: 'image_url', image_url: { url: imageDataUrl } },
      ]
    : userPayloadText;

  const diagramPromise = plan.needsDiagram
    ? (async () => {
        const td = Date.now();
        try {
          const diag = await generateVisualDiagram({
            topic: plan.diagramTopic || question,
            style: plan.diagramStyle || 'auto',
            track,
          });
          agentTrace.push({
            agent: 'Visual Diagram Agent',
            icon: '🎨',
            status: 'done',
            ms: Date.now() - td,
            summary: `Generated collision-free ${diag.style} SVG diagram`,
          });
          return diag;
        } catch (err) {
          agentTrace.push({
            agent: 'Visual Diagram Agent',
            icon: '🎨',
            status: 'empty',
            ms: Date.now() - td,
            summary: `Diagram skipped: ${err.message}`,
          });
          return null;
        }
      })()
    : Promise.resolve(null);

  const synthPromise = callGPT(
    [
      { role: 'system', content: systemPrompt },
      ...recentHistory,
      { role: 'user', content: userMessageContent },
    ],
    { maxTokens: 4800, retries: 3, timeoutMs: 120000 }
  );

  const [rawAnswer, inlineDiagram] = await Promise.all([synthPromise, diagramPromise]);

  let structured = null;
  let answer = '';
  try {
    const parsed = extractJSON(rawAnswer);
    if (parsed && (parsed.coreTakeaway || parsed.sections?.length || parsed.mcqs?.length)) {
      structured = {
        title: parsed.title || question.slice(0, 64),
        examBadge: parsed.examBadge || plan.examFocus || (isUpsc ? 'UPSC CSE' : 'UP TGT'),
        coreTakeaway: parsed.coreTakeaway || '',
        keyFacts: Array.isArray(parsed.keyFacts) ? parsed.keyFacts.slice(0, 8) : [],
        sections: Array.isArray(parsed.sections) ? parsed.sections : [],
        examTrap: parsed.examTrap || '',
        mainsAngle: parsed.mainsAngle && (parsed.mainsAngle.arguments?.length || parsed.mainsAngle.practiceQuestion) ? parsed.mainsAngle : null,
        mcqs: Array.isArray(parsed.mcqs)
          ? parsed.mcqs
              .filter((q) => q && q.question && q.options && ['A', 'B', 'C', 'D'].includes(String(q.correctOption || '').toUpperCase()))
              .map((q) => ({ ...q, correctOption: String(q.correctOption).toUpperCase() }))
          : [],
      };
      // Also create a spoiler-free plain markdown summary for multi-turn memory & export
      answer = [
        `### ${structured.title}`,
        structured.coreTakeaway,
        ...(structured.sections || []).map((sec) => `#### ${sec.heading}\n${(sec.bullets || []).map((b) => `- ${b}`).join('\n')}`),
        structured.examTrap ? `> **Exam Trap:** ${structured.examTrap}` : '',
      ]
        .filter(Boolean)
        .join('\n\n');
    } else {
      answer = rawAnswer;
    }
  } catch {
    answer = rawAnswer;
  }

  agentTrace.push({
    agent: 'Mentor Synthesizer',
    icon: '🧠',
    status: 'done',
    ms: Date.now() - tSynth,
    summary: `Built ${structured ? `structured UI (${structured.sections.length} sections, ${structured.mcqs.length} MCQs)` : 'markdown response'}`,
  });

  const sources = [
    ...wikiRes.map((w) => ({ type: 'Wikipedia', title: w.title, url: w.url, note: w.description || 'Encyclopedia' })),
    ...newsRes.map((n) => ({ type: 'Google News', title: n.title, url: n.url, note: `${n.publisher} • ${n.pubDate ? new Date(n.pubDate).toLocaleDateString() : 'Recent'}` })),
    ...webRes.map((w) => ({ type: 'Web', title: w.title, url: w.url, note: w.snippet.slice(0, 90) })),
  ];

  return {
    answer,
    structured,
    diagram: inlineDiagram,
    plan,
    agentTrace,
    sources,
    syllabusHits,
    shouldOfferDiagram: !inlineDiagram,
    diagramTopic: plan.diagramTopic || question,
    totalMs: Date.now() - startedAt,
  };
}

/**
 * Newspaper PDF / Text / Live News Analyzer:
 * Extracts Prelims facts, Mains (GS1-4) editorial angles, crisp revision notes,
 * keywords, and generates a playable Prelims-style MCQ quiz directly from the news!
 */
export async function analyzeNewspaperContent({
  text = '',
  pageImages = [],
  title = 'Daily Newspaper Edition',
  quizCount = 10,
  enrichLiveNews = false,
  focusArea = '',
}) {
  if (!isAIConfigured()) {
    throw new Error('Azure OpenAI GPT-5 credentials are not configured.');
  }

  let combinedText = String(text || '').trim().slice(0, 32000);
  let liveHeadlines = [];

  if (enrichLiveNews || (!combinedText && !pageImages.length)) {
    const q = focusArea?.trim() || 'India polity economy environment science supreme court UPSC';
    liveHeadlines = await searchGoogleNews(q, 18);
    if (!combinedText && liveHeadlines.length) {
      combinedText = liveHeadlines
        .map((h, i) => `${i + 1}. ${h.title} (${h.publisher}, ${h.pubDate})\n   ${h.snippet}`)
        .join('\n\n');
      if (title === 'Daily Newspaper Edition') {
        title = `Live Google News Digest — ${new Date().toLocaleDateString('en-IN')}`;
      }
    }
  }

  if (!combinedText && !pageImages.length) {
    throw new Error('Please upload a newspaper PDF, attach page screenshots, paste text, or click Fetch Live Google News.');
  }

  const systemPrompt = `You are a Senior Current Affairs Editor & UPSC Prelims/Mains Mentor (The Hindu / Indian Express level).
Analyze the provided newspaper content strictly for UPSC Civil Services (Prelims + Mains GS1/GS2/GS3/GS4) relevance.
Skip celebrity gossip, routine crime, sports fluff, and ads.
Focus on: Polity/Constitution/SC judgments, Economy/RBI/Budget/Trade, Environment/Climate/Species, Science/Space/Tech, International Relations, Governance/Welfare, History/Heritage, Ethics/Editorials.
Output ONLY valid JSON.`;

  const promptText = `Newspaper / Edition: "${title}"
Focus filter: "${focusArea || 'All UPSC Prelims & Mains Areas'}"

CONTENT:
${combinedText || '(See attached newspaper page images)'}

Return ONLY valid JSON with this exact schema:
{
  "editionTitle": "${title}",
  "executiveSummary": "2-3 sentence synthesis of the most exam-critical themes in this edition",
  "prelimsNews": [
    {
      "headline": "Short crisp headline",
      "category": "Polity | Economy | Environment | Sci-Tech | IR | Geography | Art & Culture | Social",
      "importance": "High | Medium",
      "facts": ["3-5 bullet factual points exact for Prelims (bodies, acts, locations, ministries, criteria, reports)"],
      "trapToWatch": "1 subtle Prelims statement trap examiners could frame",
      "searchQuery": "concise query for Wikipedia/Google News follow-up"
    }
  ],
  "mainsEditorials": [
    {
      "title": "Issue / Editorial title",
      "gsPaper": "GS-I | GS-II | GS-III | GS-IV",
      "syllabusTag": "Specific UPSC syllabus sub-topic",
      "context": "Why in news (2 lines)",
      "keyArguments": ["3-4 analytical points (pros/challenges/data)"],
      "wayForward": ["2-3 concrete reforms/committee recommendations/policy measures"],
      "keywords": ["4-6 crisp answer-writing keywords/phrases"],
      "sampleMainsQuestion": "1 realistic 150-word (10-mark) or 250-word (15-mark) UPSC Mains question"
    }
  ],
  "staticLinkages": [
    { "topic": "Static concept triggered by today's news", "link": "How it connects to NCERT/Laxmikanth/standard syllabus", "wikiQuery": "Exact Wikipedia title" }
  ],
  "quiz": [
    {
      "questionEn": "UPSC Prelims style MCQ (mix of statement-based 'Consider the following statements' & factual MCQs based directly on the analyzed news)",
      "optionsEn": { "A": "...", "B": "...", "C": "...", "D": "..." },
      "correctOption": "A",
      "explanationEn": "Clear factual justification",
      "category": "Polity | Economy | Environment | Sci-Tech | IR | Misc",
      "difficulty": "easy | medium | hard"
    }
  ]
}
Include 5–8 prelimsNews items, 3–5 mainsEditorials items, 4–6 staticLinkages, and EXACTLY ${Math.min(15, Math.max(5, Number(quizCount) || 10))} high-precision MCQs in quiz with unambiguous single answers.`;

  const userContent = pageImages.length
    ? [
        { type: 'text', text: promptText },
        ...pageImages.slice(0, 4).map((url) => ({ type: 'image_url', image_url: { url } })),
      ]
    : promptText;

  const raw = await callGPT(
    [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userContent },
    ],
    { maxTokens: 9000, retries: 3, timeoutMs: 140000 }
  );

  const analysis = extractJSON(raw);
  return {
    ...analysis,
    editionTitle: analysis.editionTitle || title,
    liveHeadlines,
    analyzedAt: new Date().toISOString(),
  };
}
