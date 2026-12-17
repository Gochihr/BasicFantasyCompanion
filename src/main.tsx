import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { RollProvider } from './lib/rolls';
import './theme';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RollProvider>
      <App />
    </RollProvider>
  </StrictMode>,
);
