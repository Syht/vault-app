import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { FontAwesomeModule } from '@fortawesome/angular-fontawesome';
import { faArrowUpRightFromSquare, faDatabase } from '@fortawesome/free-solid-svg-icons';

import { WORK_FIELDS } from './catalog-work-fields';
import { ExternalRights, WorkProvenance } from './external-media.service';

const FIELD_LABELS: Readonly<Record<string, string>> = {
  title: 'Title',
  description: 'Description',
  releaseState: 'Release status',
  releaseDate: 'Release date',
  endDate: 'End date',
  genres: 'Genres',
  ...Object.fromEntries(
    Object.values(WORK_FIELDS)
      .flat()
      .map(field => [field.name, field.label]),
  ),
};

const LICENSE_LINKS: Readonly<Partial<Record<string, string>>> = {
  'CC0-1.0': 'https://creativecommons.org/publicdomain/zero/1.0/',
  'CC-BY-4.0': 'https://creativecommons.org/licenses/by/4.0/',
  'CC-BY-SA-4.0': 'https://creativecommons.org/licenses/by-sa/4.0/',
  'LicenseRef-OpenLibrary-Factual-Metadata': 'https://openlibrary.org/developers/licensing',
};

interface SourceGroup extends ExternalRights {
  readonly key: string;
  readonly label: string;
  readonly scope: string;
  readonly current: string[];
  readonly edited: string[];
}

@Component({
  selector: 'jhi-data-sources',
  standalone: true,
  imports: [FontAwesomeModule],
  templateUrl: './data-sources.component.html',
  styleUrl: './data-sources.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DataSourcesComponent {
  readonly sources = input.required<readonly WorkProvenance[]>();
  readonly preview = input(false);
  protected readonly databaseIcon = faDatabase;
  protected readonly linkIcon = faArrowUpRightFromSquare;
  protected readonly licenses = LICENSE_LINKS;
  protected readonly groups = computed(() => {
    const groups = new Map<string, SourceGroup>();
    for (const source of this.sources()) {
      for (const [field, rights] of Object.entries(source.fields)) {
        const label = FIELD_LABELS[field];
        if (!label) continue;
        const key = JSON.stringify([source.provider, source.granularity, rights.sourceUrl, rights.license, rights.attribution]);
        const group = groups.get(key) ?? { ...rights, key, label: source.label, scope: source.granularity, current: [], edited: [] };
        (rights.modified ? group.edited : group.current).push(label);
        groups.set(key, group);
      }
    }
    return Array.from(groups.values());
  });

  protected externalUrl(value: string): string | null {
    try {
      const url = new URL(value);
      return url.protocol === 'https:' ? url.href : null;
    } catch {
      return null;
    }
  }

  protected licenseLabel(license: string): string {
    return license === 'LicenseRef-OpenLibrary-Factual-Metadata' ? 'Open Library factual metadata' : license;
  }
}
