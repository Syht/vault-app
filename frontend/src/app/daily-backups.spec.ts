import { I18n } from './i18n/i18n';
import { TestBed } from '@angular/core/testing';
import { DailyBackups } from './daily-backups';
import type { DailyReport } from './native/generated/contracts';
import { PortableImport } from './portable-import';

const api = vi.fn();
const preferences = { enabled: true, retention: 1 };
const daily = { id: 'a', kind: 'daily' as const, bytes: 400, modified_ms: 1000 };
function report(revision: number, changes: Partial<DailyReport> = {}): DailyReport {
  return {
    revision,
    coverage: 'unchecked',
    protection_uncertain: false,
    preferences,
    backups: [daily],
    excess: 0,
    cleanup: 'satisfied',
    confirmation_required: false,
    files_changed: false,
    publication: 'idle',
    setting: 'unchanged',
    ...changes,
  };
}
describe('daily cleanup', () => {
  let service: DailyBackups;
  let priorLanguage: string;
  afterEach(() => {
    document.documentElement.lang = priorLanguage;
    vi.unstubAllGlobals();
  });
  beforeEach(() => {
    priorLanguage = document.documentElement.lang;
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: vi.fn() });
    api.mockReset();
    vi.stubGlobal('__TAURI_INTERNALS__', { invoke: api });
    service = TestBed.inject(DailyBackups);
  });
  const safety = { ...daily, kind: 'safety' as const, id: 'safety' };
  const twin = { ...safety, id: 'twin' };
  async function deletionList() {
    api.mockResolvedValueOnce(report(1, { backups: [daily, safety, twin] }));
    const fixture = TestBed.createComponent(PortableImport);
    fixture.componentRef.setInput('mode', 'settings');
    fixture.detectChanges();
    await vi.waitFor(() => expect(service.report()?.revision).toBe(1));
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    const actions = () => root.querySelectorAll<HTMLButtonElement>('.delete-action');
    const cancel = () => root.querySelector<HTMLButtonElement>('.backup-list .secondary')!;
    const confirm = () => root.querySelector<HTMLButtonElement>('.backup-list .destructive')!;
    return { fixture, root, actions, cancel, confirm };
  }

  it('identifies similar backups, changes targets and restores focus on Escape', async () => {
    const { fixture, root, actions, cancel } = await deletionList();
    actions()[0].click();
    await fixture.whenStable();
    expect(document.activeElement).toBe(cancel());
    actions()[2].click();
    await fixture.whenStable();
    const prompt = root.querySelectorAll('li')[2].querySelector('[role=group]')!;
    expect(prompt.textContent).toContain('twin');
    expect(prompt.textContent).toContain('70');
    expect(prompt.textContent).toMatch(/safety/i);
    cancel().dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    );
    await fixture.whenStable();
    expect(cancel()).toBeNull();
    expect(document.activeElement).toBe(actions()[2]);
    expect(api).toHaveBeenCalledOnce();
  });

  it.each(['missing', 'changed', 'ambiguous', 'stale'])(
    'invalidates a %s backup decision before dispatch',
    async (mode) => {
      const { fixture, actions, confirm } = await deletionList();
      actions()[1].click();
      await fixture.whenStable();
      const button = confirm();
      expect(button).toBeTruthy();
      if (mode === 'stale') service.stale.set(true);
      else {
        api.mockResolvedValueOnce(
          report(2, {
            backups:
              mode === 'missing'
                ? [daily]
                : mode === 'changed'
                  ? [{ ...safety, bytes: 500 }]
                  : [safety, { ...safety, modified_ms: 3000 }],
          }),
        );
        await service.refresh();
      }
      button.click();
      await fixture.whenStable();
      expect(confirm()).toBeNull();
      expect(api.mock.calls.flat()).not.toContain('delete_local_backup');
    },
  );

  it('keeps the confirmed backup identity through reorder and a delayed double activation', async () => {
    const { fixture, actions, confirm } = await deletionList();
    actions()[1].click();
    await fixture.whenStable();
    api.mockResolvedValueOnce(report(2, { backups: [twin, daily, { ...safety }] }));
    await service.refresh();
    await fixture.whenStable();
    let finish!: () => void;
    api
      .mockReturnValueOnce(new Promise<void>((resolve) => (finish = resolve)))
      .mockResolvedValueOnce(report(4, { backups: [twin, daily] }));
    const button = confirm();
    button.click();
    button.click();
    await fixture.whenStable();
    expect(api.mock.calls[2].slice(0, 2)).toEqual([
      'delete_local_backup',
      { id: safety.id, kind: 'safety', confirmed: true },
    ]);
    expect(api).toHaveBeenCalledTimes(3);
    finish();
    await vi.waitFor(() => expect(service.report()?.revision).toBe(4));
    await fixture.whenStable();
    expect(confirm()).toBeNull();
    expect(document.activeElement).toBe(actions()[1]);
    expect(api.mock.calls.map(([n]) => n)).toEqual([
      'daily_backup_status',
      'daily_backup_status',
      'delete_local_backup',
      'daily_backup_status',
    ]);
  });

  it.each([true, false])(
    'retires a deletion after a busy readback (lost reply %s)',
    async (lost) => {
      const { fixture, actions, confirm, root } = await deletionList();
      actions()[0].click();
      await fixture.whenStable();
      if (lost) api.mockRejectedValueOnce(null);
      else api.mockResolvedValueOnce(undefined);
      api.mockRejectedValueOnce({ code: 'busy' });
      confirm().click();
      await vi.waitFor(() => expect(api).toHaveBeenCalledTimes(3));
      await fixture.whenStable();
      expect(confirm()).toBeNull();
      expect(actions()[0].disabled).toBe(true);
      if (lost) expect(root.querySelector('[role=alert]')?.textContent).toContain('confirmed');
      api.mockResolvedValueOnce(report(4, { backups: [safety] }));
      await service.refresh();
      await fixture.whenStable();
      expect(actions()[0].disabled).toBe(false);
      expect(api.mock.calls.filter(([name]) => name === 'delete_local_backup')).toHaveLength(1);
    },
  );

  it.each([false, true])(
    'keeps an uncertain deletion visible after reopening, even if the list changed (%s)',
    async (applied) => {
      const { fixture, actions, confirm } = await deletionList();
      actions()[0].click();
      await fixture.whenStable();
      let reject!: (error: Error) => void;
      api.mockReturnValueOnce(new Promise<void>((_, fail) => (reject = fail)));
      confirm().click();
      fixture.destroy();
      api.mockResolvedValueOnce(report(2));
      const next = TestBed.createComponent(PortableImport);
      next.componentRef.setInput('mode', 'settings');
      next.detectChanges();
      await vi.waitFor(() => expect(service.report()?.revision).toBe(2));
      await next.whenStable();
      expect(next.nativeElement.querySelector('.delete-action').disabled).toBe(true);
      api.mockResolvedValueOnce(report(3, { backups: applied ? [] : [daily] }));
      reject(new Error('lost'));
      await vi.waitFor(() => expect(service.deleting()).toBe(false));
      await next.whenStable();
      const alerts = next.nativeElement.querySelectorAll('[role=alert]');
      expect(alerts).toHaveLength(1);
      expect(alerts[0].textContent).toContain('could not be confirmed');
      expect(next.nativeElement.querySelectorAll('.delete-action')).toHaveLength(applied ? 0 : 1);
      expect(api.mock.calls.map(([cmd]) => cmd)).toEqual([
        'daily_backup_status',
        'delete_local_backup',
        'daily_backup_status',
        'daily_backup_status',
      ]);
    },
  );

  it('protects another settings instance during a delayed deletion and invalidates ambiguous rows', async () => {
    const { fixture, actions, confirm, root } = await deletionList();
    actions()[0].click();
    await fixture.whenStable();
    let finish!: () => void;
    api.mockReturnValueOnce(new Promise<void>((resolve) => (finish = resolve)));
    confirm().click();
    api.mockResolvedValueOnce(report(2, { backups: [daily, { ...daily, modified_ms: 1500 }] }));
    await service.refresh();
    await fixture.whenStable();
    expect(root.querySelectorAll('#delete-backup-question')).toHaveLength(0);
    fixture.destroy();
    api.mockResolvedValueOnce(report(3));
    const next = TestBed.createComponent(PortableImport);
    next.componentRef.setInput('mode', 'settings');
    next.detectChanges();
    await vi.waitFor(() => expect(service.report()?.revision).toBe(3));
    await next.whenStable();
    expect(next.nativeElement.querySelector('.delete-action').disabled).toBe(true);
    api.mockResolvedValueOnce(report(4, { backups: [safety] }));
    finish();
    await vi.waitFor(() => expect(service.deleting()).toBe(false));
    await next.whenStable();
    expect(next.nativeElement.querySelector('.delete-action').disabled).toBe(false);
    expect(api.mock.calls.filter(([name]) => name === 'delete_local_backup')).toHaveLength(1);
  });

  it('keeps a late refusal when another report removes the target', async () => {
    const { fixture, actions, confirm, root } = await deletionList();
    actions()[0].click();
    await fixture.whenStable();
    let refuse!: () => void;
    api.mockReturnValueOnce(new Promise((_, reject) => (refuse = () => reject({ code: 'busy' }))));
    confirm().click();
    api.mockResolvedValueOnce(report(3, { backups: [twin] }));
    await service.refresh();
    refuse();
    await vi.waitFor(() => expect(fixture.componentInstance['busy']()).toBe(false));
    await fixture.whenStable();
    expect(confirm()).toBeNull();
    expect(root.querySelectorAll('[role=alert]')).toHaveLength(1);
    expect(document.activeElement).toBe(root.querySelector('[role=alert]'));
  });

  it('keeps a refused deletion local and allows safe cancellation', async () => {
    const { fixture, root, actions, cancel, confirm } = await deletionList();
    actions()[0].click();
    await fixture.whenStable();
    api.mockRejectedValueOnce({ code: 'busy' });
    confirm().click();
    await vi.waitFor(() => expect(fixture.componentInstance['busy']()).toBe(false));
    await fixture.whenStable();
    expect(root.querySelectorAll('[role=alert]')).toHaveLength(1);
    expect(root.querySelector('.backup-list [role=alert]')?.textContent).toContain('Vault is busy');
    expect(document.activeElement).toBe(cancel());
    cancel().click();
    await fixture.whenStable();
    expect(document.activeElement).toBe(actions()[0]);
    expect(root.querySelector('[role=alert]')).toBeNull();
  });

  it.each([new Error('lost'), { code: 'internal' }, { code: 'unavailable' }])(
    'retires only the unconfirmed portable preview on %s',
    async (error) => {
      const preview = {
        token: 'test',
        confirmation:
          'code' in error && error.code === 'unavailable' ? 'recovery' : 'overlapping_profiles',
        profiles: ['A'],
        works: 1,
        library_entries: 1,
        covers: 0,
        exported_at: '2026-01-01',
      };
      api
        .mockResolvedValueOnce(preview)
        .mockRejectedValueOnce(error)
        .mockResolvedValueOnce({ ...preview, token: 'new' });
      const fixture = TestBed.createComponent(PortableImport);
      const view = fixture.componentInstance;
      const root: HTMLElement = fixture.nativeElement;
      await view.select();
      const data = view['preview']()!;
      view['typedValue'].set('VAULT');
      await view['apply'](data);
      await fixture.whenStable();
      expect(root.querySelectorAll('[role=alert]')).toHaveLength(1);
      expect(root.querySelector('.preview .primary')).toBeNull();
      expect(root.querySelector('.preview .secondary')).toBe(document.activeElement);
      expect(root.textContent).toContain('check your data');
      TestBed.inject(I18n).setLanguage('fr');
      fixture.detectChanges();
      expect(root.textContent).toContain('vérifiez vos données');
      await view['apply'](data);
      view['cancelPreview']();
      await view.select();
      await view['apply'](data);
      fixture.detectChanges();
      expect(api.mock.calls.map(([name]) => name)).toEqual([
        'prepare_portable_import',
        'apply_portable_import',
        'prepare_portable_import',
      ]);
      expect(root.querySelector<HTMLButtonElement>('.preview .primary')?.disabled).toBe(true);
      expect(root.querySelector('[role=alert]')).toBeNull();
    },
  );
  it.each([false, true])(
    'blocks a lost reply regardless of simulated replacement (%s)',
    async (replaced) => {
      const preview = {
        token: 'original',
        confirmation: 'recovery',
        profiles: [],
        works: 0,
        library_entries: 0,
        covers: 0,
        exported_at: '2026-01-01',
      };
      let mutations = 0;
      api
        .mockResolvedValueOnce(preview)
        .mockImplementationOnce(async () => {
          if (replaced) mutations++;
          throw new Error('lost');
        })
        .mockResolvedValueOnce({ ...preview, token: 'fresh' })
        .mockResolvedValueOnce(null);
      const fixture = TestBed.createComponent(PortableImport);
      const view = fixture.componentInstance;
      await view.select();
      const old = view['preview']()!;
      view['typedValue'].set('VAULT');
      await view['apply'](old);
      for (const phrase of ['', 'VAULT']) {
        view['typedValue'].set(phrase);
        await view['apply'](old);
      }
      expect(view['unconfirmed']()).toBe(true);
      expect(view['recovered']()).toBe(false);
      expect(mutations).toBe(Number(replaced));
      expect(api).toHaveBeenCalledTimes(2);
      view['cancelPreview']();
      await view.select();
      expect(view['typedValue']()).toBe('');
      view['typedValue'].set('VAULT');
      await view['apply'](view['preview']()!);
      expect(view['recovered']()).toBe(true);
      expect(
        api.mock.calls
          .filter(([name]) => name === 'apply_portable_import')
          .map(([, args]) => args.token),
      ).toEqual(['original', 'fresh']);
    },
  );
  it('limits ambiguous unavailability to application during startup recovery', async () => {
    api
      .mockRejectedValueOnce({ code: 'unavailable' })
      .mockResolvedValueOnce({
        token: 'normal',
        confirmation: 'overlapping_profiles',
        profiles: ['A'],
        works: 1,
        library_entries: 0,
        covers: 0,
        exported_at: '2026-01-01',
      })
      .mockRejectedValueOnce({ code: 'unavailable' });
    const fixture = TestBed.createComponent(PortableImport);
    const view = fixture.componentInstance;
    await view.select();
    expect(view['unconfirmed']()).toBe(false);
    expect(view['error']()).toBe('portability.failed');
    await view.select();
    view['typedValue'].set('VAULT');
    await view['apply'](view['preview']()!);
    expect(view['unconfirmed']()).toBe(false);
    expect(view['error']()).toBe('portability.failed');
    expect(api.mock.calls.map(([name]) => name)).toEqual([
      'prepare_portable_import',
      'prepare_portable_import',
      'apply_portable_import',
    ]);
  });

  it('keeps the confirmation and phrase after an explicit busy refusal', async () => {
    api
      .mockResolvedValueOnce({
        token: 'test',
        confirmation: 'recovery',
        profiles: [],
        works: 0,
        library_entries: 0,
        covers: 0,
        exported_at: '2026-01-01',
      })
      .mockRejectedValueOnce({ code: 'busy' })
      .mockResolvedValueOnce(null);
    const fixture = TestBed.createComponent(PortableImport);
    const view = fixture.componentInstance;
    await view.select();
    const data = view['preview']()!;
    view['typedValue'].set('VAULT');
    await view['apply'](data);
    expect(view['unconfirmed']()).toBe(false);
    expect(view['typedValue']()).toBe('VAULT');
    expect(view['preview']()).toBe(data);
    await view['apply'](data);
    expect(view['recovered']()).toBe(true);
    expect(view['error']()).toBeNull();
  });
  it('keeps coverage separate from a satisfied limit and a persistent conflict', async () => {
    api.mockResolvedValueOnce(report(1, { coverage: 'unavailable', publication: 'deferred' }));
    await service.check('d', 't');
    expect(service.coverageMessage()).toBe('portability.retry');
    expect(service.message()).toBeNull();
    api.mockResolvedValueOnce(
      report(2, { coverage: 'covered', publication: 'replaced', cleanup: 'conflict' }),
    );
    await service.check('d', 't');
    api.mockResolvedValueOnce(report(3, { coverage: 'covered', cleanup: 'conflict' }));
    await service.refresh();
    expect(service.coverageMessage()).toBe('portability.replaced');
    expect(service.message()).toBe('portability.conflict');
    api.mockResolvedValueOnce(report(4, { coverage: 'covered', publication: 'not_needed' }));
    await service.check('d', 't');
    expect(service.coverageMessage()).toBeNull();
    expect(service.message()).toBeNull();
  });
  it('orders replies by native admission, retaining pending warnings on busy', async () => {
    let finish!: (r: DailyReport) => void;
    api.mockReturnValueOnce(
      new Promise<DailyReport>((resolve) => {
        finish = resolve;
      }),
    );
    const slow = service.refresh();
    api.mockResolvedValueOnce(
      report(2, { publication: 'published', cleanup: 'pending', excess: 1 }),
    );
    await service.check('2026-12-19', '2026-12-19T13:00:00Z');
    finish(report(1));
    await slow;
    api.mockRejectedValueOnce({ code: 'busy' });
    await service.check('d', 't');
    expect(service.message()).toBe('portability.createdPending');
    api.mockResolvedValueOnce(report(3));
    await service.refresh();
    expect(service.message()).toBeNull();
  });
  it('reads back a lost reply once without resubmitting', async () => {
    api.mockRejectedValueOnce(new Error()).mockResolvedValueOnce(report(3, { cleanup: 'review' }));
    await service.save(preferences, true);
    expect(api.mock.calls.map((c) => c[0])).toEqual([
      'save_daily_backup_preferences',
      'daily_backup_status',
    ]);
    expect(service.report()?.preferences).toEqual(preferences);
    expect(service.uncertainSave()).toBe(true);
    expect(service.rejected()).toBe(false);
  });
  it('keeps save and cleanup outcomes separate', async () => {
    api.mockResolvedValueOnce(report(4, { setting: 'saved', cleanup: 'pending' }));
    await service.save(preferences, true);
    expect(service.message()).toBe('portability.savedPending');
    api.mockResolvedValueOnce(report(5, { setting: 'rejected', cleanup: 'paused' }));
    await service.save(preferences, false);
    expect(service.rejected()).toBe(true);
    expect(service.message()).toBe('portability.paused');
  });
  it('never shows an unavailable inventory as empty', async () => {
    api.mockResolvedValueOnce(report(1, { backups: null, cleanup: 'unknown' }));
    const fixture = TestBed.createComponent(PortableImport);
    fixture.componentRef.setInput('mode', 'settings');
    fixture.detectChanges();
    await vi.waitFor(() => expect(service.report()?.revision).toBe(1));
    await fixture.whenStable();
    fixture.detectChanges();
    const view = fixture.nativeElement as HTMLElement;
    expect(view.querySelector('.backup-empty')).toBeNull();
    expect(view.querySelector('.retention-notice')).not.toBeNull();
  });
  it('confirms the displayed limit and removes only the resolved prompt', async () => {
    api.mockResolvedValueOnce(report(1, { confirmation_required: true, cleanup: 'review' }));
    const fixture = TestBed.createComponent(PortableImport);
    fixture.componentRef.setInput('mode', 'settings');
    fixture.detectChanges();
    await vi.waitFor(() => expect(service.report()?.revision).toBe(1));
    await fixture.whenStable();
    fixture.detectChanges();
    const view = fixture.nativeElement as HTMLElement;
    api.mockResolvedValueOnce(report(2, { setting: 'saved', cleanup: 'review' }));
    view.querySelector<HTMLButtonElement>('.retention-notice button')!.click();
    await vi.waitFor(() => expect(service.report()?.revision).toBe(2));
    await fixture.whenStable();
    fixture.detectChanges();
    expect(api).toHaveBeenLastCalledWith(
      'save_daily_backup_preferences',
      {
        preferences,
        confirmLimit: true,
        localDay: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      },
      undefined,
    );
    expect(view.querySelector('.retention-notice button')).toBeNull();
    expect(view.querySelector('.retention-notice')).not.toBeNull();
  });

  it('keeps the save outcome even if status overtakes its reply', async () => {
    for (const setting of ['rejected', 'unknown'] as const) {
      let resolve!: (r: DailyReport) => void;
      const promise = new Promise<DailyReport>((r) => {
        resolve = r;
      });
      api.mockReturnValueOnce(promise);
      const saving = service.save(preferences, true);
      const revision = setting === 'rejected' ? 3 : 5;
      api.mockResolvedValueOnce(report(revision, { cleanup: 'review' }));
      await service.refresh();
      resolve(report(revision - 1, { setting }));
      await saving;
      expect(service.report()?.revision).toBe(revision);
      expect(service.rejected()).toBe(setting === 'rejected');
      expect(service.uncertainSave()).toBe(setting === 'unknown');
    }
    api.mockRejectedValueOnce({ code: 'busy' });
    await service.save(preferences, true);
    expect(service.saveBusy()).toBe(true);
    expect(service.uncertainSave()).toBe(false);
    expect(service.message()).toBe('portability.review');
  });
  it('rechecks after late transport failure without replaying the save', async () => {
    let reject!: (error: Error) => void;
    const promise = new Promise<DailyReport>((_, r) => {
      reject = r;
    });
    api.mockReturnValueOnce(promise);
    const saving = service.save(preferences, true);
    api.mockResolvedValueOnce(report(2)).mockResolvedValueOnce(report(3));
    await service.refresh();
    reject(new Error());
    await saving;
    expect(service.report()?.revision).toBe(3);
    expect(service.uncertainSave()).toBe(true);
    expect(api.mock.calls.map((c) => c[0])).toEqual([
      'save_daily_backup_preferences',
      'daily_backup_status',
      'daily_backup_status',
    ]);
  });

  for (const language of ['en', 'fr'] as const) {
    for (const outcome of ['busy', 'rejected', 'unknown', 'lost'] as const) {
      it(`removes a stale success from the ${language} settings after ${outcome}`, async () => {
        const i18n = TestBed.inject(I18n);
        i18n.setLanguage(language);
        const pending = { cleanup: 'pending', excess: 1 } as const;
        api.mockResolvedValueOnce(report(1, pending));
        const fixture = TestBed.createComponent(PortableImport);
        fixture.componentRef.setInput('mode', 'settings');
        fixture.detectChanges();
        await vi.waitFor(() => expect(service.report()?.revision).toBe(1));
        api.mockResolvedValueOnce(report(2, { ...pending, setting: 'saved' }));
        await service.save(preferences, true);
        fixture.detectChanges();
        const text = () =>
          (fixture.nativeElement as HTMLElement).querySelector('.retention-notice')?.textContent;
        expect(text()).toContain(i18n.t('portability.savedPending'));
        if (outcome === 'busy') api.mockRejectedValueOnce({ code: 'busy' });
        else if (outcome === 'lost')
          api.mockRejectedValueOnce(new Error()).mockResolvedValueOnce(report(3, pending));
        else api.mockResolvedValueOnce(report(3, { ...pending, setting: outcome }));
        await service.save({ ...preferences, retention: 7 }, true);
        fixture.detectChanges();
        expect(service.message()).toBe('portability.pending');
        expect(service.report()?.preferences).toEqual(preferences);
        expect(text()).toContain(i18n.t('portability.pending'));
        expect(text()).not.toContain(i18n.t('portability.savedPending'));
        expect(text()).toContain(
          i18n.t(
            outcome === 'busy'
              ? 'portability.saveBusy'
              : outcome === 'rejected'
                ? 'portability.rejected'
                : 'portability.uncertainSave',
          ),
        );
        expect(api.mock.calls.filter((c) => c[0] === 'save_daily_backup_preferences')).toHaveLength(
          2,
        );
      });
    }
  }

  it('keeps publication distinct and ignores a late successful save after Busy', async () => {
    api.mockResolvedValueOnce(report(1, { cleanup: 'pending', publication: 'published' }));
    await service.check('d', 't');
    api.mockResolvedValueOnce(report(2, { cleanup: 'pending' }));
    await service.refresh();
    expect(service.message()).toBe('portability.createdPending');
    let complete!: (r: DailyReport) => void;
    api.mockReturnValueOnce(new Promise<DailyReport>((resolve) => (complete = resolve)));
    const first = service.save(preferences, true);
    api.mockRejectedValueOnce({ code: 'busy' });
    await service.save(preferences, true);
    complete(report(3, { setting: 'saved', cleanup: 'pending' }));
    await first;
    expect(service.saveBusy()).toBe(true);
    expect(service.message()).toBe('portability.pending');
    api.mockResolvedValueOnce(report(4, { cleanup: 'satisfied' }));
    await service.refresh();
    expect(service.message()).toBeNull();
  });

  it('accepts a higher native revision after a complete readback', async () => {
    let finish!: (r: DailyReport) => void;
    api.mockReturnValueOnce(new Promise<DailyReport>((resolve) => (finish = resolve)));
    const earlier = service.refresh();
    api.mockRejectedValueOnce(new Error()).mockResolvedValueOnce(report(2));
    await service.save(preferences, true);
    finish(report(3));
    await earlier;
    expect(service.report()?.revision).toBe(3);
    expect(service.stale()).toBe(false);
  });

  it('cannot resubmit stale settings after a lost disable and a Busy readback', async () => {
    api.mockResolvedValueOnce(report(1));
    const fixture = TestBed.createComponent(PortableImport);
    fixture.componentRef.setInput('mode', 'settings');
    fixture.detectChanges();
    await vi.waitFor(() => expect(service.report()?.revision).toBe(1));
    await fixture.whenStable();
    fixture.detectChanges();
    const view = fixture.nativeElement as HTMLElement;
    const toggle = view.querySelector<HTMLInputElement>('.preference input')!;
    const select = view.querySelector<HTMLSelectElement>('.preference select')!;
    let finish!: (r: DailyReport) => void;
    api.mockReturnValueOnce(new Promise<DailyReport>((resolve) => (finish = resolve)));
    const oldStatus = service.refresh();
    api.mockRejectedValueOnce(new Error()).mockRejectedValueOnce({ code: 'busy' });
    await service.save({ ...preferences, enabled: false }, false);
    finish(report(2));
    await oldStatus;
    fixture.detectChanges();
    expect(service.stale()).toBe(true);
    expect(toggle.disabled).toBe(true);
    expect(select.disabled).toBe(true);
    await service.save({ ...preferences, retention: 7 }, true);
    expect(api.mock.calls.filter((c) => c[0] === 'save_daily_backup_preferences')).toHaveLength(1);
    api.mockResolvedValueOnce(report(4, { preferences: { enabled: false, retention: 1 } }));
    await service.refresh();
    fixture.detectChanges();
    expect(service.stale()).toBe(false);
    expect(toggle.checked).toBe(false);
    expect(select.disabled).toBe(false);
    api.mockResolvedValueOnce(
      report(5, { setting: 'saved', preferences: { enabled: false, retention: 7 } }),
    );
    select.value = '7';
    select.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(service.report()?.revision).toBe(5));
    expect(api.mock.calls.at(-1)?.[1].preferences).toEqual({ enabled: false, retention: 7 });
  });
});
