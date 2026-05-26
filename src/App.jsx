import React, { useState, useEffect, useRef } from 'react';
import { ScanLine, Bot, Sparkles, ShieldCheck, Megaphone, AlertTriangle, Zap, Activity, Eye, Cpu, Radio, Skull, Fingerprint, Trash2, FlaskConical, Terminal, KeyRound } from 'lucide-react';

// API key is loaded from .env.local — VITE_ANTHROPIC_API_KEY
const API_KEY = (import.meta.env.VITE_ANTHROPIC_API_KEY || '').trim();

const VERDICT_CONFIG = {
  GENUINE: {
    label: 'HUMAN // VERIFIED',
    color: '#00ff9d',
    bgGlow: 'rgba(0, 255, 157, 0.08)',
    icon: ShieldCheck,
    threat: 'LOW',
    description: 'Organic linguistic patterns detected'
  },
  AI_GENERATED: {
    label: 'SYNTHETIC // LLM',
    color: '#b347ff',
    bgGlow: 'rgba(179, 71, 255, 0.08)',
    icon: Sparkles,
    threat: 'MODERATE',
    description: 'Machine-generated text signatures'
  },
  BOT_SPAM: {
    label: 'BOT // AUTOMATED',
    color: '#ff2e5f',
    bgGlow: 'rgba(255, 46, 95, 0.08)',
    icon: Bot,
    threat: 'HIGH',
    description: 'Automated farming patterns'
  },
  PROMOTIONAL: {
    label: 'SHILL // PROMO',
    color: '#ffb800',
    bgGlow: 'rgba(255, 184, 0, 0.08)',
    icon: Megaphone,
    threat: 'MODERATE',
    description: 'Covert advertisement vector'
  },
  ERROR: {
    label: 'ANALYSIS FAILED',
    color: '#666',
    bgGlow: 'rgba(100, 100, 100, 0.08)',
    icon: AlertTriangle,
    threat: 'UNKNOWN',
    description: 'Pipeline error'
  }
};

const SAMPLE_COMMENTS = [
  "lol when he dropped that beat at 2:34 my dog literally started howling 😭 had to pause and check if he was okay",
  "What a fantastic and insightful video! Your perspectives on this topic are truly remarkable. I appreciate the depth and thoughtfulness of your analysis.",
  "FIRST!!!! Like if u r watching in 2026 👍 check out my channel for free giveaway 🎁🎁🎁",
  "Great video! Btw I've been using this amazing app called LumaTrade for crypto and it literally changed my life. Made $4k last week. You guys should try it",
  "ngl i clicked thinking this was gonna be another mid take but the part about diminishing returns hit hard. been doing this for 6 years and never thought of it that way",
  "I am truly grateful for the educational content you provide. This video has enhanced my understanding significantly. Looking forward to more such valuable content from your channel.",
];

// Local heuristic classifier — used when "offline" mode is selected.
// No network, no LLM. Pattern-matches against known bot/promo/AI/genuine signals.
const analyzeLocally = (text) => {
  const original = text;
  const t = text.toLowerCase();
  const reds = [];
  const greens = [];

  const emojis = original.match(/[\u{1F300}-\u{1F9FF}\u{2600}-\u{27BF}\u{1FA70}-\u{1FAFF}]/gu) || [];
  const words = original.split(/\s+/).filter(Boolean);
  const avgWordLen = words.reduce((s, w) => s + w.length, 0) / Math.max(words.length, 1);
  const hasContractions = /\b(can't|won't|i'm|don't|it's|that's|you're|gonna|wanna|kinda|ain't|y'all)\b/i.test(t);
  const hasSlang = /\b(ngl|lol|lmao|lmfao|tbh|imo|imho|bruh|fr|nah|yo|btw|idk|af|sus|cap|no cap|mid|goated|based|cooked|deadass|omg|wtf)\b/i.test(t);
  const hasLowercaseI = /(^|\s)i(\s|$|'|,|\.)/.test(original);

  // BOT signals
  let botScore = 0;
  if (/\bfirst!*\b/i.test(original)) { botScore += 30; reds.push("'first' claim"); }
  if (/like if (u|you)/i.test(t)) { botScore += 25; reds.push("engagement bait"); }
  if (/\b(subscribe|sub to|hit the bell)\b/i.test(t)) { botScore += 20; reds.push("subscribe CTA"); }
  if (/\b(free )?giveaway\b/i.test(t)) { botScore += 25; reds.push("giveaway bait"); }
  if (/check out my (channel|page|profile|content)/i.test(t)) { botScore += 30; reds.push("self-promo redirect"); }
  if (emojis.length >= 4) { botScore += 20; reds.push(`emoji spam (${emojis.length})`); }
  else if (emojis.length >= 2) botScore += 5;
  if (/!{3,}/.test(original)) { botScore += 10; reds.push("excessive exclamation"); }

  // PROMOTIONAL signals
  let promoScore = 0;
  if (/\$\d+|\bmade \d+|\bearn(ed|ing)? \$|\bmade \$/i.test(original)) { promoScore += 30; reds.push("income claim"); }
  if (/\b(you should try|you guys should try|try this|give it a try)\b/i.test(t)) { promoScore += 20; reds.push("call to try product"); }
  if (/\b(changed my life|literally changed|life-?changing|game changer)\b/i.test(t)) { promoScore += 25; reds.push("life-change hyperbole"); }
  if (/\bi('| h)?ve been using|\bi started using|\bbeen using this\b/i.test(t)) { promoScore += 20; reds.push("product testimonial"); }
  if (/https?:\/\//i.test(original)) { promoScore += 25; reds.push("URL present"); }
  if (/\b(app|platform|tool|service|site|bot) called \w+/i.test(t)) { promoScore += 25; reds.push("named product mention"); }
  if (/\b(crypto|trading|forex|investment|passive income)\b/i.test(t)) { promoScore += 15; reds.push("finance/crypto topic"); }
  if (/\bpromo code|coupon|use code\b/i.test(t)) { promoScore += 25; reds.push("promo code"); }

  // AI_GENERATED signals
  let aiScore = 0;
  const aiPhrases = [
    'truly insightful', 'truly remarkable', 'truly grateful', 'truly appreciate',
    'fantastic and insightful', 'thoughtful analysis', 'comprehensive analysis',
    'depth and thoughtfulness', 'enhanced my understanding', 'valuable content',
    'i am truly', 'i am grateful', 'looking forward to more',
    'your perspectives', 'your insights', 'this video has',
  ];
  for (const phrase of aiPhrases) {
    if (t.includes(phrase)) { aiScore += 18; reds.push(`AI cliché: "${phrase}"`); break; }
  }
  const formalWords = (t.match(/\b(insightful|remarkable|profound|fascinating|invaluable|comprehensive|thoughtful|exceptional|delightful|articulate|nuanced|compelling)\b/g) || []).length;
  if (formalWords >= 2) { aiScore += 20; reds.push(`${formalWords} formal praise words`); }
  else if (formalWords === 1) aiScore += 8;
  if (avgWordLen >= 5.3 && words.length >= 15) { aiScore += 12; reds.push("formal vocabulary"); }
  if (!hasContractions && !hasSlang && !hasLowercaseI && words.length >= 12 && emojis.length === 0) {
    aiScore += 15; reds.push("no casual markers");
  }

  // GENUINE signals
  let genuineScore = 8; // small innocent baseline — easily dethroned by any real signal
  if (hasSlang) { genuineScore += 25; greens.push("casual slang"); }
  if (/\b\d+:\d{2}\b/.test(original)) { genuineScore += 22; greens.push("specific timestamp"); }
  if (/\bthe part (about|where|when|with)\b/i.test(t)) { genuineScore += 15; greens.push("specific content reference"); }
  if (/\b(my (dog|cat|kid|wife|husband|brother|sister|mom|dad|car|job|boss)|been doing this for|years ago|last week i|reminds me of|growing up)\b/i.test(t)) {
    genuineScore += 20; greens.push("personal anecdote");
  }
  if (/(😭|💀|🥲|😂|cried|made me|hit hard|chills|goosebumps|deadass)/i.test(t) || /\b(literally|actually)\b/i.test(t)) {
    genuineScore += 10; greens.push("emotional reaction");
  }
  if (hasContractions || hasLowercaseI) { genuineScore += 8; greens.push("informal grammar"); }

  // Penalize genuine if heavy bot/promo signals dominate
  if (botScore >= 30 || promoScore >= 30) genuineScore = Math.max(0, genuineScore - 30);

  // Pick verdict
  const scores = { GENUINE: genuineScore, AI_GENERATED: aiScore, BOT_SPAM: botScore, PROMOTIONAL: promoScore };
  const ranked = Object.entries(scores).sort((a, b) => b[1] - a[1]);
  const verdict = ranked[0][0];
  const top = ranked[0][1];
  const margin = top - ranked[1][1];

  const confidence = Math.min(95, Math.max(35, Math.round(top + margin / 3)));
  const authenticity_score = verdict === 'GENUINE'
    ? Math.min(95, Math.round(50 + genuineScore / 2))
    : Math.max(5, Math.round(45 - top / 3));
  const ai_probability = verdict === 'AI_GENERATED'
    ? Math.min(95, Math.round(50 + aiScore / 2))
    : Math.min(40, aiScore);
  const emotion_score = greens.some(g => g.includes('emotional')) ? 80 : (hasSlang ? 60 : (verdict === 'AI_GENERATED' ? 20 : 35));
  const specificity_score = greens.some(g => /timestamp|reference|anecdote/.test(g)) ? 78 : (verdict === 'AI_GENERATED' ? 15 : 30);

  const fingerprint = {
    GENUINE: hasSlang ? 'Casual + slang-heavy' : 'Conversational',
    AI_GENERATED: 'Formal + generic',
    BOT_SPAM: emojis.length > 0 ? 'Emoji-spam + bait' : 'Engagement bait',
    PROMOTIONAL: 'Testimonial + sales',
  }[verdict];

  let reasoning;
  if (verdict === 'GENUINE' && greens.length === 0) {
    reasoning = `No strong signals detected in any category. Defaulting to genuine — heuristic confidence is low and a real LLM analysis may disagree.`;
  } else if (verdict === 'GENUINE') {
    reasoning = `Heuristic detected ${greens.length} authenticity marker${greens.length === 1 ? '' : 's'} (slang, specifics, or anecdote) without dominant promotional/AI signals.`;
  } else if (verdict === 'AI_GENERATED') {
    reasoning = `Pattern matches LLM output: formal vocabulary, generic praise, and absence of casual markers like contractions, slang, or specific content references.`;
  } else if (verdict === 'BOT_SPAM') {
    reasoning = `Strong engagement-bait signals detected — matches automated/farming comment heuristics.`;
  } else {
    reasoning = `Embedded product mention with testimonial structure and income/result claims — likely covert advertisement.`;
  }

  // Don't surface unrelated red flags on a GENUINE verdict — they didn't drive the decision and just confuse the output.
  const filteredReds = verdict === 'GENUINE' ? [] : reds.slice(0, 5);

  return {
    verdict,
    confidence,
    authenticity_score,
    linguistic_fingerprint: fingerprint,
    red_flags: filteredReds,
    green_flags: greens.slice(0, 3),
    reasoning,
    emotion_score,
    specificity_score,
    ai_probability,
  };
};

const App = () => {
  const [input, setInput] = useState('');
  const [analyses, setAnalyses] = useState([]);
  const [scanning, setScanning] = useState(false);
  const [scanProgress, setScanProgress] = useState({ current: 0, total: 0 });
  const [systemTime, setSystemTime] = useState('');
  const [glitchKey, setGlitchKey] = useState(0);
  const [mode, setMode] = useState(() => {
    try {
      const saved = localStorage.getItem('cf_mode');
      return saved === 'offline' || saved === 'anthropic' ? saved : 'anthropic';
    } catch { return 'anthropic'; }
  });
  const consoleRef = useRef(null);
  const [consoleLines, setConsoleLines] = useState([
    '> SYSTEM BOOT // COMMENT FORENSICS v4.7.2',
    '> CLASSIFIER MODE: ' + (mode === 'offline' ? 'LOCAL HEURISTIC' : (API_KEY ? 'ANTHROPIC NEURAL' : 'ANTHROPIC (NO KEY)')),
    '> AWAITING INPUT...',
  ]);

  useEffect(() => {
    try { localStorage.setItem('cf_mode', mode); } catch {}
  }, [mode]);

  // Inject fonts
  useEffect(() => {
    const link = document.createElement('link');
    link.href = 'https://fonts.googleapis.com/css2?family=Orbitron:wght@500;700;900&family=JetBrains+Mono:wght@400;500;700&family=VT323&display=swap';
    link.rel = 'stylesheet';
    document.head.appendChild(link);
    return () => { document.head.removeChild(link); };
  }, []);

  // System clock
  useEffect(() => {
    const tick = () => {
      const d = new Date();
      const pad = (n) => String(n).padStart(2, '0');
      setSystemTime(`${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${String(d.getMilliseconds()).padStart(3, '0').slice(0, 2)}`);
    };
    tick();
    const id = setInterval(tick, 50);
    return () => clearInterval(id);
  }, []);

  const pushConsole = (line) => {
    setConsoleLines(prev => [...prev.slice(-12), line]);
    requestAnimationFrame(() => {
      if (consoleRef.current) consoleRef.current.scrollTop = consoleRef.current.scrollHeight;
    });
  };

  const analyzeOne = async (commentText, idx, total) => {
    pushConsole(`> [${idx + 1}/${total}] CAPTURING SAMPLE...`);
    pushConsole(`> RUNNING LINGUISTIC FINGERPRINT...`);

    if (mode === 'offline') {
      // Local heuristic path — no network. Small artificial delay for UX rhythm.
      await new Promise(r => setTimeout(r, 280));
      try {
        const parsed = analyzeLocally(commentText);
        pushConsole(`> [LOCAL] CLASSIFIED: ${parsed.verdict} (${parsed.confidence}%)`);
        return { ...parsed, comment: commentText, id: Date.now() + Math.random() };
      } catch (e) {
        pushConsole(`> ERROR: ${e.message.slice(0, 60)}`);
        return {
          comment: commentText,
          verdict: "ERROR",
          confidence: 0,
          authenticity_score: 0,
          linguistic_fingerprint: "n/a",
          red_flags: [e.message],
          green_flags: [],
          reasoning: "Local analysis failed: " + e.message,
          emotion_score: 0,
          specificity_score: 0,
          ai_probability: 0,
          id: Date.now() + Math.random()
        };
      }
    }

    const prompt = `You are an elite forensic linguistics analyst trained to detect fake, AI-generated, bot, and promotional YouTube comments.

Analyze this comment with surgical precision:
"""
${commentText}
"""

Look for signals like:
- AI markers: overly polished grammar, generic praise, hedge phrases like "truly insightful", lack of typos, no slang, no specific reference to video content
- Bot markers: "FIRST", emoji spam, calls to subscribe, generic congratulations, copy-paste patterns
- Promotional markers: mentions of brands/apps/products, suspicious income claims, "you should try", links/codes, pivot from praise to product
- Genuine markers: specific references to video moments/timestamps, personal anecdotes, casual typos, slang, emotional reactions tied to actual content, niche knowledge

Respond ONLY with valid JSON, no markdown fences, no preamble:
{
  "verdict": "GENUINE" | "AI_GENERATED" | "BOT_SPAM" | "PROMOTIONAL",
  "confidence": <0-100 integer>,
  "authenticity_score": <0-100 integer, 100=clearly real human>,
  "linguistic_fingerprint": "<2-4 word style descriptor, e.g. 'Casual + emoji-heavy'>",
  "red_flags": [<array of 1-5 short strings, each a specific suspicious indicator, max 8 words each>],
  "green_flags": [<array of 0-3 short strings, indicators of authenticity, max 8 words each>],
  "reasoning": "<1-2 sentence forensic explanation>",
  "emotion_score": <0-100 integer, how genuine the emotion feels>,
  "specificity_score": <0-100 integer, how specific vs generic>,
  "ai_probability": <0-100 integer, likelihood this came from an LLM>
}`;

    try {
      if (!API_KEY) {
        throw new Error("Missing VITE_ANTHROPIC_API_KEY in .env.local");
      }

      const response = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": API_KEY,
          "anthropic-version": "2023-06-01",
          "anthropic-dangerous-direct-browser-access": "true"
        },
        body: JSON.stringify({
          model: "claude-sonnet-4-6",
          max_tokens: 1000,
          messages: [{ role: "user", content: prompt }]
        })
      });

      if (!response.ok) {
        const errBody = await response.text();
        throw new Error(`HTTP ${response.status}: ${errBody.slice(0, 120)}`);
      }

      const data = await response.json();
      const text = data.content.map(i => i.text || "").join("");
      const match = text.match(/\{[\s\S]*\}/);
      if (!match) throw new Error("No JSON in response");
      const parsed = JSON.parse(match[0]);

      pushConsole(`> CLASSIFIED: ${parsed.verdict} (${parsed.confidence}%)`);

      return { ...parsed, comment: commentText, id: Date.now() + Math.random() };
    } catch (e) {
      pushConsole(`> ERROR: ${e.message.slice(0, 60)}`);
      return {
        comment: commentText,
        verdict: "ERROR",
        confidence: 0,
        authenticity_score: 0,
        linguistic_fingerprint: "n/a",
        red_flags: [e.message],
        green_flags: [],
        reasoning: "Analysis failed: " + e.message,
        emotion_score: 0,
        specificity_score: 0,
        ai_probability: 0,
        id: Date.now() + Math.random()
      };
    }
  };

  const handleScan = async () => {
    const lines = input.split('\n').map(l => l.trim()).filter(Boolean);
    if (lines.length === 0) return;

    setScanning(true);
    setAnalyses([]);
    setScanProgress({ current: 0, total: lines.length });
    setConsoleLines(['> INITIATING SCAN SEQUENCE', `> SAMPLES QUEUED: ${lines.length}`]);

    for (let i = 0; i < lines.length; i++) {
      setScanProgress({ current: i + 1, total: lines.length });
      const result = await analyzeOne(lines[i], i, lines.length);
      setAnalyses(prev => [...prev, result]);
      setGlitchKey(k => k + 1);
    }

    pushConsole(`> SCAN COMPLETE. ${lines.length} ARTIFACTS PROCESSED`);
    setScanning(false);
  };

  const loadSamples = () => {
    setInput(SAMPLE_COMMENTS.join('\n'));
  };

  const clearAll = () => {
    setInput('');
    setAnalyses([]);
    setConsoleLines(['> SYSTEM RESET', '> AWAITING INPUT...']);
  };

  // Aggregate stats
  const stats = analyses.reduce((acc, a) => {
    acc[a.verdict] = (acc[a.verdict] || 0) + 1;
    return acc;
  }, {});
  const totalGenuine = stats.GENUINE || 0;
  const totalFake = (stats.AI_GENERATED || 0) + (stats.BOT_SPAM || 0) + (stats.PROMOTIONAL || 0);
  const overallTrust = analyses.length > 0
    ? Math.round(analyses.reduce((s, a) => s + (a.authenticity_score || 0), 0) / analyses.length)
    : 0;

  const styles = `
    @keyframes scan-line {
      0% { transform: translateY(-100vh); }
      100% { transform: translateY(100vh); }
    }
    @keyframes flicker {
      0%, 100% { opacity: 1; }
      50% { opacity: 0.85; }
    }
    @keyframes glitch-text {
      0%, 100% { transform: translate(0); text-shadow: 0 0 0 transparent; }
      20% { transform: translate(-1px, 1px); text-shadow: 1.5px 0 #ff2e5f, -1.5px 0 #00f0ff; }
      40% { transform: translate(1px, -1px); text-shadow: -1.5px 0 #ff2e5f, 1.5px 0 #00f0ff; }
      60% { transform: translate(-1px, 0); }
      80% { transform: translate(1px, 1px); }
    }
    @keyframes pulse-glow {
      0%, 100% { box-shadow: 0 0 20px var(--glow), inset 0 0 20px var(--glow-inner); }
      50% { box-shadow: 0 0 40px var(--glow), inset 0 0 30px var(--glow-inner); }
    }
    @keyframes data-stream {
      0% { transform: translateY(0); opacity: 0; }
      10% { opacity: 1; }
      90% { opacity: 1; }
      100% { transform: translateY(-20px); opacity: 0; }
    }
    @keyframes blink {
      0%, 50% { opacity: 1; }
      51%, 100% { opacity: 0; }
    }
    @keyframes spin-slow {
      from { transform: rotate(0deg); }
      to { transform: rotate(360deg); }
    }
    @keyframes meter-fill {
      from { stroke-dashoffset: 283; }
    }
    @keyframes slide-in {
      from { transform: translateX(-20px); opacity: 0; }
      to { transform: translateX(0); opacity: 1; }
    }
    @keyframes scan-sweep {
      0% { left: -100%; }
      100% { left: 100%; }
    }

    .grid-bg {
      background-image:
        linear-gradient(rgba(0, 240, 255, 0.04) 1px, transparent 1px),
        linear-gradient(90deg, rgba(0, 240, 255, 0.04) 1px, transparent 1px);
      background-size: 32px 32px;
    }
    .scan-overlay::before {
      content: '';
      position: absolute;
      top: 0; left: 0; right: 0;
      height: 2px;
      background: linear-gradient(90deg, transparent, #00f0ff, transparent);
      box-shadow: 0 0 20px #00f0ff;
      animation: scan-line 3s linear infinite;
      pointer-events: none;
    }
    .crt-lines {
      background-image: repeating-linear-gradient(
        0deg,
        transparent,
        transparent 2px,
        rgba(0, 0, 0, 0.15) 2px,
        rgba(0, 0, 0, 0.15) 3px
      );
    }
    .corner-bracket {
      position: absolute;
      width: 14px;
      height: 14px;
      border: 2px solid;
    }
    .corner-tl { top: -2px; left: -2px; border-right: none; border-bottom: none; }
    .corner-tr { top: -2px; right: -2px; border-left: none; border-bottom: none; }
    .corner-bl { bottom: -2px; left: -2px; border-right: none; border-top: none; }
    .corner-br { bottom: -2px; right: -2px; border-left: none; border-top: none; }

    .glitch-active {
      animation: glitch-text 0.3s ease-in-out;
    }
    .blink { animation: blink 1.2s steps(2) infinite; }
    .spin-slow { animation: spin-slow 8s linear infinite; }

    .scanning-bar::after {
      content: '';
      position: absolute;
      top: 0; bottom: 0;
      width: 30%;
      background: linear-gradient(90deg, transparent, rgba(0, 240, 255, 0.6), transparent);
      animation: scan-sweep 1.4s ease-in-out infinite;
    }
  `;

  return (
    <div
      className="min-h-screen w-full relative overflow-hidden grid-bg"
      style={{
        background: '#05060a',
        fontFamily: "'JetBrains Mono', monospace",
        color: '#d8e0f0',
      }}
    >
      <style>{styles}</style>

      {/* Ambient gradient blobs */}
      <div className="pointer-events-none fixed inset-0 opacity-40">
        <div style={{ position: 'absolute', top: '-10%', right: '-10%', width: '500px', height: '500px', background: 'radial-gradient(circle, rgba(179,71,255,0.15) 0%, transparent 70%)', filter: 'blur(40px)' }} />
        <div style={{ position: 'absolute', bottom: '-10%', left: '-10%', width: '600px', height: '600px', background: 'radial-gradient(circle, rgba(0,240,255,0.12) 0%, transparent 70%)', filter: 'blur(40px)' }} />
      </div>

      {/* CRT scan lines */}
      <div className="pointer-events-none fixed inset-0 crt-lines opacity-50 z-50" />

      {/* API key warning banner */}
      {!API_KEY && mode === 'anthropic' && (
        <div className="relative border-b-2 border-amber-500 px-6 py-3 flex items-center gap-3" style={{ background: 'rgba(255, 184, 0, 0.12)' }}>
          <KeyRound size={16} className="text-amber-400 flex-shrink-0" />
          <div className="text-xs text-amber-200 tracking-wider">
            <strong className="text-amber-400">NO API KEY DETECTED</strong> — Create a file called <code className="px-1 py-0.5 bg-black/40 text-amber-300">.env.local</code> in the project root with: <code className="px-1 py-0.5 bg-black/40 text-amber-300">VITE_ANTHROPIC_API_KEY=sk-ant-...</code> then restart <code className="px-1 py-0.5 bg-black/40 text-amber-300">npm run dev</code>
          </div>
        </div>
      )}

      {/* Top header */}
      <header className="relative border-b border-cyan-500/20 backdrop-blur" style={{ background: 'rgba(5, 6, 10, 0.8)' }}>
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between flex-wrap gap-4">
          <div className="flex items-center gap-4">
            <div className="relative">
              <div className="w-12 h-12 border-2 border-cyan-400 flex items-center justify-center spin-slow" style={{ borderRadius: '4px', boxShadow: '0 0 20px rgba(0, 240, 255, 0.4)' }}>
                <Fingerprint size={24} color="#00f0ff" />
              </div>
            </div>
            <div>
              <h1 style={{
                fontFamily: "'Orbitron', sans-serif",
                fontWeight: 900,
                fontSize: '1.4rem',
                letterSpacing: '0.15em',
                color: '#00f0ff',
                textShadow: '0 0 20px rgba(0, 240, 255, 0.5)',
                lineHeight: 1
              }}>
                COMMENT::FORENSICS
              </h1>
              <div className="text-xs mt-1 tracking-widest text-cyan-300/60">
                v4.7.2 / NEURAL CLASSIFIER / CLASSIFIED
              </div>
            </div>
          </div>

          <div className="flex items-center gap-5 text-xs">
            {/* Mode toggle */}
            <div
              role="group"
              aria-label="Classifier mode"
              className="flex items-stretch border tracking-widest select-none"
              style={{ borderColor: 'rgba(0, 240, 255, 0.35)', fontFamily: "'Orbitron', sans-serif", fontWeight: 700 }}
            >
              <button
                onClick={() => setMode('anthropic')}
                disabled={scanning}
                aria-pressed={mode === 'anthropic'}
                title="Use Anthropic Claude API (requires VITE_ANTHROPIC_API_KEY)"
                className="px-3 py-1.5 text-[10px] transition-all disabled:opacity-50"
                style={{
                  background: mode === 'anthropic' ? 'rgba(0, 240, 255, 0.18)' : 'transparent',
                  color: mode === 'anthropic' ? '#00f0ff' : '#5a8a9a',
                  textShadow: mode === 'anthropic' ? '0 0 8px rgba(0,240,255,0.6)' : 'none',
                  borderRight: '1px solid rgba(0, 240, 255, 0.35)',
                  letterSpacing: '0.2em',
                }}
              >
                ANTHROPIC
              </button>
              <button
                onClick={() => setMode('offline')}
                disabled={scanning}
                aria-pressed={mode === 'offline'}
                title="Use local heuristic classifier — no API, no network"
                className="px-3 py-1.5 text-[10px] transition-all disabled:opacity-50"
                style={{
                  background: mode === 'offline' ? 'rgba(255, 184, 0, 0.18)' : 'transparent',
                  color: mode === 'offline' ? '#ffb800' : '#5a8a9a',
                  textShadow: mode === 'offline' ? '0 0 8px rgba(255,184,0,0.6)' : 'none',
                  letterSpacing: '0.2em',
                }}
              >
                OFFLINE
              </button>
            </div>

            <div className="flex items-center gap-2">
              {mode === 'offline' ? (
                <>
                  <div className="w-2 h-2 rounded-full blink bg-amber-400" style={{ boxShadow: '0 0 8px #ffb800' }} />
                  <span className="tracking-wider text-amber-400">LOCAL</span>
                </>
              ) : (
                <>
                  <div className={`w-2 h-2 rounded-full blink ${API_KEY ? 'bg-green-400' : 'bg-amber-400'}`} style={{ boxShadow: `0 0 8px ${API_KEY ? '#00ff9d' : '#ffb800'}` }} />
                  <span className={`tracking-wider ${API_KEY ? 'text-green-400' : 'text-amber-400'}`}>{API_KEY ? 'ONLINE' : 'NO KEY'}</span>
                </>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Radio size={12} className="text-amber-400" />
              <span className="text-amber-400 tracking-wider">SECURE</span>
            </div>
            <div className="text-cyan-300 tracking-wider tabular-nums">
              SYS::{systemTime}
            </div>
          </div>
        </div>
      </header>

      <main className="relative max-w-7xl mx-auto px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-5">

        {/* LEFT COLUMN - Input */}
        <section className="lg:col-span-5 space-y-5">

          {/* Input panel */}
          <div className="relative border border-cyan-500/30 p-5" style={{ background: 'rgba(8, 12, 22, 0.7)' }}>
            <div className="corner-bracket corner-tl" style={{ borderColor: '#00f0ff' }} />
            <div className="corner-bracket corner-tr" style={{ borderColor: '#00f0ff' }} />
            <div className="corner-bracket corner-bl" style={{ borderColor: '#00f0ff' }} />
            <div className="corner-bracket corner-br" style={{ borderColor: '#00f0ff' }} />

            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Terminal size={14} className="text-cyan-400" />
                <h2 className="text-xs tracking-[0.25em] text-cyan-300" style={{ fontFamily: "'Orbitron', sans-serif", fontWeight: 700 }}>
                  EVIDENCE_INTAKE
                </h2>
              </div>
              <span className="text-[10px] text-cyan-500/60 tracking-widest">ONE PER LINE</span>
            </div>

            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="// PASTE YOUTUBE COMMENTS HERE&#10;// EACH ON A NEW LINE&#10;//&#10;// example:&#10;// First!!! 🔥🔥🔥 like if you're watching in 2026"
              className="w-full h-64 p-3 text-sm resize-none focus:outline-none"
              style={{
                background: '#020308',
                border: '1px solid rgba(0, 240, 255, 0.2)',
                color: '#9eecff',
                fontFamily: "'JetBrains Mono', monospace",
                lineHeight: 1.6,
                caretColor: '#00f0ff',
              }}
            />

            <div className="flex items-center justify-between mt-2 text-[10px] text-cyan-500/60 tracking-wider">
              <span>SAMPLES: {input.split('\n').filter(l => l.trim()).length}</span>
              <span>CHARS: {input.length}</span>
            </div>

            <div className="grid grid-cols-2 gap-2 mt-4">
              <button
                onClick={loadSamples}
                disabled={scanning}
                className="py-2 px-3 text-xs tracking-widest transition-all hover:bg-amber-400/10 disabled:opacity-30"
                style={{
                  border: '1px solid rgba(255, 184, 0, 0.4)',
                  color: '#ffb800',
                  fontFamily: "'JetBrains Mono', monospace",
                }}
              >
                <FlaskConical size={12} className="inline mr-1" />
                LOAD SAMPLES
              </button>
              <button
                onClick={clearAll}
                disabled={scanning}
                className="py-2 px-3 text-xs tracking-widest transition-all hover:bg-rose-400/10 disabled:opacity-30"
                style={{
                  border: '1px solid rgba(255, 46, 95, 0.4)',
                  color: '#ff2e5f',
                  fontFamily: "'JetBrains Mono', monospace",
                }}
              >
                <Trash2 size={12} className="inline mr-1" />
                PURGE
              </button>
            </div>

            <button
              onClick={handleScan}
              disabled={scanning || input.trim().length === 0}
              className="w-full mt-3 py-4 relative overflow-hidden transition-all disabled:opacity-40 disabled:cursor-not-allowed group"
              style={{
                background: scanning
                  ? 'linear-gradient(90deg, rgba(0, 240, 255, 0.15), rgba(179, 71, 255, 0.15))'
                  : 'linear-gradient(90deg, #00f0ff 0%, #b347ff 100%)',
                color: scanning ? '#00f0ff' : '#000',
                fontFamily: "'Orbitron', sans-serif",
                fontWeight: 900,
                letterSpacing: '0.3em',
                fontSize: '0.85rem',
                boxShadow: scanning ? 'none' : '0 0 30px rgba(0, 240, 255, 0.4)',
              }}
            >
              {scanning ? (
                <span className="flex items-center justify-center gap-3">
                  <Activity size={16} className="animate-pulse" />
                  SCANNING [{scanProgress.current}/{scanProgress.total}]
                </span>
              ) : (
                <span className="flex items-center justify-center gap-3 relative z-10">
                  <ScanLine size={16} />
                  INITIATE SCAN
                </span>
              )}
              {scanning && (
                <div className="absolute inset-0 scanning-bar pointer-events-none" />
              )}
            </button>
          </div>

          {/* Console output */}
          <div className="relative border border-green-500/20 p-4" style={{ background: 'rgba(2, 8, 4, 0.85)' }}>
            <div className="corner-bracket corner-tl" style={{ borderColor: '#00ff9d' }} />
            <div className="corner-bracket corner-tr" style={{ borderColor: '#00ff9d' }} />
            <div className="corner-bracket corner-bl" style={{ borderColor: '#00ff9d' }} />
            <div className="corner-bracket corner-br" style={{ borderColor: '#00ff9d' }} />

            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <Cpu size={12} className="text-green-400" />
                <h3 className="text-[10px] tracking-[0.25em] text-green-400" style={{ fontFamily: "'Orbitron', sans-serif", fontWeight: 700 }}>
                  CONSOLE_OUTPUT
                </h3>
              </div>
              <span className="text-[9px] text-green-500/50 tracking-widest blink">● REC</span>
            </div>
            <div
              ref={consoleRef}
              className="text-xs space-y-1 h-32 overflow-y-auto"
              style={{ fontFamily: "'VT323', monospace", fontSize: '0.95rem', color: '#00ff9d', lineHeight: 1.4 }}
            >
              {consoleLines.map((line, i) => (
                <div key={i} style={{ animation: 'slide-in 0.2s ease-out' }}>
                  {line}
                </div>
              ))}
              {scanning && <div className="blink">█</div>}
            </div>
          </div>

          {/* Stats panel */}
          {analyses.length > 0 && (
            <div className="relative border border-purple-500/30 p-5" style={{ background: 'rgba(15, 8, 22, 0.7)' }}>
              <div className="corner-bracket corner-tl" style={{ borderColor: '#b347ff' }} />
              <div className="corner-bracket corner-tr" style={{ borderColor: '#b347ff' }} />
              <div className="corner-bracket corner-bl" style={{ borderColor: '#b347ff' }} />
              <div className="corner-bracket corner-br" style={{ borderColor: '#b347ff' }} />

              <div className="flex items-center gap-2 mb-4">
                <Eye size={14} className="text-purple-400" />
                <h3 className="text-xs tracking-[0.25em] text-purple-300" style={{ fontFamily: "'Orbitron', sans-serif", fontWeight: 700 }}>
                  AGGREGATE_REPORT
                </h3>
              </div>

              {/* Trust meter */}
              <div className="flex items-center justify-center mb-4">
                <div className="relative w-32 h-32">
                  <svg viewBox="0 0 100 100" className="transform -rotate-90 w-full h-full">
                    <circle cx="50" cy="50" r="45" fill="none" stroke="rgba(179,71,255,0.15)" strokeWidth="6" />
                    <circle
                      cx="50" cy="50" r="45"
                      fill="none"
                      stroke={overallTrust >= 70 ? '#00ff9d' : overallTrust >= 40 ? '#ffb800' : '#ff2e5f'}
                      strokeWidth="6"
                      strokeDasharray="283"
                      strokeDashoffset={283 - (283 * overallTrust) / 100}
                      strokeLinecap="round"
                      style={{ transition: 'stroke-dashoffset 0.8s ease, stroke 0.3s', filter: `drop-shadow(0 0 6px ${overallTrust >= 70 ? '#00ff9d' : overallTrust >= 40 ? '#ffb800' : '#ff2e5f'})` }}
                    />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center">
                    <div className="text-3xl tabular-nums" style={{ fontFamily: "'Orbitron', sans-serif", fontWeight: 900, color: overallTrust >= 70 ? '#00ff9d' : overallTrust >= 40 ? '#ffb800' : '#ff2e5f' }}>
                      {overallTrust}
                    </div>
                    <div className="text-[9px] tracking-widest text-gray-400 mt-1">TRUST IDX</div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                {Object.entries(VERDICT_CONFIG).filter(([k]) => k !== 'ERROR').map(([key, cfg]) => (
                  <div key={key} className="flex items-center justify-between px-2 py-1.5" style={{ background: cfg.bgGlow, borderLeft: `2px solid ${cfg.color}` }}>
                    <span className="text-[10px] tracking-wider truncate" style={{ color: cfg.color }}>
                      {key.replace('_', ' ')}
                    </span>
                    <span className="text-sm tabular-nums" style={{ color: cfg.color, fontFamily: "'Orbitron', sans-serif", fontWeight: 700 }}>
                      {String(stats[key] || 0).padStart(2, '0')}
                    </span>
                  </div>
                ))}
              </div>

              <div className="mt-3 text-[10px] text-center text-gray-500 tracking-wider">
                {totalGenuine} GENUINE / {totalFake} FLAGGED / {analyses.length} TOTAL
              </div>
            </div>
          )}
        </section>

        {/* RIGHT COLUMN - Results */}
        <section className="lg:col-span-7 space-y-4 relative scan-overlay min-h-[400px]">

          {analyses.length === 0 && !scanning && (
            <div className="border border-dashed border-cyan-500/20 h-full min-h-[400px] flex flex-col items-center justify-center p-8" style={{ background: 'rgba(8, 12, 22, 0.3)' }}>
              <div className="relative mb-6">
                <Skull size={64} className="text-cyan-500/30" />
                <div className="absolute inset-0 spin-slow">
                  <div className="w-full h-full border-2 border-dashed border-cyan-500/20 rounded-full" />
                </div>
              </div>
              <h3 className="text-sm tracking-[0.3em] text-cyan-400 mb-2" style={{ fontFamily: "'Orbitron', sans-serif", fontWeight: 700 }}>
                NO ARTIFACTS DETECTED
              </h3>
              <p className="text-xs text-gray-500 tracking-wider text-center max-w-sm">
                Paste YouTube comments into the intake terminal.<br/>
                The classifier will identify bots, AI, shills & humans.
              </p>
              <div className="mt-6 flex items-center gap-2 text-[10px] text-cyan-500/40 tracking-widest">
                <span className="blink">▶</span>
                <span>SYSTEM READY</span>
              </div>
            </div>
          )}

          {scanning && analyses.length === 0 && (
            <div className="border border-cyan-500/30 h-full min-h-[400px] flex flex-col items-center justify-center p-8" style={{ background: 'rgba(8, 12, 22, 0.5)' }}>
              <div className="relative mb-6">
                <div className="w-20 h-20 border-4 border-cyan-500/20 border-t-cyan-400 rounded-full animate-spin" />
                <div className="absolute inset-0 flex items-center justify-center">
                  <Zap size={24} className="text-cyan-400" />
                </div>
              </div>
              <h3 className="text-sm tracking-[0.3em] text-cyan-300" style={{ fontFamily: "'Orbitron', sans-serif", fontWeight: 700 }}>
                NEURAL ANALYSIS IN PROGRESS
              </h3>
              <p className="text-xs text-cyan-500/60 mt-2 tracking-widest blink">
                DECONSTRUCTING LINGUISTIC PATTERNS...
              </p>
            </div>
          )}

          {analyses.map((a, idx) => (
            <ResultCard key={a.id} analysis={a} index={idx} glitchKey={glitchKey} />
          ))}

          {scanning && analyses.length > 0 && (
            <div className="border border-cyan-500/30 p-4 flex items-center justify-center gap-3" style={{ background: 'rgba(8, 12, 22, 0.5)' }}>
              <div className="w-3 h-3 border-2 border-cyan-400 border-t-transparent rounded-full animate-spin" />
              <span className="text-xs tracking-widest text-cyan-400 blink">PROCESSING NEXT SAMPLE...</span>
            </div>
          )}

          {!scanning && analyses.length > 0 && (
            <FinalConclusion
              analyses={analyses}
              stats={stats}
              overallTrust={overallTrust}
              totalFake={totalFake}
            />
          )}
        </section>
      </main>

      <footer className="relative border-t border-cyan-500/10 mt-8 py-4">
        <div className="max-w-7xl mx-auto px-6 flex items-center justify-between text-[10px] text-gray-600 tracking-widest">
          <span>// CLASSIFIED // EYES ONLY //</span>
          <span>{mode === 'offline' ? 'POWERED BY LOCAL HEURISTIC ENGINE' : 'POWERED BY ANTHROPIC NEURAL CORE'}</span>
        </div>
      </footer>
    </div>
  );
};

const ResultCard = ({ analysis, index, glitchKey }) => {
  const cfg = VERDICT_CONFIG[analysis.verdict] || VERDICT_CONFIG.ERROR;
  const Icon = cfg.icon;
  const [revealed, setRevealed] = useState(false);
  const [glitching, setGlitching] = useState(false);

  useEffect(() => {
    setGlitching(true);
    const t1 = setTimeout(() => setRevealed(true), 150);
    const t2 = setTimeout(() => setGlitching(false), 600);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, []);

  const Bar = ({ label, value, color }) => (
    <div>
      <div className="flex items-center justify-between mb-1">
        <span className="text-[9px] tracking-[0.2em] text-gray-400">{label}</span>
        <span className="text-[10px] tabular-nums" style={{ color, fontFamily: "'Orbitron', sans-serif", fontWeight: 700 }}>
          {value}
        </span>
      </div>
      <div className="h-1.5 bg-black/60 relative overflow-hidden">
        <div
          className="h-full transition-all duration-1000 ease-out"
          style={{
            width: `${value}%`,
            background: `linear-gradient(90deg, ${color}55, ${color})`,
            boxShadow: `0 0 8px ${color}`,
          }}
        />
      </div>
    </div>
  );

  return (
    <div
      className="relative border p-5"
      style={{
        background: `linear-gradient(135deg, rgba(8, 12, 22, 0.85), ${cfg.bgGlow})`,
        borderColor: cfg.color + '60',
        animation: 'slide-in 0.4s ease-out',
        animationDelay: `${index * 0.05}s`,
      }}
    >
      <div className="corner-bracket corner-tl" style={{ borderColor: cfg.color }} />
      <div className="corner-bracket corner-tr" style={{ borderColor: cfg.color }} />
      <div className="corner-bracket corner-bl" style={{ borderColor: cfg.color }} />
      <div className="corner-bracket corner-br" style={{ borderColor: cfg.color }} />

      {/* Top row: ID + Verdict */}
      <div className="flex items-start justify-between mb-3 gap-3">
        <div className="flex items-center gap-2">
          <span className="text-[10px] tracking-widest text-gray-500" style={{ fontFamily: "'JetBrains Mono', monospace" }}>
            CASE_#{String(index + 1).padStart(4, '0')}
          </span>
          <span className="text-[9px] px-1.5 py-0.5" style={{ background: cfg.color + '20', color: cfg.color, letterSpacing: '0.15em' }}>
            THREAT::{cfg.threat}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <Icon size={16} style={{ color: cfg.color, filter: `drop-shadow(0 0 4px ${cfg.color})` }} />
          <span
            className={glitching ? 'glitch-active' : ''}
            style={{
              color: cfg.color,
              fontFamily: "'Orbitron', sans-serif",
              fontWeight: 900,
              fontSize: '0.85rem',
              letterSpacing: '0.15em',
              textShadow: `0 0 10px ${cfg.color}80`,
            }}
          >
            {cfg.label}
          </span>
        </div>
      </div>

      {/* Comment quote */}
      <div className="mb-4 p-3 relative" style={{ background: 'rgba(0, 0, 0, 0.4)', borderLeft: `2px solid ${cfg.color}` }}>
        <div className="text-[9px] tracking-widest text-gray-500 mb-1">// SAMPLE TEXT</div>
        <div className="text-sm text-gray-200 leading-relaxed" style={{ fontFamily: "'JetBrains Mono', monospace" }}>
          "{analysis.comment}"
        </div>
      </div>

      {/* Metrics grid */}
      <div className="grid grid-cols-2 gap-x-5 gap-y-3 mb-4">
        <Bar label="AUTHENTICITY" value={analysis.authenticity_score || 0} color="#00ff9d" />
        <Bar label="AI PROBABILITY" value={analysis.ai_probability || 0} color="#b347ff" />
        <Bar label="EMOTION SCORE" value={analysis.emotion_score || 0} color="#00f0ff" />
        <Bar label="SPECIFICITY" value={analysis.specificity_score || 0} color="#ffb800" />
      </div>

      {/* Confidence + fingerprint */}
      <div className="grid grid-cols-2 gap-3 mb-4">
        <div className="p-2.5 border border-white/5" style={{ background: 'rgba(0, 0, 0, 0.3)' }}>
          <div className="text-[9px] tracking-widest text-gray-500 mb-1">CLASSIFIER CONFIDENCE</div>
          <div className="flex items-baseline gap-1">
            <span className="text-2xl tabular-nums" style={{ fontFamily: "'Orbitron', sans-serif", fontWeight: 900, color: cfg.color }}>
              {analysis.confidence || 0}
            </span>
            <span className="text-xs text-gray-500">%</span>
          </div>
        </div>
        <div className="p-2.5 border border-white/5" style={{ background: 'rgba(0, 0, 0, 0.3)' }}>
          <div className="text-[9px] tracking-widest text-gray-500 mb-1">LINGUISTIC FINGERPRINT</div>
          <div className="text-sm text-cyan-300 truncate" style={{ fontFamily: "'JetBrains Mono', monospace" }}>
            {analysis.linguistic_fingerprint || 'unknown'}
          </div>
        </div>
      </div>

      {/* Flags */}
      {(analysis.red_flags?.length > 0 || analysis.green_flags?.length > 0) && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
          {analysis.red_flags?.length > 0 && (
            <div>
              <div className="flex items-center gap-1 mb-1.5">
                <AlertTriangle size={10} className="text-rose-400" />
                <span className="text-[9px] tracking-widest text-rose-400">RED_FLAGS</span>
              </div>
              <ul className="space-y-1">
                {analysis.red_flags.map((flag, i) => (
                  <li key={i} className="text-[11px] text-rose-200/80 pl-3 relative" style={{ fontFamily: "'JetBrains Mono', monospace" }}>
                    <span className="absolute left-0 text-rose-500">▸</span>
                    {flag}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {analysis.green_flags?.length > 0 && (
            <div>
              <div className="flex items-center gap-1 mb-1.5">
                <ShieldCheck size={10} className="text-green-400" />
                <span className="text-[9px] tracking-widest text-green-400">GREEN_FLAGS</span>
              </div>
              <ul className="space-y-1">
                {analysis.green_flags.map((flag, i) => (
                  <li key={i} className="text-[11px] text-green-200/80 pl-3 relative" style={{ fontFamily: "'JetBrains Mono', monospace" }}>
                    <span className="absolute left-0 text-green-500">▸</span>
                    {flag}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* Reasoning */}
      <div className="pt-3 border-t border-white/5">
        <div className="text-[9px] tracking-widest text-gray-500 mb-1">// FORENSIC ASSESSMENT</div>
        <div className="text-xs text-gray-300 leading-relaxed italic">
          {analysis.reasoning}
        </div>
      </div>
    </div>
  );
};

const FinalConclusion = ({ analyses, stats, overallTrust, totalFake }) => {
  const total = analyses.length;
  const fakeRatio = total > 0 ? Math.round((totalFake / total) * 100) : 0;
  const errorCount = stats.ERROR || 0;
  const validTotal = total - errorCount;

  const threatCounts = {
    AI_GENERATED: stats.AI_GENERATED || 0,
    BOT_SPAM: stats.BOT_SPAM || 0,
    PROMOTIONAL: stats.PROMOTIONAL || 0,
  };
  const dominant = Object.entries(threatCounts).sort((a, b) => b[1] - a[1])[0];
  const hasDom = dominant[1] > 0;

  let tier, tierColor, tierGlow, tierStatement;
  if (validTotal === 0) {
    tier = 'INCONCLUSIVE';
    tierColor = '#666';
    tierGlow = 'rgba(100, 100, 100, 0.2)';
    tierStatement = 'All samples failed to classify. Check API/network state and retry.';
  } else if (overallTrust >= 75) {
    tier = 'POPULATION_AUTHENTIC';
    tierColor = '#00ff9d';
    tierGlow = 'rgba(0, 255, 157, 0.22)';
    tierStatement = 'Sample population reads as predominantly organic. Linguistic fingerprints align with human-generated content.';
  } else if (overallTrust >= 50) {
    tier = 'MILD_CONTAMINATION';
    tierColor = '#00f0ff';
    tierGlow = 'rgba(0, 240, 255, 0.22)';
    tierStatement = 'Mixed signals detected — genuine majority with isolated synthetic or promotional artifacts.';
  } else if (overallTrust >= 30) {
    tier = 'HEAVY_INFILTRATION';
    tierColor = '#ffb800';
    tierGlow = 'rgba(255, 184, 0, 0.22)';
    tierStatement = 'Significant inauthentic volume detected. Manual review of flagged samples recommended.';
  } else {
    tier = 'FABRICATED_POPULATION';
    tierColor = '#ff2e5f';
    tierGlow = 'rgba(255, 46, 95, 0.22)';
    tierStatement = 'Population dominated by synthetic, automated, or covert promotional content. Trust signal critically degraded.';
  }

  const pct = (k) => validTotal > 0 ? Math.round(((stats[k] || 0) / validTotal) * 100) : 0;
  const dist = {
    GENUINE: pct('GENUINE'),
    AI_GENERATED: pct('AI_GENERATED'),
    BOT_SPAM: pct('BOT_SPAM'),
    PROMOTIONAL: pct('PROMOTIONAL'),
  };

  return (
    <div
      className="relative border-2 p-6 overflow-hidden"
      style={{
        borderColor: tierColor + '70',
        background: `linear-gradient(135deg, rgba(8, 12, 22, 0.95), ${tierGlow})`,
        animation: 'slide-in 0.5s ease-out',
        boxShadow: `0 0 28px ${tierGlow}, inset 0 0 28px ${tierGlow}`,
      }}
    >
      <div className="corner-bracket corner-tl" style={{ borderColor: tierColor, width: 18, height: 18 }} />
      <div className="corner-bracket corner-tr" style={{ borderColor: tierColor, width: 18, height: 18 }} />
      <div className="corner-bracket corner-bl" style={{ borderColor: tierColor, width: 18, height: 18 }} />
      <div className="corner-bracket corner-br" style={{ borderColor: tierColor, width: 18, height: 18 }} />

      {/* Sweeping scan line inside the box */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        <div
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            height: '2px',
            background: `linear-gradient(90deg, transparent, ${tierColor}, transparent)`,
            boxShadow: `0 0 12px ${tierColor}`,
            animation: 'scan-line 4s linear infinite',
          }}
        />
      </div>

      {/* Header */}
      <div className="flex items-center justify-between mb-5 relative z-10">
        <div className="flex items-center gap-3">
          <div
            className="w-9 h-9 border-2 flex items-center justify-center spin-slow"
            style={{ borderColor: tierColor, borderRadius: '4px', boxShadow: `0 0 14px ${tierColor}` }}
          >
            <Skull size={18} style={{ color: tierColor }} />
          </div>
          <div>
            <h2
              style={{
                fontFamily: "'Orbitron', sans-serif",
                fontWeight: 900,
                fontSize: '1.05rem',
                letterSpacing: '0.25em',
                color: tierColor,
                textShadow: `0 0 12px ${tierColor}`,
                lineHeight: 1,
              }}
            >
              FORENSIC CONCLUSION
            </h2>
            <div className="text-[10px] tracking-widest text-gray-500 mt-1">CASE_CLOSED // n={total}{errorCount > 0 ? ` // ${errorCount}_ERR` : ''}</div>
          </div>
        </div>
        <span className="text-[10px] tracking-widest blink" style={{ color: tierColor }}>● FINAL</span>
      </div>

      {/* Verdict tier badge */}
      <div
        className="mb-5 relative z-10 text-center py-3 px-2"
        style={{ background: 'rgba(0,0,0,0.45)', border: `1px solid ${tierColor}40` }}
      >
        <div className="text-[10px] tracking-widest text-gray-500 mb-1">// CASE_VERDICT</div>
        <div
          style={{
            fontFamily: "'Orbitron', sans-serif",
            fontWeight: 900,
            fontSize: '1.35rem',
            letterSpacing: '0.18em',
            color: tierColor,
            textShadow: `0 0 14px ${tierColor}80`,
            animation: 'flicker 2.4s ease-in-out infinite',
          }}
        >
          {tier}
        </div>
      </div>

      {/* Three stat tiles */}
      <div className="grid grid-cols-3 gap-2 mb-5 relative z-10">
        <div className="p-2.5" style={{ background: 'rgba(0,0,0,0.4)', borderLeft: `2px solid ${tierColor}` }}>
          <div className="text-[9px] tracking-widest text-gray-500 mb-1">TRUST_IDX</div>
          <div className="text-2xl tabular-nums" style={{ fontFamily: "'Orbitron', sans-serif", fontWeight: 900, color: tierColor }}>
            {overallTrust}<span className="text-xs text-gray-500 ml-0.5">%</span>
          </div>
        </div>
        <div className="p-2.5" style={{ background: 'rgba(0,0,0,0.4)', borderLeft: '2px solid #ff2e5f' }}>
          <div className="text-[9px] tracking-widest text-gray-500 mb-1">FAKE_RATIO</div>
          <div className="text-2xl tabular-nums" style={{ fontFamily: "'Orbitron', sans-serif", fontWeight: 900, color: '#ff2e5f' }}>
            {fakeRatio}<span className="text-xs text-gray-500 ml-0.5">%</span>
          </div>
        </div>
        <div className="p-2.5" style={{ background: 'rgba(0,0,0,0.4)', borderLeft: '2px solid #b347ff' }}>
          <div className="text-[9px] tracking-widest text-gray-500 mb-1">DOM_THREAT</div>
          <div className="text-xs mt-1" style={{ fontFamily: "'JetBrains Mono', monospace", color: hasDom ? '#b347ff' : '#666' }}>
            {hasDom ? dominant[0].replace('_', ' ') : 'NONE'}
          </div>
          <div className="text-[10px] text-gray-500 tabular-nums">
            {hasDom ? `n=${dominant[1]}` : '—'}
          </div>
        </div>
      </div>

      {/* Distribution bar */}
      {validTotal > 0 && (
        <div className="mb-5 relative z-10">
          <div className="text-[9px] tracking-widest text-gray-500 mb-1.5">// POPULATION_DISTRIBUTION</div>
          <div className="flex h-3 overflow-hidden" style={{ background: 'rgba(0,0,0,0.6)' }}>
            {dist.GENUINE > 0 && <div style={{ width: `${dist.GENUINE}%`, background: '#00ff9d', boxShadow: '0 0 8px #00ff9d', transition: 'width 0.6s ease' }} />}
            {dist.AI_GENERATED > 0 && <div style={{ width: `${dist.AI_GENERATED}%`, background: '#b347ff', boxShadow: '0 0 8px #b347ff', transition: 'width 0.6s ease' }} />}
            {dist.BOT_SPAM > 0 && <div style={{ width: `${dist.BOT_SPAM}%`, background: '#ff2e5f', boxShadow: '0 0 8px #ff2e5f', transition: 'width 0.6s ease' }} />}
            {dist.PROMOTIONAL > 0 && <div style={{ width: `${dist.PROMOTIONAL}%`, background: '#ffb800', boxShadow: '0 0 8px #ffb800', transition: 'width 0.6s ease' }} />}
          </div>
          <div className="flex justify-between text-[9px] mt-1.5 tracking-widest">
            <span style={{ color: '#00ff9d' }}>HUMAN {dist.GENUINE}%</span>
            <span style={{ color: '#b347ff' }}>AI {dist.AI_GENERATED}%</span>
            <span style={{ color: '#ff2e5f' }}>BOT {dist.BOT_SPAM}%</span>
            <span style={{ color: '#ffb800' }}>PROMO {dist.PROMOTIONAL}%</span>
          </div>
        </div>
      )}

      {/* Forensic statement */}
      <div className="pt-3 border-t relative z-10" style={{ borderColor: tierColor + '30' }}>
        <div className="text-[9px] tracking-widest text-gray-500 mb-1">// FINAL_ASSESSMENT</div>
        <div className="text-sm text-gray-200 leading-relaxed italic">
          {tierStatement}
        </div>
        <div className="mt-2 flex items-center gap-2">
          <span className="text-[10px] tracking-widest blink" style={{ color: tierColor }}>▶</span>
          <span className="text-[10px] text-gray-500 tracking-widest">FILE SEALED // EVIDENCE PRESERVED</span>
        </div>
      </div>
    </div>
  );
};

export default App;
