# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Upgrade notes for the planned 0.5.0 release
- Some formerly accepted inputs are now rejected by stricter safety/validation bounds (for example content-decay comparison periods above 240 days). Clients should shorten those requests.
- Treat omitted provider rows as unknown, and allow null average-position values and position changes where Google does not report a position. Do not coerce these values to zero.
- Registry-aware starters default to read-only access. Direct launchers retain the existing implicit read-write fallback; explicitly select the access mode you need.
- Direct Worker deployments now require the same canonical padded Base64 encryption-key encoding as the npm launcher. If an existing key uses noncanonical padding bits, re-encode the same decoded 32 bytes; do not generate a replacement key, which would make stored tokens unreadable.
- Update Wrangler and its matched Worker test stack to versions using a patched WebSocket dependency; refresh cross-spawn to its patched release (security alerts #43-46).

### Added
- Preserve an explicit URL Inspection response language in all three guided inspection reviews, reusing the direct-tool BCP-47 validation and default without changing Search Analytics filters or read budgets.
- Expose structured comparison provenance in `analytics.compare`, including the property, dimension, Search surface, both date windows, requested data state and ranking mode. Retain the filter-group count without echoing private filter expressions or making additional Google reads.
- Let the guided sitemap health review select a list filter before its first read, including missing evidence and individual observed signals, with unchanged read quotas and no incompatible single-feed selectors.
- Locate sitemap entries with missing provider health fields via the opt-in `unknown_fields` review filter and a deduplicated full-collection count; preserve existing observed-issue selection and Google read quotas.
- Give direct-tool clients of the bundled indexing-triage Agent Skill a scoped Search-visible page discovery workflow with a copyable request, pinned opt-in continuation, provisional-data stop conditions and separately justified URL Inspection; no new API calls, OAuth scopes or tools.
- Return copyable Search-visible page continuation arguments with pinned dates, exact scope and row limit; omit them for provisional data or terminal results, without additional Google reads.
- Accept explicit quick-win selection criteria in the guided MCP prompt and echo the effective impression and average-position thresholds in structured results, so saved or paginated reviews preserve their selection rules without extra Google requests.
- Expose opt-in landing-page movement in the weekly client-report prompt and reuse structured digest scope and evidence before spending additional read quota; prompt retrieval still makes no Google requests.
- Expose structured opt-in weekly landing-page movement, including exact matched-page counts, signed selected click/impression changes and bounded one-sided observations; preserve the existing Markdown, finality guards and Google read quotas.
- Give direct-tool clients of the bundled search-opportunities Agent Skill the native structured Search appearance comparison, with matched-scope compatibility arguments only for older servers and unchanged read-only quota boundaries.
- Group observed batch URL Inspection robots.txt and meta-tag/HTTP-header noindex evidence by original result positions, separately from indexed verdicts and unknown states, with no extra Google reads.
- Expose the exact observed daily impressions supporting each incident timeline change-point candidate, with explicit window-start versus actual-onset guidance and unchanged Google read quotas.
- Expose structured weekly aggregate metrics and signed finalized week-over-week changes alongside Markdown; preserve missing rows, zero-impression CTR and unavailable average position as null, with no additional Google requests.
- Return structured weekly-digest scope metadata alongside the existing Markdown: exact property, search surface, requested data state, queried dates, reusable Google-side filters and comparison status. Preserve existing request budgets and withhold unsupported comparisons.
- Prepare native, impression-ranked `analytics.compare` arguments in the read-only Search appearance review prompt, preserving exact scope and using the direct-query compatibility path only when native support is unavailable before any Analytics read; no new OAuth scopes or tool calls on prompt retrieval.
- Expose counts and up to three impression-ranked exact landing pages observed in only one finalized weekly page sample when `include_page_movers` is enabled. Keep follow-up candidates separate from matched movement, preserve unknown other-period metrics and existing quota/finality boundaries, and use no additional Google requests.
- Expose a read-only native branded versus non-branded comparison in the bundled weekly-review Agent Skill, with a copyable matched-window request for clients without MCP prompts, explicit eligibility and finality boundaries, and no new API calls or OAuth scopes.
- Support exact provider-returned `searchAppearance` categories in `analytics.compare` on Web, Image, Video and Search News-tab, with matched-scope reads and explicit warnings that overlapping appearance-category sums are not unique traffic; no additional OAuth scopes or read budget.
- Support Google-native `brandedClassification` grouping in `analytics.compare` for eligible properties and supported Search surfaces, comparing only returned categories across two identically scoped periods; no additional quota or OAuth scopes.
- Expose the existing read-only Search appearance comparison in the bundled search-opportunities Agent Skill, with copyable matched-window requests, exact scope and optional evidence-gated drilldown for clients without MCP prompts; no new API calls or OAuth scopes.
- Expose the existing exact landing-page query-overlap workflow in the bundled search-opportunities Agent Skill, with copyable scoped arguments and evidence-safe follow-up guidance for clients without MCP prompts; no new API calls or OAuth scopes.
- Summarize observed content-decay page counts and gross click losses by evidence classification before result filtering and pagination, with no extra Search Analytics requests; declare the existing click-gain evidence in the MCP output schema.
- Add opt-in sitemap review-priority ordering before pagination, surfacing reported errors, warnings, pending status and missing download timestamps ahead of other entries; guided sitemap health reviews use this order with unchanged Google read quotas and default path ordering.
- Guide exact-page traffic versus indexed-state investigations from the bundled indexing-triage Agent Skill, with a copyable matched-window Analytics request for clients without MCP prompts, explicit finality/aggregation guards and at most one independently justified URL Inspection. Existing tools, quotas and OAuth scopes are unchanged.
- Bundle a read-only property-readiness Agent Skill for plugin clients, combining configuration preflight guidance, exact-property verification or bounded discovery, and explicit credential/permission stop conditions without new tools or OAuth scopes.
- Summarize exact Google-selected versus user-declared canonical URL agreement across successful batch inspections with ordered matching, differing and unavailable positions, even when raw details are omitted; no extra Google reads or live-page conclusions.
- Bundle a read-only visibility incident Agent Skill for plugin clients, with matched finalized dates, exact scope, a direct timeline example and at most one quota-bounded evidence-gated comparison. No new tools or OAuth permissions.
- Add opt-in country or device movement to guided visibility incident reviews, preserving the original matched incident windows and other scope filters in a two-read conditional comparison after finalized timeline evidence.
- Verify an explicitly selected property directly in the read-only readiness prompt using one exact `sites.get` call instead of a bounded property-list scan; retain bounded discovery when no identifier is supplied.
- Add opt-in weekly landing-page movement, comparing exact shared page rows across matched finalized weeks using one additional bounded, identically scoped Search Analytics request. Default and preliminary request budgets are unchanged; missing or ambiguous rows are never imputed as zero.
- Add an explicit paired query-page shift option to guided visibility incident reviews, exposing matched gains and declines only after finalized evidence and a bounded six-read follow-up decision.
- Add opt-in exact landing-page summaries to quick-win discovery, ranking qualifying observed query/page evidence before result pagination without additional Google calls.
- Add a discoverable read-only content-decay review prompt with anchored contiguous historical periods, exact scope and optional evidence filters, explicit finality/coverage guards, and prepared bounded tool arguments.
- Report independently qualified unfiltered property movement alongside filtered incident timelines using the already-reserved control read, without extra Google requests or inferred missing data.
- Include returned landing-page CTR and impression-backed average Search Console position in weekly digests, including preliminary and incomplete reports, without additional API requests or inferred missing metrics.
- Add opt-in matched query/page visibility gain rankings to shift diagnostics, using daily-rate and reported-position improvements within the existing request and response budgets.
- Add a bounded raw click/impression movement summary to read-only period comparisons, showing gain/loss breadth, gross changes and largest individual losses across matched returned rows before local filtering and pagination, without additional Google calls.
- Add an exact focus-page selector to read-only query/page overlap analysis and its guided review, retaining other observed competing pages and impression-share denominators before result pagination without extra Google requests.
- Add read-only sitemap review filters before pagination and collection-wide provider health counts, including unknown fields, without additional Google calls.
- Group successful non-indexed URL Inspection batch results by exact Google coverage-state label with ordered result positions and separate missing/omitted labels, enabling targeted triage without additional Google requests.
- Add a local launcher `--check-config` preflight for environment syntax, callback and connection settings without starting a server or using Google OAuth state; reject invalid explicit access modes before launch.
- Add an MCP-discoverable visibility incident review prompt with exact matched windows, prepared timeline and conditional comparison arguments, and explicit finality and quota stop rules.
- Add a bounded read-only incident timeline with property verification, observed daily chronology, pooled metrics, and noncausal change-point evidence.
- Add bounded query/page visibility shift diagnostics for distinct observed query, page and composite query-page populations without treating unreturned keys as zero.
- Preserve exact query/page and combined searcher-country/device scope in query/page visibility shift diagnostics, with identical filters on every read and unchanged request limits.
- Allow exact case-sensitive `query` filtering in overlap discovery and guided reviews, retaining competing pages and existing read quotas.
- Allow exact case-sensitive `query` filtering in quick-win discovery and guided reviews, preserving existing scope and quotas.
- Let exact-query traffic-drop triage recommend a separately justified same-scope 28-day content-decay assessment instead of the optional matched-week page comparison, retaining history and quota boundaries.
- Allow `insights.content_decay` to isolate one exact case-sensitive `query` across both finalized comparison periods without widening scope or increasing read quotas.
- Let `gsc-page-cohort-review` isolate one case-sensitive exact `query` across finalized landing-page comparisons, preserving all supplied scopes and avoiding redundant query-grouped reads without increasing read quotas.
- Let `gsc-device-movement-review` preserve one case-sensitive exact `query` across finalized device comparisons and same-scope page drilldown, rejecting unsupported surfaces and skipping redundant drilldown for an exact page/query pair without increasing read quotas.
- Let `gsc-country-movement-review` preserve one case-sensitive exact `query` across finalized country comparisons and justified same-scope page drilldown, skipping redundant drilldown when both the page and query are exact without increasing read quotas.
- Let `gsc-search-appearance-review` preserve one exact case-sensitive `query` across finalized appearance comparisons and optional page drilldown, skipping redundant drilldown when both the page and query are exact without increasing read quotas.
- Let `gsc-daily-onset-review` isolate one case-sensitive exact `query` across its finalized daily timeline and optional same-scope traffic-drop follow-up, without widening filters or increasing the timeline's read quota.
- Let `gsc-traffic-drop-triage` isolate one exact case-sensitive `query` across two finalized date reads and an optional same-scope page comparison, without widening to substring-only follow-ups or changing read quotas.
- Let `gsc-device-movement-review` isolate a property-validated exact landing page across both finalized device comparison weeks with case-sensitive page equality and an optional same-scope query drilldown (except webMultimodal), preserving normal read quotas.
- Let `gsc-visual-search-review` compare finalized Google Lens/Circle to Search traffic for a property-validated exact `page_url`, excluding sibling pages and avoiding redundant page-grouped reads without increasing quota.
- Allow `insights.content_decay` to assess one property-validated exact landing page across both finalized comparison periods with Google's case-sensitive page equality, excluding sibling URLs while retaining all existing searcher/query scopes and read quotas.
- Allow `insights.quick_wins` and `gsc-quick-win-review` to isolate one property-validated `page_url` with Google-side case-sensitive page equality before pagination, preserving searcher/topic filters, read quotas, default behavior and missing-row caveats while excluding sibling pages.
- Let `gsc-brand-traffic-review` compare native branded and non-branded Search results for one property-validated `page_url`, applying Google-side case-sensitive page equality across both finalized weeks while preserving country/device lists, existing URL-section mode and read quotas.
- Allow `gsc-device-movement-review` to compare desktop/mobile/tablet changes for one bounded combined searcher-country list (1-10) using identical Google-side filters in both finalized weeks and the optional page follow-up, without changing read quotas.
- Let `gsc-search-appearance-review` isolate provider-returned rich-result types for one property-validated exact `page_url` (mutually exclusive with URL substring filtering), then optionally inspect privacy-bounded query evidence for that same page and observed type without widening scopes or read quotas.
- Add `gsc-url-index-visibility-review`, a property-validated, exact-page, read-only workflow that cross-checks finalized Search Analytics traffic and optional Google-indexed URL evidence while preserving query/searcher scopes, independent quotas, missing-data caveats and non-causal interpretation.
- Let `gsc-country-movement-review` compare searcher-country changes for one property-validated exact `page_url`, applying Google's case-sensitive page equality to both finalized weeks and any optional same-scope page drilldown, without broadening to sibling URLs or increasing read quotas.
- Allow `gsc-query-cohort-review` to compare top queries for one property-validated exact `page_url` using Google-side case-sensitive page equality in both finalized weeks, without widening exact-page follow-ups or changing read quotas.
- Support a property-validated exact `page_url` in `reports.weekly_digest` and the guided weekly client report, using Google-side case-sensitive page equality on every read to exclude sibling URLs without extra requests; preserve existing URL-substring and multi-market modes.
- Let `gsc-traffic-drop-triage` accept one property-validated exact `page_url` for a finalized two-week decline investigation, retaining the same Google-side page equality, query topic, and single/plural searcher scopes without including sibling URLs.
- Allow `gsc-brand-traffic-review` to compare Google's native branded/non-branded categories within an optional Google-side URL section, preserving page, country and device scopes across both finalized weeks without additional reads.
- Let `gsc-search-appearance-review` retain optional Google-side URL-section (`page_contains`) and query-topic (`query_contains`) filters across both finalized appearance-discovery weeks and its observed-type page drilldown, with unchanged read quotas and explicit scoped-sample caveats.
- Let `gsc-daily-onset-review` preserve an optional Google-side `query_contains` topic across its finalized 14/21/35-day date series and supported same-scope drilldowns; fail closed on unsupported `webMultimodal` text-query filtering.
- Let `gsc-country-movement-review` keep an optional Google-side `query_contains` topic through two finalized country comparisons and any justified page drilldown; reject topic filters on `webMultimodal` rather than silently broadening scope.
- Allow `gsc-page-cohort-review` to preserve an optional Google-side `query_contains` topic across finalized landing-page comparisons and supported query drilldowns, and guide scoped traffic-drop follow-ups without manual page-query construction; reject query topics on `webMultimodal`.
- Allow `gsc-traffic-drop-triage` to scope incident comparisons to an optional Google-side `query_contains` topic, preserving that filter across single- or multi-country/device reporting and rejecting follow-ups that would silently drop it.
- Allow `gsc-daily-onset-review` to scope its single finalized daily query to one property-validated exact `page_url` rather than a potentially broader `page_contains`; retain exact equality through safe optional follow-ups and existing quotas.
- Provide a copyable, least-privilege weekly agency reporting walkthrough using existing Search Console MCP tools, exact-property confirmation, normal read quotas and human review before sharing.
- Let the read-only daily-onset review select a bounded 14-, 21- or 35-day finalized timeline with one Google-side date query, unchanged quotas and explicit missing-day caveats.
- Preserve bounded multi-country (1-10) and multi-device (1-3) scopes in both direct page-to-query and query-to-pages drilldowns using one Google-side filtered read; reject ambiguous mixed selectors.
- Support bounded multi-country and multi-device filters in the direct read-only query/page overlap tool, preserving one Google request and truthful combined-segment impression-share caveats.
- Extend read-only content-decay comparisons to bounded multi-country and multi-device searcher segments, preserving identical Google-side filters, two-request budgets and observed-page-only evidence.
- Support bounded multi-country and multi-device Google-side scopes in the direct read-only `insights.quick_wins` tool and its guided prompt, without additional provider requests or narrowing the combined segment.
- Let the read-only quick-win review prompt preserve combined country/device scopes using Google-side Search Analytics filterLists, while retaining the existing single-value helper path and explicit sampled-row limits.
- Let the read-only weekly client-report MCP prompt guide bounded multi-country and multi-device digests without narrowing the combined Search Console segment or implying that single-value drilldowns retain those filters.

### Changed
- Route the bundled indexing-triage skill to the smallest existing read-only guided workflow, with exact-property authorization, omitted-evidence handling and explicit mutation boundaries.
- Give the visibility incident playbook copyable, matched-scope timeline and query/page shift calls with explicit coverage, finality and request-budget decisions.
- Guide the bundled search-opportunities skill through exact query/page and combined searcher filters, with a copyable read-only example, provider-finality stop conditions and quota-aware follow-ups.
- Advertise a read-only default for clients honoring MCP Registry environment metadata without changing the legacy implicit launcher fallback or existing privileged configurations.
- Keep the selected `query_contains` topic and `page_contains` URL section in `gsc-quick-win-review` follow-up guidance: exact-page `insights.page_queries` retains the topic, while exact-query `insights.query_pages` retains the URL-section filter and original country/device scope.
- Reject repeated searcher-country or device values in every bounded MCP prompt list, including country codes duplicated with different case; prevent ambiguous repeated Google-side filter expressions before any provider call.
- Let the country-movement review retain up to three combined searcher devices across both finalized comparison periods and the optional page drilldown using existing Google-side filterLists, without expanding API requests.
- Guide multi-country/device weekly client reports to reuse existing `analytics.compare` country/device `filterLists` for matched finalized-period movers, retaining the same URL/query filters and observed-common-key caveats without adding API calls on prompt retrieval.
- Give the bundled weekly-review skill copyable exact-page/query and combined searcher filters, quota-aware follow-ups, and an explicit stop before trend recommendations on preliminary or unverified data.
- Guide bounded multi-country and multi-device overlap reviews through the existing read-only `insights.cannibalization` and `insights.query_pages` tools without narrowing combined searcher scope.
- Run multi-URL Search Console inspections sequentially instead of three at a time, preserving per-URL safety-budget accounting and stopping immediately on access revocation.

### Fixed
- Prepare directly executable finalized query-overlap review arguments, omitting unused selectors, preserving lowercase device lists and enforcing the direct tool's 120-character topic bound before any Google read.
- Include the read-only workflow and setup guides in the npm package so installed copies retain the README's linked instructions.
- Reject contradictory known Indexing API update/removal types in status metadata, and keep successful publish receipts with contradictory metadata unverified without retrying the accepted write.
- Treat a successful Indexing API publish receipt with a conflicting or unrecognized direct notification type as unverified, without retrying the write or changing valid wrapped metadata handling.
- Stabilize tied paginated insight and performance comparison rankings, including distinct Unicode query and page spellings, using exact-key ordering rather than locale-dependent collation.
- Reject impossible HTTP-date values in Google Retry-After headers, preserving bounded retry backoff and correct RFC 850 year resolution across century boundaries.
- Stop immediate Search Analytics retries when a 403 or 429 explicitly identifies the load quota, even if a generic transient rate-limit reason is also present; preserve recovery guidance and ordinary transient retries.
- Preserve optional `query_contains` when single-country/device traffic-drop guidance recommends a read-only content-decay follow-up, avoiding a broader unrelated query sample.
- Anchor guided branded-classification and visual-search reviews to explicit, adjacent finalized Pacific weeks, rejecting recent nonfinal reporting end dates before any provider call.
- Anchor guided Search Appearance comparisons to two explicit finalized Pacific weeks (latest usually finalized end date by default), rejecting nonfinal explicit end dates before any provider read instead of asking the client to infer dates.
- Correct outdated multi-country/device drilldown restrictions in guided traffic-drop, daily-onset and query-cohort MCP prompts and incident documentation; direct page/query follow-ups now preserve their existing Google-side combined-scope filters, dates and quota boundaries.
- Keep known-result pagination moving when the first insight or property-list item exceeds the structured response byte ceiling, without inventing cursors for genuinely empty pages.
- Ensure byte-limited Search Analytics pages can continue past an oversized first source row instead of repeatedly returning an unusable cursor; preserve source-row offsets and truncation metadata.
- Scope cached Google access tokens to their originating Worker environment so separate binding sets cannot reuse each other's OAuth credentials for the same Google account.
- Bound oversized single-URL Inspection MCP responses using the existing batch compaction budget while preserving normalized indexed state and explicitly marking omitted raw/status details.
- Reject fragment identifiers in sitemap URLs before passing them to Search Console; preserve dynamic sitemap query parameters and percent-encoded path characters.
- Reject query strings and fragments in Search Console URL-prefix property identifiers before making Google API requests; preserve optional path prefixes and encoded path characters.
- Recognize Search Analytics load-quota 403 responses even when Google omits the legacy `errors[].reason` field, providing actionable recovery guidance without retrying exhausted quota or mislabeling permission errors.
- Reject malformed successful Google OAuth token exchange and refresh responses before unusable access tokens can reach userinfo requests or the refresh cache.
- Fail closed on malformed Google userinfo identities before persisting OAuth refresh tokens or binding an MCP account to a Google user ID.
- Advance Search Analytics insight pagination in provider-row coordinates when source rows are filtered, preventing duplicate or stalled page/query results after a full or byte-truncated page.
- Reject fragment identifiers in Indexing API URLs, which do not identify separate HTTP resources, without changing URL Inspection URL handling.
- Reject sitemap URLs containing embedded HTTP credentials before passing them to Search Console, preventing credential-bearing values from reaching Google API requests and tool result messages.

## [0.4.40] - 2026-10-27

### Fixed
- Weekly digest treats an absent Search Analytics aggregate row as unavailable rather than measured zero and withholds unsupported week-over-week traffic-loss comparisons and diagnostic recommendations (PR #208).
- Correct the self-hosting clone commands in README and SETUP so new installers receive valid repository paths (PR #207).

## [0.4.39] - 2026-10-26

### Security
- Update Wrangler and the Miniflare/undici dependency chain to patched undici 7.30.1, resolving the three recorded security alerts.
- Update the affected Vitest mocker dependency to its patched version.

### Changed
- Synchronize package and client/plugin metadata with the signed npm release and independent MCP Registry entry.


## [0.4.38] - 2026-10-25

### Changed
- Align Indexing API quotas, structured tool metadata and setup guidance with Google's October 16, 2026 documentation update: 200 default publish requests/day/project, removal of the outdated quota-approval form, and unchanged content eligibility, ownership, spam and quota restrictions.

### Fixed
- Docker/Glama images now bind Wrangler to container interfaces when explicitly configured by the Docker image, restoring reachability through Docker-published ports while leaving direct npm launches loopback-only by default. Invalid custom bind addresses fail closed.
- Docker images now install system CA certificates so the Cloudflare workerd runtime can initialize TLS; CI builds and runs a real container, checks host-forwarded health, and confirms unauthenticated MCP still returns 401.

## [0.4.37] - 2026-10-24

### Security
- Refresh the Cloudflare Agents/MCP runtime peer set to patched MCP SDK, client, and server versions, and raise the minimum Zod version for current security advisories.

### Changed
- Local launcher setup now provides a cross-platform Node.js command for generating `TOKEN_ENCRYPTION_KEY`, and missing/invalid-key errors surface the same recovery command without logging secret values or requiring OpenSSL.
- `analytics.compare` now accepts one shared Search Analytics `data_state` for both periods while preserving Google's finalized-data default; callers can explicitly request `all` when they want recent preliminary-capable rows.

## [0.4.36] - 2026-09-24

### Changed
- `analytics.query` now exposes an explicit `multimodal_report_isolatable: false` boundary and matching runtime guidance because Search Console's new web multimodal filter is currently UI-only; the documented Search Analytics API still exposes only web/image/video/news/discover/googleNews search types.

### Fixed
- User-supplied Search Analytics ranges now reject future end dates against Search Console's Pacific calendar before reserving local safety budget, resolving Google credentials, or calling the provider; the same boundary now applies to explicit indexed-page ranges and weekly-digest input.

## [0.4.35] - 2026-09-24

### Fixed
- Search Analytics pagination now treats provider responses shorter than the requested page size as terminal, matching Google's documented contract and avoiding false continuations or unnecessary follow-up requests across direct and higher-level workflows.
- `insights.page_queries` now rejects exact page URLs outside the supplied Search Console property before reserving local Search Analytics safety budget, resolving Google credentials, or calling the provider, preventing misleading empty cross-property drilldowns.

## [0.4.34] - 2026-09-24

### Fixed
- `analytics.query` now rejects documented-invalid cross-field request combinations before reserving local Search Analytics safety budget or resolving Google credentials, while retaining the lower-level provider compatibility guard for internal callers.
- `indexing.status`, `indexing.request`, and `indexing.remove` now reject URLs outside the supplied Search Console property before reserving local safety budget, resolving Google credentials, or calling Search Console for owner authorization.

## [0.4.33] - 2026-09-24

### Changed
- `analytics.query` responses now echo the ordered requested `dimensions` and `search_type`, so `rows[].keys` remain self-describing when responses are saved, forwarded, or consumed outside the original request context.

### Fixed
- `analytics.query` now rejects duplicate grouping dimensions and mixed `searchAppearance` grouping at MCP input validation, before local rate-limit, Google credential, or provider work.

## [0.4.32] - 2026-09-24

### Added
- `urls.inspect` and successful `urls.inspect_many` items now include a conservative, schema-discoverable `index_status_summary` derived from Google's documented index-status verdict and key crawl/indexing fields while preserving the complete raw provider response.

### Changed
- Successful `sitemaps.submit` and `sitemaps.delete` results now expose explicit Search Console effect boundaries so agents do not mistake submission for completed processing/indexing or Search Console removal for deletion of the hosted sitemap file/deindexing.

## [0.4.31] - 2026-09-24

### Added
- Gemini CLI can now install this repository as a native extension, bundling the verified local Streamable HTTP MCP connection with the existing `gsc-weekly-review`, `gsc-indexing-triage`, and `gsc-search-opportunities` Agent Skills.

### Changed
- Exact Search Analytics country and device filters now reject malformed provider values before reserving local Search Analytics budget, resolving Google credentials, or calling Search Console; substring and RE2 regex operators remain unrestricted.
- `sites.list` and `sites.get` now expose explicit `verification_state` and `owner` fields alongside Google's raw `permissionLevel`, so agents can distinguish unverified properties and owner-only Indexing API prerequisites before choosing a property workflow.

## [0.4.30] - 2026-09-23

### Changed
- Search Analytics filters now default an omitted operator to Google's documented `equals` behavior in both `analytics.query` and `analytics.compare`, while both tools enforce the provider's 4096-character filter-expression ceiling through one shared schema.
- URL Inspection language codes are now validated as BCP-47 language tags before `urls.inspect` or `urls.inspect_many` can reserve local inspection budget, resolve Google credentials, or call the provider.

## [0.4.29] - 2026-09-23

### Fixed
- `urls.inspect_many` now rejects exact duplicate URLs before reserving local safety-budget units or calling Google, preventing one batch from wasting URL Inspection quota on repeated identical requests.
- `analytics.query` now rejects explicit `byPage` aggregation when the request also groups or filters by page, returning deterministic local guidance to use `auto` instead of forwarding a provider-invalid aggregation shape to Google.

## [0.4.28] - 2026-09-23

### Added
- GitHub Copilot CLI users can now register this repository as the `digestseo` plugin marketplace, discover/install `mcp-gsc` through the marketplace workflow, and still use the supported direct-repository install path.
- OpenAI Codex CLI and IDE users now have a verified one-command Streamable HTTP setup for the local `mcp-gsc` launcher.
- MCP initialization now supplies concise server-level workflow instructions so compatible agents preserve Search Console pagination, evidence, and Indexing API semantics across tools.

### Fixed
- Search Analytics `quotaExceeded` load failures now return provider-specific recovery guidance instead of an opaque raw 403 payload, while remaining outside the short transient retry loop because Google's documented recovery window is measured in minutes rather than seconds.

## [0.4.27] - 2026-09-23

### Added
- GitHub Copilot CLI can now install this repository directly as a plugin, bundling the existing `gsc-weekly-review`, `gsc-indexing-triage`, and `gsc-search-opportunities` Agent Skills with the verified local loopback MCP configuration.

### Fixed
- Direct Search Analytics-backed pagination in `analytics.query` and `indexing.list_pages` now treats short non-empty provider pages as potentially continuable and advances `next_start_row` by Google's requested page size, stopping only after an explicit empty provider page when no local response truncation remains.
- Idempotent Google read calls now apply the existing bounded retry policy when Search Console returns documented transient 403 rate-limit reasons, while permission/configuration 403 responses and write calls remain non-retried.

## [0.4.26] - 2026-09-23

### Fixed
- The published `npx` launcher now rejects malformed `TOKEN_ENCRYPTION_KEY` values before starting Wrangler, requiring valid base64 that decodes to exactly the documented 32-byte AES-256 key without logging the secret value.
- Higher-level Search Analytics pagination now follows Google's documented empty-page termination contract instead of stopping on any short non-empty page, preventing premature truncation when another provider page is still available.

## [0.4.25] - 2026-09-23

### Fixed
- Access-mode onboarding and Official MCP Registry metadata now identify all six read-write mutation tools after `indexing.remove` became part of the public tool surface.
- `analytics.query` now accepts provider-valid Discover and Google News rows with no `position` field instead of failing MCP structured-output validation; Search Console does not record average position for those surfaces.

## [0.4.24] - 2026-09-23

### Added
- `indexing.remove` publishes Google's supported `URL_DELETED` notification for previously eligible Indexing API pages after a bounded preflight confirms the URL already returns HTTP 404/410 or exposes a robots `noindex` meta directive. A successful notification is reported only as receipt acknowledgment, never as proof that Google completed removal.

### Changed
- Search Analytics date inputs now explicitly state Google's Pacific Time calendar (`America/Los_Angeles`, UTC-8/UTC-7 depending on daylight saving time), matching the server's existing Pacific-Time default/date-range calculations and preventing agents from interpreting YYYY-MM-DD inputs in the caller's local timezone or UTC.

## [0.4.23] - 2026-09-22

### Fixed
- The OAuth proxy now requires an explicit, CSRF-bound consent step that identifies the requesting MCP client and requested permissions before forwarding the browser to Google, preventing cached upstream Google consent from silently authorizing an untrusted MCP client. User or Google denial is returned to the validated MCP client as a terminal OAuth error instead of stranding the connection flow on a local error page.

## [0.4.22] - 2026-09-22

### Added
- The repository's Cursor plugin now bundles native `gsc-weekly-review`, `gsc-indexing-triage`, and `gsc-search-opportunities` Agent Skills that compose existing MCP tools into evidence-safe Search Console workflows without adding a second tool surface.

### Fixed
- The production Wrangler floor is now 4.136.3, and the Cloudflare Vitest plugin floor is 1.2.3, so runtime/test installs use Cloudflare's patched Wrangler line for the bundled `smol-toml` denial-of-service advisories GHSA-7w5x-hrqm-74c2 and GHSA-v3rj-xjv7-4jmq.

## [0.4.21] - 2026-09-22

### Fixed
- The published npm launcher now fails before starting Wrangler when any required Google OAuth/token-encryption environment variable is missing or blank, reporting only the missing variable names instead of allowing a broken local OAuth session to start.
- URL Inspection and Indexing API authorization now follow Search Console's literal URL-prefix property semantics instead of inventing a path-segment boundary when a provider-returned property identifier does not end in `/`.

## [0.4.20] - 2026-09-22

### Fixed
- Modern MCP requests that use the 2026-07-28 `Mcp-Method` header now fail with the required HTTP 400 `HeaderMismatch` error when `MCP-Protocol-Version` is missing, while legacy initialization without the modern header remains compatible.
- Repo-owned onboarding and support documentation no longer advertises the intentionally unavailable owner-hosted/automatic-weekly-email service, and Cursor guidance now identifies the one-click path as the local npm launcher.
- `GET /` now returns deployment-neutral discovery text with the derived MCP endpoint and canonical setup link instead of calling every deployment hosted or telling loopback users to connect it directly from Claude.ai.

## [0.4.19] - 2026-09-22

### Fixed
- Search Analytics freshness metadata now normalizes Google's camelCase `firstIncompleteDate` / `firstIncompleteHour` wire fields into the stable MCP `first_incomplete_date` / `first_incomplete_hour` response contract.
- The npm launcher now exits deterministically after its Wrangler child terminates by signal instead of re-signalling itself while its own `SIGINT`/`SIGTERM` listeners are installed, preventing wrapper processes from lingering after Ctrl+C or supervisor shutdown on POSIX systems.
- ChatGPT local-launcher guidance now explicitly requires Secure MCP Tunnel for the loopback `127.0.0.1` endpoint, or a separately deployed remote Worker, instead of implying that ChatGPT can connect directly to localhost.

## [0.4.18] - 2026-09-22

### Fixed
- The published npm launcher now keeps `GOOGLE_CLIENT_SECRET` and `TOKEN_ENCRYPTION_KEY` out of Wrangler `--var` command-line arguments; Wrangler loads those declared local secrets directly from the child process environment instead.
- `server.capabilities` now distinguishes stored local Google credentials from live provider authorization, exposing the credential-state basis and explicitly reporting that the discovery call does not probe Google before claiming a connection is usable.

## [0.4.17] - 2026-09-22

### Added
- `indexing.status` reads Google's latest successful Indexing API update/remove notification receipts for a previously submitted URL while explicitly distinguishing notification receipt from crawl, index coverage, indexing completion, or removal completion.

### Fixed
- `sites.delete` now describes and reports Google's actual account-scoped effect: it removes the property from the connected user's Search Console site set rather than implying that the website itself or a global Search Console property is deleted.

## [0.4.16] - 2026-09-22

### Fixed
- High-level Search Analytics helpers now reserve their worst-case upstream request fan-out against the shared local safety budget, so paginated comparison/cannibalization/decay workflows cannot bypass the 10-minute limiter by hiding multiple Google API calls behind one MCP tool call.
- `indexing.request` now exposes Google's current Indexing API usage boundary: the default 200 publish requests/day/project is onboarding/testing capacity rather than ongoing-use approval, ongoing usage/resource provisioning requires approval, and all submissions are subject to spam detection.

## [0.4.15] - 2026-09-22

### Fixed
- `analytics.query` now distinguishes fresh preliminary Search Analytics data from finalized-data lag, echoes the requested `data_state`, and reports whether preliminary data is possible instead of implying a blanket 2-3 day delay.
- Repo-owned quick-connect configs and client docs now use the verified loopback npm launcher instead of routing new users to the intentionally unadvertised hosted remote while that deployment lags the current package.

## [0.4.14] - 2026-09-22

### Fixed
- `sites.add` now explicitly reports that adding a Search Console property does not perform ownership verification, preventing agents from confusing the Search Console Sites API with Google's separate Site Verification workflow.
- MCP write annotations now classify `sites.add` and `sitemaps.submit` as additive (`destructiveHint: false`) while keeping the delete tools destructive, matching the protocol's risk vocabulary instead of labeling every external mutation as destructive.

## [0.4.13] - 2026-09-22

### Fixed
- The published `npx` launcher now persists local Wrangler/KV/Durable Object state in a stable per-user directory instead of the versioned npm package cache, preserving the encrypted Google session across later package upgrades and ordinary npm cache cleanup; `MCP_GSC_STATE_DIR` can override the location. The first release with this change may require one Google reconnect because older launcher releases used the package cache for local state.
- Official MCP Registry discovery no longer advertises the owner-hosted remote while that deployment's tool contract lags the current npm package; the verified npm launcher remains the Registry installation path until hosted parity is restored.
- Search Analytics now exposes a machine-readable Generative AI report boundary instead of inviting agents to invent an unsupported selector: the current documented API has no dedicated Generative AI search type/filter, while AI Overviews and AI Mode remain included in overall web Search performance data.

## [0.4.12] - 2026-09-22

### Fixed
- `urls.inspect_many` now runs URL Inspection requests with bounded concurrency of three instead of strictly sequentially, reducing batch latency while preserving per-URL safety-budget accounting, input-order results, per-URL failures, and batch-fatal Google-access revocation.
- Search Analytics now rejects `searchAppearance` combined with another grouping dimension and documents Google's required two-step appearance discovery/filter workflow instead of sending invalid grouped requests to the provider.
- Brand/non-brand Search Analytics guidance now distinguishes caller-supplied regex segmentation from Search Console's AI-assisted native Branded/Non-branded filter, which the Search Analytics API does not expose.

## [0.4.11] - 2026-09-22

### Fixed
- Sitemap read tools now explain Google's `lastSubmitted` and `lastDownloaded` timestamp semantics so agents do not mistake Search Console submission/download times for sitemap-file modification, page-crawl, or indexing timestamps.
- Google News Search Analytics now rejects unsupported query grouping/filtering, marks average position unavailable, and removes Google News from query-centric and average-position comparison helpers while preserving supported page/country/date/device/appearance and News Showcase reporting.

## [0.4.10] - 2026-09-21

### Fixed
- The published `npx` launcher now resolves `wrangler.example.jsonc` from the installed package instead of the caller's working directory, so `npx -y @digestseo/mcp-gsc` works outside a cloned repository.

## [0.4.9] - 2026-09-21

### Changed
- `sites.list` now marks whether each returned property identifier matches the URL-prefix / `sc-domain:` forms currently documented by the Search Console API, and the docs explicitly avoid guessing an undocumented API identifier for Search Console platform properties.

### Fixed
- `analytics.query` now exposes `position_supported: false` plus an explicit note for Google Discover responses so agents do not interpret the generic row `position` field as a supported Discover metric.

## [0.4.8] - 2026-09-21

### Fixed
- Safe Google read operations now make a tightly bounded retry on transient `408`, `429`, and `5xx` provider failures while leaving Search Console writes and OAuth/token mutation paths single-attempt; long `Retry-After` windows are surfaced immediately instead of stalling an MCP call.
- The published `npx` launcher now forwards `GSC_ACCESS_MODE`, and MCP Registry package metadata exposes the same setting, so local self-hosters can actually select least-privilege `readonly` mode instead of silently inheriting the template's `readwrite` binding.

## [0.4.7] - 2026-09-21

### Fixed
- Weekly-digest query movers no longer treat a query missing from one bounded top-query response as zero traffic; comparisons now require the query to be present in both weekly result sets and explain that Search Analytics does not guarantee every data row.
- Period comparison and content-decay analysis no longer fabricate zero metrics for dimension keys or pages missing from one non-exhaustive Search Analytics response; they now compare only rows returned in both periods and expose that scope explicitly.

## [0.4.6] - 2026-09-21

### Fixed
- Package metadata and install guidance now advertise the actual Node.js ranges accepted by bundled runtime dependencies (`^22.18.0 || >=24.11.0`) instead of claiming all Node.js 22+ releases are supported.
- Indexing API eligibility preflight now recognizes static JSON-LD, Microdata, and RDFa type markup, including schema.org URL type spellings, instead of rejecting otherwise eligible static pages solely because they do not use the narrow JSON-LD form previously detected.
- URL Inspection now rejects malformed/non-HTTP(S) URLs and URLs outside the supplied Search Console property locally before consuming the server's inspection safety budget or calling Google.

## [0.4.5] - 2026-09-21

### Fixed
- Search Console property inputs now reject malformed, relative, unsupported-scheme, credential-bearing, and malformed `sc-domain:` identifiers locally across all tools instead of deferring obvious property-identifier errors to Google.
- Sitemap get/list-filter/submit/delete inputs now reject malformed, relative, and non-HTTP(S) sitemap URLs locally instead of deferring obvious contract errors to Google.

## [0.4.4] - 2026-09-21

### Fixed
- Search Analytics requests grouped by `hour` now require the documented `hourly_all` data state and reject hourly windows longer than Google's documented 10-day limit before calling the provider.
- Search Analytics outputs now distinguish local pagination completeness from Google's provider-level limitation that only top rows are guaranteed, preventing agents from treating a fully fetched local window as an exhaustive dataset.

## [0.4.3] - 2026-09-21

### Changed
- The documented and npm-declared Node.js minimum is now 22+, matching the bundled Wrangler 4 runtime requirement instead of advertising unsupported Node.js 20 installs.

### Fixed
- URL Inspection guidance now states that Google reports the version currently in its index rather than running a live URL test, and no longer presents the deprecated mobile-usability field as a current primary signal.

## [0.4.2] - 2026-09-21

### Fixed
- Search Analytics now rejects malformed exact-match country/device filters during MCP input validation, before local rate-limit, credential, or Google API work, while preserving contains and regex filter semantics.
- Cannibalization totals and impression shares now expose their query/page-row aggregation scope explicitly so clients do not mistake summed page impressions for a true query-level Search Console total.
- Discover Search Analytics calls now reject unsupported query grouping/filtering before reaching Google, and query-centric/comparison tools no longer advertise Discover where their contracts depend on query or average-position data that Discover does not provide.
- Quick-win guidance now treats Search Console position as an aggregate average-position metric rather than a literal current rank, and metadata no longer implies CTR is an eligibility filter when the implementation does not filter on CTR.

## [0.4.1] - 2026-09-21

### Changed
- Large Search Analytics, comparison, cannibalization, quick-win, content-decay, page/query drilldown, and impression-page proxy responses now use deterministic bounded output with explicit pagination/truncation metadata instead of risking oversized MCP structured content.
- Content-decay assessment now requires meaningful click evidence plus supporting impression or average-position deterioration for a `likely_decay` classification, while separately identifying weak evidence and improving visibility with click volatility.
- Weekly-digest recommendations now keep measured Search Console observations separate from causal hypotheses and avoid unsupported publishing or indexing-speed prescriptions.

### Fixed
- True site-total `analytics.query` calls with `dimensions: []` now accept Google's valid aggregate rows when the `keys` field is omitted.
- Query/page drilldowns now expose usable paging inputs instead of reporting pagination metadata that callers could not advance.
- `indexing.list_pages` now makes its impressions-based proxy semantics explicit and safely pages large result sets.

## [0.4.0] - 2026-09-21

### Added
- Bounded bulk URL inspection with \`urls.inspect_many\`, preserving input order and per-URL failures.
- Exact property lookup with \`sites.get\`.
- Query/page drilldowns with \`insights.page_queries\` and \`insights.query_pages\`.
- Hourly Search Analytics support and News Showcase panel aggregation.
- Read-only deployment mode for least-privilege autonomous/agent installations.

### Changed
- Migrated the remote MCP runtime to Cloudflare's current stateless handler and modernized OAuth discovery with Client ID Metadata Documents, S256 PKCE, reconnect isolation, and Durable Object-backed pending authorization state.
- Self-host npm transport metadata now accurately describes the loopback Streamable HTTP launcher and OAuth callback.
- Search Console calendar defaults now follow Pacific Time and weekly reports default to usually-complete data.
- Weekly-digest guidance now avoids unsupported indexing, zero-click, branded-query, and average-position conclusions and points users to the underlying Search Console evidence.
- Search Analytics requests now reject documented invalid cross-field combinations before reaching Google.

### Fixed
- Higher-level Search Analytics pagination, comparison zero-baseline math, indexing authorization/eligibility bounds, OAuth state atomicity, access-token lifecycle behavior, and tool rate-limit RPC behavior.
- Dependency and CI hygiene, including current Cloudflare Vitest integration, supported Wrangler floor, Node 24 GitHub Actions, and Ubuntu 26 runners.

## [0.3.1] - 2026-07-27

### Added
- Namespaced MCP tool names and typed output schemas for more consistent client integration.
- Distribution surfaces for self-hosting: a portable launcher, Docker/Glama support, and Cursor and Claude Code plugin metadata.
- The public npm package, `@digestseo/mcp-gsc`, with an `npx` launcher.

### Changed
- Registry, manifest, and package metadata now point to the official DigestSEO listing.

## [0.3.0] - 2026-07-13

### Added
- Search Console write operations for properties and sitemaps, Indexing API requests, and analytics insight tools for quick wins, cannibalization, content decay, indexed pages, and period comparisons.
- An on-demand weekly Search Console performance digest with top pages, movers, and recommended actions.
- Static tool and connection metadata for registry discovery.

### Changed
- Google OAuth permissions and MCP annotations now distinguish read operations from the available write operations.

## [0.2.0] - 2026-06-10

### Added
- `get_capabilities` tool — returns the tool catalog and a non-destructive auth-status probe for better first-run discovery in lazy-loading clients.
- **Pagination** for `query_search_analytics`: new `start_row` parameter (Google's `startRow`), plus a `next_start_row` field in the response whenever a full page came back.
- **Parameter descriptions on every tool input** — including the `sc-domain:` vs URL-prefix property format trap, the YYYY-MM-DD date format, and the 2–3 day GSC data lag — so MCP clients make correct calls on the first try.
- **MCP tool annotations**: all five tools now declare `readOnlyHint: true` and human-readable titles.
- **Offline unit tests** (`npm run test:unit`, 15 tests): crypto roundtrip/tamper checks, OAuth URL construction, refresh-token error mapping, and Search Console request encoding — no deployment needed.
- **GitHub Actions CI**: typecheck + unit tests on every push and pull request.
- `SECURITY.md` with a private-reporting channel and a full data-handling inventory.

### Changed
- `query_search_analytics` now returns compact JSON shaped as `{ row_count, start_row, rows, next_start_row? }` instead of a pretty-printed bare array — roughly 3× fewer tokens for the same data.
- Default `row_limit` lowered from 1000 to **100**. Most conversational questions need far fewer rows; bulk consumers can still request up to 25,000 and paginate.
- Input validation tightened: dates must be `YYYY-MM-DD`, `row_limit` must be an integer in 1–25000.
- Error messages no longer hardcode Claude.ai — they now say "your MCP client (e.g. Claude.ai → Settings → Connectors)".
- The version reported by the MCP server and `get_capabilities` is now read from `package.json` (single source of truth).
- A failure inside the OAuth provider's `completeAuthorization` now returns a clean 500 instead of an unhandled exception.

### Fixed
- Server name: the MCP server now identifies as `mcp-gsc` (in the `McpServer` name and the `GET /` response body) to match the repo, package, and worker name — it was previously `hosted-gsc-mcp`.
- A transient Google error no longer deletes a user's stored credentials. `refreshAccessToken` now treats only a definitive `invalid_grant` as a revocation; other non-OK responses (bare 400/401, 5xx, network) propagate as plain errors, so a temporary blip can no longer trigger `deleteUser`.

## [0.1.0] - 2026-06-02

Initial public release — a hosted MCP server for Google Search Console, self-hostable on Cloudflare Workers.

### Added
- One-click Google OAuth onboarding (`/authorize` → Google → `/google/callback`): connect with your Google account, no API keys to copy.
- Four read-only tools: `list_sites`, `query_search_analytics`, `inspect_url`, `list_sitemaps`.
- Bring-your-own Google OAuth credentials and Cloudflare KV — see [SETUP.md](SETUP.md).
- AES-GCM encryption of stored Google refresh tokens (`src/crypto.ts`).
- Structural smoke tests (`npm run test:smoke`).
