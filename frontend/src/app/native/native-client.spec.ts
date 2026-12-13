import { clearMocks, mockIPC } from '@tauri-apps/api/mocks';
import { NativeClient } from './native-client';
import type { ProfileState } from './generated/contracts';

const profile = (id: string, generation: string): ProfileState => ({
  profiles: [{ id, name: id, created_at: '' }],
  active: { profile_id: id, generation },
});

describe('profile session', () => {
  afterEach(() => clearMocks());

  it('updates the active profile and ignores a delayed obsolete response', async () => {
    const client = new NativeClient();
    let resolveOld!: (state: ProfileState) => void;
    const oldResponse = new Promise<ProfileState>((resolve) => {
      resolveOld = resolve;
    });
    const ipc = vi.fn((command: string) => {
      if (command === 'get_profile_state') return oldResponse;
      if (command === 'select_profile') return Promise.resolve(profile('Bob', '2'));
      throw new Error(`Unexpected command: ${command}`);
    });
    mockIPC(ipc);
    const old = client.getProfileState();
    await client.selectProfile('Bob', { profile_id: 'Alice', generation: '1' });
    expect(ipc).toHaveBeenNthCalledWith(1, 'get_profile_state', {});
    expect(ipc).toHaveBeenNthCalledWith(2, 'select_profile', {
      request: { profile_id: 'Bob', expected: { profile_id: 'Alice', generation: '1' } },
    });
    resolveOld(profile('Alice', '1'));
    await old;
    expect(client.activeProfile()?.name).toBe('Bob');
  });
});
