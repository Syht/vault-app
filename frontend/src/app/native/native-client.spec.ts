import { invoke } from '@tauri-apps/api/core';
import { NativeClient } from './native-client';
import type { ProfileState } from './generated/contracts';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn(), isTauri: () => true }));

const profile = (id: string, generation: string): ProfileState => ({
  profiles: [{ id, name: id, created_at: '' }],
  active: { profile_id: id, generation },
});

describe('profile session', () => {
  it('updates the active profile and ignores a delayed obsolete response', async () => {
    const client = new NativeClient();
    let resolveOld!: (state: ProfileState) => void;
    vi.mocked(invoke).mockReturnValueOnce(
      new Promise((resolve) => {
        resolveOld = resolve as (state: ProfileState) => void;
      }),
    );
    vi.mocked(invoke).mockResolvedValueOnce(profile('Bob', '2'));
    const old = client.getProfileState();
    await client.selectProfile('Bob', { profile_id: 'Alice', generation: '1' });
    resolveOld(profile('Alice', '1'));
    await old;
    expect(client.activeProfile()?.name).toBe('Bob');
  });
});
