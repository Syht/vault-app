import type { PartialDate } from '../native/generated/contracts';
import type { Language } from './i18n';

export function partialDateIso(value: PartialDate): string {
  const year = String(value.year).padStart(4, '0');
  if (value.precision === 'year') return year;
  const month = String(value.month).padStart(2, '0');
  if (value.precision === 'month') return `${year}-${month}`;
  return `${year}-${month}-${String(value.day).padStart(2, '0')}`;
}

export function parsePartialDate(value: string): PartialDate | null {
  const match = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/.exec(value);
  if (!match) return null;
  const [, year, month, day] = match;
  if (day) return { precision: 'day', year: Number(year), month: Number(month), day: Number(day) };
  if (month) return { precision: 'month', year: Number(year), month: Number(month) };
  return { precision: 'year', year: Number(year) };
}

export function formatCalendarDate(value: string | PartialDate, language: Language): string {
  if (typeof value !== 'string') value = partialDateIso(value);
  const match = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/.exec(value);
  if (!match) return value;

  const [, year, month, day] = match;
  const datePart = `${year}-${month ?? '01'}-${day ?? '01'}`;
  const date = new Date(`${datePart}T00:00:00Z`);
  if (!Number.isFinite(date.getTime()) || !date.toISOString().startsWith(datePart)) return value;

  return new Intl.DateTimeFormat(language, {
    timeZone: 'UTC',
    year: 'numeric',
    month: month ? (day ? 'short' : 'long') : undefined,
    day: day ? 'numeric' : undefined,
  }).format(date);
}

export function formatNumber(
  value: number,
  language: Language,
  options?: Intl.NumberFormatOptions,
): string {
  return new Intl.NumberFormat(language, options).format(value);
}

export function formatPersonalRating(halfPoints: number, language: Language): string {
  return formatNumber(halfPoints / 2, language, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
}

export function formatSharedRating(hundredths: number, language: Language): string {
  return formatNumber(hundredths / 100, language, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function normalizeDecimalInput(value: string): string | null {
  const input = value.trim();
  // A single separator is always decimal. Grouped amounts are not accepted.
  if (!/^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(input)) return null;
  return input.replace(',', '.');
}

export function localCalendarDate(): PartialDate {
  const now = new Date();
  return {
    precision: 'day',
    year: now.getFullYear(),
    month: now.getMonth() + 1,
    day: now.getDate(),
  };
}
