import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assertSearchAnalyticsQueryCompatible, processQuickWins, querySearchAnalytics, type SearchAnalyticsQuery } from '../src/google';

const QUERY: SearchAnalyticsQuery = {
  startDate: '2026-08-01',
  endDate: '2026-08-10',
  dimensions: ['query'],
  rowLimit: 100,
};

const rows = [
  { keys: ['example query'], clicks: 10, impressions: 200, ctr: 0.05, position: 9 },
];

test('Search Analytics rejects invalid request dates before issuing a provider query', () => {
  for (const dates of [
    { startDate: '2026-02-30', endDate: '2026-03-01' },
    { startDate: 'not-a-date', endDate: '2026-08-10' },
    { startDate: '2026-08-11', endDate: '2026-08-10' },
  ]) {
    assert.throws(
      () => assertSearchAnalyticsQueryCompatible({ ...QUERY, ...dates }),
      /Search Analytics .*date/i,
    );
  }
  assert.doesNotThrow(() => assertSearchAnalyticsQueryCompatible({
    ...QUERY,
    startDate: '2024-02-29',
    endDate: '2024-03-01',
  }));
});

test('Search Analytics rejects invalid row limits and starting offsets before provider calls', () => {
  for (const rowLimit of [-1, 0, 0.5, 25001, Infinity]) {
    assert.throws(
      () => assertSearchAnalyticsQueryCompatible({ ...QUERY, rowLimit }),
      /rowLimit/,
    );
  }
  for (const startRow of [-1, 0.5, Infinity, NaN, 2_147_483_648]) {
    assert.throws(
      () => assertSearchAnalyticsQueryCompatible({ ...QUERY, startRow }),
      /startRow/,
    );
  }
  assert.doesNotThrow(() => assertSearchAnalyticsQueryCompatible({
    ...QUERY,
    rowLimit: 25000,
    startRow: 0,
  }));
});

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    headers: { 'content-type': 'application/json' },
  });
}

async function withMockFetch<T>(
  response: unknown,
  callback: () => Promise<T>,
): Promise<T> {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => json(response);
  try {
    return await callback();
  } finally {
    globalThis.fetch = originalFetch;
  }
}

test('querySearchAnalytics preserves rows when Google sends no optional metadata', async () => {
  const response = await withMockFetch({ rows }, () =>
    querySearchAnalytics('token', 'sc-domain:example.com', QUERY),
  );

  assert.deepEqual(response, { rows });
  assert.equal('responseAggregationType' in response, false);
  assert.equal('metadata' in response, false);
});

test('querySearchAnalytics ignores provider position fields on positionless surfaces', async () => {
  const pageRows = [
    { keys: ['https://example.com/a'], clicks: 4, impressions: 80, ctr: 0.05, position: 0 },
    { keys: ['https://example.com/b'], clicks: 2, impressions: 40, ctr: 0.05, position: 6 },
    { keys: ['https://example.com/c'], clicks: 1, impressions: 20, ctr: 0.05 },
  ];
  for (const type of ['discover', 'googleNews', 'web', 'news'] as const) {
    const result = await withMockFetch({ rows: pageRows, responseAggregationType: 'byPage' }, () =>
      querySearchAnalytics('token', 'sc-domain:example.com', { ...QUERY, dimensions: ['page'], type }),
    );
    assert.equal(result.responseAggregationType, 'byPage');
    assert.deepEqual(result.rows, type === 'discover' || type === 'googleNews'
      ? pageRows.map(({ position: _position, ...row }) => row)
      : pageRows);
  }
});

test('querySearchAnalytics rejects repeated grouped tuples without retrying', async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  try {
    for (const duplicate of [rows[0], { ...rows[0], clicks: 90, ctr: 0.45 }]) {
      globalThis.fetch = async () => {
        calls += 1;
        return json({ rows: [rows[0], duplicate] });
      };
      await assert.rejects(querySearchAnalytics('token', 'sc-domain:example.com', QUERY), /duplicate dimension tuple/i);
    }
    assert.equal(calls, 2);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('querySearchAnalytics preserves distinct ordered compound tuples', async () => {
  const distinct = [
    { ...rows[0], keys: ['a|b', 'c'] },
    { ...rows[0], keys: ['a', 'b|c'] },
    { ...rows[0], keys: ['c', 'a|b'] },
  ];
  const result = await withMockFetch({ rows: distinct }, () =>
    querySearchAnalytics('token', 'sc-domain:example.com', { ...QUERY, dimensions: ['query', 'page'] }),
  );
  assert.deepEqual(result.rows, distinct);
});

test('querySearchAnalytics rejects case aliases of a country or device in the same tuple', async () => {
  const query: SearchAnalyticsQuery = { ...QUERY, dimensions: ['query', 'country', 'device'] };
  const first = { ...rows[0], keys: ['Exact Query', 'usa', 'MOBILE'] };
  for (const keys of [['Exact Query', 'USA', 'MOBILE'], ['Exact Query', 'usa', 'mobile']]) {
    await assert.rejects(withMockFetch({ rows: [first, { ...first, keys }] }, () =>
      querySearchAnalytics('token', 'sc-domain:example.com', query),
    ), /duplicate dimension tuple/i);
  }
  const distinct = [first, { ...first, keys: ['exact query', 'USA', 'mobile'] }];
  const result = await withMockFetch({ rows: distinct }, () =>
    querySearchAnalytics('token', 'sc-domain:example.com', query),
  );
  assert.deepEqual(result.rows, distinct);
});

test('querySearchAnalytics rejects malformed country and device keys before accepting segment evidence', async () => {
  const query: SearchAnalyticsQuery = { ...QUERY, dimensions: ['query', 'country', 'device'] };
  const valid = [
    { ...rows[0], keys: ['Exact Query', 'usa', 'MOBILE'] },
    { ...rows[0], keys: ['Exact Query', 'ZZZ', 'desktop'] },
    { ...rows[0], keys: ['Exact Query', 'xkk', 'Tablet'] },
  ];
  for (const country of ['', 'US', 'USA\n', 'U5A', '\u017fVN']) {
    await assert.rejects(withMockFetch({ rows: [...valid, { ...rows[0], keys: ['other', country, 'mobile'] }] }, () =>
      querySearchAnalytics('token', 'sc-domain:example.com', query)), /invalid country dimension/i);
  }
  for (const device of ['', 'watch', 'mobile ', 'mobile\n', 'mob\u0131le', 'de\u017fktop']) {
    await assert.rejects(withMockFetch({ rows: [...valid, { ...rows[0], keys: ['other', 'usa', device] }] }, () =>
      querySearchAnalytics('token', 'sc-domain:example.com', query)), /invalid device dimension/i);
  }
  assert.deepEqual((await withMockFetch({ rows: valid }, () =>
    querySearchAnalytics('token', 'sc-domain:example.com', query))).rows, valid);
});

test('querySearchAnalytics rejects malformed and out-of-range date dimension keys', async () => {
  const query: SearchAnalyticsQuery = { ...QUERY, dimensions: ['query', 'date'] };
  for (const date of ['2026-08-00', '2026-02-30', '2026-8-02', '2026-07-31', '2026-08-11', '']) {
    await assert.rejects(withMockFetch({ rows: [{ ...rows[0], keys: ['example query', date] }] }, () =>
      querySearchAnalytics('token', 'sc-domain:example.com', query)),
    /invalid date dimension/i);
  }
});

test('querySearchAnalytics preserves inclusive date bounds and exact non-date keys', async () => {
  const dailyRows = [
    { ...rows[0], keys: ['2026-08-01', '2026-02-30'] },
    { ...rows[0], keys: ['2026-08-10', 'example query'] },
  ];
  const response = await withMockFetch({ rows: dailyRows }, () =>
    querySearchAnalytics('token', 'sc-domain:example.com', { ...QUERY, dimensions: ['date', 'query'] }));
  assert.deepEqual(response.rows, dailyRows);
});

test('querySearchAnalytics rejects malformed and out-of-scope hourly dimension keys', async () => {
  const query: SearchAnalyticsQuery = {
    ...QUERY, dimensions: ['query', 'hour'], dataState: 'hourly_all',
  };
  for (const hour of [
    'garbage', '2026-02-30T00:00:00-08:00', '2026-08-03T24:00:00-07:00',
    '2026-08-03T10:30:00-07:00', '2026-08-03T10:00:01-07:00',
    '2026-07-31T23:00:00-07:00', '2026-08-11T00:00:00-07:00',
  ]) {
    await assert.rejects(withMockFetch({ rows: [{ ...rows[0], keys: ['example query', hour] }] }, () =>
      querySearchAnalytics('token', 'sc-domain:example.com', query)), /invalid hour dimension/i);
  }
});

test('querySearchAnalytics preserves inclusive hourly bounds and distinct DST overlap keys', async () => {
  const query: SearchAnalyticsQuery = {
    ...QUERY, startDate: '2026-10-30', endDate: '2026-11-02',
    dimensions: ['hour', 'query'], dataState: 'hourly_all',
  };
  const hourlyRows = [
    '2026-10-30T00:00:00-07:00', '2026-11-01T01:00:00-07:00',
    '2026-11-01T01:00:00-08:00', '2026-11-02T23:00:00-08:00',
  ].map((hour) => ({ ...rows[0], keys: [hour, 'example query'] }));
  const response = await withMockFetch({ rows: hourlyRows }, () =>
    querySearchAnalytics('token', 'sc-domain:example.com', query));
  assert.deepEqual(response.rows, hourlyRows);
});

test('querySearchAnalytics rejects alternate offset spellings of the same hourly tuple', async () => {
  const query: SearchAnalyticsQuery = {
    ...QUERY, dimensions: ['query', 'hour'], dataState: 'hourly_all',
  };
  const first = { ...rows[0], keys: ['Exact Query', '2026-08-03T08:00:00-07:00'] };
  const alias = { ...first, keys: ['Exact Query', '2026-08-03T15:00:00Z'] };
  await assert.rejects(withMockFetch({ rows: [first, alias] }, () =>
    querySearchAnalytics('token', 'sc-domain:example.com', query)), /duplicate dimension tuple/i);
  const distinct = [first, { ...alias, keys: ['exact query', alias.keys[1]] }];
  assert.deepEqual((await withMockFetch({ rows: distinct }, () =>
    querySearchAnalytics('token', 'sc-domain:example.com', query))).rows, distinct);
});

test('querySearchAnalytics rejects inconsistent date and hour dimensions', async () => {
  const query: SearchAnalyticsQuery = {
    ...QUERY, dimensions: ['date', 'hour'], dataState: 'hourly_all',
  };
  const hourlyRow = { ...rows[0], keys: ['2026-08-03', '2026-08-03T23:00:00-07:00'] };
  const response = await withMockFetch({ rows: [hourlyRow] }, () =>
    querySearchAnalytics('token', 'sc-domain:example.com', query));
  assert.deepEqual(response.rows, [hourlyRow]);
  await assert.rejects(withMockFetch({ rows: [{ ...hourlyRow, keys: ['2026-08-04', hourlyRow.keys[1]] }] }, () =>
    querySearchAnalytics('token', 'sc-domain:example.com', query)), /invalid hour dimension/i);
});

test('querySearchAnalytics rejects grouped keys contradicting exact page or query filters', async () => {
  const page = 'https://example.com/Guide';
  const query: SearchAnalyticsQuery = {
    ...QUERY, dimensions: ['query', 'page'],
    dimensionFilterGroups: [{ groupType: 'and', filters: [
      { dimension: 'page', operator: 'equals', expression: page },
      { dimension: 'query', operator: 'equals', expression: 'Technical SEO' },
    ] }],
  };
  const valid = { ...rows[0], keys: ['Technical SEO', page] };
  for (const keys of [['technical seo', page], ['Technical SEO', page.toLowerCase()], ['Technical SEO guide', page]]) {
    await assert.rejects(withMockFetch({ rows: [valid, { ...valid, keys }] }, () =>
      querySearchAnalytics('token', 'sc-domain:example.com', query)), /contradicts an exact (page|query) filter/i);
  }
  assert.deepEqual((await withMockFetch({ rows: [valid] }, () =>
    querySearchAnalytics('token', 'sc-domain:example.com', query))).rows, [valid]);
});

test('querySearchAnalytics checks visible exclusions but does not guess hidden or regex scopes', async () => {
  const query: SearchAnalyticsQuery = {
    ...QUERY, dimensions: ['query'],
    dimensionFilterGroups: [{ groupType: 'and', filters: [
      { dimension: 'query', operator: 'notEquals', expression: 'example query' },
      { dimension: 'page', operator: 'equals', expression: 'https://example.com/guide' },
      { dimension: 'query', operator: 'includingRegex', expression: '(?i)example' },
    ] }],
  };
  await assert.rejects(withMockFetch({ rows }, () =>
    querySearchAnalytics('token', 'sc-domain:example.com', query)), /contradicts an exact query filter/i);
  const differentlyCased = [{ ...rows[0], keys: ['Example query'] }];
  assert.deepEqual((await withMockFetch({ rows: differentlyCased }, () =>
    querySearchAnalytics('token', 'sc-domain:example.com', query))).rows, differentlyCased);
});

test('querySearchAnalytics enforces visible case-insensitive literal substring filters', async () => {
  const query: SearchAnalyticsQuery = {
    ...QUERY, dimensions: ['query', 'page'],
    dimensionFilterGroups: [{ groupType: 'and', filters: [
      { dimension: 'page', operator: 'contains', expression: '/Guide+' },
      { dimension: 'query', operator: 'notContains', expression: 'FREE' },
    ] }],
  };
  const valid = { ...rows[0], keys: ['Technical SEO', 'https://example.com/guide+'] };
  assert.deepEqual((await withMockFetch({ rows: [valid] }, () =>
    querySearchAnalytics('token', 'sc-domain:example.com', query))).rows, [valid]);
  for (const keys of [
    ['Technical SEO', 'https://example.com/guide'],
    ['Free Technical SEO', 'https://example.com/Guide+'],
  ]) {
    await assert.rejects(withMockFetch({ rows: [valid, { ...valid, keys }] }, () =>
      querySearchAnalytics('token', 'sc-domain:example.com', query)), /contradicts a substring (page|query) filter/i);
  }
});

test('querySearchAnalytics does not guess Unicode case folding or hidden substring dimensions', async () => {
  const query: SearchAnalyticsQuery = {
    ...QUERY, dimensions: ['query'],
    dimensionFilterGroups: [{ groupType: 'and', filters: [
      { dimension: 'query', operator: 'contains', expression: 'I' },
      { dimension: 'page', operator: 'contains', expression: '/guide' },
    ] }],
  };
  const unicodeRows = [{ ...rows[0], keys: ['\u0131'] }];
  assert.deepEqual((await withMockFetch({ rows: unicodeRows }, () =>
    querySearchAnalytics('token', 'sc-domain:example.com', query))).rows, unicodeRows);
  const asciiRows = [{ ...rows[0], keys: ['i'] }];
  assert.deepEqual((await withMockFetch({ rows: asciiRows }, () =>
    querySearchAnalytics('token', 'sc-domain:example.com', query))).rows, asciiRows);
});

test('querySearchAnalytics enforces visible country and device exact filters without changing key casing', async () => {
  const query: SearchAnalyticsQuery = {
    ...QUERY, dimensions: ['device', 'country'],
    dimensionFilterGroups: [{ groupType: 'and', filters: [
      { dimension: 'country', operator: 'equals', expression: 'USA' },
      { dimension: 'device', operator: 'notEquals', expression: 'TABLET' },
    ] }],
  };
  const valid = [{ ...rows[0], keys: ['mobile', 'usa'] }, { ...rows[0], keys: ['DESKTOP', 'USA'] }];
  assert.deepEqual((await withMockFetch({ rows: valid }, () =>
    querySearchAnalytics('token', 'sc-domain:example.com', query))).rows, valid);
  for (const keys of [['mobile', 'can'], ['tablet', 'USA']]) {
    await assert.rejects(withMockFetch({ rows: [...valid, { ...rows[0], keys }] }, () =>
      querySearchAnalytics('token', 'sc-domain:example.com', query)), /contradicts an exact (country|device) filter/i);
  }
});

test('querySearchAnalytics rejects unknown branded classification keys without guessing missing demand', async () => {
  const query: SearchAnalyticsQuery = { ...QUERY, dimensions: ['date', 'brandedClassification'] };
  const valid = ['BRANDED', 'NON_BRANDED'].map((key) => ({
    ...rows[0], keys: ['2026-08-03', key],
  }));
  for (const key of ['', 'UNKNOWN', 'branded', 'NON_BRANDED ', 'brand']) {
    await assert.rejects(withMockFetch({ rows: [...valid, { ...rows[0], keys: ['2026-08-03', key] }] }, () =>
      querySearchAnalytics('token', 'sc-domain:example.com', query)), /invalid brandedClassification dimension/i);
  }
  assert.deepEqual((await withMockFetch({ rows: valid }, () =>
    querySearchAnalytics('token', 'sc-domain:example.com', query))).rows, valid);
  assert.deepEqual((await withMockFetch({}, () =>
    querySearchAnalytics('token', 'sc-domain:example.com', query))).rows, []);
});

test('querySearchAnalytics rejects visible rows contradicting the branded classification filter', async () => {
  for (const [expected, other] of [['BRANDED', 'NON_BRANDED'], ['NON_BRANDED', 'BRANDED']] as const) {
    const query: SearchAnalyticsQuery = {
      ...QUERY, dimensions: ['date', 'brandedClassification'],
      dimensionFilterGroups: [{ groupType: 'and', filters: [
        { dimension: 'brandedClassification', operator: 'equals', expression: expected },
      ] }],
    };
    const valid = { ...rows[0], keys: ['2026-08-03', expected] };
    assert.deepEqual((await withMockFetch({ rows: [valid] }, () =>
      querySearchAnalytics('token', 'sc-domain:example.com', query))).rows, [valid]);
    await assert.rejects(withMockFetch({ rows: [valid, { ...valid, keys: ['2026-08-03', other] }] }, () =>
      querySearchAnalytics('token', 'sc-domain:example.com', query)), /contradicts an exact brandedClassification filter/i);
    assert.deepEqual((await withMockFetch({ rows }, () =>
      querySearchAnalytics('token', 'sc-domain:example.com', { ...query, dimensions: ['page'] }))).rows, rows);
  }
});

test('querySearchAnalytics requires membership in every visible country and device filter list', async () => {
  const query: SearchAnalyticsQuery = {
    ...QUERY, dimensions: ['country', 'query', 'device'],
    dimensionFilterGroups: [{ groupType: 'and', filters: [], filterLists: [
      { dimension: 'country', expressions: ['USA', 'CAN'] },
      { dimension: 'device', expressions: ['DESKTOP', 'MOBILE'] },
    ] }],
  };
  const valid = [
    { ...rows[0], keys: ['usa', 'Example', 'mobile'] },
    { ...rows[0], keys: ['CAN', 'example', 'DESKTOP'] },
  ];
  assert.deepEqual((await withMockFetch({ rows: valid }, () =>
    querySearchAnalytics('token', 'sc-domain:example.com', query))).rows, valid);
  for (const keys of [['gbr', 'Example', 'mobile'], ['can', 'example', 'tablet']]) {
    await assert.rejects(withMockFetch({ rows: [...valid, { ...rows[0], keys }] }, () =>
      querySearchAnalytics('token', 'sc-domain:example.com', query)), /contradicts a (country|device) filter list/i);
  }
  assert.deepEqual((await withMockFetch({ rows }, () =>
    querySearchAnalytics('token', 'sc-domain:example.com', { ...query, dimensions: ['query'] }))).rows, rows);
});

test('querySearchAnalytics preserves Google response aggregation type', async () => {
  const response = await withMockFetch(
    { rows, responseAggregationType: 'byPage' },
    () => querySearchAnalytics('token', 'sc-domain:example.com', QUERY),
  );

  assert.deepEqual(response, { rows, responseAggregationType: 'byPage' });
});

test('querySearchAnalytics rejects conflicting explicit aggregation for observed rows', async () => {
  for (const [requested, reported] of [
    ['byProperty', 'byPage'],
    ['byPage', 'byProperty'],
    ['byProperty', 'auto'],
  ] as const) {
    await assert.rejects(
      withMockFetch({ rows, responseAggregationType: reported }, () =>
        querySearchAnalytics('token', 'sc-domain:example.com', {
          ...QUERY, aggregationType: requested,
        })),
      /response aggregation does not match the requested aggregation/,
    );
  }
});

test('querySearchAnalytics preserves matching, unspecified and empty aggregation evidence', async () => {
  const explicit = { ...QUERY, aggregationType: 'byProperty' as const };
  for (const payload of [
    { rows, responseAggregationType: 'byProperty' },
    { rows },
    { rows: [], responseAggregationType: 'auto' },
  ]) {
    const result = await withMockFetch(payload, () =>
      querySearchAnalytics('token', 'sc-domain:example.com', explicit));
    assert.deepEqual(result, payload);
  }
  const automatic = { rows, responseAggregationType: 'byPage' };
  assert.deepEqual(await withMockFetch(automatic, () =>
    querySearchAnalytics('token', 'sc-domain:example.com', { ...QUERY, aggregationType: 'auto' })), automatic);
});

test('querySearchAnalytics preserves first incomplete date metadata', async () => {
  const response = await withMockFetch(
    { rows, metadata: { firstIncompleteDate: '2026-08-09' } },
    () => querySearchAnalytics('token', 'sc-domain:example.com', QUERY),
  );

  assert.deepEqual(response, {
    rows,
    metadata: { first_incomplete_date: '2026-08-09' },
  });
});

test('querySearchAnalytics preserves first incomplete hour metadata', async () => {
  const response = await withMockFetch(
    { rows, metadata: { firstIncompleteHour: '2026-08-10T12:00:00Z' } },
    () => querySearchAnalytics('token', 'sc-domain:example.com', QUERY),
  );

  assert.deepEqual(response, {
    rows,
    metadata: { first_incomplete_hour: '2026-08-10T12:00:00Z' },
  });
});

test('querySearchAnalytics rejects invalid calendar dates in incomplete-data metadata', async () => {
  for (const date of ['not-a-date', '2026-02-30', '2026-13-01']) {
    await assert.rejects(
      withMockFetch(
        { rows, metadata: { firstIncompleteDate: date } },
        () => querySearchAnalytics('token', 'sc-domain:example.com', QUERY),
      ),
      /Search Analytics response contains invalid metadata/,
    );
  }
});

test('querySearchAnalytics validates incomplete hours while accepting Pacific offsets', async () => {
  for (const hour of ['bad-value', '2026-02-30T12:00:00-08:00', '2026-08-10T29:00:00-07:00']) {
    await assert.rejects(
      withMockFetch(
        { rows, metadata: { firstIncompleteHour: hour } },
        () => querySearchAnalytics('token', 'sc-domain:example.com', QUERY),
      ),
      /Search Analytics response contains invalid metadata/,
    );
  }
  const valid = '2026-08-10T12:00:00-07:00';
  const response = await withMockFetch(
    { rows, metadata: { firstIncompleteHour: valid } },
    () => querySearchAnalytics('token', 'sc-domain:example.com', QUERY),
  );
  assert.equal(response.metadata?.first_incomplete_hour, valid);
});

test('querySearchAnalytics preserves valid leap dates and rejects malformed hour offsets', async () => {
  const leapDate = '2024-02-29';
  const dateResponse = await withMockFetch(
    { rows, metadata: { firstIncompleteDate: leapDate } },
    () => querySearchAnalytics('token', 'sc-domain:example.com', QUERY),
  );
  assert.equal(dateResponse.metadata?.first_incomplete_date, leapDate);

  for (const hour of ['2024-02-29T23:59:59-08:00', '2026-08-10T00:00:00-07:00']) {
    const response = await withMockFetch(
      { rows, metadata: { firstIncompleteHour: hour } },
      () => querySearchAnalytics('token', 'sc-domain:example.com', QUERY),
    );
    assert.equal(response.metadata?.first_incomplete_hour, hour);
  }

  for (const hour of [
    '2026-08-10T12:60:00-07:00',
    '2026-08-10T12:30:60-07:00',
    '2026-08-10T12:30:00+25:00',
    '2026-08-10T12:30:00+07:60',
  ]) {
    await assert.rejects(
      withMockFetch(
        { rows, metadata: { firstIncompleteHour: hour } },
        () => querySearchAnalytics('token', 'sc-domain:example.com', QUERY),
      ),
      /Search Analytics response contains invalid metadata/,
    );
  }
});

test('higher-level analytics transformations continue to consume response rows', async () => {
  const quickWinRows = [
    {
      keys: ['example query', 'https://example.com/page'],
      clicks: 10,
      impressions: 200,
      ctr: 0.05,
      position: 9,
    },
  ];
  const response = await withMockFetch(
    { rows: quickWinRows, responseAggregationType: 'byPage' },
    () => querySearchAnalytics('token', 'sc-domain:example.com', {
      ...QUERY,
      dimensions: ['query', 'page'],
    }),
  );

  assert.deepEqual(processQuickWins(response.rows, 100, 8, 20), [
    {
      query: 'example query',
      page: 'https://example.com/page',
      clicks: 10,
      impressions: 200,
      ctr: 0.05,
      position: 9,
    },
  ]);
});

test('querySearchAnalytics rejects missing, short, and extra grouped dimension keys', async () => {
  const metrics = { clicks: 2, impressions: 20, ctr: 0.1, position: 4 };
  for (const row of [
    metrics,
    { ...metrics, keys: ['query'] },
    { ...metrics, keys: ['query', 'https://example.com/', 'extra'] },
  ]) {
    await assert.rejects(
      withMockFetch({ rows: [row] }, () => querySearchAnalytics(
        'token',
        'sc-domain:example.com',
        { ...QUERY, dimensions: ['query', 'page'] },
      )),
      /Search Analytics response contains invalid rows/,
    );
  }
});

test('querySearchAnalytics preserves keyless aggregates and rejects extraneous keys', async () => {
  const metrics = { clicks: 2, impressions: 20, ctr: 0.1, position: 4 };
  const query = { ...QUERY, dimensions: [] };
  for (const row of [metrics, { ...metrics, keys: [] }]) {
    const response = await withMockFetch(
      { rows: [row] },
      () => querySearchAnalytics('token', 'sc-domain:example.com', query),
    );
    assert.deepEqual(response.rows, [row]);
  }
  await assert.rejects(
    withMockFetch({ rows: [{ ...metrics, keys: ['unexpected'] }] }, () =>
      querySearchAnalytics('token', 'sc-domain:example.com', query)),
    /Search Analytics response contains invalid rows/,
  );
});

test('querySearchAnalytics rejects multiple ungrouped aggregate rows', async () => {
  const first = { clicks: 2, impressions: 20, ctr: 0.1, position: 4 };
  const second = { clicks: 3, impressions: 30, ctr: 0.1, position: 5 };
  const query = { ...QUERY, dimensions: [], rowLimit: 10 };
  for (const rows of [[first, second], [{ ...first, keys: [] }, second],
    [{ ...first, keys: [] }, { ...second, keys: [] }]]) {
    await assert.rejects(
      withMockFetch({ rows }, () => querySearchAnalytics('token', 'sc-domain:example.com', query)),
      /Search Analytics returned multiple aggregate rows/,
    );
  }
  const empty = await withMockFetch({ rows: [] }, () =>
    querySearchAnalytics('token', 'sc-domain:example.com', query));
  assert.deepEqual(empty.rows, []);
});

test('querySearchAnalytics rejects CTR greater than 100 percent and accepts boundary values', async () => {
  const metrics = { keys: ['example query'], clicks: 2, impressions: 20, position: 4 };
  for (const ctr of [0, 1]) {
    const response = await withMockFetch(
      { rows: [{ ...metrics, ctr }] },
      () => querySearchAnalytics('token', 'sc-domain:example.com', QUERY),
    );
    assert.equal(response.rows[0].ctr, ctr);
  }
  for (const ctr of [1.00001, 2]) {
    await assert.rejects(
      withMockFetch(
        { rows: [{ ...metrics, ctr }] },
        () => querySearchAnalytics('token', 'sc-domain:example.com', QUERY),
      ),
      /Search Analytics response contains invalid rows/,
    );
  }
});
