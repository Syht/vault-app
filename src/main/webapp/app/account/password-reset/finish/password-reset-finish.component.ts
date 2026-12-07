import { Component, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Router, RouterModule } from '@angular/router';
import { AbstractControl, FormControl, FormGroup, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import SharedModule from 'app/shared/shared.module';
import PasswordStrengthBarComponent from '../../password/password-strength-bar/password-strength-bar.component';
import { PasswordResetInitService } from '../init/password-reset-init.service';
import { PasswordResetFinishService } from './password-reset-finish.service';
import { finalize } from 'rxjs';

function passwordBytes(control: AbstractControl): ValidationErrors | null {
  return new TextEncoder().encode(String(control.value)).length <= 72 ? null : { passwordBytes: true };
}

@Component({
  standalone: true,
  selector: 'jhi-password-reset-finish',
  imports: [SharedModule, RouterModule, ReactiveFormsModule, PasswordStrengthBarComponent],
  templateUrl: './password-reset-finish.component.html',
})
export default class PasswordResetFinishComponent {
  success = signal(false);
  error = signal('');
  resendMessage = signal('');
  busy = signal(false);
  form = new FormGroup({
    email: new FormControl((inject(Router).getCurrentNavigation()?.extras.state?.['email'] as string | undefined) ?? '', {
      nonNullable: true,
      validators: [Validators.required, Validators.email, Validators.minLength(5), Validators.maxLength(254)],
    }),
    code: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.pattern('^[0-9]{6}$')] }),
    password: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.minLength(4), Validators.maxLength(100), passwordBytes],
    }),
    confirmPassword: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
  });
  private service = inject(PasswordResetFinishService);
  private initService = inject(PasswordResetInitService);
  finishReset(): void {
    if (this.form.invalid || this.busy()) return;
    const { email, code, password, confirmPassword } = this.form.getRawValue();
    if (password !== confirmPassword) {
      this.error.set('The passwords do not match.');
      return;
    }
    this.error.set('');
    this.busy.set(true);
    this.service
      .save(email, code, password)
      .pipe(finalize(() => this.busy.set(false)))
      .subscribe({
        next: () => {
          this.form.controls.password.reset();
          this.form.controls.confirmPassword.reset();
          this.form.controls.code.reset();
          this.success.set(true);
        },
        error: (response: HttpErrorResponse) =>
          this.error.set(
            response.error?.message === 'error.passwordRecovery.invalidRequest'
              ? 'Check the email, code and password format.'
              : 'Password recovery failed. The code may be invalid, expired or temporarily limited. Check your details and try again.',
          ),
      });
  }
  resend(): void {
    if (this.busy()) return;
    if (this.form.controls.email.invalid) {
      this.error.set('Enter a valid email address.');
      return;
    }
    this.error.set('');
    this.resendMessage.set('');
    this.busy.set(true);
    this.initService
      .save(this.form.controls.email.value)
      .pipe(finalize(() => this.busy.set(false)))
      .subscribe({
        next: () => this.resendMessage.set('If eligible, a code has been requested. Please allow at least 60 seconds between requests.'),
        error: () => this.error.set('The request could not be processed. Please try again.'),
      });
  }
}
