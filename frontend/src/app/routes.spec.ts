import { TestBed } from '@angular/core/testing';
import {
  ActivatedRouteSnapshot,
  provideRouter,
  Router,
  RouterStateSnapshot,
} from '@angular/router';
import { NativeClient } from './native/native-client';
import { initialDestination } from './routes';

const alice = { id: 'alice', name: 'Alice', created_at: '2026-01-01T00:00:00Z' };
const bob = { ...alice, id: 'bob', name: 'Bob' };
const active = { profile_id: 'alice', generation: '1' };

describe('initial destination', () => {
  const native = { available: true, getProfileState: vi.fn(), selectProfile: vi.fn() };
  beforeEach(() => {
    vi.resetAllMocks();
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: NativeClient, useValue: native }],
    });
  });
  async function destination(): Promise<string> {
    const result = await TestBed.runInInjectionContext(() =>
      initialDestination({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot),
    );
    return TestBed.inject(Router).serializeUrl(result as ReturnType<Router['parseUrl']>);
  }
  it('opens profiles for an empty database or multiple inactive profiles', async () => {
    native.getProfileState.mockResolvedValueOnce({ profiles: [], active: null });
    expect(await destination()).toBe('/profiles');
    native.getProfileState.mockResolvedValueOnce({ profiles: [alice, bob], active: null });
    expect(await destination()).toBe('/profiles');
    expect(native.selectProfile).not.toHaveBeenCalled();
  });
  it('opens the library for an active profile', async () => {
    native.getProfileState.mockResolvedValue({ profiles: [alice], active });
    expect(await destination()).toBe('/dashboard');
    expect(native.selectProfile).not.toHaveBeenCalled();
  });
  it('selects a sole inactive profile using the expected empty context', async () => {
    native.getProfileState.mockResolvedValue({ profiles: [alice], active: null });
    native.selectProfile.mockResolvedValue({ profiles: [alice], active });
    expect(await destination()).toBe('/dashboard');
    expect(native.selectProfile).toHaveBeenCalledWith('alice', null);
  });
  it('returns to profiles when automatic selection fails', async () => {
    native.getProfileState.mockResolvedValue({ profiles: [alice], active: null });
    native.selectProfile.mockRejectedValue({ code: 'stale_context' });
    expect(await destination()).toBe('/profiles');
  });
});
