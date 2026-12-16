# Hakiki: public fact-check site

A static site for publishing claims checked against the public record. Each claim gets its own page with its sources, a share card (1080x1350 PNG), a link preview image for WhatsApp and X, and share buttons. It has no server or database, so hosting is free.

"Hakiki" is a placeholder name. Change it in `src/config.mjs`.

## Run it

```
npm install
npm run dev        # http://localhost:4321
```

## Update claims from the tracker sheet

1. In the tracker sheet, download the Claims tab as CSV.
2. `npm run import -- path/to/Claims.csv`
3. The script rewrites `src/data/claims.json` and lists any rows to check, such as an unknown status or a reviewed rating with no sources.

A claim counts as reviewed when its "Verified on" column has a date.

## Build for the live site

```
SITE_URL=https://your-domain.co.tz PUBLISH_ONLY_REVIEWED=true npm run build
```

- `SITE_URL` sets canonical links, link previews and the address printed on share cards.
- `PUBLISH_ONLY_REVIEWED=true` leaves out every claim without a second-review date. Always set it for the live site. Without it, unreviewed claims appear with a DRAFT badge, which is useful for internal previews only.

The output goes to `dist/`.

## Hosting

Any static host works. On Cloudflare Pages or Vercel:

- Build command: `npm run build`
- Output directory: `dist`
- Environment variables: `SITE_URL`, `PUBLISH_ONLY_REVIEWED=true`

Connect the repository, and every push of an updated `claims.json` redeploys the site.

## Before launch

Edit `src/config.mjs`:

- `name`, `publisher` (the licensed publisher), `contactEmail`
- `submitEndpoint`: a form service URL (Formspree, Basin, etc). If it is empty, the submit form opens an email.

## Files

| Path | What it is |
| --- | --- |
| `src/data/claims.json` | The claims. Edit by hand or regenerate with the import script |
| `src/config.mjs` | Site name, contact, publisher, status colours and meanings |
| `src/pages/index.astro` | Home: search, filters, claim grid |
| `src/pages/claims/[id]/index.astro` | Claim page |
| `src/pages/claims/[id]/card.png.ts` | 1080x1350 share card |
| `src/pages/claims/[id]/og.png.ts` | 1200x630 link preview |
| `src/lib/card.mjs` | Share card layout |
| `src/pages/method.astro` | Ratings, process, corrections policy |
| `src/pages/submit.astro` | Claim submission form |
| `scripts/import-csv.mjs` | Sheet CSV to claims.json |
