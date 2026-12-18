import { signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { I18n } from '../i18n/i18n';
import type { Media, PreparedCover, ProfileContext } from '../native/generated/contracts';
import { NativeClient } from '../native/native-client';
import { CatalogClient } from './catalog-client';
import { CoverClient } from './cover-client';
import { CoverEditor } from './cover-editor';

describe('personal cover editor', () => {
  const active = { profile_id: 'profile-a', generation: '1' } satisfies ProfileContext;
  const other = { profile_id: 'profile-b', generation: '2' } satisfies ProfileContext;
  const target = { kind: 'edit_personal', entry_id: 'library-entry-a' } as const;
  const personalCover = { revision: 'previous', width: 64, height: 96 };
  const sharedCover = { revision: 'shared', width: 64, height: 96 };
  const prepared = { token: 'new-cover-token', width: 80, height: 120 };
  const work: Media = {
    id: 'book',
    average_rating_hundredths: null,
    my_tracking: null,
    shared_cover: sharedCover,
    personal_cover: personalCover,
    created_at: '2026-12-01T10:00:00Z',
    in_my_library: true,
    referenced_by_library: true,
    input: {
      title: 'Book',
      original_title: null,
      description: null,
      release_date: null,
      end_date: null,
      release_state: 'COMPLETE',
      genres: [],
      details: { media_type: 'BOOK', authors: [], edition: null, page_count: null, series: null },
    },
  };
  const replacement: Media = {
    ...work,
    personal_cover: { revision: 'replacement', width: 80, height: 120 },
  };

  let fixture: ComponentFixture<CoverEditor>;
  let savedLanguage: string | null;
  const updated = vi.fn<(next: Media) => void>();
  const activeContext = signal<ProfileContext>(active);
  const cover = {
    acquire: vi.fn(),
    prepare: vi.fn(),
    prepareExternal: vi.fn(),
    preview: vi.fn(),
    discard: vi.fn(),
  };
  const catalog = { updatePersonalCover: vi.fn() };

  function button(label: string): HTMLButtonElement {
    const buttons = Array.from(
      fixture.nativeElement.querySelectorAll('button'),
    ) as HTMLButtonElement[];
    const match = buttons.find(
      (element) => (element.getAttribute('aria-label') ?? element.textContent?.trim()) === label,
    );
    if (!match) throw new Error(`Button not found: ${label}`);
    return match;
  }

  function useMenu(label: string): void {
    button('Personal cover options').click();
    fixture.detectChanges();
    button(label).click();
    fixture.detectChanges();
  }

  function deferred<T>(): { promise: Promise<T>; resolve: (value: T) => void } {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>((complete) => {
      resolve = complete;
    });
    return { promise, resolve };
  }

  async function settle(): Promise<void> {
    await fixture.whenStable();
    fixture.detectChanges();
  }

  async function expectImage(revision: string): Promise<void> {
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('img')?.getAttribute('src')).toBe(
        `blob:${revision}`,
      );
    });
  }

  beforeEach(async () => {
    savedLanguage = localStorage.getItem('vault.language');
    localStorage.setItem('vault.language', 'en');
    vi.resetAllMocks();
    activeContext.set(active);
    cover.acquire.mockImplementation((_id: string, _scope: string, ref: { revision: string }) => ({
      ready: Promise.resolve(`blob:${ref.revision}`),
      release: vi.fn(),
    }));
    TestBed.configureTestingModule({
      providers: [
        { provide: NativeClient, useValue: { activeContext } },
        { provide: CatalogClient, useValue: catalog },
        { provide: CoverClient, useValue: cover },
      ],
    });
    fixture = TestBed.createComponent(CoverEditor);
    fixture.componentRef.setInput('target', target);
    fixture.componentRef.setInput('type', 'BOOK');
    fixture.componentRef.setInput('media', work);
    updated.mockImplementation((next) => fixture.componentRef.setInput('media', next));
    fixture.componentInstance.updated.subscribe(updated);
    fixture.detectChanges();
    await settle();
  });

  afterEach(() => {
    if (savedLanguage === null) localStorage.removeItem('vault.language');
    else localStorage.setItem('vault.language', savedLanguage);
  });

  it('defaults to shared and restores an explicit personal choice after replacing a provider image', async () => {
    fixture.componentRef.setInput('target', { kind: 'create_library' });
    fixture.componentRef.setInput('media', null);
    await settle();
    const root = fixture.nativeElement as HTMLElement;
    const [personal, shared] = root.querySelectorAll<HTMLInputElement>('input[type=radio]');
    expect(shared.checked).toBe(true);
    expect(personal.checked).toBe(false);
    personal.click();
    await settle();

    const reference = { provider: 'open_library', namespace: 'work', external_id: 'OL1W' };
    cover.prepareExternal.mockResolvedValue({
      ...prepared,
      provenance: {
        reference,
        credit: 'Open Library',
        rights_policy: 'LicenseRef-Open-Library',
      },
    });
    cover.preview.mockResolvedValue('blob:preview');
    fixture.componentRef.setInput('externalCover', {
      reference,
      media_type: 'BOOK',
      edition_id: null,
      revision: '1',
      preview_token: 'provider-preview',
      destination: { kind: 'library', expected: active },
    });
    await settle();
    expect(shared.checked).toBe(true);
    expect(personal.disabled).toBe(true);
    expect(fixture.componentInstance.libraryCover()?.scope).toBe('shared');
    expect(root.querySelector('figure figcaption')?.textContent?.trim()).toBe('Open Library');

    cover.prepare.mockResolvedValue({ ...prepared, token: 'manual-cover' });
    button('Change cover').click();
    fixture.detectChanges();
    button('Choose a file').click();
    await settle();
    expect(personal.checked).toBe(true);
    expect(personal.disabled).toBe(false);
    expect(fixture.componentInstance.libraryCover()).toEqual({
      token: 'manual-cover',
      scope: 'personal',
    });
  });

  it('closes the form cover options with Escape and returns focus to the trigger', async () => {
    fixture.componentRef.setInput('target', { kind: 'create_catalog' });
    fixture.componentRef.setInput('media', null);
    await settle();
    const trigger = button('Choose cover');
    trigger.click();
    fixture.detectChanges();
    const action = button('Choose a file');
    action.focus();
    action.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(trigger);
  });

  it('saves a prepared image immediately and swaps the stored cover only after success', async () => {
    const save = deferred<Media>();
    cover.prepare.mockResolvedValue(prepared);
    catalog.updatePersonalCover.mockReturnValue(save.promise);
    useMenu('Replace cover');

    await vi.waitFor(() =>
      expect(catalog.updatePersonalCover).toHaveBeenCalledExactlyOnceWith(target.entry_id, active, {
        kind: 'replace',
        token: prepared.token,
      }),
    );
    expect(cover.preview).not.toHaveBeenCalled();
    expect(updated).not.toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('img')?.getAttribute('src')).toBe('blob:previous');
    TestBed.inject(I18n).setLanguage('fr');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="status"]')?.textContent).toContain(
      'Préparation ou enregistrement de la couverture',
    );
    save.resolve(replacement);
    await settle();

    expect(updated).toHaveBeenCalledExactlyOnceWith(replacement);
    expect(catalog.updatePersonalCover).toHaveBeenCalledTimes(1);
    await expectImage('replacement');
    expect(fixture.nativeElement.querySelector('[role="alert"]')).toBeNull();
  });

  it('blocks another operation while a write is in flight', async () => {
    const save = deferred<Media>();
    cover.prepare.mockResolvedValue(prepared);
    catalog.updatePersonalCover.mockReturnValue(save.promise);
    useMenu('Replace cover');

    await vi.waitFor(() => expect(catalog.updatePersonalCover).toHaveBeenCalledOnce());
    const trigger = button('Personal cover options');
    trigger.click();
    fixture.detectChanges();

    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(trigger.getAttribute('aria-disabled')).toBe('true');
    expect(cover.prepare).toHaveBeenCalledOnce();
    expect(catalog.updatePersonalCover).toHaveBeenCalledOnce();
    save.resolve(replacement);
    await expectImage('replacement');
  });

  it('leaves the previous cover untouched when the chooser is cancelled', async () => {
    cover.prepare.mockResolvedValue(null);
    useMenu('Replace cover');
    await settle();

    expect(catalog.updatePersonalCover).not.toHaveBeenCalled();
    expect(updated).not.toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('img')?.getAttribute('src')).toBe('blob:previous');
  });

  it('displays validation failures without sending a mutation', async () => {
    cover.prepare.mockRejectedValue({ code: 'cover_invalid_image' });
    useMenu('Replace cover');
    await settle();

    expect(catalog.updatePersonalCover).not.toHaveBeenCalled();
    expect(updated).not.toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('[role="alert"]')?.textContent).toContain('JPEG');
    expect(fixture.nativeElement.querySelector('img')?.getAttribute('src')).toBe('blob:previous');

    TestBed.inject(I18n).setLanguage('fr');
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[role="alert"]')?.textContent).toContain(
      'Impossible de préparer ce fichier comme couverture JPEG, PNG ou WebP.',
    );
    expect(fixture.nativeElement.querySelector('img')?.getAttribute('src')).toBe('blob:previous');
    expect(cover.prepare).toHaveBeenCalledOnce();
  });

  it('preserves the previous cover and releases the token when saving fails', async () => {
    cover.prepare.mockResolvedValue(prepared);
    catalog.updatePersonalCover.mockRejectedValue({ code: 'database_error' });
    useMenu('Replace cover');
    await settle();

    expect(cover.discard).toHaveBeenCalledWith(prepared.token);
    expect(updated).not.toHaveBeenCalled();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('[role="alert"]')?.textContent).toContain(
        'saved cover was preserved',
      );
    });
    expect(fixture.nativeElement.querySelector('img')?.getAttribute('src')).toBe('blob:previous');
  });

  it('does not send a mutation when the file chooser returns for an obsolete profile', async () => {
    const selection = deferred<PreparedCover>();
    cover.prepare.mockReturnValue(selection.promise);
    useMenu('Replace cover');

    activeContext.set(other);
    selection.resolve(prepared);
    await settle();

    expect(catalog.updatePersonalCover).not.toHaveBeenCalled();
    expect(cover.discard).toHaveBeenCalledWith(prepared.token);
    expect(updated).not.toHaveBeenCalled();
  });

  it('ignores a write result after a profile change', async () => {
    const save = deferred<Media>();
    cover.prepare.mockResolvedValue(prepared);
    catalog.updatePersonalCover.mockReturnValue(save.promise);
    useMenu('Replace cover');

    await vi.waitFor(() => expect(catalog.updatePersonalCover).toHaveBeenCalledOnce());
    activeContext.set(other);
    fixture.detectChanges();
    save.resolve(replacement);
    await settle();

    expect(updated).not.toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('[role="alert"]')).toBeNull();
  });

  it('removes the personal cover immediately and exposes the stored shared image', async () => {
    const removed = { ...work, personal_cover: null };
    catalog.updatePersonalCover.mockResolvedValue(removed);
    useMenu('Remove cover');
    await settle();

    expect(cover.prepare).not.toHaveBeenCalled();
    expect(catalog.updatePersonalCover).toHaveBeenCalledExactlyOnceWith(target.entry_id, active, {
      kind: 'remove',
    });
    expect(updated).toHaveBeenCalledExactlyOnceWith(removed);
    await expectImage('shared');
  });
});
