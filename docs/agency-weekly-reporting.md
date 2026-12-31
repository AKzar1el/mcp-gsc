# Read-only weekly Search Console reporting for SEO agencies

This is a repeatable, zero-additional-cost reporting workflow for a consultant or agency already authorized by a client to read its Google Search Console property. It uses mcp-gsc's existing tools, not a fabricated sample account, customer endorsement, automated delivery system, or paid service.

## Connect with least privilege

1. Obtain the client's explicit authorization to view its Search Console data and use it in your chosen MCP client. The Google account signing in must already have permission for the client's property. Never request or copy a client's Google password, OAuth token, or API secret.
2. Follow [SETUP.md](../SETUP.md) for your own Google OAuth configuration. For a new local launcher session, explicitly select `GSC_ACCESS_MODE=readonly` before starting `npx -y @digestseo/mcp-gsc`. On Windows PowerShell, use `$env:GSC_ACCESS_MODE = 'readonly'`, then start the launcher. New self-hosting templates also choose read-only access; an existing deployment without this setting retains its backward-compatible read-write mode.
3. Connect to your own `/mcp` endpoint, complete the normal Google OAuth consent, and review the tool catalog. The read-only mode omits property, sitemap, and Indexing API mutation tools. Do not change the access mode of an existing deployment or reconnect another client's account without its approval.
4. If the client already supplied an exact authorized property identifier, confirm it directly with `sites.get`. Otherwise use `sites.list` for bounded discovery, ask the client to select the authorized identifier, then confirm it with `sites.get`. Preserve the returned `siteUrl` exactly (e.g. `sc-domain:example.com`); do not substitute a different host, protocol, or client's property. Separate each client's reporting session and output.

The procedure below calls read-only MCP tools and contains no outbound email, posting, export, or upload step: **no client data is transmitted outside the selected MCP connection by this workflow**. The selected MCP host, model provider, and Google still process data according to their respective policies; inspect those policies and your client agreement before using real client data or sharing a finished report.

## Repeatable weekly prompt sequence

Replace the placeholders with values from Google's actual tool responses. The example property below is a placeholder, not a claim about a real client or live metrics.

### 1. Confirm the property

> Check `server.capabilities`, then use `sites.get` directly for the exact authorized property `sc-domain:example.com`. Confirm the returned identifier and verified read permission. If access is unverified, unknown or the request fails, stop. Do not list or report on another property as a substitute. Do not invoke write tools.

### 2. Generate the weekly first draft

In a prompt-capable client, retrieve `gsc-weekly-client-report` with the exact property and selected scope. For landing-page movement, supply the prompt argument `include_page_movers` as the string `"true"` (default `"false"`); the prompt passes the corresponding boolean to `reports.weekly_digest`. Prompt retrieval does not contact Google. The initial digest reserves six instead of five finalized Search Analytics requests, still three preliminary; if the advertised tool does not support requested page movement, report that limitation rather than silently rerunning a different report.

> Call `reports.weekly_digest` once for `site_url: "sc-domain:example.com"`. Use the default `end_date` (normally three days before today's Search Console Pacific Time date) for usually-complete data. Return the actual date range and the digest without inventing missing metrics, causes, rankings, or recommendations.

The digest makes five Search Analytics queries for a finalized week (three for an explicitly preliminary snapshot) against the shared quota and has a separate hourly limit. Avoid repeatedly running it to produce multiple cosmetic versions. Its queries can request preliminary-capable data; a default end date is not a guarantee that every returned value is finalized.

**Optional landing-page movement:** If the client needs to know which observed pages gained or lost clicks or impressions, set `include_page_movers: true` on the initial `reports.weekly_digest` call. This reserves six instead of five finalized Search Analytics requests, reusing the current up-to-10-page sample and fetching the equivalent previous-week sample with identical search surface and filters. The report compares only exact, uniquely identified pages present in both samples, showing the largest observed gains and losses by clicks and impressions and the number of comparable pages. It separately counts unique exact pages observed in only one sample, with up to three examples per period ranked by observed impressions. Use those examples to select a same-scope follow-up only if it would change a decision; do not describe them as new or lost traffic. Missing or duplicate keys do not imply zero traffic; this is a bounded sample, not a complete page audit or causal attribution. Preliminary snapshots still reserve three requests and omit movement. If Google reports an incomplete boundary or page aggregation modes conflict, the affected page movement and one-sided evidence section is withheld. Use the same-scope `analytics.compare` only if a broader separately justified comparison would change the decision.

**Optional section-level report:** For a multilingual site, call `reports.weekly_digest` with the same exact `site_url` and, for example, `page_contains: "/de/"`. This applies the page-URL substring filter to the digest's totals, query movers, and page rows, and labels the report as filtered rather than property-wide. The filter matches URLs containing the supplied text; it does not identify a language automatically or guarantee that all matching URLs are German. Check the actual URL structure first. A filtered digest makes the same number of Search Analytics requests as an unfiltered digest, but each separate invocation still consumes its own quota allowance.

**Optional exact-page report:** To report on one authorized landing page without merging similarly named sibling URLs, select the exact `site_url: "sc-domain:example.com"` and `page_url: "https://blog.example.com/pricing"` (illustrative values). The server validates that the URL belongs to the selected property, then applies a **case-sensitive** Google-side page-equals filter to every digest request before aggregation. A Domain property can span multiple hosts; do not replace the full URL with a path or assume that `shop.example.com/pricing` is the same page. Never combine `page_url` with `page_contains`. An exact-page report is not property-wide and consumes the same five finalized or three preliminary Search Analytics requests as any other single digest call; the separate hourly and shared quota limits still apply.

**Optional search-surface report:** Supply `search_type: "image"`, `"video"`, or `"news"` when the client needs performance for that specific Search Console surface instead of the default `"web"`. The `"news"` value is the Google Search News tab, not the Google News app; Discover and Google News reports cannot provide the query-based movers used here. Every request in the digest uses the same selected type, and the report labels that scope. Non-Web reports refrain from Web-specific SEO prescriptions until the underlying query/page evidence is reviewed. You can combine `search_type` and `page_contains`, without changing the number of Google requests.

**Optional device-scoped report:** Supply `device: "mobile"`, `"desktop"`, or `"tablet"` to the digest when the client needs performance for one device category. You can combine this with `search_type` and `page_contains`. All digest requests apply the same Google-side device filter (MOBILE, DESKTOP, or TABLET), so the resulting metrics are for that device only. A device-scoped digest is **not** interchangeable with an all-device report. Each new invocation still consumes its normal shared Search Analytics quota.

**Optional country-scoped report:** Supply `country: "SVN"` for searches attributed to Slovenia, or `"DEU"` for Germany. Use the three-letter ISO 3166-1 alpha-3 country code (case-insensitive input), not a two-letter locale like `sl` or `de`. This filter identifies the **searcher's country**, not the language of a page or the `/sl/` URL section. It combines with `device`, `page_contains`, `query_contains` and `search_type` across the same five finalized (or three preliminary) requests, without adding Google calls. Country-scoped totals are not property-wide; do not infer country from the URL path.

**Optional topic report:** Supply `query_contains: "technical seo"` to see only Search Console query topics containing that phrase. Matching queries can be omitted or anonymized by Google. Do not treat the resulting totals as sitewide or compare them with an unfiltered report.

**Optional exact-query report:** Supply `query: "Technical SEO"` instead of `query_contains` in `reports.weekly_digest` or `gsc-weekly-client-report`. The exact query is preserved verbatim and matched at Google with case-sensitive equality on every request. Keep that query equality and the original page, searcher, date and surface scopes in `analytics.query` and `analytics.compare` follow-ups. Do not replace it with a substring filter, including when drilling into a page. The same five finalized or three preliminary requests apply; missing or anonymized queries remain unknown.

### 3. Reconcile client-facing performance and movers

Structured MCP clients can reuse the digest's `scope` object instead of reconstructing selectors from Markdown. It contains the exact `site_url`, `search_type`, inclusive Pacific `current_period` and `previous_period` (null when not requested), requested `data_state`, and `dimension_filter_groups` ready to pass unchanged to `analytics.query` or `analytics.compare`. An empty filter array means no selectors. A `comparison_status` of `finalized_comparison` permits aggregate week-over-week interpretation; `preliminary_snapshot`, `finality_unverified`, and `missing_aggregate` do not. This metadata makes no additional Google requests and is not authorization for automatic follow-ups or proof of exhaustive coverage. The Markdown report is unchanged.

Use `aggregate_evidence.current` and `aggregate_evidence.previous` for numeric reporting or charts without parsing rounded Markdown. Each observed aggregate contains `clicks`, `impressions`, `ctr` (fraction, not percent), and `position` (average position). An absent row is null, not zero; CTR and position are null when unavailable (including zero recorded impressions). Preliminary or finality-unverified snapshots withhold the previous aggregate. Only `finalized_comparison` returns `aggregate_evidence.change`: signed current-minus-previous click and impression deltas, CTR percentage-point delta, and average-position delta (negative means lower observed average position, not a live ranking). CTR and position deltas remain null when either input is unavailable. These values reuse the digest's existing aggregate reads. If they answer the reporting question, skip redundant aggregate queries.

With `include_page_movers: true`, use `page_movement_evidence` for the landing-page comparison without parsing Markdown. It reports distinct identified page counts for each bounded sample, `matched_page_count` for exact unique pages observed in both, and `selected_movers` containing the exact URL, both observed click/impression counts and signed current-minus-previous deltas for up to two gains and losses per metric (deduplicated). `current_only` and `previous_only` each contain a count and up to three impression-ranked examples with only that period's observed metrics. These are follow-up candidates, not new or lost traffic. Empty selected movers do not mean property-wide stability. The field is null when not requested or when preliminary data, unverified finality, missing aggregates or conflicting page aggregation prevent comparison. No additional Google requests are made for this structured output.

> Only if additional independently justified evidence would change a decision and normal read quota permits, use `analytics.query` with `dimensions: []` and `data_state: "final"` for matched-scope totals (site-wide only if unfiltered), or `analytics.compare` with `start_date_a`, `end_date_a`, `start_date_b`, `end_date_b`, `dimension: "query"` or `"page"`, and `data_state: "final"` for row-level movement. Preserve the digest's exact windows, search type and filters. Do not repeat evidence already supplied by the digest. For preliminary, finality-unverified or missing-aggregate reports, withhold movement conclusions and stop before optional follow-ups. Clearly identify preliminary or mismatched date states; do not quietly mix them.

When using `analytics.compare`, save its structured `scope` alongside the result instead of parsing `comparison_note`: it records the property, grouping dimension, Search surface, requested data state, both inclusive Pacific date windows and ranking mode. It intentionally reports only the number of Google-side filter groups, not their expressions. Keep the original authorized request filters separately; equal group counts do not prove equal scope and this metadata alone cannot recreate a filtered request. Continue to check `preliminary_data_possible`, `period_comparability`, source coverage and `result_page` before reporting movement or spending quota on another page.

The unfiltered default steps above produce **property-wide, all-device Web** comparisons. Preserve the digest's exact `site_url`, date windows, `search_type`, `page_url` or `page_contains`, `device` or `devices`, `query` or `query_contains`, `country` or `countries` and data-state interpretation when comparing totals or movers. If the digest used a non-default search type, pass that same type to both follow-up tools; never compare Image/Video/News-tab totals to Web totals as though they were the same population. If it used an exact page, a URL section, an exact query or a query topic, both tools need the corresponding Google-side page or query filter. **Both `analytics.query` and `analytics.compare` must preserve the same device filter** whenever the digest selected a device; never compare device-scoped totals with all-device totals. Likewise, both must preserve any country filter before claiming geographic trends.

For the exact-page example, add this AND filter group to **both** `analytics.query` and `analytics.compare`, keeping the same authorized property, search surface, finalized nonoverlapping periods and any additional original query, country or device filters:

```json
[{"groupType":"and","filters":[{"dimension":"page","operator":"equals","expression":"https://blog.example.com/pricing"}]}]
```

Never replace the exact page filter with `page_contains` in a follow-up: substring matches can include sibling URLs and silently broaden the report. If a query or device/country scope was selected for the digest, append its identical Google-side filters to this group; for plural countries/devices, use the original `filterLists` values rather than silently choosing one. Treat all resulting totals and query movers as scoped to that exact URL and searcher segment, not the full property. A further `insights.page_queries` investigation is appropriate only if it can preserve the same exact `page_url` and selected scope, with its own read quota. For an exact query, use `analytics.query` with the original equality filter instead, and avoid a redundant drilldown when both the page and query are already exact.

For the exact-query example, add this AND group to both follow-ups as `dimension_filter_groups`, retaining all other original filters in the same group:

```json
[{"groupType":"and","filters":[{"dimension":"query","operator":"equals","expression":"Technical SEO"}]}]
```

Keep the original spelling and case. Do not add a `query_contains` filter or broaden the equality to a substring. Use the page dimension for an independently justified landing-page comparison within that query; an exact query is not a list of related queries.

For a `/de/` **mobile-only** digest, combine the page and device filters in one AND group, passing the same `dimension_filter_groups` value to `analytics.query` and `analytics.compare` (for both periods). When also filtering by searcher country `DEU` and query topic `seo`, append both filters to that same group:

```json
[{"groupType":"and","filters":[{"dimension":"page","operator":"contains","expression":"/de/"},{"dimension":"device","operator":"equals","expression":"MOBILE"},{"dimension":"query","operator":"contains","expression":"seo"},{"dimension":"country","operator":"equals","expression":"DEU"}]}]
```

Omit any filter that the original digest did not use. If none is selected, omit `dimension_filter_groups`. Use `dimensions: []` for the matched-scope totals and `dimension: "query"` for the matched-scope query comparison. Keep the exact dates, search type, and data state aligned with the digest. If a follow-up tool cannot apply equivalent filters, **do not** directly compare its all-device or property-wide values with scoped digest metrics. A filter on full page URLs is not a substitute for verifying the client's actual locale URL patterns, and a country code is not a page-language identifier.

For a combined searcher segment, a digest with `countries: ["DEU", "AUT"]`, `devices: ["mobile", "desktop"]` and `page_contains: "/de/"` can be followed by an **independently justified** `analytics.compare` across two equal-length, nonoverlapping finalized Pacific-date windows using the same `site_url` and `search_type`. Unlike the digest, `analytics.compare` takes the lists inside `dimension_filter_groups`, not as top-level `countries` or `devices` arguments. Pass the following one AND group **identically to both comparison periods**:

```json
[{"groupType":"and","filters":[{"dimension":"page","operator":"contains","expression":"/de/"}],"filterLists":[{"dimension":"country","expressions":["DEU","AUT"]},{"dimension":"device","expressions":["MOBILE","DESKTOP"]}]}]
```

Within each list, Google ORs values; across lists and the page filter it ANDs dimensions. Retain any original `query_contains` as a query-contains filter or `query` as a case-sensitive query-equals filter; do not combine a singular country/device equals filter with a list for that dimension. Compare only query or page keys observed in **both** bounded period samples; missing rows are not measured zero, and a combined segment cannot be attributed to individual countries or devices. The extra comparison uses its normal two Search Analytics requests plus any charged retries. A preliminary digest does not justify finalized trend claims without independently matched finalized periods.

> For the most important page behind a reported mover, use `insights.page_queries` with its exact URL, and include only the supporting observed query/page rows. Where the question is query-first, `insights.query_pages` may be more suitable. For an exact-query report, use `analytics.query` with the original query equality and all other selected filters, including exact page equality when supplied, rather than broadening the scope. If there are no comparable returned rows, withhold any claim of a measured gain or loss for that row.

The comparison tool covers only keys present in both bounded period responses. **A missing row is not zero**. Google's Search Analytics API may return top rows rather than a complete dataset. Average position is an aggregate metric, not a current SERP rank or an exact page placement. A change in clicks or impressions does not establish that an SEO edit, algorithm change, or competitor caused it.

The digest already includes current-period CTR and average Search Console position for returned landing pages, including its zero-click page candidates. These figures come from the same bounded page response, not an additional API read. CTR is unavailable with zero impressions; position is unavailable without an impression-backed provider value. Use the context to decide whether a scoped query/page follow-up is worthwhile, not as evidence of page-level week-over-week movement or a reason to edit a snippet automatically. In a preliminary or incomplete snapshot, treat the metrics as observations only.

### 4. Prepare a human-reviewed report

Use this reusable skeleton, filling values only from independently returned tool data:

| Section | Client-facing content |
|---|---|
| Client property | `[exact Google siteUrl]` |
| Report scope | `[search type, device(s), searcher country/countries, exact query or query topic, page URL scope and limitations; state unfiltered where applicable]` |
| Reporting period | `[current dates, Search Console Pacific Time]` vs. `[previous dates]` |
| Consistently scoped totals | `[measured clicks and impressions, source, data_state, search type and matching page/query/country/device filters if used]` |
| Query/page movement | `[observed comparable rows, or insufficient comparable data]` |
| One priority action | `[specific, evidence-linked recommendation or no action justified]` |
| Method and limitations | `[Search Analytics row coverage, freshness, average-position caveats]` |
| Owner review | `[reviewer and approval status; never fabricated]` |

Review the property, dates, metric definitions, privacy requirements, and factual support before sending any client-facing document yourself. This workflow does not send a message or claim the report was delivered. If an indexing question matters, use `urls.inspect` only with a permitted URL and state that it reports Google's indexed version, **not** a live URL test.

## Acceptance checklist

- A permitted client account returns the exact property with verified read permission through `sites.get`; use `sites.list` for discovery only when the authorized identifier is not yet known. The server exposes only read-capable tools under `readonly`.
- One `reports.weekly_digest` call produces a dated draft; reuse its evidence before considering a separately justified `analytics.query` with empty dimensions for totals or `analytics.compare` with matching periods/data state. When `page_url`, `page_contains`, `device`, `devices`, `query`, `query_contains`, `country` or `countries` is selected, both follow-ups preserve equivalent filters, including case-sensitive query equality and combined searcher segments where selected. All figures are labeled with their actual scope rather than property-wide or all-device.
- Important movers are supported by actual same-scope evidence from `insights.page_queries` or, for an exact-query report, `analytics.query` with the original equality and other filters; absent rows, unsupported causal claims, unmeasured conversions, and unverified business value are excluded.
- The final client report has a truthful methodology note, no invented customer outcomes, and requires human approval before any external delivery.
