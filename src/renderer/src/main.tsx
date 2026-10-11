import React from 'react';
import ReactDOM from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { HashRouter } from 'react-router-dom';
import { App } from '@/App';
import { AppDialogProvider } from '@/lib/app-dialog';
import { installDesktopPolyfills } from '@/lib/desktop-polyfills';
import { applyUiScale } from '@/lib/ui-scale';
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import './styles.css';

installDesktopPolyfills();
applyUiScale();

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { refetchOnWindowFocus: false, retry: 1, staleTime: 30_000 },
  },
});

function mount() {
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <QueryClientProvider client={queryClient}>
        <HashRouter>
          <AppDialogProvider>
            <App />
          </AppDialogProvider>
        </HashRouter>
      </QueryClientProvider>
    </React.StrictMode>,
  );
}

// Outside Electron (plain browser dev server) there is no preload bridge, so
// window.api is absent. Install the sql.js browser harness before mounting so
// the UI can run against a real in-browser SQLite DB.
if (typeof window !== 'undefined' && !window.api) {
  import('./browser-mock')
    .then((m) => m.installBrowserMock())
    .then(mount)
    .catch((err) => {
      console.error('[browser-mock] failed to init', err);
      mount();
    });
} else {
  mount();
}
