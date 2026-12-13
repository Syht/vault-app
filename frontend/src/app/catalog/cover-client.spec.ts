import { invoke } from '@tauri-apps/api/core';
import { CoverClient } from './cover-client';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));

describe('cover image cache', () => {
  const ref = { revision: 'cover-v1', width: 64, height: 96 };
  const expected = { profile_id: 'camille', generation: '1' };

  beforeEach(() => {
    vi.mocked(invoke).mockReset();
    vi.stubGlobal('URL', {
      createObjectURL: vi.fn(() => 'blob:cover'),
      revokeObjectURL: vi.fn(),
    });
  });

  afterEach(() => vi.unstubAllGlobals());

  it('coalesces reads and revokes a personal image when the final reader leaves', async () => {
    vi.mocked(invoke).mockResolvedValue(new ArrayBuffer(4));
    const cache = new CoverClient();
    const first = cache.acquire('media', 'personal', ref, expected);
    const second = cache.acquire('media', 'personal', ref, expected);
    expect(await first.ready).toBe('blob:cover');
    expect(await second.ready).toBe('blob:cover');
    expect(invoke).toHaveBeenCalledTimes(1);
    first.release();
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
    second.release();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:cover');
    const changed = cache.acquire('media', 'personal', ref, { ...expected, generation: '2' });
    await changed.ready;
    expect(invoke).toHaveBeenCalledTimes(2);
    changed.release();
  });

  it('limits concurrent reads and skips work whose reader leaves the viewport', async () => {
    const complete: Array<() => void> = [];
    vi.mocked(invoke).mockImplementation(
      () => new Promise((resolve) => complete.push(() => resolve(new ArrayBuffer(4)))),
    );
    const cache = new CoverClient();
    const images = Array.from({ length: 6 }, (_, index) =>
      cache.acquire(String(index), 'shared', ref, null),
    );
    await Promise.resolve();
    expect(invoke).toHaveBeenCalledTimes(4);
    images[4].release();
    complete[0]();
    expect(await images[4].ready).toBeNull();
    await vi.waitFor(() => expect(invoke).toHaveBeenCalledTimes(5));
    complete.forEach((finish) => finish());
    await Promise.all(images.map((image) => image.ready));
    images.forEach((image) => image.release());
  });
});
