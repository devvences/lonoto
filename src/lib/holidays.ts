// Public holidays shown on the calendar. Everything is computed locally with
// rules, so the app stays offline and adds no dependency. The browser's
// language/region decides which holiday calendar is used; US is the fallback.

import { dateKey } from './calendar';

export type HolidayRegion = 'US' | 'GB' | 'CA' | 'AU';

export const HOLIDAY_REGION_LABELS: Record<HolidayRegion, string> = {
  US: 'US',
  GB: 'UK',
  CA: 'Canada',
  AU: 'Australia',
};

const HOLIDAY_REGIONS = new Set<HolidayRegion>(['US', 'GB', 'CA', 'AU']);

function regionFromLocale(locale: string): string | undefined {
  try {
    return new Intl.Locale(locale).region;
  } catch {
    return undefined;
  }
}

/**
 * Pick a holiday calendar from the browser's preferred languages. Only
 * regions with built-in rules are considered; everything else falls back to
 * the US federal calendar.
 */
export function detectHolidayRegion(): HolidayRegion {
  if (typeof navigator === 'undefined') return 'US';
  const languages = [
    ...(Array.isArray(navigator.languages) ? navigator.languages : []),
    navigator.language,
  ];
  for (const language of languages) {
    if (!language) continue;
    const region = regionFromLocale(language);
    if (region && HOLIDAY_REGIONS.has(region as HolidayRegion)) {
      return region as HolidayRegion;
    }
  }
  return 'US';
}

function addDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

/** The `n`th weekday (0 = Sunday) of a month. */
function nthWeekday(
  year: number,
  month: number,
  weekday: number,
  n: number,
): Date {
  const first = new Date(year, month, 1);
  const offset = (weekday - first.getDay() + 7) % 7;
  return new Date(year, month, 1 + offset + (n - 1) * 7);
}

/** The last weekday (0 = Sunday) of a month. */
function lastWeekday(year: number, month: number, weekday: number): Date {
  const last = new Date(year, month + 1, 0);
  const offset = (last.getDay() - weekday + 7) % 7;
  return new Date(year, month, last.getDate() - offset);
}

/** Anonymous Gregorian algorithm for Easter Sunday. */
function easterSunday(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(year, month - 1, day);
}

interface HolidayRule {
  date: Date;
  name: string;
}

function usHolidays(year: number): HolidayRule[] {
  return [
    { date: new Date(year, 0, 1), name: "New Year's Day" },
    { date: nthWeekday(year, 0, 1, 3), name: 'Martin Luther King Jr. Day' },
    { date: nthWeekday(year, 1, 1, 3), name: "Presidents' Day" },
    { date: lastWeekday(year, 4, 1), name: 'Memorial Day' },
    { date: new Date(year, 5, 19), name: 'Juneteenth' },
    { date: new Date(year, 6, 4), name: 'Independence Day' },
    { date: nthWeekday(year, 8, 1, 1), name: 'Labor Day' },
    { date: nthWeekday(year, 9, 1, 2), name: 'Columbus Day' },
    { date: new Date(year, 10, 11), name: 'Veterans Day' },
    { date: nthWeekday(year, 10, 4, 4), name: 'Thanksgiving Day' },
    { date: new Date(year, 11, 25), name: 'Christmas Day' },
  ];
}

function ukHolidays(year: number): HolidayRule[] {
  const easter = easterSunday(year);
  return [
    { date: new Date(year, 0, 1), name: "New Year's Day" },
    { date: addDays(easter, -2), name: 'Good Friday' },
    { date: addDays(easter, 1), name: 'Easter Monday' },
    { date: nthWeekday(year, 4, 1, 1), name: 'Early May bank holiday' },
    { date: lastWeekday(year, 4, 1), name: 'Spring bank holiday' },
    { date: lastWeekday(year, 7, 1), name: 'Summer bank holiday' },
    { date: new Date(year, 11, 25), name: 'Christmas Day' },
    { date: new Date(year, 11, 26), name: 'Boxing Day' },
  ];
}

function canadaHolidays(year: number): HolidayRule[] {
  const easter = easterSunday(year);
  return [
    { date: new Date(year, 0, 1), name: "New Year's Day" },
    { date: nthWeekday(year, 1, 1, 3), name: 'Family Day' },
    { date: addDays(easter, -2), name: 'Good Friday' },
    { date: lastWeekday(year, 4, 1), name: 'Victoria Day' },
    { date: new Date(year, 6, 1), name: 'Canada Day' },
    { date: nthWeekday(year, 8, 1, 1), name: 'Labour Day' },
    { date: nthWeekday(year, 9, 1, 2), name: 'Thanksgiving Day' },
    { date: new Date(year, 10, 11), name: 'Remembrance Day' },
    { date: new Date(year, 11, 25), name: 'Christmas Day' },
    { date: new Date(year, 11, 26), name: 'Boxing Day' },
  ];
}

function australiaHolidays(year: number): HolidayRule[] {
  const easter = easterSunday(year);
  return [
    { date: new Date(year, 0, 1), name: "New Year's Day" },
    { date: new Date(year, 0, 26), name: 'Australia Day' },
    { date: addDays(easter, -2), name: 'Good Friday' },
    { date: addDays(easter, 1), name: 'Easter Monday' },
    { date: new Date(year, 3, 25), name: 'Anzac Day' },
    { date: nthWeekday(year, 5, 1, 2), name: "King's Birthday" },
    { date: new Date(year, 11, 25), name: 'Christmas Day' },
    { date: new Date(year, 11, 26), name: 'Boxing Day' },
  ];
}

function holidaysForYear(
  year: number,
  region: HolidayRegion,
): HolidayRule[] {
  switch (region) {
    case 'GB':
      return ukHolidays(year);
    case 'CA':
      return canadaHolidays(year);
    case 'AU':
      return australiaHolidays(year);
    default:
      return usHolidays(year);
  }
}

/**
 * Holiday names for one month, keyed by the local `YYYY-MM-DD` day key used by
 * the rest of the calendar.
 */
export function holidaysForMonth(
  year: number,
  month: number,
  region: HolidayRegion,
): Map<string, string> {
  const holidays = new Map<string, string>();
  for (const rule of holidaysForYear(year, region)) {
    if (
      rule.date.getFullYear() === year &&
      rule.date.getMonth() === month
    ) {
      holidays.set(dateKey(rule.date), rule.name);
    }
  }
  return holidays;
}
