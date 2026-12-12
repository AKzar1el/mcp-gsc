---
name: gsc-weekly-review
description: Review a Search Console property week over week using mcp-gsc while preserving Search Analytics data-completeness and causality boundaries.
---

# GSC weekly review

Use this skill when the user asks for a weekly Search Console review, a week-over-week SEO recap, or a concise performance summary grounded in Google Search Console data.

## Workflow

1. If the property is unknown, call `sites.list` and use the exact `siteUrl` returned by Google. Confirm access to the selected property with `sites.get`; stop if it is inaccessible rather than substituting another property. This is a read-only workflow.
2. Select the whole property or the requested segment before calling `reports.weekly_digest` once. Choose `page_url` (exact full URL within the property) OR `page_contains` (URL section, e.g. `/de/`), and `query` (exact case-sensitive text) OR `query_contains` (topic substring). For searcher scope, choose `country` OR `countries` (1-10 distinct ISO 3166-1 alpha-3 codes), and `device` OR `devices` (1-3 distinct desktop/mobile/tablet values). Never combine singular and plural selectors for the same dimension. Pass plural tool arguments as arrays. Values within a list are ORed at Google; different dimensions are ANDed. `/de/` is not evidence that the searcher is in Germany.
3. Keep the chosen `search_type` (`web` by default; also `image`, `video`, or Google Search News-tab `news`) and actual inclusive Pacific Time dates. The digest's default end date targets usually-complete data, not guaranteed finality. Pass a newer `end_date` only when the user explicitly wants a fresh snapshot. A finalized digest reserves five Search Analytics requests; a preliminary digest reserves three, plus any charged retries. If landing-page movement is needed, opt into `include_page_movers: true` on the initial digest: six finalized requests, still three preliminary. Compare only exact unique returned pages shared by the two bounded samples, never impute missing rows as zero, and retain the digest's finality and aggregation limitations. Do not rerun it for cosmetic changes.
4. Read the digest before interpreting movement. If it reports `Preliminary snapshot` or `Current-week snapshot (finality unverified)`, present only observed current-week evidence with that status. Withhold week-over-week comparisons, mover conclusions and SEO action recommendations, and stop before optional follow-up reads. Recheck the same scope after finalization. Missing totals or rows are not measured zeros.
5. If the finalized digest answers the question, report it directly. For an independently justified follow-up within quota, use `analytics.query` with `dimensions: []` for matched-scope totals or an appropriate dimension for additional detail; use `analytics.compare` for matched query/page movers across equal-length, nonoverlapping finalized periods. Preserve the same scope as described below, and use `data_state: "final"`. Inspect `preliminary_data_possible` in every analytics response even when final data was requested; if true, withhold movement classifications and recommendations based on that response, stop further diagnostic reads, and keep independently finalized digest evidence separate.
6. Only drill into observed movers when the extra read could change a decision and quota permits. For an exact page, use `insights.page_queries` with the original `page_url`, query topic (if any), search surface, dates and supported searcher filters. For an exact query, use `analytics.query` with the original query equality and all other filters, not a substring-only helper; avoid a redundant drilldown when both page and query are exact. If an insight tool cannot preserve the original scope, do not silently broaden or narrow it.

## Carry scope into a follow-up

The digest accepts convenient top-level selectors; `analytics.query` and `analytics.compare` take them inside `dimension_filter_groups`. Use a single AND group: exact page/query selectors become `equals` filters (preserve case and text), substring selectors become `contains` filters, singular country/device values become uppercase `equals` filters, and plural country/device values become uppercase `filterLists`. Omit absent selectors; omit the whole group for an unfiltered digest. For example, a digest for `page_url: "https://example.com/de/pricing/"`, `query: "Technical SEO"`, `countries: ["DEU", "AUT"]` and `devices: ["mobile", "desktop"]` maps to the following `dimension_filter_groups` value for both follow-up tools:

```json
[{"groupType":"and","filters":[{"dimension":"page","operator":"equals","expression":"https://example.com/de/pricing/"},{"dimension":"query","operator":"equals","expression":"Technical SEO"}],"filterLists":[{"dimension":"country","expressions":["DEU","AUT"]},{"dimension":"device","expressions":["MOBILE","DESKTOP"]}]}]
```

The example is illustrative, not live property data. Keep the actual `site_url`, search surface, original dates and filters from the digest. For comparisons use the same group in both periods; the combined segment does not establish per-country or per-device attribution. Never replace exact equality with a substring or select only one member of a list.

## Evidence rules

- Search Analytics can return only top rows and does not guarantee every data row. A row missing from one period is not evidence of zero traffic.
- Average position is an aggregate Search Console metric, not a literal current rank or results-page number.
- Separate measured changes from causal hypotheses. Search Console movement alone does not prove that a content edit, algorithm update, competitor, backlink, snippet, or technical change caused it.
- Preserve provider-reported incomplete-data boundaries even for a finalized-only request; requested finality is not proof of actual finality.
- Discover and Google News do not support average position; do not infer it from their rows.
- Explain the applied segment (including searcher country versus page language) and flag any follow-up that cannot preserve the same scope before presenting a comparison.

## Output shape

Lead with the exact property, search surface, segment, date windows and finality, then measured change (only when supported), strongest observed query/page evidence and at most two evidence-backed next actions. For a preliminary or unverified snapshot, omit change and action recommendations. State important data limitations inline. Present the report for human review; do not email, publish or call Search Console write tools.
