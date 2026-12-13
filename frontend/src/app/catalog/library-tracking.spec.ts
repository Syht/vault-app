import { TestBed } from '@angular/core/testing';
import type { Tracking } from '../native/generated/contracts';
import { LibraryTracking } from './library-tracking';
import { StarRating } from './star-rating';

describe('personal tracking controls', () => {
  const entry: Tracking = {
    entry_id: 'entry',
    status: 'IN_PROGRESS',
    progress: { kind: 'episode', season: 2, episode: 12 },
    rating_half_points: 17,
  };

  it('commits a drag once and discards a canceled gesture', () => {
    const fixture = TestBed.createComponent(StarRating);
    fixture.componentRef.setInput('rating', 17);
    const rated = vi.fn();
    fixture.componentInstance.rated.subscribe(rated);
    fixture.detectChanges();
    const slider = fixture.nativeElement.querySelector('[role=slider]') as HTMLElement;
    slider.setPointerCapture = vi.fn();
    slider.hasPointerCapture = vi.fn(() => true);
    slider.releasePointerCapture = vi.fn();
    vi.spyOn(slider, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 200, 44));
    const pointer = (type: string, x: number) =>
      slider.dispatchEvent(
        new PointerEvent(type, {
          pointerId: 1,
          isPrimary: true,
          clientX: x,
          button: 0,
          pointerType: 'touch',
        }),
      );
    pointer('pointerdown', 80);
    pointer('pointermove', 163);
    expect(rated).not.toHaveBeenCalled();
    pointer('pointerup', 163);
    expect(rated).toHaveBeenCalledExactlyOnceWith(17);
    pointer('pointerdown', 40);
    pointer('pointercancel', 40);
    pointer('pointerup', 80);
    expect(rated).toHaveBeenCalledTimes(1);
    slider.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    expect(rated).toHaveBeenLastCalledWith(18);
  });

  it('steps one field, saves the complete pair, and clears progress independently', async () => {
    const fixture = TestBed.createComponent(LibraryTracking);
    const save = vi.fn().mockResolvedValue(true);
    fixture.componentRef.setInput('tracking', entry);
    fixture.componentRef.setInput('mediaType', 'SERIES');
    fixture.componentRef.setInput('save', save);
    fixture.detectChanges();
    const view = fixture.nativeElement as HTMLElement;
    view.querySelector<HTMLButtonElement>('[aria-label="Increase episode"]')!.click();
    fixture.detectChanges();
    expect(view.querySelector<HTMLInputElement>('#tracking-season')!.value).toBe('2');
    expect(view.querySelector<HTMLInputElement>('#tracking-episode')!.value).toBe('13');
    expect(save).not.toHaveBeenCalled();
    const click = (label: string) =>
      [...view.querySelectorAll('button')]
        .find((button) => button.textContent.trim() === label)!
        .click();
    click('Save progress');
    await fixture.whenStable();
    expect(save).toHaveBeenCalledExactlyOnceWith('entry', {
      kind: 'progress',
      progress: { kind: 'episode', season: 2, episode: 13 },
    });
    fixture.detectChanges();
    click('Clear progress');
    await fixture.whenStable();
    expect(save).toHaveBeenLastCalledWith('entry', { kind: 'progress', progress: null });
    fixture.detectChanges();
    click('Clear rating');
    await fixture.whenStable();
    expect(save).toHaveBeenLastCalledWith('entry', { kind: 'rating', rating_half_points: null });
    expect(view.querySelector<HTMLSelectElement>('#tracking-status')!.value).toBe('IN_PROGRESS');
  });
});
