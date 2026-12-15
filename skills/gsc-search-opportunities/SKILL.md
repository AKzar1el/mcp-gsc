---
name: gsc-search-opportunities
description: Find evidence-backed Search Console optimization opportunities from query, page and Search appearance data without treating partial Search Analytics rows as exhaustive or causal proof.
---

# GSC search opportunities

Use this skill when the user asks what to optimize next, which queries or pages have upside, whether pages compete for the same query, which content appears to be declining, or whether observed rich-result visibility has changed.

## Workflow

1. Resolve one exact authorized `site_url` with `sites.list`/`sites.get`. Record inclusive Pacific-calendar dates, `search_type`, and the URL/query and searcher scope before querying. Prefer finalized windows ending at least three Pacific days before today.
2. Choose the smallest read-only workflow that answers the question. Use `gsc-quick-win-review` or `insights.quick_wins` for high-impression query/page rows in an opportunity average-position range; CTR is context unless the caller explicitly supplies the optional fractional `max_ctr` threshold. Use `gsc-query-overlap-review` or `insights.cannibalization` for observed query/page overlap, and `gsc-content-decay-review` or `insights.content_decay` for evidence-ranked page declines across matched historical windows. For rich-result visibility, use the separate Search appearance workflow below. Use `analytics.compare` for custom date windows, preserving scope. An additional aggregate `analytics.query` is useful only when the question needs an aggregate baseline.
3. Check `preliminary_data_possible` in every response, even if `data_state: "final"` was requested. If true, label returned observations provisional, withhold candidate prioritization and action recommendations, and stop before optional follow-up reads. Recheck the same scope after finalization. Keep independently finalized observations separate from provisional follow-up evidence.

   For repeatable quick-win selection, set the same `min_impressions`, `min_position`, `max_position` and optional fractional `max_ctr` in every continuation. Defaults are 100 impressions and average position 8-20, with no CTR ceiling. MCP prompt arguments use decimal strings (for example `"250"`, `"5"`, `"15"`, `"0.02"`); the direct tool takes numbers. Record the effective criteria echoed in the result. Do not silently relax them when no rows qualify; these are filters on observed rows, not Google-side thresholds.
   For a page-focused quick-win review, request `include_page_summary: true` in the initial `insights.quick_wins` call. After the finality check, use its ranked exact-page groups to choose a page for further review; grouped clicks and impressions are only sums over qualifying observed rows, not true page totals or predicted gains. Check both source coverage and summary truncation before interpreting the ranking.
4. If one observed candidate warrants more investigation, choose either `insights.page_queries` (one exact page) or `insights.query_pages` (one exact query), preserving dates, surface and compatible filters. For Search appearance, use the dedicated `analytics.query` drilldown below instead, because it retains the appearance filter. An exact query must not become a topic substring; an exact page must not become a section substring. Skip redundant drilldown when both are exact. If a helper cannot express the original scope, stop rather than silently broaden it.
5. Continue a bounded result page only when it would change the decision and normal read quotas allow it. Stop on revoked access, exhausted quota, or insufficient comparable evidence. Do not call Search Console write tools or change site content as part of this discovery workflow.

## Preserve the original scope

- Use `page_url` for an exact property-validated URL or `page_contains` for a URL section such as `/de/`, never both. Use `query` for exact case-sensitive text or `query_contains` for a topic substring, never both.
- Use `country` or `countries` (1-10 distinct ISO 3166-1 alpha-3 codes), and `device` or `devices` (1-3 distinct device types), never both forms of the same dimension. Google-side `filterLists` OR values within a dimension and AND selected dimensions before pagination. A combined segment is not separately measured countries/devices.
- For overlap discovery, retain competing pages: `insights.cannibalization` accepts a page section but not a Google-side exact page filter. Use `focus_page_url` instead of `page_contains` for one exact qualifying landing page while retaining the other observed competing pages. Do not substitute `page_url` or a page substring. If the question is explicitly about competing pages for an exact query, use `insights.query_pages` with that exact query and the agreed section/market/device scope.
- Query-centric quick wins and overlap support Web, Image, Video and the Search News tab. `insights.content_decay` additionally supports `webMultimodal` for page-only analysis without query filters; use `analytics.query` for Discover or Google News click/impression trends instead.

### Example: an exact-query opportunity in two markets

Example arguments for `insights.quick_wins` (replace the property and dates with the authorized finalized window):

```json
{
  "site_url": "sc-domain:example.com",
  "start_date": "2026-10-01",
  "end_date": "2026-10-07",
  "search_type": "web",
  "data_state": "final",
  "query": "Technical SEO",
  "page_contains": "/de/",
  "countries": ["DEU", "AUT"],
  "devices": ["mobile", "desktop"],
  "limit": 5
}
```

If evidence is finalized and a page-overlap question remains, use `insights.query_pages` with the same exact query, section, dates, search surface and lists; do not broaden to every query containing "technical seo". Prompt-capable clients may instead retrieve `gsc-quick-win-review` with the same scope arguments (omit the tool-only `data_state` and `limit`; MCP prompt list arguments are strings, e.g. `DEU,AUT` and `mobile,desktop`). Prompt retrieval itself makes no Google request; executing read tools consumes their normal quotas.

### Exact landing-page overlap review

When a user asks whether other pages compete with one known landing page, call `insights.cannibalization` with its exact case-sensitive URL inside the authorized property. Example arguments (replace property, URL and dates with the authorized finalized scope):

```json
{
  "site_url": "sc-domain:example.com",
  "start_date": "2026-10-01",
  "end_date": "2026-10-07",
  "search_type": "web",
  "data_state": "final",
  "focus_page_url": "https://example.com/de/Guide/",
  "countries": ["DEU", "AUT"],
  "devices": ["mobile", "desktop"],
  "limit": 5
}
```

`focus_page_url` is a local candidate selector, not a Google-side page filter. Never combine it with `page_contains` or replace it with page equality. The focused URL must meet the same impression and observed-share thresholds as its competitors. Use the defaults initially. Its qualifying queries are selected before result pagination, the original observed impression-share denominator is retained, and the focus page is returned first even when competitor details are bounded. Inspect source pagination, `result_page`, and `pages_truncated` before interpreting shares or claiming coverage. No candidate is not proof of no overlap; other pages can serve different languages or intents legitimately.

Check `preliminary_data_possible` before prioritizing candidates; if true, report only provisional observations and stop. If finalized, report up to three observed queries with the focus URL, qualifying competitors, clicks, impressions and observed shares. If one exact observed query warrants a separate quota-bounded `insights.query_pages` read, omit `focus_page_url` to retain competing URLs, preserve property, dates, search surface and searcher scope, and use the exact query rather than a substring. The focus is not a provider traffic filter. Prompt-capable clients may retrieve `gsc-query-overlap-review` with the same focus URL and scope (omit `data_state` and `limit`; lists are prompt strings). No extra provider requests are introduced by selecting the focus URL, and no write operations are needed.

### Historical content-decay shortlist

Retrieve `gsc-content-decay-review` with the exact authorized `site_url`, optional inclusive Pacific `end_date`, and `compare_days` as integer text (for example `"28"`). It prepares one `insights.content_decay` call with two equal-length contiguous periods, an explicit end date and at most ten returned assessments. Use the same exact page or URL section, exact query or query topic, surface and singular or combined searcher filters throughout. For a smaller shortlist, supply `classification_filter: "likely_decay"` and optionally `min_click_loss: "20"`; these are local result filters, not changes to Google-side traffic coverage. Direct tool clients use numeric `compare_days` and `min_click_loss` instead of prompt strings.

Check provider finality first. When finalized, report overlap counts, gross observed gains/losses and supported candidate metrics separately from property-wide totals. Use `observed_decay_by_classification`, when present, for the observed page count and click loss in each evidence group before local filters or pagination; do not sum it across pages or rank weak/improving-visibility groups as confirmed decay. Do not infer decay for pages missing from either period. Continue a result page only if it can change a decision, retaining the anchored date, all filters and normal quotas. For visual-search page-only analysis use `webMultimodal` without query filters or invented average position.

### Search appearance and rich-result visibility

Use `gsc-search-appearance-review` if the client exposes MCP prompts. Supply the authorized property, inclusive Pacific `end_date`, search surface (`web`, `image`, `video` or Search News-tab `news`), and any exact-page/section, exact-query/topic and singular or plural searcher filters. List arguments to the prompt are strings, not arrays. Otherwise, prefer the native structured `analytics.compare` call below when its advertised schema supports `dimension: "searchAppearance"`.

Select two adjacent, equal seven-day Pacific windows ending at least three Pacific days before today, and verify exact-property read access first. Call `analytics.compare` once, with period A as the latest week and period B as the baseline (illustrative dates, property and URL; replace with the user's authorized scope):

```json
{
  "site_url": "sc-domain:example.com",
  "start_date_a": "2026-10-08",
  "end_date_a": "2026-10-14",
  "start_date_b": "2026-10-01",
  "end_date_b": "2026-10-07",
  "search_type": "web",
  "data_state": "final",
  "dimension": "searchAppearance",
  "sort_by": "absolute_impression_change",
  "observed_only_sample_limit": 3,
  "limit": 100,
  "start_row": 0,
  "dimension_filter_groups": [{
    "groupType": "and",
    "filters": [{"dimension": "page", "operator": "equals", "expression": "https://example.com/de/Guide/"}, {"dimension": "query", "operator": "contains", "expression": "technical SEO"}],
    "filterLists": [{"dimension": "country", "expressions": ["DEU", "AUT"]}, {"dimension": "device", "expressions": ["MOBILE", "DESKTOP"]}]
  }]
}
```

This uses two initial period reads plus normal bounded provider pagination and charged retries. Check `preliminary_data_possible` before drawing conclusions; if true, report only provisional observations and stop before optional reads. Use `comparisons` for matched types and `observed_dimension_overlap.period_a_only_samples` / `period_b_only_samples` for latest-only / baseline-only candidates. Check both source pagination and `result_page` for coverage. Native comparison rejects conflicting concrete aggregation modes; missing metadata is unknown. Do not retry or automatically request further result pages.

**Compatibility only:** If the advertised native comparison dimension is unavailable before any Analytics read, make one `analytics.query` per week instead. Never execute both paths, or fall back after an error, incomplete response, or quota denial. Example for the latest window:

```json
{
  "site_url": "sc-domain:example.com",
  "start_date": "2026-10-08",
  "end_date": "2026-10-14",
  "search_type": "web",
  "data_state": "final",
  "dimensions": ["searchAppearance"],
  "aggregation_type": "auto",
  "row_limit": 100,
  "start_row": 0,
  "dimension_filter_groups": [{
    "groupType": "and",
    "filters": [{"dimension": "page", "operator": "equals", "expression": "https://example.com/de/Guide/"}, {"dimension": "query", "operator": "contains", "expression": "technical SEO"}],
    "filterLists": [{"dimension": "country", "expressions": ["DEU", "AUT"]}, {"dimension": "device", "expressions": ["MOBILE", "DESKTOP"]}]
  }]
}
```

For the preceding window, change only `start_date` to `2026-10-01` and `end_date` to `2026-10-07` in this example. Use `searchAppearance` as the only grouping dimension; never guess an appearance identifier. Omit unused filters, keep exact equality case-sensitive, and use identical Google-side filters for both windows. Without selectors, omit `dimension_filter_groups`. Neither the prompt nor this workflow requires a write tool.

On the compatibility path, check `preliminary_data_possible` after each read; if true, report only observed period metrics and stop before further reads or movement conclusions. If nonempty responses report conflicting concrete `response_aggregation_type` values, do not compare them; missing aggregation metadata is unknown. Check `has_more`, `truncated` and `byte_limit_reached` and label coverage as bounded. On either path, compare only exact provider-returned appearance types observed in both finalized windows. Report clicks, impressions, CTR and available average position for matched types; show at most three one-window-only types per period separately, without treating missing counterparts as zero, gains or losses. Appearance categories may overlap: never sum them into property totals or infer structured-data validity, indexability or ranking causality.

Only if an observed type warrants further investigation and quota remains, make at most one additional `analytics.query` in one of the selected windows. Keep all original filters and add `searchAppearance` `equals` with that exact returned type to the AND group. Group by `page` (or `query` when the original scope already selects one exact page), not by `searchAppearance` again. Use `aggregation_type: "auto"`, `data_state: "final"`, `start_row: 0` and `row_limit: 100`. Skip this drilldown if the original scope already selects both an exact page and exact query. Preserve finality and sample-coverage checks on the drilldown; no further reads or write operations are authorized. Do not equate reported appearance movement with a confirmed rich-result or schema change.

## Evidence rules

- Search Analytics is not guaranteed exhaustive. Do not turn a missing row into zero traffic; report bounded sample coverage and distinguish unavailable position from a measured zero.
- Average position is an aggregate metric, not a literal current Google rank.
- A quick-win, cannibalization, or decay classification is a heuristic signal to investigate, not proof of cause.
- Caller-supplied query regexes can approximate brand/non-brand segmentation, but they are not Search Console's native AI-assisted branded-query classifier.
- Discover and Google News do not expose query data or average position. Respect each tool's search-type schema instead of forcing query-centric analysis onto those reports.
- Do not infer dedicated Generative AI report metrics from ordinary Search Analytics; use the Search Console UI until Google documents API access for that report.
- `country` filters searcher location, not a page language: a `/de/` URL does not imply German visitors or German-language queries. Scoped opportunity rows are not property-wide totals, and a query substring is not an exhaustive topic classifier.

## Output shape

For finalized evidence, rank opportunities by observed signal strength and expected usefulness. Include property, dates, search surface, exact/substring selectors, market/device scope, finality, sample coverage, observed query/page clicks, impressions, CTR and available position. For each recommendation, identify the supporting signal and one justified verification step before a material SEO change. For provisional or insufficient evidence, return observations and the stop reason instead of an optimization ranking.
