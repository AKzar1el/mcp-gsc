import { z } from 'zod';
import { hasExplicitHttpAuthority } from './http-url-authority';

export const SITEMAP_URL_SCHEMA = z
  .string()
  // Check the original string before URL parsing normalizes whitespace and backslashes.
  .refine(
    (value) => value === value.trim() && !/[\p{White_Space}\p{Cc}\\]/u.test(value),
    'Sitemap URL must not contain raw whitespace, control characters, or backslashes.',
  )
  .url()
  .refine((value) => {
    if (!hasExplicitHttpAuthority(value)) return false;
    try {
      const parsed = new URL(value);
      return (
        (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
        parsed.username === '' &&
        parsed.password === '' &&
        !value.includes('#')
      );
    } catch {
      return false;
    }
  }, 'Sitemap URL must use http:// or https:// without embedded credentials or fragments.');
