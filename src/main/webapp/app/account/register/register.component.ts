import { Component, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Router, RouterModule } from '@angular/router';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import SharedModule from 'app/shared/shared.module';
import { RegisterService } from './register.service';
import { finalize } from 'rxjs';

@Component({
  standalone: true,
  selector: 'jhi-register',
  imports: [SharedModule, RouterModule, ReactiveFormsModule],
  templateUrl: './register.component.html',
})
export default class RegisterComponent {
  error = signal('');
  busy = signal(false);
  registerForm = new FormGroup({
    login: new FormControl('', {
      nonNullable: true,
      validators: [
        Validators.required,
        Validators.maxLength(50),
        Validators.pattern('^[a-zA-Z0-9!$&*+=?^_`{|}~.-]+@[a-zA-Z0-9-]+(?:\\.[a-zA-Z0-9-]+)*$|^[_.@A-Za-z0-9-]+$'),
      ],
    }),
    email: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.email, Validators.minLength(5), Validators.maxLength(254)],
    }),
  });
  private service = inject(RegisterService);
  private router = inject(Router);
  register(): void {
    if (this.registerForm.invalid || this.busy()) return;
    this.error.set('');
    const { login, email } = this.registerForm.getRawValue();
    this.busy.set(true);
    this.service
      .save({ login, email, langKey: 'en' })
      .pipe(finalize(() => this.busy.set(false)))
      .subscribe({
        next: () => void this.router.navigate(['/account/activate'], { state: { email } }),
        error: (response: HttpErrorResponse) =>
          this.error.set(
            response.status === 503
              ? 'Email confirmation is unavailable. Please try later.'
              : response.status === 409 || response.status === 400
                ? 'Registration could not be completed. Check your details or resume activation.'
                : 'Registration failed. Please try again later.',
          ),
      });
  }
}
