import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: { port: 5173 },
  build: {
    rolldownOptions: {
      output: {
        // Libraries get their own long-cached files, so a deploy that only changes app
        // code doesn't make returning visitors re-download React, Clerk or Radix.
        // Higher priority wins when a module matches more than one group.
        codeSplitting: {
          groups: [
            {
              name: 'react',
              test: /node_modules[\\/](react|react-dom|react-router|react-router-dom|scheduler)[\\/]/,
              priority: 4,
            },
            { name: 'clerk', test: /node_modules[\\/]@clerk[\\/]/, priority: 3 },
            // The Inbox's virtual lists: only the Inbox needs them, so they load with it.
            { name: 'lists', test: /node_modules[\\/]react-virtuoso[\\/]/, priority: 3 },
            // Recharts and its helpers: only the Dashboard needs them, so they load with it.
            {
              name: 'charts',
              test: /node_modules[\\/](recharts|victory-vendor|d3-[a-z-]+|internmap|@reduxjs|react-redux|redux|immer|reselect|es-toolkit|decimal\.js-light|eventemitter3)[\\/]/,
              priority: 3,
            },
            {
              name: 'ui',
              test: /node_modules[\\/](radix-ui|@radix-ui|lucide-react|sonner|class-variance-authority|clsx|tailwind-merge)[\\/]/,
              priority: 2,
            },
            { name: 'vendor', test: /node_modules[\\/]/, priority: 1 },
          ],
        },
      },
    },
  },
});
