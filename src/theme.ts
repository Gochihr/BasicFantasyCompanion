import { createStore } from './lib/store';

export const themeStore = createStore<'dark' | 'light'>('theme', 'dark');

themeStore.subscribe((t) => {
  document.documentElement.dataset.theme = t;
});
themeStore.ready.then(() => {
  document.documentElement.dataset.theme = themeStore.get();
});
