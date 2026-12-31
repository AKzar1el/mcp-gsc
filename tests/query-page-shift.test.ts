import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  assertShiftWindows,
  buildShiftReport,
  fetchShiftSource,
  shiftRequestBudget,
  type ShiftAnalysisInput,
  type ShiftSource,
} from '../src/query-page-shift';
import type { SearchAnalyticsRow } from '../src/google';

function row(keys: string[], clicks: number, impressions: number, position?: number): SearchAnalyticsRow {
  return {
    keys, clicks, impressions,
    ctr: impressions > 0 ? clicks / impressions : 0,
    ...(position !== undefined ? { position } : {}),
  };
}
function source(rows: SearchAnalyticsRow[], truncated = false): ShiftSource {
  return {
    rows, rows_fetched: rows.length, pages_fetched: 1,
    rows_per_page: 100, page_cap: 1,
    local_page_cap_reached: truncated, short_page_observed: !truncated,
    next_source_start_row: truncated ? rows.length : null,
    aggregation_types: ['auto'], first_incomplete_date: null, provider_exhaustiveness_guaranteed: false,
  };
}
function report(sources: ShiftAnalysisInput[], options: {
  minImpressions?: number;
  earlier?: { start: string; end: string };
  later?: { start: string; end: string };
  limit?: number;
  dataState?: 'final' | 'all';
  includeGains?: boolean;
} = {}) {
  return buildShiftReport({
    siteUrl: 'sc-domain:example.test',
    searchType: 'web', dataState: options.dataState ?? 'final', filters: {},
    windows: {
      earlier: options.earlier ?? { start: '2026-10-01', end: '2026-10-03' },
      later: options.later ?? { start: '2026-10-04', end: '2026-10-06' },
    },
    sources, rowsPerPage: 100, sourcePages: 1,
    includeQueryPage: sources.length === 3,
    includeGains: options.includeGains,
    resultLimit: options.limit ?? 5,
    minImpressionsPerPeriod: options.minImpressions ?? 1,
  });
}
const emptyPageSource: ShiftAnalysisInput = {
  dimension: 'page', earlier: source([]), later: source([]),
};

test('separates same-query position worsening from observed query mix shift', () => {
  const q: ShiftAnalysisInput = {
    dimension: 'query',
    earlier: source([
      row(['steady'], 40, 400, 3),
      row(['earlier only'], 8, 80, 2),
      row(['no position'], 2, 25),
    ]),
    later: source([
      row(['steady'], 10, 100, 9),
      row(['later only'], 5, 30, 7),
      row(['no position'], 1, 20),
    ]),
  };
  const result = report([q, emptyPageSource]);
  const analysis = result.analyses[0];
  assert.deepEqual(analysis.observed_keys, {
    earlier: 3, later: 3, common: 2,
    earlier_only: 1, later_only: 1, ambiguous_excluded: 0,
    malformed_excluded: 0, observed_jaccard: 0.5,
  });
  assert.equal(analysis.signals.position_worsening_common_keys, 1);
  assert.equal(analysis.signals.observed_key_mix_differs, true);
  assert.deepEqual(analysis.ranked_declines.clicks.map((item) => item.keys), [['steady'], ['no position']]);
  assert.equal(analysis.ranked_declines.average_position[0].change.position, 6);
  assert.equal(analysis.ranked_declines.clicks[1].change.position, null);
  assert.deepEqual(analysis.observed_only_samples.earlier.map((item) => item.keys), [['earlier only']]);
  assert.equal(analysis.observed_only_samples.earlier[0].observed.clicks, 8);
  assert.equal(analysis.matched_sample_totals.not_property_wide, true);
  assert.equal(analysis.matched_sample_totals.click_change, -31);
  assert.equal(result.request_budget.reserved_search_analytics_calls, 4);
  assert.equal(analysis.ranked_gains, undefined);
});

test('opt-in recovery rankings use daily gains, exact matched keys and comparable positions', () => {
  const q: ShiftAnalysisInput = {
    dimension: 'query',
    earlier: source([
      row(['recovery'], 12, 120, 10),
      row(['raw gain only'], 12, 120, 5),
      row(['no rank'], 3, 60),
      row(['low volume'], 0, 1, 10),
      row(['earlier only'], 1, 30, 8),
    ]),
    later: source([
      row(['recovery'], 42, 420, 4),
      row(['raw gain only'], 18, 180, 5),
      row(['no rank'], 18, 180, 2),
      row(['low volume'], 3, 9, 2),
      row(['later only'], 100, 1000, 1),
    ]),
  };
  const opts = { earlier: { start: '2026-10-01', end: '2026-10-03' },
    later: { start: '2026-10-04', end: '2026-10-09' }, minImpressions: 10 };
  const original = report([q, emptyPageSource], opts);
  const result = report([q, emptyPageSource], { ...opts, includeGains: true });
  const analysis = result.analyses[0];
  assert.deepEqual(analysis.ranked_gains?.clicks.map((entry) => entry.keys), [['recovery'], ['no rank']]);
  assert.deepEqual(analysis.ranked_gains?.impressions.map((entry) => entry.keys), [['recovery'], ['no rank']]);
  assert.deepEqual(analysis.ranked_gains?.average_position.map((entry) => entry.keys), [['recovery']]);
  assert.equal(analysis.ranked_gains?.clicks[0].change.daily_clicks, 3);
  assert.equal(analysis.ranked_gains?.average_position[0].change.position, -6);
  assert.equal(analysis.ranked_gains?.clicks[1].change.position, null);
  assert.deepEqual(analysis.ranked_declines, original.analyses[0].ranked_declines);
  assert.deepEqual(result.request_budget, original.request_budget);
  assert.equal(analysis.observed_only_samples.later[0].keys[0], 'later only');
  assert.deepEqual(result.analyses[1].ranked_gains, { clicks: [], impressions: [], average_position: [] });
  const limited = report([q, emptyPageSource], { ...opts, includeGains: true, limit: 1 });
  assert.equal(limited.analyses[0].rankings_truncated, true);
  assert.deepEqual(limited.analyses[0].ranked_gains?.clicks.map((entry) => entry.keys), [['recovery']]);
});

test('exact query-page tuples do not collide or get confused with query-only keys', () => {
  const pair: ShiftAnalysisInput = {
    dimension: 'query_page',
    earlier: source([
      row(['a,b', 'c'], 30, 100, 4),
      row(['a', 'b,c'], 7, 50, 8),
      row(['same query', '/old'], 9, 30, 4),
    ]),
    later: source([
      row(['a,b', 'c'], 2, 40, 9),
      row(['a', 'b,c'], 6, 40, 8),
      row(['same query', '/new'], 9, 50, 3),
    ]),
  };
  const result = report([
    { dimension: 'query', earlier: source([]), later: source([]) },
    emptyPageSource,
    pair,
  ]);
  const analysis = result.analyses[2];
  assert.equal(analysis.observed_keys.common, 2);
  assert.equal(analysis.observed_keys.earlier_only, 1);
  assert.equal(analysis.observed_keys.later_only, 1);
  assert.deepEqual(analysis.ranked_declines.clicks.map((item) => item.keys), [['a,b', 'c'], ['a', 'b,c']]);
});

test('duplicate and malformed provider tuples are excluded, not overwritten or fabricated', () => {
  const query: ShiftAnalysisInput = {
    dimension: 'query',
    earlier: source([
      row(['duplicate'], 30, 100, 1),
      row(['duplicate'], 25, 100, 2),
      row(['unique'], 5, 20, 5),
      row(['not', 'a query key'], 7, 80, 2),
    ]),
    later: source([
      row(['duplicate'], 1, 10, 20),
      row(['unique'], 4, 18, 7),
    ]),
  };
  const analysis = report([query, emptyPageSource]).analyses[0];
  assert.equal(analysis.observed_keys.ambiguous_excluded, 1);
  assert.equal(analysis.observed_keys.malformed_excluded, 1);
  assert.equal(analysis.observed_keys.common, 1);
  assert.deepEqual(analysis.ranked_declines.clicks.map((entry) => entry.keys), [['unique']]);
  assert.equal(analysis.observed_keys.earlier_only, 0);
  assert.equal(analysis.observed_keys.later_only, 0);
});

test('blank dimension identifiers cannot establish matched or one-sided shift evidence', () => {
  const query: ShiftAnalysisInput = {
    dimension: 'query',
    earlier: source([row([''], 40, 400, 2), row(['valid'], 5, 50, 3)]),
    later: source([row([''], 1, 10, 20), row(['   '], 4, 40, 4), row(['valid'], 3, 30, 5)]),
  };
  const page: ShiftAnalysisInput = {
    dimension: 'page',
    earlier: source([row(['\t'], 9, 90, 2)]),
    later: source([]),
  };
  const pair: ShiftAnalysisInput = {
    dimension: 'query_page',
    earlier: source([row(['valid', ''], 8, 80, 2), row([' exact ', '/page'], 2, 20, 3)]),
    later: source([row(['valid', ''], 1, 10, 12), row([' ', '/page'], 2, 20, 4), row([' exact ', '/page'], 1, 10, 5)]),
  };
  const [queries, pages, pairs] = report([query, page, pair]).analyses;
  assert.equal(queries.source.earlier.rows_fetched, 2);
  assert.equal(queries.source.later.rows_fetched, 3);
  assert.equal(queries.observed_keys.malformed_excluded, 3);
  assert.equal(queries.observed_keys.common, 1);
  assert.equal(queries.observed_keys.observed_jaccard, 1);
  assert.equal(queries.matched_sample_totals.click_change, -2);
  assert.equal(queries.signals.position_worsening_common_keys, 1);
  assert.deepEqual(queries.ranked_declines.clicks.map((entry) => entry.keys), [['valid']]);
  assert.deepEqual(queries.observed_only_samples.later, []);
  assert.equal(pages.observed_keys.malformed_excluded, 1);
  assert.equal(pages.observed_keys.observed_jaccard, null);
  assert.equal(pages.signals.observed_key_mix_differs, false);
  assert.equal(pairs.observed_keys.malformed_excluded, 3);
  assert.equal(pairs.observed_keys.common, 1);
  assert.deepEqual(pairs.ranked_declines.average_position.map((entry) => entry.keys), [[' exact ', '/page']]);
});

test('zero-valued observations remain real; missing and unsupported positions stay null', () => {
  const query: ShiftAnalysisInput = {
    dimension: 'query',
    earlier: source([
      row(['zero baseline'], 0, 0, 0),
      row(['both zero'], 0, 0),
      row(['no rank'], 4, 50),
      row(['only earlier'], 10, 100, 3),
    ]),
    later: source([
      row(['zero baseline'], 2, 20, 3),
      row(['both zero'], 0, 0),
      row(['no rank'], 2, 40),
    ]),
  };
  const result = report([query, emptyPageSource], { minImpressions: 0 });
  const analysis = result.analyses[0];
  assert.equal(analysis.observed_keys.common, 3);
  assert.equal(analysis.observed_keys.earlier_only, 1);
  const baseline = analysis.ranked_declines.impressions.find((item) => item.keys[0] === 'zero baseline');
  assert.equal(baseline, undefined);
  const missingRank = analysis.ranked_declines.clicks.find((item) => item.keys[0] === 'no rank');
  assert.equal(missingRank?.change.position, null);
  assert.equal(analysis.observed_only_samples.earlier[0].observed.clicks, 10);
  assert.equal(analysis.ranked_declines.average_position.length, 0);
  assert.equal(analysis.matched_sample_totals.click_change, 0);
});

test('shift declines distinguish unavailable CTR movement from measured zero CTR', () => {
  const query: ShiftAnalysisInput = {
    dimension: 'query',
    earlier: source([row(['no impressions'], 5, 100, 4), row(['measured zero'], 5, 100, 4)]),
    later: source([row(['no impressions'], 0, 0), row(['measured zero'], 0, 100, 4)]),
  };
  const analysis = report([query, emptyPageSource], { minImpressions: 0 }).analyses[0];
  const declines = new Map(analysis.ranked_declines.clicks.map(entry => [entry.keys[0], entry]));
  assert.equal(declines.get('no impressions')!.change.ctr, null);
  assert.equal(declines.get('no impressions')!.change.clicks, -5);
  assert.equal(declines.get('measured zero')!.change.ctr, -0.05);
});

test('sub-one positions and zero-impression positions never imply ranking changes', () => {
  const query: ShiftAnalysisInput = {
    dimension: 'query',
    earlier: source([
      row(['invalid earlier'], 4, 50, 0.5),
      row(['invalid later'], 4, 50, 3),
      row(['zero impressions'], 4, 50, 3),
      row(['valid'], 4, 50, 1),
    ]),
    later: source([
      row(['invalid earlier'], 1, 25, 4),
      row(['invalid later'], 1, 25, 0.5),
      row(['zero impressions'], 0, 0, 8),
      row(['valid'], 1, 25, 2.5),
    ]),
  };
  const analysis = report([query, emptyPageSource], { minImpressions: 0 }).analyses[0];
  const byKey = new Map(analysis.ranked_declines.clicks.map((entry) => [entry.keys[0], entry]));
  assert.equal(byKey.get('invalid earlier')?.earlier.position, null);
  assert.equal(byKey.get('invalid later')?.later.position, null);
  assert.equal(byKey.get('zero impressions')?.later.position, null);
  assert.equal(byKey.get('invalid earlier')?.change.position, null);
  assert.equal(byKey.get('invalid later')?.change.position, null);
  assert.equal(analysis.signals.position_worsening_common_keys, 1);
  assert.deepEqual(analysis.ranked_declines.average_position.map((entry) => entry.keys), [['valid']]);
  assert.equal(analysis.ranked_declines.average_position[0].change.position, 1.5);
});

test('comparable zero baselines have correct relative metrics and no artificial position', () => {
  const query: ShiftAnalysisInput = {
    dimension: 'query',
    earlier: source([row(['x'], 0, 0), row(['y'], 0, 0)]),
    later: source([row(['x'], 4, 50), row(['y'], 0, 0)]),
  };
  const result = report([query, emptyPageSource], { minImpressions: 0 });
  // Rank lists only include losses. Observe the directly reported measured changes.
  assert.equal(result.analyses[0].matched_sample_totals.earlier_clicks, 0);
  assert.equal(result.analyses[0].matched_sample_totals.later_clicks, 4);
  assert.equal(result.analyses[0].ranked_declines.clicks.length, 0);
});

test('window validation rejects overlaps/reversal/invalid dates and flags unequal duration', () => {
  assert.throws(() => assertShiftWindows({
    earlier: { start: '2026-10-01', end: '2026-10-07' },
    later: { start: '2026-10-07', end: '2026-10-13' },
  }), /no overlaps/);
  assert.throws(() => assertShiftWindows({
    earlier: { start: '2026-10-05', end: '2026-10-04' },
    later: { start: '2026-10-06', end: '2026-10-10' },
  }), /valid ordered/);
  assert.throws(() => assertShiftWindows({
    earlier: { start: '2026-10-01', end: '2026-11-08' },
    later: { start: '2026-11-09', end: '2026-11-10' },
  }), /31 days/);
  const result = report([
    { dimension: 'query', earlier: source([]), later: source([]) },
    emptyPageSource,
  ], {
    earlier: { start: '2026-10-01', end: '2026-10-02' },
    later: { start: '2026-10-03', end: '2026-10-05' },
  });
  assert.equal(result.periods.equal_duration, false);
  assert.match(result.periods.note, /daily-rate/);
});

test('request budget reserves every possible initial upstream call', () => {
  assert.equal(shiftRequestBudget(false, 1), 4);
  assert.equal(shiftRequestBudget(true, 1), 6);
  assert.equal(shiftRequestBudget(false, 2), 8);
  assert.equal(shiftRequestBudget(true, 2), 12);
  assert.throws(() => shiftRequestBudget(true, 3), /source_pages/);
});

test('bounded provider pagination records exact page counts, truncation and offsets', async () => {
  const originalFetch = globalThis.fetch;
  const starts: number[] = [];
  globalThis.fetch = async (_url, init) => {
    const body = JSON.parse(String(init?.body)) as { startRow: number; rowLimit: number };
    starts.push(body.startRow);
    return Response.json({ rows: [
      row(['key' + body.startRow], 1, 10, 2),
      row(['key' + (body.startRow + 1)], 0, 10, 3),
    ] });
  };
  try {
    const result = await fetchShiftSource('synthetic-token', 'sc-domain:example.test', {
      startDate: '2026-10-01', endDate: '2026-10-02',
      dimensions: ['query'], type: 'web', dataState: 'final',
    }, 2, 2, async () => {});
    assert.deepEqual(starts, [0, 2]);
    assert.equal(result.pages_fetched, 2);
    assert.equal(result.rows_fetched, 4);
    assert.equal(result.local_page_cap_reached, true);
    assert.equal(result.short_page_observed, false);
    assert.equal(result.next_source_start_row, 4);
    assert.equal(result.provider_exhaustiveness_guaranteed, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('provider short page is recorded but never falsely declared exhaustive', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => Response.json({ rows: [row(['one'], 2, 10, 2)] });
  try {
    const result = await fetchShiftSource('synthetic-token', 'sc-domain:example.test', {
      startDate: '2026-10-01', endDate: '2026-10-02',
      dimensions: ['page'], type: 'web', dataState: 'final',
    }, 2, 2, async () => {});
    assert.equal(result.pages_fetched, 1);
    assert.equal(result.short_page_observed, true);
    assert.equal(result.local_page_cap_reached, false);
    assert.equal(result.provider_exhaustiveness_guaranteed, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('explicit incomplete boundaries survive paginated shift reads and override final requests', async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    return calls === 1
      ? Response.json({ rows: [row(['one'], 2, 10, 2)], metadata: { firstIncompleteDate: '2026-10-07' } })
      : Response.json({ rows: [], metadata: { firstIncompleteHour: '2026-10-05T13:00:00-07:00' } });
  };
  try {
    const later = await fetchShiftSource('synthetic-token', 'sc-domain:example.test', {
      startDate: '2026-10-04', endDate: '2026-10-06',
      dimensions: ['query'], type: 'web', dataState: 'final',
    }, 1, 2, async () => {});
    assert.equal(calls, 2);
    const query: ShiftAnalysisInput = {
      dimension: 'query', earlier: source([row(['one'], 3, 20, 1)]), later,
    };
    const result = report([query, emptyPageSource]);
    assert.equal(result.preliminary_data_possible, true);
    assert.equal(result.analyses[0].preliminary_data_possible, true);
    assert.equal(result.analyses[1].preliminary_data_possible, false);
    assert.match(result.evidence_boundary, /flagged analyses as provisional/);
    assert.equal(result.analyses[0].source.later.first_incomplete_date, '2026-10-05');
    assert.equal(result.analyses[0].source.earlier.first_incomplete_date, null);
    const outside = { ...query, later: { ...later, first_incomplete_date: '2026-10-07' } };
    const finalized = report([outside, emptyPageSource]);
    assert.equal(finalized.preliminary_data_possible, false);
    assert.ok(finalized.analyses.every((analysis) => !analysis.preliminary_data_possible));
    assert.doesNotMatch(finalized.evidence_boundary, /flagged analyses as provisional/);
    const all = report([outside, emptyPageSource], { dataState: 'all' });
    assert.equal(all.preliminary_data_possible, true);
    assert.ok(all.analyses.every((analysis) => analysis.preliminary_data_possible));
    assert.deepEqual(all.analyses[0].matched_sample_totals, finalized.analyses[0].matched_sample_totals);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('long synthetic keys trigger bounded response without silently claiming complete rankings', () => {
  const earlier: SearchAnalyticsRow[] = [];
  const later: SearchAnalyticsRow[] = [];
  for (let i = 0; i < 15; i += 1) {
    const key = 'synthetic-' + String(i) + '-'.repeat(4_000);
    earlier.push(row([key], 100 + i, 1_000, 3));
    later.push(row([key], 1, 20, 9));
  }
  const result = report([
    { dimension: 'query', earlier: source(earlier), later: source(later) },
    emptyPageSource,
  ], { limit: 10 });
  assert.equal(new TextEncoder().encode(JSON.stringify(result)).byteLength <= 44_000, true);
  assert.equal(result.output_byte_limit_reached, true);
  assert.equal(result.analyses[0].observed_keys.common, 15);
  assert.equal(result.analyses[0].rankings_truncated, true);
});

test('opt-in gain rankings obey byte bounds and exact-key tie ordering', () => {
  const keys = Array.from({ length: 10 }, (_, i) => `${i}-${'\u{1f680}\\"\n'.repeat(500)}`);
  const makeQuery = (ordered: string[]): ShiftAnalysisInput => ({
    dimension: 'query',
    earlier: source(ordered.map((key) => row([key], 1, 10, 8))),
    later: source(ordered.map((key) => row([key], 10, 100, 2))),
  });
  const options = { limit: 10, includeGains: true };
  const result = report([makeQuery(keys), emptyPageSource], options);
  assert.deepEqual(result, report([makeQuery([...keys].reverse()), emptyPageSource], options));
  assert.ok(new TextEncoder().encode(JSON.stringify(result)).byteLength <= 44_000);
  assert.equal(result.output_byte_limit_reached, true);
  assert.equal(result.analyses[0].rankings_truncated, true);
  for (const ranking of Object.values(result.analyses[0].ranked_gains!)) {
    assert.ok(ranking.length > 0 && ranking.length < 10);
    assert.deepEqual(ranking[0].keys, [keys[0]]);
  }
});

test('byte-budget pruning preserves ranked evidence across dimensions and marks affected rankings', () => {
  const buildSource = (dimension: 'query' | 'page'): ShiftAnalysisInput => {
    const keys = Array.from({ length: 4 }, (_, i) => `${dimension}-${i}-${'x'.repeat(4_000)}`);
    return {
      dimension,
      earlier: source(keys.map((key, i) => row([key], 100 - i, 1_000 - i, 3))),
      later: source(keys.map((key, i) => row([key], 1, 20, 9 - i))),
    };
  };
  const sources = [buildSource('query'), buildSource('page')];
  const result = report(sources, { limit: 10 });
  assert.equal(result.output_byte_limit_reached, true);
  assert.ok(new TextEncoder().encode(JSON.stringify(result)).byteLength <= 44_000);
  for (const analysis of result.analyses) {
    assert.equal(analysis.observed_keys.common, 4);
    assert.equal(analysis.rankings_truncated, true);
    for (const ranking of Object.values(analysis.ranked_declines)) {
      assert.ok(ranking.length > 0 && ranking.length < 4);
      assert.equal(ranking[0].keys[0], `${analysis.dimension}-0-${'x'.repeat(4_000)}`);
    }
  }
  assert.deepEqual(result, report(sources, { limit: 10 }));
});

test('tied exact Unicode keys rank independently of provider row order', () => {
  const keys = ['caf\u00e9', 'cafe\u0301'];
  const makeQuery = (ordered: string[]): ShiftAnalysisInput => ({
    dimension: 'query',
    earlier: source(ordered.map((key) => row([key], 10, 100, 2))),
    later: source(ordered.map((key) => row([key], 1, 10, 8))),
  });
  const forward = report([makeQuery(keys), emptyPageSource], { limit: 1 });
  const reverse = report([makeQuery([...keys].reverse()), emptyPageSource], { limit: 1 });
  assert.equal(forward.analyses[0].observed_keys.common, 2);
  assert.deepEqual(forward, reverse);
  assert.deepEqual(forward.analyses[0].ranked_declines.clicks[0].keys, [keys[1]]);
});

test('byte-budget pruning counts multibyte and JSON-escaped keys without dropping all evidence', () => {
  const keys = Array.from({ length: 10 }, (_, i) => `${i}-${'\u{1f680}\\"\n'.repeat(500)}`);
  const query: ShiftAnalysisInput = {
    dimension: 'query',
    earlier: source(keys.map((key) => row([key], 10, 100, 2))),
    later: source(keys.map((key) => row([key], 1, 10, 8))),
  };
  const result = report([query, emptyPageSource], { limit: 10 });
  const size = new TextEncoder().encode(JSON.stringify(result)).byteLength;
  assert.ok(size <= 44_000);
  assert.equal(result.output_byte_limit_reached, true);
  assert.equal(result.analyses[0].rankings_truncated, true);
  for (const ranking of Object.values(result.analyses[0].ranked_declines)) {
    assert.ok(ranking.length > 0);
    assert.deepEqual(ranking[0].keys, [keys[0]]);
  }
});

test('provider pagination rejects a duplicate dimension tuple across pages', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => Response.json({ rows: [row(['repeat'], 1, 10, 2), row(['other'], 1, 10, 3)], responseAggregationType: 'byProperty' });
  try {
    await assert.rejects(() => fetchShiftSource('synthetic-token', 'sc-domain:example.test', {
      startDate: '2026-10-01', endDate: '2026-10-02', dimensions: ['query'], type: 'web', dataState: 'final',
    }, 2, 2, async () => {}), /duplicate dimension tuple/);
  } finally { globalThis.fetch = originalFetch; }
});

test('provider pagination rejects incompatible aggregation modes but ignores an empty probe', async () => {
  const originalFetch = globalThis.fetch;
  const query = { startDate: '2026-10-01', endDate: '2026-10-02', dimensions: ['query'] as const, type: 'web' as const, dataState: 'final' as const };
  const sourceQuery = { ...query, dimensions: [...query.dimensions] };
  let emptyProbe = false;
  globalThis.fetch = async (_url, init) => {
    const body = JSON.parse(String(init?.body)) as { startRow: number };
    return Response.json({ rows: body.startRow ? (emptyProbe ? [] : [row(['third'], 1, 10, 3)]) : [row(['first'], 1, 10, 2), row(['second'], 2, 10, 4)], responseAggregationType: body.startRow ? 'byPage' : 'byProperty' });
  };
  try {
    await assert.rejects(() => fetchShiftSource('synthetic-token', 'sc-domain:example.test', sourceQuery, 2, 2, async () => {}), /inconsistent response aggregation across pages/);
    emptyProbe = true;
    const result = await fetchShiftSource('synthetic-token', 'sc-domain:example.test', sourceQuery, 2, 2, async () => {});
    assert.deepEqual(result.aggregation_types, ['byProperty']);
    assert.equal(result.rows_fetched, 2);
  } finally { globalThis.fetch = originalFetch; }
});

test('period comparisons reject contradictory concrete aggregation modes', () => {
  const earlier = { ...source([row(['same'], 1, 10, 2)]), aggregation_types: ['byProperty'] };
  const later = { ...source([row(['same'], 2, 20, 3)]), aggregation_types: ['byPage'] };
  assert.throws(() => report([{ dimension: 'query', earlier, later }, emptyPageSource]), /inconsistent response aggregation across periods/);
});
