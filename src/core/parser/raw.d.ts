/** Fixtures de texto importadas nos testes com `?raw` (recurso do Vite/Vitest). */
declare module '*.txt?raw' {
  const content: string;
  export default content;
}
