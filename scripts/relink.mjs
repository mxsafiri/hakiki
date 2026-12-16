// Rewrites root-relative links in the built HTML to relative ones, so the site works at a domain root or under a sub-path (GitHub Pages).
import { readdirSync, statSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, dirname, posix } from 'node:path';
const root = process.argv[2];
const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
for (const file of walk(root).filter((f) => f.endsWith('.html'))) {
  const dir = dirname(relative(root, file));
  let html = readFileSync(file, 'utf8');
  html = html.replace(/(href|src)="\/(?!\/)([^"#]*)(#[^"]*)?"/g, (m, attr, path, hash = '') => {
    let target = path === '' || path.endsWith('/') ? path + 'index.html' : path;
    let rel = posix.relative(dir === '.' ? '' : dir.split('\\').join('/'), target) || 'index.html';
    return `${attr}="${rel}${hash}"`;
  });
  writeFileSync(file, html);
}
