(() => {
  const root = document.documentElement;
  try {
    const theme = localStorage.getItem(root.dataset.themeStorage);
    if (theme === 'light' || theme === 'dark') root.dataset.theme = theme;
    const palette = localStorage.getItem(root.dataset.paletteStorage);
    if (palette) root.dataset.palette = palette;
  } catch {
    // The styles follow the system when storage is unavailable.
  }
})();
