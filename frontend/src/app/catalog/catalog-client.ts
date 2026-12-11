import { Injectable } from '@angular/core';
import { invoke } from '@tauri-apps/api/core';
import type { CatalogPage, CatalogQuery, Media, MediaInput } from '../native/generated/contracts';
@Injectable({ providedIn: 'root' })
export class CatalogClient {
  list(query: CatalogQuery): Promise<CatalogPage> {
    return invoke('list_catalog', { request: { query } });
  }
  get(id: string): Promise<Media> {
    return invoke('get_media', { request: { id } });
  }
  create(input: MediaInput): Promise<Media> {
    return invoke('create_media', { request: { input } });
  }
  update(id: string, input: MediaInput): Promise<Media> {
    return invoke('update_media', { request: { id, input } });
  }
  delete(id: string): Promise<void> {
    return invoke('delete_media', { request: { id } });
  }
  genres(): Promise<string[]> {
    return invoke('list_genres');
  }
}
