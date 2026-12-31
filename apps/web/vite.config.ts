/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';


import { publicPrerenderPages } from './seo-prerender';

export default defineConfig({
  plugins: [react(), tailwindcss(), publicPrerenderPages()],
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
