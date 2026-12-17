// Place search for Barabara, biased to Dar es Salaam. Free services, no key:
// Photon (OpenStreetMap) first, then Nominatim (OpenStreetMap) as a fallback.
const BBOX = { minLng: 38.85, minLat: -7.25, maxLng: 39.65, maxLat: -6.45 };
const UA = 'Hakiki-Barabara/1.0 (https://github.com/mxsafiri/hakiki)';
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=86400' } });

async function get(url) {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 5000);
  try { const r = await fetch(url, { signal: ctl.signal, headers: { 'User-Agent': UA, 'Accept-Language': 'sw,en' } }); return r.ok ? await r.json() : null; }
  catch { return null; } finally { clearTimeout(t); }
}
const inDar = (p) => p.lat >= BBOX.minLat && p.lat <= BBOX.maxLat && p.lng >= BBOX.minLng && p.lng <= BBOX.maxLng;

async function photon(q, lat, lng) {
  const d = await get(`https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&lat=${lat}&lon=${lng}&limit=8`);
  return (d?.features || []).map((f) => ({
    lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0],
    name: f.properties.name || f.properties.street || q,
    area: [f.properties.district || f.properties.suburb, f.properties.city || f.properties.county].filter(Boolean).join(', '),
  }));
}
async function nominatim(q, bounded) {
  const vb = `${BBOX.minLng},${BBOX.maxLat},${BBOX.maxLng},${BBOX.minLat}`;
  const d = await get(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=8&countrycodes=tz&viewbox=${vb}${bounded ? '&bounded=1' : ''}&q=${encodeURIComponent(q)}`);
  return (d || []).map((p) => ({ lat: Number(p.lat), lng: Number(p.lon), name: p.name || String(p.display_name || q).split(',')[0], area: String(p.display_name || '').split(',').slice(1, 3).join(',').trim() }));
}

export default async (req) => {
  const url = new URL(req.url);
  const q = (url.searchParams.get('q') || '').trim().slice(0, 80);
  const lat = Number(url.searchParams.get('lat')) || -6.7924, lng = Number(url.searchParams.get('lng')) || 39.2083;
  if (q.length < 2) return json({ places: [] });
  let places = (await photon(q, lat, lng)).filter(inDar);
  if (!places.length) places = await nominatim(q, true);
  if (!places.length) places = (await nominatim(q + ' Dar es Salaam', false)).filter(inDar);
  const seen = new Set();
  places = places.filter((p) => { const k = p.name + Math.round(p.lat * 200) + Math.round(p.lng * 200); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 6);
  return json({ places });
};

export const config = { path: '/api/places' };
