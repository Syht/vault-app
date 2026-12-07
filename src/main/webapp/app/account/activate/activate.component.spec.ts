import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideRouter, Router } from '@angular/router';
import { of, Subject, throwError } from 'rxjs';
import { TextEncoder } from 'util';
import ActivateComponent from './activate.component';
import { ActivateService } from './activate.service';

describe('ActivateComponent', () => {
  beforeAll(() => Object.defineProperty(globalThis, 'TextEncoder', { value: TextEncoder, configurable: true }));
  beforeEach(() =>
    TestBed.configureTestingModule({ imports: [ActivateComponent], providers: [provideHttpClient(), provideRouter([])] }).overrideTemplate(
      ActivateComponent,
      '',
    ),
  );

  it('prefills the navigation email and permits direct visits', () => {
    const router = TestBed.inject(Router);
    jest.spyOn(router, 'getCurrentNavigation').mockReturnValue({ extras: { state: { email: 'user@example.com' } } } as never);
    expect(TestBed.createComponent(ActivateComponent).componentInstance.form.controls.email.value).toBe('user@example.com');
    jest.spyOn(router, 'getCurrentNavigation').mockReturnValue(null);
    expect(TestBed.createComponent(ActivateComponent).componentInstance.form.controls.email.value).toBe('');
  });

  it('does not send an activation while resend is pending', () => {
    const comp = TestBed.createComponent(ActivateComponent).componentInstance;
    const service = TestBed.inject(ActivateService);
    const pending = new Subject<unknown>();
    jest.spyOn(service, 'resend').mockReturnValue(pending);
    const activate = jest.spyOn(service, 'activate');
    comp.form.setValue({ email: 'user@example.com', code: '000123', password: 'pass1234', confirmPassword: 'pass1234' });
    comp.resend();
    comp.activate();
    expect(activate).not.toHaveBeenCalled();
    pending.complete();
    expect(comp.busy()).toBe(false);
  });
  it('preserves leading zeroes and activates', () => {
    const comp = TestBed.createComponent(ActivateComponent).componentInstance;
    const activate = jest.spyOn(TestBed.inject(ActivateService), 'activate').mockReturnValue(of(null));
    comp.form.setValue({ email: 'user@example.com', code: '000123', password: 'pass1234', confirmPassword: 'pass1234' });
    comp.activate();
    expect(activate).toHaveBeenCalledWith('user@example.com', '000123', 'pass1234');
    expect(comp.success()).toBe(true);
  });
  it('rejects mismatched passwords', () => {
    const comp = TestBed.createComponent(ActivateComponent).componentInstance;
    const activate = jest.spyOn(TestBed.inject(ActivateService), 'activate');
    comp.form.setValue({ email: 'user@example.com', code: '000123', password: 'pass1234', confirmPassword: 'other' });
    comp.activate();
    expect(activate).not.toHaveBeenCalled();
    expect(comp.error()).toContain('match');
  });
  it('handles resend and SMTP errors', () => {
    const comp = TestBed.createComponent(ActivateComponent).componentInstance;
    const resend = jest.spyOn(TestBed.inject(ActivateService), 'resend').mockReturnValue(of(null));
    comp.form.controls.email.setValue('user@example.com');
    comp.resend();
    expect(comp.resendMessage()).toContain('If eligible');
    resend.mockReturnValue(throwError(() => ({ status: 503 })));
    comp.resend();
    expect(comp.error()).toContain('unavailable');
  });
});
