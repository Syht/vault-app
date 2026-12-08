import { Component, computed, input } from '@angular/core';

import { MEDIA_TYPES } from 'app/config/media-types';

@Component({
  standalone: true,
  selector: 'jhi-catalog',
  template: `
    <div class="vault-page">
      <h1>Catalog</h1>
      @if (category(); as label) {
        <p class="vault-page-description">{{ label }}</p>
      }
      <p class="vault-page-description">Catalog browsing is coming soon.</p>
    </div>
  `,
})
export default class CatalogComponent {
  readonly mediaType = input<string>();
  protected readonly category = computed(() => MEDIA_TYPES.find(media => media.value === this.mediaType())?.label);
}
