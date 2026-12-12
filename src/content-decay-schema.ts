import { z } from 'zod';
import { EXACT_PAGE_URL_SCHEMA } from './exact-page-url-schema';
import { getSearchConsoleCalendarDate, SEARCH_CONSOLE_DATE_SCHEMA } from './date-validation';

export const CONTENT_DECAY_COMPARE_DAYS_SCHEMA = z
  .number()
  .int()
  .min(1)
  // Two contiguous periods plus the three-day finalized-data lag must fit inside
  // the shortest rolling 16-calendar-month Search Console performance window.
  .max(240)
  .default(30)
  .describe('Number of days in each comparison period (recent vs previous). Must be 1-240 to keep both periods inside Search Console\'s 16-month performance history with a three-day finalized-data lag. Default is 30.');

export const CONTENT_DECAY_PAGE_CONTAINS_SCHEMA = z
  .string()
  .trim()
  .min(1)
  .max(120)
  .optional()
  .describe('Optional case-insensitive page URL substring, such as /de/, applied to both Google Search Analytics requests before pagination. Restricts both comparison periods to matching page URLs without extra requests or treating absent rows as zero.');

export const CONTENT_DECAY_PAGE_URL_SCHEMA = EXACT_PAGE_URL_SCHEMA
  .optional()
  .describe('Optional exact landing-page URL within the selected property, applied as Google-side case-sensitive page equals in both comparison periods before pagination. Use instead of page_contains.');

export const CONTENT_DECAY_QUERY_CONTAINS_SCHEMA = z
  .string()
  .trim()
  .min(1)
  .max(240)
  .optional()
  .describe('Optional case-insensitive query topic substring, such as technical seo, applied to both Google Search Analytics requests before pagination. Can combine with page_contains as AND; results reflect the filtered query topic, not all property traffic.');

export const CONTENT_DECAY_QUERY_SCHEMA = z
  .string()
  .min(1)
  .max(240)
  .refine((value) => value.trim().length > 0, 'Exact query cannot be blank.')
  .optional()
  .describe('Optional exact case-sensitive Search Console query text, applied as Google-side query equals in both periods before pagination. Use instead of query_contains; unavailable for webMultimodal.');

export const CONTENT_DECAY_COUNTRY_SCHEMA = z
  .string()
  .trim()
  .regex(/^[a-zA-Z]{3}$/, 'Use a three-letter ISO 3166-1 alpha-3 country code such as SVN or DEU.')
  .optional()
  .describe('Optional ISO 3166-1 alpha-3 searcher country, such as DEU for Germany, not the page language. Applies identically to both periods and combines with page_contains and query_contains as Google-side AND filters.');

export const CONTENT_DECAY_COUNTRIES_SCHEMA = z.array(
  z.string().trim().regex(/^[a-zA-Z]{3}$/, 'Use ISO 3166-1 alpha-3 country codes.'),
).min(1).max(10)
  .refine((values) => new Set(values.map((value) => value.toUpperCase())).size === values.length, 'Country list cannot contain duplicates.')
  .optional()
  .describe('Optional 1-10 distinct searcher countries ORed at Google, not page languages. Use instead of country, never both.');

export const CONTENT_DECAY_DEVICE_SCHEMA = z
  .enum(['desktop', 'mobile', 'tablet'])
  .optional()
  .describe('Optional searcher device (desktop, mobile, or tablet). Applied to both comparison periods as a Google-side AND filter alongside page_contains, query_contains, and country; omitting it preserves all-device behavior.');

export const CONTENT_DECAY_DEVICES_SCHEMA = z.array(z.enum(['desktop', 'mobile', 'tablet']))
  .min(1).max(3)
  .refine((values) => new Set(values).size === values.length, 'Device list cannot contain duplicates.')
  .optional()
  .describe('Optional 1-3 distinct devices ORed at Google. Use instead of device, never both.');

export const CONTENT_DECAY_CLASSIFICATION_FILTER_SCHEMA = z
  .enum(['all', 'likely_decay', 'weak_insufficient_evidence', 'improving_visibility_with_click_volatility'])
  .default('all')
  .describe('Optional local result filter: all (default) returns every observed click-decline assessment; choose one evidence classification to focus returned rows. It does not change Google requests, source coverage, or total assessment/decay counts.');

export const CONTENT_DECAY_MIN_CLICK_LOSS_SCHEMA = z
  .number()
  .int()
  .nonnegative()
  .optional()
  .describe('Optional minimum absolute observed click decline between comparable periods (e.g. 20 means at least 20 fewer clicks). Applied only to returned assessment rows, not Google requests or unfiltered evidence counts. Omit for all observed declines; zero does not exclude any.');

/** Use identical inclusive Pacific-date windows in the tool and its guided review. */
export function resolveContentDecayComparisonPeriods(
  compareDays: number,
  endDate?: string,
  today = getSearchConsoleCalendarDate(),
) {
  CONTENT_DECAY_COMPARE_DAYS_SCHEMA.parse(compareDays);
  const formatDate = (date: Date) => date.toISOString().slice(0, 10);
  const latestFinalizedDate = new Date(`${today}T00:00:00Z`);
  latestFinalizedDate.setUTCDate(latestFinalizedDate.getUTCDate() - 3);
  const latestFinalized = formatDate(latestFinalizedDate);
  if (endDate !== undefined) {
    SEARCH_CONSOLE_DATE_SCHEMA.parse(endDate);
    if (endDate > latestFinalized) {
      throw new Error(`end_date must be no later than the latest finalized Search Console date (${latestFinalized}).`);
    }
  }
  const recentEnd = endDate ?? latestFinalized;
  const offset = (days: number) => {
    const date = new Date(`${recentEnd}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + days);
    return formatDate(date);
  };
  const previousStart = offset(-(compareDays * 2 - 1));
  const earliestDate = new Date(`${today}T00:00:00Z`);
  const dayOfMonth = earliestDate.getUTCDate();
  earliestDate.setUTCDate(1);
  earliestDate.setUTCMonth(earliestDate.getUTCMonth() - 16);
  const lastDayOfMonth = new Date(Date.UTC(
    earliestDate.getUTCFullYear(), earliestDate.getUTCMonth() + 1, 0,
  )).getUTCDate();
  earliestDate.setUTCDate(Math.min(dayOfMonth, lastDayOfMonth));
  if (previousStart < formatDate(earliestDate)) {
    throw new Error(`Comparison periods must fit within Search Console's rolling 16-month history (earliest date: ${formatDate(earliestDate)}).`);
  }
  return {
    recent: { start: offset(-(compareDays - 1)), end: recentEnd },
    previous: { start: previousStart, end: offset(-compareDays) },
  };
}
