// Site settings. Change these before launch.
export const site = {
  name: 'Hakiki',
  tagline: 'Uhakiki wa madai / Fact checks, Tanzania',
  contactEmail: 'claims@example.com',
  // Form endpoint for claim submissions (Formspree, Basin, a Google Form action, etc).
  // Leave empty to fall back to an email link.
  submitEndpoint: '',
  publisher: '[LICENSED PUBLISHER NAME]',
};

// When PUBLISH_ONLY_REVIEWED=true, claims without a reviewedOn date are left out of the build.
// Use this for the live site. Leave it unset for internal previews.
export const publishOnlyReviewed = process.env.PUBLISH_ONLY_REVIEWED === 'true';

export const statuses = {
  'Supported':     { sw: 'Rekodi inaunga mkono', meaningSw: 'Kumbukumbu za umma zinaunga mkono dai kama lilivyotolewa.', bg: '#D6F5DD', fg: '#0E5A22', meaning: 'The public record backs the claim as stated.' },
  'Partly true':   { sw: 'Kweli kwa sehemu', meaningSw: 'Sehemu ya dai ni kweli, lakini halijakamilika, limepitwa na wakati au limetiwa chumvi.', bg: '#FFEBB0', fg: '#5E4500', meaning: 'Part of the claim holds, but it is incomplete, outdated or overstated.' },
  'Not supported': { sw: 'Rekodi inapinga', meaningSw: 'Kumbukumbu za umma zinapingana na dai kama lilivyotolewa.', bg: '#FFD9D9', fg: '#8A1010', meaning: 'The public record contradicts the claim as stated.' },
  'Unproven':      { sw: 'Haijathibitishwa', meaningSw: 'Halijathibitishwa wala kupingwa; hakuna ushahidi uliotolewa na hakuna kwenye kumbukumbu.', bg: '#E4E6EA', fg: '#2F343B', meaning: 'Neither confirmed nor contradicted; no evidence was given and none is on record.' },
  'Open':          { sw: 'Bado inachunguzwa', meaningSw: 'Uhakiki unaendelea; tunasubiri kumbukumbu au mahojiano.', bg: '#D9E5FF', fg: '#0F3E99', meaning: 'Checking is under way; a records request or interview is pending.' },
};

// Absolute URLs that respect a sub-path deploy, e.g. SITE_URL=https://user.github.io/hakiki
const siteBase = (process.env.SITE_URL || process.env.URL || 'https://example.com').replace(/\/?$/, '/');
export const abs = (path) => new URL(String(path).replace(/^\//, ''), siteBase).toString();
export const displayHost = siteBase.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');

// Demo mode: shows a banner saying ratings are unreviewed, and keeps search engines out.
export const demoMode = process.env.DEMO_MODE === 'true';
