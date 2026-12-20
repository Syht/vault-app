import { Injectable } from '@angular/core';
import { invoke } from '@tauri-apps/api/core';
import type {
  CatalogPage,
  CsvExportResult,
  CsvImportPreview,
  CsvDecision,
  CollectionSummary,
  CollectionChange,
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
  ListCatalogRequest,
  ListLibraryRequest,
  TrackingChange,
  Media,
  MediaInput,
  ProfileContext,
  LibraryAddResult,
  ChangeSagaRequest,
  SagaDetail,
  SagaSummary,
  WorkSagaChanges,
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
  listSagas(work_id: string | null = null, search: string | null = null): Promise<SagaSummary[]> {
    return invoke('list_sagas', { request: { work_id, search } });
  }
  readSaga(saga_id: string): Promise<SagaDetail> {
    return invoke('read_saga', { request: { saga_id } });
  }
  changeSaga(request: ChangeSagaRequest): Promise<string> {
    return invoke('change_saga', { request });
  }
  listCollections(
    expected: ProfileContext,
    entry_id: string | null = null,
  ): Promise<CollectionSummary[]> {
    return invoke('list_collections', { request: { expected, entry_id } });
  }
  changeCollection(expected: ProfileContext, change: CollectionChange): Promise<void> {
    return invoke('change_collection', { request: { expected, change } });
  }
  list(query: CatalogQuery): Promise<CatalogPage> {
    return invoke('list_catalog', { request: { query } });
  }
  exportCsv(query: CatalogQuery): Promise<CsvExportResult> {
    return invoke('export_catalog_csv', { request: { query } });
  }
  prepareCsv(): Promise<CsvImportPreview | null> {
    return invoke('prepare_catalog_csv');
  }
  async prepareDroppedCsv(file: File): Promise<CsvImportPreview> {
    const name = JSON.stringify(file.name).replace(
      /[^\x20-\x7e]/g,
      (character) => `\\u${character.charCodeAt(0).toString(16).padStart(4, '0')}`,
    );
    return invoke('prepare_dropped_catalog_csv', await file.arrayBuffer(), {
      headers: { 'x-vault-csv-name': name },
    });
  }
  applyCsv(token: string, decisions: CsvDecision[]): Promise<number> {
    return invoke('apply_catalog_csv', { token, decisions });
  }
  pickCatalog(request: ListCatalogRequest): Promise<string | null> {
    return invoke('pick_catalog', { request });
  }
  pickLibrary(request: ListLibraryRequest): Promise<string | null> {
    return invoke('pick_library', { request });
  }
  get(id: string): Promise<Media> {
    return invoke('get_media', { request: { id } });
  }
  create(input: MediaInput, cover?: CoverReplacement, sagas?: WorkSagaChanges): Promise<Media> {
    return invoke('create_media', {
      request: { input, ...(cover ? { cover } : {}), ...(sagas ? { sagas } : {}) },
    });
  }
  update(
    id: string,
    input: MediaInput,
    cover?: CoverEdit,
    sagas?: WorkSagaChanges,
  ): Promise<Media> {
    return invoke('update_media', {
      request: { id, input, ...(cover ? { cover } : {}), ...(sagas ? { sagas } : {}) },
    });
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
    sagas?: WorkSagaChanges,
  ): Promise<LibraryAddResult> {
    return invoke('create_and_add_to_library', {
      request: { input, expected, ...(cover ? { cover } : {}), ...(sagas ? { sagas } : {}) },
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
