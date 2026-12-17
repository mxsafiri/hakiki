// AI briefing for whatever the reader pasted: a claim, a post, a topic or a public figure's name.
// Runs as a Netlify Edge Function, so a slow web search is not cut off at 10 seconds.
// Uses Claude with web search when ANTHROPIC_API_KEY is set (preferred), else Gemini with
// Google Search grounding when GEMINI_API_KEY is set. Keys live in Netlify, never in code.
// It gives a bold AI rating (true, false, partly true, unproven) with the factors behind it, labelled as AI.

declare const Netlify: { env: { get(name: string): string | undefined } };

const PROMPT = (text: string) => `You are the fact-checker behind Hakiki, a non-partisan Tanzanian fact-checking search engine.
A reader pasted the text below. It may be a claim, a social media post, a topic, or a name. Search the web thoroughly, then give a clear, bold rating with the reasons for it.

Reading the text:
- Most readers write in Swahili, often informal: street Swahili, slang, Sheng, mixed Swahili and English, missing accents, typos and voice-typed words. Work out what they mean before searching. Treat a question ("Je, ni kweli...?", "Is X the most...?") as the claim it asks about.
- Claims can be about anything: politics, money, health, music, sport, celebrities, prices. A popularity claim ("X is the most popular artist in Tanzania") is checked against charts and numbers: Boomplay, Spotify, Apple Music and Audiomack charts, YouTube views and trending, Mdundo, award results, streaming and follower counts, with dates.

How to search:
- Run several different searches: the claim itself, its key names and numbers, official sources, counter-claims, and what people are saying on social media.
- Search in Swahili and English. Prefer Tanzanian and East African sources.
- Look on social media too, because much Tanzanian news breaks there: Instagram, YouTube, X, TikTok, Facebook and JamiiForums (for example "site:instagram.com", "site:youtube.com", "site:jamiiforums.com"). Social posts show what is being said and by whom; official accounts of institutions and public figures count as their own statements. A viral post alone does not prove a claim.
- Official social media accounts of established news outlets count as those outlets' reporting (for example Mwananchi, Daily News, The Citizen, ITV, Azam TV, Clouds Media, EATV, Global Publishers, Millard Ayo on Instagram, YouTube or X). Official accounts of government bodies and institutions count as their statements. Check that an account is the real one before relying on it.

How to rate (be decisive, but only as far as the evidence goes):
- "true": a primary record (government, Parliament, courts, gazettes, registries, official company filings) or at least two independent established news outlets confirm it, and nothing credible contradicts it.
- "false": a primary record or at least two independent established outlets contradict it.
- "partly_true": part of it is confirmed and part is wrong, exaggerated or out of date.
- "unproven": not enough published evidence either way. Use this whenever sources are thin, only one blog or social post, or only the claim repeating itself.
- "not_a_claim": the text is a name, a topic or an opinion with nothing to rate. Then give a neutral briefing instead.
- Many sites repeating the same claim count as one source.
- Rate claims, not people. Be neutral on parties and politics.
- For a person's name: only their public role and publicly reported public activity. No home address, family, health or other private details.
- Write in the language of the pasted text (Swahili or English). Plain words, short sentences.

Reply with JSON only, no other text:
{
 "kind": "claim" | "topic" | "person",
 "verdict": "true" | "false" | "partly_true" | "unproven" | "not_a_claim",
 "confidence": "high" | "medium" | "low",
 "headline": "one bold plain sentence stating the finding",
 "briefing": "3 to 4 sentences: what this is about and what the evidence shows",
 "factors": [{"factor": "short name, e.g. Official record, Independent reporting, Dates, Numbers, Who is making the claim", "detail": "one sentence", "effect": "supports" | "contradicts" | "neutral"}],
 "claims": [{"claim": "a specific checkable claim in the text", "verdict": "true" | "false" | "partly_true" | "unproven", "reason": "one or two sentences"}],
 "key_points": ["up to 4 short facts from sources"],
 "related_questions": ["4 to 6 short follow-up searches a reader might want next, in the same language"],
 "still_unclear": "one sentence on what is not yet known, or empty"
}
Give 3 to 5 factors. At most 3 claims; empty when nothing specific to rate.

The pasted text:
"""
${text}
"""`;

const PRIMARY = /\.go\.tz$|\.gov(\.[a-z]{2})?$|\.gv\.|parliament|bunge|judiciary|tanzlii|gazette|ikulu|brela|pura\.|tpa\.|pbpa\.|ewura\.|nbs\.go/i;
const SOCIAL = /instagram\.com|youtube\.com|youtu\.be|tiktok\.com|(^|\.)x\.com|twitter\.com|facebook\.com|jamiiforums|threads\.net|whatsapp/i;
const NEWS = /dailynews|habarileo|thecitizen|mwananchi|nation\.africa|theeastafrican|ippmedia|reuters|apnews|bbc\.|aljazeera|allafrica|bloomberg|ft\.com|africanews|voaswahili|dw\.com|jamhuri|raiamwema|mwanahalisi|thechanzo|nukta|pesacheck|africacheck/i;
const tierHost = (host: string) => (PRIMARY.test(host) ? 'primary' : NEWS.test(host) ? 'news' : SOCIAL.test(host) ? 'social' : 'other');
// Official accounts of outlets and institutions on social platforms rank with their owner.
const NEWS_HANDLES = /^(mwananchi|mwananchi_official|mwananchinewspaper|dailynewstz|dailynewsdigital|habarileo|thecitizentz|thecitizentanzania|itvtanzania|itv_tanzania|azamtvtz|azamtv|azam_tv|cloudsmedia|clouds_fm|cloudsfm|eatv|eatvtz|globalpublishers|globaltvonline|millardayo|ayotv|bbcswahili|dwkiswahili|voaswahili|wasafimedia|wasafitv|jamhurimedia|thechanzo|nuktatz|mwanahalisionline)$/i;
const PRIMARY_HANDLES = /^(ikulu_mawasiliano|ikulumawasiliano|ikulu|bunge_tanzania|bungetz|wizara|msemajimkuuwaserikali|tcra_tz|bot_tanzania|bankoftanzania|tra_tanzania|polisitanzania|necz|inec_tanzania|tanzaniagovernment)/i;
function tier(host: string, url = '') {
  const base = tierHost(host);
  if (base !== 'social') return base;
  let handle = '';
  try { handle = new URL(url).pathname.split('/').filter(Boolean)[0] || ''; } catch { /* no handle */ }
  handle = handle.replace(/^@/, '');
  if (PRIMARY_HANDLES.test(handle)) return 'primary';
  if (NEWS_HANDLES.test(handle)) return 'news';
  return 'social';
}

const ORDER: Record<string, number> = { primary: 0, news: 1, social: 2, other: 3 };

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
});

// Pull the JSON object out of the model's text, even with prose or code fences around it.
function parseJSON(s: string) {
  const t = String(s || '').replace(/```(?:json)?/gi, '');
  for (let i = t.indexOf('{'); i !== -1; i = t.indexOf('{', i + 1)) {
    let depth = 0, inStr = false, esc = false;
    for (let j = i; j < t.length; j++) {
      const ch = t[j];
      if (inStr) { if (esc) esc = false; else if (ch === '\\') esc = true; else if (ch === '"') inStr = false; continue; }
      if (ch === '"') inStr = true;
      else if (ch === '{') depth++;
      else if (ch === '}' && --depth === 0) {
        try { const o = JSON.parse(t.slice(i, j + 1)); if (o && (o.briefing || o.verdict)) return o; } catch { /* try next */ }
        break;
      }
    }
  }
  return null;
}

// If the answer was not valid JSON, ask Claude (no search, fast) to restate it in the right shape.
async function repairWithClaude(key: string, text: string, draft: string) {
  if (!draft.trim()) return null;
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({
      model: Netlify.env.get('ANTHROPIC_MODEL') || 'claude-haiku-5-5',
      max_tokens: 2500,
      messages: [{ role: 'user', content: `Restate this fact-check as JSON only, using exactly the shape below. Keep its findings and language. Do not add facts.\n\nShape:\n{"kind":"claim|topic|person","verdict":"true|false|partly_true|unproven|not_a_claim","confidence":"high|medium|low","headline":"","briefing":"","factors":[{"factor":"","detail":"","effect":"supports|contradicts|neutral"}],"claims":[{"claim":"","verdict":"true|false|partly_true|unproven","reason":""}],"key_points":[],"related_questions":[],"still_unclear":""}\n\nWhat was checked:\n${text}\n\nThe fact-check:\n${draft.slice(0, 8000)}` }],
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return null;
  return parseJSON((data.content || []).filter((b: any) => b.type === 'text').map((b: any) => b.text).join(''));
}

function rankSources(raw: { url: string; title?: string; domain?: string }[]) {
  const seen = new Set<string>(); const out: { title: string; url: string; host: string; tier: string }[] = [];
  for (const r of raw) {
    let host = (r.domain || '').toLowerCase();
    if (!host) { try { host = new URL(r.url).hostname.replace(/^www\./, ''); } catch { continue; } }
    let key = host;
    if (tierHost(host) === 'social') { try { key = host + '/' + (new URL(r.url).pathname.split('/').filter(Boolean)[0] || ''); } catch { /* keep host */ } }
    if (!r.url || seen.has(key)) continue;
    seen.add(key);
    out.push({ title: r.title || host, url: r.url, host, tier: tier(host, r.url) });
  }
  return out.sort((a, b) => ORDER[a.tier] - ORDER[b.tier])
    .slice(0, 14);
}

async function askClaude(key: string, text: string) {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({
      model: Netlify.env.get('ANTHROPIC_MODEL') || 'claude-haiku-5-5',
      max_tokens: 4000,
      messages: [{ role: 'user', content: PROMPT(text) }],
      tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: 6, user_location: { type: 'approximate', timezone: 'Africa/Dar_es_Salaam' } }],
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return { ok: false as const, status: res.status, detail: String(data?.error?.message || data?.error?.type || '').slice(0, 300) };
  const blocks: any[] = data.content || [];
  const raw: { url: string; title?: string }[] = [];
  const queries: string[] = [];
  for (const b of blocks) {
    if (b.type === 'server_tool_use' && b.input?.query) queries.push(String(b.input.query));
    if (b.type === 'web_search_tool_result' && Array.isArray(b.content)) for (const r of b.content) raw.push({ url: r.url, title: r.title });
    if (b.type === 'text') for (const c of b.citations || []) if (c.url) raw.push({ url: c.url, title: c.title });
  }
  return { ok: true as const, stop: data.stop_reason, model: data.model, out: blocks.filter((b) => b.type === 'text').map((b) => b.text).join(''), raw, queries };
}

async function askGemini(key: string, text: string) {
  const models = (Netlify.env.get('GEMINI_MODEL') || 'gemini-3.5-flash,gemini-3-flash-preview,gemini-2.5-flash').split(',').map((s) => s.trim());
  let status = 500; let detail = '';
  for (const model of models) {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: PROMPT(text) }] }], tools: [{ google_search: {} }] }),
    });
    const data = await res.json().catch(() => ({}));
    status = res.status;
    if (res.ok) {
      const cand = data.candidates?.[0];
      const out = (cand?.content?.parts || []).map((p: any) => p.text || '').join('');
      const raw = (cand?.groundingMetadata?.groundingChunks || []).map((c: any) => ({ url: c.web?.uri, title: c.web?.title, domain: c.web?.domain || c.web?.title }));
      const queries: string[] = cand?.groundingMetadata?.webSearchQueries || [];
      return { ok: true as const, model, out, raw, queries };
    }
    if (![400, 404].includes(res.status)) { detail = String(data?.error?.message || '').slice(0, 300); break; }
    detail = String(data?.error?.message || '').slice(0, 300);
  }
  return { ok: false as const, status, detail };
}

export default async (req: Request) => {
  if (req.method !== 'POST') return json({ error: 'Use POST.' }, 405);
  const anthropicKey = Netlify.env.get('ANTHROPIC_API_KEY');
  const geminiKey = Netlify.env.get('GEMINI_API_KEY');
  if (!anthropicKey && !geminiKey) return json({ error: 'not_configured', message: 'The AI is not switched on yet.' }, 503);

  let text = '';
  try { text = String((await req.json()).text || '').trim(); } catch { /* empty */ }
  if (text.length < 3) return json({ error: 'too_short', message: 'Type a little more.' }, 400);
  text = text.slice(0, 3000);

  let r: any;
  try {
    r = anthropicKey ? await askClaude(anthropicKey, text) : await askGemini(geminiKey!, text);
    // If Claude fails and a Gemini key exists, try Gemini before giving up.
    if (!r.ok && anthropicKey && geminiKey) { const g = await askGemini(geminiKey, text); if (g.ok) r = g; }
  } catch (e) {
    return json({ error: 'upstream', status: 0, message: 'The AI could not be reached.', detail: String((e as Error)?.message || e).slice(0, 300) }, 502);
  }
  if (!r.ok) {
    const s = r.status; const d = String(r.detail || '');
    const message = /web.?search/i.test(d) ? 'Web search is not enabled on the Anthropic account. Turn it on in the Anthropic Console settings.'
      : /credit|balance|billing/i.test(d) ? 'The AI account has no credit left.'
      : /model/i.test(d) && s === 404 ? 'The AI model name was not found.'
      : s === 429 ? 'The AI allowance is used up for now.'
      : s === 401 || s === 403 ? 'The AI key was refused. Check the key in Netlify.'
      : 'The AI is not available right now.';
    return json({ error: 'upstream', status: s, message, detail: d }, 502);
  }
  let parsed = parseJSON(r.out);
  if (!parsed?.briefing && anthropicKey) { try { parsed = await repairWithClaude(anthropicKey, text, r.out); } catch { /* fall through */ } }
  if (!parsed?.briefing && r.out?.trim()) {
    // Last resort: show the AI's own words as the briefing rather than nothing.
    parsed = { kind: 'claim', verdict: 'unproven', confidence: 'low', headline: '', briefing: r.out.replace(/```[\s\S]*?```/g, '').trim().slice(0, 1500) };
  }
  if (!parsed?.briefing) return json({ error: 'unreadable', message: 'The AI returned nothing for this. Try again.', detail: `stop=${r.stop || ''}` }, 502);
  const V = ['true', 'false', 'partly_true', 'unproven', 'not_a_claim'];
  return json({
    label: 'AI rating',
    model: r.model,
    kind: parsed.kind || 'claim',
    verdict: V.includes(parsed.verdict) ? parsed.verdict : 'unproven',
    confidence: ['high', 'medium', 'low'].includes(parsed.confidence) ? parsed.confidence : 'low',
    headline: String(parsed.headline || ''),
    briefing: String(parsed.briefing),
    factors: (parsed.factors || []).slice(0, 5),
    claims: (parsed.claims || []).slice(0, 3),
    key_points: (parsed.key_points || []).slice(0, 4).map(String),
    related_questions: (parsed.related_questions || []).slice(0, 6).map(String),
    still_unclear: parsed.still_unclear ? String(parsed.still_unclear) : '',
    queries: [...new Set(r.queries)].slice(0, 8),
    sources: rankSources(r.raw),
  });
};

export const config = { path: '/api/first-look' };
