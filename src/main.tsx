import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { captureInstallPrompt, registerServiceWorker } from './pwa';

// PWA: captura o convite de instalação antes do React montar e registra o service worker
captureInstallPrompt();
registerServiceWorker();

createRoot(document.getElementById('root')!).render(<App />);
