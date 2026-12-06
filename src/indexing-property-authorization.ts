import { hasExplicitHttpAuthority } from './http-url-authority';
import { classifySearchConsolePropertyIdentifier } from './search-console-property-schema';

export interface SearchConsoleSite {
  siteUrl: string;
  permissionLevel: string;
}

const SITE_OWNER_PERMISSION = 'siteOwner';
const DOMAIN_PROPERTY_PREFIX = 'sc-domain:';

function parseHttpUrl(value: string, fieldName: string): URL {
  if (value !== value.trim() || !/^https?:\/\//i.test(value)) {
    throw new Error(`${fieldName} must be a fully qualified HTTP or HTTPS URL.`);
  }
  // WHATWG URL parsing silently removes controls and treats backslashes as slashes.
  // Reject ambiguous raw input before comparing a URL with its authorized property.
  if (/[\p{White_Space}\p{Cc}\\]/u.test(value)) {
    throw new Error(`${fieldName} must not contain raw whitespace, control characters, or backslashes.`);
  }
  if (!hasExplicitHttpAuthority(value)) {
    throw new Error(`${fieldName} must be a fully qualified HTTP or HTTPS URL with an explicit authority and no userinfo.`);
  }

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${fieldName} must be a fully qualified HTTP or HTTPS URL.`);
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error(`${fieldName} must use the HTTP or HTTPS scheme.`);
  }
  if (!url.hostname) {
    throw new Error(`${fieldName} must include a hostname.`);
  }
  if (url.username || url.password) {
    throw new Error(`${fieldName} must not include userinfo.`);
  }

  return url;
}

function parseDomainProperty(siteUrl: string): string {
  const domain = siteUrl.slice(DOMAIN_PROPERTY_PREFIX.length);
  // Validate the provider identifier before WHATWG parsing can repair it into
  // an otherwise valid property and accidentally confer owner permissions.
  if (classifySearchConsolePropertyIdentifier(siteUrl) !== 'domain') {
    throw new Error('site_url is not a valid Search Console domain property.');
  }

  const parsed = parseHttpUrl(`https://${domain}`, 'site_url');
  if (parsed.pathname !== '/' || parsed.search || parsed.hash || parsed.port) {
    throw new Error('site_url is not a valid Search Console domain property.');
  }

  return parsed.hostname;
}

function normalizeSiteUrl(siteUrl: string): string {
  if (siteUrl.startsWith(DOMAIN_PROPERTY_PREFIX)) {
    return `${DOMAIN_PROPERTY_PREFIX}${parseDomainProperty(siteUrl)}`;
  }

  const parsed = parseHttpUrl(siteUrl, 'site_url');
  // URL.search and URL.hash are empty even when a bare delimiter is present.
  if (/[?#]/.test(siteUrl)) {
    throw new Error('site_url must not include a query string or fragment.');
  }
  return parsed.href;
}

function isWithinUrlPrefix(target: URL, property: URL): boolean {
  if (target.origin !== property.origin) return false;

  // Search Console URL-prefix properties are literal URL prefixes. Do not
  // strengthen a provider-returned prefix into an invented path boundary.
  return target.href.startsWith(property.href);
}

function isWithinDomainProperty(target: URL, domain: string): boolean {
  return target.hostname === domain || target.hostname.endsWith(`.${domain}`);
}

/**
 * Confirms that a fully-qualified HTTP(S) URL belongs to the supplied Search
 * Console property. This is shared by URL Inspection and Indexing API guards
 * so both paths use identical URL-prefix and Domain-property semantics.
 */
export function assertUrlWithinSearchConsoleProperty(
  url: string,
  siteUrl: string,
  fieldName = 'url',
): void {
  const target = parseHttpUrl(url, fieldName);
  const normalizedSiteUrl = normalizeSiteUrl(siteUrl);

  if (normalizedSiteUrl.startsWith(DOMAIN_PROPERTY_PREFIX)) {
    if (isWithinDomainProperty(target, parseDomainProperty(normalizedSiteUrl))) {
      return;
    }
  } else if (isWithinUrlPrefix(target, new URL(normalizedSiteUrl))) {
    return;
  }

  throw new Error(
    `${fieldName} must belong to the site_url Search Console property.`,
  );
}

/**
 * Confirms that an Indexing API URL is contained by an owner-level Search
 * Console property available to the authenticated account. URL parsing avoids
 * string-prefix and userinfo lookalike bypasses before any page fetch occurs.
 */
export function assertIndexingUrlAuthorized(
  url: string,
  siteUrl: string,
  sites: SearchConsoleSite[],
): void {
  const normalizedSiteUrl = normalizeSiteUrl(siteUrl);
  const matchingSites = sites.filter((site) => {
    try {
      return normalizeSiteUrl(site.siteUrl) === normalizedSiteUrl;
    } catch {
      return false;
    }
  });

  // Equivalent property spellings must not turn contradictory permission evidence
  // into an owner grant merely because one matching entry claims ownership.
  const permissions = new Set(matchingSites.map((site) => site.permissionLevel));
  if (permissions.size > 1) {
    throw new Error('Search Console returned conflicting permissions for the selected property.');
  }
  if (!permissions.has(SITE_OWNER_PERMISSION)) {
    throw new Error(
      'site_url must be a Search Console property where the authenticated Google account is an owner.',
    );
  }

  assertUrlWithinSearchConsoleProperty(url, normalizedSiteUrl);
}

export function assertIndexingRequestUrl(url: string): void {
  parseHttpUrl(url, 'url');
  if (url.includes('#')) {
    throw new Error('url must not include a fragment for the Indexing API.');
  }
}
