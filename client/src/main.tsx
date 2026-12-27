import './zod-config';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { watchInstall } from './app/pwa/installPrompt';
import { followThemeColor } from './app/pwa/themeColor';
import { applyStoredTheme } from './core/design/theme';
import './index.css';
import './app/pwa/pwa.css';

applyStoredTheme();
followThemeColor();
watchInstall();

const root = document.getElementById('root');
if (!root) throw new Error('Falta el elemento #root');

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
