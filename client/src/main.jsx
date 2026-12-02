import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { ClerkProvider } from '@clerk/clerk-react';
import App from './App';
import { Toaster } from './components/Toast';
import { CLERK_ENABLED } from './lib/api';
import '@fontsource-variable/geist';
import './index.css';

const root = (
  <BrowserRouter>
    <App />
    <Toaster />
  </BrowserRouter>
);

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    {CLERK_ENABLED ? (
      <ClerkProvider publishableKey={import.meta.env.VITE_CLERK_PUBLISHABLE_KEY} afterSignOutUrl="/">
        {root}
      </ClerkProvider>
    ) : (
      root
    )}
  </React.StrictMode>
);
