import { TestBed } from '@angular/core/testing';
import { DiscoverySettings } from './discovery-settings';
import { I18n } from './i18n/i18n';
import { NativeClient } from './native/native-client';

describe('connection feedback', () => {
  it.each(['tmdb', 'my_anime_list', 'metron'])(
    'keeps one safe, translated test status for %s',
    async (provider) => {
      const original = document.documentElement.lang;
      const client = {
        getDiscoveryPreferences: vi.fn().mockResolvedValue(null),
        providerCredentialConfigured: vi.fn().mockResolvedValue(true),
        testProviderCredential: vi.fn(),
        removeProviderCredential: vi
          .fn()
          .mockRejectedValueOnce({ code: 'unavailable' })
          .mockResolvedValueOnce(undefined),
      };
      TestBed.configureTestingModule({ providers: [{ provide: NativeClient, useValue: client }] });
      const fixture = TestBed.createComponent(DiscoverySettings);
      const i18n = TestBed.inject(I18n);
      const initial = i18n.language();
      try {
        i18n.setLanguage('en');
        await fixture.whenStable();
        const card: HTMLElement =
          fixture.nativeElement.querySelectorAll('.credential-card')[
            ['tmdb', 'my_anime_list', 'metron'].indexOf(provider)
          ];
        const test = card.querySelector<HTMLButtonElement>('.connection-action button')!;
        const status = card.querySelector<HTMLElement>('[role=status]')!;
        expect(card.querySelectorAll('[role=status]')).toHaveLength(1);
        expect(status.classList.contains('visually-hidden')).toBe(false);
        let reject!: (e: unknown) => void;
        client.testProviderCredential
          .mockReturnValueOnce(new Promise((_, fail) => (reject = fail)))
          .mockRejectedValueOnce({ code: 'external_unconfigured' })
          .mockRejectedValueOnce(new Error('PRIVATE_FIXTURE'))
          .mockResolvedValueOnce(undefined);
        test.click();
        test.click();
        fixture.detectChanges();
        expect(status.textContent).toContain('Testing connection');
        expect(client.testProviderCredential).toHaveBeenCalledExactlyOnceWith(provider);
        reject({ code: 'unavailable', message: 'PRIVATE_FIXTURE' });
        await Promise.resolve();
        await fixture.whenStable();
        expect(status.textContent).toContain('Could not connect');
        expect(card.innerHTML).not.toContain('PRIVATE_FIXTURE');
        i18n.setLanguage('fr');
        fixture.detectChanges();
        expect(status.textContent).toContain('Connexion impossible');
        test.click();
        await Promise.resolve();
        await fixture.whenStable();
        expect(status.textContent).toContain('Aucun identifiant');
        expect(card.textContent).not.toContain('Configuré');
        test.click();
        await Promise.resolve();
        await fixture.whenStable();
        expect(status.textContent).toContain('Connexion impossible');
        expect(card.textContent).toContain('Non configuré');
        expect(card.innerHTML).not.toContain('PRIVATE_FIXTURE');
        test.click();
        await Promise.resolve();
        await fixture.whenStable();
        expect(status.textContent?.trim()).toBe('Connexion réussie.');
        expect(card.querySelectorAll('[role=alert]')).toHaveLength(0);
        const remove = card.querySelector<HTMLButtonElement>('.credential-remove')!;
        remove.click();
        await Promise.resolve();
        await fixture.whenStable();
        expect(status.textContent?.trim()).toBe('Connexion réussie.');
        expect(card.querySelectorAll('[role=alert]')).toHaveLength(1);
        remove.click();
        await Promise.resolve();
        await fixture.whenStable();
        expect(status.textContent?.trim()).toBe('');
        expect(card.querySelectorAll('[role=alert]')).toHaveLength(0);
      } finally {
        i18n.setLanguage(initial);
        document.documentElement.lang = original;
      }
    },
  );
});
