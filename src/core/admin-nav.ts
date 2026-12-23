/** Every console page now uses the dark console styling. Anything else under /admin is not a page the console knows. */
const PAGES = new Set([
  '/admin', '/admin/clubs', '/admin/revenue', '/admin/plans', '/admin/map', '/admin/areas', '/admin/support', '/admin/health', '/admin/growth',
  '/admin/settings', '/admin/settings/payments',
  '/admin/clubs/manage', '/admin/onboard', '/admin/whatsapp', '/admin/analytics', '/admin/devices', '/admin/audit',
]);

/** A club's own page (or its read-only owner view). "manage" is the account tools page, not a club id. */
export function isClubPage(path: string) {
  return /^\/admin\/clubs\/(?!manage(?:\/|$))[^/]+(\/view)?$/.test(path);
}

export function isConsolePath(path: string) {
  return PAGES.has(path) || isClubPage(path);
}

/** Which sidebar link is the current page. "Clubs" covers the list and each club's page, not the account tools. */
export function isActiveNav(href: string, path: string) {
  if (href === '/admin') return path === '/admin';
  if (href === '/admin/clubs') return path === '/admin/clubs' || isClubPage(path);
  return path === href || path.startsWith(href + '/');
}
