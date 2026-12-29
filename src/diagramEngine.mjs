import { callGPT, isAIConfigured } from './aiClient.mjs';

/**
 * Strips potentially unsafe script/event-handler tags from AI-generated SVG code
 * while preserving clean shapes, paths, markers, gradients, text, and layouts.
 */
export function sanitizeSvg(svgRaw) {
  let s = String(svgRaw || '').trim();
  const fence = s.match(/```(?:svg|xml|html)?\s*([\s\S]*?)```/i);
  if (fence) s = fence[1].trim();
  const start = s.indexOf('<svg');
  const end = s.lastIndexOf('</svg>');
  if (start === -1 || end === -1) {
    throw new Error('AI did not return a valid <svg>...</svg> diagram.');
  }
  s = s.slice(start, end + 6);
  // Security cleanup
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

export const PRESET_DIAGRAMS = [
  {
    id: 'money_bill_vs_ordinary',
    title: 'Parliament: Ordinary Bill vs Money Bill Flow (Art. 107–111)',
    category: 'Polity',
    svg: `<svg viewBox="0 0 960 520" xmlns="http://www.w3.org/2000/svg" font-family="system-ui, sans-serif">
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#f8fafc"/><stop offset="100%" stop-color="#eef2ff"/></linearGradient>
        <marker id="arr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#475569"/></marker>
      </defs>
      <rect width="960" height="520" rx="16" fill="url(#bg)"/>
      <text x="480" y="42" text-anchor="middle" font-size="22" font-weight="800" fill="#1e1b4b">Ordinary Bill (Art. 107) vs Money Bill (Art. 110)</text>
      <text x="480" y="66" text-anchor="middle" font-size="13" fill="#475569">ExamForge Visual Explainer • Indian Parliament Legislative Procedure</text>
      <line x1="480" y1="90" x2="480" y2="490" stroke="#cbd5e1" stroke-dasharray="6,6" stroke-width="2"/>

      <rect x="40" y="92" width="400" height="36" rx="8" fill="#3730a3"/><text x="240" y="115" text-anchor="middle" font-size="14" font-weight="700" fill="#fff">ORDINARY BILL (Art. 107 &amp; 108)</text>
      <rect x="520" y="92" width="400" height="36" rx="8" fill="#059669"/><text x="720" y="115" text-anchor="middle" font-size="14" font-weight="700" fill="#fff">MONEY BILL (Art. 110 &amp; 109)</text>

      <rect x="80" y="150" width="320" height="52" rx="10" fill="#fff" stroke="#3730a3" stroke-width="2"/>
      <text x="240" y="173" text-anchor="middle" font-size="13" font-weight="700" fill="#0f172a">Introduced in EITHER House</text>
      <text x="240" y="191" text-anchor="middle" font-size="11.5" fill="#475569">No prior President recommendation needed</text>
      <line x1="240" y1="202" x2="240" y2="226" stroke="#475569" stroke-width="2" marker-end="url(#arr)"/>

      <rect x="80" y="230" width="320" height="56" rx="10" fill="#fff" stroke="#3730a3" stroke-width="2"/>
      <text x="240" y="253" text-anchor="middle" font-size="13" font-weight="700" fill="#0f172a">Other House: Can Amend / Reject</text>
      <text x="240" y="272" text-anchor="middle" font-size="11.5" fill="#475569">Max hold: 6 months → Deadlock possible</text>
      <line x1="240" y1="286" x2="240" y2="310" stroke="#475569" stroke-width="2" marker-end="url(#arr)"/>

      <rect x="80" y="314" width="320" height="54" rx="10" fill="#eef2ff" stroke="#6366f1" stroke-width="2"/>
      <text x="240" y="337" text-anchor="middle" font-size="13" font-weight="700" fill="#312e81">Joint Sitting ALLOWED (Art. 108)</text>
      <text x="240" y="355" text-anchor="middle" font-size="11.5" fill="#4338ca">Presided over by Lok Sabha Speaker</text>
      <line x1="240" y1="368" x2="240" y2="394" stroke="#475569" stroke-width="2" marker-end="url(#arr)"/>

      <rect x="80" y="398" width="320" height="62" rx="10" fill="#fef3c7" stroke="#d97706" stroke-width="2"/>
      <text x="240" y="422" text-anchor="middle" font-size="13" font-weight="700" fill="#92400e">President (Art. 111)</text>
      <text x="240" y="440" text-anchor="middle" font-size="11.5" fill="#78350f">Assent • Withhold • Return ONCE</text>
      <text x="240" y="454" text-anchor="middle" font-size="10.5" fill="#92400e">(Must assent if passed again)</text>

      <rect x="560" y="150" width="320" height="52" rx="10" fill="#fff" stroke="#059669" stroke-width="2"/>
      <text x="720" y="173" text-anchor="middle" font-size="13" font-weight="700" fill="#0f172a">Introduced ONLY in Lok Sabha</text>
      <text x="720" y="191" text-anchor="middle" font-size="11.5" fill="#475569">Prior President approval + Speaker certifies</text>
      <line x1="720" y1="202" x2="720" y2="226" stroke="#475569" stroke-width="2" marker-end="url(#arr)"/>

      <rect x="560" y="230" width="320" height="56" rx="10" fill="#fff" stroke="#059669" stroke-width="2"/>
      <text x="720" y="253" text-anchor="middle" font-size="13" font-weight="700" fill="#0f172a">Rajya Sabha: Advisory Only</text>
      <text x="720" y="272" text-anchor="middle" font-size="11.5" fill="#475569">Cannot amend/reject • Max hold: 14 days</text>
      <line x1="720" y1="286" x2="720" y2="310" stroke="#475569" stroke-width="2" marker-end="url(#arr)"/>

      <rect x="560" y="314" width="320" height="54" rx="10" fill="#fee2e2" stroke="#dc2626" stroke-width="2"/>
      <text x="720" y="337" text-anchor="middle" font-size="13" font-weight="700" fill="#991b1b">NO Joint Sitting Allowed</text>
      <text x="720" y="355" text-anchor="middle" font-size="11.5" fill="#b91c1c">Deemed passed after 14 days automatically</text>
      <line x1="720" y1="368" x2="720" y2="394" stroke="#475569" stroke-width="2" marker-end="url(#arr)"/>

      <rect x="560" y="398" width="320" height="62" rx="10" fill="#ecfdf5" stroke="#059669" stroke-width="2"/>
      <text x="720" y="422" text-anchor="middle" font-size="13" font-weight="700" fill="#065f46">President (Art. 111)</text>
      <text x="720" y="440" text-anchor="middle" font-size="11.5" fill="#047857">Assent or Withhold ONLY</text>
      <text x="720" y="454" text-anchor="middle" font-size="10.5" fill="#065f46">(CANNOT return for reconsideration!)</text>
    </svg>`,
  },
  {
    id: 'monetary_policy_transmission',
    title: 'RBI Monetary Policy Transmission Cycle',
    category: 'Economy',
    svg: `<svg viewBox="0 0 960 480" xmlns="http://www.w3.org/2000/svg" font-family="system-ui, sans-serif">
      <defs>
        <marker id="a2" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#3730a3"/></marker>
      </defs>
      <rect width="960" height="480" rx="16" fill="#f8fafc"/>
      <text x="480" y="42" text-anchor="middle" font-size="22" font-weight="800" fill="#0f172a">RBI Monetary Policy Transmission (Repo Rate Hike)</text>
      <text x="480" y="66" text-anchor="middle" font-size="13" fill="#475569">MPC (6 Members: 3 RBI + 3 Govt) • Inflation Target: 4% ± 2% (CPI Combined)</text>

      <rect x="40" y="120" width="190" height="90" rx="12" fill="#3730a3"/>
      <text x="135" y="158" text-anchor="middle" font-size="15" font-weight="800" fill="#fff">1. Repo Rate ↑</text>
      <text x="135" y="179" text-anchor="middle" font-size="11.5" fill="#e0e7ff">Banks pay higher rate</text>
      <text x="135" y="195" text-anchor="middle" font-size="11.5" fill="#e0e7ff">to borrow from RBI</text>
      <line x1="230" y1="165" x2="275" y2="165" stroke="#3730a3" stroke-width="3" marker-end="url(#a2)"/>

      <rect x="280" y="120" width="190" height="90" rx="12" fill="#4f46e5"/>
      <text x="375" y="158" text-anchor="middle" font-size="15" font-weight="800" fill="#fff">2. Cost of Funds ↑</text>
      <text x="375" y="179" text-anchor="middle" font-size="11.5" fill="#e0e7ff">EBLR / MCLR rises;</text>
      <text x="375" y="195" text-anchor="middle" font-size="11.5" fill="#e0e7ff">Deposit &amp; Bond yields ↑</text>
      <line x1="470" y1="165" x2="515" y2="165" stroke="#3730a3" stroke-width="3" marker-end="url(#a2)"/>

      <rect x="520" y="120" width="190" height="90" rx="12" fill="#0284c7"/>
      <text x="615" y="158" text-anchor="middle" font-size="15" font-weight="800" fill="#fff">3. Credit Slows ↓</text>
      <text x="615" y="179" text-anchor="middle" font-size="11.5" fill="#e0f2fe">EMIs ↑ → Borrowing ↓</text>
      <text x="615" y="195" text-anchor="middle" font-size="11.5" fill="#e0f2fe">Savings attractive ↑</text>
      <line x1="710" y1="165" x2="755" y2="165" stroke="#3730a3" stroke-width="3" marker-end="url(#a2)"/>

      <rect x="760" y="120" width="160" height="90" rx="12" fill="#059669"/>
      <text x="840" y="158" text-anchor="middle" font-size="15" font-weight="800" fill="#fff">4. Inflation ↓</text>
      <text x="840" y="179" text-anchor="middle" font-size="11.5" fill="#d1fae5">Aggregate Demand</text>
      <text x="840" y="195" text-anchor="middle" font-size="11.5" fill="#d1fae5">cools down</text>

      <rect x="60" y="255" width="400" height="175" rx="12" fill="#eef2ff" stroke="#818cf8" stroke-width="1.5"/>
      <text x="260" y="285" text-anchor="middle" font-size="14" font-weight="800" fill="#312e81">Quantitative Tools (Volume of Credit)</text>
      <text x="85" y="314" font-size="12.5" fill="#1e293b">• CRR: Cash parked with RBI (0% interest)</text>
      <text x="85" y="338" font-size="12.5" fill="#1e293b">• SLR: Liquid assets kept by banks (G-Secs/Gold)</text>
      <text x="85" y="362" font-size="12.5" fill="#1e293b">• OMO: Buying/selling Government Securities</text>
      <text x="85" y="386" font-size="12.5" fill="#1e293b">• SDF (Floor) &lt; Repo &lt; MSF / Bank Rate (Ceiling)</text>
      <text x="85" y="410" font-size="12" fill="#4338ca" font-weight="700">Note: SDF needs NO collateral (since 2022)!</text>

      <rect x="500" y="255" width="400" height="175" rx="12" fill="#ecfdf5" stroke="#34d399" stroke-width="1.5"/>
      <text x="700" y="285" text-anchor="middle" font-size="14" font-weight="800" fill="#065f46">Qualitative Tools (Direction of Credit)</text>
      <text x="525" y="314" font-size="12.5" fill="#1e293b">• Margin Requirements (LTV caps)</text>
      <text x="525" y="338" font-size="12.5" fill="#1e293b">• Priority Sector Lending (40% for domestic banks)</text>
      <text x="525" y="362" font-size="12.5" fill="#1e293b">• Moral Suasion &amp; Direct Action</text>
      <text x="525" y="386" font-size="12.5" fill="#1e293b">• Credit Rationing &amp; Consumer Credit Regulation</text>
      <text x="525" y="410" font-size="12" fill="#047857" font-weight="700">Exchange Rate Effect: Rate ↑ → Capital Inflow ↑ → ₹ Appreciates</text>
    </svg>`,
  },
  {
    id: 'indian_monsoon_enso_iod',
    title: 'Indian Monsoon Mechanism: ENSO, IOD & Jet Streams',
    category: 'Geography',
    svg: `<svg viewBox="0 0 960 470" xmlns="http://www.w3.org/2000/svg" font-family="system-ui, sans-serif">
      <rect width="960" height="470" rx="16" fill="#eff6ff"/>
      <text x="480" y="40" text-anchor="middle" font-size="22" font-weight="800" fill="#1e3a8a">Drivers of the Indian Southwest Monsoon</text>
      <text x="480" y="64" text-anchor="middle" font-size="13" fill="#475569">ExamForge Visual Explainer • Climatology (GS-1 Prelims &amp; Mains)</text>

      <rect x="40" y="96" width="280" height="165" rx="12" fill="#fff" stroke="#2563eb" stroke-width="2"/>
      <text x="180" y="124" text-anchor="middle" font-size="14.5" font-weight="800" fill="#1d4ed8">Thermal &amp; Pressure Setup</text>
      <text x="60" y="152" font-size="12" fill="#1e293b">1. Intense heating of Tibetan Plateau</text>
      <text x="60" y="174" font-size="12" fill="#1e293b">2. ITCZ shifts North over Ganga Plain</text>
      <text x="60" y="196" font-size="12" fill="#1e293b">3. Mascarene High (S. Indian Ocean)</text>
      <text x="60" y="218" font-size="12" fill="#1e293b">4. Coriolis deflects SE Trades → SW</text>
      <text x="60" y="242" font-size="11.5" font-weight="700" fill="#059669">Result: Moisture-laden SW winds</text>

      <rect x="340" y="96" width="280" height="165" rx="12" fill="#fff" stroke="#7c3aed" stroke-width="2"/>
      <text x="480" y="124" text-anchor="middle" font-size="14.5" font-weight="800" fill="#6d28d9">Upper Air Jet Streams</text>
      <text x="360" y="152" font-size="12" fill="#1e293b">• Subtropical Westerly Jet withdraws</text>
      <text x="360" y="174" font-size="12" fill="#1e293b">  north of Himalayas in June</text>
      <text x="360" y="198" font-size="12" fill="#1e293b">• Tropical Easterly Jet (TEJ) forms</text>
      <text x="360" y="220" font-size="12" fill="#1e293b">  from heated Tibet → Somalia</text>
      <text x="360" y="242" font-size="11.5" font-weight="700" fill="#7c3aed">Triggers sudden "Burst of Monsoon"</text>

      <rect x="640" y="96" width="280" height="165" rx="12" fill="#fff" stroke="#d97706" stroke-width="2"/>
      <text x="780" y="124" text-anchor="middle" font-size="14.5" font-weight="800" fill="#b45309">Ocean-Atmosphere Teleconnections</text>
      <text x="660" y="152" font-size="12" fill="#dc2626" font-weight="700">• El Niño: Warm E. Pacific → Weakens ✕</text>
      <text x="660" y="176" font-size="12" fill="#059669" font-weight="700">• La Niña: Cool E. Pacific → Strengthens ✓</text>
      <text x="660" y="200" font-size="12" fill="#059669" font-weight="700">• +ve IOD: Warm W. Indian Ocean ✓</text>
      <text x="660" y="224" font-size="12" fill="#dc2626" font-weight="700">• -ve IOD: Cool W. Indian Ocean ✕</text>
      <text x="660" y="244" font-size="11" fill="#475569">+ve IOD can offset El Niño impact!</text>

      <rect x="40" y="290" width="420" height="145" rx="12" fill="#dbeafe" stroke="#3b82f6" stroke-width="1.5"/>
      <text x="250" y="318" text-anchor="middle" font-size="14" font-weight="800" fill="#1e40af">Arabian Sea Branch</text>
      <text x="60" y="344" font-size="12" fill="#1e293b">• Strikes Western Ghats (Orographic heavy rain on Windward)</text>
      <text x="60" y="366" font-size="12" fill="#1e293b">• Rain-shadow dry zone: Deccan Plateau (Leeward)</text>
      <text x="60" y="388" font-size="12" fill="#1e293b">• Parallel to Aravallis → Rajasthan stays arid</text>
      <text x="60" y="410" font-size="12" fill="#1e293b">• Narmada-Tapi rift carries moisture inland</text>

      <rect x="500" y="290" width="420" height="145" rx="12" fill="#dcfce7" stroke="#16a34a" stroke-width="1.5"/>
      <text x="710" y="318" text-anchor="middle" font-size="14" font-weight="800" fill="#166534">Bay of Bengal Branch</text>
      <text x="520" y="344" font-size="12" fill="#1e293b">• Funnelled by Garo-Khasi-Jaintia hills → Mawsynram</text>
      <text x="520" y="366" font-size="12" fill="#1e293b">• Deflected West along Himalayas across Ganga Plain</text>
      <text x="520" y="388" font-size="12" fill="#1e293b">• Rainfall decreases East → West (Kolkata → Delhi)</text>
      <text x="520" y="410" font-size="12" fill="#1e293b">• Tamil Nadu gets NE Retreating Monsoon (Oct–Dec)</text>
    </svg>`,
  },
  {
    id: 'ecosystem_energy_pyramid',
    title: 'Ecological Energy Flow & 10% Lindeman Law',
    category: 'Environment',
    svg: `<svg viewBox="0 0 960 460" xmlns="http://www.w3.org/2000/svg" font-family="system-ui, sans-serif">
      <rect width="960" height="460" rx="16" fill="#f0fdf4"/>
      <text x="480" y="40" text-anchor="middle" font-size="22" font-weight="800" fill="#14532d">Energy Pyramid &amp; 10% Law (Unidirectional Energy Flow)</text>
      <polygon points="360,96 600,96 640,166 320,166" fill="#dc2626"/>
      <text x="480" y="130" text-anchor="middle" font-size="13" font-weight="800" fill="#fff">T4: Apex Predators</text>
      <text x="480" y="150" text-anchor="middle" font-size="12" fill="#fee2e2">10 J (0.1%)</text>

      <polygon points="315,172 645,172 695,244 265,244" fill="#ea580c"/>
      <text x="480" y="206" text-anchor="middle" font-size="13" font-weight="800" fill="#fff">T3: Secondary Consumers</text>
      <text x="480" y="226" text-anchor="middle" font-size="12" fill="#ffedd5">100 J (1%)</text>

      <polygon points="260,250 700,250 760,322 200,322" fill="#ca8a04"/>
      <text x="480" y="284" text-anchor="middle" font-size="14" font-weight="800" fill="#fff">T2: Primary Consumers (Herbivores)</text>
      <text x="480" y="305" text-anchor="middle" font-size="12" fill="#fef9c3">1,000 J (10%)</text>

      <polygon points="195,328 765,328 840,404 120,404" fill="#16a34a"/>
      <text x="480" y="364" text-anchor="middle" font-size="15" font-weight="800" fill="#fff">T1: Producers (Autotrophs / Plants)</text>
      <text x="480" y="386" text-anchor="middle" font-size="12.5" fill="#dcfce7">10,000 J (100% — captures ~1% of Sunlight)</text>

      <text x="480" y="434" text-anchor="middle" font-size="12.5" font-weight="700" fill="#166534">Energy Pyramid is ALWAYS Upright • 90% lost as heat at every transfer • Biomagnification increases UPWARD ↑</text>
      <rect x="40" y="102" width="210" height="108" rx="10" fill="#fff" stroke="#16a34a" stroke-width="1.5"/>
      <text x="145" y="128" text-anchor="middle" font-size="12.5" font-weight="800" fill="#14532d">Key Prelims Exceptions</text>
      <text x="54" y="152" font-size="11.5" fill="#1e293b">• Biomass Pyramid: Inverted</text>
      <text x="62" y="168" font-size="11.5" fill="#475569">in Marine / Pond ecosystems</text>
      <text x="54" y="190" font-size="11.5" fill="#1e293b">• Number Pyramid: Inverted</text>
      <text x="62" y="205" font-size="11.5" fill="#475569">for single Tree parasite chain</text>

      <rect x="710" y="102" width="210" height="108" rx="10" fill="#fff" stroke="#dc2626" stroke-width="1.5"/>
      <text x="815" y="128" text-anchor="middle" font-size="12.5" font-weight="800" fill="#991b1b">Biomagnification Rule</text>
      <text x="724" y="152" font-size="11.5" fill="#1e293b">Pollutant MUST be:</text>
      <text x="724" y="171" font-size="11.5" fill="#1e293b">1. Long-lived &amp; Mobile</text>
      <text x="724" y="188" font-size="11.5" fill="#1e293b">2. Fat-soluble (Lipophilic)</text>
      <text x="724" y="205" font-size="11.5" fill="#1e293b">3. Biologically active (DDT/Hg)</text>
    </svg>`,
  },
];

export async function generateVisualDiagram({ topic, style = 'auto', track = 'upsc' }) {
  if (!isAIConfigured()) {
    throw new Error('Azure OpenAI GPT-5 is not configured.');
  }
  const cleanTopic = String(topic || '').trim();
  if (!cleanTopic) throw new Error('Please enter a topic to visualize.');

  const styleGuides = {
    auto: 'Choose the clearest layout (flowchart, cycle, side-by-side comparison, hierarchy tree, timeline, or layered architecture).',
    flowchart: 'Use a step-by-step left-to-right or top-to-bottom flowchart with arrows and decision nodes.',
    comparison: 'Use a crisp two-column or three-column comparison matrix with color-coded headers.',
    timeline: 'Use a horizontal chronological timeline with milestone nodes alternating above and below the axis.',
    mindmap: 'Use a central concept node radiating neatly into 4–6 color-coded branches with concise bullet labels.',
    cycle: 'Use a circular closed-loop cycle diagram with curved/straight arrows and numbered stages.',
    hierarchy: 'Use a top-down organizational pyramid or tree hierarchy.',
  };

  const systemPrompt = `You are a master educational infographic designer specializing in crisp, textbook-grade inline SVG diagrams for ${track.toUpperCase()} exam preparation.
Return ONLY valid, standalone <svg viewBox="0 0 960 540" xmlns="http://www.w3.org/2000/svg" font-family="system-ui, -apple-system, sans-serif">...</svg> code (no HTML, no markdown explanation outside the SVG).

CRITICAL DESIGN RULES:
1. Background: soft light rounded rect (#f8fafc or soft pastel gradient) filling 0,0,960,540.
2. Title centered at y=40 (font-size 21, bold, dark slate #0f172a) + subtitle at y=64 (font-size 12.5, #475569).
3. Use harmonious high-contrast colors (indigo #3730a3, emerald #059669, sky #0284c7, amber #d97706, rose #e11d48, violet #7c3aed).
4. Ensure ZERO overlapping text or clipped boxes! Keep every line short (<=36 chars inside narrow boxes, wrap into separate <text> elements with dy/y spacing of 16–18px). Generous padding inside every box.
5. Define clean arrowhead <marker> inside <defs> for connecting arrows.
6. End with a crisp bottom takeaway strip (y ~500) summarizing the #1 exam trap or rule!
7. Encode ALL facts accurately for ${track.toUpperCase()}.`;

  const userPrompt = `Create a stunning, exam-ready educational SVG diagram explaining:
"${cleanTopic}"

Preferred layout style: ${styleGuides[style] || styleGuides.auto}
Output ONLY the <svg>...</svg> code.`;

  const raw = await callGPT(
    [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ],
    { maxTokens: 5500, retries: 3, timeoutMs: 90000 }
  );

  const svg = sanitizeSvg(raw);
  return {
    title: cleanTopic,
    style,
    svg,
    createdAt: new Date().toISOString(),
  };
}
