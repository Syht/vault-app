import { Component, OnDestroy, OnInit } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { invoke } from '@tauri-apps/api/core';
import type { DiscoveryHit } from '../src-tauri/bindings/DiscoveryHit';
import type { Entry } from '../src-tauri/bindings/Entry';
import type { Profile } from '../src-tauri/bindings/Profile';

type Commands = {
  list_profiles: [undefined, Profile[]];
  create_profile: [{ name: string }, Profile];
  list_library: [{ profileId: string }, Entry[]];
  create_manga: [{ profileId: string; title: string; cover: number[] | null; failLate: boolean }, Entry];
  update_progress: [{ entryId: string; progress: number }, Entry];
  read_cover: [{ entryId: string }, number[] | null];
  discover_manga: [{ query: string }, DiscoveryHit[]];
  export_library: [{ profileId: string }, boolean];
  import_library: [undefined, Profile | null];
};

function command<K extends keyof Commands>(name: K, args: Commands[K][0]): Promise<Commands[K][1]> {
  return invoke<Commands[K][1]>(name, args);
}

@Component({
  selector: 'vault-prototype',
  standalone: true,
  imports: [ReactiveFormsModule],
  templateUrl: './prototype.component.html',
})
export class PrototypeComponent implements OnInit, OnDestroy {
  profiles: Profile[] = [];
  entries: Entry[] = [];
  hits: DiscoveryHit[] = [];
  profileId = '';
  feedback = '';
  busy = false;
  dark = false;
  readonly covers = new Map<string, string>();
  readonly name = new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(80)] });
  readonly title = new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(160)] });
  readonly query = new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(100)] });
  readonly progressForms = new Map<string, FormGroup<{ chapter: FormControl<number | null> }>>();

  ngOnInit(): void {
    void this.run(() => this.reloadProfiles());
  }

  ngOnDestroy(): void {
    this.clearCovers();
  }

  toggleTheme(): void {
    this.dark = !this.dark;
    document.documentElement.dataset['bsTheme'] = this.dark ? 'dark' : 'light';
  }

  async run(action: () => Promise<void>): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.feedback = '';
    try {
      await action();
    } catch (error: unknown) {
      if (typeof error === 'object' && error && 'message' in error && typeof error.message === 'string') {
        const code = 'code' in error && typeof error.code === 'string' ? `${error.code}: ` : '';
        this.feedback = code + error.message;
      } else {
        this.feedback = 'The native operation did not complete.';
      }
    } finally {
      this.busy = false;
    }
  }

  addProfile(): void {
    if (this.name.invalid) return;
    void this.run(async () => {
      const profile = await command('create_profile', { name: this.name.value });
      this.name.reset();
      await this.reloadProfiles(profile.id);
    });
  }

  selectProfile(id: string): void {
    void this.run(() => this.loadLibrary(id));
  }

  addManga(coverInput: HTMLInputElement, failLate: boolean): void {
    if (this.title.invalid || !this.profileId) return;
    void this.run(async () => {
      const file = coverInput.files?.[0];
      if (file && file.size > 256 * 1024) throw new Error('Choose a cover no larger than 256 KiB.');
      const cover = file ? Array.from(new Uint8Array(await file.arrayBuffer())) : null;
      try {
        await command('create_manga', { profileId: this.profileId, title: this.title.value, cover, failLate });
        this.title.reset();
        coverInput.value = '';
        this.feedback = 'Manga added.';
      } finally {
        await this.loadLibrary(this.profileId);
      }
    });
  }

  saveProgress(entry: Entry, form: FormGroup<{ chapter: FormControl<number | null> }>): void {
    const progress = form.controls.chapter.value;
    if (form.invalid || progress === null || !Number.isInteger(progress)) return;
    void this.run(async () => {
      const updated = await command('update_progress', { entryId: entry.id, progress });
      this.entries = this.entries.map(item => (item.id === updated.id ? updated : item));
      form.controls.chapter.setValue(updated.progress);
      this.feedback = 'Progress saved.';
    });
  }

  discover(): void {
    if (this.query.invalid) return;
    void this.run(async () => {
      this.hits = [];
      this.hits = await command('discover_manga', { query: this.query.value });
      this.feedback = `HTTPS search returned ${this.hits.length} result(s).`;
    });
  }

  exportLibrary(): void {
    void this.run(async () => {
      this.feedback = (await command('export_library', { profileId: this.profileId })) ? 'Export saved.' : 'Export cancelled.';
    });
  }

  importLibrary(): void {
    void this.run(async () => {
      const profile = await command('import_library', undefined);
      if (profile) await this.reloadProfiles(profile.id);
      this.feedback = profile ? 'Imported into a new local profile.' : 'Import cancelled.';
    });
  }

  private async reloadProfiles(preferred?: string): Promise<void> {
    this.profiles = await command('list_profiles', undefined);
    await this.loadLibrary(preferred ?? (this.profiles.length === 1 ? this.profiles[0].id : ''));
  }

  private async loadLibrary(profileId: string): Promise<void> {
    this.clearCovers();
    this.profileId = profileId;
    this.entries = [];
    this.progressForms.clear();
    if (!profileId) return;
    this.entries = await command('list_library', { profileId });
    for (const entry of this.entries) {
      this.progressForms.set(
        entry.id,
        new FormGroup({
          chapter: new FormControl<number | null>(entry.progress, [
            Validators.required,
            Validators.min(0),
            Validators.max(10000),
            Validators.pattern(/^\d+$/),
          ]),
        }),
      );
      if (entry.hasCover) {
        const bytes = await command('read_cover', { entryId: entry.id });
        if (bytes) this.covers.set(entry.id, URL.createObjectURL(new Blob([new Uint8Array(bytes)])));
      }
    }
  }

  private clearCovers(): void {
    for (const url of this.covers.values()) URL.revokeObjectURL(url);
    this.covers.clear();
  }
}
