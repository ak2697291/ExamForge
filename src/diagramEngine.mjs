import { callGPT, isAIConfigured } from './aiClient.mjs';

/**
 * Strips potentially unsafe script/event-handler tags from SVG code
 * while preserving clean shapes, paths, markers, gradients, text, and layouts.
 */
export function sanitizeSvg(svgRaw) {
  let s = String(svgRaw || '').trim();
  const fence = s.match(/```(?:svg|xml|html)?\s*([\s\S]*?)```/i);
  if (fence) s = fence[1].trim();
  const start = s.indexOf('<svg');
  const end = s.lastIndexOf('</svg>');
  if (start === -1 || end === -1) {
    throw new Error('Could not extract a valid <svg>...</svg> diagram.');
  }
  s = s.slice(start, end + 6);
  s = s
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/\son[a-z]+\s*=\s*"[^"]*"/gi, '')
    .replace(/\son[a-z]+\s*=\s*'[^']*'/gi, '')
    .replace(/javascript:/gi, '');
  if (!/viewBox\s*=/i.test(s)) {
    s = s.replace('<svg', '<svg viewBox="0 0 960 540"');
  }
  return s;
}

function escXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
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
    throw new Error('Could not parse diagram spec JSON');
  }
}

/**
 * Conservative character-width estimator (in px) for system-ui sans-serif
 * so wrapped text & pill widths NEVER clip outside boxes.
 */
function estimateTextWidth(text, fontSize = 12, bold = false) {
  let w = 0;
  for (const ch of String(text || '')) {
    if ('ilIj!.,:;\'| '.includes(ch)) w += 0.34;
    else if ('mwMWQG@#%'.includes(ch)) w += 0.88;
    else if (/[A-Z]/.test(ch)) w += 0.72;
    else if (/[0-9]/.test(ch)) w += 0.60;
    else if (/[^\x00-\x7F]/.test(ch)) w += 0.82; // Devanagari / Unicode symbols / em-dash
    else w += 0.56;
  }
  return w * fontSize * (bold ? 1.07 : 1.0);
}

/**
 * Word-wraps text cleanly to fit strictly within `maxWidthPx`.
 */
function wrapText(text, maxWidthPx, fontSize = 12, bold = false) {
  const raw = String(text || '').replace(/\s+/g, ' ').trim();
  if (!raw) return [];
  const words = raw.split(' ');
  const lines = [];
  let line = '';

  const pushBrokenWord = (word) => {
    let chunk = '';
    for (const ch of word) {
      if (estimateTextWidth(chunk + ch, fontSize, bold) > maxWidthPx && chunk.length > 0) {
        lines.push(chunk);
        chunk = ch;
      } else {
        chunk += ch;
      }
    }
    if (chunk) line = chunk;
  };

  for (const w of words) {
    const candidate = line ? `${line} ${w}` : w;
    if (estimateTextWidth(candidate, fontSize, bold) <= maxWidthPx) {
      line = candidate;
    } else {
      if (line) lines.push(line);
      if (estimateTextWidth(w, fontSize, bold) > maxWidthPx) {
        line = '';
        pushBrokenWord(w);
      } else {
        line = w;
      }
    }
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * Wraps a list of bullets with hanging indent continuation lines.
 */
function layoutBullets(items, maxWidthPx, fontSize = 11.5) {
  const out = [];
  for (const item of items || []) {
    const cleaned = String(item || '').replace(/^[•\-*]\s*/, '').trim();
    if (!cleaned) continue;
    const firstPrefix = '• ';
    const indentPx = estimateTextWidth(firstPrefix, fontSize);
    const wrapped = wrapText(cleaned, Math.max(80, maxWidthPx - indentPx), fontSize, false);
    wrapped.forEach((ln, idx) => {
      out.push({ text: idx === 0 ? `${firstPrefix}${ln}` : ln, indent: idx === 0 ? 0 : indentPx });
    });
  }
  return out;
}

function getPalette(track = 'upsc') {
  const isUpsc = track === 'upsc';
  const primary = isUpsc ? '#0f766e' : '#3730a3';
  const primaryDark = isUpsc ? '#115e59' : '#312e81';
  const primarySoft = isUpsc ? '#f0fdfa' : '#eef2ff';
  const primaryBorder = isUpsc ? '#99f6e4' : '#c7d2fe';
  const bgEnd = isUpsc ? '#ecfdf5' : '#eef2ff';
  const cards = isUpsc
    ? [
        { header: '#0f766e', body: '#ffffff', stroke: '#0f766e', soft: '#f0fdfa', title: '#0f766e', chip: '#ccfbf1', chipText: '#115e59' },
        { header: '#0284c7', body: '#ffffff', stroke: '#0284c7', soft: '#f0f9ff', title: '#0369a1', chip: '#e0f2fe', chipText: '#075985' },
        { header: '#059669', body: '#ffffff', stroke: '#059669', soft: '#ecfdf5', title: '#047857', chip: '#d1fae5', chipText: '#065f46' },
        { header: '#d97706', body: '#ffffff', stroke: '#d97706', soft: '#fffbeb', title: '#b45309', chip: '#fef3c7', chipText: '#92400e' },
        { header: '#7c3aed', body: '#ffffff', stroke: '#7c3aed', soft: '#f5f3ff', title: '#6d28d9', chip: '#ede9fe', chipText: '#5b21b6' },
        { header: '#e11d48', body: '#ffffff', stroke: '#e11d48', soft: '#fff1f2', title: '#be123c', chip: '#ffe4e6', chipText: '#9f1239' },
      ]
    : [
        { header: '#3730a3', body: '#ffffff', stroke: '#3730a3', soft: '#eef2ff', title: '#312e81', chip: '#e0e7ff', chipText: '#312e81' },
        { header: '#0284c7', body: '#ffffff', stroke: '#0284c7', soft: '#f0f9ff', title: '#0369a1', chip: '#e0f2fe', chipText: '#075985' },
        { header: '#059669', body: '#ffffff', stroke: '#059669', soft: '#ecfdf5', title: '#047857', chip: '#d1fae5', chipText: '#065f46' },
        { header: '#d97706', body: '#ffffff', stroke: '#d97706', soft: '#fffbeb', title: '#b45309', chip: '#fef3c7', chipText: '#92400e' },
        { header: '#7c3aed', body: '#ffffff', stroke: '#7c3aed', soft: '#f5f3ff', title: '#6d28d9', chip: '#ede9fe', chipText: '#5b21b6' },
        { header: '#e11d48', body: '#ffffff', stroke: '#e11d48', soft: '#fff1f2', title: '#be123c', chip: '#ffe4e6', chipText: '#9f1239' },
      ];
  return { primary, primaryDark, primarySoft, primaryBorder, bgEnd, cards };
}

function renderCard({ uid = 'g', x, y, w, h, titleLines, titleFontSize = 13.5, bulletLines = [], lineH = 16.5, padX = 14, headerFill, stroke, bodyFill = '#ffffff', titleColor = '#ffffff', textColor = '#1e293b', badge = '' }) {
  const headerH = Math.max(34, titleLines.length * (titleFontSize + 3.5) + 14);
  const clipId = `${uid}_c_${Math.round(x)}_${Math.round(y)}_${Math.round(w)}`;
  const badgeXml = badge
    ? `<text x="${x + w - padX}" y="${y + 18}" text-anchor="end" font-size="10" font-weight="700" fill="${titleColor}" opacity="0.9">${escXml(badge)}</text>`
    : '';
  const titleXml = titleLines
    .map(
      (ln, i) =>
        `<text x="${x + padX}" y="${y + 21 + i * (titleFontSize + 3.5)}" font-size="${titleFontSize}" font-weight="800" fill="${titleColor}">${escXml(ln)}</text>`
    )
    .join('');

  const bodyStartY = y + headerH + 18;
  const bulletsXml = bulletLines
    .map(
      (b, i) =>
        `<text x="${x + padX + (b.indent || 0)}" y="${bodyStartY + i * lineH}" font-size="11.5" fill="${textColor}">${escXml(b.text)}</text>`
    )
    .join('');

  return `
  <g>
    <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="12" fill="${bodyFill}" stroke="${stroke}" stroke-width="1.8" filter="url(#${uid}_sh)"/>
    <defs><clipPath id="${clipId}"><rect x="${x}" y="${y}" width="${w}" height="${headerH}" rx="12"/></clipPath></defs>
    <rect x="${x}" y="${y}" width="${w}" height="${headerH + 10}" fill="${headerFill}" clip-path="url(#${clipId})"/>
    <rect x="${x}" y="${y + headerH - 8}" width="${w}" height="8" fill="${headerFill}"/>
    ${titleXml}${badgeXml}
    ${bulletsXml}
  </g>`;
}

function measureCardHeight(title, items, w, { titleFontSize = 13.5, lineH = 16.5, padX = 14, padBottom = 14, badge = '' } = {}) {
  const titleAvail = Math.max(80, w - padX * 2 - (badge ? estimateTextWidth(badge, 10, true) + 12 : 0));
  const titleLines = wrapText(title, titleAvail, titleFontSize, true);
  const headerH = Math.max(34, titleLines.length * (titleFontSize + 3.5) + 14);
  const bulletLines = layoutBullets(items, Math.max(80, w - padX * 2), 11.5);
  const bodyH = bulletLines.length ? bulletLines.length * lineH + 14 : 10;
  return { titleLines, headerH, bulletLines, height: Math.max(headerH + 34, headerH + bodyH + padBottom) };
}

function renderSvgShell({ uid = 'g', W = 960, title, subtitle, note, trap, contentSvg, bottomY, palette, markerColor = '#475569' }) {
  let y = bottomY;
  let footerSvg = '';

  if (note) {
    const noteLines = wrapText(note, W - 120, 11.8, false);
    const maxLineW = Math.max(...noteLines.map((l) => estimateTextWidth(l, 11.8, false)), 220);
    const pillW = Math.min(W - 64, maxLineW + 40);
    const pillH = noteLines.length * 17 + 14;
    const pillX = (W - pillW) / 2;
    footerSvg += `<rect x="${pillX.toFixed(1)}" y="${y}" width="${pillW.toFixed(1)}" height="${pillH}" rx="${Math.min(14, pillH / 2)}" fill="#ffffff" stroke="#cbd5e1" stroke-width="1.2"/>`;
    noteLines.forEach((ln, i) => {
      footerSvg += `<text x="${W / 2}" y="${y + 18 + i * 17}" text-anchor="middle" font-size="11.8" font-weight="600" fill="#334155">${escXml(ln)}</text>`;
    });
    y += pillH + 12;
  }

  if (trap) {
    const trapFull = /^trap|exam trap|upsc trap|note/i.test(trap) ? trap : `Exam Trap: ${trap}`;
    const trapLines = wrapText(trapFull, W - 110, 12, true);
    const trapH = trapLines.length * 17 + 18;
    footerSvg += `<rect x="32" y="${y}" width="${W - 64}" height="${trapH}" rx="10" fill="#0f172a"/>`;
    footerSvg += `<rect x="32" y="${y}" width="6" height="${trapH}" rx="3" fill="#f59e0b"/>`;
    trapLines.forEach((ln, i) => {
      footerSvg += `<text x="${W / 2}" y="${y + 21 + i * 17}" text-anchor="middle" font-size="12" font-weight="700" fill="#fef3c7">${escXml(ln)}</text>`;
    });
    y += trapH + 18;
  } else {
    y += 12;
  }

  const H = Math.max(360, Math.ceil(y + 10));
  const titleLines = wrapText(title, W - 80, 21, true);
  const subLines = subtitle ? wrapText(subtitle, W - 100, 12.5, false) : [];
  const headerBottom = 38 + (titleLines.length - 1) * 26 + (subLines.length ? 22 + (subLines.length - 1) * 16 : 6);

  return `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" font-family="system-ui, -apple-system, 'Segoe UI', sans-serif">
  <defs>
    <linearGradient id="${uid}_bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#f8fafc"/>
      <stop offset="100%" stop-color="${palette.bgEnd}"/>
    </linearGradient>
    <filter id="${uid}_sh" x="-6%" y="-6%" width="112%" height="118%">
      <feDropShadow dx="0" dy="3" stdDeviation="4" flood-color="#0f172a" flood-opacity="0.08"/>
    </filter>
    <marker id="${uid}_arr" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse">
      <path d="M0,1 L9.5,5 L0,9 z" fill="${markerColor}"/>
    </marker>
    <marker id="${uid}_arrP" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse">
      <path d="M0,1 L9.5,5 L0,9 z" fill="${palette.primary}"/>
    </marker>
  </defs>
  <rect width="${W}" height="${H}" rx="18" fill="url(#${uid}_bg)" stroke="#e2e8f0" stroke-width="1.5"/>
  <rect x="0" y="0" width="${W}" height="6" rx="3" fill="${palette.primary}"/>
  ${titleLines.map((ln, i) => `<text x="${W / 2}" y="${40 + i * 26}" text-anchor="middle" font-size="21" font-weight="800" fill="#0f172a">${escXml(ln)}</text>`).join('')}
  ${subLines.map((ln, i) => `<text x="${W / 2}" y="${headerBottom - (subLines.length - 1 - i) * 16 - 2}" text-anchor="middle" font-size="12.5" fill="#475569">${escXml(ln)}</text>`).join('')}
  ${contentSvg}
  ${footerSvg}
</svg>`;
}

function getHeaderBottom(title, subtitle, W = 960) {
  const titleLines = wrapText(title, W - 80, 21, true);
  const subLines = subtitle ? wrapText(subtitle, W - 100, 12.5, false) : [];
  return 38 + (titleLines.length - 1) * 26 + (subLines.length ? 22 + (subLines.length - 1) * 16 : 6) + 22;
}

/* ==================== DETERMINISTIC LAYOUT 1: HUB & SPOKE (MINDMAP) ==================== */
function layoutHubSpoke(spec, palette, uid) {
  const W = 960;
  const PAD = 32;
  const GAP_X = 24;
  const CORRIDOR = 54; // Guaranteed arrow gap between rows — ZERO overlap possible!
  const nodes = (spec.nodes || []).slice(0, 6);
  const topNodes = nodes.slice(0, Math.min(3, Math.ceil(nodes.length / 2)));
  const botNodes = nodes.slice(topNodes.length);

  let y = getHeaderBottom(spec.title, spec.subtitle, W);
  let svg = '';

  const renderRow = (rowNodes, startY, colorOffset) => {
    if (!rowNodes.length) return { boxes: [], bottom: startY };
    const cols = rowNodes.length;
    const cardW = (W - PAD * 2 - GAP_X * (cols - 1)) / cols;
    const measured = rowNodes.map((n) => measureCardHeight(n.title || n.label, n.points || n.items || [], cardW, { badge: n.badge || '' }));
    const rowH = Math.max(...measured.map((m) => m.height), 118);
    const boxes = [];
    rowNodes.forEach((n, i) => {
      const c = palette.cards[(i + colorOffset) % palette.cards.length];
      const x = PAD + i * (cardW + GAP_X);
      svg += renderCard({
        uid,
        x, y: startY, w: cardW, h: rowH,
        titleLines: measured[i].titleLines,
        bulletLines: measured[i].bulletLines,
        headerFill: c.header,
        stroke: c.stroke,
        badge: n.badge || '',
      });
      boxes.push({ x, y: startY, w: cardW, h: rowH, cx: x + cardW / 2, top: startY, bottom: startY + rowH });
    });
    return { boxes, bottom: startY + rowH };
  };

  // Top Row
  const topRow = renderRow(topNodes, y, 0);
  y = topRow.bottom + CORRIDOR;

  // Center Hub (mathematically centered between rows with guaranteed clearance!)
  const hubTitle = spec.center?.title || spec.title;
  const hubSub = spec.center?.subtitle || '';
  const hubW = Math.min(340, Math.max(250, estimateTextWidth(hubTitle, 16, true) + 64));
  const hubTLines = wrapText(hubTitle, hubW - 36, 16, true);
  const hubSLines = hubSub ? wrapText(hubSub, hubW - 36, 12, false) : [];
  const hubH = Math.max(76, 26 + hubTLines.length * 20 + hubSLines.length * 16 + 16);
  const hubX = (W - hubW) / 2;
  const hubY = y;
  const hubCx = hubX + hubW / 2;
  const hubBottom = hubY + hubH;

  // Bottom Row
  const botRowY = hubBottom + (botNodes.length ? CORRIDOR : 0);
  const botRow = renderRow(botNodes, botRowY, topNodes.length);

  // Clean Edge-to-Edge Connector Arrows (drawn cleanly from Hub borders to Card borders — zero overlap!)
  let arrows = '';
  topRow.boxes.forEach((b, i) => {
    const startX = topRow.boxes.length === 1 ? hubCx : hubX + ((i + 0.5) / topRow.boxes.length) * hubW;
    arrows += `<line x1="${startX.toFixed(1)}" y1="${hubY}" x2="${b.cx.toFixed(1)}" y2="${(b.bottom + 3).toFixed(1)}" stroke="#475569" stroke-width="2.2" marker-end="url(#${uid}_arr)"/>`;
  });
  botRow.boxes.forEach((b, i) => {
    const startX = botRow.boxes.length === 1 ? hubCx : hubX + ((i + 0.5) / botRow.boxes.length) * hubW;
    arrows += `<line x1="${startX.toFixed(1)}" y1="${hubBottom}" x2="${b.cx.toFixed(1)}" y2="${(b.top - 3).toFixed(1)}" stroke="#475569" stroke-width="2.2" marker-end="url(#${uid}_arr)"/>`;
  });

  // Hub drawn AFTER arrows so line roots stay cleanly tucked at its perimeter
  const hubSvg = `
  <g filter="url(#${uid}_sh)">
    <rect x="${hubX.toFixed(1)}" y="${hubY}" width="${hubW.toFixed(1)}" height="${hubH}" rx="16" fill="${palette.primary}" stroke="#ffffff" stroke-width="2.5"/>
    ${hubTLines.map((ln, i) => `<text x="${hubCx}" y="${hubY + 28 + i * 20}" text-anchor="middle" font-size="16" font-weight="800" fill="#ffffff">${escXml(ln)}</text>`).join('')}
    ${hubSLines.map((ln, i) => `<text x="${hubCx}" y="${hubY + 30 + hubTLines.length * 20 + i * 16}" text-anchor="middle" font-size="12" fill="#e2e8f0">${escXml(ln)}</text>`).join('')}
  </g>`;

  const endY = (botNodes.length ? botRow.bottom : hubBottom) + 22;
  return renderSvgShell({
    uid, W, title: spec.title, subtitle: spec.subtitle, note: spec.note, trap: spec.trap,
    contentSvg: arrows + svg + hubSvg, bottomY: endY, palette,
  });
}

/* ==================== DETERMINISTIC LAYOUT 2: FLOWCHART (SERPENTINE ROWS) ==================== */
function layoutFlowchart(spec, palette, uid) {
  const W = 960;
  const PAD = 32;
  const GAP_X = 36;
  const GAP_Y = 44;
  const nodes = (spec.nodes || []).slice(0, 8);
  const perRow = nodes.length <= 3 ? nodes.length : nodes.length <= 6 ? 3 : 4;
  let y = getHeaderBottom(spec.title, spec.subtitle, W);
  let svg = '';
  let arrows = '';

  const rows = [];
  for (let i = 0; i < nodes.length; i += perRow) rows.push(nodes.slice(i, i + perRow));

  rows.forEach((rowNodes, rIdx) => {
    const cols = rowNodes.length;
    const cardW = (W - PAD * 2 - GAP_X * (cols - 1)) / cols;
    const measured = rowNodes.map((n, ci) =>
      measureCardHeight(`${rIdx * perRow + ci + 1}. ${n.title || n.label}`, n.points || n.items || [], cardW, { badge: n.badge || '' })
    );
    const rowH = Math.max(...measured.map((m) => m.height), 108);
    const boxes = [];
    const reversed = rIdx % 2 === 1;

    rowNodes.forEach((n, ci) => {
      const colPos = reversed ? cols - 1 - ci : ci;
      const x = PAD + colPos * (cardW + GAP_X);
      const c = palette.cards[(rIdx * perRow + ci) % palette.cards.length];
      svg += renderCard({
        uid,
        x, y, w: cardW, h: rowH,
        titleLines: measured[ci].titleLines,
        bulletLines: measured[ci].bulletLines,
        headerFill: c.header,
        stroke: c.stroke,
        badge: n.badge || '',
      });
      boxes.push({ x, y, w: cardW, h: rowH, cx: x + cardW / 2, cy: y + rowH / 2 });
    });

    // Horizontal arrows inside row
    for (let i = 0; i < boxes.length - 1; i++) {
      const a = boxes[i];
      const b = boxes[i + 1];
      if (!reversed) {
        arrows += `<line x1="${a.x + a.w}" y1="${a.cy}" x2="${b.x - 4}" y2="${b.cy}" stroke="${palette.primary}" stroke-width="2.6" marker-end="url(#${uid}_arrP)"/>`;
      } else {
        arrows += `<line x1="${a.x}" y1="${a.cy}" x2="${b.x + b.w + 4}" y2="${b.cy}" stroke="${palette.primary}" stroke-width="2.6" marker-end="url(#${uid}_arrP)"/>`;
      }
    }

    // Connector down to next row
    if (rIdx < rows.length - 1) {
      const last = boxes[boxes.length - 1];
      arrows += `<line x1="${last.cx}" y1="${last.y + last.h}" x2="${last.cx}" y2="${y + rowH + GAP_Y - 4}" stroke="${palette.primary}" stroke-width="2.6" marker-end="url(#${uid}_arrP)"/>`;
    }
    y += rowH + (rIdx < rows.length - 1 ? GAP_Y : 22);
  });

  return renderSvgShell({
    uid, W, title: spec.title, subtitle: spec.subtitle, note: spec.note, trap: spec.trap,
    contentSvg: arrows + svg, bottomY: y, palette,
  });
}

/* ==================== DETERMINISTIC LAYOUT 3: COMPARISON MATRIX ==================== */
function layoutComparison(spec, palette, uid) {
  const W = 960;
  const PAD = 32;
  const GAP_X = 16;
  const cols = (spec.columns || []).slice(0, 3);
  const rows = (spec.rows || []).slice(0, 7);
  if (!cols.length || !rows.length) {
    return layoutHubSpoke({ ...spec, nodes: spec.nodes || cols.map((c) => ({ title: c.title, points: c.points || [] })) }, palette, uid);
  }

  let y = getHeaderBottom(spec.title, spec.subtitle, W);
  const hasAspect = rows.some((r) => r.aspect);
  const aspectW = hasAspect ? 165 : 0;
  const availW = W - PAD * 2 - aspectW - GAP_X * (cols.length - (hasAspect ? 0 : 1));
  const colW = availW / cols.length;
  let svg = '';

  // Column Header Pills
  if (hasAspect) {
    svg += `<rect x="${PAD}" y="${y}" width="${aspectW}" height="40" rx="10" fill="#1e293b"/>`;
    svg += `<text x="${PAD + aspectW / 2}" y="${y + 25}" text-anchor="middle" font-size="13" font-weight="800" fill="#fff">Dimension</text>`;
  }
  cols.forEach((col, ci) => {
    const x = PAD + (hasAspect ? aspectW + GAP_X : 0) + ci * (colW + GAP_X);
    const c = palette.cards[ci % palette.cards.length];
    const tLines = wrapText(col.title || col.label || col, colW - 24, 13.5, true);
    svg += `<rect x="${x}" y="${y}" width="${colW}" height="40" rx="10" fill="${c.header}"/>`;
    svg += `<text x="${x + colW / 2}" y="${y + (tLines.length > 1 ? 17 : 25)}" text-anchor="middle" font-size="${tLines.length > 1 ? 11.5 : 13.5}" font-weight="800" fill="#fff">${escXml(tLines[0])}</text>`;
    if (tLines[1]) {
      svg += `<text x="${x + colW / 2}" y="${y + 32}" text-anchor="middle" font-size="11.5" font-weight="700" fill="#f1f5f9">${escXml(tLines[1])}</text>`;
    }
  });
  y += 50;

  // Synchronized rows — every cell in a row gets identical measured max height!
  rows.forEach((r, ri) => {
    const aspectLines = hasAspect ? wrapText(r.aspect || '', aspectW - 20, 12, true) : [];
    const cellLines = cols.map((_, ci) => wrapText((r.values || [])[ci] || '', colW - 24, 11.8, false));
    const maxLines = Math.max(aspectLines.length, ...cellLines.map((cl) => cl.length), 1);
    const rowH = Math.max(46, maxLines * 17 + 20);
    const bgAlt = ri % 2 === 0 ? '#ffffff' : '#f8fafc';

    if (hasAspect) {
      svg += `<rect x="${PAD}" y="${y}" width="${aspectW}" height="${rowH}" rx="8" fill="#e2e8f0" opacity="0.55"/>`;
      aspectLines.forEach((ln, i) => {
        svg += `<text x="${PAD + 12}" y="${y + 22 + i * 17}" font-size="12" font-weight="700" fill="#0f172a">${escXml(ln)}</text>`;
      });
    }
    cols.forEach((_, ci) => {
      const x = PAD + (hasAspect ? aspectW + GAP_X : 0) + ci * (colW + GAP_X);
      const c = palette.cards[ci % palette.cards.length];
      svg += `<rect x="${x}" y="${y}" width="${colW}" height="${rowH}" rx="8" fill="${bgAlt}" stroke="${c.stroke}" stroke-opacity="0.35" stroke-width="1.2"/>`;
      cellLines[ci].forEach((ln, i) => {
        svg += `<text x="${x + 12}" y="${y + 22 + i * 17}" font-size="11.8" fill="#1e293b">${escXml(ln)}</text>`;
      });
    });
    y += rowH + 10;
  });

  return renderSvgShell({
    uid, W, title: spec.title, subtitle: spec.subtitle, note: spec.note, trap: spec.trap,
    contentSvg: svg, bottomY: y + 12, palette,
  });
}

/* ==================== DETERMINISTIC LAYOUT 4: TIMELINE ==================== */
function layoutTimeline(spec, palette, uid) {
  const W = 960;
  const spineX = W / 2;
  const cardW = 408;
  const leftX = 36;
  const rightX = W - 36 - cardW;
  const events = (spec.nodes || []).slice(0, 8);
  let y = getHeaderBottom(spec.title, spec.subtitle, W) + 8;
  const startSpineY = y;
  let svg = '';
  let connectors = '';

  events.forEach((ev, i) => {
    const isLeft = i % 2 === 0;
    const x = isLeft ? leftX : rightX;
    const c = palette.cards[i % palette.cards.length];
    const m = measureCardHeight(ev.title || ev.label, ev.points || ev.items || [], cardW, { badge: ev.badge || '' });
    const h = Math.max(82, m.height);
    const cy = y + h / 2;

    svg += renderCard({
      uid,
      x, y, w: cardW, h,
      titleLines: m.titleLines,
      bulletLines: m.bulletLines,
      headerFill: c.header,
      stroke: c.stroke,
      badge: ev.badge || '',
    });
    connectors += `<line x1="${isLeft ? x + cardW : x}" y1="${cy}" x2="${spineX}" y2="${cy}" stroke="${c.header}" stroke-width="2.2" stroke-dasharray="4,3"/>`;
    connectors += `<circle cx="${spineX}" cy="${cy}" r="8" fill="${c.header}" stroke="#ffffff" stroke-width="2.5"/>`;
    y += h + 18;
  });

  const spine = `<line x1="${spineX}" y1="${startSpineY}" x2="${spineX}" y2="${Math.max(startSpineY + 40, y - 16)}" stroke="#94a3b8" stroke-width="4" stroke-linecap="round"/>`;
  return renderSvgShell({
    uid, W, title: spec.title, subtitle: spec.subtitle, note: spec.note, trap: spec.trap,
    contentSvg: spine + connectors + svg, bottomY: y + 8, palette,
  });
}

/* ==================== DETERMINISTIC LAYOUT 5: HIERARCHY / PYRAMID ==================== */
function layoutHierarchy(spec, palette, uid) {
  const W = 960;
  const levels = (spec.nodes || []).slice(0, 6);
  let y = getHeaderBottom(spec.title, spec.subtitle, W) + 6;
  let svg = '';
  const minW = 360;
  const maxW = W - 96;

  levels.forEach((lv, i) => {
    const ratio = levels.length === 1 ? 1 : i / (levels.length - 1);
    const w = minW + ratio * (maxW - minW);
    const x = (W - w) / 2;
    const c = palette.cards[i % palette.cards.length];
    const m = measureCardHeight(lv.title || lv.label, lv.points || lv.items || [], w, { badge: lv.badge || '' });
    const h = Math.max(78, m.height);

    svg += renderCard({
      uid,
      x, y, w, h,
      titleLines: m.titleLines,
      bulletLines: m.bulletLines,
      headerFill: c.header,
      stroke: c.stroke,
      badge: lv.badge || '',
    });
    if (i < levels.length - 1) {
      svg += `<line x1="${W / 2}" y1="${y + h}" x2="${W / 2}" y2="${y + h + 28}" stroke="#475569" stroke-width="2.2" marker-end="url(#${uid}_arr)"/>`;
    }
    y += h + (i < levels.length - 1 ? 32 : 20);
  });

  return renderSvgShell({
    uid, W, title: spec.title, subtitle: spec.subtitle, note: spec.note, trap: spec.trap,
    contentSvg: svg, bottomY: y, palette,
  });
}

/* ==================== DETERMINISTIC LAYOUT 6: CYCLE (CLEAN 2-ROW RING) ==================== */
function layoutCycle(spec, palette, uid) {
  const W = 960;
  const PAD = 32;
  const GAP_X = 32;
  const CORRIDOR = 62;
  const nodes = (spec.nodes || []).slice(0, 6);
  const topCount = Math.ceil(nodes.length / 2);
  const topNodes = nodes.slice(0, topCount);
  const botNodes = nodes.slice(topCount).reverse(); // clockwise bottom return

  let y = getHeaderBottom(spec.title, spec.subtitle, W) + 6;
  const cols = Math.max(topNodes.length, botNodes.length, 2);
  const cardW = (W - PAD * 2 - GAP_X * (cols - 1)) / cols;
  let svg = '';
  let arrows = '';

  const renderCycleRow = (arr, startY, indexMap) => {
    const measured = arr.map((n, i) => measureCardHeight(`${indexMap[i] + 1}. ${n.title || n.label}`, n.points || n.items || [], cardW));
    const h = Math.max(...measured.map((m) => m.height), 108);
    const totalW = arr.length * cardW + (arr.length - 1) * GAP_X;
    const offsetX = (W - totalW) / 2;
    const boxes = [];
    arr.forEach((n, i) => {
      const x = offsetX + i * (cardW + GAP_X);
      const c = palette.cards[indexMap[i] % palette.cards.length];
      svg += renderCard({
        uid,
        x, y: startY, w: cardW, h,
        titleLines: measured[i].titleLines,
        bulletLines: measured[i].bulletLines,
        headerFill: c.header,
        stroke: c.stroke,
      });
      boxes.push({ x, y: startY, w: cardW, h, cx: x + cardW / 2, cy: startY + h / 2 });
    });
    return { boxes, bottom: startY + h };
  };

  const topIdx = topNodes.map((_, i) => i);
  const botIdx = botNodes.map((_, i) => nodes.length - 1 - i);
  const topRow = renderCycleRow(topNodes, y, topIdx);
  const botStartY = topRow.bottom + CORRIDOR;
  const botRow = botNodes.length ? renderCycleRow(botNodes, botStartY, botIdx) : { boxes: [], bottom: topRow.bottom };

  // Clockwise loop arrows
  for (let i = 0; i < topRow.boxes.length - 1; i++) {
    arrows += `<line x1="${topRow.boxes[i].x + topRow.boxes[i].w}" y1="${topRow.boxes[i].cy}" x2="${topRow.boxes[i + 1].x - 4}" y2="${topRow.boxes[i + 1].cy}" stroke="${palette.primary}" stroke-width="2.6" marker-end="url(#${uid}_arrP)"/>`;
  }
  if (botRow.boxes.length) {
    const tLast = topRow.boxes[topRow.boxes.length - 1];
    const bRight = botRow.boxes[botRow.boxes.length - 1];
    arrows += `<path d="M ${tLast.cx} ${tLast.y + tLast.h} L ${bRight.cx} ${bRight.y - 4}" stroke="${palette.primary}" stroke-width="2.6" fill="none" marker-end="url(#${uid}_arrP)"/>`;
    for (let i = botRow.boxes.length - 1; i > 0; i--) {
      arrows += `<line x1="${botRow.boxes[i].x}" y1="${botRow.boxes[i].cy}" x2="${botRow.boxes[i - 1].x + botRow.boxes[i - 1].w + 4}" y2="${botRow.boxes[i - 1].cy}" stroke="${palette.primary}" stroke-width="2.6" marker-end="url(#${uid}_arrP)"/>`;
    }
    const bLeft = botRow.boxes[0];
    const tFirst = topRow.boxes[0];
    arrows += `<path d="M ${bLeft.cx} ${bLeft.y} L ${tFirst.cx} ${tFirst.y + tFirst.h + 4}" stroke="${palette.primary}" stroke-width="2.6" fill="none" marker-end="url(#${uid}_arrP)"/>`;
  }

  // Center pill label inside the corridor
  const midY = topRow.bottom + CORRIDOR / 2;
  const centerLbl = spec.center?.title || 'Continuous Closed Cycle';
  const cw = Math.min(320, estimateTextWidth(centerLbl, 12, true) + 32);
  const pill = `<rect x="${(W - cw) / 2}" y="${midY - 14}" width="${cw}" height="28" rx="14" fill="${palette.primarySoft}" stroke="${palette.primaryBorder}" stroke-width="1.5"/>
    <text x="${W / 2}" y="${midY + 4}" text-anchor="middle" font-size="11.5" font-weight="800" fill="${palette.primaryDark}">${escXml(centerLbl)}</text>`;

  return renderSvgShell({
    uid, W, title: spec.title, subtitle: spec.subtitle, note: spec.note, trap: spec.trap,
    contentSvg: arrows + pill + svg, bottomY: botRow.bottom + 24, palette,
  });
}

/**
 * Compiles a structured diagram JSON spec into mathematically collision-free SVG!
 */
export function renderDiagramFromSpec(spec, track = 'upsc') {
  const uid = `ef${Math.random().toString(36).slice(2, 7)}`;
  const palette = getPalette(track);
  const layout = String(spec.layout || 'hub_spoke').toLowerCase();
  if (layout === 'comparison' || layout === 'matrix') return layoutComparison(spec, palette, uid);
  if (layout === 'flowchart' || layout === 'process') return layoutFlowchart(spec, palette, uid);
  if (layout === 'timeline') return layoutTimeline(spec, palette, uid);
  if (layout === 'hierarchy' || layout === 'pyramid') return layoutHierarchy(spec, palette, uid);
  if (layout === 'cycle' || layout === 'loop') return layoutCycle(spec, palette, uid);
  return layoutHubSpoke(spec, palette, uid);
}

export const PRESET_DIAGRAMS = [
  {
    id: 'money_bill_vs_ordinary',
    title: 'Parliament: Ordinary Bill vs Money Bill Flow (Art. 107–111)',
    category: 'Polity',
    svg: renderDiagramFromSpec({
      layout: 'comparison',
      title: 'Ordinary Bill (Art. 107) vs Money Bill (Art. 110)',
      subtitle: 'Indian Parliament Legislative Procedure • UPSC Prelims High-Yield',
      columns: [{ title: 'Ordinary Bill (Art. 107)' }, { title: 'Money Bill (Art. 110)' }],
      rows: [
        { aspect: 'Introduction', values: ['Either Lok Sabha or Rajya Sabha', 'ONLY in Lok Sabha (Speaker certifies)'] },
        { aspect: 'Prior Approval', values: ['Not required from President', 'Mandatory prior recommendation of President'] },
        { aspect: 'Rajya Sabha Role', values: ['Equal powers: amend or reject (max 6 months)', 'Advisory only: cannot amend/reject (max 14 days)'] },
        { aspect: 'Joint Sitting', values: ['ALLOWED under Art. 108 (Speaker presides)', 'NOT allowed; deemed passed after 14 days'] },
        { aspect: 'President (Art. 111)', values: ['Assent, withhold, or return ONCE', 'Assent or withhold ONLY (cannot return)'] },
      ],
      trap: 'Constitution Amendment Bill (Art. 368) also has NO Joint Sitting and President MUST give assent (24th Amendment)!',
    }, 'upsc'),
  },
  {
    id: 'monetary_policy_transmission',
    title: 'RBI Monetary Policy Transmission Cycle',
    category: 'Economy',
    svg: renderDiagramFromSpec({
      layout: 'flowchart',
      title: 'RBI Monetary Policy Transmission (Repo Rate Hike)',
      subtitle: 'MPC (6 Members: 3 RBI + 3 Govt) • CPI Target: 4% ± 2%',
      nodes: [
        { title: 'Repo Rate ↑', badge: 'Step 1', points: ['Banks borrow from RBI at higher rate', 'SDF acts as corridor floor (no collateral)'] },
        { title: 'Cost of Funds ↑', badge: 'Step 2', points: ['EBLR & MCLR lending rates rise', 'G-Sec yields & deposit rates edge up'] },
        { title: 'Credit & Demand ↓', badge: 'Step 3', points: ['EMIs increase → loans slow down', 'Higher savings reward cools spending'] },
        { title: 'Inflation Moderates', badge: 'Step 4', points: ['Aggregate demand eases toward target', 'Rate ↑ can attract inflows → ₹ strengthens'] },
      ],
      note: 'Quantitative Tools: CRR, SLR, OMO, Repo, SDF, MSF • Qualitative Tools: PSL (40%), Margin, Moral Suasion',
      trap: 'SDF (Standing Deposit Facility, 2022) absorbs liquidity WITHOUT requiring RBI to pledge collateral!',
    }, 'upsc'),
  },
  {
    id: 'president_powers_showcase',
    title: 'Powers of the President of India (Art. 52–78)',
    category: 'Polity',
    svg: renderDiagramFromSpec({
      layout: 'hub_spoke',
      title: 'Powers of the President of India',
      subtitle: 'Constitutional powers under Articles 52–78, 123, 352–360',
      center: { title: 'President of India', subtitle: 'Constitutional Head • Art. 52' },
      nodes: [
        { title: 'Executive Powers', points: ['Appoints PM, Ministers & Governors', 'Appoints CJI, CEC, CAG & Finance Comm.', 'All executive actions in President’s name'] },
        { title: 'Legislative Powers', points: ['Summons & prorogues Parliament', 'Dissolves Lok Sabha; assent to bills', 'Ordinance power (Art. 123)'] },
        { title: 'Financial Powers', points: ['Money bill needs prior recommendation', 'Causes Union Budget to be laid', 'Constitutes Finance Commission (Art. 280)'] },
        { title: 'Judicial Powers', points: ['Appoints SC & HC judges', 'Pardon, reprieve, respite, remission (Art. 72)', 'Can seek SC advisory opinion (Art. 143)'] },
        { title: 'Emergency Powers', points: ['National Emergency (Art. 352)', 'President’s Rule (Art. 356)', 'Financial Emergency (Art. 360)'] },
        { title: 'Diplomatic & Military', points: ['Supreme Commander of Defence Forces', 'Represents India; appoints ambassadors', 'Treaties signed in President’s name'] },
      ],
      note: 'Most powers are exercised on the aid and advice of the Council of Ministers headed by the PM (Art. 74).',
      trap: 'President is NOT a real executive like the US President — India follows a Parliamentary Cabinet system.',
    }, 'upsc'),
  },
  {
    id: 'indian_monsoon_enso_iod',
    title: 'Indian Monsoon Mechanism: ENSO, IOD & Jet Streams',
    category: 'Geography',
    svg: renderDiagramFromSpec({
      layout: 'hub_spoke',
      title: 'Drivers of the Indian Southwest Monsoon',
      subtitle: 'Climatology • Prelims & Mains GS-I Concept Map',
      center: { title: 'SW Monsoon System', subtitle: 'June – September' },
      nodes: [
        { title: 'Thermal Setup', points: ['Tibetan Plateau intense heating', 'ITCZ shifts north over Ganga Plain', 'Mascarene High pushes SE Trades'] },
        { title: 'Jet Streams', points: ['Subtropical Westerly Jet shifts north', 'Tropical Easterly Jet (TEJ) forms', 'Triggers sudden Burst of Monsoon'] },
        { title: 'ENSO & IOD', points: ['El Niño weakens; La Niña strengthens', '+ve IOD warms W. Indian Ocean ✓', '+ve IOD can offset El Niño impact'] },
        { title: 'Arabian Sea Branch', points: ['Orographic rain on W. Ghats windward', 'Rain-shadow dry Deccan Plateau', 'Parallel to Aravallis → arid Rajasthan'] },
        { title: 'Bay of Bengal Branch', points: ['Funnelled to Mawsynram / Cherrapunji', 'Deflected west along Himalayas', 'Rain drops East → West (Kolkata→Delhi)'] },
        { title: 'Retreating Monsoon', points: ['Oct–Dec NE winds over Bay of Bengal', 'Brings winter rain to Tamil Nadu coast', 'Western Disturbances aid NW India'] },
      ],
      trap: 'El Niño does NOT guarantee drought — strong positive IOD (e.g., 1997, 2019) can produce normal or above-normal rainfall!',
    }, 'upsc'),
  },
];

export async function generateVisualDiagram({ topic, style = 'auto', track = 'upsc' }) {
  if (!isAIConfigured()) {
    throw new Error('Azure OpenAI GPT-5 is not configured.');
  }
  const cleanTopic = String(topic || '').trim();
  if (!cleanTopic) throw new Error('Please enter a topic to visualize.');

  const styleMap = {
    auto: 'Choose the best layout from: hub_spoke, flowchart, comparison, timeline, hierarchy, cycle.',
    mindmap: 'hub_spoke',
    flowchart: 'flowchart',
    comparison: 'comparison',
    timeline: 'timeline',
    hierarchy: 'hierarchy',
    cycle: 'cycle',
  };

  const systemPrompt = `You are a textbook-grade educational diagram architect for ${track === 'upsc' ? 'UPSC Civil Services (Prelims & Mains)' : 'UP TGT Commerce & GS'}.
Output ONLY valid JSON describing the diagram's semantic content — DO NOT write SVG or pixel coordinates! Our deterministic layout engine computes exact geometry to guarantee zero overlaps or clipping.

SCHEMA:
{
  "layout": "hub_spoke | flowchart | comparison | timeline | hierarchy | cycle",
  "title": "Short crisp title (<= 55 chars)",
  "subtitle": "Concise subtitle with Articles/Acts/Scope (<= 75 chars)",
  "center": { "title": "Center hub label (for hub_spoke/cycle)", "subtitle": "Short sub-label" },
  "nodes": [
    { "title": "Node heading (<= 30 chars)", "badge": "optional short tag e.g. Art. 123 or Step 1", "points": ["Concise point 1 (<= 46 chars)", "Concise point 2", "Concise point 3"] }
  ],
  "columns": [{ "title": "Col A" }, { "title": "Col B" }],
  "rows": [{ "aspect": "Row label", "values": ["Short cell A", "Short cell B"] }],
  "note": "Optional 1-line summary note (<= 115 chars)",
  "trap": "The #1 exam trap or exception to remember (<= 115 chars)"
}

RULES:
- For "comparison", fill "columns" (2 or 3) and "rows" (4–6 concise rows). Leave "nodes" empty or omit.
- For "hub_spoke" or "cycle", include 4–6 "nodes" with 2–4 crisp factual points each (<= 46 chars per point).
- For "flowchart" or "timeline" or "hierarchy", include 4–6 ordered "nodes" with 2–3 crisp points each.
- Keep ALL facts 100% accurate for ${track.toUpperCase()} (cite exact Articles, years, sections, formulas where relevant).`;

  const userPrompt = `Create a structured educational diagram spec for:
"${cleanTopic}"

Layout guidance: ${styleMap[style] || styleMap.auto}
Return strictly valid JSON.`;

  const raw = await callGPT(
    [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ],
    { maxTokens: 2200, retries: 3, timeoutMs: 70000 }
  );

  const spec = extractJSON(raw);
  const svg = renderDiagramFromSpec(spec, track);

  return {
    title: spec.title || cleanTopic,
    style: spec.layout || style,
    svg,
    spec,
    createdAt: new Date().toISOString(),
  };
}
