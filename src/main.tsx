import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import '@fortawesome/fontawesome-free/css/all.min.css';
import 'katex/dist/katex.min.css';
import App from './App.tsx';
import './index.css';

if (import.meta.env.PROD) {
  try {
    registerSW({
      immediate: true,
    });
  } catch (err) {
    console.warn('Service worker registration skipped:', err);
  }
}

createRoot(document.getElementById('root')!).render(<App />);
