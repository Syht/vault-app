import assert from 'node:assert/strict';
import { join } from 'node:path';

export async function capturePortability(browser, base, output) {
  for (const [mode, width, height] of [
    ['desktop', 1440, 900],
    ['mobile', 390, 844],
  ]) {
    for (const theme of ['light', 'dark']) {
      const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' });
      try {
        await page.addInitScript((theme) => {
          localStorage.setItem('vault.theme', theme);
          localStorage.setItem('vault.language', 'en');
          const query = new URLSearchParams(location.search);
          const empty = query.has('empty');
          const recovery = query.has('recovery');
          const profile = { id: '00000000-0000-4000-8000-000000000001', name: 'Camille Martin' };
          const backups = ['manual', 'safety', 'daily'].map((kind, index) => ({
            kind,
            id: String(index),
            bytes: 1300000 + index * 1000000,
            modified_ms: 1797595200000 - index * 3600000,
          }));
          const preview = (confirmation) => ({
            token: 'fixture',
            exported_at: '2026-12-18T12:00:00Z',
            profiles: ['Camille Martin', 'Alex Morgan'],
            works: 124,
            library_entries: 137,
            covers: 69,
            confirmation,
          });
          globalThis.isTauri = true;
          globalThis.__TAURI_INTERNALS__ = {
            async invoke(command) {
              switch (command) {
                case 'get_profile_state':
                  return {
                    profiles: empty ? [] : [profile],
                    active: empty ? null : { profile_id: profile.id, generation: '1' },
                  };
                case 'get_app_version':
                  return { version: '0.1.0' };
                case 'get_dashboard':
                  return { recent: [], status_counts: [], media_type_counts: [] };
                case 'get_daily_backup_preferences':
                  return { enabled: true, retention: 3 };
                case 'list_local_backups':
                  return backups;
                case 'prepare_portable_import':
                  return preview(recovery ? 'recovery' : 'empty_installation');
                case 'prepare_local_restore':
                  return preview('overlapping_profiles');
                case 'check_daily_backup':
                  return null;
                default:
                  throw new Error(`Unexpected fixture command ${command}`);
              }
            },
          };
        }, theme);
        const capture = async (scene) => {
          assert.equal(await page.locator('html').getAttribute('data-theme'), theme);
          assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
          const file = `portability-${scene}-${mode}-${theme}.png`;
          await page.screenshot({ path: join(output, file), fullPage: true });
          console.log(file);
        };
        await page.goto(base + '?empty=1');
        await page.getByRole('button', { name: 'Import a .vault file' }).click();
        await page.getByText('Import this backup into Vault?').waitFor();
        await capture('welcome');

        await page.goto(base + '?recovery=database-corrupt');
        await page.getByRole('heading', { name: 'Recover your Vault data' }).waitFor();
        await page.getByRole('button', { name: 'Import a .vault file' }).click();
        const phrase = page.getByRole('textbox', { name: 'Type VAULT to confirm' });
        await phrase.waitFor();
        assert.ok(await page.getByRole('button', { name: 'Restore', exact: true }).isDisabled());
        await phrase.fill('VAULT');
        assert.ok(await page.getByRole('button', { name: 'Restore', exact: true }).isEnabled());
        await capture('recovery');

        await page.goto(base + 'profiles');
        if (mode === 'mobile') await page.locator('.menu-toggle').click();
        await page.locator('#vault-navigation .settings-trigger').click();
        await page.locator('.settings-category[data-category="portability"]').click();
        await page.getByRole('button', { name: 'Create a backup' }).waitFor();
        assert.equal(
          await page.getByRole('combobox', { name: 'Daily backups to keep' }).inputValue(),
          '3',
        );
        await capture('settings');
      } finally {
        await page.close();
      }
    }
  }
}
