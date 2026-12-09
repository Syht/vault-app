import { Component, DestroyRef, ElementRef, OnInit, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive } from '@angular/router';
import { FontAwesomeModule } from '@fortawesome/angular-fontawesome';
import { IconName } from '@fortawesome/fontawesome-svg-core';
import { NgbDropdownModule } from '@ng-bootstrap/ng-bootstrap';
import { filter } from 'rxjs/operators';

import { Authority } from 'app/config/authority.constants';
import { MEDIA_TYPES } from 'app/config/media-types';
import { AccountService } from 'app/core/auth/account.service';
import { ThemePreference, ThemeService } from 'app/core/theme/theme.service';
import { ProfileService } from 'app/layouts/profiles/profile.service';
import { LoginService } from 'app/login/login.service';
import HasAnyAuthorityDirective from 'app/shared/auth/has-any-authority.directive';

@Component({
  standalone: true,
  selector: 'jhi-navbar',
  templateUrl: './navbar.component.html',
  imports: [RouterLink, RouterLinkActive, FontAwesomeModule, NgbDropdownModule, HasAnyAuthorityDirective],
})
export default class NavbarComponent implements OnInit {
  readonly isNavbarCollapsed = signal(true);
  readonly account = inject(AccountService).trackCurrentAccount();
  protected readonly mediaTypes = MEDIA_TYPES;
  protected readonly adminAuthority = Authority.ADMIN;

  protected readonly adminLinks = [
    { path: '/authority', label: 'Authority' },
    { path: '/admin/user-management', label: 'User management' },
    { path: '/admin/metrics', label: 'Metrics' },
    { path: '/admin/health', label: 'Health' },
    { path: '/admin/configuration', label: 'Configuration' },
    { path: '/admin/logs', label: 'Logs' },
  ];

  protected readonly themeOptions: readonly { value: ThemePreference; label: string; icon: IconName }[] = [
    { value: 'system', label: 'System', icon: 'laptop' },
    { value: 'light', label: 'Light', icon: 'sun' },
    { value: 'dark', label: 'Dark', icon: 'moon' },
  ];

  protected readonly exactLink = { exact: true };
  protected readonly openAPIEnabled = signal(false);
  protected readonly theme = inject(ThemeService);
  private readonly navigationToggle = viewChild<ElementRef<HTMLButtonElement>>('navigationToggle');
  private readonly destroyRef = inject(DestroyRef);
  private readonly loginService = inject(LoginService);
  private readonly profileService = inject(ProfileService);
  private readonly router = inject(Router);

  ngOnInit(): void {
    this.profileService
      .getProfileInfo()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(profileInfo => this.openAPIEnabled.set(profileInfo.openAPIEnabled ?? false));

    this.router.events
      .pipe(
        filter(event => event instanceof NavigationEnd),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => this.collapseNavbar());
  }

  collapseNavbar(restoreFocus = false): void {
    if (!this.isNavbarCollapsed() && restoreFocus) {
      this.navigationToggle()?.nativeElement.focus();
    }
    this.isNavbarCollapsed.set(true);
  }

  logout(): void {
    this.collapseNavbar();
    this.loginService.logout();
    this.router.navigate(['/']);
  }

  toggleNavbar(): void {
    this.isNavbarCollapsed.update(collapsed => !collapsed);
  }
}
