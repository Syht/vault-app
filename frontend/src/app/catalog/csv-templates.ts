import { Component, inject } from '@angular/core';
import { I18n } from '../i18n/i18n';

@Component({
  selector: 'app-csv-templates',
  template: `
    <details>
      <summary>{{ i18n.t('catalog.csvTemplates') }}</summary>
      <ul>
        @for (template of templates; track template.file) {
          <li>
            <a [href]="'csv-templates/' + template.file + '.csv'" download>
              {{ i18n.t(template.label) }}
            </a>
          </li>
        }
      </ul>
    </details>
  `,
  styles: `
    :host {
      min-width: 0;
    }
    summary,
    a {
      color: var(--accent);
    }
    summary {
      cursor: pointer;
      min-height: 2.75rem;
      align-content: center;
    }
    ul {
      display: flex;
      flex-wrap: wrap;
      gap: 0.35rem 1rem;
      padding: 0;
      margin: 0.25rem 0;
      list-style: none;
    }
    a {
      display: inline-flex;
      min-height: 2.75rem;
      align-items: center;
    }
  `,
})
export class CsvTemplates {
  protected readonly i18n = inject(I18n);
  protected readonly templates = [
    { file: 'book', label: 'catalog.csvBook' },
    { file: 'film', label: 'catalog.csvFilm' },
    { file: 'series', label: 'catalog.csvSeries' },
    { file: 'anime', label: 'catalog.csvAnime' },
    { file: 'manga', label: 'catalog.csvManga' },
    { file: 'comics', label: 'catalog.csvComics' },
    { file: 'mixed', label: 'catalog.csvMixed' },
  ] as const;
}
