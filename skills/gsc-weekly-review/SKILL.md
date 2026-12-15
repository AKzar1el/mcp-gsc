---
name: gsc-weekly-review
description: Review a Search Console property week over week, including Google-native branded versus non-branded traffic, while preserving Search Analytics data-completeness and causality boundaries.
---

# GSC weekly review

Use this skill when the user asks for a weekly Search Console review, a week-over-week SEO recap, or a concise performance summary grounded in Google Search Console data. For a question specifically about branded versus non-branded traffic, use the native classification workflow below instead of the general digest.

## Workflow

1. If the property is unknown, call `sites.list` and use the exact `siteUrl` returned by Google. Confirm access to the selected property with `sites.get`; stop if it is inaccessible rather than substituting another property. This is a read-only workflow.
2. Select the whole property or the requested segment before calling `reports.weekly_digest` once. Choose `page_url` (exact full URL within the property) OR `page_contains` (URL section, e.g. `/de/`), and `query` (exact case-sensitive text) OR `query_contains` (topic substring). For searcher scope, choose `country` OR `countries` (1-10 distinct ISO 3166-1 alpha-3 codes), and `device` OR `devices` (1-3 distinct desktop/mobile/tablet values). Never combine singular and plural selectors for the same dimension. Pass plural tool arguments as arrays. Values within a list are ORed at Google; different dimensions are ANDed. `/de/` is not evidence that the searcher is in Germany.
3. Keep the chosen `search_type` (`web` by default; also `image`, `video`, or Google Search News-tab `news`) and actual inclusive Pacific Time dates. The digest's default end date targets usually-complete data, not guaranteed finality. Pass a newer `end_date` only when the user explicitly wants a fresh snapshot. A finalized digest reserves five Search Analytics requests; a preliminary digest reserves three, plus any charged retries. If landing-page movement is needed, opt into `include_page_movers: true` on the initial digest: six finalized requests, still three preliminary. Compare only exact unique returned pages shared by the two bounded samples, never impute missing rows as zero, and retain the digest's finality and aggregation limitations. Do not rerun it for cosmetic changes.
4. Read the digest before interpreting movement. If it reports `Preliminary snapshot` or `Current-week snapshot (finality unverified)`, present only observed current-week evidence with that status. Withhold week-over-week comparisons, mover conclusions and SEO action recommendations, and stop before optional follow-up reads. Recheck the same scope after finalization. Missing totals or rows are not measured zeros.
5. If the finalized digest answers the question, report it directly. For an independently justified follow-up within quota, use `analytics.query` with `dimensions: []` for matched-scope totals or an appropriate dimension for additional detail; use `analytics.compare` for matched query/page movers across equal-length, nonoverlapping finalized periods. Preserve the same scope as described below, and use `data_state: "final"`. Inspect `preliminary_data_possible` in every analytics response even when final data was requested; if true, withhold movement classifications and recommendations based on that response, stop further diagnostic reads, and keep independently finalized digest evidence separate.
6. Only drill into observed movers when the extra read could change a decision and quota permits. For an exact page, use `insights.page_queries` with the original `page_url`, query topic (if any), search surface, dates and supported searcher filters. For an exact query, use `analytics.query` with the original query equality and all other filters, not a substring-only helper; avoid a redundant drilldown when both page and query are exact. If an insight tool cannot preserve the original scope, do not silently broaden or narrow it.

## Carry scope into a follow-up

Prompt-capable clients may retrieve `gsc-weekly-client-report` with `include_page_movers: "true"` (prompt text argument, default `"false"`). The prepared report passes a boolean to the existing digest; prompt retrieval makes no Google calls. If the requested option is unavailable in the advertised tool schema, report the limitation instead of silently running a different report.

When the digest returns structured `scope` metadata, prefer its exact `site_url`, `search_type`, date windows and `dimension_filter_groups` over reconstructing them from prose. `data_state` is the requested state, and `previous_period: null` means no previous-week read occurred. Only `comparison_status: "finalized_comparison"` permits aggregate week-over-week interpretation; other statuses require the snapshot or missing-data limitations above. Do not automatically run a follow-up; apply the same evidence and quota rules.

When present, use `aggregate_evidence.current` and `aggregate_evidence.previous` for numeric reporting instead of parsing rounded Markdown or re-querying the same totals. CTR is a fraction; missing aggregates and unavailable CTR/average position are null. `aggregate_evidence.change` is available only for `finalized_comparison` and uses current minus previous (CTR in percentage points; a negative average-position delta is not a live ranking). Preliminary or finality-unverified snapshots withhold previous aggregate evidence and all changes.

When present, `page_movement_evidence.selected_movers` contains exact matched pages with observed metrics and signed changes. The `current_only` and `previous_only` groups contain counts and examples of pages observed only in one bounded sample, not new or lost traffic. A null movement field is unavailable; an empty selection does not prove property-wide stability. Reuse this evidence without another read when it answers the question. For `missing_aggregate`, withhold weekly comparisons, mover conclusions and SEO action recommendations and stop before optional reads.

The digest accepts convenient top-level selectors; `analytics.query` and `analytics.compare` take them inside `dimension_filter_groups`. Use a single AND group: exact page/query selectors become `equals` filters (preserve case and text), substring selectors become `contains` filters, singular country/device values become uppercase `equals` filters, and plural country/device values become uppercase `filterLists`. Omit absent selectors; omit the whole group for an unfiltered digest. For example, a digest for `page_url: "https://example.com/de/pricing/"`, `query: "Technical SEO"`, `countries: ["DEU", "AUT"]` and `devices: ["mobile", "desktop"]` maps to the following `dimension_filter_groups` value for both follow-up tools:

```json
[{"groupType":"and","filters":[{"dimension":"page","operator":"equals","expression":"https://example.com/de/pricing/"},{"dimension":"query","operator":"equals","expression":"Technical SEO"}],"filterLists":[{"dimension":"country","expressions":["DEU","AUT"]},{"dimension":"device","expressions":["MOBILE","DESKTOP"]}]}]
```

The example is illustrative, not live property data. Keep the actual `site_url`, search surface, original dates and filters from the digest. For comparisons use the same group in both periods; the combined segment does not establish per-country or per-device attribution. Never replace exact equality with a substring or select only one member of a list.

## Native branded versus non-branded weekly review

Use this route only when the user asks about brand traffic. Do not run the general digest as well merely to obtain classification, or append brand analysis automatically to an ordinary weekly report. Confirm the exact authorized property with `sites.get` and check `server.capabilities` for the supported comparison dimension. Google-native classification requires an eligible top-level property with sufficient traffic; a valid property identifier or verified read permission does not establish classification eligibility.

Prompt-capable clients may retrieve `gsc-brand-traffic-review` with the exact property, optional inclusive Pacific `end_date`, search surface, optional `page_url` OR `page_contains`, and comma-separated `countries` and `devices` strings. Retrieving the prompt makes no Google requests; executing its two period reads consumes the normal read quota. Otherwise, make one structured `analytics.compare` call, such as the following illustrative arguments (replace property, dates and scope with the authorized values):

```json
{
  "site_url": "sc-domain:example.com",
  "start_date_a": "2026-10-08",
  "end_date_a": "2026-10-14",
  "start_date_b": "2026-10-01",
  "end_date_b": "2026-10-07",
  "dimension": "brandedClassification",
  "search_type": "web",
  "data_state": "final",
  "dimension_filter_groups": [{
    "groupType": "and",
    "filters": [{"dimension": "page", "operator": "equals", "expression": "https://example.com/de/pricing/"}],
    "filterLists": [{"dimension": "country", "expressions": ["DEU", "AUT"]}, {"dimension": "device", "expressions": ["MOBILE", "DESKTOP"]}]
  }]
}
```

Select adjacent, nonoverlapping seven-day Pacific windows starting on or after 2026-02-21 and ending at least three Pacific calendar days before today. A is the recent week; B is the previous week. Use Web, Image, Video or the Search News tab (`news`), not Discover, Google News or `webMultimodal`. Keep the same property and Google-side filters for both periods: exact case-sensitive page equality or a section substring, plus the requested searcher country/device values. Omit unused filters. Never add a query filter or substitute a query regex for Google's native classification. If the original scope requires a query selector, this workflow cannot answer it; stop rather than broadening the question.

The structured comparison normally starts with two Search Analytics reads; additional source pages and retries consume normal quota. Check `preliminary_data_possible` and `period_comparability` before interpreting movement. If either period is preliminary, show separate observed period metrics only, withhold movement and recommendations, and stop further reads. Check both source pagination records and `result_page`; treat coverage as bounded even if pagination is exhausted. A provider aggregation conflict or access error means no comparison is justified; do not silently substitute another property or scope.

Report clicks, impressions, CTR and available average position from `comparisons` for BRANDED and NON_BRANDED only where both periods returned that category. Use `observed_dimension_overlap` to label one-period-only observations separately, never as measured zero traffic, new traffic or lost traffic. Empty classification or a missing category may reflect eligibility or unavailable data; do not infer zero or switch to regex without a separate user question. Do not calculate property-wide brand share from partial or scoped results, or claim the classification proves brand awareness, demand or an SEO change caused the movement. End with the exact scope, dates, coverage and finality, without automatic extra reads or write operations.

## Evidence rules

- Search Analytics can return only top rows and does not guarantee every data row. A row missing from one period is not evidence of zero traffic.
- Average position is an aggregate Search Console metric, not a literal current rank or results-page number.
- Separate measured changes from causal hypotheses. Search Console movement alone does not prove that a content edit, algorithm update, competitor, backlink, snippet, or technical change caused it.
- Preserve provider-reported incomplete-data boundaries even for a finalized-only request; requested finality is not proof of actual finality.
- Discover and Google News do not support average position; do not infer it from their rows.
- Explain the applied segment (including searcher country versus page language) and flag any follow-up that cannot preserve the same scope before presenting a comparison.

## Output shape

Lead with the exact property, search surface, segment, date windows and finality, then measured change (only when supported), strongest observed query/page evidence and at most two evidence-backed next actions. For a preliminary or unverified snapshot, omit change and action recommendations. State important data limitations inline. Present the report for human review; do not email, publish or call Search Console write tools.
