import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { registerServiceWorker } from './app/sw';
import { setForceMainThread } from './app/analysis';
import './styles/base.css';
import './styles/app.css';

const q = new URLSearchParams(location.search);
if (q.get('engine') === 'main') setForceMainThread(true);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
registerServiceWorker();
