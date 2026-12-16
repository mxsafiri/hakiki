import all from '../data/claims.json';
import { publishOnlyReviewed, statuses } from '../config.mjs';

export const claims = all.filter((c) => !publishOnlyReviewed || c.reviewedOn);

export const tone = (status) => statuses[status] || statuses['Unproven'];

export const fmtDate = (iso) => {
  if (!iso) return '';
  const d = new Date(iso + 'T00:00:00Z');
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
};

export const counts = () => {
  const out = {};
  for (const c of claims) out[c.status] = (out[c.status] || 0) + 1;
  return out;
};
