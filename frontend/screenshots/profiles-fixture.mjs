export function initializeFixture({ activeName = 'Camille Martin' } = {}) {
  const names = new URLSearchParams(location.search).has('empty')
    ? []
    : [activeName, 'Alex Morgan', 'Samira Benali'];
  const profiles = names.map((name, index) => ({
    name,
    id: `00000000-0000-4000-8000-00000000000${index + 1}`,
    created_at: '2026-12-01T10:00:00Z',
  }));
  const state = {
    profiles,
    active: profiles.length ? { profile_id: profiles[0].id, generation: '1' } : null,
  };
  globalThis.isTauri = true;
  globalThis.__TAURI_INTERNALS__ = {
    async invoke(command) {
      if (command === 'get_profile_state') return structuredClone(state);
      throw new Error(`Unexpected mock IPC call: ${command}`);
    },
  };
}
