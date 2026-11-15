/**
 * Only allow same-origin absolute paths as post-login destinations. Rejecting
 * protocol-relative values prevents open redirects through crafted state.
 */
export function getInternalRedirect(state: unknown, fallback = '/'): string {
  if (typeof state !== 'object' || state === null) {
    return fallback;
  }

  const from = (state as { from?: unknown }).from;

  if (typeof from !== 'string' || !from.startsWith('/') || from.startsWith('//')) {
    return fallback;
  }

  return from;
}
