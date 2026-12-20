import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, inject, input, signal } from '@angular/core';
import { formatNumber } from '../i18n/formats';
import { I18n } from '../i18n/i18n';
import type {
  ExternalAttribution,
  ExternalFieldCode,
  ExternalOfferedFields,
  ExternalSource,
  OpenExternalLinkRequest,
} from '../native/generated/contracts';
import { NativeClient } from '../native/native-client';
import { externalFieldLabel, offeredValues, providerLabels } from './external-display';

const TVMAZE_LICENSE = 'CC-BY-SA-4.0';
const WIKIDATA_LICENSE = 'CC0-1.0';

@Component({
  selector: 'app-work-sources',
  imports: [NgTemplateOutlet],
  template: `
    <ul class="sources">
      @for (source of sources(); track source.canonical_url) {
        <li>
          <div class="source-heading">
            <strong>
              {{ providerLabels[source.reference.provider] }}
              @if (source.reference.provider === 'open_library') {
                ·
                {{
                  i18n.t(
                    source.reference.namespace === 'edition'
                      ? 'source.editionNamespace'
                      : 'source.workNamespace'
                  )
                }}
              }
            </strong>
            <button type="button" class="source-action" (click)="openLink(source, 'source')">
              {{ i18n.t('source.view') }} <ng-container [ngTemplateOutlet]="externalIcon" />
            </button>
          </div>
          @if (source.attributions.length) {
            @let credit = commonCredit(source.attributions);
            @if (credit) {
              <small>
                {{
                  i18n.t('source.credit', {
                    credit: credit.credit,
                    policy: policyLabel(credit.rights_policy),
                  })
                }}
              </small>
            }
            <span class="fields-heading">{{ i18n.t('source.fields') }}</span>
            <ul class="attributions">
              @for (attribution of source.attributions; track attribution.field) {
                <li>
                  {{ fieldLabel(attribution.field, i18n) }}
                  @let value = facts()[attribution.field];
                  @if (value !== null && value !== undefined) {
                    <span class="offered-value">{{ factLabel(value) }}</span>
                  }
                  @if (attribution.modified) {
                    <span class="modified">{{
                      i18n.t(isList(attribution.field) ? 'source.modifiedList' : 'source.modified')
                    }}</span>
                  }
                  @if (!credit) {
                    <small
                      >{{ attribution.credit }} ·
                      {{ policyLabel(attribution.rights_policy) }}</small
                    >
                  }
                  @if (attribution.source_url !== source.canonical_url) {
                    <small class="source-url">{{ attribution.source_url }}</small>
                  }
                </li>
              }
            </ul>
            @if (hasLicense(source)) {
              <button
                type="button"
                class="source-action license"
                (click)="openLink(source, 'license')"
              >
                {{ i18n.t('source.license') }} <ng-container [ngTemplateOutlet]="externalIcon" />
              </button>
            }
          } @else {
            <span class="matching">{{ i18n.t('source.identification') }}</span>
          }
          @if (linkError() === source.canonical_url) {
            <p class="link-error" role="alert">{{ i18n.t('source.linkError') }}</p>
          }
        </li>
      }
    </ul>
    <ng-template #externalIcon>
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" aria-hidden="true">
        <path d="M9 3h4v4m0-4-6 6M7 4H3v9h9V9" />
      </svg>
    </ng-template>
  `,
  styles: `
    .sources,
    .attributions {
      display: grid;
      gap: 0.6rem;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .sources > li {
      display: grid;
      gap: 0.45rem;
      border-block-start: 1px solid var(--border);
      padding-block-start: 0.5rem;
    }
    .source-heading {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 0.3rem 0.75rem;
    }
    .attributions {
      display: flex;
      flex-wrap: wrap;
      gap: 0.3rem;
    }
    .attributions li {
      max-width: 100%;
      padding: 0.25rem 0.45rem;
      border-radius: 0.45rem;
      border: 1px solid var(--border);
      background: var(--hover-surface);
      color: var(--text);
      font-size: 0.82rem;
      overflow-wrap: anywhere;
    }
    .fields-heading {
      margin-block-start: 0.15rem;
      color: var(--muted);
      font-size: 0.86rem;
    }
    .source-action {
      display: inline-flex;
      align-items: center;
      gap: 0.25rem;
      min-height: 2.75rem;
      padding-inline: 0.55rem;
      border-radius: var(--radius);
      color: var(--accent);
      font-size: 0.85rem;
      cursor: pointer;
    }
    .source-action:hover {
      background: var(--hover-surface);
    }
    .source-action svg {
      width: 0.8rem;
    }
    .license {
      justify-self: start;
    }
    .link-error {
      color: var(--muted);
      font-size: 0.82rem;
    }
    .source-url {
      user-select: text;
    }
    .source-url,
    .sources small,
    .matching {
      display: block;
      color: var(--muted);
      font-size: 0.82rem;
      overflow-wrap: anywhere;
    }
    .offered-value {
      font-weight: 650;
      padding-inline-start: 0.35rem;
    }
    .modified {
      display: inline-block;
      margin-inline-start: 0.25rem;
      padding: 0.1rem 0.4rem;
      border-radius: 0.35rem;
      background: var(--active-surface);
      color: var(--accent);
      font-size: 0.79rem;
    }
  `,
})
export class WorkSources {
  readonly sources = input.required<readonly ExternalSource[]>();
  readonly offered = input<ExternalOfferedFields | null>(null);
  private readonly native = inject(NativeClient);
  protected readonly i18n = inject(I18n);
  protected readonly providerLabels = providerLabels;
  protected readonly fieldLabel = externalFieldLabel;
  protected isList(field: ExternalFieldCode): boolean {
    return [
      'genres',
      'author',
      'director',
      'studio',
      'mangaka',
      'illustrator',
      'scenarist',
      'colorist',
    ].includes(field);
  }
  protected readonly linkError = signal('');
  protected readonly facts = computed(() => {
    const offered = this.offered();
    return offered ? offeredValues(offered, this.i18n) : {};
  });
  private linkRequest = 0;

  protected factLabel(value: string | number): string {
    return typeof value === 'number' ? formatNumber(value, this.i18n.language()) : value;
  }

  protected async openLink(
    source: ExternalSource,
    kind: OpenExternalLinkRequest['kind'],
  ): Promise<void> {
    const request = ++this.linkRequest;
    this.linkError.set('');
    try {
      await this.native.openExternalLink({ reference: source.reference, kind });
    } catch {
      if (request === this.linkRequest) this.linkError.set(source.canonical_url);
    }
  }

  protected hasLicense(source: ExternalSource): boolean {
    return (
      (source.reference.provider === 'wikidata' &&
        source.attributions.some(({ rights_policy }) => rights_policy === WIKIDATA_LICENSE)) ||
      (source.reference.provider === 'tvmaze' &&
        source.attributions.some(({ rights_policy }) => rights_policy === TVMAZE_LICENSE))
    );
  }

  protected commonCredit(attributions: readonly ExternalAttribution[]): ExternalAttribution | null {
    const first = attributions[0];
    return first &&
      attributions.every(
        (item) => item.credit === first.credit && item.rights_policy === first.rights_policy,
      )
      ? first
      : null;
  }

  protected policyLabel(policy: string): string {
    switch (policy) {
      case 'LicenseRef-OpenLibrary-Factual-Metadata':
        return this.i18n.t('source.factualPolicy');
      case TVMAZE_LICENSE:
        return 'CC BY-SA 4.0';
      case WIKIDATA_LICENSE:
        return 'CC0 1.0';
      default:
        return policy;
    }
  }
}
