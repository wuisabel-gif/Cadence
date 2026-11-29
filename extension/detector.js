// AUTO-GENERATED from skills/cadence/scripts/deslop.mjs. Do not edit by hand.
// Regenerate with: npm run build:extension
(function (global) {
// ─── Lexical rules ──────────────────────────────────────────────────────────
// Phrases that almost never survive a human editor. Each hit is one finding.
const BANNED_PHRASES = [
  'in today\'s world', 'in today\'s fast-paced', 'in the modern world',
  'gone are the days', 'when it comes to', 'at the end of the day',
  'let\'s dive in', 'let\'s delve', 'dive deep', 'in conclusion',
  'in summary', 'it is important to note', 'it\'s worth noting',
  'needless to say', 'last but not least', 'first and foremost',
  'the world of', 'navigate the', 'navigating the', 'unlock the',
  'unleash the', 'harness the power', 'take it to the next level',
  'a testament to', 'plays a crucial role', 'plays a vital role',
  'plays a pivotal role', 'in the realm of', 'ever-evolving',
  'ever-changing', 'fast-paced world', 'digital age', 'game-changer',
  'tapestry', 'rich tapestry', 'whether you\'re', 'look no further',
];

// Confidence words that assert quality instead of showing it.
const HOLLOW_CONFIDENCE = [
  'seamless', 'seamlessly', 'robust', 'powerful', 'comprehensive',
  'cutting-edge', 'state-of-the-art', 'revolutionary', 'groundbreaking',
  'innovative', 'world-class', 'best-in-class', 'unparalleled',
  'leverage', 'leveraging', 'elevate', 'empower', 'streamline',
  'optimize', 'holistic', 'synergy', 'paradigm', 'transformative',
  'delve', 'underscore', 'pivotal', 'myriad', 'plethora', 'bustling',
  'meticulous', 'meticulously', 'vibrant', 'crucial', 'vital',
];

// Sentence openers that signal templated structure.
const CLICHE_OPENERS = [
  'in today', 'imagine a world', 'picture this', 'in conclusion',
  'in summary', 'to sum up', 'when it comes to', 'at the end of the day',
  'in the world of', 'in the realm of', 'as we', 'in this article',
  'in this guide', 'let\'s', 'firstly', 'secondly', 'thirdly', 'moreover',
  'furthermore', 'additionally', 'overall',
];

const HEDGES = [
  'perhaps', 'might', 'maybe', 'arguably', 'somewhat', 'generally',
  'typically', 'often', 'usually', 'fairly', 'relatively', 'possibly',
  'seemingly', 'kind of', 'sort of', 'in some ways', 'to some extent',
  'it could be argued', 'one could say',
];

const MAX_INPUT_BYTES = 5 * 1024 * 1024;

// Stamped on every result so a stored score says which rules produced it.
// check:release keeps it equal to package.json.
const DETECTOR_VERSION = '0.8.0';

function utf8ByteLength(text) {
  if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(text).length;
  let bytes = 0;
  for (const cp of text) bytes += cp.codePointAt(0) <= 0x7f ? 1 : cp.codePointAt(0) <= 0x7ff ? 2 : cp.codePointAt(0) <= 0xffff ? 3 : 4;
  return bytes;
}

function assertInputSize(text, label = 'input') {
  const bytes = utf8ByteLength(text);
  if (bytes > MAX_INPUT_BYTES) throw new RangeError(`${label} exceeds the ${MAX_INPUT_BYTES / (1024 * 1024)} MiB limit`);
}

// Word-boundary matchers so "usually" inside "unusually" (or "might" inside
// "mighty", "often" inside "soften") doesn't register as a hedge.
const HEDGE_RES = HEDGES.map((h) => new RegExp(`\\b${h.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`));

// ─── Tokenizing ─────────────────────────────────────────────────────────────
const ABBREV = new Set([
  'mr', 'mrs', 'ms', 'dr', 'prof', 'sr', 'jr', 'st', 'vs', 'etc', 'e.g',
  'i.e', 'cf', 'al', 'fig', 'no', 'inc', 'ltd', 'co',
]);

// Fold typographic quotes to ASCII so the phrase and regex detectors match
// real-world prose. Curly apostrophes from the web, Word, and Substack would
// otherwise slip every "it's"/"whether you're" rule. A 1:1 char swap, so snippet
// offsets stay aligned with the original text.
function normalizeQuotes(text) {
  return text.replace(/[‘’‛ʼ]/g, "'").replace(/[“”]/g, '"');
}

function splitSentences(text) {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];
  const out = [];
  let buf = '';
  const tokens = cleaned.split(/(\s+)/);
  for (let i = 0; i < tokens.length; i++) {
    buf += tokens[i];
    const m = tokens[i].match(/([.!?…]+)["')\]]?$/);
    if (m) {
      const word = tokens[i].replace(/[.!?"')\]]+$/, '').toLowerCase();
      const lastWord = word.split(/[^a-z.]/).pop();
      // A dotted initialism (U.S., p.m.) ends a sentence only when the next word
      // is capitalized: "U.S. economy" stays joined, "5 p.m. He" splits. Known
      // abbreviations and titles (Dr., e.g.) never end one.
      const isInitialism = /^[a-z](?:\.[a-z])*\.?["')\]]*$/.test(tokens[i].toLowerCase());
      let nextWord = '';
      for (let j = i + 1; j < tokens.length; j++) { if (tokens[j].trim()) { nextWord = tokens[j]; break; } }
      const nextIsCapital = /^["'(\[]*[A-Z]/.test(nextWord);
      const terminal = ABBREV.has(lastWord) ? false : isInitialism ? nextIsCapital : true;
      if (terminal) {
        out.push(buf.trim());
        buf = '';
      }
    }
  }
  if (buf.trim()) out.push(buf.trim());
  return out.filter(Boolean);
}

function words(text) {
  return (text.toLowerCase().match(/[a-z][a-z'’-]*/g) || []);
}

// ─── Metrics ────────────────────────────────────────────────────────────────
function mean(xs) { return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0; }
function stddev(xs) {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  return Math.sqrt(mean(xs.map((x) => (x - m) ** 2)));
}
// Moving-average type-token ratio over 30-word windows: the share of distinct
// words, independent of text length. AI prose repeats words less than people do.
// null under 40 words, where too few windows make it noisy.
function vocabVariety(ws) {
  if (ws.length < 40) return null;
  const k = 30, counts = new Map();
  let distinct = 0, total = 0;
  for (let i = 0; i < ws.length; i++) {
    const add = (counts.get(ws[i]) || 0) + 1;
    counts.set(ws[i], add);
    if (add === 1) distinct++;
    if (i >= k) {
      const drop = counts.get(ws[i - k]) - 1;
      counts.set(ws[i - k], drop);
      if (drop === 0) distinct--;
    }
    if (i >= k - 1) total += distinct / k;
  }
  return total / (ws.length - k + 1);
}

// ─── Detectors ──────────────────────────────────────────────────────────────
function findPhrases(text, list, rule, severity) {
  const findings = [];
  const lower = text.toLowerCase();
  for (const phrase of list) {
    let from = 0;
    while (true) {
      const at = lower.indexOf(phrase, from);
      if (at === -1) break;
      // word-boundary-ish guard so "co" doesn't match inside "coffee"
      const before = at === 0 ? ' ' : lower[at - 1];
      const after = lower[at + phrase.length] ?? ' ';
      if (/[^a-z']/.test(before) && /[^a-z']/.test(after)) {
        findings.push({ rule, severity, snippet: text.slice(at, at + phrase.length), start: at, end: at + phrase.length });
      }
      from = at + phrase.length;
    }
  }
  return findings;
}

const TRIAD_STOPWORDS = new Set(['the', 'a', 'an', 'to', 'of', 'in', 'on', 'at', 'for', 'with', 'i', 'he', 'she', 'it', 'we', 'they', 'you', 'his', 'her', 'my', 'our', 'their', 'that', 'this', 'then', 'so', 'even', 'also']);

function detectTriads(sentences) {
  // "A, B, and C" three-item lists. Light use is fine; density is the tell.
  // Only exact three-item lists count: a fourth item before them ("quick parts,
  // sarcastic humour, reserve, and caprice") is ordinary human enumeration, and a
  // function word as an item ("hard, overnight, and the") is not a list at all.
  const findings = [];
  const re = /\b([\w'’-]+),\s+([\w'’-]+),\s+(?:and|or)\s+([\w'’-]+)/gi;
  for (const s of sentences) {
    for (const m of s.matchAll(re)) {
      if (/,\s*$/.test(s.slice(0, m.index).replace(/[\w'’-]+\s*$/, ''))) continue;
      if (m.slice(1).some((w) => TRIAD_STOPWORDS.has(w.toLowerCase()))) continue;
      findings.push({ rule: 'triad', severity: 'low', snippet: m[0] });
    }
  }
  return findings;
}

function detectNegationPivot(sentences) {
  // "It's not X, it's Y" / "not just X but Y": the AI rhetorical seesaw.
  const findings = [];
  const patterns = [
    /\bit'?s not (?:about |just )?[^.,;]{2,40}?[,;.]?\s*it'?s\b/i,
    /\bnot (?:just|only|merely) [^.,;]{2,40}?(?:,|;| but| but rather| but also)\b/i,
    /\bisn'?t (?:about|just) [^.,;]{2,40}?[,;.]?\s*it'?s\b/i,
    /\bthis isn'?t [^.,;]{2,40}?\.\s*(?:this is|it'?s)\b/i,
    // Contraction seesaw: "we don't just build X; we build Y", "doesn't just do X, it Y".
    /\b(?:do|does|did|is|was|are|were|ca|wo|would|could|should)n'?t (?:just|only|merely) [^.,;]{2,40}?[,;]/i,
  ];
  for (const s of sentences) {
    if (patterns.some((p) => p.test(s))) {
      findings.push({ rule: 'negation-pivot', severity: 'high', snippet: s.slice(0, 80) });
    }
  }
  return findings;
}

function detectHedgeStacking(sentences) {
  const findings = [];
  for (const s of sentences) {
    const lower = s.toLowerCase();
    const hits = HEDGE_RES.filter((re) => re.test(lower));
    if (hits.length >= 2) {
      findings.push({ rule: 'hedge-stack', severity: 'low', snippet: s.slice(0, 80) });
    }
  }
  return findings;
}

function detectClicheOpeners(sentences) {
  const findings = [];
  for (const s of sentences) {
    const lower = s.toLowerCase().trimStart();
    for (const opener of CLICHE_OPENERS) {
      if (lower.startsWith(opener + ' ') || lower.startsWith(opener + ',')) {
        findings.push({ rule: 'cliche-opener', severity: 'low', snippet: s.slice(0, 50) });
        break;
      }
    }
  }
  return findings;
}

// ─── Main analysis ──────────────────────────────────────────────────────────
function analyze(rawText) {
  assertInputSize(String(rawText));
  // Normalize typographic quotes once, before any detector runs, so curly-quote
  // prose (and stripHtml's decoded &rsquo;) matches the same rules as ASCII text.
  const text = normalizeQuotes(rawText);
  const sentences = splitSentences(text);
  const allWords = words(text);
  const wordCount = allWords.length;
  const lengths = sentences.map((s) => words(s).length).filter((n) => n > 0);

  const avgLen = mean(lengths);
  const sd = stddev(lengths);
  // Coefficient of variation: how much sentence length varies. Human prose
  // swings (a 30-word sentence next to a 4-word one); AI prose clusters.
  const lengthCV = avgLen ? sd / avgLen : 0;

  const adverbs = allWords.filter((w) => w.endsWith('ly') && w.length > 4);
  const emDashes = (text.match(/—|--|&mdash;/g) || []).length;

  const findings = [
    ...findPhrases(text, BANNED_PHRASES, 'banned-phrase', 'high'),
    ...findPhrases(text, HOLLOW_CONFIDENCE, 'hollow-confidence', 'med'),
    ...detectTriads(sentences),
    ...detectNegationPivot(sentences),
    ...detectHedgeStacking(sentences),
    ...detectClicheOpeners(sentences),
  ];

  // Rate-based structural tells, scaled per 100 words.
  const per100 = (n) => (wordCount ? (n / wordCount) * 100 : 0);
  const adverbRate = per100(adverbs.length);
  const emDashRate = per100(emDashes);
  const triadDensity = sentences.length ? findings.filter((f) => f.rule === 'triad').length / sentences.length : 0;

  // Uniform rhythm is the single strongest AI tell. Flag it only with enough
  // sentences to be meaningful.
  // Three or four sentences give a noisier CV, so the bar is stricter and the
  // penalty smaller (benchmark dev set: 6 more AI caught, 1 human flagged).
  const shortText = sentences.length >= 3 && sentences.length < 5;
  const rhythmCut = shortText ? 0.3 : 0.4;
  const uniformRhythm = (shortText || sentences.length >= 5) && lengthCV < rhythmCut;

  // ── Transparent score: 0 (clean) … 100 (heavy slop) ──
  const breakdown = {
    lexical: { high: 0, med: 0, low: 0, total: 0 },
    structural: { uniformRhythm: 0, adverbs: 0, emDashes: 0, triads: 0, variety: 0, total: 0 },
  };
  let score = 0;
  for (const f of findings) {
    const points = f.severity === 'high' ? 6 : f.severity === 'med' ? 4 : 2;
    breakdown.lexical[f.severity] += points;
    breakdown.lexical.total += points;
    score += points;
  }
  // Capped at 10: flat rhythm adds to other evidence but cannot flag a text alone.
  // On development data it alone flagged as many human passages as AI ones.
  if (uniformRhythm) breakdown.structural.uniformRhythm = Math.min(10, Math.round((rhythmCut - lengthCV) * (shortText ? 50 : 60)));
  if (adverbRate > 5) breakdown.structural.adverbs = Math.round((adverbRate - 5) * 2);
  if (emDashRate > 2.5) breakdown.structural.emDashes = Math.round((emDashRate - 2.5) * 3);
  // Density needs a few sentences: one list in a two-sentence quote is not a habit.
  if (sentences.length >= 3 && triadDensity > 0.25) breakdown.structural.triads = Math.round((triadDensity - 0.25) * 40);
  const variety = vocabVariety(allWords);
  if (variety !== null && variety > 0.93) breakdown.structural.variety = Math.round((variety - 0.93) * 300); // up to +21
  breakdown.structural.total = Object.values(breakdown.structural).reduce((sum, points) => sum + points, 0) - breakdown.structural.total;
  score += breakdown.structural.total;
  breakdown.total = breakdown.lexical.total + breakdown.structural.total;
  score = Math.max(0, Math.min(100, Math.round(score)));

  const grade = score <= 10 ? 'A' : score <= 25 ? 'B' : score <= 45 ? 'C' : score <= 70 ? 'D' : 'F';

  return {
    score,
    grade,
    detectorVersion: DETECTOR_VERSION,
    breakdown,
    metrics: {
      words: wordCount,
      sentences: sentences.length,
      avgSentenceLength: +avgLen.toFixed(1),
      sentenceLengthCV: +lengthCV.toFixed(2),
      uniformRhythm,
      adverbRate: +adverbRate.toFixed(1),
      emDashRate: +emDashRate.toFixed(1),
      triadDensity: +triadDensity.toFixed(2),
      vocabVariety: variety === null ? null : +variety.toFixed(3),
    },
    findings,
  };
}

// ─── Report formatting ──────────────────────────────────────────────────────
function formatReport(result) {
  const { score, grade, metrics, findings } = result;
  const lines = [];
  lines.push(`Cadence de-slop  ·  score ${score}/100  ·  grade ${grade}`);
  lines.push('─'.repeat(46));
  lines.push(`words ${metrics.words}   sentences ${metrics.sentences}   avg len ${metrics.avgSentenceLength}`);
  lines.push(`rhythm variance (CV) ${metrics.sentenceLengthCV}${metrics.uniformRhythm ? '  ⚠ too uniform' : '  ok'}`);
  lines.push(`adverb rate ${metrics.adverbRate}/100   em-dash rate ${metrics.emDashRate}/100   triad density ${metrics.triadDensity}`);
  lines.push('');
  if (!findings.length) {
    lines.push('No lexical tells found.');
  } else {
    const byRule = {};
    for (const f of findings) (byRule[f.rule] ||= []).push(f.snippet);
    lines.push(`${findings.length} finding${findings.length === 1 ? '' : 's'}:`);
    for (const [rule, snips] of Object.entries(byRule)) {
      const shown = snips.slice(0, 6).map((s) => `"${s}"`).join(', ');
      const more = snips.length > 6 ? ` …+${snips.length - 6}` : '';
      lines.push(`  ${rule} (${snips.length}): ${shown}${more}`);
    }
  }
  return lines.join('\n');
}

// Score each blank-line-separated paragraph on its own so a heatmap (CLI or UI)
// can show *which* block drags the document down, not just that it does. Reuses
// analyze, so a block's number matches what the whole-document score would give
// that text. Rhythm CV is weak on a one-sentence block; the lexical tells carry.
function analyzeParagraphs(text) {
  const out = [];
  let index = 0;
  for (const raw of String(text).split(/\n[ \t]*\n/)) {
    const block = raw.trim();
    if (!block) continue;
    const r = analyze(block);
    if (!r.metrics.words) continue;
    out.push({
      index: index++,
      snippet: block.replace(/\s+/g, ' ').slice(0, 80),
      words: r.metrics.words,
      score: r.score,
      grade: r.grade,
      findings: r.findings,
    });
  }
  return out;
}

// Strip Markdown scaffolding so the score reflects the prose a reader sees, not
// fenced code, quoted demos, tables, or HTML. Used by --prose-only.
function stripMarkdown(md) {
  const out = [];
  let fence = null; // the marker that opened the current fence: '```' or '~~~'
  for (const line of md.split('\n')) {
    const s = line.trim();
    const marker = s.startsWith('```') ? '```' : s.startsWith('~~~') ? '~~~' : null;
    if (marker) {
      if (!fence) fence = marker;              // open
      else if (fence === marker) fence = null; // close only on the matching marker
      continue;
    }
    if (fence) continue;
    if (s.startsWith('>') || s.startsWith('|') || s.startsWith('#') || s.startsWith('<')) continue;
    out.push(line.replace(/<[^>]+>/g, '')); // strip inline HTML tags
  }
  return out.join('\n');
}

// Strip an HTML document to its visible text: drop <script>/<style>/comments,
// turn block-element ends into line breaks so sentences don't merge, remove the
// remaining tags, and decode common entities. Used by --html / .html files.
const ENTITIES = {
  '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'",
  '&apos;': "'", '&nbsp;': ' ', '&mdash;': '—', '&ndash;': '–', '&hellip;': '…',
  '&rsquo;': '’', '&lsquo;': '‘', '&ldquo;': '“', '&rdquo;': '”', '&middot;': '·',
};
// Decode a numeric character reference safely. Out-of-range code points (bad
// input) yield nothing instead of throwing, and astral chars (emoji, U+1xxxx)
// decode whole instead of splitting into lone surrogates.
const codePoint = (n) => (Number.isInteger(n) && n >= 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '');
function stripHtml(html) {
  let s = String(html);
  s = s.replace(/<!--[\s\S]*?-->/g, ' ');
  s = s.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ');
  s = s.replace(/<\/(p|div|li|h[1-6]|section|article|header|footer|blockquote|tr|figcaption)\s*>/gi, '\n');
  s = s.replace(/<br\s*\/?>/gi, '\n');
  s = s.replace(/<[^>]+>/g, ' ');
  s = s.replace(/&(amp|lt|gt|quot|#39|apos|nbsp|mdash|ndash|hellip|rsquo|lsquo|ldquo|rdquo|middot);/g, (m) => ENTITIES[m] ?? ' ');
  s = s.replace(/&#(\d+);/g, (_, n) => codePoint(Number(n)));
  s = s.replace(/&#x([0-9a-f]+);/gi, (_, n) => codePoint(parseInt(n, 16)));
  return s.replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}
  global.cadenceAnalyze = analyze;
  global.cadenceAnalyzeParagraphs = analyzeParagraphs;
  global.cadenceStripMarkdown = stripMarkdown;
  global.cadenceStripHtml = stripHtml;
})(typeof window !== 'undefined' ? window : globalThis);
