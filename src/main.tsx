import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import '@fortawesome/fontawesome-free/css/all.min.css';
import 'katex/dist/katex.min.css';
import App from './App.tsx';
import { isNativeAndroid } from './lib/androidBridge';
import './index.css';

// Register Workbox PWA Service Worker ONLY on Web (skip inside Capacitor Android APK to avoid WebViewAssetLoader conflicts)
if (import.meta.env.PROD && !isNativeAndroid()) {
  try {
    registerSW({
      immediate: true,
    });
  } catch (err) {
    console.warn('Service worker registration skipped:', err);
  }
}

createRoot(document.getElementById('root')!).render(<App />);
