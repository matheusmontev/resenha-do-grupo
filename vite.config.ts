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
          include: ['src/**/*.test.ts', 'tests/**/*.test.ts', 'scripts/**/*.test.ts'],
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
          // O relatório completo em jsdom é grande e consultas por papel (getByRole) são caras: com a máquina
          // carregada (vários processos ao mesmo tempo), 5 s por teste não bastava e os testes falhavam por tempo.
          testTimeout: 30_000,
        },
      },
    ],
  },
});
