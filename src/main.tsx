import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { FlagsmithProvider } from '@flagsmith/flagsmith/react';
import App from './App.tsx';
import {
  FLAGSMITH_ENV_KEY,
  flagsmith,
  getOrCreateVisitorId,
  isFlagsmithConfigured,
} from './experiment/flagsmithClient';
import './index.css';

const visitorId = getOrCreateVisitorId();
const liveCloud = isFlagsmithConfigured();

// Flush buffered Flagsmith events before tab close or page hide
if (liveCloud && typeof window !== 'undefined') {
  const flushOnLeave = () => {
    void flagsmith.flushEvents();
  };
  window.addEventListener('pagehide', flushOnLeave);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      flushOnLeave();
    }
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {liveCloud ? (
      <FlagsmithProvider
        flagsmith={flagsmith}
        options={{
          environmentID: FLAGSMITH_ENV_KEY,
          identity: visitorId,
          enableEvents: true,
          enableAnalytics: true,
        }}
      >
        <App initialVisitorId={visitorId} />
      </FlagsmithProvider>
    ) : (
      <App initialVisitorId={visitorId} />
    )}
  </StrictMode>
);
