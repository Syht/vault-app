import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { BehaviorSubject } from 'rxjs';

import { fontAwesomeIcons } from 'app/config/font-awesome-icons';
import { CatalogCoverService } from './catalog-cover.service';
import { CatalogMedia } from './catalog.model';
import { MediaCoverComponent } from './media-cover.component';

describe('MediaCoverComponent', () => {
  const work: CatalogMedia = { id: 3, mediaType: 'comics', title: 'Cloud Cities', releaseState: 'COMPLETE', hasCover: true };
  const initialObserver = globalThis.IntersectionObserver;
  let fixture: ComponentFixture<MediaCoverComponent>;
  let cover: HTMLElement;
  let urls: BehaviorSubject<string | null>;
  let watch: jest.Mock;
  let setIntersection: (isIntersecting: boolean) => void;

  beforeEach(() => {
    globalThis.IntersectionObserver = jest.fn().mockImplementation((callback: IntersectionObserverCallback) => {
      const observer = { observe: jest.fn(), disconnect: jest.fn() } as unknown as IntersectionObserver;
      setIntersection = isIntersecting => callback([{ isIntersecting } as IntersectionObserverEntry], observer);
      return observer;
    });
    urls = new BehaviorSubject<string | null>(null);
    watch = jest.fn(() => urls.asObservable());
    TestBed.configureTestingModule({
      imports: [MediaCoverComponent],
      providers: [{ provide: CatalogCoverService, useValue: { watch } }],
    });
    TestBed.inject(FaIconLibrary).addIcons(...fontAwesomeIcons);
    fixture = TestBed.createComponent(MediaCoverComponent);
    cover = fixture.nativeElement;
  });

  afterEach(() => {
    globalThis.IntersectionObserver = initialObserver;
  });

  it('only requests the cover near the viewport and keeps the existing loading modes', () => {
    fixture.componentRef.setInput('media', work);
    fixture.detectChanges();

    setIntersection(false);
    fixture.detectChanges();
    expect(watch).not.toHaveBeenCalled();

    setIntersection(true);
    fixture.detectChanges();
    expect(watch).toHaveBeenCalledWith(work.id);
    urls.next('blob:cover');
    fixture.detectChanges();
    expect(cover.querySelector('img')?.getAttribute('src')).toBe('blob:cover');
    expect(cover.querySelector('img')?.getAttribute('loading')).toBe('lazy');
    expect(cover.querySelector('img')?.getAttribute('alt')).toBe('');

    fixture.componentRef.setInput('fullSize', true);
    fixture.detectChanges();
    expect(cover.querySelector('img')?.getAttribute('loading')).toBe('eager');
    expect(watch).toHaveBeenCalledTimes(1);
  });

  it('uses the icon after an image error and displays a replacement', () => {
    fixture.componentRef.setInput('media', work);
    fixture.detectChanges();
    setIntersection(true);
    fixture.detectChanges();
    urls.next('blob:broken-cover');
    fixture.detectChanges();

    cover.querySelector('img')!.dispatchEvent(new Event('error'));
    fixture.detectChanges();
    expect(cover.querySelector('img')).toBeNull();
    expect(cover.querySelector('[data-media-type="comics"] svg')).not.toBeNull();

    urls.next('blob:replacement-cover');
    fixture.detectChanges();
    expect(cover.querySelector('img')?.getAttribute('src')).toBe('blob:replacement-cover');
  });

  it('uses the type icon without requesting an absent cover and accepts a local preview', () => {
    fixture.componentRef.setInput('media', { ...work, hasCover: false });
    fixture.detectChanges();
    setIntersection(true);
    fixture.detectChanges();

    expect(watch).not.toHaveBeenCalled();
    expect(cover.querySelector('img')).toBeNull();
    expect(cover.querySelector('[data-media-type="comics"] svg')).not.toBeNull();

    const preview = 'data:image/png;base64,abc=';
    fixture.componentRef.setInput('previewSource', preview);
    fixture.detectChanges();
    expect(cover.querySelector('img')?.getAttribute('src')).toBe(preview);
    expect(watch).not.toHaveBeenCalled();
  });
});
