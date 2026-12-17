// Barabara: live road reports from people (floods, closures, accidents, traffic).
// Stored in Netlify Blobs (free, no setup). No names, no phone numbers. Locations rounded to ~50 m.
//
// GET  /api/reports                 -> active reports (not expired, not hidden)
// POST /api/reports                 -> { lat, lng, type, note?, photo? (data URL jpeg) }
// POST /api/reports/vote            -> { id, vote: "confirm" | "gone" | "flag" }
// GET  /api/reports/photo?id=...    -> the report's photo

import { getStore } from '@netlify/blobs';

// How long each kind of report stays on the map, in minutes.
export const TYPES = { mafuriko: 180, imefungwa: 180, ajali: 90, foleni: 30, inapitika: 60 };
const DAR = { minLat: -7.25, maxLat: -6.45, minLng: 38.85, maxLng: 39.65 }; // Dar es Salaam and surroundings
const MAX_PER_HOUR = 12;

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const round = (n) => Math.round(n * 2000) / 2000; // ~50 m
const now = () => Date.now();

async function hash(s) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].slice(0, 12).map((b) => b.toString(16).padStart(2, '0')).join('');
}

function publicView(r) {
  const age = (now() - r.createdAt) / 60000;
  return {
    id: r.id, lat: r.lat, lng: r.lng, type: r.type, note: r.note || '', hasPhoto: !!r.hasPhoto,
    createdAt: r.createdAt, expiresAt: r.expiresAt, ageMin: Math.round(age),
    confirms: r.confirms || 0, gone: r.gone || 0,
    verified: (r.confirms || 0) >= 2 || ((r.confirms || 0) >= 1 && r.hasPhoto),
    source: r.source || 'user', link: r.link || '',
  };
}

async function active(store) {
  const { blobs } = await store.list({ prefix: 'r/' });
  const out = [];
  await Promise.all(blobs.map(async (b) => {
    const r = await store.get(b.key, { type: 'json' });
    if (!r) return;
    if (r.expiresAt < now() || (r.flags || 0) >= 3 || (r.gone || 0) >= Math.max(2, (r.confirms || 0) + 1)) {
      // Expired, flagged or reported gone: clean up lazily.
      if (r.expiresAt < now() - 6 * 3600e3) { await store.delete(b.key); if (r.hasPhoto) await store.delete('p/' + r.id); }
      return;
    }
    out.push(publicView(r));
  }));
  return out.sort((a, b) => b.createdAt - a.createdAt);
}

export default async (req) => {
  const store = getStore('barabara');
  const url = new URL(req.url);
  const path = url.pathname.replace(/\/+$/, '');
  const ip = req.headers.get('x-nf-client-connection-ip') || req.headers.get('x-forwarded-for') || 'anon';

  if (req.method === 'GET' && path.endsWith('/photo')) {
    const id = url.searchParams.get('id') || '';
    if (!/^[a-z0-9]{8,32}$/.test(id)) return json({ error: 'bad_id' }, 400);
    const data = await store.get('p/' + id, { type: 'arrayBuffer' });
    if (!data) return json({ error: 'not_found' }, 404);
    return new Response(data, { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=3600' } });
  }

  if (req.method === 'GET') return json({ reports: await active(store), types: TYPES, serverTime: now() });

  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  let body = {};
  try { body = await req.json(); } catch { return json({ error: 'bad_json' }, 400); }

  // Votes
  if (path.endsWith('/vote')) {
    const { id, vote } = body;
    if (!/^[a-z0-9]{8,32}$/.test(String(id)) || !['confirm', 'gone', 'flag'].includes(vote)) return json({ error: 'bad_request' }, 400);
    const voter = await hash(ip + ':' + id);
    const r = await store.get('r/' + id, { type: 'json' });
    if (!r) return json({ error: 'not_found' }, 404);
    r.voters = r.voters || {};
    if (r.voters[voter]) return json({ report: publicView(r), already: true });
    r.voters[voter] = vote;
    if (vote === 'confirm') { r.confirms = (r.confirms || 0) + 1; r.expiresAt = Math.max(r.expiresAt, now() + (TYPES[r.type] || 60) * 60000 / 2); }
    if (vote === 'gone') r.gone = (r.gone || 0) + 1;
    if (vote === 'flag') r.flags = (r.flags || 0) + 1;
    await store.setJSON('r/' + id, r);
    return json({ report: publicView(r) });
  }

  // New report
  const lat = Number(body.lat), lng = Number(body.lng), type = String(body.type || '');
  if (!TYPES[type]) return json({ error: 'bad_type' }, 400);
  if (!(lat >= DAR.minLat && lat <= DAR.maxLat && lng >= DAR.minLng && lng <= DAR.maxLng)) return json({ error: 'outside_area', message: 'Ripoti za Dar es Salaam tu kwa sasa.' }, 400);

  const who = await hash(ip);
  const hourKey = `rate/${who}/${new Date().toISOString().slice(0, 13)}`;
  const used = Number((await store.get(hourKey)) || 0);
  if (used >= MAX_PER_HOUR) return json({ error: 'rate_limited', message: 'Umeripoti mara nyingi. Jaribu baadaye.' }, 429);
  await store.set(hourKey, String(used + 1));

  const id = (await hash(who + now() + Math.random())).slice(0, 16);
  let hasPhoto = false;
  if (typeof body.photo === 'string' && body.photo.startsWith('data:image/jpeg;base64,')) {
    const bytes = Uint8Array.from(atob(body.photo.split(',')[1]), (c) => c.charCodeAt(0));
    if (bytes.length <= 1_200_000) { await store.set('p/' + id, bytes); hasPhoto = true; }
  }
  const r = {
    id, lat: round(lat), lng: round(lng), type,
    note: String(body.note || '').replace(/\s+/g, ' ').trim().slice(0, 140),
    hasPhoto, createdAt: now(), expiresAt: now() + TYPES[type] * 60000,
    confirms: 0, gone: 0, flags: 0, voters: { [await hash(ip + ':' + id)]: 'own' }, source: 'user',
  };
  await store.setJSON('r/' + id, r);
  return json({ report: publicView(r) }, 201);
};

export const config = { path: ['/api/reports', '/api/reports/vote', '/api/reports/photo'] };
