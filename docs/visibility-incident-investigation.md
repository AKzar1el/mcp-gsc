# Investigate a Search Console visibility incident

This is a **read-only decision path** for a sudden drop in Search Console clicks or impressions. It connects the incident timeline, query/page shift diagnostic and existing mcp-gsc prompts without treating an apparent drop as proof of deindexing, an algorithm penalty, or a site defect. It is also useful when a multilingual website loses traffic in only one URL section or searcher market.

Start with the MCP prompt **`gsc-visibility-incident-review`** when the baseline and incident dates are known. Supply the exact property, four inclusive Pacific date bounds (equal nonoverlapping 2-31 day windows within a 90-day span), and any URL/query or searcher scope. The prompt prepares concrete timeline arguments and at most one conditional comparison without making Google API calls. It keeps exact selectors intact, rejects incompatible scopes, and withholds follow-ups unless the timeline establishes complete finalized observed evidence.

The prompts are discoverable through MCP `prompts/list` and `prompts/get` in compatible clients. Retrieving a prompt makes **no Google API call**; executing its recommended tools uses ordinary Search Analytics or URL Inspection quotas. A client without prompt support can follow the same steps using the read-only tools in the [README](../README.md#tools).

## 1. Freeze the evidence boundary

Before any Search Analytics request, record:

| Field | Required decision |
| --- | --- |
| Property | One exact `site_url` returned by `sites.list` and accessible via `sites.get`. A `sc-domain:` property includes subdomains and protocols; a URL-prefix property has a narrower scope. |
| Search surface | Keep Web (`web`), Image (`image`), Video (`video`), or Search News tab (`news`) separate. The timeline also supports `discover`, `googleNews` and `webMultimodal`; those surfaces do not support the query/page shift diagnostic. Discover and Google News do not provide average position. |
| Dates | Record the Pacific-calendar date ranges and whether each is finalized. For finalized review, use an end date at least three Pacific days before today; recent values may be preliminary or missing. |
| Filters | Fix the same exact page or URL section, exact query or query topic (where supported), and searcher `country`/`countries` and `device`/`devices` in every comparison. Searcher country is **not** inferred from page language. |
| Baseline | Compare equal-length, nonoverlapping periods for the same property, surface and Google-side filters. A three-day signal is not automatically a seven-day trend. |

Check `server.capabilities` for access mode, then `sites.get` for the exact property. These checks do not verify that Search Analytics data exists or that historical credentials remain valid; the provider request must still succeed. Never switch to a broader property because the requested one has sparse data.

## 2. Find when the change appeared

Use **`diagnostics.incident_timeline`** when a specific baseline and suspected incident window are known, or when you need an explicit chronology of omitted versus measured-zero days. It verifies the exact property and reads 4-90 inclusive Pacific dates. Supply all four baseline/incident bounds (nonoverlapping, at least two days each), or omit all four for automatic halves. Prefer equal-length finalized windows. For a simple unsegmented onset review, `gsc-daily-onset-review` is a lighter alternative: its optional `lookback_days` chooses 14, 21 (default), or 35 finalized days for one date-grouped `analytics.query`.

### Example: a localized visibility incident

Call `diagnostics.incident_timeline` with arguments like these (replace the example property and dates with the authorized scope):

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
  "dimension_filter_groups": [{
    "groupType": "and",
    "filters": [
      {"dimension": "page", "operator": "contains", "expression": "/de/"},
      {"dimension": "device", "operator": "equals", "expression": "MOBILE"}
    ],
    "filterLists": [{"dimension": "country", "expressions": ["DEU", "AUT"]}]
  }],
  "include_property_aggregate": false
}
```

This reserves one property verification and two initial Search Analytics reads (segment daily plus unfiltered daily control). An unsegmented timeline uses one analytics read; `include_property_aggregate: true` adds one more. Retries consume additional quota. The unfiltered control helps distinguish a missing segment date from a missing property-level date; it is not the segment's traffic or an attribution of cause. Keep the aggregate off unless separate property-wide totals would change the decision.

For a filtered timeline, `property_control.baseline`, `property_control.incident` and `property_control.comparison` summarize that existing unfiltered daily read over the same windows and search surface, with no additional request. Check the control's own `comparison.status` and observed, omitted and preliminary day counts independently of the segment. When both comparisons are complete and finalized, a hypothetical 90% segment impression decline alongside a 10% unfiltered property decline is evidence of different observed movement, not proof of cause or the segment's share of property traffic. Do not subtract totals across scopes. If the control is incomplete, report that limitation instead. Unfiltered timelines return `property_control: null`.

Read `observation.all_days_reported_and_final`, `daily[].state`, `daily[].preliminary` and `comparison.status` before interpreting changes. Only `complete_observed` with finalized dates supports a complete observed-window comparison; even then provider exhaustiveness is not guaranteed. A `partial_observed` comparison is descriptive only; `insufficient_observations` is a stop. A provider incomplete boundary can override requested `data_state: "final"`. Treat `change_points` as candidate dates, never proof of a penalty or algorithm update.

Each `change_points` entry includes `preceding_observations` (three dates) and `following_observations` (two dates), with exact observed daily impressions from the same timeline scope. These are the values used to calculate the two medians and percentage change; no extra Google read is needed. The candidate `date` starts the following two-day window, not necessarily the first day impressions changed. For example, three prior days at 100 impressions followed by 100 and 0 produce a candidate decline of 50% even though the first lower day is the second following date. A measured zero can support a candidate; an omitted or preliminary date cannot. Cite the actual dates and counts rather than reporting the heuristic date as a confirmed onset.

Record the first *observed* lower day, the last comparable earlier day, the number of returned dates and any gaps. Search Console may omit days and return incomplete data. Missing days are **unknown, not zero**; do not sum incomplete returned days as verified full-week totals or claim an exact onset when the relevant dates are absent.

If the window contains too few comparable returned dates, stop with **insufficient timeline evidence**. Do not spend further quotas chasing a causal explanation before verifying the baseline.

## 3. Localize the affected traffic, one question at a time

Choose the first relevant branch below rather than invoking every tool or prompt. Do not proceed from provisional or insufficient timeline evidence:

| Question | Read-only workflow | What it can establish |
| --- | --- | --- |
| Is this a general Web/Image/Video/News-tab decline or one scoped segment? | `gsc-traffic-drop-triage` | Matched-period observations and a prioritized follow-up. Country/device lists use identical Google-side `filterLists`; direct page/query drilldowns can preserve lists when exact date, search surface and filters match. |
| Did the observed mix of queries and landing pages shift together? | `diagnostics.query_page_shift` | Matched exact keys, measured common-key changes and separate one-period-only observations across query, page and optional query-page views. Use when both perspectives inform the decision. |
| Which observed search queries changed? | `gsc-query-cohort-review` | Changes only for query rows returned in both finalized seven-day samples. Do **not** use a query workflow for Discover, Google News app or `webMultimodal`. |
| Which observed landing pages changed? | `gsc-page-cohort-review` | Changes only for returned common page URLs; supports `webMultimodal` page analysis without a text-query drilldown. |
| Is the change concentrated in searcher geography? | `gsc-country-movement-review` | An observed country breakdown, **not** URL-language attribution or a complete country census. |

### Continue the same example only if the timeline justifies both query and page evidence

Call `diagnostics.query_page_shift` with the same scope and the two explicitly selected windows:

```json
{
  "site_url": "sc-domain:example.com",
  "earlier_start": "2026-10-01",
  "earlier_end": "2026-10-07",
  "later_start": "2026-10-08",
  "later_end": "2026-10-14",
  "search_type": "web",
  "data_state": "final",
  "page_contains": "/de/",
  "countries": ["DEU", "AUT"],
  "device": "mobile",
  "include_query_page": false,
  "source_rows_per_page": 100,
  "source_pages": 1,
  "result_limit": 5
}
```

This reserves four initial analytics calls (two dimensions x two periods x one source page); enabling `include_query_page` increases the reservation to six, and two source pages doubles either reservation. Each period is limited to 31 days. Prefer a single cohort review when only queries or only pages matter. Check top-level and per-analysis `preliminary_data_possible`, aggregation compatibility and source coverage before ranking any change. Never sum query, page and query-page samples: they overlap. One-period-only keys are not measured gains or losses.

For a suspected landing-page visibility shift across multiple queries and pages, retrieve `gsc-visibility-incident-review` with `shift_detail: "query_page"`. The prompt retains the same timeline and finality gate, then prepares one conditional six-read shift comparison with `include_query_page: true` and `include_gains: true`. Gain rankings add no provider requests. Both query and page dimensions must remain unpinned (topic and section substrings are fine), and the surface must support query grouping. Exact-query or exact-page investigations should use the existing cheaper single-dimension follow-up. Do not interpret opposing changes in returned query-page pairs as proof that one URL replaced another. Omitting `shift_detail` preserves the default four-read, separate-dimension follow-up; prompt retrieval itself remains free of Google calls.

If the question is geographic or device concentration rather than query/page movement, retrieve the same prompt with `shift_detail: "country"` or `shift_detail: "device"`. After the same complete, finalized timeline gate, the prompt prepares one `analytics.compare` call (two initial Analytics reads) with the original baseline and incident windows, even when those windows are not adjacent seven-day weeks. It ranks up to ten returned common countries or three returned common devices by absolute impression movement; missing rows remain unknown. The selected grouping dimension must not already have a singular or list filter. Other filters, including exact URL/query equality and country/device lists on the other dimension, stay identical in both periods. Both options support all timeline search surfaces, including Discover, Google News and `webMultimodal`; they do not enable unsupported text-query filters or average position. For the localized example above, a country breakdown requires omitting the country list from the initial scope; a device breakdown requires omitting the device filter. Do not remove filters from an existing timeline just to obtain a comparison. Neither option establishes URL language, a crawler-device problem or causation.

For an exact URL, use a timeline page `equals` filter and the shift's property-validated `page_url`, not `page_contains`. For an exact query, use a timeline query `equals` filter and the shift's `query`, not `query_contains`. Preserve the exact case-sensitive text; for substring scope use `contains` on both sides. If the timeline uses a filter the shift tool cannot express (such as search appearance or branded classification), choose a compatible scoped read instead or stop. Never drop a filter just to use the diagnostic.

Keep the property, finalized date boundary, search surface, URL/query scope and applicable country/device scope identical between follow-ups. A combined `countries` or `devices` filter is **one combined segment**, not separately measured countries/devices. Do not silently replace list filters with single-value filters, widen the property, or compare overlapping Search surfaces. Every extra read or retry uses the server's normal quotas.

Top-row sampling can change between periods. A query or page returned in only one period is a **follow-up lead**, not confirmed gained/lost traffic, zero impressions, deindexing or an algorithm penalty. A lower aggregate can coexist with different sampled top rows; do not attribute the entire aggregate change to those rows.

## 4. Inspect an exact URL only when indexing evidence changes the decision

If an actual returned page merits indexing investigation, use **`gsc-index-status-triage`** for that exact authorized property and `inspection_url`. This can guide one `urls.inspect` call about Google's indexed version. It is **not** a live fetch or an indexability test of the current page. For 2-10 distinct URLs in the same property, `gsc-index-batch-review` has separate daily and per-URL quota safeguards; avoid bulk inspection without a concrete need.

Use **`gsc-sitemap-health-review`** only for a hypothesis involving submitted sitemap processing. Sitemap submission/download dates, Search Analytics omissions and URL Inspection results are different signals; none alone proves why impressions changed. A separate authorized live HTTP/canonical/robots check may be needed to substantiate a technical hypothesis.

Do not call `indexing.request`, `indexing.remove`, `sitemaps.submit`, `sitemaps.delete`, or any other write tool while following this playbook. No step guarantees that Google will index, rank or restore traffic.

## 5. Finish with a short, auditable incident record

Use the following structure, including when the evidence is inconclusive:

| Field | Record |
| --- | --- |
| Exact scope | Property, surface, date windows, exact or substring URL/query scope, country/device filters, `data_state` |
| Observed signal | Actual clicks and impressions, comparable dates/rows, and the magnitude of any matched change |
| Coverage | Missing dates, incomplete top-row samples, unavailable position or other unverified data |
| Attribution | Affected *observed* queries, pages or searcher countries; clearly separate hypotheses from confirmed measurements |
| Follow-up | One highest-value additional **read-only** check, its quota cost, or an explicit stop reason |

**Stop conditions:** revoked access or wrong property; no sufficiently comparable finalized dates; exhausted API/inspection budget; scope cannot be preserved in a proposed helper; unsupported Search surface or missing query dimension; data only supports a hypothesis, not a conclusion. Do not turn a lack of evidence into an SEO fix recommendation.

### Example request for an MCP-capable assistant

> Investigate an observed Search Console impressions decline using only my connected mcp-gsc read tools. First resolve the exact property; ask for a property only if it cannot be resolved. Use finalized Pacific-calendar windows and keep the same Search surface and filters throughout. Start with `diagnostics.incident_timeline` (or `gsc-daily-onset-review` for a simple onset question), then choose **at most one** of query/page shift, traffic-drop triage, query cohort, page cohort or country movement based on comparable returned evidence and quota. Stop before follow-up on provisional or insufficient evidence. Do not interpret missing rows as zero, infer a penalty or deindexing, or make any write, deployment or publication. End with measured changes, unknowns and one safe next check.

This is a guided investigation, **not** an automated monitor, a diagnosis of any named site, or evidence of a customer outcome. Prompt support depends on the MCP client, and live Google results are only available when the connected user authorizes and runs the read calls.
