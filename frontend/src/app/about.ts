import { DOCUMENT } from '@angular/common';
import { Component, inject, input, signal } from '@angular/core';
import { invoke } from '@tauri-apps/api/core';
import { I18n } from './i18n/i18n';
import type { ProjectLink } from './native/generated/contracts';

@Component({
  selector: 'app-about',
  template: `
    <div class="intro">
      <div>
        <ng-content select="[about-heading]" />
        <div class="identity">
          <img src="vault-logo.svg" alt="" width="40" height="40" />
          <strong>Vault</strong>
          <span>{{ version() }}</span>
        </div>
      </div>
      <img class="about-illustration" src="vault-welcome-final.png" alt="" />
    </div>
    <p>{{ i18n.t('settings.aboutSummary') }}</p>
    <div class="actions">
      <button class="secondary" type="button" (click)="open('repository')">
        {{ i18n.t('settings.projectRepository') }}
      </button>
      <button class="secondary" type="button" (click)="open('issues')">
        {{ i18n.t('settings.reportIssue') }}
      </button>
      <button class="secondary" type="button" [disabled]="!version()" (click)="copy()">
        {{ i18n.t('settings.copyDiagnostics') }}
      </button>
    </div>
    <p role="status">{{ feedback() ? i18n.t(feedback()!) : '' }}</p>

    <div class="tmdb-credit">
      <img src="tmdb-approved-logo.svg" alt="TMDB" width="104" height="14" />
      <p lang="en">This product uses the TMDB API but is not endorsed or certified by TMDB.</p>
    </div>
    <details>
      <summary>{{ i18n.t('settings.dataCredits') }}</summary>
      <ul>
        <li>TMDB · API Terms of Use</li>
        <li>TVmaze, Metron · CC BY-SA 4.0</li>
        <li>Wikidata · CC0 1.0</li>
        <li>Wikimedia Commons · {{ i18n.t('catalog.sources') }}</li>
        <li>Open Library · Internet Archive</li>
        <li>Bibliothèque nationale de France · Licence Ouverte</li>
        <li>MangaUpdates · API</li>
        <li>MyAnimeList · API Agreement</li>
      </ul>
    </details>
    <details (toggle)="loadNotices($event)">
      <summary>{{ i18n.t('settings.thirdPartyNotices') }}</summary>
      @if (notices(); as text) {
        <pre tabindex="0">{{ text }}</pre>
      } @else if (noticeFailure()) {
        <p role="alert">{{ i18n.t('settings.noticesFailed') }}</p>
      }
    </details>
  `,
  styles: `
    :host {
      display: grid;
      gap: 0.75rem;
    }
    .intro {
      display: grid;
      grid-template-columns: minmax(0, 1fr) min(54%, 20rem);
      align-items: start;
      gap: clamp(0.75rem, 2vw, 1.25rem);
    }
    .identity,
    .actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.5rem;
    }
    .identity span {
      color: var(--muted);
    }
    .actions button {
      border: 1px solid var(--border);
    }
    [role='status']:empty {
      display: none;
    }
    details {
      border-top: 1px solid var(--border);
      padding-block-start: 0.65rem;
    }
    summary {
      cursor: pointer;
      font-weight: 650;
    }
    .tmdb-credit img {
      margin-block: 0.65rem 0.35rem;
    }
    .about-illustration {
      display: block;
      width: 100%;
      height: auto;
    }
    @media (max-width: 720px) {
      .intro {
        position: relative;
      }
      .intro::after {
        /* Reserve the original illustration footprint while the overlay grows. */
        content: '';
        grid-area: 1 / 2;
        aspect-ratio: 1973 / 797;
      }
      .about-illustration {
        position: absolute;
        grid-column: 2;
        inset-block-start: 0;
        inset-inline-end: 0;
        width: auto;
        max-width: min(127%, calc(100% + max(0.5rem, 75vw - 15rem)));
        max-height: calc(100% + 1.125rem);
        pointer-events: none;
      }
    }
    @media (width > 720px) and (hover: hover) {
      .intro {
        position: relative;
        grid-template-columns: minmax(min(10rem, 55%), 1fr) minmax(0, 2fr);
      }
      .about-illustration {
        position: absolute;
        grid-column: 2;
        inset-inline: 0;
        inset-block-end: -0.75rem;
        width: min(100%, 26rem);
        margin-inline: auto;
        pointer-events: none;
      }
    }
    pre {
      max-height: 20rem;
      overflow: auto;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }
  `,
})
export class About {
  readonly version = input.required<string>();
  protected readonly i18n = inject(I18n);
  private readonly document = inject(DOCUMENT);
  protected readonly feedback = signal<
    'settings.linkFailed' | 'settings.diagnosticsCopied' | 'settings.copyFailed' | null
  >(null);
  protected readonly notices = signal('');
  protected readonly noticeFailure = signal(false);

  protected async open(link: ProjectLink): Promise<void> {
    this.feedback.set(null);
    try {
      await invoke('open_project_link', { link });
    } catch {
      this.feedback.set('settings.linkFailed');
    }
  }

  protected async copy(): Promise<void> {
    const navigator = this.document.defaultView?.navigator;
    if (!this.version()) return;
    try {
      const platform = /Android|Windows|Linux|Macintosh/.exec(navigator?.userAgent ?? '')?.[0];
      if (!navigator?.clipboard) throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(
        ['Vault ' + this.version(), platform].filter(Boolean).join('\n'),
      );
      this.feedback.set('settings.diagnosticsCopied');
    } catch {
      this.feedback.set('settings.copyFailed');
    }
  }

  protected async loadNotices(event: Event): Promise<void> {
    if (!(event.currentTarget as HTMLDetailsElement).open || this.notices()) return;
    this.noticeFailure.set(false);
    try {
      const response = await fetch('third-party-notices.txt');
      if (!response.ok) throw new Error('Notices unavailable');
      this.notices.set(await response.text());
    } catch {
      this.noticeFailure.set(true);
    }
  }
}
