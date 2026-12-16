if (/^fr(?:-|$)/i.test(navigator.language)) {
  document.documentElement.lang = 'fr';
  for (const element of document.querySelectorAll('[data-french]')) {
    element.textContent = element.dataset.french;
  }
}
