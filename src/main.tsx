import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter';
import { App } from './App';
import './styles.css';

// A focus ring only for keyboard use: Tab turns it on, a touch or click turns it off.
document.addEventListener('keydown', (e) => {
  if (e.key === 'Tab') document.documentElement.classList.add('kbd');
});
for (const type of ['mousedown', 'touchstart']) {
  document.addEventListener(type, () => document.documentElement.classList.remove('kbd'), { passive: true });
}

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
