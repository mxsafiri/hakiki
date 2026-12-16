import { defineConfig } from 'astro/config';

// Set SITE_URL to the live domain, e.g. https://example.co.tz
export default defineConfig({
  site: process.env.SITE_URL || process.env.URL || 'https://example.com',
});
