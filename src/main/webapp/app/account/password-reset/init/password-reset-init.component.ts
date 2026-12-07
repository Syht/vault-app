import { AfterViewInit, Component, DestroyRef, ElementRef, inject, signal, viewChild } from '@angular/core';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import SharedModule from 'app/shared/shared.module';

import { Router, RouterModule } from '@angular/router';
import { finalize } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { PasswordResetInitService } from './password-reset-init.service';

@Component({
  standalone: true,
  selector: 'jhi-password-reset-init',
  imports: [SharedModule, FormsModule, ReactiveFormsModule, RouterModule],
  templateUrl: './password-reset-init.component.html',
})
export default class PasswordResetInitComponent implements AfterViewInit {
  email = viewChild.required<ElementRef>('email');

  busy = signal(false);
  error = signal(false);
  resetRequestForm;

  private destroyRef = inject(DestroyRef);
  private router = inject(Router);
  private passwordResetInitService = inject(PasswordResetInitService);
  private fb = inject(FormBuilder);

  constructor() {
    this.resetRequestForm = this.fb.group({
      email: ['', [Validators.required, Validators.minLength(5), Validators.maxLength(254), Validators.email]],
    });
  }

  ngAfterViewInit(): void {
    this.email().nativeElement.focus();
  }

  requestReset(): void {
    if (this.busy() || this.resetRequestForm.invalid) return;
    const email = this.resetRequestForm.get(['email'])!.value as string;
    this.busy.set(true);
    this.passwordResetInitService
      .save(email)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.busy.set(false)),
      )
      .subscribe({
        next: () => {
          void this.router.navigate(['/account/reset/finish'], { state: { email } });
        },
        error: () => this.error.set(true),
      });
  }
}
