import type { APIRoute } from 'astro';
import { claims } from '../../../lib/claims.mjs';
import { renderCard } from '../../../lib/card.mjs';

export function getStaticPaths() {
  return claims.map((c) => ({ params: { id: c.id.toLowerCase() }, props: { claim: c } }));
}

export const GET: APIRoute = async ({ props, site }) => {
  const c = (props as any).claim;
  const host = (site?.host || 'example.com').replace(/^www\./, '');
  const png = await renderCard(c, { total: claims.length, url: `${host}/claims/${c.id.toLowerCase()}`, variant: 'tall' });
  return new Response(png, { headers: { 'Content-Type': 'image/png' } });
};
