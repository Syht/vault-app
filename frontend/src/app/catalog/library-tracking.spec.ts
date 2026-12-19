import { TestBed } from '@angular/core/testing';
import { I18n } from '../i18n/i18n';
import type { Tracking } from '../native/generated/contracts';
import { LibraryTracking } from './library-tracking';
import { StarRating } from './star-rating';

function deferredSave() {
  let resolve!: (value: boolean) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<boolean>((onResolve, onReject) => {
    resolve = onResolve;
    reject = onReject;
  });
  return { promise, resolve, reject };
}

describe('personal tracking controls', () => {
  let savedLanguage: string | null;

  beforeEach(() => {
    savedLanguage = localStorage.getItem('vault.language');
    localStorage.setItem('vault.language', 'en');
  });

  afterEach(() => {
    if (savedLanguage === null) localStorage.removeItem('vault.language');
    else localStorage.setItem('vault.language', savedLanguage);
  });
  const entry: Tracking = {
    entry_id: 'entry',
    status: 'IN_PROGRESS',
    progress: { kind: 'episode', season: 2, episode: 12 },
    rating_half_points: 17,
    personal_comment: null,
  };

  it('commits a drag once and discards a canceled gesture', () => {
    const fixture = TestBed.createComponent(StarRating);
    fixture.componentRef.setInput('rating', 17);
    const rated = vi.fn();
    fixture.componentInstance.rated.subscribe(rated);
    fixture.detectChanges();
    const slider = fixture.nativeElement.querySelector('[role=slider]') as HTMLElement;
    slider.setPointerCapture = vi.fn();
    slider.hasPointerCapture = vi.fn(() => true);
    slider.releasePointerCapture = vi.fn();
    vi.spyOn(slider, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 200, 44));
    const pointer = (type: string, x: number) =>
      slider.dispatchEvent(
        new PointerEvent(type, {
          pointerId: 1,
          isPrimary: true,
          clientX: x,
          button: 0,
          pointerType: 'touch',
        }),
      );
    pointer('pointerdown', 80);
    pointer('pointermove', 163);
    expect(rated).not.toHaveBeenCalled();
    pointer('pointerup', 163);
    expect(rated).toHaveBeenCalledExactlyOnceWith(17);
    pointer('pointerdown', 40);
    pointer('pointercancel', 40);
    pointer('pointerup', 80);
    expect(rated).toHaveBeenCalledTimes(1);
    slider.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    expect(rated).toHaveBeenLastCalledWith(18);
  });

  it('localizes contextual statuses and accessible ratings without resetting a draft', () => {
    const fixture = TestBed.createComponent(LibraryTracking);
    const save = vi.fn().mockResolvedValue(true);
    fixture.componentRef.setInput('tracking', { ...entry, status: 'TO_CONSUME' });
    fixture.componentRef.setInput('mediaType', 'SERIES');
    fixture.componentRef.setInput('save', save);
    fixture.detectChanges();
    const view = fixture.nativeElement as HTMLElement;
    const select = view.querySelector<HTMLSelectElement>('#tracking-status')!;
    const season = view.querySelector<HTMLInputElement>('#tracking-season')!;
    const slider = view.querySelector('[role=slider]')!;
    expect(select.selectedOptions[0].textContent).toContain('Plan to watch');
    expect(slider.getAttribute('aria-valuetext')).toBe('8.5 out of 10');
    season.value = '';
    season.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    TestBed.inject(I18n).setLanguage('fr');
    fixture.detectChanges();

    expect(select.value).toBe('TO_CONSUME');
    expect(select.selectedOptions[0].textContent).toContain('À voir');
    expect(slider.getAttribute('aria-valuetext')).toBe('8,5 sur 10');
    expect(slider.getAttribute('aria-valuenow')).toBe('8.5');
    expect(season.value).toBe('');
    expect(save).not.toHaveBeenCalled();
  });

  it('auto-saves a complete pair and clears progress independently', async () => {
    const fixture = TestBed.createComponent(LibraryTracking);
    const save = vi.fn().mockResolvedValue(true);
    fixture.componentRef.setInput('tracking', entry);
    fixture.componentRef.setInput('mediaType', 'SERIES');
    fixture.componentRef.setInput('save', save);
    fixture.detectChanges();
    const view = fixture.nativeElement as HTMLElement;
    view.querySelector<HTMLButtonElement>('[aria-label="Increase episode"]')!.click();
    fixture.detectChanges();
    expect(view.querySelector<HTMLInputElement>('#tracking-season')!.value).toBe('2');
    expect(view.querySelector<HTMLInputElement>('#tracking-episode')!.value).toBe('13');
    const click = (label: string) =>
      [...view.querySelectorAll('button')]
        .find((button) => button.textContent.trim() === label)!
        .click();
    await fixture.whenStable();
    expect(save).toHaveBeenCalledExactlyOnceWith('entry', {
      kind: 'progress',
      progress: { kind: 'episode', season: 2, episode: 13 },
    });
    fixture.detectChanges();
    click('Clear progress');
    await fixture.whenStable();
    expect(save).toHaveBeenLastCalledWith('entry', { kind: 'progress', progress: null });
    fixture.detectChanges();
    click('Clear rating');
    await fixture.whenStable();
    expect(save).toHaveBeenLastCalledWith('entry', { kind: 'rating', rating_half_points: null });
    expect(view.querySelector<HTMLSelectElement>('#tracking-status')!.value).toBe('IN_PROGRESS');
  });

  it('orders rapid steps and keeps a manual draft when an earlier write finishes', async () => {
    let finish!: (ok: boolean) => void;
    const save = vi
      .fn()
      .mockImplementationOnce(() => new Promise<boolean>((resolve) => (finish = resolve)))
      .mockResolvedValue(true);
    const fixture = TestBed.createComponent(LibraryTracking);
    fixture.componentRef.setInput('tracking', entry);
    fixture.componentRef.setInput('mediaType', 'SERIES');
    fixture.componentRef.setInput('save', save);
    fixture.detectChanges();
    const view = fixture.nativeElement as HTMLElement;
    const plus = view.querySelector<HTMLButtonElement>('[aria-label="Increase episode"]')!;
    plus.click();
    await Promise.resolve();
    plus.click();
    fixture.detectChanges();
    const episode = view.querySelector<HTMLInputElement>('#tracking-episode')!;
    expect(episode.value).toBe('14');
    expect(save).toHaveBeenCalledExactlyOnceWith('entry', {
      kind: 'progress',
      progress: { kind: 'episode', season: 2, episode: 13 },
    });
    episode.value = '21';
    episode.dispatchEvent(new Event('input'));
    fixture.componentRef.setInput('tracking', {
      ...entry,
      progress: { kind: 'episode', season: 2, episode: 13 },
    });
    finish(true);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(save).toHaveBeenLastCalledWith('entry', {
      kind: 'progress',
      progress: { kind: 'episode', season: 2, episode: 14 },
    });
    expect(episode.value).toBe('21');
  });

  it('initializes a missing complementary field and retries a failed write', async () => {
    const fixture = TestBed.createComponent(LibraryTracking);
    const save = vi.fn().mockRejectedValueOnce(new Error('Busy')).mockResolvedValue(true);
    fixture.componentRef.setInput('tracking', { ...entry, progress: null });
    fixture.componentRef.setInput('mediaType', 'SERIES');
    fixture.componentRef.setInput('save', save);
    fixture.detectChanges();
    const view = fixture.nativeElement as HTMLElement;
    view.querySelector<HTMLButtonElement>('[aria-label="Increase season"]')!.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(save).toHaveBeenCalledExactlyOnceWith('entry', {
      kind: 'progress',
      progress: { kind: 'episode', season: 1, episode: 1 },
    });
    expect(view.querySelector('[role=alert]')?.textContent).toContain('Could not save');
    expect(view.querySelector<HTMLInputElement>('#tracking-episode')!.value).toBe('1');
    expect(await fixture.componentInstance.flushProgress()).toBe(true);
    expect(save).toHaveBeenCalledTimes(2);
  });

  it('flushes a valid manual draft before leaving, without writing twice', async () => {
    const fixture = TestBed.createComponent(LibraryTracking);
    const save = vi.fn().mockResolvedValue(true);
    fixture.componentRef.setInput('tracking', { ...entry, progress: null });
    fixture.componentRef.setInput('mediaType', 'SERIES');
    fixture.componentRef.setInput('save', save);
    fixture.detectChanges();
    const season = fixture.nativeElement.querySelector('#tracking-season') as HTMLInputElement;
    season.value = '3';
    season.dispatchEvent(new Event('input'));
    const leaving = fixture.componentInstance.flushBeforeLeaving();
    const blur = fixture.componentInstance.flushProgress();
    expect(await leaving).toBe(true);
    expect(await blur).toBe(true);
    expect(save).toHaveBeenCalledExactlyOnceWith('entry', {
      kind: 'progress',
      progress: { kind: 'episode', season: 3, episode: 1 },
    });
  });

  it('flushes a newer draft entered while navigation awaits an earlier write', async () => {
    let finish!: (ok: boolean) => void;
    const save = vi
      .fn()
      .mockImplementationOnce(() => new Promise<boolean>((resolve) => (finish = resolve)))
      .mockResolvedValue(true);
    const fixture = TestBed.createComponent(LibraryTracking);
    fixture.componentRef.setInput('tracking', entry);
    fixture.componentRef.setInput('mediaType', 'SERIES');
    fixture.componentRef.setInput('save', save);
    fixture.detectChanges();
    const episode = fixture.nativeElement.querySelector('#tracking-episode') as HTMLInputElement;
    const edit = (value: string) => {
      episode.value = value;
      episode.dispatchEvent(new Event('input'));
    };
    edit('13');
    const leaving = fixture.componentInstance.flushBeforeLeaving();
    await Promise.resolve();
    edit('14');
    finish(true);
    expect(await leaving).toBe(true);
    expect(save.mock.calls.map(([, change]) => change.progress.episode)).toEqual([13, 14]);
  });

  it('cancels a delayed edit when clearing progress', async () => {
    vi.useFakeTimers();
    try {
      const fixture = TestBed.createComponent(LibraryTracking);
      const save = vi.fn().mockResolvedValue(true);
      fixture.componentRef.setInput('tracking', entry);
      fixture.componentRef.setInput('mediaType', 'SERIES');
      fixture.componentRef.setInput('save', save);
      fixture.detectChanges();
      const view = fixture.nativeElement as HTMLElement;
      const episode = view.querySelector<HTMLInputElement>('#tracking-episode')!;
      episode.value = '13';
      episode.dispatchEvent(new Event('input'));
      [...view.querySelectorAll('button')]
        .find((button) => button.textContent.trim() === 'Clear progress')!
        .click();
      await vi.advanceTimersByTimeAsync(600);
      expect(save).toHaveBeenCalledExactlyOnceWith('entry', { kind: 'progress', progress: null });
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not announce success for a failed step queued behind a successful one', async () => {
    const save = vi.fn().mockResolvedValueOnce(true).mockRejectedValueOnce(new Error('Busy'));
    const fixture = TestBed.createComponent(LibraryTracking);
    fixture.componentRef.setInput('tracking', entry);
    fixture.componentRef.setInput('mediaType', 'SERIES');
    fixture.componentRef.setInput('save', save);
    fixture.detectChanges();
    const view = fixture.nativeElement as HTMLElement;
    const plus = view.querySelector<HTMLButtonElement>('[aria-label="Increase episode"]')!;
    plus.click();
    plus.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(view.querySelector('[role=status]')?.textContent?.trim()).toBe('');
    expect(view.querySelector('[role=alert]')?.textContent).toContain('Could not save');
    expect(view.querySelector<HTMLInputElement>('#tracking-episode')?.value).toBe('14');
  });

  it.each(['success', 'failure'])(
    'keeps a reopened comment editor after an earlier %s',
    async (outcome) => {
      const fixture = TestBed.createComponent(LibraryTracking);
      const saved = deferredSave();
      const save = vi.fn(() => saved.promise);
      fixture.componentRef.setInput('tracking', { ...entry, personal_comment: 'Original' });
      fixture.componentRef.setInput('mediaType', 'SERIES');
      fixture.componentRef.setInput('save', save);
      fixture.detectChanges();

      const root = fixture.nativeElement as HTMLElement;
      const dialog = root.querySelector('dialog')!;
      dialog.showModal = () => dialog.setAttribute('open', '');
      dialog.close = () => dialog.removeAttribute('open');
      const edit = () =>
        root.querySelector<HTMLButtonElement>('[aria-label="Edit comment"]')!.click();
      const field = dialog.querySelector('textarea')!;
      const type = (value: string) => {
        field.value = value;
        field.dispatchEvent(new Event('input'));
        fixture.detectChanges();
      };

      edit();
      type('First draft');
      dialog.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
      await Promise.resolve();
      expect(save).toHaveBeenCalledExactlyOnceWith('entry', {
        kind: 'comment',
        personal_comment: 'First draft',
      });

      fixture.componentRef.setInput('tracking', { ...entry, entry_id: 'other' });
      fixture.detectChanges();
      expect(dialog.open).toBe(false);
      fixture.componentRef.setInput('tracking', { ...entry, personal_comment: 'Original' });
      fixture.detectChanges();
      edit();
      type('New draft');
      if (outcome === 'success') saved.resolve(true);
      else saved.reject(new Error('Earlier save failed'));
      await fixture.whenStable();
      fixture.detectChanges();

      expect(dialog.open).toBe(true);
      expect(field.value).toBe('New draft');
      expect(dialog.querySelector('[role=alert]')).toBeNull();
      expect(root.querySelector('[role=status]')?.textContent?.trim()).toBe('');
    },
  );

  it('discards a queued comment when its editor is replaced', async () => {
    const fixture = TestBed.createComponent(LibraryTracking);
    const status = deferredSave();
    const save = vi.fn(() => status.promise);
    fixture.componentRef.setInput('tracking', entry);
    fixture.componentRef.setInput('mediaType', 'SERIES');
    fixture.componentRef.setInput('save', save);
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    const select = root.querySelector('select')!;
    select.value = 'FINISHED';
    select.dispatchEvent(new Event('change'));
    await Promise.resolve();
    expect(save).toHaveBeenCalledTimes(1);

    const dialog = root.querySelector('dialog')!;
    dialog.showModal = () => dialog.setAttribute('open', '');
    dialog.close = () => dialog.removeAttribute('open');
    root.querySelector<HTMLButtonElement>('[aria-label="Add a comment"]')!.click();
    const field = dialog.querySelector('textarea')!;
    field.value = 'Queued draft';
    field.dispatchEvent(new Event('input'));
    dialog.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    fixture.componentRef.setInput('tracking', { ...entry, entry_id: 'other' });
    fixture.detectChanges();
    fixture.componentRef.setInput('tracking', entry);
    fixture.detectChanges();

    status.resolve(true);
    await fixture.whenStable();
    expect(save).toHaveBeenCalledTimes(1);
  });
});
