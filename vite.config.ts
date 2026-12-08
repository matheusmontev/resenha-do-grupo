// Testes rodam fora de UTC: uso acidental de hora local (getHours, toLocaleString sem timeZone) quebra aqui e no CI.
process.env.TZ ||= 'Asia/Tokyo';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  worker: {
    format: 'es',
  },
  test: {
    projects: [
      {
        // Núcleo (parser, estatísticas, troféus, link): sem DOM, como no Web Worker.
        extends: true,
        test: {
          name: 'core',
          environment: 'node',
          include: ['src/**/*.test.ts', 'tests/**/*.test.ts'],
        },
      },
      {
        // Componentes React: jsdom + Testing Library.
        extends: true,
        test: {
          name: 'ui',
          environment: 'jsdom',
          include: ['src/**/*.test.tsx', 'tests/**/*.test.tsx'],
          setupFiles: ['./tests/setup-ui.ts'],
        },
      },
    ],
  },
});
