/** Reject authority syntax that the WHATWG URL parser would silently repair. */
export function hasExplicitHttpAuthority(value: string): boolean {
  return /^https?:\/\/[^/?#@]+(?:[/?#]|$)/i.test(value);
}
