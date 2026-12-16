import { TestBed } from '@angular/core/testing';
import { I18n } from '../i18n/i18n';
import { discoveryFeedback } from './external-feedback';

describe('external feedback localization', () => {
  let savedLanguage: string | null;
  beforeEach(() => {
    savedLanguage = localStorage.getItem('vault.language');
    localStorage.setItem('vault.language', 'en');
  });
  afterEach(() => {
    if (savedLanguage === null) localStorage.removeItem('vault.language');
    else localStorage.setItem('vault.language', savedLanguage);
  });

  it('uses the language at render time and formats the plural without exposing payload details', () => {
    const feedback = discoveryFeedback(
      {
        code: 'external_network',
        category: 'rate_limited',
        retry_after_ms: 1000,
        detail: '/private',
      },
      'TVmaze',
    )!;
    const i18n = TestBed.inject(I18n);
    expect(feedback(i18n)).toBe('TVmaze has limited requests. Try again in 1 second.');

    i18n.setLanguage('fr');

    expect(feedback(i18n)).toBe('TVmaze limite le nombre de requêtes. Réessayez dans 1 seconde.');
    expect(discoveryFeedback(new Error('/private'))).toBeNull();
    expect(discoveryFeedback({ code: 'unknown', detail: '/private' })).toBeNull();
  });
});
