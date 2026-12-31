---
name: gsc-property-readiness
description: Diagnose a first-use Google Search Console MCP connection and verify one exact authorized property before starting read-only analysis.
---

# Verify Search Console property readiness

Use this workflow for a new connection, a reconnect after revoked access, or a switch to an explicitly authorized property. Keep configuration, local credential state and actual Google property access separate. This workflow does not modify configuration, create properties or verify ownership on Google's behalf.

## 1. Check the connection boundary

- For a new local launcher, ask the user to follow the repository's `SETUP.md` and explicitly select `GSC_ACCESS_MODE=readonly`. If the installed launcher supports `--check-config`, the user can run `npx -y @digestseo/mcp-gsc --check-config` with their existing environment. This checks configuration syntax and reports the expected callback and endpoint; it does not start the server, contact Google, prove callback registration or verify account access. Do not execute setup commands or change an existing deployment automatically.
- The repository plugin's loopback endpoint requires a running local launcher on the same machine. For a remote client, use its separately configured, authorized HTTPS endpoint. If MCP tools are unavailable, stop and have the user check the connection and complete normal client OAuth. A raw unauthenticated `/mcp` response of 401 is expected, not evidence that a Google property is unavailable.
- Do not request or display OAuth tokens, client secrets, encryption keys, passwords or verification codes. Reconnection belongs in the client's normal OAuth flow.

## 2. Establish what is actually known

Call `server.capabilities` once, with no arguments. Record `access_mode`, `auth_status`, `auth_status_basis` and `provider_auth_live_verified`. `connected` is evidence of a stored refresh credential, not proof of live Google access. If `not_connected` or `unknown`, report the limitation and stop before any analysis; suggest normal reconnection or checking local configuration. In read-write mode, keep this workflow read-only without changing the configured mode or scopes.

If the client supports MCP prompts, `gsc-property-readiness-review` provides the same guided property check. Retrieving the prompt makes no Google API request; follow either that guidance or the direct steps below, not both. Reuse an already obtained capabilities result from this run instead of repeating it.

## 3. Check one selected property or discover candidates

When the user has supplied an exact authorized `site_url`, call `sites.get` once if credentials and normal read quota permit. Do not call `sites.list` when the exact identifier is known. Example inputs only; use the actual property exactly as supplied:

```json
{"site_url":"https://example.com/de/"}
```

Preserve the protocol, host, path, case and trailing slash; never replace a URL-prefix property with a broader `sc-domain:` property. Read `site.siteUrl`, `permissionLevel`, `verification_state` and `owner` from the returned evidence. Report read-ready only when the exact returned identifier matches, the permission is `siteOwner`, `siteFullUser` or `siteRestrictedUser`, `verification_state` is `verified`, and the owner flag agrees with the permission. `siteUnverifiedUser`, unknown or contradictory permissions, missing fields, mismatches and provider errors are not verified access. Stop instead of selecting another property or account. Read-ready does not authorize mutations or guarantee that all tools will succeed.

If no property was selected, use `sites.list` for bounded discovery:

```json
{"start_row":0,"limit":100}
```

Follow `result_page.next_start_row` only when `has_more` is true and the continuation advances, for at most three pages total. Stop on errors, quota limits or missing/nonadvancing continuation. Record whether the observed list is complete or partial; an error is not an empty list. Preserve unsupported provider identifiers marked `mcp_site_url_accepted: false` as unsupported, not invented API identifiers. Do not silently select a property. Ask the user to choose one exact authorized, supported identifier before calling `sites.get` in a subsequent step.

## 4. Report a usable readiness result

Return the configured access mode, local credential evidence, exact selected property (or unselected), observed permission and verification evidence, and one next action. Use these distinctions:

- **Read-ready:** a successful exact Google property read with consistent verified permissions. Offer one relevant read-only workflow, such as a weekly review or visibility investigation, instead of automatically spending more quota.
- **Selection needed:** discovery returned candidates, but no exact property was authorized. Report only the observed candidates to the authorized user and request selection; a partial list is not a complete property count.
- **Not verified:** connection, provider access, or property permission is missing, unverified or uncertain. Report the precise limitation and appropriate reconnection or property-selection step; do not claim the property was deleted or another account lacks access.

Never call Search Console write tools. Do not consume URL Inspection quota just to test readiness, repeat a refused read, change OAuth scopes, or publish property data. The provider reads and any retries consume normal read quota; no live Google authorization is established by configuration preflight or capabilities alone.
