import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';

import { fontAwesomeIcons } from 'app/config/font-awesome-icons';
import { CatalogMedia } from './catalog.model';
import { MediaCardComponent } from './media-card.component';

describe('MediaCardComponent', () => {
  const work: CatalogMedia = {
    id: 17,
    mediaType: 'book',
    title: 'The Archive',
    hasCover: false,
    hasPersonalCover: false,
    releaseState: 'COMPLETE',
  };
  let fixture: ComponentFixture<MediaCardComponent>;
  let card: HTMLElement;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [MediaCardComponent],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    TestBed.inject(FaIconLibrary).addIcons(...fontAwesomeIcons);
    fixture = TestBed.createComponent(MediaCardComponent);
    card = fixture.nativeElement;
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('renders the shared metadata and links to the work with its browse context', () => {
    fixture.componentRef.setInput('media', { ...work, releaseDate: '2021-08-06', overallRating: 8.5, inLibrary: true });
    fixture.componentRef.setInput('queryParams', { mediaType: 'BOOK', page: 2 });
    fixture.detectChanges();

    expect(card.querySelector('h2')?.textContent?.trim()).toBe('The Archive');
    expect(card.querySelector('a')?.getAttribute('href')).toBe('/catalog/17?mediaType=BOOK&page=2');
    expect(card.querySelector('time')?.getAttribute('datetime')).toBe('2021-08-06');
    expect(card.querySelector('time')?.textContent).toBe('2021');
    expect(card.textContent).toContain('Book');
    expect(card.textContent).toContain('Complete');
    expect(card.textContent).toContain('8.50');
    expect(card.textContent).toContain('In your library');
  });

  it('handles absent optional metadata in the list representation', () => {
    fixture.componentRef.setInput('media', { ...work, overallRating: null, releaseDate: null, inLibrary: false });
    fixture.componentRef.setInput('view', 'list');
    fixture.detectChanges();

    expect(card.querySelector('a.media-card-list')).not.toBeNull();
    expect(card.querySelector('time')).toBeNull();
    expect(card.textContent).not.toContain('Shared average');
    expect(card.textContent).not.toContain('In your library');
    expect(card.querySelector('jhi-media-cover [aria-hidden="true"] svg')).not.toBeNull();
  });

  it('lets the user retry a failed direct addition and removes the error after success', () => {
    fixture.componentRef.setInput('media', { ...work, inLibrary: false });
    fixture.detectChanges();
    const add = card.querySelector('button')!;
    add.click();
    http.expectOne({ method: 'PUT', url: 'api/library/entries/17' }).flush(null, { status: 503, statusText: 'Service Unavailable' });
    fixture.detectChanges();
    expect(card.querySelector('[role="alert"]')).not.toBeNull();
    expect(add.disabled).toBe(false);

    add.click();
    http.expectOne({ method: 'PUT', url: 'api/library/entries/17' }).flush({
      media: { ...work, inLibrary: true },
      progressState: 'TO_CONSUME',
    });
    fixture.detectChanges();
    expect(card.querySelector('[role="alert"]')).toBeNull();
    expect(card.textContent).toContain('In your library');
  });
});
