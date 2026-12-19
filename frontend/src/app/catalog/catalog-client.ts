import { Injectable } from '@angular/core';
import { invoke } from '@tauri-apps/api/core';
import type {
  CatalogPage,
  ReadSortRequest,
  ReplaceSortRequest,
  SortKey,
  ConfirmIdentityRequest,
  IdentityReview,
  ReviewIdentityRequest,
  FieldWarning,
  ValidateCatalogDraftRequest,
  CatalogQuery,
  CoverEdit,
  CoverReplacement,
  LibraryCreationCover,
  LibraryQuery,
  TrackingChange,
  Media,
  MediaInput,
  ProfileContext,
  LibraryAddResult,
} from '../native/generated/contracts';
@Injectable({ providedIn: 'root' })
export class CatalogClient {
  reviewIdentity(request: ReviewIdentityRequest): Promise<IdentityReview> {
    return invoke('review_identity', { request });
  }
  confirmIdentity(request: ConfirmIdentityRequest): Promise<Media> {
    return invoke('confirm_identity', { request });
  }
  validateDraft(request: ValidateCatalogDraftRequest): Promise<FieldWarning[]> {
    return invoke('validate_catalog_draft', { request });
  }
  readSort(request: ReadSortRequest): Promise<SortKey[]> {
    return invoke('read_sort', { request });
  }
  replaceSort(request: ReplaceSortRequest): Promise<void> {
    return invoke('replace_sort', { request });
  }
  list(query: CatalogQuery): Promise<CatalogPage> {
    return invoke('list_catalog', { request: { query } });
  }
  get(id: string): Promise<Media> {
    return invoke('get_media', { request: { id } });
  }
  create(input: MediaInput, cover?: CoverReplacement): Promise<Media> {
    return invoke('create_media', { request: { input, ...(cover ? { cover } : {}) } });
  }
  update(id: string, input: MediaInput, cover?: CoverEdit): Promise<Media> {
    return invoke('update_media', { request: { id, input, ...(cover ? { cover } : {}) } });
  }
  delete(id: string): Promise<void> {
    return invoke('delete_media', { request: { id } });
  }
  listLibrary(query: LibraryQuery, expected: ProfileContext): Promise<CatalogPage> {
    return invoke('list_library', { request: { query, expected } });
  }
  add(id: string, expected: ProfileContext): Promise<LibraryAddResult> {
    return invoke('add_to_library', { request: { id, expected } });
  }
  createAndAdd(
    input: MediaInput,
    expected: ProfileContext,
    cover?: LibraryCreationCover,
  ): Promise<LibraryAddResult> {
    return invoke('create_and_add_to_library', {
      request: { input, expected, ...(cover ? { cover } : {}) },
    });
  }
  removeFromLibrary(id: string, expected: ProfileContext): Promise<void> {
    return invoke('remove_from_library', { request: { id, expected } });
  }
  updateTracking(
    entry_id: string,
    expected: ProfileContext,
    change: TrackingChange,
  ): Promise<Media> {
    return invoke('update_library_tracking', { request: { entry_id, expected, change } });
  }
  updatePersonalCover(
    entry_id: string,
    expected: ProfileContext,
    cover: CoverEdit,
  ): Promise<Media> {
    return invoke('update_personal_cover', { request: { entry_id, expected, cover } });
  }
  genres(): Promise<string[]> {
    return invoke('list_genres');
  }
}
