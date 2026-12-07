import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideRouter, Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import RegisterComponent from './register.component';
import { RegisterService } from './register.service';

describe('RegisterComponent', () => {
  beforeEach(() =>
    TestBed.configureTestingModule({ imports: [RegisterComponent], providers: [provideHttpClient(), provideRouter([])] }).overrideTemplate(
      RegisterComponent,
      '',
    ),
  );
  it('submits without password and navigates to activation with email', () => {
    const comp = TestBed.createComponent(RegisterComponent).componentInstance;
    const save = jest.spyOn(TestBed.inject(RegisterService), 'save').mockReturnValue(of({}));
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    comp.registerForm.setValue({ login: 'user', email: 'user@example.com' });
    comp.register();
    expect(save).toHaveBeenCalledWith({ login: 'user', email: 'user@example.com', langKey: 'en' });
    expect(navigate).toHaveBeenCalledWith(['/account/activate'], { state: { email: 'user@example.com' } });
  });
  it('reports SMTP failure', () => {
    const comp = TestBed.createComponent(RegisterComponent).componentInstance;
    jest.spyOn(TestBed.inject(RegisterService), 'save').mockReturnValue(throwError(() => ({ status: 503 })));
    comp.registerForm.setValue({ login: 'user', email: 'user@example.com' });
    comp.register();
    expect(comp.error()).toContain('unavailable');
  });
});

describe('RegisterComponent template', () => {
  it('associates the username label with its unique registration field', async () => {
    await TestBed.configureTestingModule({
      imports: [RegisterComponent],
      providers: [provideHttpClient(), provideRouter([])],
    }).compileComponents();
    const fixture = TestBed.createComponent(RegisterComponent);
    fixture.detectChanges();
    const label: HTMLLabelElement = fixture.nativeElement.querySelector('label[for="register-login"]');
    const field: HTMLInputElement = fixture.nativeElement.querySelector('input[data-cy="username"]');
    expect(label.htmlFor).toBe(field.id);
    expect(field.id).toBe('register-login');
  });
});
