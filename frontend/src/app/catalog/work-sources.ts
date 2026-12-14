import { Component, input } from '@angular/core';
import type {
  ExternalFieldCode,
  ExternalAttribution,
  ExternalOfferedFields,
  ExternalSource,
} from '../native/generated/contracts';

@Component({
  selector: 'app-work-sources',
  template: `
    <ul class="sources">
      @for (source of sources(); track source.reference.external_id) {
        <li>
          <strong>Open Library {{ source.reference.namespace }}</strong>
          <span class="source-url">{{ source.canonical_url }}</span>
          @if (source.attributions.length) {
            @let credit = commonCredit(source.attributions);
            @if (credit) {
              <small>{{ credit.credit }} · {{ policyLabel(credit.rights_policy) }}</small>
            }
            <ul class="attributions">
              @for (attribution of source.attributions; track attribution.field) {
                <li>
                  {{ labels[attribution.field] }}
                  @if (offered(); as facts) {
                    <span class="offered-value">{{ facts[attribution.field] }}</span>
                  }
                  @if (attribution.modified) {
                    <span class="modified">Edited in Vault</span>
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
          } @else {
            <p class="matching">Used to match this work.</p>
          }
        </li>
      }
    </ul>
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
      border-block-start: 1px solid var(--border);
      padding-block-start: 0.5rem;
    }
    .attributions {
      margin-block-start: 0.45rem;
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
  protected readonly labels: Record<ExternalFieldCode, string> = {
    title: 'Title',
    author: 'Author',
    edition: 'Edition',
    page_count: 'Pages',
  };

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
    return policy === 'LicenseRef-OpenLibrary-Factual-Metadata'
      ? 'Vault factual metadata policy'
      : policy;
  }
}
