// ExamForge Universal AI Tools:
// 1. Multi-Agent AI Mentor (Web + Wikipedia + Google News + Syllabus + Screenshot Vision + Diagrams)
// 2. Newspaper PDF & Live Google News Analyzer (Prelims + Mains Notes + Auto-Quiz + Wiki Lookup)
// 3. Code-to-Diagram Visual Studio (Interactive SVG Generator, Code Editor, SVG/PNG Export)

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderMarkdown(md) {
  const safe = esc(md || '');
  return safe
    .replace(/```([\s\S]*?)```/g, '<pre style="background:#0f172a;color:#e2e8f0;padding:10px;border-radius:8px;overflow:auto;font-size:12px;"><code>$1</code></pre>')
    .replace(/^####\s+(.+)$/gm, '<h4>$1</h4>')
    .replace(/^###\s+(.+)$/gm, '<h3>$1</h3>')
    .replace(/^##\s+(.+)$/gm, '<h3>$1</h3>')
    .replace(/^#\s+(.+)$/gm, '<h3>$1</h3>')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    .replace(/`([^`]+)`/g, '<code style="background:#f1f5f9;padding:1px 5px;border-radius:4px;font-size:12.5px;">$1</code>')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer" style="color:#1d4ed8;font-weight:600;">$1</a>')
    .replace(/^\s*[-*•]\s+(.+)$/gm, '<li>$1</li>')
    .replace(/(<li>.*<\/li>\n?)+/g, (m) => `<ul>${m}</ul>`)
    .replace(/\n{2,}/g, '</p><p style="margin:6px 0;">')
    .replace(/\n/g, '<br/>');
}

export const toolsState = {
  // Multi-Agent Assistant
  aiDrawerOpen: false,
  aiMessages: [
    {
      role: 'assistant',
      content:
        '### Welcome to ExamForge Multi-Agent AI Mentor\nI run **5 parallel agents** — **Live Web Search**, **Wikipedia**, **Google News**, **Your Saved Syllabus**, and **GPT-5 Vision**.\n\n- Ask any **UPSC Prelims / Mains / CSAT** or **UP TGT Commerce** doubt\n- **Upload or paste (`Ctrl+V`) a screenshot** of any MCQ, map, chart, or editorial for step-by-step analysis\n- Click **Visualize Diagram** on any topic to generate an instant infographic!',
      agentTrace: [],
      sources: [],
    },
  ],
  aiDraft: '',
  aiImageDataUrl: null,
  aiImageName: '',
  aiLoading: false,
  aiOpts: { includeWeb: true, includeWiki: true, includeNews: true, generateDiagram: false },
  // Newspaper Analyzer
  newsTitle: '',
  newsFocus: '',
  newsText: '',
  newsImages: [],
  newsPdfStatus: '',
  newsQuizCount: 10,
  newsLoading: false,
  newsAnalysis: null,
  newsLiveFeed: [],
  newsLiveQuery: 'India polity economy environment science UPSC',
  newsWikiResults: null,
  newsQuizAnswers: {},
  newsQuizSubmitted: false,
  savedNotes: [],
  savedNotesLoaded: false,
  // Diagram Studio
  diagramPresets: [],
  savedDiagrams: [],
  diagramTopic: '',
  diagramStyle: 'auto',
  diagramLoading: false,
  activeDiagram: null,
  showDiagramCode: false,
};

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = reject;
    r.readAsDataURL(file);
  });
}

async function extractPdfClientSide(file, statusCb) {
  statusCb('Loading PDF reader...');
  // Dynamically load pdf.js from CDN (zero npm build needed)
  const pdfjs = await import('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.4.168/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.4.168/pdf.worker.min.mjs';

  const buf = await file.arrayBuffer();
  const doc = await pdfjs.getDocument({ data: buf }).promise;
  const maxPages = Math.min(doc.numPages, 22);
  let extracted = '';

  for (let i = 1; i <= maxPages; i++) {
    statusCb(`Reading page ${i} of ${maxPages}...`);
    const page = await doc.getPage(i);
    const tc = await page.getTextContent();
    const pageText = tc.items.map((it) => it.str || '').join(' ').replace(/\s+/g, ' ').trim();
    if (pageText.length > 30) {
      extracted += `\n--- Page ${i} ---\n${pageText}\n`;
    }
  }

  // If scanned image PDF (< 300 chars extracted), render first 4 pages as JPEG for GPT-5 Vision!
  let images = [];
  if (extracted.trim().length < 300) {
    statusCb('Scanned PDF detected — capturing top pages for AI Vision...');
    const imgPages = Math.min(doc.numPages, 4);
    for (let i = 1; i <= imgPages; i++) {
      const page = await doc.getPage(i);
      const vp = page.getViewport({ scale: 1.35 });
      const canvas = document.createElement('canvas');
      canvas.width = vp.width;
      canvas.height = vp.height;
      const ctx = canvas.getContext('2d');
      await page.render({ canvasContext: ctx, viewport: vp }).promise;
      images.push(canvas.toDataURL('image/jpeg', 0.78));
    }
  }
  statusCb(`Ready! ${doc.numPages} pages processed (${extracted.length.toLocaleString()} chars${images.length ? ` + ${images.length} Vision page images` : ''}).`);
  return { text: extracted.trim(), images, pageCount: doc.numPages };
}

export function renderAiChatHtml(compact = false) {
  const s = toolsState;
  return `
    <div style="display:flex;flex-direction:column;height:${compact ? '100%' : 'calc(100vh - 150px)'};min-height:460px;background:#fff;border:${compact ? 'none' : '1px solid var(--border)'};border-radius:${compact ? '0' : '14px'};overflow:hidden;">
      <div style="padding:12px 16px;background:linear-gradient(135deg,#0f172a,#0f766e);color:#fff;display:flex;justify-content:space-between;align-items:center;gap:10px;">
        <div>
          <div style="font-weight:850;font-size:14.5px;">🤖 ExamForge Multi-Agent AI Mentor</div>
          <div style="font-size:11px;color:#ccfbf1;">Web • Wikipedia • Google News • Syllabus • Vision • Diagrams</div>
        </div>
        <div style="display:flex;gap:6px;">
          <button class="btn btn-sm" style="background:rgba(255,255,255,0.16);color:#fff;border:1px solid rgba(255,255,255,0.28);padding:4px 9px;font-size:11.5px;" onclick="Tools.clearAiChat()">Clear</button>
          ${compact ? `<button class="btn btn-sm" style="background:rgba(255,255,255,0.16);color:#fff;border:none;padding:4px 10px;" onclick="Tools.toggleAiDrawer(false)">✕</button>` : ''}
        </div>
      </div>

      <div style="padding:8px 12px;background:#f1f5f9;border-bottom:1px solid var(--border);display:flex;gap:10px;flex-wrap:wrap;font-size:11.5px;font-weight:650;">
        <label style="display:flex;align-items:center;gap:4px;cursor:pointer;"><input type="checkbox" ${s.aiOpts.includeWeb ? 'checked' : ''} onchange="Tools.setAiOpt('includeWeb', this.checked)" /> 🌐 Live Web</label>
        <label style="display:flex;align-items:center;gap:4px;cursor:pointer;"><input type="checkbox" ${s.aiOpts.includeWiki ? 'checked' : ''} onchange="Tools.setAiOpt('includeWiki', this.checked)" /> 📚 Wikipedia</label>
        <label style="display:flex;align-items:center;gap:4px;cursor:pointer;"><input type="checkbox" ${s.aiOpts.includeNews ? 'checked' : ''} onchange="Tools.setAiOpt('includeNews', this.checked)" /> 📰 Google News</label>
        <label style="display:flex;align-items:center;gap:4px;cursor:pointer;"><input type="checkbox" ${s.aiOpts.generateDiagram ? 'checked' : ''} onchange="Tools.setAiOpt('generateDiagram', this.checked)" /> 🎨 Auto-Diagram</label>
      </div>

      <div class="ai-chat-feed" id="aiChatFeed">
        ${s.aiMessages
          .map(
            (m) => `
          <div class="ai-bubble ${m.role}">
            ${
              m.role === 'user'
                ? `${m.imageDataUrl ? `<img src="${m.imageDataUrl}" alt="Attached" style="max-width:220px;max-height:150px;border-radius:8px;margin-bottom:8px;display:block;border:1px solid rgba(255,255,255,0.25);" />` : ''}<div style="white-space:pre-line;">${esc(m.content)}</div>`
                : `${
                    m.agentTrace?.length
                      ? `<div class="agent-trace-strip">
                          ${m.agentTrace
                            .map(
                              (tr) =>
                                `<span class="agent-chip ${tr.status === 'empty' ? 'empty' : ''}" title="${esc(tr.summary)}">${tr.icon} ${esc(tr.agent)} (${(tr.ms / 1000).toFixed(1)}s)</span>`
                            )
                            .join('')}
                        </div>`
                      : ''
                  }
                  <div class="ai-md">${renderMarkdown(m.content)}</div>
                  ${
                    m.diagramTopic
                      ? `<div style="margin-top:10px;"><button class="btn btn-outline btn-sm" onclick="Tools.openDiagramForTopic('${esc(m.diagramTopic)}')">🎨 Generate Visual Diagram</button></div>`
                      : ''
                  }
                  ${
                    m.sources?.length
                      ? `<div class="source-chips">
                          ${m.sources
                            .slice(0, 7)
                            .map(
                              (src) =>
                                `<a class="source-link" href="${esc(src.url)}" target="_blank" rel="noopener noreferrer" title="${esc(src.title)} (${esc(src.note || '')})">${esc(src.type)}: ${esc(src.title)}</a>`
                            )
                            .join('')}
                        </div>`
                      : ''
                  }`
            }
          </div>`
          )
          .join('')}
        ${
          s.aiLoading
            ? `<div class="ai-bubble assistant" style="display:flex;align-items:center;gap:10px;">
                 <div class="spinner dark"></div>
                 <div><strong>Running Multi-Agent Pipeline...</strong><div style="font-size:11.5px;color:var(--text-soft);">Planner → Web + Wikipedia + Google News + Syllabus → Synthesizer</div></div>
               </div>`
            : ''
        }
      </div>

      <div style="padding:10px 12px;border-top:1px solid var(--border);background:#fff;">
        ${
          s.aiImageDataUrl
            ? `<div style="display:flex;align-items:center;gap:10px;padding:6px 10px;background:#f0fdfa;border:1px solid #5eead4;border-radius:8px;margin-bottom:8px;">
                <img src="${s.aiImageDataUrl}" style="width:42px;height:42px;object-fit:cover;border-radius:6px;" />
                <span style="font-size:12px;font-weight:700;flex:1;">${esc(s.aiImageName || 'Screenshot attached')} (GPT-5 Vision Ready)</span>
                <button class="btn btn-outline btn-sm" onclick="Tools.clearAiImage()">✕</button>
              </div>`
            : ''
        }
        <div style="display:flex;gap:8px;align-items:flex-end;">
          <label class="btn btn-outline btn-sm" style="height:40px;cursor:pointer;" title="Upload screenshot or photo of a question/diagram">
            📷
            <input type="file" accept="image/*" style="display:none;" onchange="Tools.handleAiImageUpload(this.files[0])" />
          </label>
          <textarea id="aiPromptInput" class="input" rows="2" style="flex:1;resize:none;font-size:13.5px;" placeholder="Ask anything or paste (Ctrl+V) a screenshot..." onkeydown="if(event.key==='Enter' && !event.shiftKey){event.preventDefault(); Tools.sendAiMessage();}">${esc(s.aiDraft)}</textarea>
          <button class="btn btn-primary" style="height:40px;" ${s.aiLoading ? 'disabled' : ''} onclick="Tools.sendAiMessage()">Send ➤</button>
        </div>
      </div>
    </div>
  `;
}

export function renderAiDrawer() {
  if (!toolsState.aiDrawerOpen) return '';
  return `<div class="ai-drawer no-print">${renderAiChatHtml(true)}</div>`;
}

export function renderAiPageView(root) {
  root.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">ExamForge Multi-Agent AI Mentor</h1>
        <p class="page-desc">Autonomous multi-agent research assistant with live Web, Wikipedia, Google News, Saved Syllabus grounding, Screenshot Vision, and Diagram triggers.</p>
      </div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;">
        ${[
          'Compare Money Bill vs Financial Bill for Prelims',
          'Latest Supreme Court landmark rulings India 2026',
          'Explain El Niño, La Niña and IOD impact on Indian monsoon',
        ]
          .map(
            (q) =>
              `<button class="pill-filter" onclick="Tools.quickAskAi('${esc(q)}')">✨ ${esc(q.slice(0, 34))}...</button>`
          )
          .join('')}
      </div>
    </div>
    ${renderAiChatHtml(false)}
  `;
  setTimeout(() => {
    const f = document.getElementById('aiChatFeed');
    if (f) f.scrollTop = f.scrollHeight;
  }, 40);
}

export function hydrateAiChat(history) {
  if (Array.isArray(history) && history.length) {
    toolsState.aiMessages = history.slice(-24);
  }
}

export function renderNewspaperAnalyzer(root) {
  const s = toolsState;
  const a = s.newsAnalysis;
  if (!s.savedNotesLoaded && _toolsApi) {
    s.savedNotesLoaded = true;
    _toolsApi('/api/news/saved')
      .then((res) => {
        s.savedNotes = res.notes || [];
        if (_toolsRerender) _toolsRerender();
      })
      .catch(() => {});
  }

  root.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">Newspaper PDF Analyzer & Live News-to-Quiz</h1>
        <p class="page-desc">Upload any newspaper PDF (The Hindu / Indian Express / PIB), paste articles, or fetch live Google News — AI extracts <strong>Prelims Facts</strong>, <strong>Mains GS1–GS4 Notes</strong>, <strong>Wikipedia Static Links</strong>, and an <strong>Instant MCQ Quiz</strong>.</p>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button class="btn btn-emerald" onclick="Tools.fetchLiveGoogleNews()">📰 Fetch Live Google News</button>
        ${a ? `<button class="btn btn-outline" onclick="Tools.downloadNotesMarkdown()">⬇ Export Notes (.md)</button>` : ''}
        ${a ? `<button class="btn btn-outline" onclick="window.print()">🖨 Print Notes</button>` : ''}
      </div>
    </div>

    <div class="grid-2" style="margin-bottom:20px;">
      <div class="card">
        <div class="card-title">1. Upload Newspaper PDF / Screenshots / Text</div>
        <label class="dropzone" style="display:block;margin-bottom:12px;">
          <div style="font-size:28px;margin-bottom:4px;">📄</div>
          <div style="font-weight:750;">Click to upload Newspaper PDF or Page Images</div>
          <div style="font-size:12px;color:var(--text-soft);">Supports text PDFs (via pdf.js) and scanned newspaper photos (via GPT-5 Vision)</div>
          <input type="file" accept=".pdf,image/*" multiple style="display:none;" onchange="Tools.handleNewspaperUpload(this.files)" />
        </label>
        ${s.newsPdfStatus ? `<div style="font-size:12.5px;font-weight:700;color:var(--primary);margin-bottom:10px;">${esc(s.newsPdfStatus)}</div>` : ''}
        <div style="display:grid;grid-template-columns:1fr 120px;gap:8px;margin-bottom:8px;">
          <input id="newsTitleInput" class="input" placeholder="Edition title (e.g., The Hindu — 29 Dec 2026)" value="${esc(s.newsTitle)}" onchange="Tools.setNewsField('newsTitle', this.value)" />
          <input id="newsQuizCount" type="number" min="5" max="15" class="input" value="${s.newsQuizCount}" title="Number of quiz MCQs" onchange="Tools.setNewsField('newsQuizCount', Number(this.value)||10)" />
        </div>
        <input id="newsFocusInput" class="input" style="width:100%;margin-bottom:8px;" placeholder="Optional focus area (e.g., Polity, Economy, Environment, UP)" value="${esc(s.newsFocus)}" onchange="Tools.setNewsField('newsFocus', this.value)" />
        <textarea id="newsTextInput" class="input" rows="5" style="width:100%;margin-bottom:10px;" placeholder="Or paste newspaper articles / editorials here..." onchange="Tools.setNewsField('newsText', this.value)">${esc(s.newsText)}</textarea>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button class="btn btn-primary" ${s.newsLoading ? 'disabled' : ''} onclick="Tools.runNewspaperAnalysis(false)">
            ${s.newsLoading ? '<span class="spinner"></span> Analyzing News...' : '🧠 Analyze for Prelims & Mains + Build Quiz'}
          </button>
          <button class="btn btn-outline" ${s.newsLoading ? 'disabled' : ''} onclick="Tools.runNewspaperAnalysis(true)">
            🌐 Analyze Live Google News Digest
          </button>
        </div>
      </div>

      <div class="card">
        <div class="card-title">
          <span>2. Live Google News & Wikipedia Research</span>
          <span class="badge badge-indigo">Real-Time Internet</span>
        </div>
        <div style="display:flex;gap:8px;margin-bottom:10px;">
          <input id="liveNewsQueryInput" class="input" style="flex:1;" value="${esc(s.newsLiveQuery)}" placeholder="Search any UPSC topic in News or Wikipedia..." onkeydown="if(event.key==='Enter') Tools.fetchLiveGoogleNews(this.value)" />
          <button class="btn btn-outline btn-sm" onclick="Tools.fetchLiveGoogleNews(document.getElementById('liveNewsQueryInput')?.value)">News</button>
          <button class="btn btn-outline btn-sm" onclick="Tools.lookupWikipedia(document.getElementById('liveNewsQueryInput')?.value)">Wiki</button>
        </div>

        ${
          s.newsWikiResults?.length
            ? `<div style="margin-bottom:12px;padding:10px;border-radius:10px;background:#f0fdfa;border:1px solid #5eead4;">
                <div style="font-size:11.5px;font-weight:800;color:#0f766e;margin-bottom:6px;">📚 WIKIPEDIA STATIC BACKGROUND</div>
                ${s.newsWikiResults
                  .map(
                    (w) => `
                  <div style="margin-bottom:8px;font-size:12.5px;">
                    <a href="${esc(w.url)}" target="_blank" rel="noopener noreferrer" style="font-weight:750;color:#0f766e;">${esc(w.title)} ↗</a>
                    <div style="color:#334155;">${esc((w.extract || '').slice(0, 260))}...</div>
                  </div>`
                  )
                  .join('')}
              </div>`
            : ''
        }

        <div style="max-height:310px;overflow-y:auto;display:flex;flex-direction:column;gap:8px;">
          ${
            !s.newsLiveFeed.length
              ? `<div style="color:var(--text-soft);font-size:13px;padding:18px;text-align:center;">Click <strong>Fetch Live Google News</strong> or search a topic above to pull real-time Indian headlines & Wikipedia context.</div>`
              : s.newsLiveFeed
                  .map(
                    (n) => `
                  <div style="padding:10px 12px;border:1px solid var(--border);border-radius:9px;background:#f8fafc;">
                    <a href="${esc(n.url)}" target="_blank" rel="noopener noreferrer" style="font-weight:700;font-size:13px;color:var(--text);text-decoration:none;">${esc(n.title)} ↗</a>
                    <div style="display:flex;justify-content:space-between;align-items:center;margin-top:4px;font-size:11.5px;color:var(--text-soft);">
                      <span>${esc(n.publisher)} • ${n.pubDate ? new Date(n.pubDate).toLocaleDateString() : ''}</span>
                      <button class="btn btn-outline btn-sm" style="padding:2px 8px;font-size:11px;" onclick="Tools.lookupWikipedia('${esc(n.title.split('-')[0].slice(0, 55))}')">📚 Wiki Context</button>
                    </div>
                  </div>`
                  )
                  .join('')
          }
        </div>
      </div>
    </div>

    ${
      s.savedNotes.length
        ? `<div class="card" style="margin-bottom:20px;">
            <div class="card-title">
              <span>☁ Saved Newspaper Notes Vault (Synced via Supabase — ${s.savedNotes.length})</span>
            </div>
            <div style="display:flex;flex-wrap:wrap;gap:8px;">
              ${s.savedNotes
                .map(
                  (n) => `
                <div style="display:inline-flex;align-items:center;gap:6px;padding:6px 10px;border:1px solid var(--border);border-radius:9px;background:var(--surface-alt);font-size:12.5px;">
                  <button style="border:none;background:none;cursor:pointer;font-weight:700;color:var(--primary);padding:0;" onclick="Tools.openSavedNote('${esc(n.id)}')">${esc(n.editionTitle)}</button>
                  <span style="color:var(--text-soft);font-size:11px;">${new Date(n.createdAt).toLocaleDateString()}</span>
                  <button style="border:none;background:none;cursor:pointer;color:var(--crimson);padding:0 2px;" onclick="Tools.deleteSavedNote('${esc(n.id)}')" title="Delete note">✕</button>
                </div>`
                )
                .join('')}
            </div>
          </div>`
        : ''
    }

    ${
      a
        ? `<div class="card" style="margin-bottom:20px;background:linear-gradient(135deg,#0f172a,#134e4a);color:#fff;">
            <div style="font-size:12px;color:#5eead4;font-weight:800;">AI NEWSPAPER BRIEF • ${esc(a.editionTitle)}</div>
            <p style="margin:6px 0 0;font-size:14.5px;line-height:1.55;">${esc(a.executiveSummary || '')}</p>
          </div>

          <div class="card" style="margin-bottom:20px;">
            <div class="card-title"><span>🎯 Prelims High-Yield News Facts (${(a.prelimsNews || []).length})</span></div>
            <div class="grid-2">
              ${(a.prelimsNews || [])
                .map(
                  (item) => `
                <div style="border:1px solid var(--border);border-radius:12px;padding:14px;background:var(--surface-alt);">
                  <div style="display:flex;justify-content:space-between;gap:8px;margin-bottom:6px;flex-wrap:wrap;">
                    <span class="badge badge-indigo">${esc(item.category)}</span>
                    <span class="badge ${item.importance === 'High' ? 'badge-crimson' : 'badge-amber'}">${esc(item.importance)} Priority</span>
                  </div>
                  <h4 style="margin:0 0 8px;font-size:14.5px;">${esc(item.headline)}</h4>
                  <ul class="theory-list">${(item.facts || []).map((f) => `<li>${esc(f)}</li>`).join('')}</ul>
                  ${item.trapToWatch ? `<div class="trap-box" style="font-size:12.5px;"><strong>⚠ Prelims Trap:</strong> ${esc(item.trapToWatch)}</div>` : ''}
                  <div style="display:flex;gap:6px;margin-top:8px;flex-wrap:wrap;" class="no-print">
                    <button class="btn btn-outline btn-sm" onclick="Tools.lookupWikipedia('${esc(item.searchQuery || item.headline)}')">📚 Wikipedia</button>
                    <button class="btn btn-outline btn-sm" onclick="Tools.fetchLiveGoogleNews('${esc(item.searchQuery || item.headline)}')">📰 Related News</button>
                    <button class="btn btn-outline btn-sm" onclick="Tools.openDiagramForTopic('${esc(item.headline)}')">🎨 Diagram</button>
                  </div>
                </div>`
                )
                .join('')}
            </div>
          </div>

          <div class="card" style="margin-bottom:20px;">
            <div class="card-title"><span>📝 Mains Editorial Analysis & Model Questions (${(a.mainsEditorials || []).length})</span></div>
            ${(a.mainsEditorials || [])
              .map(
                (ed) => `
              <div style="border:1px solid var(--border);border-left:4px solid var(--primary);border-radius:10px;padding:16px;margin-bottom:12px;background:#fff;">
                <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:6px;">
                  <span class="badge badge-emerald">${esc(ed.gsPaper)}</span>
                  <span class="badge badge-slate">${esc(ed.syllabusTag || '')}</span>
                </div>
                <h3 style="margin:0 0 6px;font-size:16px;">${esc(ed.title)}</h3>
                <p style="margin:0 0 8px;font-size:13.5px;color:var(--text-muted);">${esc(ed.context || '')}</p>
                <div class="grid-2" style="gap:12px;">
                  <div>
                    <div class="theory-section-label">Key Arguments & Data</div>
                    <ul class="theory-list">${(ed.keyArguments || []).map((k) => `<li>${esc(k)}</li>`).join('')}</ul>
                  </div>
                  <div>
                    <div class="theory-section-label">Way Forward & Reforms</div>
                    <ul class="theory-list">${(ed.wayForward || []).map((k) => `<li>${esc(k)}</li>`).join('')}</ul>
                  </div>
                </div>
                ${ed.keywords?.length ? `<div style="margin-top:8px;display:flex;gap:6px;flex-wrap:wrap;">${ed.keywords.map((kw) => `<span class="badge badge-indigo">${esc(kw)}</span>`).join('')}</div>` : ''}
                ${ed.sampleMainsQuestion ? `<div style="margin-top:10px;padding:10px 12px;border-radius:8px;background:#f8fafc;border:1px solid var(--border);font-size:13px;"><strong>Practice Mains Q:</strong> ${esc(ed.sampleMainsQuestion)}</div>` : ''}
              </div>`
              )
              .join('')}
          </div>

          <div class="card">
            <div class="card-title">
              <span>⚡ Current Affairs Quiz from This Edition (${(a.quiz || []).length} MCQs)</span>
              ${
                s.newsQuizSubmitted
                  ? `<span class="badge badge-emerald" style="font-size:13px;padding:5px 12px;">Score: ${computeNewsQuizScore()}</span>`
                  : `<button class="btn btn-emerald btn-sm" onclick="Tools.submitNewsQuiz()">Submit & Check Quiz</button>`
              }
            </div>
            ${(a.quiz || [])
              .map((q, idx) => {
                const pick = s.newsQuizAnswers[idx];
                return `
                  <div class="review-item" style="margin-bottom:10px;">
                    <div style="display:flex;justify-content:space-between;margin-bottom:6px;">
                      <strong>Q.${idx + 1} <span class="badge badge-slate">${esc(q.category || 'Current')}</span></strong>
                      <span class="badge badge-amber">${esc(q.difficulty || 'medium')}</span>
                    </div>
                    <div style="font-weight:600;margin-bottom:8px;white-space:pre-line;">${esc(q.questionEn)}</div>
                    <div class="options-grid-2">
                      ${['A', 'B', 'C', 'D']
                        .map((k) => {
                          let cls = 'review-opt';
                          if (s.newsQuizSubmitted) {
                            if (k === q.correctOption) cls += ' is-correct';
                            else if (pick === k) cls += ' is-wrong-pick';
                          } else if (pick === k) {
                            cls += ' is-correct';
                            styleHint = '';
                          }
                          return `<button class="${cls}" style="text-align:left;cursor:pointer;width:100%;background:${!s.newsQuizSubmitted && pick === k ? 'var(--primary-light)' : ''};border-color:${!s.newsQuizSubmitted && pick === k ? 'var(--primary)' : ''};" onclick="Tools.pickNewsQuiz(${idx}, '${k}')">
                            <strong>(${k})</strong> ${esc(q.optionsEn[k])}
                          </button>`;
                        })
                        .join('')}
                    </div>
                    ${s.newsQuizSubmitted ? `<div class="explanation-box"><strong>Answer (${q.correctOption}):</strong> ${esc(q.explanationEn)}</div>` : ''}
                  </div>`;
              })
              .join('')}
          </div>`
        : ''
    }
  `;
}

let styleHint = '';
function computeNewsQuizScore() {
  const qs = toolsState.newsAnalysis?.quiz || [];
  let right = 0, wrong = 0;
  qs.forEach((q, i) => {
    const p = toolsState.newsQuizAnswers[i];
    if (!p) return;
    if (p === q.correctOption) right++;
    else wrong++;
  });
  const score = Math.round((right * 2 - wrong * 0.6667) * 100) / 100;
  return `${score} / ${qs.length * 2} (${right}R / ${wrong}W)`;
}

export async function renderDiagramStudio(root, apiFn) {
  if (!toolsState.diagramPresets.length && apiFn) {
    try {
      const res = await apiFn('/api/diagrams/presets');
      toolsState.diagramPresets = res.presets || [];
      toolsState.savedDiagrams = res.saved || [];
      if (!toolsState.activeDiagram && toolsState.diagramPresets.length) {
        toolsState.activeDiagram = toolsState.diagramPresets[0];
      }
    } catch {
      // ignore
    }
  }
  const s = toolsState;
  const active = s.activeDiagram;

  root.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">Code-to-Diagram Visual Explainer Studio</h1>
        <p class="page-desc">Turn any complex UPSC or Commerce concept into a textbook-grade SVG infographic generated directly from code — editable & downloadable as SVG or high-res PNG.</p>
      </div>
    </div>

    <div class="card" style="margin-bottom:18px;">
      <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;">
        <input id="diagramTopicInput" class="input" style="flex:1 1 280px;" placeholder="Enter topic (e.g., Writs under Article 32, Carbon Cycle, Balance of Payments, 1857 Revolt timeline)..." value="${esc(s.diagramTopic)}" onkeydown="if(event.key==='Enter') Tools.generateDiagram()" />
        <select class="select" onchange="Tools.setDiagramStyle(this.value)">
          ${[
            ['auto', 'Auto Best Layout'],
            ['flowchart', 'Flowchart'],
            ['comparison', 'Comparison Matrix'],
            ['cycle', 'Cycle Diagram'],
            ['timeline', 'Chronology Timeline'],
            ['mindmap', 'Mindmap'],
            ['hierarchy', 'Hierarchy / Pyramid'],
          ]
            .map(([v, l]) => `<option value="${v}" ${s.diagramStyle === v ? 'selected' : ''}>${l}</option>`)
            .join('')}
        </select>
        <button class="btn btn-primary" ${s.diagramLoading ? 'disabled' : ''} onclick="Tools.generateDiagram()">
          ${s.diagramLoading ? '<span class="spinner"></span> Drawing SVG...' : '🎨 Generate Diagram from Code'}
        </button>
      </div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:12px;">
        <span style="font-size:12px;font-weight:700;color:var(--text-soft);padding:5px 0;">Instant Presets:</span>
        ${s.diagramPresets
          .map(
            (p) =>
              `<button class="pill-filter ${active?.id === p.id ? 'active' : ''}" onclick="Tools.selectPresetDiagram('${esc(p.id)}')">${esc(p.category)}: ${esc(p.title.split('(')[0].slice(0, 32))}</button>`
          )
          .join('')}
      </div>
      ${
        s.savedDiagrams?.length
          ? `<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:10px;padding-top:10px;border-top:1px dashed var(--border);">
               <span style="font-size:12px;font-weight:700;color:var(--primary);padding:5px 0;">☁ Saved (${s.savedDiagrams.length}):</span>
               ${s.savedDiagrams
                 .map(
                   (d) =>
                     `<span class="pill-filter ${active?.id === d.id ? 'active' : ''}" style="display:inline-flex;align-items:center;gap:6px;">
                        <span onclick="Tools.selectSavedDiagram('${esc(d.id)}')">${esc(d.title.slice(0, 30))}</span>
                        <span style="color:var(--crimson);cursor:pointer;" onclick="event.stopPropagation(); Tools.deleteSavedDiagram('${esc(d.id)}')">✕</span>
                      </span>`
                 )
                 .join('')}
             </div>`
          : ''
      }
    </div>

    ${
      active
        ? `<div class="card">
            <div class="card-title">
              <span>${esc(active.title)}</span>
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                <button class="btn btn-outline btn-sm" onclick="Tools.toggleDiagramCode()">${s.showDiagramCode ? 'Hide SVG Code' : '⟨/⟩ Edit SVG Code'}</button>
                <button class="btn btn-outline btn-sm" onclick="Tools.downloadSvg()">⬇ SVG</button>
                <button class="btn btn-emerald btn-sm" onclick="Tools.downloadPng()">⬇ High-Res PNG</button>
              </div>
            </div>
            <div class="diagram-canvas" id="diagramCanvasBox">${active.svg}</div>
            ${
              s.showDiagramCode
                ? `<div style="margin-top:12px;">
                    <textarea id="diagramCodeEditor" class="input" rows="8" style="width:100%;font-family:ui-monospace,monospace;font-size:12px;">${esc(active.svg)}</textarea>
                    <button class="btn btn-primary btn-sm" style="margin-top:8px;" onclick="Tools.applyEditedSvg()">Apply Code Changes</button>
                  </div>`
                : ''
            }
          </div>`
        : ''
    }
  `;
}

let _toolsApi = null;
let _toolsRerender = null;

function persistAiChat(api) {
  // Store lightweight chat transcript (strip large base64 screenshots to keep Supabase fast & lean)
  const lean = toolsState.aiMessages.slice(-20).map((m) => ({
    role: m.role,
    content: m.content,
    agentTrace: m.agentTrace || [],
    sources: (m.sources || []).slice(0, 8),
    diagramTopic: m.diagramTopic || '',
  }));
  api('/api/state/ai_chat_history', { method: 'PUT', body: JSON.stringify({ value: lean }) }).catch(() => {});
}

export function attachToolsGlobals({ api, toast, getTrack, navigate, rerender }) {
  _toolsApi = api;
  _toolsRerender = rerender;
  window.Tools = {
    toggleAiDrawer(force) {
      toolsState.aiDrawerOpen = force !== undefined ? force : !toolsState.aiDrawerOpen;
      rerender();
      setTimeout(() => {
        const f = document.getElementById('aiChatFeed');
        if (f) f.scrollTop = f.scrollHeight;
      }, 30);
    },
    setAiOpt(k, v) {
      toolsState.aiOpts[k] = v;
    },
    clearAiChat() {
      toolsState.aiMessages = toolsState.aiMessages.slice(0, 1);
      persistAiChat(api);
      rerender();
    },
    clearAiImage() {
      toolsState.aiImageDataUrl = null;
      toolsState.aiImageName = '';
      rerender();
    },
    async handleAiImageUpload(file) {
      if (!file) return;
      try {
        toolsState.aiImageDataUrl = await readFileAsDataUrl(file);
        toolsState.aiImageName = file.name || 'screenshot.png';
        toast('Screenshot attached — ask your question or hit Send!', 'success');
        rerender();
      } catch (err) {
        toast(`Image load failed: ${err.message}`, 'error');
      }
    },
    async quickAskAi(q) {
      toolsState.aiDraft = q;
      await window.Tools.sendAiMessage(q);
    },
    async sendAiMessage(overrideText) {
      const inp = document.getElementById('aiPromptInput');
      const text = (overrideText !== undefined ? overrideText : inp?.value || toolsState.aiDraft || '').trim();
      if (!text && !toolsState.aiImageDataUrl) return;
      if (toolsState.aiLoading) return;

      const userMsg = {
        role: 'user',
        content: text || 'Analyze this attached image/screenshot in detail.',
        imageDataUrl: toolsState.aiImageDataUrl,
      };
      toolsState.aiMessages.push(userMsg);
      const sentImage = toolsState.aiImageDataUrl;
      toolsState.aiDraft = '';
      toolsState.aiImageDataUrl = null;
      toolsState.aiImageName = '';
      toolsState.aiLoading = true;
      rerender();

      try {
        const res = await api('/api/ai/assistant', {
          method: 'POST',
          body: JSON.stringify({
            question: text,
            imageDataUrl: sentImage,
            history: toolsState.aiMessages.slice(-6).map((m) => ({ role: m.role, content: m.content })),
            track: getTrack(),
            ...toolsState.aiOpts,
          }),
        });
        toolsState.aiMessages.push({
          role: 'assistant',
          content: res.answer,
          agentTrace: res.agentTrace || [],
          sources: res.sources || [],
          diagramTopic: res.shouldOfferDiagram ? res.diagramTopic : '',
        });
        if (res.shouldOfferDiagram && toolsState.aiOpts.generateDiagram) {
          toolsState.diagramTopic = res.diagramTopic || text;
        }
        persistAiChat(api);
      } catch (err) {
        toolsState.aiMessages.push({
          role: 'assistant',
          content: `**Error:** ${err.message}`,
          agentTrace: [],
          sources: [],
        });
      } finally {
        toolsState.aiLoading = false;
        rerender();
        setTimeout(() => {
          const f = document.getElementById('aiChatFeed');
          if (f) f.scrollTop = f.scrollHeight;
        }, 40);
      }
    },
    setNewsField(k, v) {
      toolsState[k] = v;
    },
    async handleNewspaperUpload(fileList) {
      const files = [...(fileList || [])];
      if (!files.length) return;
      try {
        toolsState.newsImages = [];
        let combinedText = '';
        for (const f of files) {
          if (f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')) {
            toolsState.newsTitle = toolsState.newsTitle || f.name.replace(/\.pdf$/i, '');
            const res = await extractPdfClientSide(f, (msg) => {
              toolsState.newsPdfStatus = msg;
              const el = document.querySelector('#viewContainer');
              if (el) rerender();
            });
            combinedText += '\n' + res.text;
            toolsState.newsImages.push(...res.images);
          } else if (f.type.startsWith('image/')) {
            const url = await readFileAsDataUrl(f);
            toolsState.newsImages.push(url);
            toolsState.newsPdfStatus = `${toolsState.newsImages.length} newspaper page image(s) attached for AI Vision.`;
          }
        }
        if (combinedText.trim()) toolsState.newsText = combinedText.trim().slice(0, 32000);
        toast('Newspaper loaded! Click "Analyze for Prelims & Mains + Build Quiz".', 'success');
        rerender();
      } catch (err) {
        toolsState.newsPdfStatus = `PDF parse fallback: ${err.message} (you can paste text or upload page images!)`;
        toast(err.message, 'error');
        rerender();
      }
    },
    async fetchLiveGoogleNews(query) {
      const q = (query || toolsState.newsLiveQuery || 'India UPSC economy polity').trim();
      toolsState.newsLiveQuery = q;
      toast('Fetching live Google News headlines...', 'info');
      try {
        const res = await api(`/api/news/live?q=${encodeURIComponent(q)}&limit=14`);
        toolsState.newsLiveFeed = res.articles || [];
        toast(`Fetched ${toolsState.newsLiveFeed.length} live headlines!`, 'success');
        rerender();
      } catch (err) {
        toast(err.message, 'error');
      }
    },
    async lookupWikipedia(query) {
      const q = (query || '').trim();
      if (!q) return;
      toast(`Searching Wikipedia for "${q.slice(0, 32)}"...`, 'info');
      try {
        const res = await api(`/api/wiki/search?q=${encodeURIComponent(q)}`);
        toolsState.newsWikiResults = res.articles || [];
        rerender();
      } catch (err) {
        toast(err.message, 'error');
      }
    },
    async runNewspaperAnalysis(useLiveOnly) {
      const title = document.getElementById('newsTitleInput')?.value || toolsState.newsTitle || 'Daily Edition';
      const text = document.getElementById('newsTextInput')?.value || toolsState.newsText || '';
      const focusArea = document.getElementById('newsFocusInput')?.value || toolsState.newsFocus || '';
      const quizCount = Number(document.getElementById('newsQuizCount')?.value || toolsState.newsQuizCount || 10);

      toolsState.newsTitle = title;
      toolsState.newsText = text;
      toolsState.newsFocus = focusArea;
      toolsState.newsQuizCount = quizCount;
      toolsState.newsLoading = true;
      toolsState.newsQuizAnswers = {};
      toolsState.newsQuizSubmitted = false;
      rerender();

      try {
        const res = await api('/api/news/analyze', {
          method: 'POST',
          body: JSON.stringify({
            title,
            text: useLiveOnly ? '' : text,
            pageImages: useLiveOnly ? [] : toolsState.newsImages,
            enrichLiveNews: useLiveOnly,
            focusArea,
            quizCount,
          }),
        });
        toolsState.newsAnalysis = res.analysis;
        if (res.analysis?.liveHeadlines?.length) toolsState.newsLiveFeed = res.analysis.liveHeadlines;
        if (res.savedNoteId) {
          toolsState.savedNotes.unshift({
            id: res.savedNoteId,
            editionTitle: res.analysis.editionTitle || title,
            focusArea,
            executiveSummary: res.analysis.executiveSummary || '',
            analysis: res.analysis,
            createdAt: res.createdAt || new Date().toISOString(),
          });
        }
        toast('Newspaper analysis & MCQ quiz saved to Supabase!', 'success');
      } catch (err) {
        toast(`Analysis failed: ${err.message}`, 'error');
      } finally {
        toolsState.newsLoading = false;
        rerender();
      }
    },
    pickNewsQuiz(idx, opt) {
      if (toolsState.newsQuizSubmitted) return;
      toolsState.newsQuizAnswers[idx] = opt;
      rerender();
    },
    submitNewsQuiz() {
      toolsState.newsQuizSubmitted = true;
      toast(`Quiz graded! Score: ${computeNewsQuizScore()}`, 'success');
      rerender();
    },
    downloadNotesMarkdown() {
      const a = toolsState.newsAnalysis;
      if (!a) return;
      const lines = [
        `# ${a.editionTitle}`,
        `\n> ${a.executiveSummary || ''}\n`,
        `## Prelims High-Yield Facts`,
        ...(a.prelimsNews || []).flatMap((p) => [
          `\n### [${p.category}] ${p.headline}`,
          ...(p.facts || []).map((f) => `- ${f}`),
          p.trapToWatch ? `- **Trap:** ${p.trapToWatch}` : '',
        ]),
        `\n## Mains Editorials & Issues`,
        ...(a.mainsEditorials || []).flatMap((e) => [
          `\n### [${e.gsPaper}] ${e.title}`,
          `${e.context || ''}`,
          `**Arguments:**`,
          ...(e.keyArguments || []).map((x) => `- ${x}`),
          `**Way Forward:**`,
          ...(e.wayForward || []).map((x) => `- ${x}`),
          `**Sample Q:** ${e.sampleMainsQuestion || ''}`,
        ]),
      ];
      const blob = new Blob([lines.join('\n')], { type: 'text/markdown' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${(a.editionTitle || 'notes').replace(/[^a-z0-9]+/gi, '_')}.md`;
      link.click();
      URL.revokeObjectURL(url);
    },
    setDiagramStyle(v) {
      toolsState.diagramStyle = v;
    },
    openSavedNote(id) {
      const n = toolsState.savedNotes.find((x) => x.id === id);
      if (n) {
        toolsState.newsAnalysis = n.analysis;
        toolsState.newsQuizAnswers = {};
        toolsState.newsQuizSubmitted = false;
        rerender();
      }
    },
    async deleteSavedNote(id) {
      if (!confirm('Delete this saved newspaper analysis?')) return;
      await api(`/api/news/saved/${encodeURIComponent(id)}`, { method: 'DELETE' }).catch(() => {});
      toolsState.savedNotes = toolsState.savedNotes.filter((x) => x.id !== id);
      toast('Saved note deleted.', 'info');
      rerender();
    },
    selectPresetDiagram(id) {
      const p = toolsState.diagramPresets.find((x) => x.id === id);
      if (p) {
        toolsState.activeDiagram = p;
        rerender();
      }
    },
    selectSavedDiagram(id) {
      const d = toolsState.savedDiagrams.find((x) => x.id === id);
      if (d) {
        toolsState.activeDiagram = d;
        rerender();
      }
    },
    async deleteSavedDiagram(id) {
      if (!confirm('Delete this saved diagram?')) return;
      await api(`/api/diagrams/saved/${encodeURIComponent(id)}`, { method: 'DELETE' }).catch(() => {});
      toolsState.savedDiagrams = toolsState.savedDiagrams.filter((x) => x.id !== id);
      toast('Saved diagram deleted.', 'info');
      rerender();
    },
    toggleDiagramCode() {
      toolsState.showDiagramCode = !toolsState.showDiagramCode;
      rerender();
    },
    applyEditedSvg() {
      const code = document.getElementById('diagramCodeEditor')?.value || '';
      if (code.includes('<svg') && code.includes('</svg>')) {
        toolsState.activeDiagram = { ...toolsState.activeDiagram, svg: code };
        toast('Updated diagram preview!', 'success');
        rerender();
      } else {
        toast('SVG code must contain <svg>...</svg>', 'error');
      }
    },
    async openDiagramForTopic(topic) {
      toolsState.diagramTopic = topic;
      toolsState.aiDrawerOpen = false;
      navigate('diagrams');
      await window.Tools.generateDiagram(topic);
    },
    async generateDiagram(overrideTopic) {
      const topic = (overrideTopic !== undefined ? overrideTopic : document.getElementById('diagramTopicInput')?.value || toolsState.diagramTopic).trim();
      if (!topic) return toast('Enter a topic to draw!', 'error');
      toolsState.diagramTopic = topic;
      toolsState.diagramLoading = true;
      rerender();
      try {
        const res = await api('/api/diagrams/generate', {
          method: 'POST',
          body: JSON.stringify({ topic, style: toolsState.diagramStyle, track: getTrack() }),
        });
        toolsState.activeDiagram = res.diagram;
        if (res.diagram?.id) {
          toolsState.savedDiagrams = [res.diagram, ...(toolsState.savedDiagrams || []).filter((d) => d.id !== res.diagram.id)];
        }
        toast('Visual diagram created & saved to Supabase!', 'success');
      } catch (err) {
        toast(`Diagram error: ${err.message}`, 'error');
      } finally {
        toolsState.diagramLoading = false;
        rerender();
      }
    },
    downloadSvg() {
      const d = toolsState.activeDiagram;
      if (!d) return;
      const blob = new Blob([d.svg], { type: 'image/svg+xml' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${(d.title || 'diagram').replace(/[^a-z0-9]+/gi, '_')}.svg`;
      a.click();
      URL.revokeObjectURL(url);
    },
    downloadPng() {
      const d = toolsState.activeDiagram;
      if (!d) return;
      const img = new Image();
      const svgBlob = new Blob([d.svg], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(svgBlob);
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = 1920;
        canvas.height = 1080;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        URL.revokeObjectURL(url);
        const pngUrl = canvas.toDataURL('image/png');
        const a = document.createElement('a');
        a.href = pngUrl;
        a.download = `${(d.title || 'diagram').replace(/[^a-z0-9]+/gi, '_')}.png`;
        a.click();
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        toast('Could not convert SVG to PNG in this browser; download SVG instead.', 'error');
      };
      img.src = url;
    },
  };

  // Global clipboard paste support for screenshots directly inside the AI assistant!
  document.addEventListener('paste', async (e) => {
    const active = document.activeElement?.id === 'aiPromptInput' || toolsState.aiDrawerOpen;
    if (!active) return;
    const items = [...(e.clipboardData?.items || [])];
    const imgItem = items.find((it) => it.type.startsWith('image/'));
    if (imgItem) {
      const file = imgItem.getAsFile();
      if (file) {
        toolsState.aiImageDataUrl = await readFileAsDataUrl(file);
        toolsState.aiImageName = 'Pasted screenshot';
        toast('Screenshot pasted into ExamForge AI!', 'success');
        rerender();
      }
    }
  });
}
