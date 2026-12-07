import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivateService } from './activate.service';

describe('ActivateService', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] }));
  it('posts activation and resend payloads', () => {
    const service = TestBed.inject(ActivateService);
    const http = TestBed.inject(HttpTestingController);
    service.activate('user@example.com', '000123', 'password').subscribe();
    const activation = http.expectOne('api/activate');
    expect(activation.request.method).toBe('POST');
    expect(activation.request.body).toEqual({ email: 'user@example.com', code: '000123', newPassword: 'password' });
    activation.flush(null);
    service.resend('user@example.com').subscribe();
    const resend = http.expectOne('api/activate/resend');
    expect(resend.request.body).toEqual({ email: 'user@example.com' });
    resend.flush(null);
    http.verify();
  });
});
