import { TestBed } from '@angular/core/testing';
import { App } from './app';
import { NativeClient } from './native/native-client';
import type { ProfileState } from './native/generated/contracts';

const alice = { id: 'alice', name: 'Alice', created_at: '2026-01-01T00:00:00Z' };
const bob = { id: 'bob', name: 'Bob', created_at: '2026-01-02T00:00:00Z' };
const initial: ProfileState = {
  profiles: [alice, bob],
  active: { profile_id: 'alice', generation: '1' },
};

describe('profile management', () => {
  const native = {
    available: true,
    getProfileState: vi.fn(),
    createProfile: vi.fn(),
    selectProfile: vi.fn(),
    deleteProfile: vi.fn(),
  };
  beforeEach(() => {
    vi.resetAllMocks();
    HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) {
      this.setAttribute('open', '');
    });
    HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
      this.removeAttribute('open');
    });
    native.getProfileState.mockResolvedValue(initial);
    TestBed.configureTestingModule({ providers: [{ provide: NativeClient, useValue: native }] });
  });

  it('creates a profile with the current context', async () => {
    native.createProfile.mockResolvedValue(initial);
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const input = fixture.nativeElement.querySelector('input') as HTMLInputElement;
    input.value = ' New ';
    input.dispatchEvent(new Event('input'));
    fixture.nativeElement.querySelector('form').dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    expect(native.createProfile).toHaveBeenCalledWith('New', initial.active);
  });

  it('requires confirmation and protects the last profile', async () => {
    native.deleteProfile.mockResolvedValue({
      profiles: [bob],
      active: { profile_id: 'bob', generation: '2' },
    });
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    (
      fixture.nativeElement.querySelector('[aria-label="Delete Alice"]') as HTMLButtonElement
    ).click();
    await fixture.whenStable();
    expect(native.deleteProfile).not.toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('dialog').hasAttribute('open')).toBe(true);
    (fixture.nativeElement.querySelector('dialog .danger') as HTMLButtonElement).click();
    await fixture.whenStable();
    expect(native.deleteProfile).toHaveBeenCalledWith('alice', initial.active);
    expect(
      (fixture.nativeElement.querySelector('[aria-label="Delete Bob"]') as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });

  it('captures the active context when confirmation is opened', async () => {
    native.deleteProfile.mockResolvedValue(initial);
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    (
      fixture.nativeElement.querySelector('[aria-label="Delete Alice"]') as HTMLButtonElement
    ).click();
    initial.active!.generation = '2';
    (fixture.nativeElement.querySelector('dialog .danger') as HTMLButtonElement).click();
    await fixture.whenStable();
    expect(native.deleteProfile).toHaveBeenCalledWith('alice', {
      profile_id: 'alice',
      generation: '1',
    });
    initial.active!.generation = '1';
  });

  it('serializes actions while a delayed selection is pending', async () => {
    let resolve!: (value: ProfileState) => void;
    native.selectProfile.mockReturnValue(
      new Promise<ProfileState>((done) => {
        resolve = done;
      }),
    );
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    (fixture.nativeElement.querySelector('.secondary') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect((fixture.nativeElement.querySelector('input') as HTMLInputElement).disabled).toBe(true);
    expect(fixture.nativeElement.querySelector('.loading-overlay[role=status]')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('main [role=status]')).toBeNull();
    expect(native.selectProfile).toHaveBeenCalledWith('bob', initial.active);
    resolve({ ...initial, active: { profile_id: 'bob', generation: '2' } });
    await Promise.resolve();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.loading-overlay')).toBeNull();
    expect(
      fixture.nativeElement.querySelector('[aria-label="Delete Bob"]').closest('li').textContent,
    ).toContain('Active');
  });

  it('never displays raw native errors', async () => {
    native.getProfileState.mockRejectedValue({
      code: 'internal',
      details: 'Sensitive failure details',
    });
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('Could not complete the request');
    expect(fixture.nativeElement.textContent).not.toContain('Sensitive failure details');
  });
});
