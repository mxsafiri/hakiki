// Renders a 1080x1350 share card (and a 1200x630 link preview) as PNG at build time.
import satori from 'satori';
import { Resvg } from '@resvg/resvg-js';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tone } from './claims.mjs';
import { site } from '../config.mjs';

const require = createRequire(import.meta.url);
const font = (pkg, file) => readFileSync(require.resolve(`@fontsource/${pkg}/files/${file}`));

let fonts;
const loadFonts = () => fonts ||= [
  { name: 'Space Grotesk', data: font('space-grotesk', 'space-grotesk-latin-700-normal.woff'), weight: 700 },
  { name: 'Plex', data: font('ibm-plex-sans', 'ibm-plex-sans-latin-400-normal.woff'), weight: 400 },
  { name: 'Plex', data: font('ibm-plex-sans', 'ibm-plex-sans-latin-500-normal.woff'), weight: 500 },
  { name: 'Mono', data: font('jetbrains-mono', 'jetbrains-mono-latin-500-normal.woff'), weight: 500 },
];

// Tiny hyperscript helper so the layout reads as markup without JSX.
const h = (type, style, ...children) => ({ type, props: { style: { display: 'flex', ...style }, children: children.flat().filter((c) => c !== null && c !== undefined && c !== false) } });

const trim = (s, n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '...' : s);

const logo = (size) => h('div', { width: size, height: size, borderRadius: size * 0.27, background: '#1B5FD9', alignItems: 'center', justifyContent: 'center' },
  { type: 'svg', props: { width: size * 0.62, height: size * 0.62, viewBox: '0 0 28 28', children: [{ type: 'path', props: { d: 'M3 15l7 7L25 5', fill: 'none', stroke: '#D7F26B', strokeWidth: 4.5, strokeLinecap: 'round', strokeLinejoin: 'round' } }] } });

const grid = (step) => ({
  backgroundColor: '#F4F5F7',
  backgroundImage: 'linear-gradient(#E2E5EA 2px, transparent 2px), linear-gradient(90deg, #E2E5EA 2px, transparent 2px)',
  backgroundSize: `${step}px ${step}px`,
});

function tall(c, total, url) {
  const t = tone(c.status);
  const num = parseInt(c.id.replace(/\D/g, ''), 10);
  return h('div', { width: 1080 - 176, height: 1350 - 160, padding: '80px 88px', flexDirection: 'column', justifyContent: 'space-between', fontFamily: 'Plex', color: '#111', ...grid(80) },
    h('div', { justifyContent: 'space-between', alignItems: 'center' },
      h('div', { alignItems: 'center', gap: 18 }, logo(64), h('div', { fontFamily: 'Space Grotesk', fontWeight: 700, fontSize: 48, color: '#1B5FD9' }, site.name)),
      h('div', { fontFamily: 'Mono', fontSize: 24, color: '#4A505A' }, `CLAIM ${String(num).padStart(2, '0')} / ${String(total).padStart(2, '0')}`)),
    h('div', { flexDirection: 'column' },
      h('div', { position: 'relative', width: 720, background: '#D7F26B', border: '4px solid #111', borderRadius: 28, padding: '48px 48px 90px', flexDirection: 'column', transform: 'rotate(-3deg)' },
        h('div', { position: 'absolute', top: -34, left: -26, width: 72, height: 72, borderRadius: 36, background: '#111', color: '#fff', alignItems: 'center', justifyContent: 'center', fontFamily: 'Space Grotesk', fontWeight: 700, fontSize: 32 }, String(num)),
        h('div', { fontFamily: 'Space Grotesk', fontWeight: 700, fontSize: 36, marginBottom: 18 }, 'The claim'),
        h('div', { fontSize: 42, lineHeight: 1.25, fontWeight: 500 }, trim(c.claim, 110))),
      h('div', { position: 'relative', marginTop: -50, marginLeft: 60, marginRight: 24, flexDirection: 'column' },
        h('div', { background: '#fff', border: '4px solid #111', borderRadius: 28, padding: '44px 48px', flexDirection: 'column', gap: 22, boxShadow: '24px 24px 0 #111' },
          h('div', { justifyContent: 'space-between', alignItems: 'center' },
            h('div', { fontFamily: 'Space Grotesk', fontWeight: 700, fontSize: 36 }, 'The record'),
            h('div', { background: t.bg, color: t.fg, border: '3px solid #111', borderRadius: 999, padding: '10px 24px', fontFamily: 'Mono', fontSize: 24 }, c.status.toUpperCase())),
          h('div', { fontSize: 32, lineHeight: 1.4 }, trim(c.record, 190)),
          h('div', { borderTop: '2px solid #E2E5EA', paddingTop: 18, fontFamily: 'Mono', fontSize: 22, color: '#4A505A' },
            c.sources.length ? `SOURCES: ${c.sources.length} LINKED AT ${url.toUpperCase()}` : `NO DOCUMENTS PROVIDED BY THE CLAIMANT`)))),
    h('div', { justifyContent: 'space-between', alignItems: 'center' },
      h('div', { fontFamily: 'Mono', fontSize: 24, color: '#4A505A' }, url),
      h('div', { width: 168, height: 72, borderRadius: 999, background: '#1B5FD9', alignItems: 'center', justifyContent: 'center' },
        { type: 'svg', props: { width: 72, height: 24, viewBox: '0 0 72 24', children: [{ type: 'path', props: { d: 'M2 12h64M56 3l10 9-10 9', fill: 'none', stroke: '#fff', strokeWidth: 3, strokeLinecap: 'round', strokeLinejoin: 'round' } }] } })));
}

function wide(c) {
  const t = tone(c.status);
  return h('div', { width: 1200 - 128, height: 630 - 112, padding: '56px 64px', flexDirection: 'column', justifyContent: 'space-between', fontFamily: 'Plex', color: '#111', ...grid(60) },
    h('div', { justifyContent: 'space-between', alignItems: 'center' },
      h('div', { alignItems: 'center', gap: 14 }, logo(48), h('div', { fontFamily: 'Space Grotesk', fontWeight: 700, fontSize: 36, color: '#1B5FD9' }, site.name)),
      h('div', { background: t.bg, color: t.fg, border: '3px solid #111', borderRadius: 999, padding: '8px 22px', fontFamily: 'Mono', fontSize: 24 }, c.status.toUpperCase())),
    h('div', { background: '#D7F26B', border: '4px solid #111', borderRadius: 24, padding: '36px 40px', flexDirection: 'column', gap: 12 },
      h('div', { fontFamily: 'Space Grotesk', fontWeight: 700, fontSize: 28 }, 'The claim'),
      h('div', { fontSize: 40, lineHeight: 1.25, fontWeight: 500 }, trim(c.claim, 100))),
    h('div', { fontFamily: 'Mono', fontSize: 22, color: '#4A505A' }, `${c.id} / ${c.sector.toUpperCase()} / CHECKED AGAINST THE PUBLIC RECORD`));
}

export async function renderCard(c, { total, url, variant = 'tall' }) {
  const node = variant === 'wide' ? wide(c) : tall(c, total, url);
  const [w, hgt] = variant === 'wide' ? [1200, 630] : [1080, 1350];
  const svg = await satori(node, { width: w, height: hgt, fonts: loadFonts() });
  return new Resvg(svg, { fitTo: { mode: 'width', value: w } }).render().asPng();
}
