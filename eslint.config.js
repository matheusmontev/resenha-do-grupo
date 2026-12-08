import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import { defineConfig, globalIgnores } from 'eslint/config';
import globals from 'globals';
import tseslint from 'typescript-eslint';

/** Núcleo sem DOM: roda no Web Worker, no service worker e nos testes em Node (ver tsconfig.core.json). */
const coreFiles = [
  'src/core/**',
  'src/worker/**',
  'src/mocks/**',
  'src/pwa/**',
  'src/sw.ts',
  'src/**/*.test.ts',
  'tests/**/*.ts',
  'tests/fixtures/**',
];

export default defineConfig([
  globalIgnores(['dist', 'coverage', 'node_modules']),
  {
    files: ['**/*.{js,mjs,cjs}'],
    extends: [js.configs.recommended],
    languageOptions: { ecmaVersion: 2023, sourceType: 'module', globals: globals.node },
  },
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat['recommended-latest'],
      reactRefresh.configs.vite,
    ],
    languageOptions: { ecmaVersion: 2023 },
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      '@typescript-eslint/consistent-type-imports': 'error',
    },
  },
  {
    // UI (React): navegador com DOM.
    files: ['src/**/*.{ts,tsx}', 'tests/**/*.{ts,tsx}'],
    ignores: coreFiles,
    languageOptions: { globals: globals.browser },
  },
  {
    // Núcleo e worker: só globais de Web Worker, e nada de DOM mesmo que o tipo exista.
    files: coreFiles,
    ignores: ['tests/setup-ui.ts'],
    languageOptions: { globals: globals.worker },
    rules: {
      'no-restricted-globals': [
        'error',
        ...['window', 'document', 'localStorage', 'sessionStorage', 'alert', 'HTMLElement'].map((name) => ({
          name,
          message: 'src/core, src/worker e src/pwa não usam DOM (rodam no Web Worker e em Node).',
        })),
        // Os tipos do JSZip trazem os tipos do Node para o programa do núcleo; o lint fecha essa brecha.
        ...[
          'process',
          'Buffer',
          'global',
          'require',
          'module',
          '__dirname',
          '__filename',
          'setImmediate',
          'clearImmediate',
        ].map((name) => ({
          name,
          message: 'src/core e src/worker não usam APIs do Node (rodam no Web Worker do navegador).',
        })),
      ],
    },
  },
  {
    // Setup dos testes de UI: roda no jsdom.
    files: ['tests/setup-ui.ts'],
    languageOptions: { globals: globals.browser },
  },
  {
    files: ['vite.config.ts', 'scripts/**/*.ts'],
    languageOptions: { globals: globals.node },
  },
  prettier,
]);
