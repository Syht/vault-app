jest.mock('app/login/login.service');

import { ComponentFixture, TestBed, waitForAsync } from '@angular/core/testing';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { Component } from '@angular/core';
import { provideRouter, Router } from '@angular/router';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { of } from 'rxjs';

import { fontAwesomeIcons } from 'app/config/font-awesome-icons';
import { ProfileInfo } from 'app/layouts/profiles/profile-info.model';
import { Account } from 'app/core/auth/account.model';
import { AccountService } from 'app/core/auth/account.service';
import { ThemeService } from 'app/core/theme/theme.service';
import { ProfileService } from 'app/layouts/profiles/profile.service';
import { LoginService } from 'app/login/login.service';

import NavbarComponent from './navbar.component';

@Component({ standalone: true, template: '' })
class RouteTestComponent {}

describe('Navbar Component', () => {
  let comp: NavbarComponent;
  let fixture: ComponentFixture<NavbarComponent>;
  let accountService: AccountService;
  let profileService: ProfileService;
  let navbar: HTMLElement;
  const account: Account = {
    activated: true,
    authorities: [],
    email: '',
    firstName: 'John',
    langKey: '',
    lastName: 'Doe',
    login: 'john.doe',
    imageUrl: '',
  };

  beforeEach(waitForAsync(() => {
    TestBed.configureTestingModule({
      imports: [NavbarComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([
          { path: '', component: RouteTestComponent },
          { path: 'catalog', component: RouteTestComponent },
        ]),
        LoginService,
      ],
    }).compileComponents();
  }));

  beforeEach(() => {
    TestBed.inject(FaIconLibrary).addIcons(...fontAwesomeIcons);
    fixture = TestBed.createComponent(NavbarComponent);
    comp = fixture.componentInstance;
    navbar = fixture.nativeElement;
    accountService = TestBed.inject(AccountService);
    profileService = TestBed.inject(ProfileService);
    jest.spyOn(profileService, 'getProfileInfo').mockReturnValue(of(new ProfileInfo()));
  });

  afterEach(() => {
    localStorage.removeItem('vault.theme');
  });

  it('Should call profileService.getProfileInfo on init', () => {
    // WHEN
    comp.ngOnInit();

    // THEN
    expect(profileService.getProfileInfo).toHaveBeenCalled();
  });

  it('Should hold current authenticated user in variable account', () => {
    // WHEN
    comp.ngOnInit();

    // THEN
    expect(comp.account()).toBeNull();

    // WHEN
    accountService.authenticate(account);

    // THEN
    expect(comp.account()).toEqual(account);

    // WHEN
    accountService.authenticate(null);

    // THEN
    expect(comp.account()).toBeNull();
  });

  it('Should hold current authenticated user in variable account if user is authenticated before page load', () => {
    // GIVEN
    accountService.authenticate(account);

    // WHEN
    comp.ngOnInit();

    // THEN
    expect(comp.account()).toEqual(account);

    // WHEN
    accountService.authenticate(null);

    // THEN
    expect(comp.account()).toBeNull();
  });

  it('updates the navigation toggle and restores focus when Escape closes the drawer', () => {
    fixture.detectChanges();
    const toggle = navbar.querySelector<HTMLButtonElement>('button[aria-label="Toggle navigation"]')!;
    const navigation = navbar.querySelector<HTMLElement>('#vault-navigation')!;

    expect(toggle.getAttribute('aria-controls')).toBe(navigation.id);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    toggle.click();
    fixture.detectChanges();
    expect(toggle.getAttribute('aria-expanded')).toBe('true');

    const firstLink = navigation.querySelector<HTMLAnchorElement>('a')!;
    firstLink.focus();
    firstLink.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();

    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(toggle);
  });

  it('closes the drawer and marks only the selected media destination as current', async () => {
    fixture.detectChanges();
    const toggle = navbar.querySelector<HTMLButtonElement>('button[aria-label="Toggle navigation"]')!;
    const anime = navbar.querySelector<HTMLAnchorElement>('a[href="/catalog?mediaType=ANIME"]')!;

    toggle.click();
    fixture.detectChanges();
    fixture.ngZone!.run(() => anime.click());
    await fixture.whenStable();
    fixture.detectChanges();

    expect(TestBed.inject(Router).url).toBe('/catalog?mediaType=ANIME');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(anime.getAttribute('aria-current')).toBe('page');
    expect(navbar.querySelector('a[href="/catalog"]')?.hasAttribute('aria-current')).toBe(false);
  });

  it('offers guest, account and administration actions for the current identity', () => {
    fixture.detectChanges();
    expect(navbar.querySelector('[data-cy="login"]')?.getAttribute('href')).toBe('/login');
    expect(navbar.querySelector('[data-cy="register"]')?.getAttribute('href')).toBe('/account/register');
    expect(navbar.querySelector('[data-cy="adminMenu"]')).toBeNull();

    accountService.authenticate(account);
    fixture.detectChanges();
    expect(navbar.querySelector('[data-cy="settings"]')?.getAttribute('href')).toBe('/account/settings');
    expect(navbar.querySelector('[data-cy="passwordItem"]')?.getAttribute('href')).toBe('/account/password');
    expect(navbar.querySelector('[data-cy="login"]')).toBeNull();
    expect(navbar.querySelector('[data-cy="adminMenu"]')).toBeNull();

    accountService.authenticate({ ...account, authorities: ['ROLE_ADMIN'] });
    fixture.detectChanges();
    expect(navbar.querySelector('[data-cy="adminMenu"]')?.getAttribute('aria-label')).toBe('Administration');

    navbar.querySelector<HTMLButtonElement>('[data-cy="logout"]')!.click();
    expect(TestBed.inject(LoginService).logout).toHaveBeenCalled();
  });

  it('reflects the current appearance option and applies a newly selected one', () => {
    const theme = TestBed.inject(ThemeService);
    theme.setPreference('system');
    fixture.detectChanges();
    const options = Array.from(navbar.querySelectorAll<HTMLButtonElement>('[aria-labelledby="appearance-menu"] button'));
    const system = options.find(option => option.textContent?.trim() === 'System')!;
    const light = options.find(option => option.textContent?.trim() === 'Light')!;

    expect(system.getAttribute('aria-pressed')).toBe('true');
    expect(light.getAttribute('aria-pressed')).toBe('false');
    light.click();
    fixture.detectChanges();

    expect(system.getAttribute('aria-pressed')).toBe('false');
    expect(light.getAttribute('aria-pressed')).toBe('true');
    expect(theme.preference()).toBe('light');
  });
});
