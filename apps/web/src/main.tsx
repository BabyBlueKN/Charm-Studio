import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles.css';
import './workspace.css';
import './ui/visual.css';
import './ui/welcome.css';
import './ui/studio.css';
import './ui/properties.css';
import './ui/finish.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
