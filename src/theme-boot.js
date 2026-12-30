// Loaded before first paint so a pinned theme never flashes; inline scripts are blocked in extension pages.
(() => {
  const meta = document.querySelector('meta[name="color-scheme"]');
  try {
    const stored = localStorage.getItem('color-scheme');
    if (stored === 'light' || stored === 'dark') meta.content = stored;
  } catch {}
  addEventListener('storage', e => {
    if (e.key === 'color-scheme') meta.content = e.newValue || 'light dark';
  });
})();
