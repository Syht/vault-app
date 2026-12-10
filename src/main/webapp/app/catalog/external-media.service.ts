import { HttpClient, HttpErrorResponse, HttpParams, HttpResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';

import { ApplicationConfigService } from 'app/core/config/application-config.service';
import { LibraryEntry } from 'app/library/library.model';
import { CatalogCoverService } from './catalog-cover.service';
import { CatalogMedia, CatalogMediaWrite } from './catalog.model';

export type WorkType = CatalogMedia['mediaType'];

export interface ExternalReference {
  readonly provider: string;
  readonly namespace: string;
  readonly externalId: string;
  readonly granularity: 'WORK' | 'EDITION' | 'ISSUE' | 'VOLUME' | 'SEASON';
}

export interface ExternalCandidate {
  readonly reference: ExternalReference;
  readonly title: string;
  readonly releaseYear?: number | null;
  readonly authors?: readonly string[] | null;
  readonly suggestedEdition?: { readonly id: string; readonly title: string; readonly language?: string | null } | null;
}

export interface ExternalRights {
  readonly attribution: string;
  readonly license: string;
  readonly sourceUrl: string;
}

export interface ExternalPreview {
  readonly reference: ExternalReference;
  readonly mediaType: WorkType;
  readonly fields: Readonly<Record<string, unknown>>;
  readonly releaseYear?: number | null;
  readonly factsRights: ExternalRights;
  readonly descriptionRights?: ExternalRights | null;
  readonly edition?: ExternalReference | null;
  readonly editionRights?: ExternalRights | null;
  readonly revision: string;
}

export interface ProviderStatus {
  readonly mediaType: WorkType;
  readonly provider: string;
  readonly label: string;
  readonly status: 'READY' | 'DISABLED' | 'MISCONFIGURED';
}

export interface WorkProvenance {
  readonly provider: string;
  readonly label: string;
  readonly granularity: ExternalReference['granularity'];
  readonly fields: Readonly<Record<string, ExternalRights & { readonly modified: boolean }>>;
}

@Injectable({ providedIn: 'root' })
export class ExternalMediaService {
  private readonly http = inject(HttpClient);
  private readonly config = inject(ApplicationConfigService);
  private readonly covers = inject(CatalogCoverService);
  private readonly endpoint = this.config.getEndpointFor('api/external-media');

  providers(): Observable<readonly ProviderStatus[]> {
    return this.http.get<readonly ProviderStatus[]>(this.endpoint + '/providers');
  }

  search(mediaType: WorkType, query: string): Observable<readonly ExternalCandidate[]> {
    return this.http.get<readonly ExternalCandidate[]>(this.endpoint + '/search', {
      params: { mediaType: mediaType.toUpperCase(), query },
    });
  }

  preview(mediaType: WorkType, reference: ExternalReference, editionId?: string): Observable<ExternalPreview> {
    let params = new HttpParams({
      fromObject: {
        mediaType: mediaType.toUpperCase(),
        provider: reference.provider,
        namespace: reference.namespace,
        externalId: reference.externalId,
      },
    });
    if (editionId) {
      params = params.set('editionId', editionId);
    }
    return this.http
      .get<Omit<ExternalPreview, 'mediaType'> & { mediaType: Uppercase<WorkType> }>(this.endpoint + '/preview', { params })
      .pipe(map(preview => ({ ...preview, mediaType: preview.mediaType.toLowerCase() as WorkType })));
  }

  confirm(
    preview: ExternalPreview,
    media: CatalogMediaWrite,
    personalCoverImage?: string,
    descriptionDerivedFromProvider?: boolean,
  ): Observable<HttpResponse<LibraryEntry>> {
    const { reference, revision, edition } = preview;
    const request = this.http.post<LibraryEntry>(
      this.endpoint + '/import',
      {
        reference,
        media,
        revision,
        editionId: edition?.externalId,
        personalCoverImage,
        descriptionDerivedFromProvider,
      },
      { observe: 'response' },
    );
    return this.covers.trackPersonalChange(request, response =>
      response.body && personalCoverImage ? { mediaId: response.body.media.id, hasCover: response.body.media.hasPersonalCover } : undefined,
    );
  }

  provenance(mediaId: number): Observable<readonly WorkProvenance[]> {
    return this.http.get<readonly WorkProvenance[]>(this.config.getEndpointFor(`api/catalog/${mediaId}/provenance`));
  }
}

export function previewChanged(error: unknown): boolean {
  return error instanceof HttpErrorResponse && error.status === 409 && problemKey(error) === 'error.externalMedia.preview_changed';
}

function problemKey(error: HttpErrorResponse): string | undefined {
  const body: unknown = error.error;
  return body !== null && typeof body === 'object' && 'message' in body && typeof body.message === 'string' ? body.message : undefined;
}

export function externalMediaError(error: unknown): string {
  if (error instanceof HttpErrorResponse) {
    switch (error.status) {
      case 429:
        return 'The provider has reached its request limit. Wait before trying again.';
      case 502:
        return problemKey(error) === 'error.externalMedia.invalid_response'
          ? 'The provider returned an invalid response.'
          : 'Could not communicate with the provider. Try again.';
      case 503:
        if (problemKey(error) === 'error.externalMedia.disabled') return 'Online search is disabled for this media type.';
        if (problemKey(error) === 'error.externalMedia.misconfigured') return 'The provider configuration is incomplete.';
        return 'The provider is temporarily unavailable.';
      case 504:
        return 'The provider took too long to respond.';
      case 404:
        return 'The provider no longer has this result.';
      case 422:
        return 'This source does not currently allow importing the metadata.';
      case 409:
        return problemKey(error) === 'error.externalMedia.reference_conflict'
          ? 'This external reference conflicts with an existing catalog work.'
          : 'The work could not be imported because it conflicts with existing data.';
      case 400:
        return 'Check the metadata and the selected edition.';
      default:
        break;
    }
  }
  return 'Could not communicate with the server. Try again.';
}
