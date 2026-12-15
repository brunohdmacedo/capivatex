import { resolve } from 'node:path';
import { defineConfig } from 'vite';

// Site estático (GitHub Pages): páginas de cadastro, login e conta do CapivaTeX.
// `base: './'` deixa o build funcionar em qualquer pasta (ex.: capivatech.github.io/conta/).
// Restringe a CSP ao host do seu projeto: CAPIVATEX_SUPABASE_URL=https://abc.supabase.co pnpm build
const supabaseOrigin = (() => {
  try {
    const url = new URL(process.env.CAPIVATEX_SUPABASE_URL ?? '');
    return url.protocol === 'https:' ? url.origin : null;
  } catch {
    return null;
  }
})();

export default defineConfig({
  plugins: [
    {
      name: 'capivatex-csp-host',
      transformIndexHtml: (html) =>
        supabaseOrigin ? html.replaceAll('https://*.supabase.co', supabaseOrigin) : html,
    },
  ],
  base: './',
  build: {
    rollupOptions: {
      input: Object.fromEntries(
        ['index', 'entrar', 'cadastro', 'recuperar', 'redefinir', 'conta'].map((name) => [
          name,
          resolve(import.meta.dirname, `${name}.html`),
        ]),
      ),
    },
  },
});
