import { ComponentFixture, TestBed, waitForAsync } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';

import { AccountService } from 'app/core/auth/account.service';
import { Account } from 'app/core/auth/account.model';
import { fontAwesomeIcons } from 'app/config/font-awesome-icons';

import HomeComponent from './home.component';

describe('Home Component', () => {
  let fixture: ComponentFixture<HomeComponent>;
  let home: HTMLElement;
  let accountService: AccountService;
  let http: HttpTestingController;
  const summaryEndpoint = 'api/library/summary';
  const emptySummary = {
    total: 0,
    byStatus: { TO_CONSUME: 0, IN_PROGRESS: 0, FINISHED: 0, DROPPED: 0 },
    byMediaType: { ANIME: 0, MANGA: 0, BOOK: 0, COMICS: 0, FILM: 0, SERIES: 0 },
  };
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
    TestBed.inject(FaIconLibrary).addIcons(...fontAwesomeIcons);
    accountService = TestBed.inject(AccountService);
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(HomeComponent);
    home = fixture.nativeElement;
  });

  afterEach(() => http.verify());

  function journeyRequest(): TestRequest {
    return http.expectOne(request => request.url === 'api/library/entries' && request.params.get('progressState') === 'IN_PROGRESS');
  }

  function flushEmpty(): void {
    http.expectOne({ method: 'GET', url: summaryEndpoint }).flush(emptySummary);
    journeyRequest().flush([], { headers: { 'X-Total-Count': '0' } });
    fixture.detectChanges();
  }

  it('updates the welcome and catalog action when the user signs in or out', () => {
    fixture.detectChanges();
    expect(home.textContent).toContain('Welcome to Vault');
    expect(home.querySelector('a[href="/catalog"]')).toBeNull();

    accountService.authenticate(account);
    fixture.detectChanges();
    flushEmpty();
    expect(home.textContent).toContain('Welcome back to Vault');
    expect(home.querySelector('a[href="/catalog"]')?.textContent).toContain('Explore');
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
    flushEmpty();
    reopened.detectChanges();
    const reopenedHome: HTMLElement = reopened.nativeElement;

    expect(reopenedHome.textContent).toContain('Welcome back to Vault');
    expect(reopenedHome.querySelector('a[href="/catalog"]')?.textContent).toContain('Explore');
  });

  it('links the personal counters and renders a bounded in-progress selection and type distribution', () => {
    accountService.authenticate(account);
    fixture.detectChanges();

    http.expectOne({ method: 'GET', url: summaryEndpoint }).flush({
      total: 11,
      byStatus: { TO_CONSUME: 2, IN_PROGRESS: 4, FINISHED: 5, DROPPED: 0 },
      byMediaType: { ANIME: 4, MANGA: 3, BOOK: 2, COMICS: 1, FILM: 0, SERIES: 1 },
    });
    const journey = journeyRequest();
    expect(journey.request.params.get('size')).toBe('3');
    expect(journey.request.params.get('page')).toBe('0');
    journey.flush(
      [
        {
          media: {
            hasCover: false,
            hasPersonalCover: false,
            id: 21,
            mediaType: 'manga',
            title: 'The Signal',
            releaseState: 'ONGOING',
            overallRating: 8.25,
          },
          progressState: 'IN_PROGRESS',
          chapter: 187,
          personalRating: 9.5,
        },
        {
          media: { hasCover: false, hasPersonalCover: false, id: 22, mediaType: 'anime', title: 'The Coast', releaseState: 'COMPLETE' },
          progressState: 'IN_PROGRESS',
          season: 2,
          episode: 7,
        },
        {
          media: { hasCover: false, hasPersonalCover: false, id: 23, mediaType: 'book', title: 'The Letters', releaseState: 'COMPLETE' },
          progressState: 'IN_PROGRESS',
          page: 240,
        },
      ],
      { headers: { 'X-Total-Count': '4' } },
    );
    fixture.detectChanges();

    expect(home.querySelector('a[href="/library"]')?.textContent).toMatch(/My library\s*11/);
    const inProgressLinks = Array.from(home.querySelectorAll('a[href="/library?progressState=IN_PROGRESS"]'));
    expect(inProgressLinks.map(link => link.textContent?.trim())).toEqual(
      expect.arrayContaining([expect.stringMatching(/In progress\s*4/), expect.stringMatching(/View all/)]),
    );
    expect(home.querySelector('a[href="/library?progressState=FINISHED"]')?.textContent).toMatch(/Finished\s*5/);
    expect(home.querySelector('.vault-page-description + a[href="/catalog/new"]')?.textContent).toContain('Add a work');
    expect(home.querySelectorAll('a[href^="/catalog/"][href*="from=library"]')).toHaveLength(3);
    expect(home.textContent).toContain('Chapter 187');
    expect(home.textContent).toContain('9.5');
    expect(home.textContent).not.toContain('8.25');
    expect(home.textContent).toContain('Your collection');
    expect(home.textContent).toMatch(/Manga\s*3/);
    expect(home.textContent).toMatch(/Movies?\s*0/);
  });

  it('shows loading and a retryable failure, then renders an empty account with no work cards', () => {
    accountService.authenticate(account);
    fixture.detectChanges();
    expect(home.textContent).toMatch(/loading/i);

    const summary = http.expectOne({ method: 'GET', url: summaryEndpoint });
    const journey = journeyRequest();
    journey.flush([], { headers: { 'X-Total-Count': '0' } });
    summary.flush(null, { status: 503, statusText: 'Service Unavailable' });
    fixture.detectChanges();
    expect(home.querySelector('[role="alert"]')).not.toBeNull();

    const retry = Array.from(home.querySelectorAll('button')).find(button => button.textContent?.trim() === 'Try again');
    expect(retry).toBeDefined();
    retry?.click();
    flushEmpty();
    expect(home.querySelector('[role="alert"]')).toBeNull();
    expect(home.querySelector('a[href="/library"]')?.textContent).toMatch(/My library\s*0/);
    expect(home.querySelectorAll('a[href^="/catalog/"][href*="from=library"]')).toHaveLength(0);
  });
});
