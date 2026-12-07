import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideRouter, Router } from '@angular/router';
import { of, Subject, throwError } from 'rxjs';
import { TextEncoder } from 'util';
import PasswordResetFinishComponent from './password-reset-finish.component';
import { PasswordResetFinishService } from './password-reset-finish.service';
import { PasswordResetInitService } from '../init/password-reset-init.service';

describe('PasswordResetFinishComponent', () => {
  beforeAll(() => Object.defineProperty(globalThis, 'TextEncoder', { value: TextEncoder, configurable: true }));
  beforeEach(() =>
    TestBed.configureTestingModule({
      imports: [PasswordResetFinishComponent],
      providers: [provideHttpClient(), provideRouter([])],
    }).overrideTemplate(PasswordResetFinishComponent, ''),
  );

  it('prefills the navigation email and permits direct visits', () => {
    const router = TestBed.inject(Router);
    jest.spyOn(router, 'getCurrentNavigation').mockReturnValue({ extras: { state: { email: 'user@example.com' } } } as never);
    expect(TestBed.createComponent(PasswordResetFinishComponent).componentInstance.form.controls.email.value).toBe('user@example.com');
    jest.spyOn(router, 'getCurrentNavigation').mockReturnValue(null);
    expect(TestBed.createComponent(PasswordResetFinishComponent).componentInstance.form.controls.email.value).toBe('');
  });

  it('does not send an activation while resend is pending', () => {
    const comp = TestBed.createComponent(PasswordResetFinishComponent).componentInstance;
    const service = TestBed.inject(PasswordResetInitService);
    const pending = new Subject<unknown>();
    jest.spyOn(service, 'save').mockReturnValue(pending);
    const activate = jest.spyOn(TestBed.inject(PasswordResetFinishService), 'save');
    comp.form.setValue({ email: 'user@example.com', code: '000123', password: 'pass1234', confirmPassword: 'pass1234' });
    comp.resend();
    comp.finishReset();
    expect(activate).not.toHaveBeenCalled();
    pending.complete();
    expect(comp.busy()).toBe(false);
  });
  it('preserves leading zeroes and activates', () => {
    const comp = TestBed.createComponent(PasswordResetFinishComponent).componentInstance;
    const activate = jest.spyOn(TestBed.inject(PasswordResetFinishService), 'save').mockReturnValue(of(null));
    comp.form.setValue({ email: 'user@example.com', code: '000123', password: 'pass1234', confirmPassword: 'pass1234' });
    comp.finishReset();
    expect(activate).toHaveBeenCalledWith('user@example.com', '000123', 'pass1234');
    expect(comp.success()).toBe(true);
  });
  it('rejects mismatched passwords', () => {
    const comp = TestBed.createComponent(PasswordResetFinishComponent).componentInstance;
    const activate = jest.spyOn(TestBed.inject(PasswordResetFinishService), 'save');
    comp.form.setValue({ email: 'user@example.com', code: '000123', password: 'pass1234', confirmPassword: 'other' });
    comp.finishReset();
    expect(activate).not.toHaveBeenCalled();
    expect(comp.error()).toContain('match');
  });
  it('handles resend and SMTP errors', () => {
    const comp = TestBed.createComponent(PasswordResetFinishComponent).componentInstance;
    const resend = jest.spyOn(TestBed.inject(PasswordResetInitService), 'save').mockReturnValue(of(null));
    comp.form.controls.email.setValue('user@example.com');
    comp.resend();
    expect(comp.resendMessage()).toContain('If eligible');
    resend.mockReturnValue(throwError(() => ({ status: 503 })));
    comp.resend();
    expect(comp.error()).toContain('could not be processed');
  });
});
