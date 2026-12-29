import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { ClipPop } from './clips/ClipPop';
import './styles.css';
import './workspace.css';
import './ui/visual.css';
import './ui/welcome.css';
import './ui/studio.css';
import './ui/properties.css';
import './ui/finish.css';
import './ui/cookiePanel.css';

const Stickers = lazy(() => import('./stickers/Studio'));
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {new URLSearchParams(location.search).has('stickers')
      ? <Suspense fallback="Loading Photo & Stickers…"><Stickers /></Suspense>
      : <><App /><ClipPop /></>}
  </StrictMode>,
);
