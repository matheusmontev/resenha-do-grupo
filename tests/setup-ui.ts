import '@testing-library/jest-dom/vitest';
import { cleanup, configure } from '@testing-library/react';
import { afterEach } from 'vitest';

// findBy*/waitFor esperam até 5 s (padrão: 1 s), pelo mesmo motivo do testTimeout em vite.config.ts.
configure({ asyncUtilTimeout: 5_000 });

afterEach(() => {
  cleanup();
});
