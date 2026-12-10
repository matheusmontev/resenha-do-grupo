import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
// Tokens e estilos base primeiro: os CSS dos componentes (importados por App) vêm depois e podem sobrescrever.
import './ui/fonts.css';
import './ui/theme.css';
import App from './App.tsx';
import { startServiceWorkerUpdates } from './ui/layout/serviceWorkerUpdates.ts';

const root = document.getElementById('root');
if (!root) {
  throw new Error('Elemento #root não encontrado em index.html');
}

startServiceWorkerUpdates();

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
