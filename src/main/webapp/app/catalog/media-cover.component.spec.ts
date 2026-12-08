import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';

import { fontAwesomeIcons } from 'app/config/font-awesome-icons';
import { CatalogMedia } from './catalog.model';
import { MediaCoverComponent } from './media-cover.component';

describe('MediaCoverComponent', () => {
  const coverImage = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLttAAAAABJRU5ErkJggg==';
  const legacyImage = 'R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
  const work: CatalogMedia = { id: 3, mediaType: 'comics', title: 'Cloud Cities', releaseState: 'COMPLETE', coverImage };
  let fixture: ComponentFixture<MediaCoverComponent>;
  let cover: HTMLElement;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [MediaCoverComponent] });
    TestBed.inject(FaIconLibrary).addIcons(...fontAwesomeIcons);
    fixture = TestBed.createComponent(MediaCoverComponent);
    cover = fixture.nativeElement;
  });

  it('uses the same cover with the matching MIME type and loading mode for cards and details', () => {
    fixture.componentRef.setInput('media', work);
    fixture.detectChanges();

    expect(cover.querySelector('img')?.getAttribute('src')).toBe(`data:image/png;base64,${coverImage}`);
    expect(cover.querySelector('img')?.getAttribute('loading')).toBe('lazy');
    expect(cover.querySelector('img')?.getAttribute('alt')).toBe('');

    fixture.componentRef.setInput('fullSize', true);
    fixture.detectChanges();

    expect(cover.querySelector('img')?.getAttribute('src')).toBe(`data:image/png;base64,${coverImage}`);
    expect(cover.querySelector('img')?.getAttribute('loading')).toBe('eager');
  });

  it('falls back to the media icon after a load error and displays a new legacy cover', () => {
    fixture.componentRef.setInput('media', work);
    fixture.detectChanges();

    cover.querySelector('img')!.dispatchEvent(new Event('error'));
    fixture.detectChanges();
    expect(cover.querySelector('img')).toBeNull();
    expect(cover.querySelector('[data-media-type="comics"] svg')).not.toBeNull();

    fixture.componentRef.setInput('media', { ...work, coverImage: legacyImage });
    fixture.detectChanges();
    expect(cover.querySelector('img')?.getAttribute('src')).toBe(`data:image/gif;base64,${legacyImage}`);
  });

  it.each([null, 'not an image'])('uses the type icon for absent or unsupported image data', invalidImage => {
    fixture.componentRef.setInput('media', { ...work, coverImage: invalidImage });
    fixture.detectChanges();

    expect(cover.querySelector('img')).toBeNull();
    expect(cover.querySelector('[data-media-type="comics"] svg')).not.toBeNull();
  });
});
