import { HTTP_INTERCEPTORS, provideHttpClient, withInterceptorsFromDi } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { AccountService } from 'app/core/auth/account.service';
import { StateStorageService } from 'app/core/auth/state-storage.service';
import { ApplicationConfigService } from 'app/core/config/application-config.service';
import { AuthInterceptor } from 'app/core/interceptor/auth.interceptor';
import { CatalogCoverService } from './catalog-cover.service';
import { CatalogService } from './catalog.service';

describe('CatalogCoverService', () => {
  const endpoint = '/vault/api/catalog/21';
  const personalEndpoint = '/vault/api/library/entries/21/cover';
  const cover = new Blob(['image'], { type: 'image/png' });
  let http: HttpTestingController;
  let covers: CatalogCoverService;
  let storage: StateStorageService;
  const create = jest.fn();
  const revoke = jest.fn();
  const originalCreate = Object.getOwnPropertyDescriptor(URL, 'createObjectURL');
  const originalRevoke = Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL');

  beforeEach(() => {
    create.mockReset();
    revoke.mockReset();
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: create });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: revoke });
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptorsFromDi()),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: HTTP_INTERCEPTORS, useClass: AuthInterceptor, multi: true },
      ],
    });
    TestBed.inject(ApplicationConfigService).setEndpointPrefix('/vault/');
    covers = TestBed.inject(CatalogCoverService);
    storage = TestBed.inject(StateStorageService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    storage.clearAuthenticationToken();
    http.verify();
    if (originalCreate) {
      Object.defineProperty(URL, 'createObjectURL', originalCreate);
    } else {
      Reflect.deleteProperty(URL, 'createObjectURL');
    }
    if (originalRevoke) {
      Object.defineProperty(URL, 'revokeObjectURL', originalRevoke);
    } else {
      Reflect.deleteProperty(URL, 'revokeObjectURL');
    }
  });

  function signIn(login: string): void {
    storage.storeAuthenticationToken(`test-token-${login}`, false);
    TestBed.inject(AccountService).authenticate({
      login,
      activated: true,
      authorities: ['ROLE_USER'],
      email: '',
      firstName: '',
      lastName: '',
      langKey: 'en',
      imageUrl: null,
    });
  }

  it('shares one authenticated request and revokes the Blob after the last viewer leaves', () => {
    signIn('first');
    create.mockReturnValue('blob:first');
    const a = jest.fn();
    const b = jest.fn();
    const first = covers.watch(21).subscribe(a);
    const second = covers.watch(21).subscribe(b);

    const request = http.expectOne({ method: 'GET', url: `${endpoint}/cover` });
    expect(request.request.responseType).toBe('blob');
    expect(request.request.headers.get('Authorization')).toBe('Bearer test-token-first');
    request.flush(cover);
    expect(create).toHaveBeenCalledTimes(1);
    expect(a).toHaveBeenLastCalledWith('blob:first');
    expect(b).toHaveBeenLastCalledWith('blob:first');

    first.unsubscribe();
    expect(revoke).not.toHaveBeenCalled();
    second.unsubscribe();
    expect(revoke).toHaveBeenCalledWith('blob:first');
  });

  it('switches sessions without retaining the prior Blob and cancels in-flight work on logout', () => {
    signIn('first');
    create.mockReturnValue('blob:first');
    const next = jest.fn();
    const view = covers.watch(21).subscribe(next);
    http.expectOne(`${endpoint}/cover`).flush(cover);
    expect(next).toHaveBeenLastCalledWith('blob:first');

    signIn('second');
    expect(revoke).toHaveBeenCalledWith('blob:first');
    expect(next).toHaveBeenLastCalledWith(null);
    const pending = http.expectOne(`${endpoint}/cover`);
    expect(pending.request.headers.get('Authorization')).toBe('Bearer test-token-second');

    storage.clearAuthenticationToken();
    TestBed.inject(AccountService).authenticate(null);
    expect(pending.cancelled).toBe(true);
    expect(next).toHaveBeenLastCalledWith(null);
    http.expectNone(`${endpoint}/cover`);
    view.unsubscribe();
  });

  it('refreshes active viewers on replacement and clears them on removal after the PUT succeeds', () => {
    signIn('first');
    const catalog = TestBed.inject(CatalogService);
    const media = { title: 'Cloud Cities', mediaType: 'comics', releaseState: 'COMPLETE' } as const;
    const next = jest.fn();
    const view = covers.watch(21).subscribe(next);
    create.mockReturnValueOnce('blob:old').mockReturnValueOnce('blob:new');
    http.expectOne(`${endpoint}/cover`).flush(cover);
    catalog.replace('21', { ...media, coverAction: 'REPLACE', coverImage: 'new' }).subscribe();
    expect(next).toHaveBeenLastCalledWith('blob:old');
    http.expectOne({ method: 'PUT', url: endpoint }).flush({ ...media, id: 21, hasCover: true, hasPersonalCover: false });

    expect(revoke).toHaveBeenCalledWith('blob:old');
    http.expectOne(`${endpoint}/cover`).flush(cover);
    expect(next).toHaveBeenLastCalledWith('blob:new');

    catalog.replace('21', { ...media, coverAction: 'REMOVE' }).subscribe();
    http.expectOne({ method: 'PUT', url: endpoint }).flush({ ...media, id: 21, hasCover: false, hasPersonalCover: false });
    expect(revoke).toHaveBeenCalledWith('blob:new');
    expect(next).toHaveBeenLastCalledWith(null);
    http.expectNone(`${endpoint}/cover`);
    view.unsubscribe();
  });

  it('returns a fallback on a missing cover', () => {
    signIn('first');
    const next = jest.fn();
    const view = covers.watch(21).subscribe(next);
    http.expectOne(`${endpoint}/cover`).flush(null, { status: 404, statusText: 'Not Found' });
    expect(next).toHaveBeenLastCalledWith(null);
    expect(create).not.toHaveBeenCalled();
    view.unsubscribe();
  });

  it('shares the personal request across viewers and restores the shared cover after removing it', () => {
    signIn('first');
    const first = jest.fn();
    const second = jest.fn();
    const views = [covers.watchPreferred(21, true, true).subscribe(first), covers.watchPreferred(21, true, true).subscribe(second)];
    http.expectNone(`${endpoint}/cover`);
    create.mockReturnValueOnce('blob:personal').mockReturnValueOnce('blob:shared');
    http.expectOne(personalEndpoint).flush(cover);
    expect(first).toHaveBeenLastCalledWith('blob:personal');
    expect(second).toHaveBeenLastCalledWith('blob:personal');

    covers.removePersonal(21).subscribe();
    http.expectOne({ method: 'DELETE', url: personalEndpoint }).flush(null);
    expect(revoke).toHaveBeenCalledWith('blob:personal');
    http.expectOne(`${endpoint}/cover`).flush(cover);
    expect(first).toHaveBeenLastCalledWith('blob:shared');
    expect(second).toHaveBeenLastCalledWith('blob:shared');
    views.forEach(view => view.unsubscribe());
  });

  it('cancels the private request and ignores a late mutation after an account switch', () => {
    signIn('first');
    const next = jest.fn();
    const view = covers.watchPreferred(21, false, false).subscribe(next);
    http.expectNone(personalEndpoint);
    const file = new File(['image'], 'cover.png', { type: 'image/png' });
    covers.replacePersonal(21, file).subscribe();
    const first = http.expectOne({ method: 'PUT', url: personalEndpoint });
    expect(first.request.body).toBe(file);
    expect(first.request.headers.get('Content-Type')).toBe('image/png');
    first.flush(null);
    const personal = http.expectOne({ method: 'GET', url: personalEndpoint });
    covers.removePersonal(21).subscribe();
    const lateRemoval = http.expectOne({ method: 'DELETE', url: personalEndpoint });

    signIn('second');
    expect(personal.cancelled).toBe(true);
    expect(next).toHaveBeenLastCalledWith(null);
    covers.replacePersonal(21, file).subscribe();
    http.expectOne({ method: 'PUT', url: personalEndpoint }).flush(null);
    const replacement = http.expectOne({ method: 'GET', url: personalEndpoint });
    expect(replacement.request.headers.get('Authorization')).toBe('Bearer test-token-second');
    create.mockReturnValueOnce('blob:second');
    replacement.flush(cover);

    lateRemoval.flush(null);
    expect(next).toHaveBeenLastCalledWith('blob:second');
    expect(revoke).not.toHaveBeenCalled();

    storage.clearAuthenticationToken();
    TestBed.inject(AccountService).authenticate(null);
    signIn('second');
    expect(revoke).toHaveBeenCalledWith('blob:second');
    expect(next).toHaveBeenLastCalledWith(null);
    http.expectNone(personalEndpoint);
    view.unsubscribe();
  });

  it('falls back to the shared cover when the personal image no longer exists', () => {
    signIn('first');
    const next = jest.fn();
    const view = covers.watchPreferred(21, true, true).subscribe(next);
    http.expectOne(personalEndpoint).flush(null, { status: 404, statusText: 'Not Found' });
    create.mockReturnValueOnce('blob:shared');
    http.expectOne(`${endpoint}/cover`).flush(cover);
    expect(next).toHaveBeenLastCalledWith('blob:shared');
    view.unsubscribe();
  });

  it('uses the latest personal cover change when a view enters the viewport later', () => {
    signIn('first');
    const file = new File(['cover'], 'cover.png', { type: 'image/png' });
    covers.replacePersonal(21, file).subscribe();
    http.expectOne({ method: 'PUT', url: personalEndpoint }).flush(null);

    const next = jest.fn();
    const view = covers.watchPreferred(21, false, false).subscribe(next);
    create.mockReturnValueOnce('blob:personal');
    http.expectOne({ method: 'GET', url: personalEndpoint }).flush(cover);
    expect(next).toHaveBeenLastCalledWith('blob:personal');
    view.unsubscribe();

    covers.removePersonal(21).subscribe();
    http.expectOne({ method: 'DELETE', url: personalEndpoint }).flush(null);
    const afterRemoval = covers.watchPreferred(21, true, true).subscribe(next);
    http.expectNone({ method: 'GET', url: personalEndpoint });
    create.mockReturnValueOnce('blob:shared');
    http.expectOne(`${endpoint}/cover`).flush(cover);
    expect(next).toHaveBeenLastCalledWith('blob:shared');
    afterRemoval.unsubscribe();

    signIn('second');
    const nextAccount = covers.watchPreferred(21, true, false).subscribe(next);
    const request = http.expectOne({ method: 'GET', url: personalEndpoint });
    expect(request.request.headers.get('Authorization')).toBe('Bearer test-token-second');
    nextAccount.unsubscribe();
  });
});
