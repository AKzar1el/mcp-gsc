import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WRITE_TOOL_NAMES } from '../src/access-mode';
import { createQuickWinsInputSchema } from '../src/quick-wins-schema';
import { assertSearchAnalyticsQueryCompatible } from '../src/google';
import { planIncidentTimeline } from '../src/incident-timeline';
import { assertShiftWindows, shiftRequestBudget } from '../src/query-page-shift';

const __dirname = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(__dirname, '..');

function readJson(relativePath: string) {
  return JSON.parse(readFileSync(resolve(projectRoot, relativePath), 'utf8'));
}

function sortedToolNames(metadata: { tools: Array<{ name: string }> }, label: string) {
  const names = metadata.tools.map((tool) => tool.name);
  assert.equal(new Set(names).size, names.length, `${label} contains duplicate tool names`);
  return names.toSorted();
}

const packageJson = readJson('package.json');
const packageLockJson = readJson('package-lock.json');
const serverJson = readJson('server.json');
const manifestJson = readJson('manifest.json');
const claudePlugin = readJson('.claude-plugin/plugin.json');
const cursorPlugin = readJson('.cursor-plugin/plugin.json');
const copilotPlugin = readJson('plugin.json');
const copilotMarketplace = readJson('.github/plugin/marketplace.json');
const geminiExtension = readJson('gemini-extension.json');
const indexSource = readFileSync(resolve(projectRoot, 'src/index.ts'), 'utf8');
const quickWinsSource = readFileSync(resolve(projectRoot, 'src/quick-wins-schema.ts'), 'utf8');
const npmLauncherSource = readFileSync(resolve(projectRoot, 'scripts/glama-start.mjs'), 'utf8');
const wranglerExampleSource = readFileSync(resolve(projectRoot, 'wrangler.example.jsonc'), 'utf8');
const readmeSource = readFileSync(resolve(projectRoot, 'README.md'), 'utf8');
const setupSource = readFileSync(resolve(projectRoot, 'SETUP.md'), 'utf8');
const llmsInstallSource = readFileSync(resolve(projectRoot, 'llms-install.md'), 'utf8');
const testsReadmeSource = readFileSync(resolve(projectRoot, 'tests/README.md'), 'utf8');
const rootMcpConfig = readFileSync(resolve(projectRoot, '.mcp.json'), 'utf8');
const cursorMcpConfig = readFileSync(resolve(projectRoot, 'mcp.json'), 'utf8');
const windsurfSource = readFileSync(resolve(projectRoot, 'docs/windsurf.md'), 'utf8');
const visibilityIncidentSource = readFileSync(resolve(projectRoot, 'docs/visibility-incident-investigation.md'), 'utf8');
const agencyWorkflowSource = readFileSync(resolve(projectRoot, 'docs/agency-weekly-report-example.md'), 'utf8');
const ciWorkflowSource = readFileSync(resolve(projectRoot, '.github/workflows/ci.yml'), 'utf8');

test('npm package includes the workflow and setup guides linked from its documentation', () => {
  const paths = new Set<string>(packageJson.files);
  for (const source of [readmeSource, setupSource]) {
    for (const match of source.matchAll(/\]\((docs\/[^)#\s]+\.md)(?:#[^)]*)?\)/g)) {
      assert.ok(paths.has(match[1]), `npm package must include linked guide: ${match[1]}`);
    }
  }
  for (const path of [
    'docs/agency-weekly-reporting.md',
    'docs/agency-weekly-report-example.md',
    'docs/visibility-incident-investigation.md',
    'docs/indexing-triage-workflow.md',
    'docs/windsurf.md',
  ]) {
    assert.ok(paths.has(path), `npm package must include ${path}`);
    assert.ok(readFileSync(resolve(projectRoot, path), 'utf8').trim(), `${path} must exist and be nonempty`);
  }
});

const cursorSkills = [
  {
    path: 'skills/gsc-weekly-review/SKILL.md',
    name: 'gsc-weekly-review',
    requiredTerms: [
      'reports.weekly_digest', 'analytics.compare', 'average position',
      'search_type', 'page_contains', 'query_contains', 'device', 'country',
      'ISO 3166-1 alpha-3', 'same scope', 'page_url', 'exact case-sensitive text',
      'filterLists', 'preliminary_data_possible', 'Current-week snapshot (finality unverified)',
      'stop before optional follow-up reads', 'do not email, publish or call Search Console write tools',
    ],
  },
  {
    path: 'skills/gsc-indexing-triage/SKILL.md',
    name: 'gsc-indexing-triage',
    requiredTerms: ['urls.inspect', 'indexing.request', 'not a live URL test',
      'not_indexed_coverage_groups', '1-based positions', 'unavailable_positions',
      'omitted_positions', 'health_summary', 'Do not split or repeat a refused batch',
      'gsc-url-index-visibility-review', 'analytics.query', 'preliminary_data_possible',
      'response_aggregation_type', 'byPage', 'inspection_url', 'stop before optional follow-up reads'],
  },
  {
    path: 'skills/gsc-search-opportunities/SKILL.md',
    name: 'gsc-search-opportunities',
    requiredTerms: [
      'insights.quick_wins', 'insights.cannibalization', 'not guaranteed exhaustive',
      'page_contains', 'query_contains', 'country', 'before pagination', 'not a page language',
      'page_url', 'exact case-sensitive text', 'filterLists', 'preliminary_data_possible',
      'stop before optional follow-up reads', 'Do not turn a missing row into zero traffic',
    ],
  },
  {
    path: 'skills/gsc-visibility-incident/SKILL.md',
    name: 'gsc-visibility-incident',
    requiredTerms: [
      'diagnostics.incident_timeline', 'diagnostics.query_page_shift', 'analytics.compare',
      'all_days_reported_and_final', 'comparison.status', 'complete_observed', 'property_control',
      'Missing dates are unknown, not zero', 'at most one comparison', 'filterLists',
      'Never remove a filter', 'Never call Search Console write tools', 'not a page language',
    ],
  },
  {
    path: 'skills/gsc-property-readiness/SKILL.md',
    name: 'gsc-property-readiness',
    requiredTerms: [
      'server.capabilities', 'sites.get', 'sites.list', 'auth_status_basis',
      'provider_auth_live_verified', 'verification_state', 'mcp_site_url_accepted',
      'siteUnverifiedUser', 'at most three pages', 'next_start_row',
      'Never call Search Console write tools', 'Do not silently select a property',
    ],
  },
] as const;

test('Cursor plugin bundles valid evidence-safe workflow skills', () => {
  const seenNames = new Set<string>();

  for (const skill of cursorSkills) {
    const source = readFileSync(resolve(projectRoot, skill.path), 'utf8').replace(/^\uFEFF/, '');
    const frontmatter = source.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n/);
    assert.ok(frontmatter, `${skill.path} must begin with YAML frontmatter`);

    const name = frontmatter[1].match(/^name:\s*(.+)$/m)?.[1]?.trim();
    const description = frontmatter[1].match(/^description:\s*(.+)$/m)?.[1]?.trim();
    assert.equal(name, skill.name, `${skill.path} frontmatter name must match its directory`);
    assert.match(name ?? '', /^[a-z0-9]+(?:-[a-z0-9]+)*$/, `${skill.path} name must be lowercase kebab-case`);
    assert.ok(description && description.length >= 30, `${skill.path} must include a useful description`);
    assert.equal(seenNames.has(name!), false, `Cursor skill name ${name} must be unique`);
    seenNames.add(name!);

    for (const term of skill.requiredTerms) {
      assert.equal(source.includes(term), true, `${skill.path} must preserve the ${term} workflow guardrail`);
    }
  }

  assert.match(
    readmeSource,
    /Cursor plugin[\s\S]*five bundled Agent Skills[\s\S]*gsc-weekly-review[\s\S]*gsc-indexing-triage[\s\S]*gsc-search-opportunities[\s\S]*gsc-visibility-incident[\s\S]*gsc-property-readiness/i,
    'README must make the bundled Cursor workflow skills discoverable',
  );
  assert.match(
    readmeSource,
    /Add to Cursor[\s\S]*installs the MCP connection only/i,
    'README must not imply that the MCP deeplink installs the full Cursor plugin skills',
  );
});
test('property readiness skill provides exact-property and bounded-discovery routes', () => {
  const source = readFileSync(resolve(projectRoot, 'skills/gsc-property-readiness/SKILL.md'), 'utf8');
  const examples = [...source.matchAll(/```json\r?\n([\s\S]*?)\r?\n```/g)].map((match) => JSON.parse(match[1]));
  assert.deepEqual(examples, [
    { site_url: 'https://example.com/de/' },
    { start_row: 0, limit: 100 },
  ]);
  assert.ok(indexSource.includes("'gsc-property-readiness-review'"));
  assert.match(source, /Do not call `sites.list` when the exact identifier is known/);
  assert.match(source, /not proof of live Google access/);
  assert.match(source, /stop before any analysis/);
  assert.match(source, /Do not request or display OAuth tokens/);
  assert.match(source, /--check-config/);
});
test('indexing triage skill routes to registered read-only guided workflows', () => {
  const source = readFileSync(resolve(projectRoot, 'skills/gsc-indexing-triage/SKILL.md'), 'utf8');
  for (const prompt of ['gsc-index-status-triage', 'gsc-index-batch-review',
    'gsc-url-index-visibility-review', 'gsc-sitemap-health-review']) {
    assert.ok(source.includes(`\`${prompt}\``), `indexing skill omits ${prompt}`);
    assert.ok(indexSource.includes(`'${prompt}'`), `indexing skill references missing prompt ${prompt}`);
  }
  for (const boundary of ['not proof of live Google access', 'inspection_result_omitted',
    'never `not_indexed`', 'separately authorized write', 'one ordered result per requested URL']) {
    assert.ok(source.includes(boundary), `indexing skill omits ${boundary}`);
  }
});
test('indexing triage skill cross-checks exact-page visibility with matched finalized evidence', () => {
  const source = readFileSync(resolve(projectRoot, 'skills/gsc-indexing-triage/SKILL.md'), 'utf8');
  const example = source.match(/```json\r?\n([\s\S]*?)\r?\n```/);
  assert.ok(example, 'indexing triage must include a copyable direct Analytics request');
  const args = JSON.parse(example[1]);
  assert.deepEqual(args, {
    site_url: 'sc-domain:example.com',
    start_date: '2026-10-08', end_date: '2026-10-14',
    search_type: 'web', data_state: 'final', aggregation_type: 'auto',
    dimensions: [], row_limit: 1, start_row: 0,
    dimension_filter_groups: [{
      groupType: 'and',
      filters: [
        { dimension: 'page', operator: 'equals', expression: 'https://example.com/de/pricing/' },
        { dimension: 'query', operator: 'equals', expression: 'Technical SEO' },
      ],
      filterLists: [{ dimension: 'country', expressions: ['DEU', 'AUT'] }],
    }],
  });
  assert.match(source, /for the earlier window change only `start_date` to `2026-10-01` and `end_date` to `2026-10-07`/);
  assert.deepEqual(assertShiftWindows({
    earlier: { start: '2026-10-01', end: '2026-10-07' },
    later: { start: args.start_date, end: args.end_date },
  }), { earlierDays: 7, laterDays: 7, equal: true });
  assert.ok(indexSource.includes("'gsc-url-index-visibility-review'"));
  assert.match(source, /both finalized aggregate rows exist and `response_aggregation_type` is `byPage` in both responses/);
  assert.match(source, /Missing aggregate rows are unknown, not measured zero/);
  assert.match(source, /Do not inspect automatically if the analytics evidence is provisional/);
  assert.match(source, /URL Inspection cannot inherit query, country, device or search-surface scope/);
  assert.match(source, /call `urls.inspect` once with the same `site_url` and `inspection_url` equal to the exact page URL/);
});

test('indexing triage skill exposes bounded direct Search-visible page discovery', () => {
  const source = readFileSync(resolve(projectRoot, 'skills/gsc-indexing-triage/SKILL.md'), 'utf8');
  const section = source.split('## Discover Search-visible pages')[1]?.split('\n## ')[0];
  assert.ok(section, 'direct-tool clients need a Search-visible page workflow');
  const example = section.match(/```json\r?\n([\s\S]*?)\r?\n```/);
  assert.ok(example, 'skill must provide copyable discovery arguments');
  assert.deepEqual(JSON.parse(example[1]), {
    site_url: 'sc-domain:example.com',
    start_date: '2026-10-08', end_date: '2026-10-14',
    search_type: 'web', page_contains: '/de/', query: 'Technical SEO',
    countries: ['DEU', 'AUT'], device: 'mobile',
    row_limit: 100, start_row: 0,
  });
  assert.ok(indexSource.includes("'gsc-search-visible-pages-review'"));
  assert.ok(indexSource.includes("'indexing.list_pages'"));
  for (const safeguard of [
    'sites.get', 'preliminary_data_possible', 'next_page_arguments',
    'result_page.next_start_row', 'resolved start_date and end_date',
    'separately authorized', 'not index coverage', 'not measured zero',
    'urls.inspect', 'Never call Search Console write tools',
  ]) {
    assert.ok(section.includes(safeguard), `discovery skill lost safeguard: ${safeguard}`);
  }
});

test('weekly review skill maps exact and plural digest scope into the analytics filter contract', () => {
  const source = readFileSync(resolve(projectRoot, 'skills/gsc-weekly-review/SKILL.md'), 'utf8');
  const example = source.match(/```json\r?\n([\s\S]*?)\r?\n```/);
  assert.ok(example, 'weekly review must include a copyable filter example');
  assert.deepEqual(JSON.parse(example[1]), [{
    groupType: 'and',
    filters: [
      { dimension: 'page', operator: 'equals', expression: 'https://example.com/de/pricing/' },
      { dimension: 'query', operator: 'equals', expression: 'Technical SEO' },
    ],
    filterLists: [
      { dimension: 'country', expressions: ['DEU', 'AUT'] },
      { dimension: 'device', expressions: ['MOBILE', 'DESKTOP'] },
    ],
  }]);
  assert.match(source, /Withhold week-over-week comparisons, mover conclusions and SEO action recommendations, and stop before optional follow-up reads/);
  assert.match(source, /For an exact query, use `analytics.query` with the original query equality and all other filters/);
  assert.match(source, /If the finalized digest answers the question, report it directly/);
});
test('weekly review skill exposes a matched native-brand comparison without broadening the scope', () => {
  const source = readFileSync(resolve(projectRoot, 'skills/gsc-weekly-review/SKILL.md'), 'utf8');
  const section = source.split('## Native branded versus non-branded weekly review')[1]?.split('\n## ')[0];
  assert.ok(section, 'direct-tool clients need a native brand workflow');
  const example = section.match(/```json\r?\n([\s\S]*?)\r?\n```/);
  assert.ok(example, 'direct-tool clients need copyable comparison arguments');
  const args = JSON.parse(example[1]);
  assert.deepEqual(args, {
    site_url: 'sc-domain:example.com',
    start_date_a: '2026-10-08', end_date_a: '2026-10-14',
    start_date_b: '2026-10-01', end_date_b: '2026-10-07',
    dimension: 'brandedClassification', search_type: 'web', data_state: 'final',
    dimension_filter_groups: [{
      groupType: 'and',
      filters: [{ dimension: 'page', operator: 'equals', expression: 'https://example.com/de/pricing/' }],
      filterLists: [
        { dimension: 'country', expressions: ['DEU', 'AUT'] },
        { dimension: 'device', expressions: ['MOBILE', 'DESKTOP'] },
      ],
    }],
  });
  for (const [startDate, endDate] of [[args.start_date_a, args.end_date_a], [args.start_date_b, args.end_date_b]]) {
    assert.doesNotThrow(() => assertSearchAnalyticsQueryCompatible({
      startDate, endDate, type: args.search_type, dataState: args.data_state,
      dimensions: [args.dimension], rowLimit: 10, startRow: 0,
      dimensionFilterGroups: args.dimension_filter_groups,
    }));
  }
  assert.match(section, /gsc-brand-traffic-review/);
  assert.match(section, /Do not run the general digest as well/);
  assert.match(section, /eligible top-level property with sufficient traffic/);
  assert.match(section, /Never add a query filter or substitute a query regex/);
  assert.match(section, /`preliminary_data_possible`[\s\S]*withhold movement and recommendations, and stop further reads/);
  assert.match(section, /`observed_dimension_overlap`[\s\S]*never as measured zero traffic/);
  assert.match(section, /without automatic extra reads or write operations/);
});

test('search opportunity skill provides a schema-valid exact-query multi-segment workflow', () => {
  const source = readFileSync(resolve(projectRoot, 'skills/gsc-search-opportunities/SKILL.md'), 'utf8');
  const example = source.match(/```json\r?\n([\s\S]*?)\r?\n```/);
  assert.ok(example, 'opportunity skill must include a copyable tool example');
  const args = createQuickWinsInputSchema().parse(JSON.parse(example[1]));
  assert.equal(args.query, 'Technical SEO');
  assert.equal(args.query_contains, undefined);
  assert.equal(args.page_contains, '/de/');
  assert.deepEqual(args.countries, ['DEU', 'AUT']);
  assert.deepEqual(args.devices, ['mobile', 'desktop']);
  assert.equal(args.data_state, 'final');
  assert.equal(args.search_type, 'web');
  assert.match(source, /withhold candidate prioritization and action recommendations, and stop before optional follow-up reads/);
  assert.match(source, /omit the tool-only `data_state` and `limit`; MCP prompt list arguments are strings/);
  assert.match(source, /same exact query, section, dates, search surface and lists/);
  assert.match(source, /Do not call Search Console write tools/);
  for (const prompt of ['gsc-quick-win-review', 'gsc-query-overlap-review', 'gsc-content-decay-review']) {
    assert.ok(indexSource.includes(`'${prompt}'`), `Missing prompt: ${prompt}`);
    assert.ok(source.includes(prompt), `Skill must expose ${prompt}`);
  }
});
test('search opportunity skill exposes exact landing-page overlap without discarding competing pages', () => {
  const source = readFileSync(resolve(projectRoot, 'skills/gsc-search-opportunities/SKILL.md'), 'utf8');
  const section = source.split('### Exact landing-page overlap review')[1]?.split('\n### ')[0];
  assert.ok(section, 'skill must expose the existing exact-page overlap workflow');
  const example = section.match(/```json\r?\n([\s\S]*?)\r?\n```/);
  assert.ok(example, 'direct-tool clients need copyable overlap arguments');
  assert.deepEqual(JSON.parse(example[1]), {
    site_url: 'sc-domain:example.com',
    start_date: '2026-10-01', end_date: '2026-10-07', search_type: 'web',
    data_state: 'final', focus_page_url: 'https://example.com/de/Guide/',
    countries: ['DEU', 'AUT'], devices: ['mobile', 'desktop'], limit: 5,
  });
  assert.match(section, /local candidate selector, not a Google-side page filter/);
  assert.match(section, /same impression and observed-share thresholds/);
  assert.match(section, /check `preliminary_data_possible` before prioritizing/i);
  assert.match(section, /no candidate is not proof of no overlap/i);
  assert.match(section, /`pages_truncated`/);
  assert.match(section, /`insights\.query_pages`[\s\S]*omit `focus_page_url`[\s\S]*retain competing URLs/);
  assert.match(source, /Use `focus_page_url` instead of `page_contains` for one exact qualifying landing page/);
});

test('search opportunity skill exposes bounded, matched Search appearance discovery and drilldown', () => {
  const source = readFileSync(resolve(projectRoot, 'skills/gsc-search-opportunities/SKILL.md'), 'utf8');
  const section = source.split('### Search appearance and rich-result visibility')[1]?.split('\n## ')[0];
  assert.ok(section, 'direct-tool clients need a Search appearance workflow');
  const examples = [...section.matchAll(/```json\r?\n([\s\S]*?)\r?\n```/g)];
  assert.equal(examples.length, 2, 'direct-tool clients need native and compatibility arguments');
  const native = JSON.parse(examples[0][1]);
  const args = JSON.parse(examples[1][1]);
  assert.deepEqual(args, {
    site_url: 'sc-domain:example.com',
    start_date: '2026-10-08', end_date: '2026-10-14', search_type: 'web',
    data_state: 'final', dimensions: ['searchAppearance'], aggregation_type: 'auto',
    row_limit: 100, start_row: 0,
    dimension_filter_groups: [{
      groupType: 'and',
      filters: [
        { dimension: 'page', operator: 'equals', expression: 'https://example.com/de/Guide/' },
        { dimension: 'query', operator: 'contains', expression: 'technical SEO' },
      ],
      filterLists: [
        { dimension: 'country', expressions: ['DEU', 'AUT'] },
        { dimension: 'device', expressions: ['MOBILE', 'DESKTOP'] },
      ],
    }],
  });
  assert.deepEqual(native, {
    site_url: args.site_url,
    start_date_a: args.start_date, end_date_a: args.end_date,
    start_date_b: '2026-10-01', end_date_b: '2026-10-07',
    search_type: args.search_type, data_state: args.data_state,
    dimension: 'searchAppearance', sort_by: 'absolute_impression_change',
    observed_only_sample_limit: 3, limit: 100, start_row: 0,
    dimension_filter_groups: args.dimension_filter_groups,
  });
  const request = {
    startDate: args.start_date, endDate: args.end_date, type: args.search_type,
    dataState: args.data_state, dimensions: args.dimensions, aggregationType: args.aggregation_type,
    rowLimit: args.row_limit, startRow: args.start_row, dimensionFilterGroups: args.dimension_filter_groups,
  };
  assert.doesNotThrow(() => assertSearchAnalyticsQueryCompatible(request));
  assert.doesNotThrow(() => assertSearchAnalyticsQueryCompatible({ ...request, startDate: '2026-10-01', endDate: '2026-10-07' }));
  assert.doesNotThrow(() => assertSearchAnalyticsQueryCompatible({
    ...request, dimensions: ['query'], dimensionFilterGroups: [{
      ...request.dimensionFilterGroups[0], filters: [
        ...request.dimensionFilterGroups[0].filters,
        { dimension: 'searchAppearance', operator: 'equals', expression: 'observed-type' },
      ],
    }],
  }));
  assert.match(section, /gsc-search-appearance-review/);
  assert.match(section, /Call `analytics.compare` once/);
  assert.match(section, /`preliminary_data_possible` before drawing conclusions[\s\S]*stop before optional reads/);
  assert.match(section, /`comparisons`[\s\S]*`observed_dimension_overlap.period_a_only_samples`[\s\S]*`period_b_only_samples`[\s\S]*`result_page`/);
  assert.match(section, /unavailable before any Analytics read[\s\S]*Never execute both paths, or fall back after an error, incomplete response, or quota denial/);
  assert.match(section, /change only `start_date` to `2026-10-01` and `end_date` to `2026-10-07`/);
  assert.match(section, /`preliminary_data_possible` after each read[\s\S]*stop before further reads or movement conclusions/);
  assert.match(section, /conflicting concrete `response_aggregation_type` values, do not compare/);
  assert.match(section, /missing counterparts as zero, gains or losses/);
  assert.match(section, /never sum them into property totals/);
  assert.match(section, /at most one additional `analytics.query`[\s\S]*Keep all original filters/);
  assert.match(section, /Skip this drilldown if the original scope already selects both an exact page and exact query/);
  assert.match(section, /no further reads or write operations are authorized/);
});

test('bundled visibility incident skill provides a scoped, quota-bounded timeline example', () => {
  const source = readFileSync(resolve(projectRoot, 'skills/gsc-visibility-incident/SKILL.md'), 'utf8');
  const example = source.match(/```json\r?\n([\s\S]*?)\r?\n```/);
  assert.ok(example, 'incident skill must include a copyable direct tool example');
  const args = JSON.parse(example[1]);
  const plan = planIncidentTimeline(args);
  assert.equal(args.data_state, 'final');
  assert.equal(plan.window_selection, 'explicit');
  assert.deepEqual(assertShiftWindows({
    earlier: { start: plan.baseline.start_date, end: plan.baseline.end_date },
    later: { start: plan.incident.start_date, end: plan.incident.end_date },
  }), { earlierDays: 7, laterDays: 7, equal: true });
  assert.equal(plan.search_analytics_request_budget, 2);
  assert.ok(plan.control_query);
  assert.equal(plan.aggregate_query, undefined);
  assert.deepEqual(plan.daily_query.dimensionFilterGroups, [{
    groupType: 'and',
    filters: [{ dimension: 'page', operator: 'contains', expression: '/de/' }],
    filterLists: [{ dimension: 'country', expressions: ['DEU', 'AUT'] }],
  }]);
  for (const prompt of ['gsc-visibility-incident-review', 'gsc-daily-onset-review']) {
    assert.ok(indexSource.includes(`'${prompt}'`), `Missing prompt: ${prompt}`);
    assert.ok(source.includes(prompt), `Skill must expose ${prompt}`);
  }
});

test('visibility incident playbook links supported prompts and preserves read-only evidence boundaries', () => {
  assert.match(readmeSource, /\[read-only visibility incident playbook\]\(docs\/visibility-incident-investigation\.md\)/);

  const documentedPrompts = [...visibilityIncidentSource.matchAll(/`(gsc-[a-z-]+)`/g)]
    .map((match) => match[1]);
  assert.ok(documentedPrompts.length >= 6, 'playbook must expose a useful set of existing workflows');
  for (const prompt of new Set(documentedPrompts)) {
    assert.ok(indexSource.includes(`'${prompt}'`), `playbook references an unknown prompt: ${prompt}`);
  }

  for (const guardrail of [
    'Missing days are **unknown, not zero**',
    'same property, surface and Google-side filters',
    'Do not call `indexing.request`, `indexing.remove`',
    'normal quotas',
  ]) {
    assert.ok(visibilityIncidentSource.includes(guardrail), `incident playbook lost guardrail: ${guardrail}`);
  }
});
test('incident playbook examples retain exact reporting scope, windows and bounded request budgets', () => {
  const examples = [...visibilityIncidentSource.matchAll(/```json\s*([\s\S]*?)```/g)];
  assert.equal(examples.length, 2);
  const timeline = JSON.parse(examples[0][1]);
  const shift = JSON.parse(examples[1][1]);
  for (const tool of ['diagnostics.incident_timeline', 'diagnostics.query_page_shift']) {
    assert.ok(visibilityIncidentSource.includes(`\`${tool}\``));
    assert.ok(indexSource.includes(`'${tool}'`));
  }
  const plan = planIncidentTimeline(timeline);
  assert.equal(plan.window_selection, 'explicit');
  assert.equal(plan.search_analytics_request_budget, 2);
  assert.ok(plan.control_query);
  assert.equal(plan.aggregate_query, undefined);
  assert.equal(shift.site_url, timeline.site_url);
  assert.equal(shift.search_type, timeline.search_type);
  assert.equal(shift.data_state, 'final');
  assert.equal(timeline.data_state, shift.data_state);
  const windows = {
    earlier: { start: shift.earlier_start, end: shift.earlier_end },
    later: { start: shift.later_start, end: shift.later_end },
  };
  assert.deepEqual(plan.baseline, { start_date: windows.earlier.start, end_date: windows.earlier.end });
  assert.deepEqual(plan.incident, { start_date: windows.later.start, end_date: windows.later.end });
  assert.deepEqual(assertShiftWindows(windows), { earlierDays: 7, laterDays: 7, equal: true });
  assert.deepEqual(plan.daily_query.dimensionFilterGroups, [{
    groupType: 'and',
    filters: [
      { dimension: 'page', operator: 'contains', expression: shift.page_contains },
      { dimension: 'device', operator: 'equals', expression: shift.device.toUpperCase() },
    ],
    filterLists: [{ dimension: 'country', expressions: shift.countries }],
  }]);
  assert.equal(shiftRequestBudget(shift.include_query_page, shift.source_pages), 4);
  for (const safeguard of ['all_days_reported_and_final', 'partial_observed', 'insufficient_observations',
    'preliminary_data_possible', 'Never sum query, page and query-page samples', 'Never drop a filter']) {
    assert.ok(visibilityIncidentSource.includes(safeguard), `incident playbook lost safeguard: ${safeguard}`);
  }
});

test('agency reporting walkthrough uses existing read-only tools and keeps client data in review', () => {
  assert.match(readmeSource, /\[Copy a read-only weekly client-brief workflow\]\(docs\/agency-weekly-report-example\.md\)/);
  for (const toolName of ['server.capabilities', 'sites.list', 'reports.weekly_digest', 'analytics.query']) {
    assert.ok(indexSource.includes(`'${toolName}'`), `agency walkthrough references missing tool: ${toolName}`);
    assert.ok(agencyWorkflowSource.includes(`\`${toolName}\``) || agencyWorkflowSource.includes(toolName),
      `agency walkthrough omits ${toolName}`);
  }
  for (const guardrail of [
    'GSC_ACCESS_MODE=readonly', 'exact', 'Pacific Time', 'missing rows',
    'human review', 'Do not email, share, publish', 'same', 'normal',
  ]) {
    assert.ok(agencyWorkflowSource.includes(guardrail), `agency walkthrough lost safeguard: ${guardrail}`);
  }
  assert.ok(!agencyWorkflowSource.includes('sample clicks:'),
    'agency walkthrough must not fabricate an observed client metric');
});
test('package release versions remain aligned across machine-readable metadata', () => {
  const expectedVersion = packageJson.version;

  assert.equal(manifestJson.version, expectedVersion, 'manifest.json version must match package.json');
  assert.equal(claudePlugin.version, expectedVersion, 'Claude plugin version must match package.json');
  assert.equal(cursorPlugin.version, expectedVersion, 'Cursor plugin version must match package.json');
  assert.equal(copilotPlugin.version, expectedVersion, 'Copilot plugin version must match package.json');
  assert.equal(geminiExtension.version, expectedVersion, 'Gemini extension version must match package.json');
});

test('Gemini CLI extension bundles the verified MCP endpoint and workflow skills', () => {
  assert.equal(geminiExtension.name, 'mcp-gsc');
  assert.equal(
    geminiExtension.mcpServers?.gsc?.type,
    'http',
    'Gemini extension must use Streamable HTTP for the local launcher',
  );
  assert.equal(
    geminiExtension.mcpServers?.gsc?.url,
    'http://127.0.0.1:8080/mcp',
    'Gemini extension must reuse the verified loopback launcher endpoint',
  );
  assert.match(
    readmeSource,
    /gemini extensions install https:\/\/github\.com\/AKzar1el\/mcp-gsc[\s\S]*Gemini CLI extension[\s\S]*same five Agent Skills[\s\S]*gsc-weekly-review[\s\S]*gsc-indexing-triage[\s\S]*gsc-search-opportunities[\s\S]*gsc-visibility-incident[\s\S]*gsc-property-readiness/i,
    'README must document Gemini extension installation plus bundled workflow skills',
  );
  assert.match(
    readmeSource,
    /Gemini CLI extension[\s\S]*does not start or deploy mcp-gsc for you/i,
    'README must preserve the local-launcher boundary for Gemini users',
  );
});

test('GitHub Copilot plugin bundles the existing MCP config and workflow skills', () => {
  assert.equal(copilotPlugin.name, 'mcp-gsc');
  assert.equal(
    copilotPlugin.mcpServers,
    '.mcp.json',
    'Copilot plugin must reuse the verified local loopback MCP configuration',
  );
  assert.deepEqual(
    copilotPlugin.skills,
    ['skills/'],
    'Copilot plugin must load the canonical bundled workflow-skill directory',
  );
  assert.match(
    readmeSource,
    /copilot plugin marketplace add AKzar1el\/mcp-gsc[\s\S]*copilot plugin install mcp-gsc@digestseo[\s\S]*direct repository install[\s\S]*copilot plugin install AKzar1el\/mcp-gsc[\s\S]*same five Agent Skills[\s\S]*local loopback MCP configuration/i,
    'README must document marketplace and direct Copilot install paths plus bundled components',
  );
  assert.match(
    readmeSource,
    /Copilot plugin[\s\S]*does not start or deploy mcp-gsc for you/i,
    'README must preserve the local-launcher boundary for Copilot users',
  );
});

test('GitHub Copilot marketplace exposes the canonical plugin from this repository', () => {
  assert.equal(copilotMarketplace.name, 'digestseo');
  assert.equal(copilotMarketplace.owner?.name, 'DigestSEO');
  assert.equal(copilotMarketplace.plugins.length, 1, 'marketplace should expose exactly the mcp-gsc plugin');

  const marketplacePlugin = copilotMarketplace.plugins[0];
  assert.equal(marketplacePlugin.name, copilotPlugin.name);
  assert.equal(marketplacePlugin.version, copilotPlugin.version);
  assert.equal(marketplacePlugin.description, copilotPlugin.description);
  assert.equal(marketplacePlugin.source, '.', 'marketplace plugin source must remain the repository root');
  assert.deepEqual(marketplacePlugin.author, copilotPlugin.author);
  assert.equal(marketplacePlugin.homepage, copilotPlugin.homepage);
  assert.equal(marketplacePlugin.repository, copilotPlugin.repository);
  assert.equal(marketplacePlugin.license, copilotPlugin.license);
  assert.deepEqual(marketplacePlugin.keywords, copilotPlugin.keywords);
});

test('published Node requirement covers the strictest bundled runtime dependency', () => {
  const wranglerPackage = packageLockJson.packages['node_modules/wrangler'];
  const agentsPackage = packageLockJson.packages['node_modules/agents'];
  const babelDecoratorsPackage = packageLockJson.packages['node_modules/@babel/plugin-proposal-decorators'];

  assert.ok(wranglerPackage, 'package-lock.json must include the direct Wrangler runtime dependency');
  assert.ok(agentsPackage, 'package-lock.json must include the direct Agents runtime dependency');
  assert.ok(
    agentsPackage.dependencies?.['@babel/plugin-proposal-decorators'],
    'Agents runtime must keep its Babel decorators dependency represented in the lockfile',
  );
  assert.ok(
    babelDecoratorsPackage,
    'package-lock.json must include the Babel decorators runtime dependency',
  );
  assert.equal(
    packageJson.engines?.node,
    babelDecoratorsPackage.engines?.node,
    'package engines.node must not advertise versions rejected by bundled runtime dependencies',
  );
  assert.equal(wranglerPackage.engines?.node, '>=22.12.0');
  assert.equal(packageLockJson.packages['node_modules/miniflare'].engines?.node, '>=22.12.0');
  assert.match(
    setupSource,
    /Node\.js 22\.18\+ within the 22\.x line, or Node\.js 24\.11\+ with npm/,
    'SETUP must document the supported Node ranges',
  );
  assert.match(
    llmsInstallSource,
    /Node\.js 22\.18\+ within the 22\.x line, or Node\.js 24\.11\+ with npm/,
    'llms-install.md must document the supported Node ranges',
  );
});

test('protected CI covers both advertised minimum Node runtime floors', () => {
  assert.equal(
    packageJson.engines?.node,
    '^22.18.0 || >=24.11.0',
    'update CI floor coverage when the public Node support contract changes',
  );
  assert.match(
    ciWorkflowSource,
    /node-version:\s*\[22\.18\.0, 24\.11\.0\]/,
    'CI must exercise both advertised minimum supported Node runtime floors',
  );
  assert.match(
    ciWorkflowSource,
    /node-version:\s*\$\{\{ matrix\.node-version \}\}/,
    'setup-node must consume the Node support-floor matrix',
  );
});

test('CI Node matrix runs the complete offline package test command', () => {
  const matrixJob = /(?:^|\n)  test:\r?\n([\s\S]*?)(?=\n  \S|$)/.exec(ciWorkflowSource)?.[1];
  assert.ok(matrixJob, 'CI must retain the Node matrix test job');
  assert.match(matrixJob, /^\s*- run: npm test\s*$/m,
    'CI must run the same full offline suite as local and prepublish checks');
  assert.doesNotMatch(matrixJob, /^\s*- run: npm run test:smoke\s*$/m,
    'live deployment tests must remain separate from credential-free CI');
});

test('registry package identity remains aligned', () => {
  assert.equal(
    serverJson.name,
    packageJson.mcpName,
    'server.json name must match package.json mcpName',
  );

  const npmPackage = serverJson.packages.find(
    (entry: { registryType?: string; identifier?: string }) =>
      entry.registryType === 'npm' && entry.identifier === packageJson.name,
  );

  assert.ok(npmPackage, 'server.json must publish the package.json npm package');
  assert.equal(
    npmPackage.version,
    packageJson.version,
    'server.json npm package version must match package.json',
  );
  assert.equal(
    npmPackage.runtimeHint,
    'npx',
    'server.json npm package must identify the npx launcher runtime',
  );
  assert.deepEqual(
    npmPackage.transport,
    { type: 'streamable-http', url: 'http://127.0.0.1:{PORT}/mcp' },
    'server.json npm transport must match the launcher\'s local HTTP behavior',
  );

  const environmentVariables = new Map(
    npmPackage.environmentVariables.map((entry: { name: string }) => [entry.name, entry]),
  );
  assert.equal(environmentVariables.get('PORT')?.default, '8080');
  assert.equal(
    environmentVariables.get('GSC_ACCESS_MODE')?.default,
    'readonly',
    'Registry metadata must advertise least-privilege readonly; the legacy implicit launcher fallback remains readwrite',
  );
  assert.equal(environmentVariables.get('GSC_ACCESS_MODE')?.isSecret, false);
  assert.equal(
    WRITE_TOOL_NAMES.length,
    6,
    'update install and Registry write-tool counts when the canonical write-tool catalog changes',
  );
  assert.match(
    environmentVariables.get('GSC_ACCESS_MODE')?.description ?? '',
    /readwrite for the six mutation tools/i,
    'server.json access-mode guidance must match the canonical write-tool count',
  );
  assert.match(
    llmsInstallSource,
    /`"GSC_ACCESS_MODE": "readwrite"` only when the user explicitly needs the six mutation tools/i,
    'llms-install access-mode guidance must match the canonical write-tool count',
  );
  assert.equal(environmentVariables.get('MCP_GSC_STATE_DIR')?.isRequired, false);
  assert.equal(environmentVariables.get('MCP_GSC_STATE_DIR')?.isSecret, false);
  assert.equal(environmentVariables.get('GOOGLE_CLIENT_ID')?.isRequired, true);
  assert.equal(environmentVariables.get('GOOGLE_CLIENT_SECRET')?.isSecret, true);
  assert.equal(environmentVariables.get('TOKEN_ENCRYPTION_KEY')?.isSecret, true);

  assert.match(
    npmLauncherSource,
    /const port = process\.env\.PORT\?\.trim\(\) \|\| '8080'/,
    'npm launcher default port must stay aligned with Registry metadata',
  );
  assert.match(
    npmLauncherSource,
    /'--port',\s*port/,
    'npm launcher must continue serving an HTTP port rather than pretending to be stdio',
  );
  assert.match(
    npmLauncherSource,
    /fileURLToPath\(\s*new URL\('\.\.\/wrangler\.example\.jsonc', import\.meta\.url\),\s*\)/,
    'npm launcher must resolve its bundled Wrangler config from the installed package, not the caller cwd',
  );
  assert.doesNotMatch(
    npmLauncherSource,
    /'--config',\s*'wrangler\.example\.jsonc'/,
    'npm launcher must not pass a caller-cwd-relative Wrangler config path',
  );
  assert.match(
    npmLauncherSource,
    /process\.env\.MCP_GSC_STATE_DIR[\s\S]*resolve\(homedir\(\), '\.mcp-gsc', 'state'\)/,
    'npm launcher must keep local binding state outside the versioned npm package cache while allowing an override',
  );
  assert.match(
    npmLauncherSource,
    /'--persist-to',\s*stateDir/,
    'npm launcher must give Wrangler an explicit stable local persistence path',
  );
  assert.match(
    npmLauncherSource,
    /Local state directory: \$\{stateDir\}/,
    'npm launcher must print the effective local state directory for troubleshooting',
  );
  assert.match(
    npmLauncherSource,
    /const bindIp = process\.env\.MCP_GSC_BIND_IP\?\.trim\(\) \|\| '127\.0\.0\.1'/,
    'npm launcher must preserve the secure loopback default even when Docker opts into container binding',
  );
  assert.doesNotMatch(
    npmLauncherSource,
    /'--ip',\s*'0\.0\.0\.0'/,
    'npm launcher must not expose its local MCP endpoint on every network interface',
  );
  assert.match(
    npmLauncherSource,
    /const googleRedirectUri = `\$\{localBaseUrl\}\/google\/callback`/,
    'npm launcher must derive the Google callback from the same loopback base URL as the MCP endpoint',
  );
  assert.match(
    npmLauncherSource,
    /Google OAuth redirect URI: \$\{googleRedirectUri\}/,
    'npm launcher must print the exact Google OAuth redirect URI users need to authorize',
  );
  assert.match(
    npmLauncherSource,
    /'GSC_ACCESS_MODE'/,
    'npm launcher must forward the access-mode binding into the local Worker',
  );
  assert.match(
    npmLauncherSource,
    /const requiredEnvironmentVariables = \[\s*'GOOGLE_CLIENT_ID',\s*'GOOGLE_CLIENT_SECRET',\s*'TOKEN_ENCRYPTION_KEY',\s*\]/,
    'npm launcher must declare every required local OAuth/token-encryption environment variable',
  );
  assert.match(
    npmLauncherSource,
    /requiredEnvironmentVariables\.filter\(\s*\(name\) => !process\.env\[name\]\?\.trim\(\),\s*\)/,
    'npm launcher must reject missing or blank required environment variables',
  );
  assert.match(
    npmLauncherSource,
    /Missing required environment variables: \$\{missingRequiredEnvironmentVariables\.join\(', '\)\}[\s\S]*process\.exit\(1\)/,
    'npm launcher must fail before starting Wrangler and report only which required variables are missing',
  );
  assert.ok(
    npmLauncherSource.indexOf('missingRequiredEnvironmentVariables.length > 0')
      < npmLauncherSource.indexOf('const child = spawn('),
    'npm launcher required-environment preflight must run before the Wrangler child starts',
  );
  assert.doesNotMatch(
    npmLauncherSource,
    /process\.kill\(process\.pid,\s*signal\)/,
    'npm launcher must not re-signal itself while its SIGINT/SIGTERM listeners are still installed',
  );
  assert.match(
    npmLauncherSource,
    /constants\.signals\[signal\][\s\S]*128 \+ signalNumber/,
    'npm launcher must translate child signal termination into the conventional process exit code',
  );
  const forwardedVariables = npmLauncherSource.match(
    /const forwardedVariables = \[([\s\S]*?)\];/,
  );
  assert.ok(forwardedVariables, 'npm launcher must declare its explicit Wrangler --var allowlist');
  assert.doesNotMatch(
    forwardedVariables[1],
    /GOOGLE_CLIENT_SECRET|TOKEN_ENCRYPTION_KEY/,
    'npm launcher must never serialize secret values into Wrangler command-line --var arguments',
  );
  assert.match(
    wranglerExampleSource,
    /"secrets"\s*:\s*\{\s*"required"\s*:\s*\[\s*"GOOGLE_CLIENT_SECRET"\s*,\s*"TOKEN_ENCRYPTION_KEY"\s*\]/,
    'Wrangler config must load the npm launcher secrets from process.env via secrets.required',
  );
  assert.match(
    readmeSource,
    /GSC_ACCESS_MODE=readonly npx -y @digestseo\/mcp-gsc/,
    'README quickstart must use least-privilege read-only mode',
  );
  assert.match(
    readmeSource,
    /implicit fallback[\s\S]*`GSC_ACCESS_MODE=readwrite`/i,
    'README must explain the backward-compatible readwrite fallback',
  );
  assert.match(
    readmeSource,
    /~\/\.mcp-gsc\/state[\s\S]*MCP_GSC_STATE_DIR/,
    'README npm onboarding must document durable local launcher state and its override',
  );
  assert.match(
    readmeSource,
    /http:\/\/127\.0\.0\.1:8080\/google\/callback/,
    'README npm onboarding must name the launcher default Google OAuth callback',
  );
  assert.match(
    setupSource,
    /http:\/\/127\.0\.0\.1:8080\/google\/callback/,
    'SETUP must document the npm launcher default Google OAuth callback',
  );
  assert.match(
    setupSource,
    /If you set `PORT`, replace `8080` with that exact port/,
    'SETUP must explain how a custom launcher port changes the OAuth callback',
  );
  assert.match(
    setupSource,
    /~\/\.mcp-gsc\/state[\s\S]*MCP_GSC_STATE_DIR/,
    'SETUP must document the npm launcher local-state path and override',
  );
  assert.match(
    readmeSource,
    /exits before starting Wrangler[\s\S]*missing or blank/i,
    'README npm onboarding must explain the required-environment preflight',
  );
});

test('registry advertises only currently aligned install paths', () => {
  const registryDocument = serverJson as typeof serverJson & {
    remotes?: Array<{ url: string }>;
  };

  assert.deepEqual(
    registryDocument.remotes ?? [],
    [],
    'server.json must not advertise the hosted remote while its deployed tool contract lags the published package',
  );
});

test('package-only quick-connect surfaces do not route users to the stale hosted remote', () => {
  const staleHostedRemote = 'https://mcp-gsc.digestseo.com/mcp';
  const loopbackRemote = 'http://127.0.0.1:8080/mcp';

  for (const [label, source] of [
    ['README.md', readmeSource],
    ['.mcp.json', rootMcpConfig],
    ['mcp.json', cursorMcpConfig],
    ['docs/windsurf.md', windsurfSource],
  ] as const) {
    assert.equal(
      source.includes(staleHostedRemote),
      false,
      `${label} must not advertise the hosted remote while the deployed tool contract lags the package`,
    );
    assert.equal(
      source.includes(loopbackRemote),
      true,
      `${label} must route the current quick-connect path through the verified npm launcher`,
    );
  }
});

test('one-click client links resolve to the verified loopback launcher', () => {
  const loopbackRemote = 'http://127.0.0.1:8080/mcp';
  const cursorLink = readmeSource.match(/\]\((https:\/\/cursor\.com\/en\/install-mcp\?[^)]+)\)/)?.[1];
  const kiroLink = readmeSource.match(/\]\((https:\/\/kiro\.dev\/launch\/mcp\/add\?[^)]+)\)/)?.[1];

  assert.ok(cursorLink, 'README must include the Cursor install link');
  assert.ok(kiroLink, 'README must include the Kiro install link');

  const cursorConfig = new URL(cursorLink).searchParams.get('config');
  const kiroConfig = new URL(kiroLink).searchParams.get('config');
  assert.ok(cursorConfig, 'Cursor install link must include a config payload');
  assert.ok(kiroConfig, 'Kiro install link must include a config payload');

  assert.equal(JSON.parse(Buffer.from(cursorConfig, 'base64').toString('utf8')).url, loopbackRemote);
  assert.equal(JSON.parse(kiroConfig).url, loopbackRemote);
});

test('published tool catalogs remain aligned', () => {
  const serverToolNames = sortedToolNames(serverJson, 'server.json');

  assert.deepEqual(
    sortedToolNames(manifestJson, 'manifest.json'),
    serverToolNames,
    'manifest.json tools must match server.json tools',
  );
  assert.match(
    llmsInstallSource,
    new RegExp(`with ${serverToolNames.length} tools in the default read-write mode`),
    'llms-install.md must describe the current default tool count',
  );
});

test('server.capabilities distinguishes stored credentials from live Google authorization', () => {
  const manifestTool = manifestJson.tools.find(
    (entry: { name: string }) => entry.name === 'server.capabilities',
  );
  assert.ok(manifestTool, 'manifest.json must describe server.capabilities');
  assert.match(
    manifestTool.description,
    /stored refresh credential[\s\S]*not a live Google authorization check/i,
    'manifest.json must not claim stored credentials prove current provider authorization',
  );
  assert.doesNotMatch(
    manifestTool.description,
    /currently authenticated/i,
    'manifest.json must not describe the local credential check as live authentication',
  );

  assert.match(
    indexSource,
    /auth_status_basis:[\s\S]*provider_auth_live_verified: false as const[\s\S]*auth_note:/,
    'runtime output must make the local auth-status basis and lack of live verification machine-readable',
  );
  assert.match(
    indexSource,
    /Refresh tokens can expire or be revoked; a Google tool call may still require reconnection/,
    'runtime guidance must preserve the provider-revocation boundary',
  );
  assert.match(
    readmeSource,
    /server\.capabilities[\s\S]*stored refresh credential[\s\S]*provider_auth_live_verified: false[\s\S]*expired or was revoked/i,
    'README must explain that connected is stored-credential state rather than a live Google check',
  );
});

test('sites.add metadata preserves the property-add versus ownership-verification boundary', () => {
  assert.match(
    indexSource,
    /Sites\.add only adds the property to the user's Search Console site set; it does not verify ownership/,
    'server runtime must distinguish property addition from ownership verification',
  );
  assert.match(
    readmeSource,
    /ownership_verification_performed: false[\s\S]*separate Google Site Verification\/Search Console workflow/,
    'README must document the sites.add verification boundary',
  );
});

test('sites.delete metadata preserves the account-site-set boundary', () => {
  assert.match(
    indexSource,
    /Sites\.delete method removes the property from the connected user's Search Console site set/,
    'server runtime must describe the provider operation as account-scoped site-set removal',
  );
  assert.match(
    readmeSource,
    /sites\.delete[\s\S]*removes the property from that account's Search Console site set; it does not delete the website itself/i,
    'README must not imply that sites.delete deletes the website itself',
  );
});

test('Indexing API metadata preserves eligibility, current quota guidance, and spam boundaries', () => {
  for (const [label, metadata] of [
    ['server.json', serverJson],
    ['manifest.json', manifestJson],
  ] as const) {
    const tool = metadata.tools.find(
      (entry: { name: string }) => entry.name === 'indexing.request',
    );
    assert.ok(tool, label + ' must describe indexing.request');
    assert.match(tool.description, /JobPosting or livestream/i);
    assert.match(tool.description, /not a general webpage submission tool/i);
    assert.match(tool.description, /200 publish requests\/day\/project/i);
    assert.match(tool.description, /spam policies/i);
    assert.doesNotMatch(tool.description, /ongoing usage requires approval|onboarding\/testing/i);
  }

  assert.match(
    indexSource,
    /provider_default_publish_requests_per_day: z\.literal\(200\)[\s\S]*provider_default_quota_for_testing_only: z\.literal\(false\)[\s\S]*provider_usage_approval_required: z\.literal\(false\)[\s\S]*provider_spam_detection_applies:/,
    'runtime structured output must reflect the current documented provider quota',
  );
  assert.match(indexSource, /provider_default_publish_requests_per_day: 200 as const/);
  assert.match(indexSource, /provider_usage_approval_required: false as const/);
  assert.match(indexSource, /October 16, 2026 update removed the previous quota-approval request form/);
  assert.match(
    readmeSource,
    /default 200 publish requests\/day\/project[\s\S]*spam detection[\s\S]*revoke access/i,
    'README must preserve provider quota and spam-enforcement boundaries',
  );
  assert.match(
    setupSource,
    /default \*\*200 publish requests\/day\/project\*\*[\s\S]*spam detection[\s\S]*revoked access/i,
    'SETUP must preserve provider quotas and restrictions',
  );
  assert.doesNotMatch(setupSource, /ongoing usage\/resource provisioning requires additional Google approval/i);
});

test('Search Analytics metadata preserves provider-level non-exhaustiveness', () => {
  for (const [label, metadata] of [
    ['server.json', serverJson],
    ['manifest.json', manifestJson],
  ] as const) {
    const tool = metadata.tools.find(
      (entry: { name: string }) => entry.name === 'analytics.query',
    );
    assert.ok(tool, `${label} must describe analytics.query`);
    assert.match(
      tool.description,
      /top rows/i,
      `${label} must state Google's top-row limitation`,
    );
    assert.match(
      tool.description,
      /does not guarantee every data row/i,
      `${label} must reject exhaustive-result semantics`,
    );
  }

  assert.match(
    indexSource,
    /provider_exhaustiveness_guaranteed/,
    'runtime structured output must expose provider-level exhaustiveness semantics',
  );
  assert.match(
    indexSource,
    /Local pagination fields describe what this server fetched or bounded; they do not prove provider-level exhaustiveness/,
    'runtime pagination metadata must distinguish local completeness from provider completeness',
  );
  assert.match(
    readmeSource,
    /exhausting local pagination is not proof that the provider dataset is exhaustive/i,
    'README must preserve the provider-level limitation for users',
  );
});

test('Search Analytics date inputs preserve the provider Pacific Time calendar contract', () => {
  assert.match(
    indexSource,
    /searchConsoleDateDescription\(/,
    'runtime date inputs must use the shared Search Console date description',
  );
  assert.match(
    quickWinsSource,
    /searchConsoleDateDescription\(/,
    'quick-win date inputs must use the shared Search Console date description',
  );
  assert.doesNotMatch(
    indexSource,
    /SEARCH_CONSOLE_DATE_SCHEMA(?:\.optional\(\))?\.describe\(['"`]/,
    'runtime Search Console date descriptions must not bypass the shared Pacific Time note',
  );
  assert.doesNotMatch(
    quickWinsSource,
    /SEARCH_CONSOLE_DATE_SCHEMA(?:\.optional\(\))?\.describe\(['"`]/,
    'quick-win Search Console date descriptions must not bypass the shared Pacific Time note',
  );
  assert.match(
    readmeSource,
    /Search Analytics calendar dates[\s\S]*Pacific Time calendar[\s\S]*America\/Los_Angeles/i,
    'README must tell users which calendar timezone Search Analytics dates use',
  );
});

test('Search Analytics metadata does not fabricate dedicated Generative AI API support', () => {
  const manifestTool = manifestJson.tools.find(
    (entry: { name: string }) => entry.name === 'analytics.query',
  );
  assert.ok(manifestTool, 'manifest.json must describe analytics.query');
  assert.match(
    manifestTool.description,
    /does not expose dedicated Generative AI or web multimodal performance-report selectors/i,
    'manifest.json must preserve the current documented API boundary',
  );

  assert.match(
    indexSource,
    /generative_ai_report_isolatable/,
    'runtime structured output must expose the Generative AI isolation boundary',
  );
  assert.match(
    indexSource,
    /Do not infer isolated Generative AI metrics from analytics\.query or guess a searchAppearance identifier/,
    'runtime guidance must reject guessed Generative AI selectors',
  );
  assert.match(
    readmeSource,
    /use the Search Console UI for the dedicated Generative AI report until Google documents API access/i,
    'README must route dedicated Generative AI reporting to the supported surface',
  );
});

test('Search Analytics exposes documented webMultimodal selector without inventing multimodal type', () => {
  assert.match(
    indexSource,
    /multimodal_report_isolatable: true/,
    'runtime structured output must truthfully advertise native web multimodal selection',
  );
  assert.match(
    indexSource,
    /search_type='webMultimodal'/,
    'runtime guidance must use the exact documented Google API type',
  );
  assert.match(
    indexSource,
    /\.enum\(\['web', 'image', 'video', 'news', 'discover', 'googleNews', 'webMultimodal'\]\)/,
    'both generic Search Analytics tools must accept webMultimodal',
  );
  assert.match(
    readmeSource,
    /search_type: "webMultimodal"/,
    'README must document usable native multimodal reporting',
  );
  assert.match(
    indexSource,
    /Do not pass search_type='multimodal' or guess a searchAppearance identifier/,
    'runtime guidance must reject invented multimodal selectors',
  );
  assert.doesNotMatch(
    indexSource,
    /\.enum\(\[[^\]]*['"]multimodal['"]/,
    'runtime input schema must not add an undocumented multimodal search type',
  );
});

test('period comparison guidance does not turn one-sided Search Analytics absence into zero', () => {
  assert.match(
    indexSource,
    /common_returned_rows_only/,
    'runtime output must expose the common-returned-row comparison scope',
  );
  assert.match(
    indexSource,
    /A key missing from one Search Analytics response is not treated as zero because Google does not guarantee every data row/,
    'runtime output must explain why one-sided row absence is not zero',
  );
  assert.match(
    readmeSource,
    /content-decay results compare only pages returned in both periods and do not turn one-sided row absence into zero traffic/i,
    'README must preserve content-decay common-row semantics',
  );
  assert.match(
    readmeSource,
    /analytics\.compare` compares only dimension keys returned in both period responses/i,
    'README must preserve period-comparison common-row semantics',
  );
});

test('native brand classification is discoverable without equating regex to Google classification', () => {
  assert.match(
    indexSource,
    /query regex[\s\S]*manual brand\/non-brand approximation/i,
    'analytics.query must describe query-regex segmentation as manual',
  );
  assert.match(
    indexSource,
    /group by brandedClassification or filter it with equals BRANDED[\s\S]*NON_BRANDED/,
    'runtime guidance must expose Google-native brand classification',
  );
  assert.match(
    indexSource,
    /query regex is a manual brand\/non-brand approximation; native brandedClassification/,
    'analytics.compare must distinguish native classification from manual patterns',
  );
  assert.match(
    readmeSource,
    /Query regexes are a manual approximation only/i,
    'README must preserve manual regex caveat',
  );
  assert.match(
    readmeSource,
    /brandedClassification[\s\S]*eligible top-level/i,
    'README must document the native classifier eligibility boundary',
  );
});

test('Search Analytics page discovery is not presented as index coverage', () => {
  for (const [label, metadata] of [
    ['server.json', serverJson],
    ['manifest.json', manifestJson],
  ] as const) {
    const tool = metadata.tools.find(
      (entry: { name: string }) => entry.name === 'indexing.list_pages',
    );
    assert.ok(tool, `${label} must describe indexing.list_pages`);
    assert.match(
      tool.description,
      /performance data/i,
      `${label} must identify Search Analytics page rows as performance data`,
    );
    assert.match(
      tool.description,
      /not an index-coverage inventory/i,
      `${label} must reject index-inventory semantics`,
    );
    assert.doesNotMatch(
      tool.description,
      /proxy for indexed pages/i,
      `${label} must not call Search Analytics rows an indexed-page proxy`,
    );
  }

  assert.doesNotMatch(
    indexSource,
    /title: 'List Indexed Pages'/,
    'runtime title must not claim Search Analytics rows are indexed pages',
  );
  assert.match(
    indexSource,
    /title: 'List Search-Visible Pages'/,
    'runtime title must describe the observable Search Analytics signal',
  );
  assert.match(
    indexSource,
    /Absence does not mean a URL is unindexed/,
    'runtime result must warn that missing Search Analytics rows are not proof of non-indexing',
  );
  assert.match(
    readmeSource,
    /performance data, not index coverage/i,
    'README must preserve the distinction for users',
  );
});

test('URL Inspection metadata preserves indexed-version-only semantics', () => {
  for (const [label, metadata] of [
    ['server.json', serverJson],
    ['manifest.json', manifestJson],
  ] as const) {
    for (const toolName of ['urls.inspect', 'urls.inspect_many']) {
      const tool = metadata.tools.find(
        (entry: { name: string }) => entry.name === toolName,
      );
      assert.ok(tool, `${label} must describe ${toolName}`);
      assert.match(
        tool.description,
        /indexed version/i,
        `${label} must identify URL Inspection as indexed-version evidence`,
      );
      assert.match(
        tool.description,
        /not a live URL test|does not run live URL tests/i,
        `${label} must reject live-test semantics`,
      );
    }
  }

  assert.match(
    indexSource,
    /does not test the live URL or prove current live-page indexability/,
    'runtime tool description must preserve the indexed-version limitation',
  );
  assert.match(
    indexSource,
    /mobile-usability result is deprecated/,
    'runtime tool description must mark the deprecated mobile-usability result',
  );
  assert.match(
    indexSource,
    /Google's URL Inspection API reports the version currently known in Google's index/,
    'runtime structured output must carry the indexed-version limitation at result time',
  );
  assert.match(
    readmeSource,
    /not a live URL test/i,
    'README must preserve the indexed-version-only limitation for users',
  );

  assert.equal(
    (indexSource.match(/language_code: URL_INSPECTION_LANGUAGE_CODE_SCHEMA/g) ?? []).length,
    5,
    'Both URL Inspection tools and all three guided inspection prompts must share the provider-valid language-code schema',
  );
  const registrations = indexSource.split(/this\.server\.register(?:Tool|Prompt)\(/);
  for (const name of ['urls.inspect', 'urls.inspect_many', 'gsc-index-status-triage', 'gsc-index-batch-review', 'gsc-url-index-visibility-review']) {
    const registration = registrations.find((part) => part.trimStart().startsWith(`'${name}',`));
    assert.ok(registration, `${name} must be registered`);
    assert.match(registration, /language_code: URL_INSPECTION_LANGUAGE_CODE_SCHEMA/, `${name} must use shared language-code validation`);
  }
});

test('URL Inspection batch metadata matches sequential execution and quota accounting', () => {
  const implementation = readFileSync(resolve(projectRoot, 'src/google.ts'), 'utf8');
  const securitySource = readFileSync(resolve(projectRoot, 'SECURITY.md'), 'utf8');
  assert.match(implementation, /URL_INSPECTION_BATCH_CONCURRENCY = 1;/);

  for (const [label, metadata] of [
    ['server.json', serverJson],
    ['manifest.json', manifestJson],
  ] as const) {
    const tool = metadata.tools.find(
      (entry: { name: string }) => entry.name === 'urls.inspect_many',
    );
    assert.ok(tool, `${label} must describe urls.inspect_many`);
    assert.match(tool.description, /sequentially/i, `${label} must describe actual serial execution`);
    assert.doesNotMatch(tool.description, /concurrency of 3/i, `${label} must not promise parallel calls`);
    assert.match(tool.description, /one URL Inspection quota unit per URL/i);
  }

  assert.match(readmeSource, /urls\.inspect_many[^\n]*sequentially/i);
  assert.match(securitySource, /batch requests reserve one unit per URL and run sequentially/i);
});

test('quick-win metadata preserves average-position semantics and actual eligibility rules', () => {
  for (const [label, metadata] of [
    ['server.json', serverJson],
    ['manifest.json', manifestJson],
  ] as const) {
    const tool = metadata.tools.find(
      (entry: { name: string }) => entry.name === 'insights.quick_wins',
    );
    assert.ok(tool, `${label} must describe insights.quick_wins`);
    assert.match(
      tool.description,
      /average position/i,
      `${label} must identify the Search Console metric as average position`,
    );
    assert.doesNotMatch(
      tool.description,
      /queries? ranking in positions?/i,
      `${label} must not present average position as a literal query rank`,
    );
    assert.doesNotMatch(
      tool.description,
      /low click-through rate/i,
      `${label} must not claim CTR is an eligibility filter`,
    );
  }

  assert.match(
    indexSource,
    /Average position is an aggregate Search Console metric, not a literal current rank/,
    'runtime tool description must preserve average-position semantics',
  );
  assert.match(
    indexSource,
    /CTR is reported for context and does not affect eligibility/,
    'runtime result must preserve the actual quick-win eligibility rule',
  );
  assert.doesNotMatch(
    readmeSource,
    /Which queries does my blog rank position 5.?15 for/i,
    'README example must not turn Search Console average position into a literal rank claim',
  );
});

test('agent installation guide preserves the least-privilege readonly path', () => {
  assert.match(
    llmsInstallSource,
    /GSC_ACCESS_MODE["`:= ]+readonly/,
    'llms-install.md must show autonomous installers how to select readonly mode',
  );
  assert.match(
    llmsInstallSource,
    /https:\/\/www\.googleapis\.com\/auth\/webmasters\.readonly/,
    'llms-install.md must document the Search Console readonly OAuth scope',
  );
  assert.match(
    llmsInstallSource,
    /narrowest scopes an app actually needs/i,
    'llms-install.md must preserve least-privilege OAuth guidance',
  );
});

test('self-hosting clone examples use the real published repository', () => {
  const repositoryUrl = packageJson.repository.url.replace(/^git\+/, '');
  const expectedCommand = `git clone ${repositoryUrl}`;
  for (const [label, source] of [
    ['README.md', readmeSource],
    ['SETUP.md', setupSource],
  ] as const) {
    assert.ok(source.includes(expectedCommand), `${label} must show a copy-pasteable clone command for the published repository`);
    assert.doesNotMatch(source, /git clone[^\r\n]*<you>/, `${label} must not contain a placeholder Git clone URL`);
  }
});
test('onboarding docs use current Google Auth Platform navigation', () => {
  for (const [label, source] of [
    ['SETUP.md', setupSource],
    ['llms-install.md', llmsInstallSource],
  ] as const) {
    assert.match(source, /Google Auth platform[^\n]*Branding/i, `${label} must route branding through Google Auth Platform`);
    assert.match(source, /Google Auth platform[^\n]*Audience/i, `${label} must route audience/test users through Google Auth Platform`);
    assert.match(source, /Google Auth platform[^\n]*Data Access/i, `${label} must route scopes through Google Auth Platform`);
    assert.match(source, /Google Auth platform[^\n]*Clients/i, `${label} must route OAuth clients through Google Auth Platform`);
    assert.doesNotMatch(
      source,
      /APIs & Services\s*→\s*OAuth consent screen/i,
      `${label} must not send users to the retired OAuth consent-screen navigation`,
    );
    assert.doesNotMatch(
      source,
      /APIs & Services\s*→\s*Credentials\s*→\s*Create credentials\s*→\s*OAuth client ID/i,
      `${label} must not send users through the retired OAuth client navigation`,
    );
  }
});

test('host-native MCP onboarding uses current Claude and ChatGPT surfaces', () => {
  for (const [label, source] of [
    ['README.md', readmeSource],
    ['SETUP.md', setupSource],
    ['llms-install.md', llmsInstallSource],
    ['tests/README.md', testsReadmeSource],
  ] as const) {
    assert.match(
      source,
      /Customize\s*→\s*Connectors/i,
      `${label} must route Claude remote MCP setup through Customize -> Connectors`,
    );
    assert.doesNotMatch(
      source,
      /Settings\s*→\s*Connectors\s*→\s*(?:\*\*)?Add custom connector/i,
      `${label} must not use Claude's retired Settings -> Connectors path`,
    );
  }

  for (const [label, source] of [
    ['README.md', readmeSource],
    ['SETUP.md', setupSource],
    ['llms-install.md', llmsInstallSource],
  ] as const) {
    assert.match(source, /ChatGPT[^\n]*Developer mode/i, `${label} must mention ChatGPT developer mode`);
    assert.match(source, /Settings\s*→\s*Apps\s*→\s*Create/i, `${label} must use ChatGPT's current Apps -> Create flow`);
    assert.match(source, /Pro[^\n]*(?:read\/fetch|read-fetch|read and fetch)/i, `${label} must preserve ChatGPT Pro's read/fetch limitation`);
  }

  assert.match(
    readmeSource,
    /ChatGPT cannot connect directly[^\n]*127\.0\.0\.1[^\n]*Secure MCP Tunnel/i,
    'README local-launcher guidance must not imply that ChatGPT can connect directly to loopback MCP',
  );
});

test('URL inspection guidance routes bounded multi-URL work to the batch tool', () => {
  assert.doesNotMatch(
    indexSource,
    /there is no batch endpoint/i,
    'single-URL inspection guidance must not claim the batch tool is unavailable',
  );
  assert.match(
    indexSource,
    /For a bounded group of 2-10 URLs, prefer urls\.inspect_many/,
    'runtime tool guidance must route bounded multi-URL work to urls.inspect_many',
  );
  assert.match(
    indexSource,
    /Requests inspect URLs sequentially and preserve input order/,
    'runtime batch guidance must describe sequential URL inspection',
  );
  assert.match(
    readmeSource,
    /urls\.inspect_many[^\n]*sequentially/i,
    'README must document sequential URL inspection',
  );
});

test('indexing triage guide has an internally consistent ordered batch example', () => {
  const guide = readFileSync(resolve(projectRoot, 'docs/indexing-triage-workflow.md'), 'utf8');
  assert.match(readmeSource, /docs\/indexing-triage-workflow\.md/);
  assert.match(guide, /illustrative, fabricated response summary/);
  const examples = [...guide.matchAll(/```json\s*([\s\S]*?)```/g)].map((match) => JSON.parse(match[1]));
  assert.equal(examples.length, 2);
  const [request, response] = examples;
  assert.equal(new Set(request.inspection_urls).size, request.inspection_urls.length);
  assert.equal(request.inspection_urls.length, response.requested_count);
  assert.equal(response.succeeded_count + response.failed_count, response.requested_count);
  const counts = response.index_status_counts;
  assert.equal(counts.indexed + counts.not_indexed + counts.unknown, response.succeeded_count);
  const groups = response.not_indexed_coverage_groups;
  const positions = [...groups.groups.flatMap((group: { result_positions: number[] }) => group.result_positions),
    ...groups.unavailable_positions, ...groups.omitted_positions];
  assert.equal(new Set(positions).size, counts.not_indexed);
  assert.equal(positions.length, counts.not_indexed);
  assert.ok(positions.every((position) => Number.isInteger(position) && position >= 1 && position <= response.requested_count));
  assert.match(guide, /do not split the batch to evade the guard/i);
  assert.match(guide, /Do not add repeated summaries across pages/);
});

test('agency weekly reporting guide provides a reproducible read-only client workflow', () => {
  const guide = readFileSync(resolve(projectRoot, 'docs/agency-weekly-reporting.md'), 'utf8');
  assert.match(readmeSource, /docs\/agency-weekly-reporting\.md/);
  for (const toolName of [
    'sites.list',
    'sites.get',
    'reports.weekly_digest',
    'analytics.query',
    'analytics.compare',
    'insights.page_queries',
  ]) {
    assert.ok(guide.includes('`' + toolName + '`'), `guide must name ${toolName}`);
  }
  assert.match(guide, /GSC_ACCESS_MODE=readonly/);
  assert.match(guide, /a missing row is not zero/i);
  assert.match(guide, /no client data is transmitted outside the selected MCP connection/i);
});

test('agency report follow-ups preserve weekly digest device and section scope', () => {
  const guide = readFileSync(resolve(projectRoot, 'docs/agency-weekly-reporting.md'), 'utf8');
  assert.match(guide, /Optional device-scoped report:/);
  assert.match(guide, /"dimension":"device","operator":"equals","expression":"MOBILE"/);
  assert.match(guide, /both `analytics\.query` and `analytics\.compare` must preserve the same device filter/i);
  assert.match(guide, /combine the page and device filters in one AND group/i);
  assert.match(guide, /never compare device-scoped totals with all-device totals/i);
});

test('agency reporting exposes exact-page digest and scope-preserving comparison instructions', () => {
  const guide = readFileSync(resolve(projectRoot, 'docs/agency-weekly-reporting.md'), 'utf8');
  const catalog = indexSource.split("name: 'reports.weekly_digest'")[1]?.split('\n  },')[0] ?? '';
  assert.match(catalog, /page_url/);
  assert.match(guide, /Optional exact-page report:/);
  assert.match(guide, /page_url: "https:\/\/blog\.example\.com\/pricing"/);
  assert.match(guide, /"dimension":"page","operator":"equals","expression":"https:\/\/blog\.example\.com\/pricing"/);
  assert.match(guide, /case-sensitive/);
  assert.match(guide, /Never replace the exact page filter with `page_contains`/);
});

test('agency reporting keeps exact-query scope in follow-ups and client review', () => {
  const guide = readFileSync(resolve(projectRoot, 'docs/agency-weekly-reporting.md'), 'utf8');
  const example = guide.match(/For the exact-query example[^\r\n]*\r?\n\r?\n```json\r?\n([^\r\n]+)\r?\n```/)?.[1];
  assert.ok(example, 'guide must include a copyable exact-query filter group');
  assert.deepEqual(JSON.parse(example), [{
    groupType: 'and',
    filters: [{ dimension: 'query', operator: 'equals', expression: 'Technical SEO' }],
  }]);
  assert.match(guide, /\| Report scope \|[^\n]*exact query/);
  const checklist = guide.split('## Acceptance checklist')[1] ?? '';
  assert.match(checklist, /`query`[^\n]*case-sensitive/);
  assert.match(checklist, /exact-query[^\n]*`analytics\.query`/);
});

test('weekly digest country scope is discoverable and documented as ISO alpha-3', () => {
  const catalog = indexSource.split("name: 'reports.weekly_digest'")[1]?.split('\n  },')[0] ?? '';
  const registration = indexSource.match(/this\.server\.registerTool\(\s*'reports\.weekly_digest'([\s\S]*?)outputSchema:/)?.[1] ?? '';
  const guide = readFileSync(resolve(projectRoot, 'docs/agency-weekly-reporting.md'), 'utf8');
  const digestReadmeRow = readmeSource.split('**`reports.weekly_digest`**')[1]?.split('\n')[0] ?? '';
  assert.match(catalog, /country/);
  assert.match(registration, /country:\s*z\.string/);
  assert.match(indexSource, /const payload = await generateWeeklyDigestReport\([\s\S]*?device,\s*query_contains,\s*country,\s*countries,\s*devices,\s*page_url,\s*query,\s*include_page_movers,\s*\);/);
  const outputSchema = indexSource.split('const WEEKLY_DIGEST_OUTPUT_SCHEMA =')[1]?.split('function toolResponse')[0] ?? '';
  assert.match(outputSchema, /scope:\s*z\.object/);
  assert.match(outputSchema, /dimension_filter_groups:\s*z\.array\(SEARCH_ANALYTICS_FILTER_GROUP_SCHEMA\)/);
  assert.match(guide, /comparison_status.*finalized_comparison/);
  assert.match(registration, /countries:\s*z\.array/);
  assert.match(registration, /devices:\s*z\.array/);
  assert.match(readmeSource, /weekly reports, `reports\.weekly_digest` also accepts `countries`/);
  assert.match(digestReadmeRow, /country/);
  assert.match(guide, /ISO 3166-1 alpha-3/);
  assert.match(guide, /country filter/i);
});

test('capabilities catalog advertises supported insight filters and weekly report segments', () => {
  const start = indexSource.indexOf('const TOOL_CATALOG = [');
  const end = indexSource.indexOf('] as const;', start);
  assert.ok(start >= 0 && end > start, 'runtime tool catalog must remain discoverable');
  const catalog = indexSource.slice(start, end);

  for (const [toolName, filters] of [
    ['insights.page_queries', ['query_contains', 'country', 'device']],
    ['insights.query_pages', ['page_contains', 'country', 'device']],
    ['insights.quick_wins', ['page_url', 'page_contains', 'query_contains', 'country', 'countries', 'device', 'devices']],
    ['insights.cannibalization', ['page_contains', 'query_contains', 'country', 'device']],
    ['insights.content_decay', ['page_url', 'page_contains', 'query_contains', 'country', 'countries', 'device', 'devices']],
    ['reports.weekly_digest', ['search_type', 'page_contains', 'device', 'devices', 'country', 'countries', 'query_contains', 'include_page_movers']],
  ] as const) {
    const entry = catalog.split(`name: '${toolName}'`)[1]?.split('\n  },')[0] ?? '';
    assert.match(entry, /description:/, `${toolName} must have a capabilities description`);
    for (const filter of filters) {
      assert.ok(entry.includes(filter), `${toolName} must advertise ${filter} to MCP clients`);
    }
  }
  const digestReadmeRow = readmeSource.split('**`reports.weekly_digest`**')[1]?.split('\n')[0] ?? '';
  assert.match(digestReadmeRow, /query_contains/);
  assert.match(digestReadmeRow, /not property-wide totals/);
  const drilldownReadmeRow = readmeSource.split('**`insights.page_queries`**')[1]?.split('\n')[0] ?? '';
  assert.match(drilldownReadmeRow, /country.*searcher geography/i);
});

test('mobile quick wins preserve the weekly device scope through validated Google filters', () => {
  const schema = readFileSync(resolve(projectRoot, 'src/quick-wins-schema.ts'), 'utf8');
  assert.match(schema, /device:\s*z\.enum\(\['desktop', 'mobile', 'tablet'\]\)/);
  assert.match(indexSource, /device:\s*device\s*\?\?\s*null/);
  assert.match(indexSource, /dimension:\s*'device'\s+as const/);
  assert.match(readmeSource, /For `insights\.quick_wins`, optional `device` selects/);
});

test('quick wins advertises Web/Image/Video/News search surfaces without claiming all-search totals', () => {
  const schema = readFileSync(resolve(projectRoot, 'src/quick-wins-schema.ts'), 'utf8');
  assert.match(schema, /search_type:\s*z\.enum\(\['web', 'image', 'video', 'news'\]\)\.default\('web'\)/);
  const catalog = indexSource.split("name: 'insights.quick_wins'")[1]?.split('\n  },')[0] ?? '';
  assert.match(catalog, /search_type/);
  assert.match(indexSource, /const QUICK_WIN_OUTPUT_SCHEMA = \{[\s\S]*?search_type:/);
  assert.match(readmeSource, /For `insights\.quick_wins`, optional `search_type` selects/);
});

test('quick wins advertises preliminary-data opt-in and truthful response state', () => {
  assert.match(quickWinsSource, /data_state:\s*z\.enum\(\['all', 'final'\]\)\.optional\(\)/);
  const registration = indexSource.match(/this\.server\.registerTool\(\s*'insights\.quick_wins'([\s\S]*?)outputSchema:/)?.[1] ?? '';
  assert.match(registration, /preliminary/);
  assert.match(indexSource, /const QUICK_WIN_OUTPUT_SCHEMA = \{[\s\S]*?preliminary_data_possible:/);
  assert.match(readmeSource, /For `insights\.quick_wins`, optional `data_state: "all"`/);
});

test('exact page and query drilldowns validate a searcher country rather than inferring page language', () => {
  for (const toolName of ['insights.page_queries', 'insights.query_pages']) {
    const registration = indexSource.match(new RegExp(`this\\.server\\.registerTool\\(\\s*'${toolName.replaceAll('.', '\\.')}'([\\s\\S]*?)outputSchema:`))?.[1] ?? '';
    assert.match(registration, /country:\s*DIRECT_INSIGHT_COUNTRY_SCHEMA/);
  }
  assert.match(indexSource, /const DIRECT_INSIGHT_COUNTRY_SCHEMA[\s\S]*?ISO 3166-1 alpha-3/);
  assert.match(indexSource, /searcher country[^']*not the page language/i);
});

test('exact page/query drilldowns offer opt-in preliminary data without changing finalized defaults', () => {
  for (const toolName of ['insights.page_queries', 'insights.query_pages']) {
    const catalog = indexSource.split(`name: '${toolName}'`)[1]?.split('\n  },')[0] ?? '';
    const registration = indexSource.match(new RegExp(`this\\.server\\.registerTool\\(\\s*'${toolName.replaceAll('.', '\\.')}'([\\s\\S]*?)outputSchema:`))?.[1] ?? '';
    assert.match(catalog, /data_state=all/);
    assert.match(registration, /data_state:\s*DIRECT_INSIGHT_DATA_STATE_SCHEMA/);
  }
  assert.match(readmeSource, /For `insights\.page_queries` and `insights\.query_pages`, optional `data_state: "all"`/);
  assert.match(indexSource, /const DIRECT_INSIGHT_DATA_STATE_SCHEMA[\s\S]*?finalized-only default/);
});

test('direct page and query drilldowns advertise optional device scope', () => {
  const registrations = [...indexSource.matchAll(/this\.server\.registerTool\(\s*'insights\.(?:page_queries|query_pages)'([\s\S]*?)outputSchema:/g)];
  assert.equal(registrations.length, 2);
  for (const [, registration] of registrations) {
    assert.match(registration, /device:\s*DIRECT_INSIGHT_DEVICE_SCHEMA/);
  }
  assert.match(indexSource, /const DIRECT_INSIGHT_DEVICE_SCHEMA[\s\S]*?desktop[\s\S]*?mobile[\s\S]*?tablet/);
  assert.match(readmeSource, /Both accept optional .*device/);
});

test('search-visible page discovery advertises optional market and device scopes', () => {
  const registration = indexSource.match(/this\.server\.registerTool\(\s*'indexing\.list_pages'([\s\S]*?)outputSchema:/)?.[1] ?? '';
  assert.match(registration, /country:\s*DIRECT_INSIGHT_COUNTRY_SCHEMA/);
  assert.match(registration, /device:\s*DIRECT_INSIGHT_DEVICE_SCHEMA/);
  assert.match(readmeSource, /To distinguish visitors in Germany on mobile/);
});

test('content decay country scope is discoverable, validated and not confused with page language', () => {
  const registration = indexSource.match(/this\.server\.registerTool\(\s*'insights\.content_decay'([\s\S]*?)outputSchema:/)?.[1] ?? '';
  assert.match(registration, /country:\s*CONTENT_DECAY_COUNTRY_SCHEMA/);
  const schema = readFileSync(resolve(projectRoot, 'src/content-decay-schema.ts'), 'utf8');
  assert.match(schema, /CONTENT_DECAY_COUNTRY_SCHEMA/);
  assert.match(schema, /ISO 3166-1 alpha-3/);
  assert.match(readmeSource, /For `insights\.content_decay`, optional `country` scopes[^\n]*searcher/i);
});

test('content decay exact page is discoverable and property-validated before Google reads', () => {
  const schema = readFileSync(resolve(projectRoot, 'src/content-decay-schema.ts'), 'utf8');
  const registration = indexSource.match(/this\.server\.registerTool\(\s*'insights\.content_decay'([\s\S]*?)outputSchema:/)?.[1] ?? '';
  assert.match(schema, /CONTENT_DECAY_PAGE_URL_SCHEMA/);
  assert.match(registration, /page_url:\s*CONTENT_DECAY_PAGE_URL_SCHEMA/);
  assert.match(indexSource, /const CONTENT_DECAY_OUTPUT_SCHEMA = \{[\s\S]*?page_url:\s*z\.string\(\)\.nullable\(\)/);
  assert.match(readmeSource, /For `insights\.content_decay`, optional `page_url`/);
});

test('content decay device scope is discoverable and consistent between comparison periods', () => {
  const registration = indexSource.match(/this\.server\.registerTool\(\s*'insights\.content_decay'([\s\S]*?)outputSchema:/)?.[1] ?? '';
  assert.match(registration, /device:\s*CONTENT_DECAY_DEVICE_SCHEMA/);
  const schema = readFileSync(resolve(projectRoot, 'src/content-decay-schema.ts'), 'utf8');
  assert.match(schema, /CONTENT_DECAY_DEVICE_SCHEMA/);
  assert.match(schema, /desktop.*mobile.*tablet/);
  assert.match(readmeSource, /For `insights\.content_decay`, optional `device` selects/);
});

test('content decay exposes bounded distinct country/device lists and truthful combined scope', () => {
  const schema = readFileSync(resolve(projectRoot, 'src/content-decay-schema.ts'), 'utf8');
  const registration = indexSource.match(/this\.server\.registerTool\(\s*'insights\.content_decay'([\s\S]*?)outputSchema:/)?.[1] ?? '';
  assert.match(schema, /CONTENT_DECAY_COUNTRIES_SCHEMA[\s\S]*?\.min\(1\)\.max\(10\)/);
  assert.match(schema, /CONTENT_DECAY_DEVICES_SCHEMA[\s\S]*?\.min\(1\)\.max\(3\)/);
  assert.match(registration, /countries:\s*CONTENT_DECAY_COUNTRIES_SCHEMA/);
  assert.match(registration, /devices:\s*CONTENT_DECAY_DEVICES_SCHEMA/);
  assert.match(indexSource, /const CONTENT_DECAY_OUTPUT_SCHEMA = \{[\s\S]*?countries:\s*z\.array/);
  assert.match(indexSource, /const CONTENT_DECAY_OUTPUT_SCHEMA = \{[\s\S]*?devices:\s*z\.array/);
  assert.match(readmeSource, /For `insights\.content_decay`, optional `countries` and `devices`/);
});

test('content decay advertises an optional finalized historical comparison end date', () => {
  const registration = indexSource.match(/this\.server\.registerTool\(\s*'insights\.content_decay'([\s\S]*?)outputSchema:/)?.[1] ?? '';
  assert.match(registration, /end_date:\s*SEARCH_CONSOLE_DATE_SCHEMA/);
  assert.match(registration, /historical/i);
  assert.match(readmeSource, /For `insights\.content_decay`, optional `end_date`/);
});

test('content decay exposes the exact property for saved cross-period results', () => {
  assert.match(indexSource, /const CONTENT_DECAY_OUTPUT_SCHEMA = \{\s*site_url:\s*SEARCH_CONSOLE_PROPERTY_SCHEMA/);
  assert.match(readmeSource, /`insights\.content_decay` includes the exact requested `site_url`/);
});

test('cannibalization country scope is discoverable and described as searcher geography', () => {
  const registration = indexSource.match(/this\.server\.registerTool\(\s*'insights\.cannibalization'([\s\S]*?)outputSchema:/)?.[1] ?? '';
  assert.match(registration, /country:\s*CANNIBALIZATION_COUNTRY_SCHEMA/);
  assert.match(readmeSource, /For `insights\.cannibalization`, optional `country` scopes[^\n]*searcher/i);
});

test('cannibalization device scope is validated and discoverable for mobile SEO follow-up', () => {
  const registration = indexSource.match(/this\.server\.registerTool\(\s*'insights\.cannibalization'([\s\S]*?)outputSchema:/)?.[1] ?? '';
  assert.match(registration, /device:\s*CANNIBALIZATION_DEVICE_SCHEMA/);
  const schema = readFileSync(resolve(projectRoot, 'src/cannibalization-schema.ts'), 'utf8');
  assert.match(schema, /CANNIBALIZATION_DEVICE_SCHEMA/);
  assert.match(schema, /desktop.*mobile.*tablet/);
  assert.match(readmeSource, /For `insights\.cannibalization`, optional `device` selects/);
});

test('cannibalization exposes Web/Image/Video/News-tab surfaces and labels scoped totals', () => {
  const registration = indexSource.match(/this\.server\.registerTool\(\s*'insights\.cannibalization'([\s\S]*?)outputSchema:/)?.[1] ?? '';
  assert.match(registration, /search_type:\s*CANNIBALIZATION_SEARCH_TYPE_SCHEMA/);
  const schema = readFileSync(resolve(projectRoot, 'src/cannibalization-schema.ts'), 'utf8');
  assert.match(schema, /CANNIBALIZATION_SEARCH_TYPE_SCHEMA[\s\S]*?web[\s\S]*?image[\s\S]*?video[\s\S]*?news/);
  const catalog = indexSource.split("name: 'insights.cannibalization'")[1]?.split('\n  },')[0] ?? '';
  assert.match(catalog, /search_type/);
  assert.match(indexSource, /const CANNIBALIZATION_OUTPUT_SCHEMA = \{[\s\S]*?search_type:/);
  assert.match(readmeSource, /For `insights\.cannibalization`, optional `search_type` selects/);
});

test('cannibalization preliminary data is opt-in and disclosed as provisional', () => {
  const registration = indexSource.match(/this\.server\.registerTool\(\s*'insights\.cannibalization'([\s\S]*?)outputSchema:/)?.[1] ?? '';
  assert.match(registration, /data_state:\s*CANNIBALIZATION_DATA_STATE_SCHEMA/);
  const schema = readFileSync(resolve(projectRoot, 'src/cannibalization-schema.ts'), 'utf8');
  assert.match(schema, /CANNIBALIZATION_DATA_STATE_SCHEMA[\s\S]*?all[\s\S]*?final/);
  assert.match(indexSource, /const CANNIBALIZATION_OUTPUT_SCHEMA = \{[\s\S]*?preliminary_data_possible:/);
  assert.match(readmeSource, /For `insights\.cannibalization`, optional `data_state: "all"`/);
});

test('saved quick-win and cannibalization insights disclose their exact property and inclusive dates', () => {
  for (const name of ['QUICK_WIN_OUTPUT_SCHEMA', 'CANNIBALIZATION_OUTPUT_SCHEMA']) {
    const schema = indexSource.match(new RegExp(`const ${name} = \\{([\\s\\S]*?)search_type:`))?.[1] ?? '';
    for (const field of ['site_url', 'start_date', 'end_date']) {
      assert.match(schema, new RegExp(`\\b${field}:`), `${name} must expose ${field}`);
    }
  }
  assert.match(readmeSource, /insights\.quick_wins.*insights\.cannibalization.*site_url.*start_date.*end_date/);
});

test('direct Search Analytics tools bound start_row before quota reservation', () => {
  for (const name of ['analytics.query', 'insights.page_queries', 'insights.query_pages']) {
    const escapedName = name.replaceAll('.', '\\.');
    const registration = indexSource.match(
      new RegExp(`this\\.server\\.registerTool\\(\\s*'${escapedName}'[\\s\\S]*?outputSchema:`),
    )?.[0];
    assert.ok(registration, `${name} registration must be present`);
    assert.match(
      registration,
      /start_row:\s*SEARCH_ANALYTICS_START_ROW_SCHEMA\s*\.default\(0\)/,
      `${name} must use the 32-bit-safe offset schema at its input boundary`,
    );
  }
});
