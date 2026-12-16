// AI "first look" for claims we have not checked yet.
// Uses Claude with web search when ANTHROPIC_API_KEY is set (preferred), else Gemini with
// Google Search grounding when GEMINI_API_KEY is set. Set the key in Netlify, never in code.
// Optional: GEMINI_MODEL to pin a model. Swapping to a paid provider later only touches this file.
//
// This never issues a verdict. It reports what the claim says, what published sources say,
// and how strong those sources are, and labels the result as a first look.

const MODELS = (process.env.GEMINI_MODEL || 'gemini-3.5-flash,gemini-3-flash-preview,gemini-2.5-flash')
  .split(',').map((s) => s.trim()).filter(Boolean);

const PROMPT = (text) => `You are the first-look assistant for a non-partisan Tanzanian fact-checking desk.
A reader pasted the post below. Use Google Search to see what published sources say.

Rules:
- Pick out at most 3 specific, checkable factual claims. Ignore opinions, insults and predictions.
- For each claim, say plainly what published sources show. Do not give a verdict or a rating.
- Rank evidence: primary records (government gazettes, registries, official filings, Parliament, court records, company filings) above established news outlets, and news above blogs, social media and forums.
- Many sites repeating the same claim count as one source. Say so when that is what you found.
- If you find nothing that backs or contradicts a claim, say that plainly. That is a finding.
- Be neutral. Do not comment on people or parties. Write in the language of the post (Swahili or English).

Reply with JSON only, no other text, in this shape:
{"claims":[{"claim":"the claim in one sentence","finding":"backed_by_record"|"contradicted_by_record"|"mixed"|"nothing_found","summary":"2 to 3 sentences on what sources show","strongest_source":"primary"|"news"|"other"|"none"}]}

The post:
"""
${text}
"""`;

const PRIMARY = /\.go\.tz$|\.gov(\.[a-z]{2})?$|\.gv\.|parliament|bunge|judiciary|tanzlii|gazette|brela|pura\.|tpa\.|pbpa\.|ewura\.|nbs\.go/i;
const NEWS = /dailynews\.co\.tz|thecitizen\.co\.tz|nation\.africa|mwananchi|theeastafrican|reuters|apnews|bbc\.|aljazeera|allafrica|ippmedia|habarileo|bloomberg|ft\.com|africanews/i;
const tier = (host) => (PRIMARY.test(host) ? 'primary' : NEWS.test(host) ? 'news' : 'other');

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

function parseJSON(s) {
  const m = String(s).match(/\{[\s\S]*\}/);
  if (!m) return null;
  try { return JSON.parse(m[0]); } catch { return null; }
}

async function ask(model, key, text) {
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: PROMPT(text) }] }],
      tools: [{ google_search: {} }],
    }),
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}


async function askClaude(key, text) {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({
      model: process.env.ANTHROPIC_MODEL || 'claude-haiku-5-5',
      max_tokens: 1000,
      messages: [{ role: 'user', content: PROMPT(text) }],
      tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: 3, user_location: { type: 'approximate', country: 'TZ', timezone: 'Africa/Dar_es_Salaam' } }],
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return { ok: false, status: res.status };
  const blocks = data.content || [];
  const out = blocks.filter((b) => b.type === 'text').map((b) => b.text).join('');
  const raw = [];
  for (const b of blocks) {
    if (b.type === 'web_search_tool_result' && Array.isArray(b.content)) for (const r of b.content) raw.push({ url: r.url, title: r.title });
    if (b.type === 'text') for (const c of b.citations || []) if (c.url) raw.push({ url: c.url, title: c.title });
  }
  return { ok: true, model: data.model, out, raw, searched: blocks.some((b) => b.type === 'server_tool_use') };
}

function rankSources(raw) {
  const seen = new Set(); const sources = [];
  for (const r of raw) {
    let host = ''; try { host = new URL(r.url).hostname.replace(/^www\./, ''); } catch { continue; }
    if (seen.has(host)) continue; seen.add(host);
    sources.push({ title: r.title || host, url: r.url, tier: tier(host) });
  }
  const order = { primary: 0, news: 1, other: 2 };
  return sources.sort((a, b) => order[a.tier] - order[b.tier]).slice(0, 10);
}

const fail = (status) => json({ error: 'upstream', status, message: status === 429
  ? 'The AI allowance is used up for now. See the published coverage above, or send it to reviewers.'
  : status === 401 || status === 403 ? 'The AI key was refused. Check the key in Netlify.'
  : 'The first look is not available right now.' }, 502);

export default async (req) => {
  if (req.method !== 'POST') return json({ error: 'Use POST.' }, 405);
  const anthropicKey = process.env.ANTHROPIC_API_KEY;
  const key = process.env.GEMINI_API_KEY;
  if (!anthropicKey && !key) return json({ error: 'not_configured', message: 'The AI first look is not switched on yet.' }, 503);

  let text = '';
  try { text = String((await req.json()).text || '').trim(); } catch {}
  if (text.length < 15) return json({ error: 'too_short', message: 'Paste a little more of the post.' }, 400);
  text = text.slice(0, 3000);

  if (anthropicKey) {
    const r = await askClaude(anthropicKey, text);
    if (!r.ok) return fail(r.status);
    const parsed = parseJSON(r.out);
    if (!parsed?.claims?.length) return json({ error: 'unreadable', message: 'The first look could not read this post. Try pasting just the claim.' }, 502);
    return json({ label: 'First look, not a verdict', model: r.model, searched: r.searched, claims: parsed.claims.slice(0, 3), sources: rankSources(r.raw) });
  }

  let last;
  for (const model of MODELS) {
    last = await ask(model, key, text);
    if (last.ok) {
      const cand = last.data.candidates?.[0];
      const out = cand?.content?.parts?.map((p) => p.text || '').join('') || '';
      const parsed = parseJSON(out);
      const chunks = cand?.groundingMetadata?.groundingChunks || [];
      const seen = new Set();
      const sources = [];
      for (const c of chunks) {
        const title = c.web?.title || ''; const uri = c.web?.uri || '';
        const host = (c.web?.domain || title).toLowerCase();
        if (!uri || seen.has(host)) continue;
        seen.add(host);
        sources.push({ title: title || host, url: uri, tier: tier(host) });
      }
      const order = { primary: 0, news: 1, other: 2 };
      sources.sort((a, b) => order[a.tier] - order[b.tier]);
      if (!parsed?.claims?.length) return json({ error: 'unreadable', message: 'The first look could not read this post. Try pasting just the claim.' }, 502);
      return json({ label: 'First look, not a verdict', model, searched: chunks.length > 0, claims: parsed.claims.slice(0, 3), sources: sources.slice(0, 10) });
    }
    // Model missing or retired: try the next one. Quota or key problems: stop.
    if (![400, 404].includes(last.status)) break;
  }
  const status = last?.status || 500;
  const message = status === 429
    ? 'The free AI allowance is used up for now. See the published coverage above, or send it to reviewers.'
    : status === 401 || status === 403 ? 'The AI key was refused. Check GEMINI_API_KEY in Netlify.'
    : 'The first look is not available right now.';
  return json({ error: 'upstream', status, message }, 502);
};

export const config = { path: '/api/first-look' };
