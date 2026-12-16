// Converts a CSV export of the claim tracker sheet into src/data/claims.json.
// Usage: npm run import -- path/to/Claims.csv
//
// Expected headers (order does not matter; extra columns are ignored):
// ID, Claim, Status, Claimed by, Where, Claim date, Sector, What the record shows,
// Open question / next step, Registry or body to query, Sources, Owner, Verified on, Timestamp in source
//
// Sources may be markdown links "[Title](https://...)" or bare URLs, one per line.
// "Verified on" becomes reviewedOn: only rows with it are published when PUBLISH_ONLY_REVIEWED=true.

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const file = process.argv[2];
if (!file) { console.error('Usage: npm run import -- path/to/Claims.csv'); process.exit(1); }

function parseCSV(text) {
  const rows = []; let row = []; let field = ''; let q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else q = false; }
      else field += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { row.push(field); field = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += ch;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim()));
}

const VALID = ['Supported', 'Partly true', 'Not supported', 'Unproven', 'Open'];
const norm = (s) => s.trim().toLowerCase().replace(/[^a-z]/g, '');
const pick = (headers, ...names) => {
  const idx = headers.findIndex((h) => names.some((n) => norm(h).startsWith(norm(n))));
  return (r) => (idx >= 0 ? (r[idx] || '').trim() : '');
};

const toISO = (s) => {
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const d = new Date(s);
  return isNaN(d) ? '' : d.toISOString().slice(0, 10);
};

const parseSources = (s) => s.split(/\n+/).map((line) => {
  const md = line.match(/\[([^\]]+)\]\((https?:[^)]+)\)/);
  if (md) return { title: md[1].trim(), url: md[2].trim(), kind: '' };
  const url = line.match(/https?:\/\/\S+/);
  if (url) return { title: new URL(url[0]).hostname.replace(/^www\./, ''), url: url[0], kind: '' };
  return null;
}).filter(Boolean).map((s) => ({ ...s, kind: guessKind(s.url) }));

function guessKind(url) {
  const host = new URL(url).hostname;
  if (/\.go\.tz$|\.gov|parliament|bunge/.test(host)) return 'Primary';
  if (/\.pdf$/i.test(url)) return 'Document';
  return 'Press';
}

const [headers, ...rows] = parseCSV(readFileSync(file, 'utf8'));
const get = {
  id: pick(headers, 'ID'), claim: pick(headers, 'Claim in', 'Claim'), status: pick(headers, 'Status'),
  claimedBy: pick(headers, 'Claimed by'), where: pick(headers, 'Where'), claimDate: pick(headers, 'Claim date'),
  sector: pick(headers, 'Sector'), record: pick(headers, 'What the record'), openQuestion: pick(headers, 'Open question'),
  registry: pick(headers, 'Registry'), sources: pick(headers, 'Sources'), reviewedOn: pick(headers, 'Verified on'),
};

const problems = [];
const claims = rows.map((r, i) => {
  const whereRaw = get.where(r);
  const whereUrl = (whereRaw.match(/https?:\/\/\S+/) || [''])[0];
  const status = VALID.find((v) => norm(v) === norm(get.status(r))) || '';
  const c = {
    id: get.id(r) || `C${String(i + 1).padStart(2, '0')}`,
    sector: get.sector(r),
    claim: get.claim(r),
    status: status || 'Open',
    claimedBy: get.claimedBy(r),
    where: whereUrl ? new URL(whereUrl).hostname.replace(/^www\./, '') : whereRaw,
    whereUrl,
    claimDate: toISO(get.claimDate(r)),
    record: get.record(r),
    openQuestion: get.openQuestion(r),
    registry: get.registry(r),
    sources: parseSources(get.sources(r)),
    reviewedOn: toISO(get.reviewedOn(r)),
  };
  if (!c.claim) problems.push(`${c.id}: no claim text`);
  if (!status) problems.push(`${c.id}: status "${get.status(r)}" not recognised, set to Open`);
  if (c.reviewedOn && c.status !== 'Open' && !c.sources.length && c.status !== 'Unproven') problems.push(`${c.id}: reviewed with a rating but no sources`);
  return c;
}).filter((c) => c.claim);

const out = fileURLToPath(new URL('../src/data/claims.json', import.meta.url));
writeFileSync(out, JSON.stringify(claims, null, 2) + '\n');
console.log(`Wrote ${claims.length} claims to src/data/claims.json (${claims.filter((c) => c.reviewedOn).length} reviewed).`);
if (problems.length) console.warn('Check these:\n  ' + problems.join('\n  '));
