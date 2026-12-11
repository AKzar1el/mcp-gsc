import { z } from 'zod';
import { isValidCalendarDate } from './date-validation';
import {
  assertComparableSearchAnalyticsAggregation,
  comparableAveragePosition,
  querySearchAnalytics,
  type SearchAnalyticsQuery,
  type SearchAnalyticsRow,
} from './google';

export type ShiftDimension = 'query' | 'page' | 'query_page';
export const SHIFT_DIMENSIONS: readonly ShiftDimension[] = ['query', 'page', 'query_page'];
export const SHIFT_MAX_SOURCE_ROWS_PER_PAGE = 250;
export const SHIFT_MAX_SOURCE_PAGES = 2;
export const SHIFT_MAX_WINDOW_DAYS = 31;

type Metric = {
  clicks: number;
  impressions: number;
  ctr: number;
  position: number | null;
};
type Change = {
  clicks: number;
  impressions: number;
  ctr: number | null;
  position: number | null;
  clicks_percent: number | null;
  impressions_percent: number | null;
  daily_clicks: number;
  daily_impressions: number;
};
type Matched = { keys: string[]; earlier: Metric; later: Metric; change: Change };
type OneSided = { keys: string[]; observed: Metric };
export interface ShiftSource {
  rows: SearchAnalyticsRow[];
  rows_fetched: number;
  pages_fetched: number;
  rows_per_page: number;
  page_cap: number;
  local_page_cap_reached: boolean;
  short_page_observed: boolean;
  next_source_start_row: number | null;
  aggregation_types: string[];
  first_incomplete_date: string | null;
  provider_exhaustiveness_guaranteed: false;
}
export type ShiftSourceInput = Omit<SearchAnalyticsQuery, 'rowLimit' | 'startRow'>;
export type ShiftAnalysisInput = {
  dimension: ShiftDimension;
  earlier: ShiftSource;
  later: ShiftSource;
};
export type ShiftWindow = { start: string; end: string };
export type ShiftWindows = { earlier: ShiftWindow; later: ShiftWindow };

const METRIC_SCHEMA = z.object({
  clicks: z.number(), impressions: z.number(), ctr: z.number(),
  position: z.number().nullable(),
});
const SOURCE_SCHEMA = z.object({
  rows_fetched: z.number().int().nonnegative(),
  pages_fetched: z.number().int().nonnegative(),
  rows_per_page: z.number().int().positive(),
  page_cap: z.number().int().positive(),
  local_page_cap_reached: z.boolean(),
  short_page_observed: z.boolean(),
  next_source_start_row: z.number().int().nonnegative().nullable(),
  aggregation_types: z.array(z.string()),
  first_incomplete_date: z.string().nullable().describe('Earliest explicit incomplete date or calendar date of an incomplete hour across this source’s provider pages; null if no boundary was returned.'),
  provider_exhaustiveness_guaranteed: z.literal(false),
});
const MATCHED_SCHEMA = z.object({
  keys: z.array(z.string()),
  earlier: METRIC_SCHEMA,
  later: METRIC_SCHEMA,
  change: z.object({
    clicks: z.number(), impressions: z.number(),
    ctr: z.number().nullable().describe('Difference between later and earlier CTR fractions; null if either period has zero impressions.'),
    position: z.number().nullable(),
    clicks_percent: z.number().nullable(),
    impressions_percent: z.number().nullable(),
    daily_clicks: z.number(), daily_impressions: z.number(),
  }),
});
export const QUERY_PAGE_SHIFT_OUTPUT_SCHEMA = {
  site_url: z.string(),
  search_type: z.enum(['web', 'image', 'video', 'news']),
  data_state: z.enum(['final', 'all']),
  preliminary_data_possible: z.boolean().describe('True for all-data requests or when an explicit provider incomplete boundary intersects a requested period.'),
  filters: z.object({
    country: z.string().nullable(), device: z.string().nullable(),
    query_contains: z.string().nullable(), page_contains: z.string().nullable(),
    countries: z.array(z.string()).nullable(), devices: z.array(z.string()).nullable(),
    query: z.string().nullable(), page_url: z.string().nullable(),
  }),
  periods: z.object({
    earlier: z.object({ start: z.string(), end: z.string(), days: z.number().int() }),
    later: z.object({ start: z.string(), end: z.string(), days: z.number().int() }),
    equal_duration: z.boolean(), note: z.string(),
  }),
  request_budget: z.object({
    reserved_search_analytics_calls: z.number().int(),
    actual_initial_calls: z.number().int(),
    max_source_rows_per_page: z.number().int(),
    max_source_pages: z.number().int(),
    retries_reserved_separately: z.literal(true),
    load_quota_cost_not_equivalent_to_call_count: z.literal(true),
  }),
  analyses: z.array(z.object({
    dimension: z.enum(['query', 'page', 'query_page']),
    preliminary_data_possible: z.boolean().describe('True if either period of this specific dimension may contain preliminary data; do not treat its movements as settled.'),
    source: z.object({ earlier: SOURCE_SCHEMA, later: SOURCE_SCHEMA }),
    observed_keys: z.object({
      earlier: z.number().int(), later: z.number().int(), common: z.number().int(),
      earlier_only: z.number().int(), later_only: z.number().int(),
      ambiguous_excluded: z.number().int(), malformed_excluded: z.number().int(),
      observed_jaccard: z.number().nullable(),
    }),
    matched_sample_totals: z.object({
      earlier_clicks: z.number(), later_clicks: z.number(),
      earlier_impressions: z.number(), later_impressions: z.number(),
      click_change: z.number(), impression_change: z.number(),
      not_property_wide: z.literal(true),
    }),
    signals: z.object({
      position_worsening_common_keys: z.number().int(),
      observed_key_mix_differs: z.boolean(),
      not_causal_attribution: z.literal(true),
    }),
    observed_only_samples: z.object({
      earlier: z.array(z.object({ keys: z.array(z.string()), observed: METRIC_SCHEMA })),
      later: z.array(z.object({ keys: z.array(z.string()), observed: METRIC_SCHEMA })),
      absence_is_not_zero: z.literal(true),
    }),
    ranked_declines: z.object({
      clicks: z.array(MATCHED_SCHEMA),
      impressions: z.array(MATCHED_SCHEMA),
      average_position: z.array(MATCHED_SCHEMA),
    }),
    ranked_gains: z.object({
      clicks: z.array(MATCHED_SCHEMA),
      impressions: z.array(MATCHED_SCHEMA),
      average_position: z.array(MATCHED_SCHEMA),
    }).optional().describe('Matched-key gains, returned only when include_gains is enabled; click and impression rankings use daily rates.'),
    rankings_truncated: z.boolean(),
  })),
  output_byte_limit_reached: z.boolean(),
  evidence_boundary: z.string(),
  hypotheses: z.array(z.string()),
};

export function assertShiftWindows(windows: ShiftWindows): { earlierDays: number; laterDays: number; equal: boolean } {
  const days = (window: ShiftWindow): number => {
    if (!isValidCalendarDate(window.start) || !isValidCalendarDate(window.end) || window.start > window.end) {
      throw new Error('Each comparison window requires valid ordered YYYY-MM-DD dates.');
    }
    const length = Math.round(
      (Date.parse(window.end + 'T00:00:00Z') - Date.parse(window.start + 'T00:00:00Z')) / 86_400_000,
    ) + 1;
    if (length > SHIFT_MAX_WINDOW_DAYS) {
      throw new Error('Each comparison window is limited to 31 days to bound Search Analytics load.');
    }
    return length;
  };
  const earlierDays = days(windows.earlier);
  const laterDays = days(windows.later);
  if (windows.earlier.end >= windows.later.start) {
    throw new Error('The earlier comparison window must end before the later one starts (no overlaps).');
  }
  return { earlierDays, laterDays, equal: earlierDays === laterDays };
}

export function shiftRequestBudget(includeQueryPage: boolean, sourcePages: number): number {
  if (!Number.isInteger(sourcePages) || sourcePages < 1 || sourcePages > SHIFT_MAX_SOURCE_PAGES) {
    throw new Error('source_pages must be 1 or 2.');
  }
  return 2 * (includeQueryPage ? 3 : 2) * sourcePages;
}

export async function fetchShiftSource(
  token: string,
  siteUrl: string,
  query: ShiftSourceInput,
  rowsPerPage: number,
  pageCap: number,
  beforeRetry: () => Promise<void>,
): Promise<ShiftSource> {
  if (!Number.isInteger(rowsPerPage) || rowsPerPage < 1 || rowsPerPage > SHIFT_MAX_SOURCE_ROWS_PER_PAGE ||
    !Number.isInteger(pageCap) || pageCap < 1 || pageCap > SHIFT_MAX_SOURCE_PAGES) {
    throw new Error('Source pagination exceeds the bounded query/page shift limits.');
  }
  const rows: SearchAnalyticsRow[] = [];
  const aggregations = new Set<string>();
  const seenDimensionTuples = new Set<string>();
  let observedAggregationType: string | undefined;
  let firstIncompleteDate: string | null = null;
  let pagesFetched = 0;
  let shortPage = false;
  let lastPageFull = false;
  for (let page = 0; page < pageCap; page += 1) {
    const result = await querySearchAnalytics(token, siteUrl, {
      ...query, rowLimit: rowsPerPage, startRow: page * rowsPerPage,
    }, beforeRetry);
    pagesFetched += 1;
    // Even an empty pagination probe can carry an explicit freshness boundary.
    for (const date of [result.metadata?.first_incomplete_date, result.metadata?.first_incomplete_hour?.slice(0, 10)]) {
      if (date !== undefined && (firstIncompleteDate === null || date < firstIncompleteDate)) {
        firstIncompleteDate = date;
      }
    }
    const mode = result.responseAggregationType;
    if (result.rows.length && mode) {
      if (mode !== 'auto') {
        if (observedAggregationType !== undefined && observedAggregationType !== mode) {
          throw new Error('Search Analytics returned inconsistent response aggregation across pages; no combined results are available.');
        }
        observedAggregationType = mode;
      }
      aggregations.add(mode);
    }
    if (query.dimensions.length > 0) {
      for (const row of result.rows) {
        const tuple = JSON.stringify(row.keys);
        if (seenDimensionTuples.has(tuple)) {
          throw new Error('Search Analytics returned a duplicate dimension tuple; no combined results are available.');
        }
        seenDimensionTuples.add(tuple);
      }
    }
    rows.push(...result.rows);
    lastPageFull = result.rows.length === rowsPerPage;
    if (!lastPageFull) {
      shortPage = true;
      break;
    }
  }
  return {
    rows,
    rows_fetched: rows.length,
    pages_fetched: pagesFetched,
    rows_per_page: rowsPerPage,
    page_cap: pageCap,
    local_page_cap_reached: lastPageFull && pagesFetched === pageCap,
    short_page_observed: shortPage,
    next_source_start_row: lastPageFull ? pagesFetched * rowsPerPage : null,
    aggregation_types: [...aggregations],
    first_incomplete_date: firstIncompleteDate,
    provider_exhaustiveness_guaranteed: false,
  };
}

function metrics(row: SearchAnalyticsRow): Metric {
  return {
    clicks: row.clicks,
    impressions: row.impressions,
    ctr: row.ctr,
    position: comparableAveragePosition(row),
  };
}
function percent(later: number, earlier: number): number | null {
  if (earlier === 0) return later === 0 ? 0 : null;
  return Math.round(((later - earlier) / earlier) * 1000) / 10;
}
function observedMap(rows: SearchAnalyticsRow[], dimension: ShiftDimension) {
  const expected = dimension === 'query_page' ? 2 : 1;
  const candidates = new Map<string, { keys: string[]; observed: Metric }>();
  const ambiguous = new Set<string>();
  let malformed = 0;
  for (const row of rows) {
    if (!Array.isArray(row.keys) || row.keys.length !== expected ||
      row.keys.some((key) => typeof key !== 'string' || key.trim() === '')) {
      malformed += 1;
      continue;
    }
    // Keep exact nonblank identities; trimming would merge distinct keys.
    // JSON tuples avoid collisions between e.g. ['a,b'] and ['a', 'b'].
    // Duplicate provider tuples are ambiguous; never overwrite or sum them.
    const identifier = JSON.stringify(row.keys);
    if (candidates.has(identifier)) ambiguous.add(identifier);
    else candidates.set(identifier, { keys: [...row.keys], observed: metrics(row) });
  }
  for (const key of ambiguous) candidates.delete(key);
  return { candidates, ambiguous, malformed };
}
function keyOrder(a: { keys: string[] }, b: { keys: string[] }): number {
  // Exact tuples may collate equally despite distinct code units. Use a total
  // order independent of the runtime locale and provider row order.
  const left = JSON.stringify(a.keys);
  const right = JSON.stringify(b.keys);
  return left < right ? -1 : left > right ? 1 : 0;
}
function comparableSource(source: ShiftSource) {
  const modes = [...new Set(source.aggregation_types.filter(mode => mode !== 'auto'))];
  if (source.rows.length && modes.length > 1) {
    throw new Error('Search Analytics returned inconsistent response aggregation across pages; no combined results are available.');
  }
  return {
    rows: source.rows,
    pagesFetched: source.pages_fetched,
    localLimitReached: source.local_page_cap_reached,
    ...(source.rows.length && modes.length === 1 ? { responseAggregationType: modes[0] } : {}),
  };
}
function summarizeOne(input: ShiftAnalysisInput, earlierDays: number, laterDays: number, rankLimit: number, minImpressions: number, includeGains: boolean) {
  assertComparableSearchAnalyticsAggregation(comparableSource(input.earlier), comparableSource(input.later));
  const before = observedMap(input.earlier.rows, input.dimension);
  const after = observedMap(input.later.rows, input.dimension);
  const excluded = new Set([...before.ambiguous, ...after.ambiguous]);
  for (const key of excluded) {
    before.candidates.delete(key);
    after.candidates.delete(key);
  }
  const common: Matched[] = [];
  const earlierOnly: OneSided[] = [];
  const laterOnly: OneSided[] = [];
  for (const [id, previous] of before.candidates) {
    const recent = after.candidates.get(id);
    if (!recent) {
      earlierOnly.push(previous);
      continue;
    }
    const older = previous.observed;
    const newer = recent.observed;
    common.push({
      keys: previous.keys, earlier: older, later: newer,
      change: {
        clicks: newer.clicks - older.clicks,
        impressions: newer.impressions - older.impressions,
        ctr: newer.impressions > 0 && older.impressions > 0
          ? newer.ctr - older.ctr : null,
        position: older.position !== null && newer.position !== null
          ? newer.position - older.position : null,
        clicks_percent: percent(newer.clicks, older.clicks),
        impressions_percent: percent(newer.impressions, older.impressions),
        daily_clicks: newer.clicks / laterDays - older.clicks / earlierDays,
        daily_impressions: newer.impressions / laterDays - older.impressions / earlierDays,
      },
    });
  }
  for (const [id, recent] of after.candidates) {
    if (!before.candidates.has(id)) laterOnly.push(recent);
  }
  const sameScope = common.filter((entry) =>
    entry.earlier.impressions >= minImpressions && entry.later.impressions >= minImpressions);
  const rankings = {
    clicks: sameScope.filter((entry) => entry.change.daily_clicks < 0)
      .sort((a, b) => a.change.daily_clicks - b.change.daily_clicks ||
        a.change.daily_impressions - b.change.daily_impressions || keyOrder(a, b)),
    impressions: sameScope.filter((entry) => entry.change.daily_impressions < 0)
      .sort((a, b) => a.change.daily_impressions - b.change.daily_impressions ||
        a.change.daily_clicks - b.change.daily_clicks || keyOrder(a, b)),
    average_position: sameScope.filter((entry) => entry.change.position !== null && entry.change.position > 0)
      .sort((a, b) => b.change.position! - a.change.position! ||
        a.change.daily_impressions - b.change.daily_impressions || keyOrder(a, b)),
  };
  const gains = includeGains ? {
    clicks: sameScope.filter((entry) => entry.change.daily_clicks > 0)
      .sort((a, b) => b.change.daily_clicks - a.change.daily_clicks ||
        b.change.daily_impressions - a.change.daily_impressions || keyOrder(a, b)),
    impressions: sameScope.filter((entry) => entry.change.daily_impressions > 0)
      .sort((a, b) => b.change.daily_impressions - a.change.daily_impressions ||
        b.change.daily_clicks - a.change.daily_clicks || keyOrder(a, b)),
    average_position: sameScope.filter((entry) => entry.change.position !== null && entry.change.position < 0)
      .sort((a, b) => a.change.position! - b.change.position! ||
        b.change.daily_impressions - a.change.daily_impressions || keyOrder(a, b)),
  } : undefined;
  const matchedTotals = common.reduce((acc, item) => {
    acc.earlier_clicks += item.earlier.clicks;
    acc.later_clicks += item.later.clicks;
    acc.earlier_impressions += item.earlier.impressions;
    acc.later_impressions += item.later.impressions;
    return acc;
  }, { earlier_clicks: 0, later_clicks: 0, earlier_impressions: 0, later_impressions: 0 });
  const observedUnion = before.candidates.size + after.candidates.size - common.length;
  const sample = (items: OneSided[]) => items.sort((a, b) =>
    b.observed.impressions - a.observed.impressions ||
    b.observed.clicks - a.observed.clicks || keyOrder(a, b)).slice(0, 3);
  return {
    dimension: input.dimension,
    source: {
      earlier: stripRows(input.earlier), later: stripRows(input.later),
    },
    observed_keys: {
      earlier: before.candidates.size, later: after.candidates.size,
      common: common.length, earlier_only: earlierOnly.length, later_only: laterOnly.length,
      ambiguous_excluded: excluded.size,
      malformed_excluded: before.malformed + after.malformed,
      observed_jaccard: observedUnion ? common.length / observedUnion : null,
    },
    matched_sample_totals: {
      ...matchedTotals,
      click_change: matchedTotals.later_clicks - matchedTotals.earlier_clicks,
      impression_change: matchedTotals.later_impressions - matchedTotals.earlier_impressions,
      not_property_wide: true as const,
    },
    signals: {
      position_worsening_common_keys: common.filter((entry) =>
        entry.change.position !== null && entry.change.position > 0).length,
      observed_key_mix_differs: earlierOnly.length > 0 || laterOnly.length > 0,
      not_causal_attribution: true as const,
    },
    observed_only_samples: {
      earlier: sample(earlierOnly), later: sample(laterOnly), absence_is_not_zero: true as const,
    },
    ranked_declines: {
      clicks: rankings.clicks.slice(0, rankLimit),
      impressions: rankings.impressions.slice(0, rankLimit),
      average_position: rankings.average_position.slice(0, rankLimit),
    },
    ...(gains ? {
      ranked_gains: {
        clicks: gains.clicks.slice(0, rankLimit),
        impressions: gains.impressions.slice(0, rankLimit),
        average_position: gains.average_position.slice(0, rankLimit),
      },
    } : {}),
    rankings_truncated: [...Object.values(rankings), ...Object.values(gains ?? {})]
      .some((items) => items.length > rankLimit),
  };
}
function stripRows(source: ShiftSource): Omit<ShiftSource, 'rows'> {
  const { rows: _rows, ...metadata } = source;
  return metadata;
}

export function buildShiftReport(input: {
  siteUrl: string;
  searchType: 'web' | 'image' | 'video' | 'news';
  dataState: 'final' | 'all';
  filters: {
    country?: string; device?: string; query_contains?: string; page_contains?: string;
    countries?: string[]; devices?: string[]; query?: string; page_url?: string;
  };
  windows: ShiftWindows;
  sources: ShiftAnalysisInput[];
  rowsPerPage: number;
  sourcePages: number;
  includeQueryPage: boolean;
  includeGains?: boolean;
  resultLimit: number;
  minImpressionsPerPeriod: number;
}) {
  const periods = assertShiftWindows(input.windows);
  if (!Number.isInteger(input.resultLimit) || input.resultLimit < 1 || input.resultLimit > 10 ||
    !Number.isInteger(input.minImpressionsPerPeriod) || input.minImpressionsPerPeriod < 0) {
    throw new Error('Result limits or minimum impressions are invalid.');
  }
  const expected = input.includeQueryPage ? SHIFT_DIMENSIONS : SHIFT_DIMENSIONS.slice(0, 2);
  if (input.sources.length !== expected.length ||
    input.sources.some((source, index) => source.dimension !== expected[index])) {
    throw new Error('Shift source dimensions must be ordered query, page, then optional query_page.');
  }
  const intersectsIncomplete = (source: ShiftSource, end: string) =>
    source.first_incomplete_date !== null && source.first_incomplete_date <= end;
  const analyses = input.sources.map((source) => ({
    ...summarizeOne(source, periods.earlierDays, periods.laterDays,
      input.resultLimit, input.minImpressionsPerPeriod, input.includeGains ?? false),
    preliminary_data_possible: input.dataState === 'all' ||
      intersectsIncomplete(source.earlier, input.windows.earlier.end) ||
      intersectsIncomplete(source.later, input.windows.later.end),
  }));
  const preliminaryPossible = analyses.some((analysis) => analysis.preliminary_data_possible);
  const result = {
    site_url: input.siteUrl, search_type: input.searchType,
    data_state: input.dataState, preliminary_data_possible: preliminaryPossible,
    filters: {
      country: input.filters.country ?? null,
      device: input.filters.device ?? null,
      query_contains: input.filters.query_contains ?? null,
      page_contains: input.filters.page_contains ?? null,
      countries: input.filters.countries ?? null,
      devices: input.filters.devices ?? null,
      query: input.filters.query ?? null,
      page_url: input.filters.page_url ?? null,
    },
    periods: {
      earlier: { ...input.windows.earlier, days: periods.earlierDays },
      later: { ...input.windows.later, days: periods.laterDays },
      equal_duration: periods.equal,
      note: periods.equal
        ? 'Equal-duration, disjoint Pacific-date windows; all changes are between observed same keys.'
        : 'Unequal-duration, disjoint Pacific-date windows: prioritize daily-rate differences; raw changes are not like-for-like.',
    },
    request_budget: {
      reserved_search_analytics_calls: shiftRequestBudget(input.includeQueryPage, input.sourcePages),
      actual_initial_calls: input.sources.reduce((count, source) =>
        count + source.earlier.pages_fetched + source.later.pages_fetched, 0),
      max_source_rows_per_page: input.rowsPerPage,
      max_source_pages: input.sourcePages,
      retries_reserved_separately: true as const,
      load_quota_cost_not_equivalent_to_call_count: true as const,
    },
    analyses,
    output_byte_limit_reached: false,
    evidence_boundary: 'Measured changes use only exact, nonblank dimension tuples observed in both bounded Search Analytics periods; blank identifiers are excluded as malformed, and omitted or ambiguous keys are never imputed as zero. CTR changes require positive impressions in both periods and are null otherwise. Query, page and query-page samples overlap and MUST NOT be summed. Contradictory concrete aggregation modes are rejected; an absent or auto mode is unverified. Provider may return only top rows, including after a short page; these are neither property-wide totals nor index-coverage evidence.'
      + (preliminaryPossible ? ' Preliminary data is possible: treat movements and rankings in flagged analyses as provisional, withhold settled conclusions or recommendations from them, and keep independently finalized observations separate.' : ''),
    hypotheses: [
      'Worsening average position on matched returned keys could contribute to lower visibility; it is not proof of ranking causation or a live rank.',
      'Differences in earlier-only/later-only returned keys indicate changed observed sample composition, not verified appearances, disappearances or deindexing.',
    ],
  };
  // Long Google queries/URLs make count-only bounds insufficient. Trim tails
  // from the longest lists first so earlier dimensions cannot starve others.
  const lists = analyses.flatMap((analysis) => [
    { items: analysis.ranked_declines.average_position, ranked: true, analysis },
    { items: analysis.ranked_declines.impressions, ranked: true, analysis },
    { items: analysis.ranked_declines.clicks, ranked: true, analysis },
    ...(analysis.ranked_gains ? [
      { items: analysis.ranked_gains.average_position, ranked: true, analysis },
      { items: analysis.ranked_gains.impressions, ranked: true, analysis },
      { items: analysis.ranked_gains.clicks, ranked: true, analysis },
    ] : []),
    { items: analysis.observed_only_samples.later, ranked: false, analysis },
    { items: analysis.observed_only_samples.earlier, ranked: false, analysis },
  ]);
  const encoder = new TextEncoder();
  const bytes = (value: unknown) => encoder.encode(JSON.stringify(value)).byteLength;
  let remainingBytes = bytes(result);
  while (remainingBytes > 44_000) {
    const candidate = lists.reduce<typeof lists[number] | undefined>((longest, list) =>
      list.items.length > (longest?.items.length ?? 0) ? list : longest, undefined);
    if (!candidate) {
      throw new Error('Shift report metadata exceeds the response byte budget.');
    }
    // Removing a JSON array tail also removes its preceding comma if any.
    // Account for false -> true flags (one byte shorter) exactly, rather
    // than repeatedly serializing every surviving long key.
    const hadComma = candidate.items.length > 1;
    const removed = candidate.items.pop()!;
    remainingBytes -= bytes(removed) + Number(hadComma);
    if (candidate.ranked && !candidate.analysis.rankings_truncated) {
      candidate.analysis.rankings_truncated = true;
      remainingBytes -= 1;
    }
    if (!result.output_byte_limit_reached) {
      result.output_byte_limit_reached = true;
      remainingBytes -= 1;
    }
  }
  return result;
}
