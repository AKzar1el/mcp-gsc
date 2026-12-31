import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  assertIndexingRequestUrl,
  assertIndexingUrlAuthorized,
  assertUrlWithinSearchConsoleProperty,
  type SearchConsoleSite,
} from '../src/indexing-property-authorization';
import { checkIndexingEligibility } from '../src/google';

const ownerPrefix: SearchConsoleSite = {
  siteUrl: 'https://example.com/jobs/',
  permissionLevel: 'siteOwner',
};

const ownerDomain: SearchConsoleSite = {
  siteUrl: 'sc-domain:example.com',
  permissionLevel: 'siteOwner',
};

function assertAuthorized(
  url: string,
  siteUrl: string,
  sites: SearchConsoleSite[],
): void {
  assert.doesNotThrow(() => assertIndexingUrlAuthorized(url, siteUrl, sites));
}

function assertRejected(
  url: string,
  siteUrl: string,
  sites: SearchConsoleSite[],
  message: RegExp,
): void {
  assert.throws(
    () => assertIndexingUrlAuthorized(url, siteUrl, sites),
    message,
  );
}

test('Indexing authorization accepts URLs within an owner URL-prefix property', () => {
  assertAuthorized(
    'HTTPS://EXAMPLE.COM:443/jobs/engineer',
    'https://EXAMPLE.com:443/jobs/',
    [ownerPrefix],
  );
  assertAuthorized(
    'https://example.com/jobs/',
    ownerPrefix.siteUrl,
    [ownerPrefix],
  );
});

test('Indexing authorization follows Search Console literal URL-prefix semantics', () => {
  const prefixWithoutTrailingSlash: SearchConsoleSite = {
    siteUrl: 'https://example.com/jobs',
    permissionLevel: 'siteOwner',
  };
  assertAuthorized('https://example.com/jobs', prefixWithoutTrailingSlash.siteUrl, [prefixWithoutTrailingSlash]);
  assertAuthorized('https://example.com/jobs/engineer', prefixWithoutTrailingSlash.siteUrl, [prefixWithoutTrailingSlash]);
  assertAuthorized(
    'https://example.com/jobs-other/engineer',
    prefixWithoutTrailingSlash.siteUrl,
    [prefixWithoutTrailingSlash],
  );
});

test('Indexing authorization rejects URLs outside a URL-prefix property', () => {
  for (const url of [
    'https://example.com/job/engineer',
    'https://example.com/jobs-other/engineer',
    'http://example.com/jobs/engineer',
    'https://sub.example.com/jobs/engineer',
    'https://example.com.evil.test/jobs/engineer',
  ]) {
    assertRejected(url, ownerPrefix.siteUrl, [ownerPrefix], /must belong/);
  }
});

test('Indexing authorization accepts the root domain and subdomains for a domain property', () => {
  assertAuthorized('https://example.com/jobs/engineer', ownerDomain.siteUrl, [ownerDomain]);
  assertAuthorized('http://jobs.example.com/opening/1', ownerDomain.siteUrl, [ownerDomain]);
});

test('Indexing authorization never derives ownership from a malformed domain identifier', () => {
  const url = 'https://example.com/jobs/engineer';
  for (const siteUrl of ['sc-domain:%65xample.com', 'sc-domain:example%2ecom']) {
    assertRejected(url, ownerDomain.siteUrl, [{ ...ownerDomain, siteUrl }], /must be a Search Console property.*owner/);
    assert.throws(() => assertUrlWithinSearchConsoleProperty(url, siteUrl), /not a valid Search Console domain property/);
  }
  assertAuthorized(url, ownerDomain.siteUrl, [{ ...ownerDomain, siteUrl: 'sc-domain:EXAMPLE.COM' }]);
  assertAuthorized('https://xn--bcher-kva.example/jobs', 'sc-domain:bücher.example', [
    { siteUrl: 'sc-domain:xn--bcher-kva.example', permissionLevel: 'siteOwner' },
  ]);
});

test('Indexing authorization rejects lookalikes outside a domain property', () => {
  for (const url of [
    'https://example.com.evil.test/jobs/engineer',
    'https://evil-example.com/jobs/engineer',
    'https://example.org/jobs/engineer',
  ]) {
    assertRejected(url, ownerDomain.siteUrl, [ownerDomain], /must belong/);
  }
});

test('Indexing authorization rejects malformed, non-HTTP, and userinfo URLs', () => {
  for (const url of [
    '/jobs/engineer',
    'example.com/jobs/engineer',
    'https:example.com/jobs/engineer',
    'ftp://example.com/jobs/engineer',
    'https://example.com@evil.test/jobs/engineer',
  ]) {
    assert.throws(() => assertIndexingRequestUrl(url), /fully qualified|HTTP or HTTPS|userinfo/);
  }
});

test('Shared URL authorization rejects raw characters silently normalized by URL parsing', () => {
  for (const url of [
    'https://example.com/jobs\\engineer',
    'https://example.com/jobs/eng\tineer',
    'https://example.com/jobs/eng\nineer',
    'https://example.com/jobs/eng\rineer',
    'https://example.com/jobs/eng\u0000ineer',
  ]) {
    assert.throws(
      () => assertUrlWithinSearchConsoleProperty(url, ownerPrefix.siteUrl, 'inspection_url'),
      /raw whitespace|control characters|backslashes/,
    );
    assert.throws(
      () => assertIndexingRequestUrl(url),
      /raw whitespace|control characters|backslashes/,
    );
  }
});

test('Shared URL authorization rejects repaired HTTP authorities before containment', () => {
  for (const url of [
    'https:///example.com/jobs/engineer',
    'https:////example.com/jobs/engineer',
    'https://@example.com/jobs/engineer',
    'https://:@example.com/jobs/engineer',
  ]) {
    assert.throws(() => assertIndexingRequestUrl(url), /fully qualified|userinfo/);
    assert.throws(
      () => assertUrlWithinSearchConsoleProperty(url, ownerPrefix.siteUrl, 'inspection_url'),
      /fully qualified|userinfo/,
    );
    assert.throws(
      () => assertUrlWithinSearchConsoleProperty('https://example.com/jobs/engineer', url),
      /fully qualified|userinfo/,
    );
  }
  assert.doesNotThrow(() => assertIndexingRequestUrl('HTTPS://EXAMPLE.COM:443/jobs/@engineer?ref=%40'));
});

test('Indexing API URL validation rejects fragments without restricting URL Inspection', () => {
  for (const url of [
    'https://example.com/jobs/engineer#details',
    'https://example.com/jobs/engineer#',
    'https://example.com/jobs/engineer?ref=job#',
  ]) {
    assert.throws(() => assertIndexingRequestUrl(url), /fragment/);
  }
  for (const url of [
    'https://example.com/jobs/engineer?ref=job',
    'https://example.com/jobs/engineer?',
    'https://example.com/jobs/engineer%23details?ref=%23',
  ]) {
    assert.doesNotThrow(() => assertIndexingRequestUrl(url));
  }
  assert.doesNotThrow(() =>
    assertUrlWithinSearchConsoleProperty(
      'https://example.com/jobs/engineer#details',
      'https://example.com/jobs/',
      'inspection_url',
    ),
  );
});

test('URL-prefix property authorization rejects even empty query and fragment delimiters', () => {
  for (const suffix of ['?', '#', '?ref=job', '#details']) {
    const property = `${ownerPrefix.siteUrl}${suffix}`;
    assert.throws(
      () => assertUrlWithinSearchConsoleProperty(property, property, 'inspection_url'),
      /site_url must not include a query string or fragment/,
    );
    assert.throws(
      () => assertIndexingUrlAuthorized(property, property, [{ ...ownerPrefix, siteUrl: property }]),
      /site_url must not include a query string or fragment/,
    );
  }
  const encodedProperty = 'https://example.com/jobs/%3F%23/';
  assertAuthorized(`${encodedProperty}engineer`, encodedProperty, [{ ...ownerPrefix, siteUrl: encodedProperty }]);
});

test('Search Console URL containment accepts URL-prefix descendants and Domain-property subdomains', () => {
  assert.doesNotThrow(() =>
    assertUrlWithinSearchConsoleProperty(
      'https://example.com/jobs/engineer?source=gsc#details',
      'https://example.com/jobs/',
      'inspection_url',
    ),
  );
  assert.doesNotThrow(() =>
    assertUrlWithinSearchConsoleProperty(
      'http://careers.example.com/opening/1',
      'sc-domain:example.com',
      'inspection_url',
    ),
  );
});

test('Search Console URL containment rejects malformed and out-of-property inspection URLs', () => {
  for (const inspectionUrl of [
    '/jobs/engineer',
    'ftp://example.com/jobs/engineer',
    'https://example.com@evil.test/jobs/engineer',
  ]) {
    assert.throws(
      () =>
        assertUrlWithinSearchConsoleProperty(
          inspectionUrl,
          'https://example.com/jobs/',
          'inspection_url',
        ),
      /inspection_url must be a fully qualified HTTP or HTTPS URL|inspection_url must not include userinfo/,
    );
  }

  for (const inspectionUrl of [
    'https://example.com/jobs-other/engineer',
    'https://sub.example.com/jobs/engineer',
    'http://example.com/jobs/engineer',
  ]) {
    assert.throws(
      () =>
        assertUrlWithinSearchConsoleProperty(
          inspectionUrl,
          'https://example.com/jobs/',
          'inspection_url',
        ),
      /inspection_url must belong to the site_url Search Console property/,
    );
  }
});

test('Indexing authorization rejects missing and insufficiently permitted properties', () => {
  assertRejected(
    'https://example.com/jobs/engineer',
    ownerPrefix.siteUrl,
    [],
    /must be a Search Console property.*owner/,
  );
  assertRejected(
    'https://example.com/jobs/engineer',
    ownerPrefix.siteUrl,
    [{ ...ownerPrefix, permissionLevel: 'siteFullUser' }],
    /must be a Search Console property.*owner/,
  );
});

test('Indexing authorization rejects conflicting grants for equivalent property identifiers in either order', () => {
  const url = 'https://example.com/jobs/engineer';
  for (const siteUrl of [ownerPrefix.siteUrl, 'https://EXAMPLE.COM:443/jobs/']) {
    const restricted = { siteUrl, permissionLevel: 'siteRestrictedUser' };
    for (const sites of [[ownerPrefix, restricted], [restricted, ownerPrefix]]) {
      assertRejected(url, ownerPrefix.siteUrl, sites, /conflicting permissions/);
    }
  }
  assertAuthorized(url, ownerPrefix.siteUrl, [ownerPrefix, { ...ownerPrefix, siteUrl: 'https://EXAMPLE.COM:443/jobs/' }]);
  assertAuthorized(url, ownerPrefix.siteUrl, [ownerPrefix, { ...ownerPrefix, siteUrl: 'https://example.com/other/', permissionLevel: 'siteRestrictedUser' }]);
});

test('Indexing eligibility does not follow redirects outside the authorized URL', async () => {
  const originalFetch = globalThis.fetch;
  let redirectMode: RequestRedirect | undefined;
  globalThis.fetch = async (_input, init) => {
    redirectMode = init?.redirect;
    return new Response('', {
      status: 302,
      headers: { location: 'https://evil.test/' },
    });
  };

  try {
    const result = await checkIndexingEligibility('https://example.com/jobs/engineer');
    assert.equal(redirectMode, 'manual');
    assert.equal(result.eligible, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
