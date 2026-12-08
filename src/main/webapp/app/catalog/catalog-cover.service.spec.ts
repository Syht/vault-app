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
    http.expectOne({ method: 'PUT', url: endpoint }).flush({ ...media, id: 21, hasCover: true });

    expect(revoke).toHaveBeenCalledWith('blob:old');
    http.expectOne(`${endpoint}/cover`).flush(cover);
    expect(next).toHaveBeenLastCalledWith('blob:new');

    catalog.replace('21', { ...media, coverAction: 'REMOVE' }).subscribe();
    http.expectOne({ method: 'PUT', url: endpoint }).flush({ ...media, id: 21, hasCover: false });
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
});
