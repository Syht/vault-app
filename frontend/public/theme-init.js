(() => {
  const root = document.documentElement;
  try {
    const theme = localStorage.getItem(root.dataset.themeStorage);
    if (theme === 'light' || theme === 'dark') root.dataset.theme = theme;
  } catch {
    // The styles follow the system when storage is unavailable.
  }
})();
