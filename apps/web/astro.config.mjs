import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';

// Same look as the sister site (BackendKit Agent Framework): white, minimal, light only.
// Package pages are the packages' READMEs, copied at build time by scripts/sync-packages.mjs.
const PACKAGES = ['result', 'retry', 'circuit-breaker', 'bulkhead', 'rate-limiter', 'pipeline', 'http-client', 'idempotency', 'saga', 'observability', 'request-scanner', 'auto-learning', 'console-animations'];

export default defineConfig({
  // The old Next.js site served packages under /docs/<slug>/: keep those links working.
  redirects: {
    '/docs': '/start/getting-started/',
    '/docs/examples': '/start/getting-started/',
    ...Object.fromEntries(PACKAGES.map((p) => [`/docs/${p}`, `/packages/${p}/`])),
  },
  integrations: [
    starlight({
      title: 'BackendKit SDK',
      description: 'Composable building blocks for resilient Node.js backends: typed errors, retry, circuit breaker, bulkhead, rate limiting, sagas and more.',
      favicon: '/favicon.svg',
      social: [{ icon: 'github', label: 'GitHub', href: 'https://github.com/BackendKit-labs/backendkit-monorepo' }],
      editLink: { baseUrl: 'https://github.com/BackendKit-labs/backendkit-monorepo/edit/master/apps/web/' },
      customCss: [
        '@fontsource/ibm-plex-sans/400.css',
        '@fontsource/ibm-plex-sans/500.css',
        '@fontsource/ibm-plex-sans/600.css',
        '@fontsource/ibm-plex-mono/400.css',
        '@fontsource/ibm-plex-mono/500.css',
        './src/styles/custom.css',
      ],
      tableOfContents: { minHeadingLevel: 2, maxHeadingLevel: 3 },
      components: {
        Footer: './src/components/Footer.astro',
        SiteTitle: './src/components/SiteTitle.astro',
        ThemeProvider: './src/components/ThemeProvider.astro',
        ThemeSelect: './src/components/ThemeSelect.astro',
      },
      expressiveCode: { themes: ['github-light'], useStarlightUiThemeColors: false },
      lastUpdated: false,
      pagination: true,
      sidebar: [
        { label: 'Start here', items: [{ slug: 'start/getting-started' }] },
        {
          label: 'Packages',
          items: [
            { label: 'Errors', items: ['result'].map((p) => ({ slug: `packages/${p}` })) },
            { label: 'Resilience', items: ['retry', 'circuit-breaker', 'bulkhead', 'rate-limiter', 'auto-learning'].map((p) => ({ slug: `packages/${p}` })) },
            { label: 'Composition', items: ['pipeline', 'http-client', 'idempotency', 'saga'].map((p) => ({ slug: `packages/${p}` })) },
            { label: 'Operations', items: ['observability', 'request-scanner', 'console-animations'].map((p) => ({ slug: `packages/${p}` })) },
          ],
        },
        { label: 'Blog', items: [{ slug: 'blog' }, { slug: 'blog/try-catch-to-result' }, { slug: 'blog/circuit-breaker-business-errors' }, { slug: 'blog/why-result' }] },
      ],
    }),
  ],
});
