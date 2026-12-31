# Triage a small group of non-indexed URLs

This read-only workflow turns a short, user-selected list of Search Console URLs into a prioritized investigation queue. It is useful when several important URLs appear under the same coverage label, or a sitemap warning coincides with a visibility incident. It is not a site-wide indexing audit or a way to request indexing.

## 1. Select the property and bound the sample

Use `GSC_ACCESS_MODE=readonly` for a new local connection. Check `server.capabilities`, then use `sites.list` if the property is unknown and `sites.get` for the exact authorized `site_url`. Do not widen a URL-prefix property to a domain property without authorization. Select 2-10 distinct exact URLs from the user's own report or investigation; retain case, trailing slash and URL order. One URL only needs `urls.inspect`.

Use `gsc-index-batch-review` if the client exposes MCP prompts. Its `inspection_urls` prompt argument is a newline-separated string or JSON-array string, not an array. Prompt retrieval does not contact Google. In clients without prompts, call `urls.inspect_many` directly with the following shape, replacing the fictional example URLs with the user's exact authorized URLs:

```json
{
  "site_url": "sc-domain:example.com",
  "inspection_urls": [
    "https://example.com/guide/a/",
    "https://example.com/guide/b/",
    "https://example.com/guide/c/",
    "https://example.com/guide/d/",
    "https://example.com/guide/e/",
    "https://example.com/guide/f/"
  ]
}
```

Make one batch call. The server inspects sequentially, reserves one initial safety-budget unit per URL and enforces a 20-inspections-per-user-per-day guard; retries consume extra units. There is no remaining-budget counter in capabilities. If authorization or the safety budget prevents the call, stop; do not split the batch to evade the guard. Google quota can also stop the remaining inspections.

For a localized review, pass the optional `language_code` (for example `de-CH` or `sl-SI`) to `gsc-index-batch-review`, `gsc-index-status-triage` or `gsc-url-index-visibility-review`. The guided request preserves that exact BCP-47 tag for the corresponding `urls.inspect_many` or `urls.inspect` call; direct-tool clients can pass it themselves. The default remains `en-US`. This selects the requested language for translatable Google response strings, not page language, searcher country or an Analytics filter. Keep returned coverage labels as evidence; translation of every field is not guaranteed.

## 2. Read the ordered results before grouping

Here is an **illustrative, fabricated response summary**, not a live Search Console result. Real batches may lack any of the optional fields or contain different labels.

| Result position | Exact URL suffix | Observed state | Coverage label or limitation |
| --- | --- | --- | --- |
| 1 | `/guide/a/` | not_indexed | Crawled - currently not indexed |
| 2 | `/guide/b/` | indexed | Indexed-version evidence |
| 3 | `/guide/c/` | not_indexed | Crawled - currently not indexed |
| 4 | `/guide/d/` | unknown | No decisive verdict |
| 5 | `/guide/e/` | not_indexed | Coverage label unavailable |
| 6 | `/guide/f/` | failed | Inspection unavailable |

The corresponding illustrative counts and groups would be:

```json
{
  "requested_count": 6,
  "succeeded_count": 5,
  "failed_count": 1,
  "index_status_counts": {"indexed": 1, "not_indexed": 3, "unknown": 1},
  "not_indexed_coverage_groups": {
    "groups": [{
      "coverage_state": "Crawled - currently not indexed",
      "result_positions": [1, 3]
    }],
    "unavailable_positions": [5],
    "omitted_positions": []
  }
}
```

Use `index_status_counts` only for successful inspections. A failed URL is not a non-indexed URL. The positions in `not_indexed_coverage_groups` are 1-based positions in the original ordered `results`, not a new ranking of URLs. Keep exact provider labels separate; unavailable and budget-omitted labels are distinct, and a missing group summary is not evidence of zero affected URLs. When raw detail is omitted, the compact `index_status_summary` may still be available.

## 3. Choose one useful next check

When `canonical_comparison` is present, map its `matching_positions`, `differing_positions` and `unavailable_positions` to the same 1-based ordered results. These lists compare exact valid HTTP(S) Google-selected and user-declared canonical strings from successful inspections, not failed requests. Invalid or missing pairs are unavailable; an absent summary may reflect the output budget. A differing pair is a signal to review canonical evidence, not proof of distinct resources, an incorrect live directive or the cause of non-indexing. The compact comparison can be available even when raw canonical values are omitted; do not invent those values or automatically repeat the inspection.

When `directive_evidence` is present, its `robots_txt` and `indexing` groups independently partition successful inspection positions. `robots_txt.disallowed_positions` identifies reported crawl blocks; `indexing.meta_tag_blocked_positions` and `indexing.http_header_blocked_positions` distinguish reported meta-tag and HTTP-header noindex evidence. Choose a representative live check for each relevant signal, only if authorized. Allowed positions do not establish that a URL is indexed or currently indexable. Missing, unspecified, reserved and unrecognized provider states are unavailable; failed inspections are excluded. An omitted summary is not evidence that no blocks exist. No additional Google reads are needed.

| Evidence | Next check (hypothesis, not a confirmed cause) |
| --- | --- |
| Repeated `Crawled - currently not indexed` label | Check a representative affected live page and a comparable indexed page, if authorized. Compare current HTTP response, robots/noindex, canonical and content; do not infer a Google penalty. |
| Google-selected canonical differs from user-declared canonical | Compare those exact URLs and current canonical signals. Do not treat the reported canonical as a live redirect or directive. |
| Missing or unclear verdict/label, error, or omitted detail | Record uncertainty and stop rather than inventing the cause or repeating inspection automatically. |
| Evidence points to a sitemap processing issue | Inspect the known submitted feed, or review the relevant provider-returned sitemap collection as described below. |

Google URL Inspection is not a live URL test. Live HTTP/robots/content verification must be a separate authorized operation. Search Analytics row absence does not prove a URL is not indexed.

## 4. Optional sitemap context

Only when sitemap processing evidence would change the next decision, use `sitemaps.get` for one known submitted feed or `sitemaps.list` with the exact property and `review_filter: "needs_review"`. If the submitted sitemap index is known, supply `sitemap_index` to limit the collection. For list results, read `health_summary` once for the provider-returned collection; `result_page` counts matching rows only. Continue with the same filter and `next_start_row` only if a further page is justified, and stop after a bounded review. Do not add repeated summaries across pages. Zero matches and unknown provider fields are not proof of health.

If `health_summary.with_unknown_fields` is nonzero and locating evidence gaps would change the next decision, use `review_filter: "unknown_fields"` with the same exact property and optional sitemap index. It returns feeds missing the error count, warning count, pending status or last download time, not necessarily feeds with a reported issue. The count includes each affected feed once even when several fields are missing; it may overlap `needs_review`. Use the same filter and sort order for any justified continuation. Filtering itself adds no provider reads; each separate list call consumes normal quota. Do not treat unknown fields as zero or change a sitemap merely to fill a missing field.

Reported submission/download timestamps refer to sitemap processing, not page crawls. Submitted URL counts are not indexed counts. A sitemap warning or absent sitemap entry does not establish why a specific page was excluded.

## 5. Produce a small triage brief

Record the exact property and requested URLs, successful/failed/unknown counts, grouped coverage labels with positions and representative URLs, omitted evidence, and one next check with an owner. In the example, positions 1 and 3 form the first investigation group; position 5 lacks a label, position 4 is unknown, and position 6 failed. Those are different evidence gaps, not additional confirmed causes. Do not extrapolate the sample to the whole property.

Keep this review read-only. Do not call `indexing.request`, `indexing.remove`, sitemap mutations or property mutations. Google's Indexing API is limited to eligible job postings and livestream content; it is not a general indexing or removal mechanism. Neither an inspection nor a sitemap read guarantees indexing or recovery.

See the [tool reference](../README.md#tools) for individual tool schemas and the [visibility incident playbook](visibility-incident-investigation.md) when the starting evidence is a traffic drop rather than a URL list.
