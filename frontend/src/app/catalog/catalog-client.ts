import { Injectable } from '@angular/core';
import { invoke } from '@tauri-apps/api/core';
import type {
  CatalogPage,
  CatalogQuery,
  Media,
  MediaInput,
  ProfileContext,
  LibraryAddResult,
} from '../native/generated/contracts';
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
  listLibrary(
    query: Pick<CatalogQuery, 'title' | 'media_type' | 'page' | 'size'>,
    expected: ProfileContext,
  ): Promise<CatalogPage> {
    return invoke('list_library', { request: { query, expected } });
  }
  add(id: string, expected: ProfileContext): Promise<LibraryAddResult> {
    return invoke('add_to_library', { request: { id, expected } });
  }
  createAndAdd(input: MediaInput, expected: ProfileContext): Promise<LibraryAddResult> {
    return invoke('create_and_add_to_library', { request: { input, expected } });
  }
  removeFromLibrary(id: string, expected: ProfileContext): Promise<void> {
    return invoke('remove_from_library', { request: { id, expected } });
  }
  genres(): Promise<string[]> {
    return invoke('list_genres');
  }
}
