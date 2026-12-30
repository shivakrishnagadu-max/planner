/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';


import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

// Per-public-route served HTML with distinct title/meta/canonical for crawlers
// that do not run JS. Copies built index.html, swapping head metadata only.
const PUBLIC_META: Record<string, { title: string; description: string }> = {
  pricing: { title: 'Pricing — Dayvune', description: 'Dayvune plans in rupees: Free ₹0, Founding ₹99/year, Base ₹299/year, AI Premium ₹499/year. No auto-renewal, 7-day refunds.' },
  terms: { title: 'Terms of Service — Dayvune', description: 'Dayvune Terms of Service: plans, payments, refunds, acceptable use and consent.' },
  privacy: { title: 'Privacy Policy — Dayvune', description: 'How Dayvune collects, uses and protects your personal data, and your privacy choices.' },
  refunds: { title: 'Refund Policy — Dayvune', description: 'Dayvune refund policy: 7-day refund window and how to request a refund.' },
  contact: { title: 'Contact — Dayvune', description: 'Contact Dayvune support at contact@dayvune.com.' },
  shipping: { title: 'Shipping Policy — Dayvune', description: 'Dayvune is a digital service; no physical shipping. Delivery of paid plans is instant online.' },
};
function publicMetaPages() {
  return {
    name: 'public-meta-pages',
    closeBundle() {
      const dist = join(process.cwd(), 'dist');
      const indexPath = join(dist, 'index.html');
      if (!existsSync(indexPath)) return;
      const html = readFileSync(indexPath, 'utf8');
      for (const [route, meta] of Object.entries(PUBLIC_META)) {
        const url = `https://dayvune.com/${route}`;
        const out = html
          .replace(/<title>[^<]*<\/title>/, `<title>${meta.title}</title>`)
          .replace(/(<meta name="description" content=")[^"]*(")/, `$1${meta.description}$2`)
          .replace(/(<link rel="canonical" href=")[^"]*(")/, `$1${url}$2`)
          .replace(/(<meta property="og:title" content=")[^"]*(")/, `$1${meta.title}$2`)
          .replace(/(<meta property="og:description" content=")[^"]*(")/, `$1${meta.description}$2`)
          .replace(/(<meta property="og:url" content=")[^"]*(")/, `$1${url}$2`)
          .replace(/(<meta name="twitter:title" content=")[^"]*(")/, `$1${meta.title}$2`)
          .replace(/(<meta name="twitter:description" content=")[^"]*(")/, `$1${meta.description}$2`);
        writeFileSync(join(dist, `${route}.html`), out);
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), publicMetaPages()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  server: {
    port: 5173,
    // Local dev: same-origin /api → Functions host (production uses VITE_API_BASE).
    proxy: { '/api': { target: 'http://localhost:7071', changeOrigin: true } },
  },
  build: {
    target: 'es2022',
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks(id: string) {
          if (/node_modules[\\/](react|react-dom|react-router|scheduler)[\\/]/.test(id)) return 'react';
          if (/node_modules[\\/](@tanstack|zustand|zod)[\\/]/.test(id)) return 'data';
          if (/node_modules[\\/](framer-motion|motion-dom|motion-utils)[\\/]/.test(id)) return 'motion';
          if (/node_modules[\\/]microsoft-cognitiveservices-speech-sdk[\\/]/.test(id)) return 'speech';
          if (/node_modules[\\/]@azure[\\/]msal/.test(id)) return 'msal';
          return undefined;
        },
      },
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    css: false,
  },
});
