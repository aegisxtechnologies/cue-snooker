/** Console pages already rebuilt in the dark style. Anything else under /admin still shows its website styling. */
const REBUILT = new Set([
  '/admin', '/admin/clubs', '/admin/revenue', '/admin/plans', '/admin/map', '/admin/areas', '/admin/support', '/admin/health', '/admin/growth',
  '/admin/settings', '/admin/settings/payments',
]);

export function isConsolePath(path: string) {
  return REBUILT.has(path) || /^\/admin\/clubs\/(?!manage(?:\/|$))[^/]+(\/view)?$/.test(path);
}

/** Which sidebar link is the current page. "Clubs" covers the list and each club's page, not the account tools. */
export function isActiveNav(href: string, path: string) {
  if (href === '/admin') return path === '/admin';
  if (href === '/admin/clubs') return isConsolePath(path) && path.startsWith('/admin/clubs');
  return path === href || path.startsWith(href + '/');
}
