---
name: gsc-indexing-triage
description: Diagnose Search Console indexing and sitemap questions with URL Inspection evidence while avoiding unsupported indexing claims or general-purpose Indexing API use.
---

# GSC indexing triage

Use this skill when the user asks whether a URL is indexed, why indexing looks wrong, whether a sitemap is healthy, or whether an eligible URL can use Google's Indexing API.

## Workflow

1. Start read-only. Check `server.capabilities`, discover properties with `sites.list` when needed, and confirm the exact `site_url` with `sites.get`. Preserve the exact URL spelling and property scope; never switch to a broader property to obtain a result. Stored credentials are not proof of live Google access.
2. Choose the smallest workflow that answers the question. Use the named MCP prompt when supported by the client; retrieving a prompt makes no Google API call. Otherwise follow its tool-based alternative below.

| User question | Guided workflow | Tool-based alternative |
| --- | --- | --- |
| Why is this exact URL not indexed? | `gsc-index-status-triage` | `urls.inspect` with `site_url` and `inspection_url` |
| Which important URLs in this section need attention? | `gsc-index-batch-review` | `urls.inspect_many` with `site_url` and 2-10 unique `inspection_urls` in the same property |
| Did this exact page lose Search visibility, and what is its indexed state? | `gsc-url-index-visibility-review` | Two `analytics.query` reads with `dimensions: []`, `data_state: final`, exact page equality and the same search surface and filters over adjacent finalized seven-day Pacific windows; then `urls.inspect` only if justified |
| Did Google process the submitted sitemap? | `gsc-sitemap-health-review` | `sitemaps.list` or `sitemaps.get` for the exact property and submitted sitemap |

3. Keep inspections bounded. The server enforces 20 URL inspections/user/day; batch requests reserve initial units for every URL and process them sequentially. Retries consume additional units. `server.capabilities` does not expose a remaining inspection-budget counter. Do not split or retry a refused batch to evade the guard; stop on access or quota errors. For mixed results, retain the successful evidence and report each failed or omitted result separately.
4. Interpret the evidence before recommending a change. Treat URL Inspection as Google's indexed version, not a live URL test. Use `index_status_summary` and returned coverage, verdict, crawl/fetch, robots and canonical fields; do not infer missing values. A successful response with `inspection_result_omitted` may still contain useful summary evidence. A failed inspection is unavailable evidence, never `not_indexed`. `index_status_counts` summarizes successful inspections only, not property-wide coverage.
5. For a visibility comparison, keep exact page equality and any query, country or device filters identical across both periods. Compare aggregate rows only when both responses contain returned rows with `response_aggregation_type: byPage` and finalized evidence; missing rows or preliminary evidence are not measured zero or proof of a decline. Search Analytics changes and URL Inspection findings do not establish causation. For sitemap context, `lastSubmitted` and `lastDownloaded` do not prove a page crawl or index event.
6. If the user previously used the Indexing API, `indexing.status` can read Google's latest successful notification receipt. It is available only in read-write mode and is not an index-coverage or completion report. Do not use any mutation tool as part of diagnosis. A separate, explicitly authorized write action must still satisfy the existing access-mode, eligibility and owner-level checks.

## Safety and provider-truth rules

- Never present `indexing.request` as a general webpage-submission or faster-indexing tool.
- Only use `indexing.request` for separately authorized eligible `JobPosting` pages or livestream pages with `BroadcastEvent` inside `VideoObject`.
- Never present `indexing.remove` as a general Search Console removal tool; Google's same narrow Indexing API content scope still applies.
- Only use `indexing.remove` for separately authorized previously eligible pages that already return HTTP 404/410 or expose a robots `noindex` meta directive. A `URL_DELETED` notification receipt does not prove removal completed.
- A successful Indexing API notification means Google received the request; it does not guarantee crawling, indexing, or removal.
- `sites.add` adds a property to the connected account's Search Console site set; it does not verify ownership.
- `sites.delete` removes the property from that account's site set; it does not delete the website.
- A page absent from Search Analytics can still be indexed. Use URL Inspection for URL-level index evidence.
- Do not invent identifiers for Search Console platform properties that the current API does not document.

## Output shape

Distinguish the observed provider state from the diagnosis. Give the exact property, the URL or ordered URL list, and one row per requested URL:

| URL | Indexed state | Coverage/canonical/crawl evidence | Unknowns or error | Next read-only check |
| --- | --- | --- | --- | --- |
| Exact requested URL | indexed / not_indexed / unknown / unavailable | Only returned fields | Missing fields, omitted raw details, or actual failure | One evidence-linked check, or stop |

For a batch, report successes and failures separately and state the minimum initial inspection units requested (one per URL), not a fabricated remaining balance. For a traffic comparison, add the two date windows, exact scope, observed metrics and aggregation/finality limitations. For suspected redirects, canonical mismatches, robots blocks or noindex, distinguish the indexed evidence from a separately authorized live HTTP/robots/HTML check. Do not promise indexing or traffic recovery.
