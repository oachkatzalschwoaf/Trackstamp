import { mount } from 'svelte';
import App from './App.svelte';
import './app.css';
import { loadFonts } from './lib/fonts.ts';
import { app } from './lib/state.svelte.ts';

mount(App, { target: document.getElementById('app')! });

// The canvas draws with fallback fonts until the web fonts have loaded; then it draws again.
void loadFonts().then(() => app.tick++);
document.fonts?.addEventListener('loadingdone', () => app.tick++);

// Offline support: only in the built app, the dev server serves files directly.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => undefined);
  });
}
