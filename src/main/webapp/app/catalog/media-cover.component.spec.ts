import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';

import { fontAwesomeIcons } from 'app/config/font-awesome-icons';
import { CatalogMedia } from './catalog.model';
import { MediaCoverComponent } from './media-cover.component';

describe('MediaCoverComponent', () => {
  const thumbnail = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLttAAAAABJRU5ErkJggg==';
  const coverImage = 'R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
  const work: CatalogMedia = { id: 3, mediaType: 'comics', title: 'Cloud Cities', releaseState: 'COMPLETE', thumbnail, coverImage };
  let fixture: ComponentFixture<MediaCoverComponent>;
  let cover: HTMLElement;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [MediaCoverComponent] });
    TestBed.inject(FaIconLibrary).addIcons(...fontAwesomeIcons);
    fixture = TestBed.createComponent(MediaCoverComponent);
    cover = fixture.nativeElement;
  });

  it('uses the thumbnail with the matching MIME type for a card and the full cover for a detail', () => {
    fixture.componentRef.setInput('media', work);
    fixture.detectChanges();

    expect(cover.querySelector('img')?.getAttribute('src')).toBe(`data:image/png;base64,${thumbnail}`);
    expect(cover.querySelector('img')?.getAttribute('loading')).toBe('lazy');
    expect(cover.querySelector('img')?.getAttribute('alt')).toBe('');

    fixture.componentRef.setInput('fullSize', true);
    fixture.detectChanges();

    expect(cover.querySelector('img')?.getAttribute('src')).toBe(`data:image/gif;base64,${coverImage}`);
    expect(cover.querySelector('img')?.getAttribute('loading')).toBe('eager');
  });

  it('tries the alternate image before falling back to the media icon after load errors', () => {
    fixture.componentRef.setInput('media', work);
    fixture.detectChanges();

    cover.querySelector('img')!.dispatchEvent(new Event('error'));
    fixture.detectChanges();
    expect(cover.querySelector('img')?.getAttribute('src')).toBe(`data:image/gif;base64,${coverImage}`);

    cover.querySelector('img')!.dispatchEvent(new Event('error'));
    fixture.detectChanges();
    expect(cover.querySelector('img')).toBeNull();
    expect(cover.querySelector('[data-media-type="comics"] svg')).not.toBeNull();
  });

  it('uses the type icon for absent and unsupported image data', () => {
    fixture.componentRef.setInput('media', { ...work, thumbnail: 'not an image', coverImage: null });
    fixture.detectChanges();

    expect(cover.querySelector('img')).toBeNull();
    expect(cover.querySelector('[data-media-type="comics"] svg')).not.toBeNull();
  });
});
