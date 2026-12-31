import assert from 'node:assert/strict';
import { test } from 'node:test';
import { processPerformanceComparison } from '../src/google';

test('comparison excludes blank identifiers while preserving exact nonblank query keys', () => {
  const keys = ['', ' \t', ' exact ', 'exact'];
  const rows = keys.map(key => ({ keys: [key], clicks: 20, impressions: 100, ctr: 0.2 }));
  const baseline = rows.map(row => ({ ...row, clicks: 10, ctr: 0.1 }));
  for (const [a, b] of [[rows, baseline], [baseline, rows]]) {
    const compared = processPerformanceComparison(a, b);
    assert.deepEqual(compared.map(row => row.key), [' exact ', 'exact']);
    assert.ok(compared.every(row => Math.abs(row.diff.clicks) === 10));
  }
});

test('performance comparison orders distinct collation-equivalent keys independently of source order', () => {
  const composed = '\u00e9';
  const decomposed = 'e\u0301';
  const rows = [composed, decomposed].map(key => ({
    keys: [key], clicks: 20, impressions: 100, ctr: 0.2, position: 9,
  }));
  const baseline = rows.map(row => ({ ...row, clicks: 10, ctr: 0.1 }));
  for (const source of [rows, [...rows].reverse()]) {
    assert.deepEqual(processPerformanceComparison(source, baseline).map(row => row.key),
      [decomposed, composed]);
  }
});

test('processPerformanceComparison represents explicit zero baselines accurately and ignores one-sided rows', () => {
  const comparisons = processPerformanceComparison(
    [
      { keys: ['growth'], clicks: 150, impressions: 1500, ctr: 0, position: 0 },
      { keys: ['decline'], clicks: 50, impressions: 500, ctr: 0, position: 0 },
      { keys: ['new'], clicks: 10, impressions: 20, ctr: 0, position: 0 },
      { keys: ['zero'], clicks: 0, impressions: 0, ctr: 0, position: 0 },
    ],
    [
      { keys: ['growth'], clicks: 100, impressions: 1000, ctr: 0, position: 0 },
      { keys: ['decline'], clicks: 100, impressions: 1000, ctr: 0, position: 0 },
      { keys: ['new'], clicks: 0, impressions: 0, ctr: 0, position: 0 },
      { keys: ['zero'], clicks: 0, impressions: 0, ctr: 0, position: 0 },
      { keys: ['gone'], clicks: 100, impressions: 1000, ctr: 0, position: 0 },
    ],
  );
  const percentages = Object.fromEntries(
    comparisons.map(({ key, diff }) => [
      key,
      {
        clicks: diff.clicks_percentage,
        impressions: diff.impressions_percentage,
      },
    ]),
  );

  assert.deepEqual(percentages, {
    growth: { clicks: 50, impressions: 50 },
    decline: { clicks: -50, impressions: -50 },
    new: { clicks: null, impressions: null },
    zero: { clicks: 0, impressions: 0 },
  });
  assert.equal(comparisons.some(({ key }) => key === 'gone'), false);
});

test('processPerformanceComparison retains observed clicks without an average-position metric', () => {
  const comparisons = processPerformanceComparison(
    [
      { keys: ['https://example.com/story'], clicks: 40, impressions: 500, ctr: 0.08 },
      { keys: ['US'], clicks: 12, impressions: 100, ctr: 0.12, position: 7 },
      { keys: ['new only'], clicks: 3, impressions: 10, ctr: 0.3 },
    ],
    [
      { keys: ['https://example.com/story'], clicks: 20, impressions: 200, ctr: 0.1 },
      { keys: ['US'], clicks: 8, impressions: 90, ctr: 0.089 },
      { keys: ['old only'], clicks: 10, impressions: 30, ctr: 0.33 },
    ],
  );

  assert.deepEqual(comparisons.map(({ key }) => key), ['https://example.com/story', 'US']);
  assert.deepEqual(comparisons[0].period_a, {
    clicks: 40, impressions: 500, ctr: 0.08, position: null,
  });
  assert.deepEqual(comparisons[0].period_b, {
    clicks: 20, impressions: 200, ctr: 0.1, position: null,
  });
  assert.equal(comparisons[0].diff.clicks, 20);
  assert.equal(comparisons[0].diff.position, null);
  assert.equal(comparisons[1].diff.position, null);
});

test('performance comparisons require impression-backed positions of at least one', () => {
  const keys = ['zero position', 'fractional placeholder', 'zero impressions', 'valid'];
  const current = keys.map((key, index) => ({
    keys: [key], clicks: index === 2 ? 0 : 5, impressions: index === 2 ? 0 : 100,
    ctr: index === 2 ? 0 : 0.05, position: [0, 0.5, 6, 1][index],
  }));
  const baseline = keys.map(key => ({ keys: [key], clicks: 4, impressions: 100, ctr: 0.04, position: 4 }));
  for (const [a, b] of [[current, baseline], [baseline, current]]) {
    const comparisons = processPerformanceComparison(a, b);
    const byKey = new Map(comparisons.map(row => [row.key, row]));
    for (const key of keys.slice(0, 3)) {
      const row = byKey.get(key)!;
      assert.equal(a === current ? row.period_a.position : row.period_b.position, null, key);
      assert.equal(row.diff.position, null, key);
      assert.equal(row.diff.clicks, a.find(item => item.keys[0] === key)!.clicks - b.find(item => item.keys[0] === key)!.clicks);
    }
    assert.equal(byKey.get('valid')!.diff.position, a === current ? -3 : 3);
  }
});

test('CTR differences require impressions in both periods, even for matched keys', () => {
  const rows = [
    { keys: ['no impressions'], clicks: 0, impressions: 0, ctr: 0 },
    { keys: ['both empty'], clicks: 0, impressions: 0, ctr: 0 },
    { keys: ['measured zero'], clicks: 0, impressions: 100, ctr: 0 },
  ];
  const baseline = [
    { keys: ['no impressions'], clicks: 5, impressions: 100, ctr: 0.05 },
    { keys: ['both empty'], clicks: 0, impressions: 0, ctr: 0 },
    { keys: ['measured zero'], clicks: 5, impressions: 100, ctr: 0.05 },
  ];
  for (const [a, b] of [[rows, baseline], [baseline, rows]]) {
    const compared = new Map(processPerformanceComparison(a, b).map(row => [row.key, row]));
    assert.equal(compared.get('no impressions')!.diff.ctr, null);
    assert.equal(compared.get('both empty')!.diff.ctr, null);
    assert.equal(compared.get('measured zero')!.diff.ctr, a === rows ? -0.05 : 0.05);
    assert.equal(compared.get('no impressions')!.diff.clicks, a === rows ? -5 : 5);
  }
});
