import {
  querySearchAnalytics,
  type DimensionFilterGroup,
  type SearchAnalyticsResponse,
  type SearchAnalyticsRow,
} from './google';
import type { GoogleAccessTokenProvider } from './access-token-lifecycle';
import { getSearchConsoleCalendarDate } from './date-validation';
import { assertUrlWithinSearchConsoleProperty } from './indexing-property-authorization';

interface DateRanges {
  currentStart: string;
  currentEnd: string;
  prevStart: string;
  prevEnd: string;
}

interface SiteTotals {
  clicks: number;
  impressions: number;
  ctr: number;
  position: number | null;
}

interface QueryRow {
  query: string;
  clicks: number;
  impressions: number;
  ctr: number;
  position?: number;
}

interface PageRow {
  page: string;
  clicks: number;
  impressions: number;
  ctr: number;
  position: number | null;
}

type MoverType = 'rising' | 'falling' | 'new_impressions';

interface Mover {
  type: MoverType;
  query: string;
  currentClicks: number;
  prevClicks: number;
  currentImpressions: number;
  prevImpressions: number;
  currentPosition?: number;
  prevPosition?: number;
  change: number;
}

interface Movers {
  rising: Mover[];
  falling: Mover[];
  newImpressions: Mover[];
}

interface ObservedQueryOverlap {
  current: number;
  previous: number;
  common: number;
  commonNonOperator: number;
}

type ActionKey =
  | 'indexing_blocked'
  | 'review_zero_impression_scope'
  | 'ctr_zero'
  | 'investigate_drop'
  | 'investigate_aggregate_drop'
  | 'promote_rising'
  | 'celebrate_and_double_down'
  | 'publish_one_post'
  | 'review_search_surface';

interface ActionItem {
  headline: string;
  why: string;
  how: string;
}

const FINALIZED_DIGEST_NOTICE = '> **Finalized-only Search Analytics:** Both periods were requested with Google\'s final data state. This excludes preliminary rows but does not guarantee complete coverage.';

export function resolveWeeklyDigestEndDate(
  endDate: string | undefined,
  today: string,
): string {
  if (endDate) return endDate;

  const latestCompleteDate = new Date(`${today}T00:00:00Z`);
  latestCompleteDate.setUTCDate(latestCompleteDate.getUTCDate() - 3);
  return latestCompleteDate.toISOString().slice(0, 10);
}

/** Preliminary snapshots use current-week evidence only; page movement adds one finalized read. */
export function weeklyDigestAnalyticsRequestCount(endDate: string, today: string, includePageMovers = false): 3 | 5 | 6 {
  return endDate > resolveWeeklyDigestEndDate(undefined, today) ? 3 : includePageMovers ? 6 : 5;
}

function assertConsistentWeeklyAggregation(
  current: SearchAnalyticsResponse,
  previous: SearchAnalyticsResponse,
  group: 'totals' | 'queries',
): void {
  const currentMode = current.responseAggregationType;
  const previousMode = previous.responseAggregationType;
  // Only compare aggregation evidence from responses that contribute metric rows.
  // Missing/auto metadata does not establish a concrete contradictory mode.
  if (current.rows.length > 0 && previous.rows.length > 0
    && currentMode !== undefined && currentMode !== 'auto'
    && previousMode !== undefined && previousMode !== 'auto'
    && currentMode !== previousMode) {
    throw new Error(`Search Analytics returned inconsistent response aggregation for weekly ${group}; no week-over-week report is available.`);
  }
}

export type WeeklyDigestComparisonStatus = 'finalized_comparison' | 'preliminary_snapshot' | 'finality_unverified' | 'missing_aggregate';

interface WeeklyAggregateMetrics {
  clicks: number;
  impressions: number;
  ctr: number | null;
  position: number | null;
}

interface WeeklyAggregateEvidence {
  current: WeeklyAggregateMetrics | null;
  previous: WeeklyAggregateMetrics | null;
  change: {
    clicks_delta: number;
    impressions_delta: number;
    ctr_percentage_point_delta: number | null;
    position_delta: number | null;
  } | null;
}

interface WeeklyPageObservation {
  page: string;
  clicks: number;
  impressions: number;
}

interface WeeklyPageMovementEvidence {
  current_identified_page_count: number;
  previous_identified_page_count: number;
  matched_page_count: number;
  selected_movers: Array<{
    page: string;
    previous_clicks: number;
    current_clicks: number;
    clicks_delta: number;
    previous_impressions: number;
    current_impressions: number;
    impressions_delta: number;
  }>;
  current_only: { count: number; examples: WeeklyPageObservation[] };
  previous_only: { count: number; examples: WeeklyPageObservation[] };
}

export type WeeklyDigestReport = {
  markdown: string;
  scope: {
    site_url: string;
    search_type: 'web' | 'image' | 'video' | 'news';
    data_state: 'all' | 'final';
    current_period: { start_date: string; end_date: string };
    previous_period: { start_date: string; end_date: string } | null;
    dimension_filter_groups: DimensionFilterGroup[];
    comparison_status: WeeklyDigestComparisonStatus;
  };
  aggregate_evidence: WeeklyAggregateEvidence;
  page_movement_evidence: WeeklyPageMovementEvidence | null;
};

export async function generateWeeklyDigestReport(
  accessTokens: GoogleAccessTokenProvider,
  googleId: string,
  siteUrl: string,
  endDate: string,
  beforeRetry?: () => Promise<void>,
  today: string = getSearchConsoleCalendarDate(),
  pageContains?: string,
  searchType: 'web' | 'image' | 'video' | 'news' = 'web',
  device?: 'desktop' | 'mobile' | 'tablet',
  queryContains?: string,
  country?: string,
  countries?: string[],
  devices?: Array<'desktop' | 'mobile' | 'tablet'>,
  pageUrl?: string,
  query?: string,
  includePageMovers = false,
): Promise<WeeklyDigestReport> {
  if (pageContains && pageUrl) {
    throw new Error('Use page_contains or page_url, not both.');
  }
  if (pageUrl) assertUrlWithinSearchConsoleProperty(pageUrl, siteUrl, 'page_url');
  if (query !== undefined && queryContains !== undefined) {
    throw new Error('Use query or query_contains, not both.');
  }
  if (country && countries?.length) {
    throw new Error('Use country or countries, not both.');
  }
  if (device && devices?.length) {
    throw new Error('Use device or devices, not both.');
  }
  const dates = computeDateRanges(endDate);
  const isPreliminary = weeklyDigestAnalyticsRequestCount(endDate, today) === 3;
  // Explicit recent dates opt into Google's fresh rows; historical/default dates remain finalized-only.
  const requestedDataState = isPreliminary ? 'all' : 'final';
  const filters: DimensionFilterGroup['filters'] = [];
  if (pageUrl) {
    filters.push({ dimension: 'page', operator: 'equals', expression: pageUrl });
  } else if (pageContains) {
    filters.push({ dimension: 'page', operator: 'contains', expression: pageContains });
  }
  if (device) {
    filters.push({ dimension: 'device', operator: 'equals', expression: device.toUpperCase() });
  }
  if (query !== undefined) {
    filters.push({ dimension: 'query', operator: 'equals', expression: query });
  } else if (queryContains) {
    filters.push({ dimension: 'query', operator: 'contains', expression: queryContains });
  }
  if (country) {
    filters.push({ dimension: 'country', operator: 'equals', expression: country.toUpperCase() });
  }
  const filterLists: NonNullable<DimensionFilterGroup['filterLists']> = [];
  if (countries?.length) {
    filterLists.push({ dimension: 'country', expressions: countries.map((value) => value.toUpperCase()) });
  }
  if (devices?.length) {
    filterLists.push({ dimension: 'device', expressions: devices.map((value) => value.toUpperCase()) });
  }
  const dimensionFilterGroups: DimensionFilterGroup[] | undefined = filters.length > 0 || filterLists.length > 0
    ? [{ groupType: 'and', filters, ...(filterLists.length ? { filterLists } : {}) }]
    : undefined;
  const report = (markdown: string, comparison_status: WeeklyDigestComparisonStatus, pageMovementEvidence: WeeklyPageMovementEvidence | null = null): WeeklyDigestReport => ({
    markdown,
    scope: {
      site_url: siteUrl,
      search_type: searchType,
      data_state: requestedDataState,
      current_period: { start_date: dates.currentStart, end_date: dates.currentEnd },
      previous_period: isPreliminary ? null : { start_date: dates.prevStart, end_date: dates.prevEnd },
      dimension_filter_groups: dimensionFilterGroups ?? [],
      comparison_status,
    },
    aggregate_evidence: weeklyAggregateEvidence(currentTotalsResponse.rows[0], prevTotalsResponse?.rows[0], comparison_status),
    page_movement_evidence: pageMovementEvidence,
  });
  const pageScopeNotice = pageUrl
    ? `> **Exact page URL filter:** Metrics, queries and pages are restricted to ${escapeMarkdownInline(pageUrl)} using Google's case-sensitive page equals filter; this is not property-wide traffic or sibling-page traffic.`
    : pageContains
      ? `> **Page URL filter:** Metrics, queries and pages include only URLs containing ${escapeMarkdownInline(pageContains)} (case-insensitive); this is not property-wide traffic.`
      : undefined;
  const deviceScopeNotice = devices?.length
    ? `> **Device filters:** ${devices.map((value) => value[0].toUpperCase() + value.slice(1)).join(', ')} (OR within selected devices). All figures are limited to those devices and are not property-wide totals.`
    : device
      ? `> **Device filter:** ${device[0].toUpperCase() + device.slice(1)} searches only. Figures exclude other devices and are not property-wide totals.`
      : undefined;
  const queryScopeNotice = query !== undefined
    ? `> **Exact query filter:** ${escapeMarkdownInline(query)} (case-sensitive Google-side equality). All figures cover only that query, not property-wide totals; anonymized queries may be omitted by Google.`
    : queryContains
      ? `> **Query topic filter:** ${escapeMarkdownInline(queryContains)} (case-insensitive). All figures cover only matching search queries, not property-wide totals; anonymized queries may be omitted by Google.`
      : undefined;
  const countryScopeNotice = countries?.length
    ? `> **Country filters:** ${countries.map((value) => value.toUpperCase()).join(', ')} (ISO 3166-1 alpha-3; OR within selected countries). Metrics reflect searcher location only and are not property-wide traffic; URL language is not searcher location.`
    : country
      ? `> **Country filter:** ${country.toUpperCase()} (ISO 3166-1 alpha-3). Metrics include only searches attributed to this country, not property-wide traffic; a page language or URL path does not determine searcher location.`
      : undefined;
  const searchTypeNotice = searchType === 'web'
    ? undefined
    : `> **Search type:** ${searchType === 'image' ? 'Image search' : searchType === 'video' ? 'Video search' : 'Google Search News tab (not Google News app)'}. All figures are specific to this Search Console search type, not combined Web search traffic.`;
  const typeFilter = searchType === 'web' ? {} : { type: searchType };
  const accessToken = await accessTokens.getAccessToken(googleId);

  const [
    currentTotalsResponse,
    prevTotalsResponse,
    currentQueriesResponse,
    prevQueriesResponse,
    currentPagesResponse,
    prevPagesResponse,
  ] = await Promise.all([
    querySearchAnalytics(accessToken, siteUrl, {
      startDate: dates.currentStart,
      endDate: dates.currentEnd,
      dimensions: [],
      rowLimit: 1,
      dataState: requestedDataState,
      dimensionFilterGroups,
      ...typeFilter,
    }, beforeRetry),
    // Preliminary snapshots never consume previous-week evidence.
    isPreliminary
      ? Promise.resolve(undefined)
      : querySearchAnalytics(accessToken, siteUrl, {
        startDate: dates.prevStart,
        endDate: dates.prevEnd,
        dimensions: [],
        rowLimit: 1,
        dataState: requestedDataState,
        dimensionFilterGroups,
        ...typeFilter,
      }, beforeRetry),
    querySearchAnalytics(accessToken, siteUrl, {
      startDate: dates.currentStart,
      endDate: dates.currentEnd,
      dimensions: ['query'],
      rowLimit: 25,
      dataState: requestedDataState,
      dimensionFilterGroups,
      ...typeFilter,
    }, beforeRetry),
    isPreliminary
      ? Promise.resolve(undefined)
      : querySearchAnalytics(accessToken, siteUrl, {
        startDate: dates.prevStart,
        endDate: dates.prevEnd,
        dimensions: ['query'],
        rowLimit: 25,
        dataState: requestedDataState,
        dimensionFilterGroups,
        ...typeFilter,
      }, beforeRetry),
    querySearchAnalytics(accessToken, siteUrl, {
      startDate: dates.currentStart,
      endDate: dates.currentEnd,
      dimensions: ['page'],
      rowLimit: 10,
      dataState: requestedDataState,
      dimensionFilterGroups,
      ...typeFilter,
    }, beforeRetry),
    !isPreliminary && includePageMovers
      ? querySearchAnalytics(accessToken, siteUrl, {
        startDate: dates.prevStart,
        endDate: dates.prevEnd,
        dimensions: ['page'],
        rowLimit: 10,
        dataState: requestedDataState,
        dimensionFilterGroups,
        ...typeFilter,
      }, beforeRetry)
      : Promise.resolve(undefined),
  ]);

  const currentQueries = rowsToQueries(currentQueriesResponse.rows);
  const currentPages = rowsToPages(currentPagesResponse.rows);
  // Blank keys are returned rows, but cannot identify a query or a page.
  // Keep the original aggregate and raw row availability evidence separate.
  const identifiedQueries = currentQueries.filter((row) => row.query.trim() !== '');
  const identifiedPages = currentPages.filter((row) => row.page.trim() !== '');

  // An explicit provider freshness boundary outweighs the requested final state.
  // Check each response against its own period, even when it contains no rows.
  const freshnessSources = [
    [currentTotalsResponse, dates.currentEnd, 'current aggregate'],
    [currentQueriesResponse, dates.currentEnd, 'current queries'],
    [currentPagesResponse, dates.currentEnd, 'current pages'],
    [prevTotalsResponse, dates.prevEnd, 'previous aggregate'],
    [prevQueriesResponse, dates.prevEnd, 'previous queries'],
    [prevPagesResponse, dates.prevEnd, 'previous pages'],
  ] as const;
  const incompleteSources = freshnessSources.flatMap(([response, end, label]) => {
    const boundaries = [response?.metadata?.first_incomplete_date, response?.metadata?.first_incomplete_hour]
      .filter((boundary): boundary is string => boundary !== undefined && boundary.slice(0, 10) <= end);
    return boundaries.length ? [`${label}: ${boundaries.join(', ')}`] : [];
  });
  const finalityContradicted = !isPreliminary && incompleteSources.length > 0;

  // Fresh or explicitly incomplete sources cannot support finalized week-on-week
  // claims. Preserve directly returned current-week observations without advice.
  if (isPreliminary || finalityContradicted) {
    const lines = [
      `# Your weekly site report - ${escapeMarkdownInline(siteDisplayName(siteUrl))}`,
      `### ${finalityContradicted ? 'Current-week snapshot (finality unverified)' : 'Preliminary snapshot'} for ${dates.currentStart} to ${dates.currentEnd}`,
      '',
      ...searchConsoleReviewLines(siteUrl),
      ...(searchTypeNotice ? [searchTypeNotice, ''] : []),
      ...(pageScopeNotice ? [pageScopeNotice, ''] : []),
      ...(deviceScopeNotice ? [deviceScopeNotice, ''] : []),
      ...(queryScopeNotice ? [queryScopeNotice, ''] : []),
      ...(countryScopeNotice ? [countryScopeNotice, ''] : []),
      finalityContradicted
        ? `> **Search Console finality unverified:** Google returned an explicit incomplete-data boundary despite the finalized-only request (${incompleteSources.join('; ')}). These source periods cannot be treated as finalized.`
        : '> **Preliminary Search Console data:** Explicitly requested recent dates may include incomplete metrics. Google may revise these values as reporting finishes.',
      ...(isPreliminary && incompleteSources.length > 0
        ? [`> Google reported incomplete-data boundaries (${incompleteSources.join('; ')}).`]
        : []),
      '',
    ];
    if (currentTotalsResponse.rows.length === 0) {
      lines.push(
        '## Data availability',
        'Search Console returned no aggregate row yet for the requested week; missing data is not a measured zero.',
      );
    } else {
      const totals = totalsFromRow(currentTotalsResponse.rows[0]);
      lines.push(
        '## Available current-week metrics',
        `- ${formatNumber(totals.clicks)} clicks`,
        `- ${formatNumber(totals.impressions)} impressions`,
        `- ${formatCtr(totals)} click-through rate (CTR; ${finalityContradicted ? 'finality unverified' : 'preliminary'}, no week-over-week comparison)`,
      );
    }
    // A missing aggregate row is not a zero, but independently returned
    // dimension rows can still provide useful preliminary evidence.
    const pages = identifiedPages.slice(0, 3);
    if (pages.length > 0) {
      lines.push('', '## Selected returned page rows (not exhaustive)');
      for (const page of pages) {
        lines.push(`- ${topPageMarkdown(page.page, page.page)}: ${formatNumber(page.clicks)} clicks, ${formatNumber(page.impressions)} impressions, ${formatPageSearchContext(page)}`);
      }
    }
    const queries = identifiedQueries.slice(0, 3);
    if (queries.length > 0) {
      lines.push('', '## Selected returned query rows (not exhaustive)');
      for (const query of queries) {
        lines.push(`- ${escapeMarkdownInline(query.query)}: ${formatNumber(query.clicks)} clicks, ${formatNumber(query.impressions)} impressions`);
      }
    }
    lines.push(
      '',
      '## Limitations',
      finalityContradicted
        ? 'No week-over-week comparisons, query-mover conclusions, or SEO action recommendations are made because source finality is unverified. Recheck after both periods are finalized.'
        : 'No week-over-week comparisons, query-mover conclusions, or SEO action recommendations are made from these preliminary numbers. Recheck after the week is finalized.',
    );
    return report(lines.join('\n'), finalityContradicted ? 'finality_unverified' : 'preliminary_snapshot');
  }

  if (!prevTotalsResponse || !prevQueriesResponse) {
    throw new Error('Finalized weekly reports require both previous-week responses.');
  }

  // No aggregate row is not a measured zero. Avoid manufacturing a weekly drop
  // or an indexing diagnosis when Search Console returns no data for either week.
  const missingPeriods = [
    ...(currentTotalsResponse.rows.length === 0
      ? [`${dates.currentStart} to ${dates.currentEnd}`]
      : []),
    ...(prevTotalsResponse.rows.length === 0
      ? [`${dates.prevStart} to ${dates.prevEnd}`]
      : []),
  ];
  if (missingPeriods.length > 0) {
    const observedCurrent = currentTotalsResponse.rows[0];
    const observedRow = observedCurrent ?? prevTotalsResponse.rows[0];
    const observedTotals = observedRow ? totalsFromRow(observedRow) : undefined;
    const observedPeriod = observedCurrent
      ? `Current week (${dates.currentStart} to ${dates.currentEnd})`
      : `Previous week (${dates.prevStart} to ${dates.prevEnd})`;
    const previousObservedQueries = rowsToQueries(prevQueriesResponse.rows)
      .filter((row) => row.query.trim() !== '' && !isOperatorQuery(row.query) && row.impressions > 0)
      .sort((a, b) => b.impressions - a.impressions || a.query.localeCompare(b.query))
      .slice(0, 3);
    return report([
      `# Your weekly site report - ${escapeMarkdownInline(siteDisplayName(siteUrl))}`,
      `### Week of ${dates.currentStart} to ${dates.currentEnd}`,
      '',
      ...searchConsoleReviewLines(siteUrl),
      FINALIZED_DIGEST_NOTICE,
      '',
      ...(searchTypeNotice ? [searchTypeNotice, ''] : []),
      ...(pageScopeNotice ? [pageScopeNotice, ''] : []),
      ...(deviceScopeNotice ? [deviceScopeNotice, ''] : []),
      ...(queryScopeNotice ? [queryScopeNotice, ''] : []),
      ...(countryScopeNotice ? [countryScopeNotice, ''] : []),
      '## Data availability',
      `Google Search Console returned no aggregate Search Analytics row for ${missingPeriods.join(' and ')}.`,
      'An empty API response does not establish a measured zero for clicks or impressions. It may reflect no search activity or data that has not yet been processed.',
      'A week-over-week comparison and SEO action recommendation are withheld rather than treating absent rows as confirmed traffic loss.',
      // The available period is still measured evidence, even when its counts are zero.
      ...(observedTotals ? [
        '',
        '## Available aggregate metrics (no comparison)',
        `- ${observedPeriod}: ${formatNumber(observedTotals.clicks)} clicks, ${formatNumber(observedTotals.impressions)} impressions, CTR ${formatCtr(observedTotals)}, average position ${observedTotals.position === null ? 'unavailable' : formatPosition(observedTotals.position)}.`,
      ] : []),
      // The aggregate can be absent even when dimensioned rows are available.
      // Preserve only directly returned current-period observations, not inferred totals.
      ...(identifiedPages.length > 0 ? [
        '',
        '## Selected returned page rows (not exhaustive)',
        ...identifiedPages.slice(0, 3).map((page) =>
          `- ${topPageMarkdown(page.page, page.page)}: ${formatNumber(page.clicks)} clicks, ${formatNumber(page.impressions)} impressions, ${formatPageSearchContext(page)}`),
      ] : []),
      ...(identifiedQueries.length > 0 ? [
        '',
        '## Selected returned query rows (not exhaustive)',
        ...identifiedQueries.slice(0, 3).map((query) =>
          `- ${escapeMarkdownInline(query.query)}: ${formatNumber(query.clicks)} clicks, ${formatNumber(query.impressions)} impressions`),
      ] : []),
      ...(previousObservedQueries.length > 0 ? [
        '',
        '## Previously returned query rows (not exhaustive)',
        `> These queries were observed in the previous ${dates.prevStart} to ${dates.prevEnd} sample (up to 25 rows), not necessarily absent from the current week. Missing aggregate data or unreturned current rows are not evidence of lost traffic. Diagnostic search-operator queries are excluded.`,
        ...previousObservedQueries.map((query) =>
          `- ${escapeMarkdownInline(query.query)}: ${formatNumber(query.clicks)} ${query.clicks === 1 ? 'click' : 'clicks'}, ${formatNumber(query.impressions)} impressions last week.`),
      ] : []),
      '',
      '## What to check',
      '1. Open the Search Console Performance report and check its latest available reporting date.',
      '2. Query the same period grouped by date, or compare an earlier finalized week, to identify which days contain data.',
      '3. Search Analytics alone does not tell us whether Google crawled or indexed a URL; use this server\'s `urls.inspect` tool to inspect Google\'s indexed version of a representative URL, not the live page, before diagnosing an indexing issue.',
    ].join('\n'), 'missing_aggregate');
  }
  assertConsistentWeeklyAggregation(currentTotalsResponse, prevTotalsResponse, 'totals');
  assertConsistentWeeklyAggregation(currentQueriesResponse, prevQueriesResponse, 'queries');
  const currentTotals = totalsFromRow(currentTotalsResponse.rows[0]);
  const prevTotals = totalsFromRow(prevTotalsResponse.rows[0]);
  const prevQueries = rowsToQueries(prevQueriesResponse.rows);

  const currentQueryKeys = new Set(identifiedQueries.map((row) => row.query));
  const previousQueryKeys = new Set(prevQueries.map((row) => row.query).filter((query) => query.trim() !== ''));
  const commonQueryKeys = [...currentQueryKeys].filter((query) => previousQueryKeys.has(query));
  const observedQueryOverlap: ObservedQueryOverlap = {
    current: currentQueryKeys.size,
    previous: previousQueryKeys.size,
    common: commonQueryKeys.length,
    commonNonOperator: commonQueryKeys.filter((query) => !isOperatorQuery(query)).length,
  };
  const currentOnlyQueries = currentQueries
    .filter((row) => row.query.trim() !== '' && !isOperatorQuery(row.query)
      && !previousQueryKeys.has(row.query) && row.impressions > 0)
    .sort((a, b) => b.impressions - a.impressions || a.query.localeCompare(b.query))
    .slice(0, 3);
  const previousOnlyQueries = prevQueries
    .filter((row) => row.query.trim() !== '' && !isOperatorQuery(row.query)
      && !currentQueryKeys.has(row.query) && row.impressions > 0)
    .sort((a, b) => b.impressions - a.impressions || a.query.localeCompare(b.query))
    .slice(0, 3);

  const movers = computeMovers(currentQueries, prevQueries);
  const action = searchType === 'web'
    ? pickActionAndBuild(currentTotals, prevTotals, movers, currentQueries, {
        filtered: dimensionFilterGroups !== undefined,
        pageUrl,
      })
    : {
        key: 'review_search_surface' as const,
        item: {
          headline: 'Review this search surface before changing content',
          why: 'These observations describe one Search Console search type. Search Analytics alone does not establish the reason for a change or which optimization would help.',
          how: '1. Open the matching Search Console Performance search type for these exact dates.\n2. Check the returned query/page evidence and whether the relevant content format matches search intent.\n3. Verify a specific problem before making changes; do not apply Web snippet advice automatically to Image, Video or News-tab search.',
        },
      };

  const pageMovement = prevPagesResponse ? renderObservedPageMovement(currentPagesResponse, prevPagesResponse) : undefined;
  return report(renderMarkdown({
    siteUrl,
    searchTypeNotice,
    pageScopeNotice,
    deviceScopeNotice,
    queryScopeNotice,
    countryScopeNotice,
    dates,
    currentTotals,
    prevTotals,
    movers,
    observedQueryOverlap,
    currentOnlyQueries,
    previousOnlyQueries,
    currentQueries,
    currentPages,
    pageMovement: pageMovement?.lines,
    action,
  }), 'finalized_comparison', pageMovement?.evidence);
}

// Preserve the existing Markdown-only helper for direct callers.
export async function generateWeeklyDigest(...args: Parameters<typeof generateWeeklyDigestReport>): Promise<string> {
  return (await generateWeeklyDigestReport(...args)).markdown;
}

function computeDateRanges(endDate: string): DateRanges {
  const end = new Date(`${endDate}T00:00:00Z`);
  const addDays = (date: Date, n: number): Date => {
    const d = new Date(date);
    d.setUTCDate(d.getUTCDate() + n);
    return d;
  };
  const toISO = (d: Date): string => d.toISOString().slice(0, 10);
  return {
    currentEnd: toISO(end),
    currentStart: toISO(addDays(end, -6)),
    prevEnd: toISO(addDays(end, -7)),
    prevStart: toISO(addDays(end, -13)),
  };
}

function observedPosition(row: SearchAnalyticsRow): number | undefined {
  // Average position is impression-weighted and starts at one. Provider
  // placeholders are not measurements, even when the response has other metrics.
  return row.impressions > 0 && row.position !== undefined &&
    Number.isFinite(row.position) && row.position >= 1 ? row.position : undefined;
}

function totalsFromRow(row: SearchAnalyticsRow | undefined): SiteTotals {
  if (!row) return { clicks: 0, impressions: 0, ctr: 0, position: null };
  return {
    clicks: row.clicks ?? 0,
    impressions: row.impressions ?? 0,
    ctr: row.ctr ?? 0,
    position: observedPosition(row) ?? null,
  };
}

function weeklyAggregateEvidence(
  currentRow: SearchAnalyticsRow | undefined,
  previousRow: SearchAnalyticsRow | undefined,
  status: WeeklyDigestComparisonStatus,
): WeeklyAggregateEvidence {
  const observed = (row: SearchAnalyticsRow | undefined): WeeklyAggregateMetrics | null => row ? {
    clicks: row.clicks,
    impressions: row.impressions,
    ctr: row.impressions > 0 ? row.ctr : null,
    position: observedPosition(row) ?? null,
  } : null;
  const current = observed(currentRow);
  // Match the Markdown report: a fresh or contradicted-finality snapshot exposes only the current week.
  const previous = status === 'preliminary_snapshot' || status === 'finality_unverified' ? null : observed(previousRow);
  const change = status === 'finalized_comparison' && current && previous ? {
    clicks_delta: current.clicks - previous.clicks,
    impressions_delta: current.impressions - previous.impressions,
    ctr_percentage_point_delta: current.ctr !== null && previous.ctr !== null ? (current.ctr - previous.ctr) * 100 : null,
    position_delta: current.position !== null && previous.position !== null ? current.position - previous.position : null,
  } : null;
  return { current, previous, change };
}

function rowsToQueries(rows: SearchAnalyticsRow[]): QueryRow[] {
  return rows.map((r) => ({
    query: r.keys?.[0] ?? '',
    clicks: r.clicks,
    impressions: r.impressions,
    ctr: r.ctr,
    position: observedPosition(r),
  }));
}

function rowsToPages(rows: SearchAnalyticsRow[]): PageRow[] {
  return rows.map((r) => ({
    page: r.keys?.[0] ?? '',
    clicks: r.clicks,
    impressions: r.impressions,
    ctr: r.ctr,
    position: observedPosition(r) ?? null,
  }));
}

function formatPageSearchContext(page: PageRow): string {
  return `CTR ${formatCtr(page)}, average Search Console position ${page.position === null ? 'unavailable' : formatPosition(page.position)}`;
}

function renderObservedPageMovement(current: SearchAnalyticsResponse, previous: SearchAnalyticsResponse): {
  lines: string[];
  evidence: WeeklyPageMovementEvidence | null;
} {
  const lines = ['## Observed landing-page movement', ''];
  const currentMode = current.responseAggregationType;
  const previousMode = previous.responseAggregationType;
  if (current.rows.length && previous.rows.length && currentMode && previousMode
    && currentMode !== 'auto' && previousMode !== 'auto' && currentMode !== previousMode) {
    return { lines: [...lines, 'Page movement withheld: Google reported inconsistent response aggregation across the page samples.', ''], evidence: null };
  }
  const group = (rows: SearchAnalyticsRow[]) => {
    const groups = new Map<string, PageRow[]>();
    for (const page of rowsToPages(rows)) {
      if (!page.page.trim()) continue;
      const entries = groups.get(page.page) ?? [];
      entries.push(page);
      groups.set(page.page, entries);
    }
    return groups;
  };
  const currentGroups = group(current.rows);
  const previousGroups = group(previous.rows);
  const matched = [...currentGroups].flatMap(([page, later]) => {
    const earlier = previousGroups.get(page);
    if (later.length !== 1 || earlier?.length !== 1) return [];
    return [{ page, later: later[0], earlier: earlier[0],
      clicks: later[0].clicks - earlier[0].clicks,
      impressions: later[0].impressions - earlier[0].impressions }];
  });
  lines.push(`> ${matched.length} exact pages observed in both up-to-10-row weekly samples with unique nonblank keys (${currentGroups.size} distinct identified pages this week; ${previousGroups.size} last week). Blank or ambiguous duplicate keys are excluded from comparisons. Missing rows are not measured zero; samples are not exhaustive or causal evidence.`, '');
  const onlyIn = (observed: Map<string, PageRow[]>, other: Map<string, PageRow[]>) =>
    [...observed.entries()].flatMap(([page, rows]) => rows.length === 1 && !other.has(page) ? rows : [])
      .sort((a, b) => b.impressions - a.impressions || (a.page < b.page ? -1 : a.page > b.page ? 1 : 0));
  const currentOnly = onlyIn(currentGroups, previousGroups);
  const previousOnly = onlyIn(previousGroups, currentGroups);
  const summarizeOnly = (rows: PageRow[]) => ({
    count: rows.length,
    examples: rows.slice(0, 3).map(({ page, clicks, impressions }) => ({ page, clicks, impressions })),
  });
  const evidence: WeeklyPageMovementEvidence = {
    current_identified_page_count: currentGroups.size,
    previous_identified_page_count: previousGroups.size,
    matched_page_count: matched.length,
    selected_movers: [],
    current_only: summarizeOnly(currentOnly),
    previous_only: summarizeOnly(previousOnly),
  };
  const oneSidedLines: string[] = [];
  if (currentOnly.length || previousOnly.length) {
    oneSidedLines.push('### Pages observed in only one weekly sample', '',
      'These are follow-up candidates, not new or lost traffic. The other period did not return these exact URLs in its bounded sample; their other-period metrics are unknown.', '');
    for (const [label, group] of [['Current week only', evidence.current_only], ['Previous week only', evidence.previous_only]] as const) {
      oneSidedLines.push(`**${label} (${group.count} exact ${group.count === 1 ? 'page' : 'pages'})** - up to three examples ranked by observed impressions:`, '');
      for (const row of group.examples) {
        oneSidedLines.push(`- ${topPageMarkdown(row.page, row.page)}: ${formatNumber(row.clicks)} clicks; ${formatNumber(row.impressions)} impressions.`);
      }
      oneSidedLines.push('');
    }
  }
  if (!matched.length) return { lines: [...lines, 'No comparable exact page rows were returned.', '', ...oneSidedLines], evidence };

  // Keep the largest losses and gains for each metric, without repeating a page.
  const selected = new Map<string, typeof matched[number]>();
  for (const metric of ['clicks', 'impressions'] as const) {
    for (const direction of [-1, 1]) {
      const ranked = matched.filter((row) => row[metric] * direction > 0)
        .sort((a, b) => direction * (b[metric] - a[metric]) || (a.page < b.page ? -1 : a.page > b.page ? 1 : 0))
        .slice(0, 2);
      for (const row of ranked) selected.set(row.page, row);
    }
  }
  if (!selected.size) return { lines: [...lines, 'No click or impression change was observed among the comparable pages.', '', ...oneSidedLines], evidence };
  const signed = (value: number) => `${value > 0 ? '+' : ''}${formatNumber(value)}`;
  lines.push('Up to two largest observed losses and gains by clicks and impressions, deduplicated (previous week -> current week):');
  for (const row of selected.values()) {
    evidence.selected_movers.push({
      page: row.page,
      previous_clicks: row.earlier.clicks,
      current_clicks: row.later.clicks,
      clicks_delta: row.clicks,
      previous_impressions: row.earlier.impressions,
      current_impressions: row.later.impressions,
      impressions_delta: row.impressions,
    });
    lines.push(`- ${topPageMarkdown(row.page, row.page)}: ${formatNumber(row.earlier.clicks)} -> ${formatNumber(row.later.clicks)} (${signed(row.clicks)} clicks); ${formatNumber(row.earlier.impressions)} -> ${formatNumber(row.later.impressions)} (${signed(row.impressions)} impressions).`);
  }
  return { lines: [...lines, '', ...oneSidedLines], evidence };
}

function computeMovers(current: QueryRow[], prev: QueryRow[]): Movers {
  const prevByQuery = new Map(prev.map((q) => [q.query, q]));

  const rising: Mover[] = [];
  const falling: Mover[] = [];
  const newImpressions: Mover[] = [];

  for (const c of current) {
    const query = c.query;
    // Diagnostic searches and unidentified queries are not content opportunities.
    // Exclude them before selecting the top five movers.
    if (!query.trim() || isOperatorQuery(query)) continue;
    const p = prevByQuery.get(query);
    if (!p) continue;

    const cClicks = c.clicks;
    const pClicks = p.clicks;
    const cImpr = c.impressions;
    const pImpr = p.impressions;
    const cPos = c.position;
    const pPos = p.position;

    if (cClicks - pClicks >= 5 && cClicks >= 2 * Math.max(pClicks, 1)) {
      rising.push({
        type: 'rising',
        query,
        currentClicks: cClicks,
        prevClicks: pClicks,
        currentImpressions: cImpr,
        prevImpressions: pImpr,
        currentPosition: cPos,
        prevPosition: pPos,
        change: cClicks - pClicks,
      });
      continue;
    }
    if (pClicks - cClicks >= 5 && cClicks <= pClicks / 2) {
      falling.push({
        type: 'falling',
        query,
        currentClicks: cClicks,
        prevClicks: pClicks,
        currentImpressions: cImpr,
        prevImpressions: pImpr,
        currentPosition: cPos,
        prevPosition: pPos,
        change: pClicks - cClicks,
      });
      continue;
    }
    if (cClicks === 0 && pClicks === 0 && cImpr >= 20 && pImpr < 5) {
      newImpressions.push({
        type: 'new_impressions',
        query,
        currentClicks: cClicks,
        prevClicks: pClicks,
        currentImpressions: cImpr,
        prevImpressions: pImpr,
        currentPosition: cPos,
        prevPosition: pPos,
        change: cImpr - pImpr,
      });
    }
  }

  rising.sort((a, b) => b.change - a.change);
  falling.sort((a, b) => b.change - a.change);
  newImpressions.sort((a, b) => b.change - a.change);

  return {
    rising: rising.slice(0, 5),
    falling: falling.slice(0, 5),
    newImpressions: newImpressions.slice(0, 5),
  };
}

function pickActionAndBuild(
  currentTotals: SiteTotals,
  prevTotals: SiteTotals,
  movers: Movers,
  currentQueries: QueryRow[],
  scope: { filtered: boolean; pageUrl?: string },
): { key: ActionKey; item: ActionItem } {
  if (currentTotals.impressions === 0) {
    if (scope.filtered) {
      return {
        key: 'review_zero_impression_scope',
        item: {
          headline: 'No Google Search impressions were recorded in the selected scope this week',
          why: 'The returned aggregate measures zero impressions for the selected filters, not necessarily the property as a whole. It does not establish that a page is unindexed or that other queries, countries or devices have no traffic.',
          how: '1. In Search Console Performance, retain the exact dates, search type and all selected filters. Check the previous period and available date-grouped evidence before broadening the scope.\n2. ' + (scope.pageUrl
            ? `If index status is relevant, inspect the exact selected page ${escapeMarkdownInline(scope.pageUrl)} using URL Inspection. Its indexed-state evidence is URL-level, not specific to a query, device or country.`
            : 'If index status is relevant, inspect a representative URL known to belong to the selected scope. URL Inspection provides URL-level evidence, not segment-specific traffic.') + '\n3. Investigate visibility or demand within the selected scope before making changes; do not infer a property-wide indexing problem from this result.',
        },
      };
    }
    return {
      key: 'indexing_blocked',
      item: {
        headline: 'No Google Search impressions were recorded this week',
        why: "Search Console reported zero impressions for this date range. Search Analytics alone does not tell us whether Google crawled or indexed your pages, or why they did not appear in search results. Use URL Inspection to check those signals directly.",
        how: "1. In Search Console, inspect your homepage and one important page, or use this server's `urls.inspect` tool.\n2. Check the index status, last crawl, page-fetch result, robots/noindex state, and canonical URL.\n3. Fix the specific issue URL Inspection reports. If the page is indexed and fetchable, treat zero impressions as a visibility, ranking, or query-demand problem rather than assuming an indexing failure.",
      },
    };
  }

  if (currentTotals.impressions > 0 && currentTotals.clicks === 0) {
    const observedQueries = currentQueries.filter((q) => q.query.trim() !== ''
      && q.impressions > 0 && q.clicks === 0);
    const realQueries = observedQueries.filter((q) => !isOperatorQuery(q.query));
    const topRealQuery = realQueries.sort(
      (a, b) => b.impressions - a.impressions,
    )[0];

    if (!topRealQuery) {
      if (observedQueries.length === 0) {
        return {
          key: 'ctr_zero',
          item: {
            headline: currentQueries.length === 0
              ? 'Search impressions recorded without visible query rows'
              : 'Search impressions recorded without usable zero-click query evidence',
            why: `Search Console recorded ${formatNumber(currentTotals.impressions)} impressions and zero clicks, but returned ${currentQueries.length === 0 ? 'no query rows' : 'no identified query with observed impressions and zero clicks'} in this bounded result. Missing or unusable rows do not establish which searches produced the impressions.`,
            how: "1. Open Search Console's Performance report for the same date range and review Queries and Pages together.\n2. Compare impressions, CTR, and average position for visible query/page pairs before changing content or snippets.\n3. Treat missing query rows as limited evidence, not proof that impressions came from search-operator checks.",
          },
        };
      }
      return {
        key: 'ctr_zero',
        item: {
          headline: observedQueries.length === currentQueries.length
            ? 'The visible query rows are search-operator checks'
            : 'The identified zero-click queries with impressions are search-operator checks',
          why: "The identified query rows with impressions and zero clicks in this digest are operator-style searches such as `site:` or `inurl:`. Those searches can be useful for diagnostics, but they do not prove that your impressions came from branded demand. Search Console's branded-query classification is a separate signal and may not be available for every property.",
          how: "1. Open Search Console's Performance report for the same date range and review Queries and Pages together.\n2. If your property offers the Branded/Non-branded query filter, use that instead of inferring brand intent from search operators.\n3. Prioritize non-operator query/page pairs with impressions but no clicks, then compare CTR and average position before deciding whether the page, snippet, or ranking needs work.",
        },
      };
    }

    return {
      key: 'ctr_zero',
      item: {
        headline: scope.filtered
          ? 'The selected scope recorded search impressions but no clicks'
          : 'Your site recorded search impressions but no clicks',
        why: `Search Console recorded ${formatNumber(currentTotals.impressions)} impressions and zero clicks for this period. Impressions are search-result appearances, not unique people, and this aggregate alone does not show whether the cause is average position, search intent, SERP features, or snippet presentation.`,
        how: `1. In Search Console's Performance report, keep this same date range and filter to '${escapeMarkdownInline(topRealQuery.query)}'.\n2. Review the matching page rows, CTR, and average position, then compare them with the previous period.\n3. Change the title or meta description only if that query/page evidence suggests the snippet mismatches intent. A manual Google search can differ by location, device, and personalization, so do not treat it as authoritative reproduction.`,
      },
    };
  }

  const bigDrop = movers.falling.find((m) => m.change > 10);
  if (bigDrop) {
    return {
      key: 'investigate_drop',
      item: {
        headline: 'Search traffic for one of your queries dropped this week',
        why: `Search Console recorded ${bigDrop.prevClicks} clicks for '${escapeMarkdownInline(bigDrop.query)}' last week and ${bigDrop.currentClicks} this week. That is a measured decline, but Search Console alone does not establish whether the cause was ranking movement, demand, SERP features, a site change, or competition.`,
        how: `1. In Search Console, filter to '${escapeMarkdownInline(bigDrop.query)}' for both weeks and compare Pages, impressions, CTR, average position, Devices, and Countries.\n2. Review site changes made before the decline and treat them as hypotheses, not proven causes.\n3. If the same page lost useful visibility across supporting metrics, investigate that page and its search intent before changing it.`,
      },
    };
  }

  const impressionsChange = percentageChangeOrNull(currentTotals.impressions, prevTotals.impressions);
  const clicksChange = percentageChangeOrNull(currentTotals.clicks, prevTotals.clicks);
  if ((impressionsChange !== null && impressionsChange <= -25) ||
      (clicksChange !== null && clicksChange <= -25)) {
    return {
      key: 'investigate_aggregate_drop',
      item: {
        headline: 'Investigate the decline in recorded search traffic',
        why: `The selected scope went from ${formatNumber(prevTotals.impressions)} to ${formatNumber(currentTotals.impressions)} impressions and from ${formatNumber(prevTotals.clicks)} to ${formatNumber(currentTotals.clicks)} clicks. At least one aggregate metric fell by 25% or more. This does not establish the cause; an isolated query gain or better average position may coexist with a broader loss. Consider the absolute counts before judging the severity.`,
        how: '1. Keep the same dates, search type and filters in Search Console and compare Queries, Pages, Devices and Countries.\n2. Check date-grouped evidence for when the decline occurred; bounded query samples and a changed impression mix cannot establish its cause.\n3. Investigate the affected pages and inspect representative URLs where indexing is relevant before deciding on changes.',
      },
    };
  }

  const risingWithWeakerAveragePosition = movers.rising.find(
    (m): m is Mover & { currentPosition: number } =>
      m.currentPosition !== undefined && m.currentPosition > 10,
  );
  if (risingWithWeakerAveragePosition) {
    return {
      key: 'promote_rising',
      item: {
        headline: 'One of your queries is gaining clicks — inspect the opportunity',
        why: `'${escapeMarkdownInline(risingWithWeakerAveragePosition.query)}' is bringing more clicks than last week and has an average Search Console position of ${risingWithWeakerAveragePosition.currentPosition.toFixed(1)}. Average position is not a literal current rank or page number; it averages the topmost result position across recorded impressions.`,
        how: `1. In Search Console, filter to '${escapeMarkdownInline(risingWithWeakerAveragePosition.query)}' for the same date range.\n2. Review the Pages, Devices, and Countries dimensions to see where the extra clicks and impressions came from.\n3. If one page is clearly gaining useful visibility, improve that page based on the query intent and evidence you see rather than assuming an average position maps to a specific results page.`,
      },
    };
  }

  const positionImprovement = prevTotals.position !== null && currentTotals.position !== null
    && prevTotals.position > 0 && currentTotals.position > 0
    ? prevTotals.position - currentTotals.position
    : null;
  if (positionImprovement !== null && positionImprovement > 2) {
    return {
      key: 'celebrate_and_double_down',
      item: {
        headline: 'Your average Search Console position improved',
        why: `Average position improved by ${positionImprovement.toFixed(1)} this week. That is a useful trend signal, but it does not by itself prove that a specific content, technical, link, competitor, or algorithm change caused the movement.`,
        how: "1. Compare Queries and Pages for the two periods and identify which rows contributed most to the change.\n2. Check whether clicks and impressions improved for those same rows.\n3. Only connect the movement to a site change after the query/page evidence supports that explanation.",
      },
    };
  }

  return {
    key: 'publish_one_post',
    item: {
      headline: 'Review one evidence-backed search opportunity this week',
      why: 'The available Search Console data does not show one large mover that clearly deserves priority. Use the query/page rows to choose the next action instead of assuming more publishing is automatically the answer.',
      how: "1. Review Queries and Pages for impressions with few clicks or improving average position.\n2. Check whether an existing page already matches that search intent before creating anything new.\n3. Update an existing page or create a new one only when the query/page evidence supports that choice; use URL Inspection to verify index status when needed, not as a guarantee of faster indexing.",
    },
  };
}

function escapeMarkdownInline(value: string): string {
  return value.replace(/[\x00-\x1f\x7f]+/g, ' ')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/([\\`*_{}\[\]()#+.!|~-])/g, '\\$1');
}

function searchConsoleReviewLines(siteUrl: string): string[] {
  const href = `https://search.google.com/search-console/performance/search-analytics?resource_id=${encodeURIComponent(siteUrl)}`;
  return [
    `[Open this property in Search Console Performance](${href})`,
    '> Choose the same dates and filters in Search Console; this link opens the property but does not apply this report\'s filters.',
    '',
  ];
}

function renderMarkdown(data: {
  siteUrl: string;
  searchTypeNotice?: string;
  pageScopeNotice?: string;
  deviceScopeNotice?: string;
  queryScopeNotice?: string;
  countryScopeNotice?: string;
  dates: DateRanges;
  currentTotals: SiteTotals;
  prevTotals: SiteTotals;
  movers: Movers;
  observedQueryOverlap: ObservedQueryOverlap;
  currentOnlyQueries: QueryRow[];
  previousOnlyQueries: QueryRow[];
  currentQueries: QueryRow[];
  currentPages: PageRow[];
  pageMovement?: string[];
  action: { key: ActionKey; item: ActionItem };
}): string {
  const { siteUrl, searchTypeNotice, pageScopeNotice, deviceScopeNotice, queryScopeNotice, countryScopeNotice, dates, currentTotals, prevTotals, movers, observedQueryOverlap, currentOnlyQueries, previousOnlyQueries, currentQueries, currentPages, action } = data;
  const siteName = siteDisplayName(siteUrl);
  const scoped = Boolean(searchTypeNotice || pageScopeNotice || deviceScopeNotice || queryScopeNotice || countryScopeNotice);
  const lines: string[] = [];

  lines.push(`# Your weekly site report — ${escapeMarkdownInline(siteName)}`);
  lines.push(`### Week of ${dates.currentStart} to ${dates.currentEnd}`);
  lines.push('');
  lines.push(...searchConsoleReviewLines(siteUrl));
  lines.push(FINALIZED_DIGEST_NOTICE, '');
  if (searchTypeNotice) lines.push(searchTypeNotice, '');
  if (pageScopeNotice) lines.push(pageScopeNotice, '');
  if (deviceScopeNotice) lines.push(deviceScopeNotice, '');
  if (queryScopeNotice) lines.push(queryScopeNotice, '');
  if (countryScopeNotice) lines.push(countryScopeNotice, '');
  lines.push('## Quick numbers');
  lines.push('');
  lines.push(
    `- **Search-result impressions this week:** ${formatNumber(currentTotals.impressions)} (${formatPctChange(currentTotals.impressions, prevTotals.impressions)})`,
  );
  lines.push(
    `- **Clicks from Google Search:** ${formatNumber(currentTotals.clicks)} (${formatPctChange(currentTotals.clicks, prevTotals.clicks)})`,
  );
  lines.push(
    `- **Click-through rate (CTR):** ${formatCtr(currentTotals)} (${formatCtrChange(currentTotals, prevTotals)})`,
  );
  lines.push(
    `- **Average Search Console position:** ${formatPosition(currentTotals.position)} (${formatPositionChange(currentTotals.position, prevTotals.position)})`,
  );
  lines.push('');

  lines.push('## What changed this week');
  lines.push('');
  lines.push(
    '> Query movers compare only identified, non-operator query rows returned in both weekly Search Console result sets. Diagnostic search operators are excluded from movers, not aggregate metrics or returned-row overlap. A query missing from one bounded response is not treated as zero because Search Analytics returns top rows and does not guarantee every data row.',
  );
  lines.push(
    `> **Returned query-row overlap:** ${observedQueryOverlap.current} distinct current-week queries, ${observedQueryOverlap.previous} previous-week queries, ${observedQueryOverlap.common} observed in both (${observedQueryOverlap.commonNonOperator} shared non-operator queries). Blank query keys are excluded. Each period contains at most 25 returned query rows; these counts are not exhaustive.`,
  );
  lines.push('');

  const hasAnyMovers =
    movers.rising.length > 0 ||
    movers.falling.length > 0 ||
    movers.newImpressions.length > 0;

  // A bounded query mover can coexist with an opposite aggregate trend.
  // Report material changes independently, before the individual query examples.
  const siteImpressionsChangePct = percentageChangeOrNull(
    currentTotals.impressions,
    prevTotals.impressions,
  );
  const siteClicksChangePct = percentageChangeOrNull(
    currentTotals.clicks,
    prevTotals.clicks,
  );
  const sitePositionDelta = currentTotals.position !== null && prevTotals.position !== null
    && currentTotals.position > 0 && prevTotals.position > 0
    ? currentTotals.position - prevTotals.position
    : null;
  const siteHadBigMove =
    siteImpressionsChangePct === null ||
    siteClicksChangePct === null ||
    Math.abs(siteImpressionsChangePct) >= 25 ||
    Math.abs(siteClicksChangePct) >= 25 ||
    (sitePositionDelta !== null && Math.abs(sitePositionDelta) >= 3);

  if (siteHadBigMove) {
    lines.push(scoped ? '### Selected-scope changes' : '### Site-level changes');
    lines.push('');
    lines.push(
      `${scoped ? 'Aggregate numbers for the selected scope' : 'Your overall numbers'} moved this week, but the available query rows do not establish which queries drove the change. ${describeSiteLevelMove(siteImpressionsChangePct, siteClicksChangePct, sitePositionDelta, scoped)}`,
    );
    lines.push('');
  }

  if (movers.rising.length > 0) {
    lines.push('### Searches gaining traction');
    lines.push('');
    for (const m of movers.rising) {
      lines.push(
        `- **"${escapeMarkdownInline(m.query)}"** — ${m.currentClicks} clicks this week (was ${m.prevClicks} last week).${m.currentPosition !== undefined ? ` Average position ${m.currentPosition.toFixed(1)}.` : ''}`,
      );
    }
    lines.push('');
  }

  if (movers.falling.length > 0) {
    lines.push('### Searches losing traction');
    lines.push('');
    for (const m of movers.falling) {
      lines.push(
        `- **"${escapeMarkdownInline(m.query)}"** — ${m.currentClicks} clicks this week (was ${m.prevClicks} last week).${m.currentPosition !== undefined ? ` Average position ${m.currentPosition.toFixed(1)}.` : ''}`,
      );
    }
    lines.push('');
  }

  if (movers.newImpressions.length > 0) {
    lines.push('### Queries gaining impressions without clicks');
    lines.push('');
    for (const m of movers.newImpressions) {
      lines.push(
        `- **"${escapeMarkdownInline(m.query)}"** — ${m.currentImpressions} impressions this week (was ${m.prevImpressions} last week).`,
      );
    }
    lines.push('');
  }

  if (!hasAnyMovers && !siteHadBigMove) {
    if (observedQueryOverlap.commonNonOperator === 0) {
      lines.push('### Query trends not comparable');
      lines.push('Aggregate changes are below the report thresholds, but the bounded query results have no shared non-operator queries. Stability of individual query performance cannot be established from these samples.');
      lines.push('');
    } else {
      lines.push('### Aggregate changes below review thresholds');
      lines.push('');
      lines.push('Aggregate changes are below the report thresholds and no identified non-operator query met the mover criteria. The bounded query samples do not establish that individual query performance was stable.');
      lines.push('');
    }
  }

  if (currentOnlyQueries.length > 0) {
    lines.push('### Queries returned this week but not in last week\'s sample');
    lines.push('');
    lines.push('> These queries were observed only in the current up-to-25 returned query rows, not in the previous up-to-25 sample. This is not proof of new demand or new rankings: missing previous rows are not measured zero. Anonymized queries may be omitted, and diagnostic search-operator queries are excluded.');
    lines.push('');
    for (const query of currentOnlyQueries) {
      lines.push(`- **${escapeMarkdownInline(query.query)}** — ${formatNumber(query.impressions)} impressions, ${formatNumber(query.clicks)} clicks this week.`);
    }
    lines.push('');
  }

  if (previousOnlyQueries.length > 0) {
    lines.push('### Queries returned last week but not in this week\'s sample');
    lines.push('');
    lines.push('> These queries were observed only in the previous up-to-25 returned query rows, not in the current up-to-25 sample. This is not proof of lost traffic or declining rankings: missing current rows are not measured zero. Anonymized queries may be omitted, and diagnostic search-operator queries are excluded.');
    lines.push('');
    for (const query of previousOnlyQueries) {
      lines.push(`- **${escapeMarkdownInline(query.query)}** — ${formatNumber(query.impressions)} impressions, ${formatNumber(query.clicks)} clicks last week.`);
    }
    lines.push('');
  }

  lines.push('## Your top pages this week');
  lines.push('');
  const identifiedPages = currentPages.filter((page) => page.page.trim() !== '');
  const topPages = identifiedPages.slice(0, 5);
  if (topPages.length === 0) {
    lines.push(currentPages.length > 0
      ? '- Page-level rows were returned without an identified page. They cannot establish which pages received impressions.'
      : '- No page-level rows were returned for this period. This does not prove that no pages received search impressions.');
  } else {
    const pagePathCounts = new Map<string, number>();
    for (const page of topPages) {
      const path = relativePagePath(page.page);
      pagePathCounts.set(path, (pagePathCounts.get(path) ?? 0) + 1);
    }
    for (const p of topPages) {
      const path = relativePagePath(p.page);
      // Domain properties span hosts and protocols, even when this top-five
      // sample happens to contain only one page at a given path.
      const displayPage = siteUrl.startsWith('sc-domain:') || (pagePathCounts.get(path) ?? 0) > 1
        ? p.page
        : path;
      lines.push(
        `- ${topPageMarkdown(p.page, displayPage)} — ${formatNumber(p.clicks)} clicks, ${formatNumber(p.impressions)} times shown, ${formatPageSearchContext(p)}.`,
      );
    }
  }
  lines.push('');

  // Reuse the already returned page sample; requesting additional rows would
  // consume extra Google quota and still would not make this sample exhaustive.
  const noClickPages = identifiedPages
    .filter((page) => page.clicks === 0 && page.impressions > 0)
    .sort((a, b) => b.impressions - a.impressions)
    .slice(0, 3);
  if (noClickPages.length > 0) {
    lines.push('### Returned pages with impressions but no clicks');
    lines.push('');
    lines.push('> These candidates appear only in the up-to-10 returned page rows (not exhaustive). Missing pages are not zero; average Search Console position is not a live rank. Inspect matching queries and page-level context before changing content.');
    lines.push('');
    for (const page of noClickPages) {
      lines.push(`- ${topPageMarkdown(page.page, page.page)} — ${formatNumber(page.impressions)} impressions, 0 observed clicks, ${formatPageSearchContext(page)}.`);
    }
    lines.push('');
  }

  // The existing bounded query response can highlight search terms worth
  // reviewing without a further Search Analytics request or inferred zeros.
  const noClickQueries = currentQueries
    .filter((query) => query.query.trim() !== '' && !isOperatorQuery(query.query)
      && query.clicks === 0 && query.impressions > 0)
    .sort((a, b) => b.impressions - a.impressions)
    .slice(0, 3);
  if (noClickQueries.length > 0) {
    lines.push('### Returned search queries with impressions but no clicks');
    lines.push('');
    lines.push('> These candidates come only from the up-to-25 returned query rows (not exhaustive); anonymized queries may be omitted and diagnostic search-operator queries are excluded. Missing queries are not zero. Average position is an observed Search Console metric, not a live rank, and is omitted when unavailable. Check search intent, ranking context and SERP features before changing content.');
    lines.push('');
    for (const query of noClickQueries) {
      const positionContext = query.position !== undefined && Number.isFinite(query.position) && query.position >= 1
        ? `, average position ${query.position.toFixed(1)}`
        : '';
      lines.push(`- **${escapeMarkdownInline(query.query)}** — ${formatNumber(query.impressions)} impressions, 0 observed clicks${positionContext}.`);
    }
    lines.push('');
  }

  if (data.pageMovement) lines.push(...data.pageMovement);
  lines.push('## What to do this week');
  lines.push('');
  lines.push(`### 🎯 ${action.item.headline}`);
  lines.push('');
  lines.push(`**Why this matters:** ${action.item.why}`);
  lines.push('');
  lines.push(`**How to do it:** ${action.item.how}`);
  lines.push('');
  lines.push('---');
  lines.push('');
  lines.push(
    `*This report covers ${escapeMarkdownInline(siteUrl)} from ${dates.currentStart} to ${dates.currentEnd}. Data comes from Google Search Console.*`,
  );
  lines.push('');
  lines.push('<details>');
  lines.push('<summary>What do these numbers actually mean?</summary>');
  lines.push('');
  lines.push(
    '- **Impressions:** Your site appeared in Google Search results. This counts result appearances according to Search Console\'s reporting rules; it is not a unique-person count.',
  );
  lines.push('- **Clicks:** Your link was clicked from Google Search results.');
  lines.push('- **Click-through rate (CTR):** Clicks divided by impressions for the same selected search scope. Changes in CTR are shown in percentage points, not relative percentages. A period without impressions has no comparable CTR.');
  lines.push(
    '- **Average position:** Search Console averages the topmost position of your result across recorded impressions. Lower values mean a higher average position, but this is not a literal current rank or results-page number.',
  );
  lines.push('');
  lines.push('</details>');

  return lines.join('\n');
}

function formatNumber(n: number): string {
  return Math.round(n).toLocaleString('en-US');
}

function formatCtr(totals: SiteTotals): string {
  return totals.impressions > 0
    ? `${(totals.ctr * 100).toFixed(1)}%`
    : 'unavailable (zero recorded impressions)';
}

function formatCtrChange(current: SiteTotals, previous: SiteTotals): string {
  if (current.impressions <= 0 || previous.impressions <= 0) {
    return 'no comparable CTR baseline';
  }
  const difference = (current.ctr - previous.ctr) * 100;
  if (Math.abs(difference) < 0.05) return 'same as last week';
  return `${Math.abs(difference).toFixed(1)} percentage points ${difference > 0 ? 'higher' : 'lower'} vs last week`;
}

function formatPosition(n: number | null): string {
  if (n === null || n === 0) return '—';
  return n.toFixed(1);
}

function formatPctChange(current: number, prev: number): string {
  if (prev === 0 && current === 0) return 'same as last week';
  if (prev === 0 && current > 0) {
    return 'increased from a measured zero last week (percentage change unavailable)';
  }
  const pct = ((current - prev) / prev) * 100;
  const sign = pct >= 0 ? '+' : '';
  return `${sign}${pct.toFixed(0)}% vs last week`;
}

function percentageChangeOrNull(current: number, baseline: number): number | null {
  if (baseline === 0) return current === 0 ? 0 : null;
  return ((current - baseline) / baseline) * 100;
}

function formatPositionChange(current: number | null, prev: number | null): string {
  if (prev === null || current === null || prev === 0 || current === 0) return 'no comparison available';
  const diff = current - prev;
  if (Math.abs(diff) < 0.05) return 'same as last week';
  if (diff < 0) {
    return `${Math.abs(diff).toFixed(1)} positions better vs last week`;
  }
  return `${diff.toFixed(1)} positions worse vs last week`;
}

function siteDisplayName(siteUrl: string): string {
  if (siteUrl.startsWith('sc-domain:')) {
    return `${siteUrl.slice('sc-domain:'.length)} (Domain property)`;
  }
  try {
    const url = new URL(siteUrl);
    // URL-prefix properties can differ by protocol or path even on the same host.
    const protocolLabel = url.protocol === 'http:' ? 'http://' : '';
    return protocolLabel + url.host + (url.pathname === '/' ? '' : url.pathname);
  } catch {
    return siteUrl;
  }
}

function relativePagePath(pageUrl: string): string {
  try {
    const u = new URL(pageUrl);
    return u.pathname + u.search;
  } catch {
    return pageUrl;
  }
}

function topPageMarkdown(pageUrl: string, displayPage: string): string {
  const label = `**${escapeMarkdownInline(displayPage)}**`;
  try {
    const url = new URL(pageUrl);
    if (!['http:', 'https:'].includes(url.protocol) || !url.hostname || url.username || url.password) {
      return label;
    }
    // Parentheses in a URL would terminate an ordinary Markdown link target.
    const href = url.href.replace(/\(/g, '%28').replace(/\)/g, '%29');
    return `[${label}](${href})`;
  } catch {
    return label;
  }
}

function isOperatorQuery(q: string): boolean {
  const query = q.trim();
  const prefixOperators =
    /^(site|inurl|intitle|intext|filetype|cache|related|info|link|allintitle|allinurl|allintext|allinanchor):/i;
  if (prefixOperators.test(query)) return true;
  if (/\s(site|inurl|intitle|intext|filetype):/i.test(query)) return true;
  return false;
}

function describeSiteLevelMove(
  impressionsChangePct: number | null,
  clicksChangePct: number | null,
  positionDelta: number | null,
  scoped: boolean,
): string {
  const subject = scoped ? 'The selected scope' : 'Your site';
  const metricPrefix = scoped ? 'The selected scope\'s' : 'Your';
  const candidates: Array<{
    metric: 'impressions' | 'position' | 'clicks';
    ratio: number;
  }> = [];
  if (impressionsChangePct === null) {
    candidates.push({
      metric: 'impressions',
      ratio: Number.POSITIVE_INFINITY,
    });
  } else if (Math.abs(impressionsChangePct) >= 25) {
    candidates.push({
      metric: 'impressions',
      ratio: Math.abs(impressionsChangePct) / 25,
    });
  }
  if (positionDelta !== null && Math.abs(positionDelta) >= 3) {
    candidates.push({ metric: 'position', ratio: Math.abs(positionDelta) / 3 });
  }
  if (
    clicksChangePct === null &&
    impressionsChangePct !== null
  ) {
    candidates.push({
      metric: 'clicks',
      ratio: Number.POSITIVE_INFINITY,
    });
  } else if (
    clicksChangePct !== null &&
    impressionsChangePct !== null &&
    Math.abs(clicksChangePct) >= 25 &&
    Math.abs(impressionsChangePct) < 25
  ) {
    candidates.push({ metric: 'clicks', ratio: Math.abs(clicksChangePct) / 25 });
  }

  candidates.sort((a, b) => b.ratio - a.ratio);
  const winner = candidates[0];
  if (!winner) {
    return 'Numbers moved across multiple dimensions but no single one stands out.';
  }

  if (winner.metric === 'impressions') {
    if (impressionsChangePct === null) {
      return `${subject} recorded search impressions this week after the previous period recorded none. A percentage change is unavailable from a zero baseline; inspect Queries and Pages to see where the new visibility appeared.`;
    }
    if (impressionsChangePct >= 25) {
      return `${subject} recorded many more search impressions this week (+${impressionsChangePct.toFixed(0)}%). The aggregate does not identify which queries drove this change; inspect Query and Page rows in Search Console.`;
    }
    return `${subject} recorded fewer search impressions this week (${impressionsChangePct.toFixed(0)}%). The aggregate does not identify which queries drove this change; inspect Query and Page rows in Search Console.`;
  }

  if (winner.metric === 'position' && positionDelta !== null) {
    if (positionDelta >= 3) {
      return `${metricPrefix} average Search Console position worsened by ${positionDelta.toFixed(1)} this week. This aggregate can move because of changes in the mix of queries, pages, devices, countries, or result types, so inspect those dimensions before assigning a cause.`;
    }
    return `${metricPrefix} average Search Console position improved by ${Math.abs(positionDelta).toFixed(1)} this week. Treat this as a trend signal rather than proof of a specific cause, and inspect the query/page rows that contributed most to the change.`;
  }

  if (clicksChangePct === null) {
    const impressionsContext =
      impressionsChangePct === null
        ? 'impressions also started from a zero baseline'
        : `impressions moved ${impressionsChangePct >= 0 ? '+' : ''}${impressionsChangePct.toFixed(0)}%`;
    return `${subject} recorded clicks this week after the previous period recorded none; a click percentage change is unavailable from a zero baseline (${impressionsContext}). Review query/page CTR and average position before assigning a cause.`;
  }
  if (impressionsChangePct === null) {
    return `${metricPrefix} clicks changed sharply this week (${clicksChangePct >= 0 ? '+' : ''}${clicksChangePct.toFixed(0)}%), while impressions started from a zero baseline so an impression percentage change is unavailable. Review query/page CTR and average position before assigning a cause.`;
  }
  const clicksSign = clicksChangePct >= 0 ? '+' : '';
  const impressionsSign =
    impressionsChangePct >= 0 ? '+' : '';
  return `${metricPrefix} clicks changed sharply this week (clicks ${clicksSign}${clicksChangePct.toFixed(0)}%, while impressions moved ${impressionsSign}${impressionsChangePct.toFixed(0)}%). Review CTR and average position by query and page before forming hypotheses about snippets, ranking, search intent, demand, or SERP features.`;
}
