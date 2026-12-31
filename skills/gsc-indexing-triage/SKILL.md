---
name: gsc-indexing-triage
description: Diagnose Search Console indexing and sitemap questions with URL Inspection evidence while avoiding unsupported indexing claims or general-purpose Indexing API use.
---

# GSC indexing triage

Use this skill when the user asks whether a URL is indexed, why indexing looks wrong, whether a sitemap is healthy, or whether an eligible URL can use Google's Indexing API.

## Workflow

1. Start read-only. Check `server.capabilities`, use `sites.list` only when the property is unknown, and confirm the exact `site_url` with `sites.get`. Preserve URL spelling and property scope; never switch to a broader property for a result. Stored credentials are not proof of live Google access.
2. For URL-level indexed-state evidence, use `urls.inspect` or `urls.inspect_many`. Treat the result as Google's indexed version of the URL, not a live URL test. A successful response with `inspection_result_omitted` may still contain `index_status_summary` evidence; an unsuccessful inspection is unavailable, never `not_indexed`.
   When the user requests localized inspection evidence, pass their explicit BCP-47 `language_code` (e.g. `de-CH`) to the inspection tool or its guided prompt; default `en-US`. This affects only translatable provider strings, not the URL, page language, Analytics filters or searcher country. Preserve returned labels, and do not assume every field is translated.
   For 2-10 distinct exact URLs in one property, use one ordered batch (or `gsc-index-batch-review` when prompts are supported). Let the server enforce the 20-inspections-per-user-per-day safety guard; retry units are additional and there is no remaining-budget counter. Do not split or repeat a refused batch to evade the guard. Report `index_status_counts` only for successful inspections and keep failures separate. Map `not_indexed_coverage_groups` to the 1-based positions in the original results, preserving exact coverage labels and `unavailable_positions` versus `omitted_positions`. A missing summary is not evidence of zero affected URLs. Prioritize a representative next check for a repeated label without treating it as a confirmed live-page cause.
3. For sitemap state, use `sitemaps.list` or `sitemaps.get`. For a property or sitemap-index review, use `sitemaps.list` with `review_filter: "needs_review"` and `sort_order: "review_priority"` to surface feeds with reported errors, then warnings, pending status or missing download time before pagination; paths break ties. This review order is a heuristic, not evidence of indexing impact. Read `health_summary` for the whole provider-returned collection; `result_page` counts matching rows only. If locating missing evidence is the purpose of the review, use `review_filter: "unknown_fields"` where supported; `with_unknown_fields` counts unique feeds missing one or more error, warning, pending or download fields and can overlap `needs_review`. Unknown does not mean a reported issue. Keep the same filter and sort order across pages, do not add repeated summaries, and do not treat unknown fields or zero matches as proof of health. Treat `lastSubmitted` as the Search Console submission time and `lastDownloaded` as Google's sitemap download time; neither proves a page crawl or index event.
4. If the user previously used the Indexing API, `indexing.status` can read Google's latest successful notification receipt. It is available only in read-write mode and is not an index-coverage or completion report. Diagnosis never authorizes mutations. A separately authorized write must still meet existing access-mode, eligibility and owner-level checks.
5. Use `indexing.request` only for Google's supported content classes: a page with `JobPosting`, or a livestream page with `BroadcastEvent` inside `VideoObject`. The property must satisfy the tool's owner-level authorization checks.
6. Use `indexing.remove` only for a previously eligible Indexing API page after the URL already returns HTTP 404/410 or exposes a robots `noindex` meta directive. Treat the `URL_DELETED` result as a notification receipt, not proof that removal completed.

## Choose the smallest read-only workflow

Retrieving an MCP prompt makes no Google API request. If the client does not expose prompts, use the direct tools below with the same scope and normal provider quota.

| Question | MCP prompt | Direct tools |
| --- | --- | --- |
| Why is this exact URL not indexed? | `gsc-index-status-triage` | `urls.inspect` once with `site_url` and `inspection_url` |
| Which important URLs need attention? | `gsc-index-batch-review` | `urls.inspect_many` once with 2-10 distinct exact URLs |
| Did this exact page lose Search visibility? | `gsc-url-index-visibility-review` | Two matched finalized Analytics reads as below, then URL Inspection only if justified |
| Did Google process the submitted sitemap? | `gsc-sitemap-health-review` | `sitemaps.get` for one known feed, or bounded `sitemaps.list` as above |

Stop on access revocation or quota refusal. Batch inspections reserve one initial unit per URL and run sequentially; do not infer how many retry units were consumed or invent a remaining-budget balance.

## One exact page: traffic versus indexed state

When a user asks whether a landing page's lost visibility is related to indexing, use `gsc-url-index-visibility-review` in prompt-capable clients. Otherwise, follow the direct-tool route below. This read-only cross-check is not a batch indexing audit; do not run it separately for every URL in a batch by default.

1. Verify the exact `site_url` with `sites.get` and retain the exact, property-valid `page_url`. Choose two adjacent seven-day inclusive Pacific windows ending at least three Pacific days before today, within the available Search Analytics history. Preserve the same search surface and exact page filter in both windows.
2. With normal read quota available, call `analytics.query` once per window with `dimensions: []`, `row_limit: 1`, `start_row: 0`, `aggregation_type: "auto"` and `data_state: "final"`. Use Google's case-sensitive page `equals` filter, not a URL substring. The following fictional example is for the later window; for the earlier window change only `start_date` to `2026-10-01` and `end_date` to `2026-10-07`. Replace the illustrative property, URL, dates and query/market scope with the user's confirmed inputs.

```json
{
  "site_url": "sc-domain:example.com",
  "start_date": "2026-10-08",
  "end_date": "2026-10-14",
  "search_type": "web",
  "data_state": "final",
  "aggregation_type": "auto",
  "dimensions": [],
  "row_limit": 1,
  "start_row": 0,
  "dimension_filter_groups": [{
    "groupType": "and",
    "filters": [
      {"dimension": "page", "operator": "equals", "expression": "https://example.com/de/pricing/"},
      {"dimension": "query", "operator": "equals", "expression": "Technical SEO"}
    ],
    "filterLists": [{"dimension": "country", "expressions": ["DEU", "AUT"]}]
  }]
}
```

An optional exact query uses `equals` (case-sensitive) or a query topic uses `contains`, never both. For country/device, use an uppercase `equals` filter for one value or uppercase `filterLists` for multiple values (OR within a dimension, AND across dimensions); omit absent filters. Searcher country is not page language. Do not drop filters to make a request work. Discover, Google News and `webMultimodal` do not support text-query filters; stop rather than broaden the question. Discover and Google News do not report average position. In prompt arguments use `page_url`, optional `query` or `query_contains`, and comma-separated strings for plural `countries`/`devices`, not the direct tool's filter object.

3. Check `preliminary_data_possible` in each response, including empty results. If true, label evidence provisional, withhold movement classifications and recommendations, and stop before optional follow-up reads. Recheck the same scope after finalization. Compare clicks, impressions and CTR only when both finalized aggregate rows exist and `response_aggregation_type` is `byPage` in both responses. Missing aggregate rows are unknown, not measured zero; missing or different aggregation makes the comparison unverified. Report such observations separately, without absolute/percentage differences or index-visibility correlations. For measured zero baselines, do not invent a percentage change.
4. Only when independently useful and authorized, call `urls.inspect` once with the same `site_url` and `inspection_url` equal to the exact page URL. Do not inspect automatically if the analytics evidence is provisional, or repeat a refused inspection. The normal 20-inspections-per-user-per-day safety guard applies; retries consume additional units and no remaining-budget counter is available. If inspection is unavailable, retain the independently observed Analytics evidence.
5. Report the two matched periods and separately report the indexed-version verdict, coverage label, crawl timestamp and canonical pair when available. URL Inspection cannot inherit query, country, device or search-surface scope, is not a live URL test, and cannot prove when or why a traffic change happened or eligibility for a specific Search surface. State one separately justified next check only; never request indexing, remove a URL or change a sitemap as part of this review.

## Discover Search-visible pages

When a user asks which landing pages received Search traffic for a URL section, topic or market, use `gsc-search-visible-pages-review` in prompt-capable clients. Otherwise, verify the exact authorized property with `sites.get` and call `indexing.list_pages` once if normal read quota permits. Despite its tool name, this is a Search Analytics discovery workflow, not index coverage.

For example, the following fictional request finds observed German-section landing pages for one exact query from mobile searchers in Germany or Austria during an explicit inclusive Pacific date range. Replace the illustrative property, dates and filters with the user's confirmed scope.

```json
{
  "site_url": "sc-domain:example.com",
  "start_date": "2026-10-08",
  "end_date": "2026-10-14",
  "search_type": "web",
  "page_contains": "/de/",
  "query": "Technical SEO",
  "countries": ["DEU", "AUT"],
  "device": "mobile",
  "row_limit": 100,
  "start_row": 0
}
```

- Use `page_url` instead of `page_contains` for one exact authorized landing page, or `query_contains` instead of `query` for a topic. Exact page and query values are case-sensitive; never combine either pair. Use `country` or `countries`, and `device` or `devices`, not both forms of either dimension. Plural values describe one combined segment (OR within a dimension, AND across dimensions), not separate country/device measurements. Searcher country is not page language. Do not silently drop filters. Discover, Google News and `webMultimodal` do not support either text-query filter.
- Report the returned property, resolved dates, Search surface, filters, observed page URLs, clicks, impressions, CTR and nullable average position. Missing rows are unknown, not measured zero; query anonymization and source limits can omit traffic. Never label the result a complete list of indexed URLs or treat null position as zero.
- Check `preliminary_data_possible` on every result, including empty responses. If true, label evidence provisional, retain provider metadata, and stop before pagination or optional URL Inspection. Recheck the same scope after finalization. Do not combine incompatible aggregation modes or provisional evidence with finalized observations.
- If `result_page.has_more` is true on finalized evidence, show the next offset and offer a separately authorized continuation. Reuse `next_page_arguments` exactly when present. On an older server without that field, use `result_page.next_start_row`, the returned property and resolved start_date and end_date, plus the same surface, filters and row limit; stop if the cursor is missing or does not advance. Never automatically exhaust pages. Each continuation consumes normal read quota, and pinned dates do not guarantee a complete or immutable dataset.
- Only if a specific exact URL warrants an independently useful indexed-state check, verify URL Inspection permission and quota and call `urls.inspect` once for that URL and the same property. Report its indexed-version evidence separately; it does not inherit the Search Analytics topic, surface or market filters. Never call Search Console write tools in this workflow.

## Safety and provider-truth rules

- For batch `canonical_comparison`, map `matching_positions`, `differing_positions` and `unavailable_positions` to the 1-based ordered successful inspection evidence (failed rows are excluded). Compare exact valid HTTP(S) canonical strings, not resource identity. Missing or invalid pairs and absent summaries are unknown; differing strings may justify a separate live canonical check, not a confirmed cause. Raw values may be omitted for size; never reconstruct them.
- For batch `directive_evidence`, map the independent `robots_txt` and `indexing` position groups to ordered successful inspections. Report crawl disallowance separately from meta-tag or HTTP-header noindex evidence; unavailable or reserved states are unknown, and an absent summary is not proof of no blocks. Allowed observations do not establish current live eligibility or indexing. Choose a representative live check only if separately authorized; do not make more Google requests solely to reconstruct the summary.
- Never present `indexing.request` as a general webpage-submission or faster-indexing tool.
- Never present `indexing.remove` as a general Search Console removal tool; Google's same narrow Indexing API content scope still applies.
- A successful Indexing API notification means Google received the request; it does not guarantee crawling, indexing, or removal.
- `sites.add` adds a property to the connected account's Search Console site set; it does not verify ownership.
- `sites.delete` removes the property from that account's site set; it does not delete the website.
- A page absent from Search Analytics can still be indexed. Use URL Inspection for URL-level index evidence.
- Do not invent identifiers for Search Console platform properties that the current API does not document.

## Output shape

Distinguish the observed provider state from the diagnosis. Give the exact evidence first, then the likely next check or fix, and explicitly label anything that remains a hypothesis.
 For a batch, include one ordered result per requested URL, grouped evidence, uncertainty, and at most one justified next read or separately authorized live check. Do not infer property-wide index coverage from the sample or invoke write tools as part of read-only triage.
