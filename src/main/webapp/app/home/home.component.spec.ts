import { ComponentFixture, TestBed, waitForAsync } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faArrowRight, faSwatchbook } from '@fortawesome/free-solid-svg-icons';

import { AccountService } from 'app/core/auth/account.service';
import { Account } from 'app/core/auth/account.model';

import HomeComponent from './home.component';

describe('Home Component', () => {
  let fixture: ComponentFixture<HomeComponent>;
  let home: HTMLElement;
  let accountService: AccountService;
  const account: Account = {
    activated: true,
    authorities: [],
    email: '',
    firstName: null,
    langKey: '',
    lastName: null,
    login: 'login',
    imageUrl: null,
  };

  beforeEach(waitForAsync(() => {
    TestBed.configureTestingModule({
      imports: [HomeComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    }).compileComponents();
  }));

  beforeEach(() => {
    TestBed.inject(FaIconLibrary).addIcons(faArrowRight, faSwatchbook);
    accountService = TestBed.inject(AccountService);
    fixture = TestBed.createComponent(HomeComponent);
    home = fixture.nativeElement;
  });

  it('updates the welcome and catalog action when the user signs in or out', () => {
    fixture.detectChanges();
    expect(home.textContent).toContain('Welcome to Vault');
    expect(home.querySelector('a[href="/catalog"]')).toBeNull();

    accountService.authenticate(account);
    fixture.detectChanges();
    expect(home.textContent).toContain('Welcome back to Vault');
    expect(home.querySelector('a[href="/catalog"]')?.textContent).toContain('Explore the catalog');
    expect(home.querySelector('a[href="/login"]')).toBeNull();

    accountService.authenticate(null);
    fixture.detectChanges();
    expect(home.textContent).toContain('Welcome to Vault');
    expect(home.querySelector('a[href="/login"]')?.textContent).toContain('Sign in');
  });

  it('provides the existing sign-in and registration routes for a visitor', () => {
    fixture.detectChanges();

    expect(home.querySelector('a[href="/login"]')?.textContent).toContain('Sign in');
    expect(home.querySelector('a[href="/account/register"]')?.textContent).toContain('Create an account');
  });

  it('renders the current signed-in state immediately when Home is reopened', () => {
    fixture.detectChanges();
    fixture.destroy();
    accountService.authenticate(account);
    expect(home.textContent).toContain('Welcome to Vault');

    const reopened = TestBed.createComponent(HomeComponent);
    reopened.detectChanges();
    const reopenedHome: HTMLElement = reopened.nativeElement;

    expect(reopenedHome.textContent).toContain('Welcome back to Vault');
    expect(reopenedHome.querySelector('a[href="/catalog"]')?.textContent).toContain('Explore the catalog');
  });
});
