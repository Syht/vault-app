import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

export async function capturePortability(browser, base, output) {
  const language = process.env.VAULT_PORTABILITY_LANGUAGE === 'fr' ? 'fr' : 'en';
  const target = join(output, language);
  await mkdir(target, { recursive: true });
  const labels =
    language === 'fr'
      ? {
          import: 'Importer des données',
          restore: 'Restaurer la sauvegarde',
          create: 'Créer une sauvegarde',
          retention: 'Sauvegardes quotidiennes à conserver',
          recover: 'Récupérer vos données Vault',
          phrase: 'Saisissez VAULT pour confirmer',
          cancel: 'Annuler',
          profile: 'Créer mon profil',
          empty: 'Importer cette sauvegarde dans Vault ?',
          inspect: 'Consulter la sauvegarde',
          export: 'Exporter les données',
          exportBackup: 'Exporter la sauvegarde',
        }
      : {
          import: 'Import data',
          restore: 'Restore backup',
          create: 'Create a backup',
          retention: 'Daily backups to keep',
          recover: 'Recover your Vault data',
          phrase: 'Type VAULT to confirm',
          cancel: 'Cancel',
          profile: 'Create my profile',
          empty: 'Import this backup into Vault?',
          inspect: 'Inspect backup',
          export: 'Export data',
          exportBackup: 'Export backup',
        };
  for (const [mode, width, height] of [
    ['desktop', 1440, 900],
    ['mobile', 390, 844],
  ]) {
    for (const theme of ['light', 'dark']) {
      const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' });
      try {
        await installPortability(page, theme, language);
        const capture = async (scene) => {
          assert.equal(await page.locator('html').getAttribute('data-theme'), theme);
          assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
          const file = `portability-${scene}-${mode}-${theme}.png`;
          await page.screenshot({ path: join(target, file), fullPage: true });
          console.log(file);
        };
        await page.goto(base + '?empty=1');
        const welcomeImport = page
          .locator('.header-preferences')
          .getByRole('button', { name: labels.import });
        await welcomeImport.waitFor();
        assert.equal(await welcomeImport.getAttribute('title'), labels.import);
        const welcomeBounds = await welcomeImport.boundingBox();
        assert.ok(welcomeBounds.width >= 44 && welcomeBounds.height >= 44);
        await capture('welcome-start');
        await welcomeImport.press('Enter');
        await page.getByText(labels.empty).waitFor();
        const createProfile = page.locator('.welcome button[type="submit"]');
        assert.ok(await createProfile.isDisabled());
        await capture('welcome');
        await page.getByRole('button', { name: labels.cancel, exact: true }).click();
        await page.waitForFunction(() => {
          const button = document.querySelector('.welcome button[type="submit"]');
          return button && !button.disabled;
        });
        await page.locator('.header-preferences button:focus').and(welcomeImport).waitFor();

        await page.goto(base + '?recovery=database-corrupt');
        await page.getByRole('heading', { name: labels.recover }).waitFor();
        await page.locator('.backup-section #backup-export-help').waitFor();
        assert.equal(
          await page
            .getByRole('button', { name: labels.exportBackup })
            .first()
            .getAttribute('aria-describedby'),
          'backup-export-help',
        );
        await page.getByRole('button', { name: labels.import }).click();
        const phrase = page.getByRole('textbox', { name: labels.phrase });
        await phrase.waitFor();
        assert.ok(
          await page.getByRole('button', { name: labels.restore, exact: true }).isDisabled(),
        );
        await phrase.fill('VAULT');
        assert.ok(
          await page.getByRole('button', { name: labels.restore, exact: true }).isEnabled(),
        );
        await page.getByText('vault-decembre.vault', { exact: true }).waitFor();
        await capture('recovery');

        await page.goto(base + 'profiles');
        if (mode === 'mobile') await page.locator('.menu-toggle').click();
        await page.locator('#vault-navigation .settings-trigger').click();
        await page.locator('.settings-category[data-category="general"]').click();
        await page.locator('.general-section > h3').last().waitFor();
        assert.equal(await page.locator('.general-section > h3').count(), 2);
        await capture('general');
        if (mode === 'mobile') {
          await page.locator('.settings-back').click();
        }
        await page.locator('.settings-category[data-category="portability"]').click();
        await page.getByRole('button', { name: labels.create }).waitFor();
        assert.equal(
          await page.getByRole('combobox', { name: labels.retention }).inputValue(),
          '3',
        );
        await capture('settings');
        for (const button of await page.locator('.backup-actions button').all()) {
          const label = await button.getAttribute('aria-label');
          assert.ok(label);
          assert.equal(await button.getAttribute('title'), label);
          const bounds = await button.boundingBox();
          assert.ok(bounds.width >= 44 && bounds.height >= 44);
        }
        await page.getByRole('button', { name: labels.exportBackup }).first().click();
        await page.getByRole('button', { name: labels.export, exact: true }).click();
        assert.deepEqual(await page.evaluate(() => globalThis.portableExports), [
          { id: '0', kind: 'manual' },
          null,
        ]);
        const firstBackup = page.getByRole('button', { name: labels.inspect }).first();
        await firstBackup.press('Enter');
        await page.locator('.preview h4:focus, .preview h3:focus').waitFor();
        assert.equal(await firstBackup.getAttribute('aria-pressed'), 'true');
        await page.getByRole('button', { name: labels.cancel, exact: true }).click();
        await firstBackup.and(page.locator(':focus')).waitFor();
      } finally {
        await page.close();
      }
    }
  }
}

export async function installPortability(page, theme, language) {
  await page.addInitScript(
    ({ theme, language }) => {
      localStorage.setItem('vault.theme', theme);
      localStorage.setItem('vault.language', language);
      const query = new URLSearchParams(location.search);
      const empty = query.has('empty');
      const recovery = query.has('recovery');
      const profile = { id: '00000000-0000-4000-8000-000000000001', name: 'Camille Martin' };
      let revision = 0;
      const backups = ['manual', 'safety', 'daily'].map((kind, index) => ({
        kind,
        id: String(index),
        bytes: 1300000 + index * 1000000,
        modified_ms: 1797595200000 - index * 3600000,
      }));
      const preview = (confirmation) => ({
        token: 'fixture',
        source_name: 'vault-decembre.vault',
        exported_at: '2026-12-18T12:00:00Z',
        profiles: ['Camille Martin', 'Alex Morgan'],
        works: 124,
        library_entries: 137,
        covers: 69,
        confirmation,
      });
      globalThis.isTauri = true;
      globalThis.__TAURI_INTERNALS__ = {
        async invoke(command, args) {
          switch (command) {
            case 'get_profile_state':
              return {
                profiles: empty ? [] : [profile],
                active: empty ? null : { profile_id: profile.id, generation: '1' },
              };
            case 'get_app_version':
              return { version: '0.5.0' };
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
            case 'export_portable':
              (globalThis.portableExports ??= []).push(args.source);
              return true;
            case 'daily_backup_status':
            case 'check_daily_backup':
              return {
                revision: revision++,
                preferences: { enabled: true, retention: 3 },
                publication: 'not_needed',
                coverage: 'covered',
                protection_uncertain: false,
                setting: 'unchanged',
                cleanup: 'satisfied',
                confirmation_required: false,
                excess: 0,
                files_changed: false,
                backups,
              };
            default:
              throw new Error(`Unexpected fixture command ${command}`);
          }
        },
      };
    },
    { theme, language },
  );
}
