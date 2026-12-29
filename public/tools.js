// ExamForge Universal AI Tools:
// 1. Multi-Agent AI Mentor (Theme-Aligned Cards + Spoiler-Free Interactive MCQs + Inline Diagrams + Web/Wiki/News/Vision)
// 2. Newspaper PDF & Live Google News Analyzer (Prelims + Mains Notes + Auto-Quiz + Wiki Lookup)
// 3. Code-to-Diagram Visual Studio (Deterministic Collision-Free SVG Engine, Code Editor, SVG/PNG Export)

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function inlineMd(text) {
  return esc(text || '')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    .replace(/`([^`]+)`/g, '<code style="background:var(--surface-alt);border:1px solid var(--border);padding:1px 5px;border-radius:4px;font-size:12px;">$1</code>')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer" style="color:var(--primary);font-weight:650;">$1</a>');
}

/**
 * Upgraded Markdown renderer with:
 * - GFM tables inside .table-scroll
 * - Collapsible spoiler guard for legacy Answer:/Explanation: lines inside MCQs
 * - Clean theme-aware styling
 */
function renderMarkdown(md) {
  const src = String(md || '');
  const blocks = [];
  let text = src.replace(/```([\s\S]*?)```/g, (_, code) => {
    const idx = blocks.length;
    blocks.push(`<pre style="background:#0f172a;color:#e2e8f0;padding:10px;border-radius:8px;overflow:auto;font-size:12px;"><code>${esc(code.trim())}</code></pre>`);
    return `@@BLOCK_${idx}@@`;
  });

  // Hide inline spoiler Answer / Explanation blocks in fallback markdown responses
  text = text.replace(
    /(?:^|\n)((?:\*\*|###?\s*)?(?:Correct\s+Answer|Answer|Ans)\s*[:\-–][\s\S]*?(?=\n(?:###?\s+|Q\.?\s*\d+|\*\*Q\d)|$))/gi,
    (match, body) => {
      const idx = blocks.length;
      blocks.push(
        `<details class="ai-spoiler"><summary>👁 Show Answer & Explanation</summary><div style="margin-top:6px;font-size:12.5px;">${inlineMd(body.trim()).replace(/\n/g, '<br/>')}</div></details>`
      );
      return `\n@@BLOCK_${idx}@@\n`;
    }
  );

  // Convert Markdown pipe tables
  text = text.replace(
    /(?:^|\n)(\|.+\|\n\|[\s:\-|]+\|\n(?:\|.+\|\n?)+)/g,
    (_, tableStr) => {
      const rows = tableStr.trim().split('\n').filter((r) => r.trim().startsWith('|'));
      if (rows.length < 2) return tableStr;
      const parseRow = (r) => r.replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
      const headers = parseRow(rows[0]);
      const dataRows = rows.slice(2).map(parseRow);
      const idx = blocks.length;
      blocks.push(
        `<div class="table-scroll"><table class="ai-table"><thead><tr>${headers.map((h) => `<th>${inlineMd(h)}</th>`).join('')}</tr></thead><tbody>${dataRows
          .map((dr) => `<tr>${headers.map((_, i) => `<td>${inlineMd(dr[i] || '')}</td>`).join('')}</tr>`)
          .join('')}</tbody></table></div>`
      );
      return `\n@@BLOCK_${idx}@@\n`;
    }
  );

  let html = esc(text)
    .replace(/^####\s+(.+)$/gm, '<h4>$1</h4>')
    .replace(/^###\s+(.+)$/gm, '<h3>$1</h3>')
    .replace(/^##\s+(.+)$/gm, '<h3>$1</h3>')
    .replace(/^#\s+(.+)$/gm, '<h3>$1</h3>')
    .replace(/^&gt;\s+(.+)$/gm, '<div class="ai-callout">$1</div>')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    .replace(/`([^`]+)`/g, '<code style="background:var(--surface-alt);border:1px solid var(--border);padding:1px 5px;border-radius:4px;font-size:12px;">$1</code>')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer" style="color:var(--primary);font-weight:650;">$1</a>')
    .replace(/^\s*[-*•]\s+(.+)$/gm, '<li>$1</li>')
    .replace(/(<li>.*<\/li>\n?)+/g, (m) => `<ul>${m}</ul>`)
    .replace(/\n{2,}/g, '</p><p style="margin:6px 0;">')
    .replace(/\n/g, '<br/>');

  html = html.replace(/@@BLOCK_(\d+)@@/g, (_, i) => blocks[Number(i)] || '');
  return html;
}

export const toolsState = {
  // Multi-Agent Assistant
  aiDrawerOpen: false,
  aiMessages: [
    {
      role: 'assistant',
      structured: {
        title: 'Welcome to ExamForge Multi-Agent AI Mentor',
        examBadge: 'Live Web • Wiki • News • Diagrams',
        coreTakeaway:
          'I run parallel specialist agents grounded in Live Web Search, Wikipedia, Google News, your saved syllabus, and GPT-5 Vision — rendered in clean ExamForge study cards matching your active exam theme.',
        keyFacts: [
          { label: 'Theme-Synced', value: 'Adapts cleanly to UP TGT & UPSC CSE' },
          { label: 'Spoiler-Free MCQs', value: 'Answers hidden until you pick or reveal' },
          { label: 'Inline Diagrams', value: 'Collision-free SVGs right inside chat' },
        ],
        sections: [
          {
            heading: 'Try Asking Me',
            badge: 'Quick Start',
            bullets: [
              'Explain **Powers of the President of India** with a diagram and 2 Prelims MCQs',
              'Compare **Ordinary Bill vs Money Bill** in a table with a diagram',
              '**Upload or paste (`Ctrl+V`) a screenshot** of any MCQ, chart, or editorial',
            ],
          },
        ],
        mcqs: [],
      },
      content: 'Welcome to ExamForge Multi-Agent AI Mentor.',
      agentTrace: [],
      sources: [],
    },
  ],
  aiMcqState: {}, // { `${msgIdx}_${qIdx}`: { selected: 'A'|null, revealed: boolean } }
  aiDraft: '',
  aiImageDataUrl: null,
  aiImageName: '',
  aiLoading: false,
  aiDiagramGeneratingIdx: null,
  aiOpts: { includeWeb: true, includeWiki: true, includeNews: true, generateDiagram: false },
  lightboxDiagram: null,
  // Newspaper Analyzer
  newsTitle: '',
  newsFocus: '',
  newsText: '',
  newsImages: [],
  newsPdfStatus: '',
  newsQuizCount: 10,
  newsLoading: false,
  newsAnalysis: null,
  activeNoteId: null,
  editingNoteId: null,
  editingNoteDraft: '',
  newsHistorySearch: '',
  newsCloudSynced: null,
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

function renderMcqCard(q, msgIdx, qIdx) {
  const key = `${msgIdx}_${qIdx}`;
  const st = toolsState.aiMcqState[key] || { selected: null, revealed: false };
  const graded = Boolean(st.selected || st.revealed);
  const correctKey = String(q.correctOption || 'A').toUpperCase();
  const isRight = st.selected && st.selected === correctKey;

  return `
    <div class="ai-mcq-card">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
        <span class="ai-exam-badge">🎯 Practice Q.${qIdx + 1}${q.tag ? ` • ${esc(q.tag)}` : ''}</span>
        <span class="badge ${q.difficulty === 'hard' ? 'badge-crimson' : q.difficulty === 'easy' ? 'badge-emerald' : 'badge-amber'}">${esc(q.difficulty || 'medium')}</span>
      </div>
      <div class="ai-mcq-stem">${inlineMd(q.question)}</div>
      ${
        q.statements?.length
          ? `<div class="ai-mcq-statements">${q.statements.map((stmt) => `<div>${inlineMd(stmt)}</div>`).join('')}</div>`
          : ''
      }
      <div class="ai-mcq-options">
        ${['A', 'B', 'C', 'D']
          .map((opt) => {
            let cls = 'ai-mcq-opt';
            if (graded) {
              if (opt === correctKey) cls += ' is-correct';
              else if (opt === st.selected) cls += ' is-wrong';
              else cls += ' is-dimmed';
            }
            return `<button class="${cls}" ${graded ? 'disabled' : ''} onclick="Tools.pickAiMcq(${msgIdx}, ${qIdx}, '${opt}')">
              <strong>(${opt})</strong>
              <span style="flex:1;">${inlineMd(q.options?.[opt] || '')}</span>
              ${graded && opt === correctKey ? '<span>✓</span>' : ''}
              ${graded && opt === st.selected && opt !== correctKey ? '<span>✕</span>' : ''}
            </button>`;
          })
          .join('')}
      </div>
      <div class="ai-mcq-footer">
        <div style="font-size:12px;font-weight:750;">
          ${
            st.selected
              ? isRight
                ? `<span style="color:var(--emerald);">✅ Spot on! Correct (${correctKey})</span>`
                : `<span style="color:var(--crimson);">❌ Not quite — you picked (${st.selected}), correct is (${correctKey})</span>`
              : st.revealed
              ? `<span style="color:var(--primary);">Correct Answer: (${correctKey})</span>`
              : `<span style="color:var(--text-soft);">Answer hidden — tap an option to test yourself</span>`
          }
        </div>
        <div style="display:flex;gap:6px;">
          ${
            graded
              ? `<button class="btn btn-outline btn-sm" style="padding:3px 9px;font-size:11.5px;" onclick="Tools.resetAiMcq(${msgIdx}, ${qIdx})">↻ Retry</button>`
              : `<button class="btn btn-outline btn-sm" style="padding:3px 9px;font-size:11.5px;" onclick="Tools.toggleAiMcqReveal(${msgIdx}, ${qIdx})">👁 Reveal Answer</button>`
          }
        </div>
      </div>
      ${
        graded && q.explanation
          ? `<div class="ai-callout tip" style="margin-top:8px;"><strong>Explanation:</strong> ${inlineMd(q.explanation)}</div>`
          : ''
      }
    </div>
  `;
}

function renderInlineDiagram(diag, msgIdx) {
  if (!diag?.svg) return '';
  return `
    <div class="ai-inline-diagram">
      <div class="ai-inline-diagram-bar">
        <span>🎨 ${esc(diag.title || 'Visual Diagram')}</span>
        <div style="display:flex;gap:5px;flex-wrap:wrap;">
          <button class="btn btn-outline btn-sm" style="padding:3px 8px;font-size:11px;" onclick="Tools.openDiagramLightbox(${msgIdx})">🔍 Expand</button>
          <button class="btn btn-outline btn-sm" style="padding:3px 8px;font-size:11px;" onclick="Tools.downloadMessageSvg(${msgIdx})">⬇ SVG</button>
          <button class="btn btn-outline btn-sm" style="padding:3px 8px;font-size:11px;" onclick="Tools.downloadMessagePng(${msgIdx})">⬇ PNG</button>
          <button class="btn btn-outline btn-sm" style="padding:3px 8px;font-size:11px;" onclick="Tools.editMessageDiagramInStudio(${msgIdx})">⟨/⟩ Studio</button>
        </div>
      </div>
      <div class="ai-inline-diagram-canvas">${diag.svg}</div>
    </div>
  `;
}

function renderStructuredCard(m, msgIdx) {
  const st = m.structured;
  const totalSec = m.agentTrace?.length
    ? (m.agentTrace.reduce((acc, t) => acc + (t.ms || 0), 0) / 1000).toFixed(1)
    : null;

  return `
    ${
      m.agentTrace?.length
        ? `<details class="agent-trace-details">
            <summary>⚡ ${m.agentTrace.length} Agents Executed${totalSec ? ` • ${totalSec}s` : ''} ▾</summary>
            <div class="agent-trace-strip">
              ${m.agentTrace
                .map(
                  (tr) =>
                    `<span class="agent-chip ${tr.status === 'empty' ? 'empty' : ''}" title="${esc(tr.summary)}">${tr.icon} ${esc(tr.agent)} (${(tr.ms / 1000).toFixed(1)}s)</span>`
                )
                .join('')}
            </div>
          </details>`
        : ''
    }

    <div class="ai-card-header">
      <h3 class="ai-card-title">${esc(st.title || 'ExamForge Brief')}</h3>
      ${st.examBadge ? `<span class="ai-exam-badge">${esc(st.examBadge)}</span>` : ''}
    </div>

    ${
      st.coreTakeaway
        ? `<div class="ai-takeaway">
             <div class="ai-takeaway-label">Core Takeaway</div>
             <div>${inlineMd(st.coreTakeaway)}</div>
           </div>`
        : ''
    }

    ${
      st.keyFacts?.length
        ? `<div class="ai-facts-grid">
             ${st.keyFacts
               .map(
                 (f) => `
               <div class="ai-fact-tile">
                 <span class="ai-fact-label">${esc(f.label)}</span>
                 <span class="ai-fact-value">${inlineMd(f.value)}</span>
               </div>`
               )
               .join('')}
           </div>`
        : ''
    }

    ${m.diagram ? renderInlineDiagram(m.diagram, msgIdx) : ''}

    ${(st.sections || [])
      .map(
        (sec) => `
      <div class="ai-section-card">
        <div class="ai-section-head">
          <h4 class="ai-section-title">${esc(sec.heading)}</h4>
          ${sec.badge ? `<span class="ai-exam-badge" style="font-size:10px;padding:2px 8px;">${esc(sec.badge)}</span>` : ''}
        </div>
        ${sec.summary ? `<div style="font-size:12.6px;color:var(--text-muted);margin-bottom:5px;">${inlineMd(sec.summary)}</div>` : ''}
        ${
          sec.bullets?.length
            ? `<ul class="ai-section-bullets">${sec.bullets.map((b) => `<li>${inlineMd(b)}</li>`).join('')}</ul>`
            : ''
        }
        ${
          sec.table?.headers?.length && sec.table?.rows?.length
            ? `<div class="table-scroll">
                 <table class="ai-table">
                   <thead><tr>${sec.table.headers.map((h) => `<th>${inlineMd(h)}</th>`).join('')}</tr></thead>
                   <tbody>${sec.table.rows
                     .map((r) => `<tr>${sec.table.headers.map((_, i) => `<td>${inlineMd(r[i] || '')}</td>`).join('')}</tr>`)
                     .join('')}</tbody>
                 </table>
               </div>`
            : ''
        }
        ${
          sec.callout?.text
            ? `<div class="ai-callout ${sec.callout.type === 'tip' ? 'tip' : ''}">${inlineMd(sec.callout.text)}</div>`
            : ''
        }
      </div>`
      )
      .join('')}

    ${st.examTrap ? `<div class="ai-trap-card"><strong>⚠ Exam Trap to Watch:</strong> ${inlineMd(st.examTrap)}</div>` : ''}

    ${
      st.mainsAngle
        ? `<div class="ai-mains-card">
             <div class="ai-section-head">
               <h4 class="ai-section-title">📝 Mains / Analytical Perspective</h4>
               ${st.mainsAngle.gsPaper ? `<span class="ai-exam-badge">${esc(st.mainsAngle.gsPaper)}</span>` : ''}
             </div>
             <div class="ai-mains-grid">
               ${
                 st.mainsAngle.arguments?.length
                   ? `<div><div class="theory-section-label">Key Arguments</div><ul class="ai-section-bullets">${st.mainsAngle.arguments.map((x) => `<li>${inlineMd(x)}</li>`).join('')}</ul></div>`
                   : ''
               }
               ${
                 st.mainsAngle.wayForward?.length
                   ? `<div><div class="theory-section-label">Way Forward</div><ul class="ai-section-bullets">${st.mainsAngle.wayForward.map((x) => `<li>${inlineMd(x)}</li>`).join('')}</ul></div>`
                   : ''
               }
             </div>
             ${
               st.mainsAngle.keywords?.length
                 ? `<div style="display:flex;gap:5px;flex-wrap:wrap;margin-top:8px;">${st.mainsAngle.keywords.map((k) => `<span class="agent-chip">${esc(k)}</span>`).join('')}</div>`
                 : ''
             }
             ${
               st.mainsAngle.practiceQuestion
                 ? `<div class="ai-callout" style="margin-top:8px;"><strong>Practice Question:</strong> ${inlineMd(st.mainsAngle.practiceQuestion)}</div>`
                 : ''
             }
           </div>`
        : ''
    }

    ${
      st.mcqs?.length
        ? `<div class="ai-mcq-deck">
             <div style="font-size:12px;font-weight:850;color:var(--primary);text-transform:uppercase;letter-spacing:0.4px;">Quick Self-Test (${st.mcqs.length} MCQ${st.mcqs.length > 1 ? 's' : ''} — Answers Hidden)</div>
             ${st.mcqs.map((q, qi) => renderMcqCard(q, msgIdx, qi)).join('')}
           </div>`
        : ''
    }

    ${
      msgIdx > 0
        ? `<div class="ai-action-row">
             <button class="btn btn-outline btn-sm" style="padding:4px 10px;font-size:11.5px;" onclick="Tools.generateDiagramInMessage(${msgIdx})" ${toolsState.aiDiagramGeneratingIdx === msgIdx ? 'disabled' : ''}>
               ${toolsState.aiDiagramGeneratingIdx === msgIdx ? '<span class="spinner dark" style="width:12px;height:12px;"></span> Drawing...' : m.diagram ? '🔄 Redraw Diagram' : '🎨 Draw Diagram Here'}
             </button>
             <button class="btn btn-outline btn-sm" style="padding:4px 10px;font-size:11.5px;" onclick="Tools.copyAiMessage(${msgIdx})">📋 Copy Notes</button>
           </div>`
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
    }
  `;
}

export function renderAiChatHtml(compact = false) {
  const s = toolsState;
  return `
    <div class="ai-shell" style="height:${compact ? '100%' : 'calc(100dvh - 150px)'};min-height:420px;border:${compact ? 'none' : '1px solid var(--border)'};border-radius:${compact ? '0' : '14px'};">
      <div class="ai-shell-header">
        <div class="ai-shell-header-meta">
          <div class="ai-shell-title">🤖 ExamForge Multi-Agent AI Mentor</div>
          <div class="ai-shell-subtitle">Web • Wikipedia • Google News • Syllabus • Vision • Inline Diagrams</div>
        </div>
        <div style="display:flex;gap:6px;flex-shrink:0;">
          <button class="btn btn-sm" style="background:rgba(255,255,255,0.18);color:#fff;border:1px solid rgba(255,255,255,0.32);padding:4px 9px;font-size:11.5px;" onclick="Tools.clearAiChat()">Clear</button>
          ${compact ? `<button class="btn btn-sm" style="background:rgba(255,255,255,0.18);color:#fff;border:none;padding:4px 10px;" onclick="Tools.toggleAiDrawer(false)" title="Close">✕</button>` : ''}
        </div>
      </div>

      <div class="ai-toolbar">
        <label><input type="checkbox" ${s.aiOpts.includeWeb ? 'checked' : ''} onchange="Tools.setAiOpt('includeWeb', this.checked)" /> 🌐 Live Web</label>
        <label><input type="checkbox" ${s.aiOpts.includeWiki ? 'checked' : ''} onchange="Tools.setAiOpt('includeWiki', this.checked)" /> 📚 Wikipedia</label>
        <label><input type="checkbox" ${s.aiOpts.includeNews ? 'checked' : ''} onchange="Tools.setAiOpt('includeNews', this.checked)" /> 📰 Google News</label>
        <label><input type="checkbox" ${s.aiOpts.generateDiagram ? 'checked' : ''} onchange="Tools.setAiOpt('generateDiagram', this.checked)" /> 🎨 Auto-Diagram</label>
      </div>

      <div class="ai-chat-feed" id="aiChatFeed">
        ${s.aiMessages
          .map(
            (m, msgIdx) => `
          <div class="ai-bubble ${m.role}">
            ${
              m.role === 'user'
                ? `${m.imageDataUrl ? `<img src="${m.imageDataUrl}" alt="Attached" style="max-width:220px;max-height:150px;border-radius:8px;margin-bottom:8px;display:block;border:1px solid rgba(255,255,255,0.28);" />` : ''}<div style="white-space:pre-line;">${esc(m.content)}</div>`
                : m.structured
                ? renderStructuredCard(m, msgIdx)
                : `${
                    m.agentTrace?.length
                      ? `<details class="agent-trace-details">
                          <summary>⚡ ${m.agentTrace.length} Agents Executed ▾</summary>
                          <div class="agent-trace-strip">
                            ${m.agentTrace
                              .map(
                                (tr) =>
                                  `<span class="agent-chip ${tr.status === 'empty' ? 'empty' : ''}" title="${esc(tr.summary)}">${tr.icon} ${esc(tr.agent)} (${(tr.ms / 1000).toFixed(1)}s)</span>`
                              )
                              .join('')}
                          </div>
                        </details>`
                      : ''
                  }
                  ${m.diagram ? renderInlineDiagram(m.diagram, msgIdx) : ''}
                  <div class="ai-md">${renderMarkdown(m.content)}</div>
                  <div class="ai-action-row">
                    <button class="btn btn-outline btn-sm" style="padding:4px 10px;font-size:11.5px;" onclick="Tools.generateDiagramInMessage(${msgIdx})" ${s.aiDiagramGeneratingIdx === msgIdx ? 'disabled' : ''}>
                      ${s.aiDiagramGeneratingIdx === msgIdx ? '<span class="spinner dark" style="width:12px;height:12px;"></span> Drawing...' : m.diagram ? '🔄 Redraw Diagram' : '🎨 Draw Diagram Here'}
                    </button>
                    <button class="btn btn-outline btn-sm" style="padding:4px 10px;font-size:11.5px;" onclick="Tools.copyAiMessage(${msgIdx})">📋 Copy Notes</button>
                  </div>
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
            ? `<div class="ai-bubble assistant" style="display:flex;align-items:center;gap:12px;">
                 <div class="spinner dark"></div>
                 <div><strong>Running Multi-Agent Pipeline...</strong><div style="font-size:11.5px;color:var(--text-soft);">Planner → Web + Wikipedia + Google News + Syllabus${s.aiOpts.generateDiagram ? ' + Diagram' : ''} → Structured Cards</div></div>
               </div>`
            : ''
        }
      </div>

      <div class="ai-composer">
        ${
          s.aiImageDataUrl
            ? `<div style="display:flex;align-items:center;gap:10px;padding:6px 10px;background:var(--primary-light);border:1px solid var(--primary-border);border-radius:8px;margin-bottom:8px;">
                <img src="${s.aiImageDataUrl}" style="width:42px;height:42px;object-fit:cover;border-radius:6px;" />
                <span style="font-size:12px;font-weight:700;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(s.aiImageName || 'Screenshot attached')} (GPT-5 Vision Ready)</span>
                <button class="btn btn-outline btn-sm" onclick="Tools.clearAiImage()">✕</button>
              </div>`
            : ''
        }
        <div class="ai-composer-row">
          <label class="btn btn-outline btn-sm" style="height:42px;width:42px;padding:0;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;" title="Upload screenshot or photo of a question/diagram">
            📷
            <input type="file" accept="image/*" style="display:none;" onchange="Tools.handleAiImageUpload(this.files[0])" />
          </label>
          <textarea id="aiPromptInput" class="input" rows="2" placeholder="Ask anything, request a diagram, or paste (Ctrl+V) a screenshot..." onkeydown="if(event.key==='Enter' && !event.shiftKey){event.preventDefault(); Tools.sendAiMessage();}">${esc(s.aiDraft)}</textarea>
          <button class="btn btn-primary" style="height:42px;padding:0 16px;" ${s.aiLoading ? 'disabled' : ''} onclick="Tools.sendAiMessage()">Send ➤</button>
        </div>
      </div>
    </div>
  `;
}

function renderLightbox() {
  const d = toolsState.lightboxDiagram;
  if (!d) return '';
  return `
    <div class="diagram-lightbox no-print" onclick="if(event.target===this) Tools.closeDiagramLightbox()">
      <div class="diagram-lightbox-inner">
        <div class="ai-shell-header">
          <div class="ai-shell-title">🎨 ${esc(d.title || 'Visual Diagram')}</div>
          <div style="display:flex;gap:6px;flex-shrink:0;">
            <button class="btn btn-sm" style="background:rgba(255,255,255,0.2);color:#fff;border:1px solid rgba(255,255,255,0.32);" onclick="Tools.downloadSvgRaw()">⬇ SVG</button>
            <button class="btn btn-sm" style="background:rgba(255,255,255,0.2);color:#fff;border:1px solid rgba(255,255,255,0.32);" onclick="Tools.downloadPngRaw()">⬇ PNG</button>
            <button class="btn btn-sm" style="background:rgba(255,255,255,0.2);color:#fff;border:none;" onclick="Tools.closeDiagramLightbox()">✕</button>
          </div>
        </div>
        <div class="diagram-lightbox-body">${d.svg}</div>
      </div>
    </div>
  `;
}

export function renderAiDrawer() {
  return `${toolsState.aiDrawerOpen ? `<div class="ai-drawer no-print">${renderAiChatHtml(true)}</div>` : ''}${renderLightbox()}`;
}

export function renderAiPageView(root) {
  root.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">ExamForge Multi-Agent AI Mentor</h1>
        <p class="page-desc">Structured, theme-matched study cards with live Web, Wikipedia, Google News, Saved Syllabus grounding, spoiler-free MCQs, Screenshot Vision, and inline SVG diagrams.</p>
      </div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;">
        ${[
          'Powers of the President of India with a diagram',
          'Compare Ordinary Bill vs Money Bill with diagram',
          'Explain El Niño, La Niña and IOD impact on Indian monsoon',
        ]
          .map(
            (q) =>
              `<button class="pill-filter" onclick="Tools.quickAskAi('${esc(q)}')">✨ ${esc(q.slice(0, 38))}...</button>`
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
    _toolsApi('/api/news/saved?refresh=1')
      .then((res) => {
        s.savedNotes = res.notes || [];
        s.newsCloudSynced = Boolean(res.cloudSynced);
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
        <div class="news-meta-grid" style="display:grid;grid-template-columns:1fr 120px;gap:8px;margin-bottom:8px;">
          <input id="newsTitleInput" class="input" placeholder="Edition title (e.g., The Hindu — 29 Dec 2026)" value="${esc(s.newsTitle)}" oninput="Tools.setNewsField('newsTitle', this.value)" />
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
            ? `<div style="margin-bottom:12px;padding:10px;border-radius:10px;background:var(--primary-light);border:1px solid var(--primary-border);">
                <div style="font-size:11.5px;font-weight:800;color:var(--primary);margin-bottom:6px;">📚 WIKIPEDIA STATIC BACKGROUND</div>
                ${s.newsWikiResults
                  .map(
                    (w) => `
                  <div style="margin-bottom:8px;font-size:12.5px;">
                    <a href="${esc(w.url)}" target="_blank" rel="noopener noreferrer" style="font-weight:750;color:var(--primary);">${esc(w.title)} ↗</a>
                    <div style="color:var(--text-muted);">${esc((w.extract || '').slice(0, 260))}...</div>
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

    <div class="card" style="margin-bottom:20px;">
      <div class="card-title" style="margin-bottom:14px;">
        <span style="display:inline-flex;align-items:center;gap:8px;flex-wrap:wrap;">
          <span>📚 Newspaper Analysis History (${s.savedNotes.length})</span>
          ${
            s.newsCloudSynced === true
              ? `<span class="badge badge-emerald">☁ Supabase Synced</span>`
              : s.newsCloudSynced === false
              ? `<span class="badge badge-amber" title="This server has no SUPABASE_SERVICE_ROLE_KEY configured — notes save to local SQLite only.">💾 Local SQLite Only</span>`
              : ''
          }
        </span>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
          <input id="newsHistorySearchInput" class="input" style="padding:6px 10px;font-size:12.5px;min-width:200px;" placeholder="🔍 Filter saved editions..." value="${esc(s.newsHistorySearch)}" oninput="Tools.setNewsHistorySearch(this.value)" />
          <button class="btn btn-outline btn-sm" onclick="Tools.refreshSavedNotes()">↻ Sync Cloud</button>
        </div>
      </div>
      ${
        !s.savedNotes.length
          ? `<div class="empty-state" style="padding:28px 16px;">
               <div style="font-size:32px;margin-bottom:6px;">🗞️</div>
               <div style="font-weight:750;">No saved newspaper analyses yet</div>
               <div style="font-size:12.5px;color:var(--text-soft);">Upload a PDF or analyze Live Google News above to start building your permanent Prelims & Mains archive.</div>
             </div>`
          : (() => {
              const q = String(s.newsHistorySearch || '').trim().toLowerCase();
              const filtered = q
                ? s.savedNotes.filter((n) => `${n.editionTitle} ${n.focusArea || ''} ${n.executiveSummary || ''}`.toLowerCase().includes(q))
                : s.savedNotes;
              if (!filtered.length) {
                return `<div style="padding:18px;text-align:center;color:var(--text-soft);font-size:13px;">No editions match "${esc(s.newsHistorySearch)}".</div>`;
              }
              return `<div class="news-history-grid">
                ${filtered
                  .map((n) => {
                    const isEditing = s.editingNoteId === n.id;
                    const isActive = s.activeNoteId === n.id;
                    const aObj = n.analysis || {};
                    const prelimsCount = (aObj.prelimsNews || []).length;
                    const mainsCount = (aObj.mainsEditorials || []).length;
                    const quizCount = (aObj.quiz || []).length;
                    const dt = new Date(n.createdAt);
                    const dateLabel = isNaN(dt) ? '' : dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
                    const timeLabel = isNaN(dt) ? '' : dt.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
                    const cats = [...new Set((aObj.prelimsNews || []).map((p) => p.category).filter(Boolean))].slice(0, 3);

                    return `
                      <div class="news-history-card ${isActive ? 'is-active' : ''}">
                        <div class="news-history-stripe"></div>
                        <div class="news-history-body">
                          <div class="news-history-top">
                            <span class="news-history-date">🗓 ${esc(dateLabel)}${timeLabel ? ` • ${esc(timeLabel)}` : ''}</span>
                            ${isActive ? `<span class="badge badge-emerald" style="font-size:10px;padding:2px 7px;">OPEN</span>` : ''}
                          </div>

                          ${
                            isEditing
                              ? `<div style="display:flex;flex-direction:column;gap:6px;margin:6px 0;">
                                   <input id="noteTitleEdit_${esc(n.id)}" class="input" style="padding:6px 9px;font-size:13px;font-weight:700;width:100%;" value="${esc(s.editingNoteDraft)}" oninput="Tools.setEditingNoteDraft(this.value)" onkeydown="if(event.key==='Enter'){event.preventDefault(); Tools.saveNoteTitle('${esc(n.id)}');} else if(event.key==='Escape'){Tools.cancelEditNoteTitle();}" />
                                   <div style="display:flex;gap:6px;">
                                     <button class="btn btn-primary btn-sm" style="padding:4px 10px;font-size:11.5px;" onclick="Tools.saveNoteTitle('${esc(n.id)}')">Save Title</button>
                                     <button class="btn btn-outline btn-sm" style="padding:4px 9px;font-size:11.5px;" onclick="Tools.cancelEditNoteTitle()">Cancel</button>
                                   </div>
                                 </div>`
                              : `<h4 class="news-history-title" onclick="Tools.openSavedNote('${esc(n.id)}')">${esc(n.editionTitle)}</h4>`
                          }

                          <p class="news-history-summary">${esc(n.executiveSummary || aObj.executiveSummary || 'Prelims pointers, Mains editorials, and practice quiz extracted from this edition.')}</p>

                          <div class="news-history-stats">
                            <span class="nh-stat">📰 <strong>${prelimsCount}</strong> Prelims</span>
                            <span class="nh-stat">📝 <strong>${mainsCount}</strong> Mains</span>
                            <span class="nh-stat">⚡ <strong>${quizCount}</strong> MCQs</span>
                            ${cats.map((c) => `<span class="badge badge-indigo" style="font-size:10px;padding:2px 7px;">${esc(c)}</span>`).join('')}
                          </div>

                          <div class="news-history-actions">
                            <button class="btn ${isActive ? 'btn-emerald' : 'btn-primary'} btn-sm" style="flex:1;padding:6px 10px;font-size:12px;" onclick="Tools.openSavedNote('${esc(n.id)}')">${isActive ? '✓ Viewing Notes' : 'Open Notes →'}</button>
                            <button class="btn btn-outline btn-sm" style="padding:6px 9px;font-size:12px;" onclick="Tools.startEditNoteTitle('${esc(n.id)}')" title="Rename edition">✎</button>
                            <button class="btn btn-outline btn-sm" style="padding:6px 9px;font-size:12px;color:var(--crimson);" onclick="Tools.deleteSavedNote('${esc(n.id)}')" title="Delete edition">🗑</button>
                          </div>
                        </div>
                      </div>`;
                  })
                  .join('')}
              </div>`;
            })()
      }
    </div>

    ${
      a
        ? `<div class="card" style="margin-bottom:20px;background:var(--hero-gradient);color:#fff;">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
              ${
                s.activeNoteId && s.editingNoteId === `banner_${s.activeNoteId}`
                  ? `<div style="display:flex;align-items:center;gap:8px;flex:1;min-width:240px;flex-wrap:wrap;">
                       <span style="font-size:11.5px;opacity:0.9;font-weight:800;">AI NEWSPAPER BRIEF •</span>
                       <input id="bannerNoteTitleEdit" class="input" style="flex:1;min-width:200px;color:#0f172a;background:#fff;padding:5px 10px;font-size:13.5px;font-weight:700;" value="${esc(s.editingNoteDraft)}" oninput="Tools.setEditingNoteDraft(this.value)" onkeydown="if(event.key==='Enter'){event.preventDefault(); Tools.saveNoteTitle('${esc(s.activeNoteId)}');} else if(event.key==='Escape'){Tools.cancelEditNoteTitle();}" />
                       <button class="btn btn-sm" style="background:#fff;color:var(--primary);font-weight:800;" onclick="Tools.saveNoteTitle('${esc(s.activeNoteId)}')">Save Title</button>
                       <button class="btn btn-sm" style="background:rgba(255,255,255,0.2);color:#fff;border:1px solid rgba(255,255,255,0.35);" onclick="Tools.cancelEditNoteTitle()">Cancel</button>
                     </div>`
                  : `<div style="font-size:12.5px;opacity:0.96;font-weight:800;display:inline-flex;align-items:center;gap:8px;flex-wrap:wrap;">
                       <span>AI NEWSPAPER BRIEF • ${esc(a.editionTitle)}</span>
                       ${
                         s.activeNoteId
                           ? `<button class="btn btn-sm no-print" style="background:rgba(255,255,255,0.18);color:#fff;border:1px solid rgba(255,255,255,0.32);padding:2px 8px;font-size:11px;" onclick="Tools.startEditNoteTitle('${esc(s.activeNoteId)}', true)">✎ Rename</button>`
                           : ''
                       }
                     </div>`
              }
            </div>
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
        <p class="page-desc">Deterministic collision-free SVG layout engine — zero overlapping boxes, zero clipped text, editable code & high-res PNG/SVG export.</p>
      </div>
    </div>

    <div class="card" style="margin-bottom:18px;">
      <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;">
        <input id="diagramTopicInput" class="input" style="flex:1 1 280px;" placeholder="Enter topic (e.g., Powers of President of India, Writs under Art. 32, Carbon Cycle, 1857 Revolt timeline)..." value="${esc(s.diagramTopic)}" onkeydown="if(event.key==='Enter') Tools.generateDiagram()" />
        <select class="select" onchange="Tools.setDiagramStyle(this.value)">
          ${[
            ['auto', 'Auto Best Layout'],
            ['mindmap', 'Hub & Spoke Mindmap'],
            ['flowchart', 'Flowchart'],
            ['comparison', 'Comparison Matrix'],
            ['cycle', 'Cycle Diagram'],
            ['timeline', 'Chronology Timeline'],
            ['hierarchy', 'Hierarchy / Pyramid'],
          ]
            .map(([v, l]) => `<option value="${v}" ${s.diagramStyle === v ? 'selected' : ''}>${l}</option>`)
            .join('')}
        </select>
        <button class="btn btn-primary" ${s.diagramLoading ? 'disabled' : ''} onclick="Tools.generateDiagram()">
          ${s.diagramLoading ? '<span class="spinner"></span> Drawing SVG...' : '🎨 Generate Diagram'}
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
let _fabPos = null; // Normalized { rx: 0..1, ry: 0..1 } relative to movable viewport bounds
const FAB_POS_KEY = 'examforge_ai_fab_pos';

function readLocalFabPos() {
  try {
    const raw = localStorage.getItem(FAB_POS_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw);
    if (typeof p?.rx === 'number' && typeof p?.ry === 'number') {
      return { rx: Math.min(1, Math.max(0, p.rx)), ry: Math.min(1, Math.max(0, p.ry)) };
    }
  } catch {
    // ignore
  }
  return null;
}

function applyFabPos(btn, pos) {
  if (!btn || !pos) return;
  const margin = 10;
  const w = btn.offsetWidth || 168;
  const h = btn.offsetHeight || 44;
  const vw = window.visualViewport?.width || window.innerWidth;
  const vh = window.visualViewport?.height || window.innerHeight;
  const maxX = Math.max(margin, vw - w - margin);
  const maxY = Math.max(margin, vh - h - margin);
  const left = Math.round(margin + Math.min(1, Math.max(0, pos.rx)) * (maxX - margin));
  const top = Math.round(margin + Math.min(1, Math.max(0, pos.ry)) * (maxY - margin));
  btn.style.left = `${left}px`;
  btn.style.top = `${top}px`;
  btn.style.right = 'auto';
  btn.style.bottom = 'auto';
}

export function hydrateAiFabPos(pos) {
  if (typeof pos?.rx === 'number' && typeof pos?.ry === 'number') {
    _fabPos = { rx: Math.min(1, Math.max(0, pos.rx)), ry: Math.min(1, Math.max(0, pos.ry)) };
    try {
      localStorage.setItem(FAB_POS_KEY, JSON.stringify(_fabPos));
    } catch {
      // ignore
    }
    applyFabPos(document.getElementById('aiFabBtn'), _fabPos);
  }
}

function initDraggableAiFab(api) {
  const btn = document.getElementById('aiFabBtn');
  if (!btn || btn.dataset.draggableReady === '1') return;
  btn.dataset.draggableReady = '1';

  _fabPos = _fabPos || readLocalFabPos();
  if (_fabPos) requestAnimationFrame(() => applyFabPos(btn, _fabPos));

  let dragging = false;
  let moved = false;
  let startX = 0;
  let startY = 0;
  let originLeft = 0;
  let originTop = 0;
  let activePointerId = null;

  btn.addEventListener('pointerdown', (e) => {
    if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
    activePointerId = e.pointerId;
    const rect = btn.getBoundingClientRect();
    startX = e.clientX;
    startY = e.clientY;
    originLeft = rect.left;
    originTop = rect.top;
    dragging = true;
    moved = false;
    try {
      btn.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  });

  btn.addEventListener('pointermove', (e) => {
    if (!dragging || e.pointerId !== activePointerId) return;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    if (!moved && Math.hypot(dx, dy) < 7) return;
    moved = true;
    btn.classList.add('dragging');

    const margin = 10;
    const w = btn.offsetWidth || 168;
    const h = btn.offsetHeight || 44;
    const vw = window.visualViewport?.width || window.innerWidth;
    const vh = window.visualViewport?.height || window.innerHeight;
    const maxX = Math.max(margin, vw - w - margin);
    const maxY = Math.max(margin, vh - h - margin);
    const left = Math.min(maxX, Math.max(margin, originLeft + dx));
    const top = Math.min(maxY, Math.max(margin, originTop + dy));
    btn.style.left = `${Math.round(left)}px`;
    btn.style.top = `${Math.round(top)}px`;
    btn.style.right = 'auto';
    btn.style.bottom = 'auto';
  });

  const endDrag = (e) => {
    if (!dragging || (e.pointerId !== undefined && e.pointerId !== activePointerId)) return;
    dragging = false;
    activePointerId = null;
    btn.classList.remove('dragging');
    try {
      btn.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }

    if (moved) {
      const rect = btn.getBoundingClientRect();
      const margin = 10;
      const vw = window.visualViewport?.width || window.innerWidth;
      const vh = window.visualViewport?.height || window.innerHeight;
      const maxX = Math.max(margin, vw - rect.width - margin);
      const maxY = Math.max(margin, vh - rect.height - margin);
      const rx = maxX > margin ? (rect.left - margin) / (maxX - margin) : 1;
      const ry = maxY > margin ? (rect.top - margin) / (maxY - margin) : 1;
      _fabPos = { rx: Math.round(rx * 1000) / 1000, ry: Math.round(ry * 1000) / 1000 };
      try {
        localStorage.setItem(FAB_POS_KEY, JSON.stringify(_fabPos));
      } catch {
        // ignore
      }
      api('/api/state/ai_fab_pos', { method: 'PUT', body: JSON.stringify({ value: _fabPos }) }).catch(() => {});
    } else if (e.type !== 'pointercancel') {
      window.Tools?.toggleAiDrawer();
    }
  };

  btn.addEventListener('pointerup', endDrag);
  btn.addEventListener('pointercancel', endDrag);
  btn.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      window.Tools?.toggleAiDrawer();
    }
  });

  const reclamp = () => {
    if (_fabPos) applyFabPos(btn, _fabPos);
  };
  window.addEventListener('resize', reclamp);
  window.visualViewport?.addEventListener('resize', reclamp);
}

function downloadSvgContent(svg, title) {
  const blob = new Blob([svg], { type: 'image/svg+xml' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${(title || 'diagram').replace(/[^a-z0-9]+/gi, '_')}.svg`;
  a.click();
  URL.revokeObjectURL(url);
}

function downloadPngContent(svg, title, toast) {
  const img = new Image();
  const vbMatch = String(svg).match(/viewBox=["'][\d.\-]+\s+[\d.\-]+\s+([\d.]+)\s+([\d.]+)["']/i);
  const vbW = vbMatch ? Number(vbMatch[1]) : 960;
  const vbH = vbMatch ? Number(vbMatch[2]) : 540;
  const scale = 2;
  const svgBlob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(svgBlob);
  img.onload = () => {
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(vbW * scale);
    canvas.height = Math.round(vbH * scale);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    URL.revokeObjectURL(url);
    const pngUrl = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = pngUrl;
    a.download = `${(title || 'diagram').replace(/[^a-z0-9]+/gi, '_')}.png`;
    a.click();
  };
  img.onerror = () => {
    URL.revokeObjectURL(url);
    if (toast) toast('Could not convert SVG to PNG in this browser; download SVG instead.', 'error');
  };
  img.src = url;
}

function persistAiChat(api) {
  const lean = toolsState.aiMessages.slice(-18).map((m, idx, arr) => ({
    role: m.role,
    content: m.content,
    structured: m.structured || null,
    // Keep inline SVG for the 6 most recent messages so chat reloads cleanly without bloating state
    diagram: m.diagram && idx >= arr.length - 6 ? m.diagram : null,
    agentTrace: m.agentTrace || [],
    sources: (m.sources || []).slice(0, 8),
    diagramTopic: m.diagramTopic || '',
  }));
  api('/api/state/ai_chat_history', { method: 'PUT', body: JSON.stringify({ value: lean }) }).catch(() => {});
}

export function attachToolsGlobals({ api, toast, getTrack, navigate, rerender }) {
  _toolsApi = api;
  _toolsRerender = rerender;
  initDraggableAiFab(api);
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
      toolsState.aiMcqState = {};
      persistAiChat(api);
      rerender();
    },
    clearAiImage() {
      toolsState.aiImageDataUrl = null;
      toolsState.aiImageName = '';
      rerender();
    },
    pickAiMcq(msgIdx, qIdx, opt) {
      const key = `${msgIdx}_${qIdx}`;
      if (toolsState.aiMcqState[key]?.selected) return;
      toolsState.aiMcqState[key] = { selected: opt, revealed: true };
      rerender();
    },
    toggleAiMcqReveal(msgIdx, qIdx) {
      const key = `${msgIdx}_${qIdx}`;
      const cur = toolsState.aiMcqState[key] || { selected: null, revealed: false };
      toolsState.aiMcqState[key] = { ...cur, revealed: !cur.revealed };
      rerender();
    },
    resetAiMcq(msgIdx, qIdx) {
      delete toolsState.aiMcqState[`${msgIdx}_${qIdx}`];
      rerender();
    },
    openDiagramLightbox(msgIdx) {
      const diag = toolsState.aiMessages[msgIdx]?.diagram;
      if (!diag?.svg) return;
      toolsState.lightboxDiagram = diag;
      rerender();
    },
    closeDiagramLightbox() {
      toolsState.lightboxDiagram = null;
      rerender();
    },
    downloadSvgRaw() {
      if (toolsState.lightboxDiagram) downloadSvgContent(toolsState.lightboxDiagram.svg, toolsState.lightboxDiagram.title);
    },
    downloadPngRaw() {
      if (toolsState.lightboxDiagram) downloadPngContent(toolsState.lightboxDiagram.svg, toolsState.lightboxDiagram.title, toast);
    },
    downloadMessageSvg(msgIdx) {
      const diag = toolsState.aiMessages[msgIdx]?.diagram;
      if (diag?.svg) downloadSvgContent(diag.svg, diag.title);
    },
    downloadMessagePng(msgIdx) {
      const diag = toolsState.aiMessages[msgIdx]?.diagram;
      if (diag?.svg) downloadPngContent(diag.svg, diag.title, toast);
    },
    editMessageDiagramInStudio(msgIdx) {
      const diag = toolsState.aiMessages[msgIdx]?.diagram;
      if (!diag?.svg) return;
      toolsState.activeDiagram = diag;
      toolsState.diagramTopic = diag.title || '';
      toolsState.aiDrawerOpen = false;
      navigate('diagrams');
    },
    async generateDiagramInMessage(msgIdx) {
      const msg = toolsState.aiMessages[msgIdx];
      if (!msg) return;
      const topic = msg.diagramTopic || msg.structured?.title || msg.content.slice(0, 80);
      toolsState.aiDiagramGeneratingIdx = msgIdx;
      rerender();
      try {
        const res = await api('/api/diagrams/generate', {
          method: 'POST',
          body: JSON.stringify({ topic, style: 'auto', track: getTrack() }),
        });
        msg.diagram = res.diagram;
        if (res.diagram?.id) {
          toolsState.savedDiagrams = [res.diagram, ...(toolsState.savedDiagrams || []).filter((d) => d.id !== res.diagram.id)];
        }
        persistAiChat(api);
        toast('Diagram added right inside chat!', 'success');
      } catch (err) {
        toast(`Diagram error: ${err.message}`, 'error');
      } finally {
        toolsState.aiDiagramGeneratingIdx = null;
        rerender();
      }
    },
    copyAiMessage(msgIdx) {
      const m = toolsState.aiMessages[msgIdx];
      if (!m) return;
      const text = m.content || m.structured?.coreTakeaway || '';
      navigator.clipboard?.writeText(text).then(
        () => toast('Notes copied to clipboard!', 'success'),
        () => toast('Could not copy automatically.', 'error')
      );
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
          structured: res.structured || null,
          diagram: res.diagram || null,
          agentTrace: res.agentTrace || [],
          sources: res.sources || [],
          diagramTopic: res.diagramTopic || text,
        });
        if (res.diagram?.id) {
          toolsState.savedDiagrams = [res.diagram, ...(toolsState.savedDiagrams || []).filter((d) => d.id !== res.diagram.id)];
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
            toolsState.newsTitle = f.name.replace(/\.pdf$/i, '');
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
        toolsState.activeNoteId = res.savedNoteId || null;
        toolsState.editingNoteId = null;
        toolsState.newsCloudSynced = Boolean(res.cloudSynced);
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
        if (res.cloudSynced) {
          toast('Newspaper analysis & MCQ quiz synced to Supabase!', 'success');
        } else if (res.syncError) {
          toast(`Saved locally, but Supabase sync failed: ${res.syncError}`, 'error');
        } else {
          toast('Saved to local SQLite (Supabase not configured on this server).', 'info');
        }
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
    setNewsHistorySearch(val) {
      toolsState.newsHistorySearch = val;
      rerender();
      const el = document.getElementById('newsHistorySearchInput');
      if (el) {
        el.focus();
        try {
          el.setSelectionRange(val.length, val.length);
        } catch {
          // ignore
        }
      }
    },
    async refreshSavedNotes() {
      try {
        const res = await api('/api/news/saved?refresh=1');
        toolsState.savedNotes = res.notes || [];
        toolsState.newsCloudSynced = Boolean(res.cloudSynced);
        if (toolsState.activeNoteId) {
          const cur = toolsState.savedNotes.find((x) => x.id === toolsState.activeNoteId);
          if (cur) toolsState.newsAnalysis = cur.analysis;
        }
        toast(
          res.cloudSynced
            ? `Synced ${toolsState.savedNotes.length} notes from Supabase!`
            : `Loaded ${toolsState.savedNotes.length} local notes (Supabase not configured here).`,
          res.cloudSynced ? 'success' : 'info'
        );
        rerender();
      } catch (err) {
        toast(`Sync failed: ${err.message}`, 'error');
      }
    },
    setEditingNoteDraft(val) {
      toolsState.editingNoteDraft = val;
    },
    startEditNoteTitle(id, inBanner = false) {
      const n = toolsState.savedNotes.find((x) => x.id === id);
      if (!n) return;
      toolsState.editingNoteId = inBanner ? `banner_${id}` : id;
      toolsState.editingNoteDraft = n.editionTitle || '';
      rerender();
      setTimeout(() => {
        const el = document.getElementById(inBanner ? 'bannerNoteTitleEdit' : `noteTitleEdit_${id}`);
        if (el) {
          el.focus();
          el.select();
        }
      }, 20);
    },
    cancelEditNoteTitle() {
      toolsState.editingNoteId = null;
      toolsState.editingNoteDraft = '';
      rerender();
    },
    async saveNoteTitle(id) {
      const newTitle = String(toolsState.editingNoteDraft || '').trim();
      if (!newTitle) return toast('Edition title cannot be empty.', 'error');
      try {
        const res = await api(`/api/news/saved/${encodeURIComponent(id)}`, {
          method: 'PATCH',
          body: JSON.stringify({ editionTitle: newTitle }),
        });
        const idx = toolsState.savedNotes.findIndex((x) => x.id === id);
        if (idx !== -1) {
          toolsState.savedNotes[idx] = res.note;
        }
        if (toolsState.activeNoteId === id && toolsState.newsAnalysis) {
          toolsState.newsAnalysis = { ...toolsState.newsAnalysis, editionTitle: newTitle };
        }
        toolsState.newsCloudSynced = Boolean(res.cloudSynced);
        toolsState.editingNoteId = null;
        toolsState.editingNoteDraft = '';
        toast(
          res.cloudSynced
            ? `Renamed to "${newTitle}" & synced to Supabase!`
            : `Renamed locally to "${newTitle}".`,
          'success'
        );
        rerender();
      } catch (err) {
        toast(`Rename failed: ${err.message}`, 'error');
      }
    },
    openSavedNote(id) {
      const n = toolsState.savedNotes.find((x) => x.id === id);
      if (n) {
        toolsState.activeNoteId = n.id;
        toolsState.editingNoteId = null;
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
      if (toolsState.activeNoteId === id) {
        toolsState.activeNoteId = null;
        toolsState.newsAnalysis = null;
      }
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
      if (toolsState.activeDiagram) downloadSvgContent(toolsState.activeDiagram.svg, toolsState.activeDiagram.title);
    },
    downloadPng() {
      if (toolsState.activeDiagram) downloadPngContent(toolsState.activeDiagram.svg, toolsState.activeDiagram.title, toast);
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
