// Free keyword search of published coverage. No key, no account, no cost.
// Sources: Google News RSS search (Tanzania edition, Swahili and English) and the GDELT news index.
// It reports what has been published. It does not judge whether a claim is true.

const PRIMARY = /\.go\.tz$|\.gov(\.[a-z]{2})?$|parliament|bunge|judiciary|tanzlii|ikulu|maelezo|ewura|pbpa|brela|pura|tpa\.|nbs\.go/i;
const NEWS = /dailynews|habarileo|thecitizen|mwananchi|nation\.africa|theeastafrican|ippmedia|reuters|apnews|bbc|aljazeera|allafrica|bloomberg|ft\.com|africanews|voaswahili|dw\.com|millardayo|jamhuri|raiamwema|mwanahalisi|thechanzo|nukta|pesacheck|africacheck/i;
const SOCIAL = /instagram|youtube|tiktok|twitter|facebook|jamiiforums/i;
const tier = (host) => (PRIMARY.test(host) ? 'primary' : NEWS.test(host) ? 'news' : SOCIAL.test(host) ? 'social' : 'other');
const ORDER = { primary: 0, news: 1, social: 2, other: 3 };

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=600' },
});

const decode = (s) => String(s || '')
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
  .replace(/<[^>]+>/g, '').trim();

async function get(url, ms = 6000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctl.signal, headers: { 'User-Agent': 'Hakiki/1.0 (fact-check search)' } });
    return r.ok ? await r.text() : '';
  } catch { return ''; } finally { clearTimeout(t); }
}

async function googleNews(q, lang) {
  const hl = lang === 'sw' ? 'sw' : 'en';
  const xml = await get(`https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=${hl}&gl=TZ&ceid=TZ:${hl}`);
  const items = [];
  for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const x = m[1];
    const pick = (tag) => decode((x.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`)) || [])[1]);
    const srcUrl = (x.match(/<source url="([^"]+)"/) || [])[1] || '';
    let title = pick('title');
    const outlet = pick('source');
    if (outlet && title.endsWith(` - ${outlet}`)) title = title.slice(0, -(outlet.length + 3));
    let host = '';
    try { host = new URL(srcUrl).hostname.replace(/^www\./, ''); } catch {}
    const date = pick('pubDate');
    items.push({ title, outlet: outlet || host, host, url: pick('link'), date: date ? new Date(date).toISOString().slice(0, 10) : '' });
  }
  return items;
}

async function gdelt(q) {
  const body = await get(`https://api.gdeltproject.org/api/v2/doc/doc?query=${encodeURIComponent(`${q} sourcecountry:tanzania`)}&mode=artlist&format=json&maxrecords=15&sort=datedesc&timespan=2y`, 5000);
  try {
    return (JSON.parse(body).articles || []).map((a) => ({
      title: a.title, outlet: a.domain, host: (a.domain || '').replace(/^www\./, ''), url: a.url,
      date: a.seendate ? `${a.seendate.slice(0, 4)}-${a.seendate.slice(4, 6)}-${a.seendate.slice(6, 8)}` : '',
    }));
  } catch { return []; }
}

// YouTube search with view counts. Optional: needs YOUTUBE_API_KEY (YouTube Data API v3, free quota).
const NEWS_CHANNELS = /mwananchi|daily ?news|habari ?leo|the citizen|itv|azam|clouds|eatv|global|millard|ayo ?tv|bbc|dw |voa|wasafi|jamhuri|chanzo|nukta/i;
async function youtube(q) {
  const key = process.env.YOUTUBE_API_KEY;
  if (!key) return [];
  const body = await get(`https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&maxResults=8&regionCode=TZ&relevanceLanguage=sw&q=${encodeURIComponent(q)}&key=${key}`, 5000);
  let items = [];
  try { items = JSON.parse(body).items || []; } catch { return []; }
  const ids = items.map((i) => i.id?.videoId).filter(Boolean);
  const views = {};
  if (ids.length) {
    try {
      const st = JSON.parse(await get(`https://www.googleapis.com/youtube/v3/videos?part=statistics&id=${ids.join(',')}&key=${key}`, 5000));
      for (const v of st.items || []) views[v.id] = Number(v.statistics?.viewCount || 0);
    } catch { /* views stay empty */ }
  }
  return items.filter((i) => i.id?.videoId).map((i) => ({
    title: decode(i.snippet.title), outlet: decode(i.snippet.channelTitle), host: 'youtube.com',
    url: `https://www.youtube.com/watch?v=${i.id.videoId}`, date: (i.snippet.publishedAt || '').slice(0, 10),
    views: views[i.id.videoId] ?? null, channelNews: NEWS_CHANNELS.test(i.snippet.channelTitle || ''),
  }));
}

export default async (req) => {
  const url = new URL(req.url);
  const words = (url.searchParams.get('q') || '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean).slice(0, 6);
  if (!words.length) return json({ error: 'no_query' }, 400);

  // Try the full keyword set first, then fewer words if nothing comes back.
  const attempts = [words, words.slice(0, 4), words.slice(0, 2)].filter((w, i, a) => w.length && (i === 0 || w.length < a[i - 1].length));
  let results = [], used = '';
  for (const w of attempts) {
    const q = w.join(' ');
    const [sw, en, gd, yt] = await Promise.all([googleNews(q, 'sw'), googleNews(q, 'en'), gdelt(q), youtube(q)]);
    const seen = new Set();
    results = [...sw, ...en, ...gd, ...yt].filter((r) => {
      const k = (r.title || '').toLowerCase().replace(/\W+/g, ' ').trim().slice(0, 80);
      if (!k || seen.has(k)) return false;
      seen.add(k); return true;
    });
    used = q;
    if (results.length >= 3) break;
  }

  for (const r of results) r.tier = r.channelNews ? 'news' : tier(r.host || r.outlet || '');
  results.sort((a, b) => ORDER[a.tier] - ORDER[b.tier] || (b.date || '').localeCompare(a.date || ''));
  const outlets = new Set(results.map((r) => r.outlet || r.host)).size;
  return json({ query: used, count: results.length, outlets, results: results.slice(0, 15) });
};

export const config = { path: '/api/coverage' };
