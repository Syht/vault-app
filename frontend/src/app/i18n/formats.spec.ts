import {
  formatCalendarDate,
  formatNumber,
  formatPersonalRating,
  formatSharedRating,
  normalizeDecimalInput,
} from './formats';

describe('language-aware display formats', () => {
  it('retains the calendar day and initial date precision', () => {
    expect(formatCalendarDate('2000-01-01', 'en')).toBe('Jan 1, 2000');
    expect(formatCalendarDate('2000-01-01', 'fr')).toBe('1 janv. 2000');
    expect(formatCalendarDate('0001-01-02', 'en')).toBe('Jan 2, 1');
    expect(formatCalendarDate('2000-01', 'fr')).toBe('janvier 2000');
    expect(formatCalendarDate('2000', 'fr')).toBe('2000');
    expect(formatCalendarDate('2000-02-31', 'en')).toBe('2000-02-31');
  });

  it('formats numbers and keeps the existing precision of both rating kinds', () => {
    expect(formatNumber(1234.5, 'en')).toBe('1,234.5');
    expect(formatNumber(1234.5, 'fr')).toBe('1\u202f234,5');
    expect(formatPersonalRating(17, 'en')).toBe('8.5');
    expect(formatPersonalRating(20, 'fr')).toBe('10,0');
    expect(formatSharedRating(801, 'en')).toBe('8.01');
    expect(formatSharedRating(810, 'fr')).toBe('8,10');
  });

  it.each([
    ['12.345', '12.345'],
    ['12,345', '12.345'],
    ['  +,5  ', '+.5'],
    ['-0', '-0'],
    ['1,', '1.'],
    ['1,234.56', null],
    ['1.234,56', null],
    ['1,234,567', null],
    ['1\u202f234,56', null],
    ['1e4', null],
    [',', null],
    ['  ', null],
  ])('normalizes %s without parse-time rounding or grouping', (input, expected) => {
    expect(normalizeDecimalInput(input)).toBe(expected);
  });
});
