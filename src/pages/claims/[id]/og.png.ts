import type { APIRoute } from 'astro';
import { claims } from '../../../lib/claims.mjs';
import { renderCard } from '../../../lib/card.mjs';

export function getStaticPaths() {
  return claims.map((c) => ({ params: { id: c.id.toLowerCase() }, props: { claim: c } }));
}

export const GET: APIRoute = async ({ props }) => {
  const png = await renderCard((props as any).claim, { total: claims.length, url: '', variant: 'wide' });
  return new Response(png, { headers: { 'Content-Type': 'image/png' } });
};
