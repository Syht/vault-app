import { computed } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { I18n } from './i18n';
import type { Message, MessageArguments } from './message-types';
import { type EnglishMessage, messages, renderMessage } from './messages';

function placeholders(message: Message): string[] {
  const forms = typeof message === 'string' ? [message] : Object.values(message);
  return forms.map((form) =>
    [...new Set(Array.from(form.matchAll(/\{[a-zA-Z][a-zA-Z0-9]*\}/g), ([name]) => name))]
      .sort()
      .join(' '),
  );
}

describe('embedded message catalogs', () => {
  it('uses the same keys, plural forms and placeholders in both languages', () => {
    expect(Object.keys(messages.fr).sort()).toEqual(Object.keys(messages.en).sort());
    for (const key of Object.keys(messages.en) as (keyof typeof messages.en)[]) {
      expect(placeholders(messages.fr[key]), key).toEqual(placeholders(messages.en[key]));
    }
  });

  it('types the arguments of parameterized, plural and plain messages', () => {
    expectTypeOf<MessageArguments<EnglishMessage<'profile.actions'>>>().toEqualTypeOf<
      [parameters: { name: string }]
    >();
    expectTypeOf<MessageArguments<EnglishMessage<'profile.welcome'>>>().toEqualTypeOf<[]>();
    expectTypeOf<
      MessageArguments<{ one: '{count} item'; other: '{count} items for {name}' }>
    >().toEqualTypeOf<[parameters: { count: number; name: string }]>();
  });

  it('formats a count with the active language and chooses a complete plural message', () => {
    const english = { one: '{count} item for {name}', other: '{count} items for {name}' };
    const french = { one: '{count} élément pour {name}', other: '{count} éléments pour {name}' };
    expect(
      renderMessage(
        english,
        { count: 1, name: 'Ada' },
        new Intl.PluralRules('en'),
        new Intl.NumberFormat('en'),
      ),
    ).toBe('1 item for Ada');
    expect(
      renderMessage(
        english,
        { count: 1500, name: 'Ada' },
        new Intl.PluralRules('en'),
        new Intl.NumberFormat('en'),
      ),
    ).toBe('1,500 items for Ada');
    expect(
      renderMessage(
        french,
        { count: 0, name: 'Ada' },
        new Intl.PluralRules('fr'),
        new Intl.NumberFormat('fr'),
      ),
    ).toBe('0 élément pour Ada');
  });
});

describe('installation language', () => {
  const storageKey = 'vault.language';
  let originalLanguage: string;
  let originalChoice: string | null;

  beforeEach(() => {
    originalLanguage = document.documentElement.lang;
    originalChoice = window.localStorage.getItem(storageKey);
    window.localStorage.removeItem(storageKey);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    document.documentElement.lang = originalLanguage;
    if (originalChoice === null) window.localStorage.removeItem(storageKey);
    else window.localStorage.setItem(storageKey, originalChoice);
  });

  it.each([
    ['fr-CA', 'fr'],
    ['en-GB', 'en'],
    ['de-DE', 'en'],
  ])('selects %s as %s from the system when there is no explicit choice', (system, expected) => {
    vi.spyOn(window.navigator, 'language', 'get').mockReturnValue(system);
    const i18n = TestBed.inject(I18n);
    expect(i18n.language()).toBe(expected);
    expect(document.documentElement.lang).toBe(expected);
    expect(window.localStorage.getItem(storageKey)).toBeNull();
  });

  it('ignores a saved language outside the supported set', () => {
    vi.spyOn(window.navigator, 'language', 'get').mockReturnValue('fr-FR');
    window.localStorage.setItem(storageKey, 'de');
    expect(TestBed.inject(I18n).language()).toBe('fr');
  });

  it('persists an explicit choice and recomputes already displayed messages', () => {
    vi.spyOn(window.navigator, 'language', 'get').mockReturnValue('en-US');
    const i18n = TestBed.inject(I18n);
    const label = computed(() => i18n.t('profile.actions', { name: 'Ada {name}' }));
    expect(label()).toBe('Actions for Ada {name}');

    i18n.setLanguage('fr');
    expect(label()).toBe('Actions pour Ada {name}');
    expect(document.documentElement.lang).toBe('fr');
    expect(window.localStorage.getItem(storageKey)).toBe('fr');

    TestBed.resetTestingModule();
    expect(TestBed.inject(I18n).language()).toBe('fr');
  });

  it('selects and changes language for the session even when storage is denied', () => {
    vi.spyOn(window.navigator, 'language', 'get').mockReturnValue('fr-FR');
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new DOMException('Storage blocked', 'SecurityError');
    });
    const i18n = TestBed.inject(I18n);
    expect(i18n.t('settings.general')).toBe('Général');
    i18n.setLanguage('en');
    expect(i18n.t('settings.general')).toBe('General');
    expect(document.documentElement.lang).toBe('en');
  });
  it('localizes catalog action and selection labels', () => {
    const i18n = TestBed.inject(I18n);
    i18n.setLanguage('fr');
    expect(i18n.t('catalog.selectedCount', { count: 0 })).toBe('0 sélectionné');
    expect(i18n.t('catalog.selectedCount', { count: 2 })).toBe('2 sélectionnés');
    expect(i18n.t('catalog.providerReferencesToLink', { provider: 'Open Library' })).toBe(
      'Références Open Library à associer',
    );
    expect(i18n.t('catalog.addAction')).toBe('Ajouter');
    i18n.setLanguage('en');
    expect(i18n.t('catalog.selectedCount', { count: 2 })).toBe('2 selected');
    expect(i18n.t('catalog.addAction')).toBe('Add');
  });
});
