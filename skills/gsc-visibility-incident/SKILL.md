---
name: gsc-visibility-incident
description: Investigate an observed Search Console clicks or impressions drop with a bounded read-only timeline and one evidence-gated follow-up.
---

# GSC visibility incident review

Use this workflow for a sudden visibility decline, including a multilingual URL section or searcher segment. It is not a live indexability test or proof of a penalty.

1. Establish the exact authorized `site_url`. If it is known, do not rediscover it: the timeline verifies the exact property; use `sites.get` separately only if a readiness check is needed before analysis. Otherwise use bounded `sites.list` discovery and have the user select the exact property. Stop on access errors or mismatched property evidence. Do not silently substitute a broader property.
2. Freeze the Search surface, inclusive Pacific-calendar dates and filters. For a known incident, select two equal-length, nonoverlapping 2-31 day baseline and incident windows within a 90-day span, ending at least three Pacific days before today. Keep `page_url` or `page_contains`, `query` or `query_contains`, and singular or plural country/device selectors identical. Exact URLs and queries use case-sensitive equality; a searcher country is not a page language. For `discover`, `googleNews` and `webMultimodal`, do not use unsupported text-query filters; Discover and Google News do not provide average position.
3. If the client supports MCP prompts, retrieve `gsc-visibility-incident-review` with these dates and selectors. Prompt retrieval makes no Google API request. Execute its prepared `diagnostics.incident_timeline` call once with `data_state: "final"`; otherwise use the equivalent direct tool call, as shown below. The timeline verifies the property and uses one initial Analytics read for an unfiltered timeline or two for a filtered timeline (including its unfiltered control). Keep `include_property_aggregate: false` unless a separate aggregate is necessary. Retries consume additional quota. For unknown onset, start with `gsc-daily-onset-review` rather than inventing dates; without prompts, use `analytics.query` with `dimensions: ["date"]`, a bounded 21-day finalized window and identical filters. Stop after that read if dates remain uncertain.
4. Inspect `observation.all_days_reported_and_final`, `daily[].state`, `daily[].preliminary` and `comparison.status`. Only `complete_observed` with all days reported and finalized supports movement interpretation. For a filtered timeline, qualify `property_control` independently before comparing observed movements. Missing dates are unknown, not zero. Stop before optional follow-ups if either relevant comparison lacks adequate finalized evidence; requested `final` is not proof of actual finality.
5. If the evidence warrants further investigation, choose at most one comparison, preserving exact dates, surface and filters. Use `shift_detail: "separate"` for unpinned query/page movement via `diagnostics.query_page_shift` (four initial Analytics reads, one source page); `shift_detail: "query_page"` for paired observations and gains (six reads); or `shift_detail: "country"` / `"device"` for an unpinned grouping using `analytics.compare` (two reads). Never remove a filter just to group by that dimension. Paired movement requires both query and page unpinned and a query-capable surface. If a scope pins a dimension or does not support queries, use only a compatible same-scope comparison or stop. For a direct tool client, build the chosen comparison with the exact same windows and filters, including Google-side `filterLists` for combined searcher segments. If quota or scope cannot be preserved, stop.
6. Interpret only comparable returned keys. One-period-only keys are not measured gains or losses, and grouped samples are not exhaustive property totals. Report actual observed movement, coverage and finality, and separate hypotheses from measurements. Do not infer deindexing or causation; suggest an independently justified exact-URL indexed-state inspection only as a later step, not an automatic additional call. Never call Search Console write tools, including `indexing.request` or `sitemaps.submit`, or publish the report.

## Direct timeline example

Illustrative inputs only: replace the property, dates and scope with the actual authorized values. The `filterLists` values are ORed within the country dimension and ANDed with the URL section. The unfiltered control is not a sum of the segment rows.

```json
{
  "site_url": "sc-domain:example.com",
  "start_date": "2026-10-01",
  "end_date": "2026-10-14",
  "baseline_start_date": "2026-10-01",
  "baseline_end_date": "2026-10-07",
  "incident_start_date": "2026-10-08",
  "incident_end_date": "2026-10-14",
  "search_type": "web",
  "data_state": "final",
  "dimension_filter_groups": [{"groupType":"and","filters":[{"dimension":"page","operator":"contains","expression":"/de/"}],"filterLists":[{"dimension":"country","expressions":["DEU","AUT"]}]}],
  "include_property_aggregate": false
}
```

This example permits a device comparison, but not a country breakdown because countries are already selected. Do not broaden the original scope. See the repository's `docs/visibility-incident-investigation.md` for detailed tool arguments and alternative routes.

## Output shape

Record exact scope and windows; observed clicks/impressions and matched changes when justified; missing/preliminary days, sample and aggregation limits; a separately qualified property control if present; and at most one justified next read or explicit stop reason. Use evidence from the connected property, never the illustrative example, as the report.
