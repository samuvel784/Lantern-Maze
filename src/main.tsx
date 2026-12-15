import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  registerSW({
    immediate: true,
    onNeedReload() {
      // Defer SW activation reload until user naturally reloads or reopens the app
    },
  });
}

createRoot(document.getElementById('root')!).render(<App />);
