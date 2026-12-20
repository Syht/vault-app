import { Component, inject } from '@angular/core';
import { I18n } from '../i18n/i18n';

@Component({
  selector: 'app-csv-templates',
  template: `
    <ul>
      @for (template of templates; track template.file) {
        <li>
          <a
            class="secondary bordered-control"
            [href]="'csv-templates/' + template.file + '.csv'"
            download
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              aria-hidden="true"
            >
              <path d="M12 3v12m-4-4 4 4 4-4M5 16v4h14v-4" />
            </svg>
            {{ i18n.t(template.label) }}
          </a>
        </li>
      }
    </ul>
  `,
  styles: `
    :host {
      min-width: 0;
    }
    ul {
      display: flex;
      flex-wrap: wrap;
      gap: 0.35rem 1rem;
      padding: 0;
      margin: 0.25rem 0;
      list-style: none;
    }
    svg {
      width: 0.9rem;
      flex: none;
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
