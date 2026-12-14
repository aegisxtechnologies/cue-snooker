/** Console pages already rebuilt in the dark style. Anything else under /admin still shows its website styling. */
export function isConsolePath(path: string) {
  return path === '/admin' || path === '/admin/clubs' || path === '/admin/revenue' || path === '/admin/plans' || /^\/admin\/clubs\/(?!manage$)[^/]+$/.test(path);
}

/** Which sidebar link is the current page. "Clubs" covers the list and each club's page, not the account tools. */
export function isActiveNav(href: string, path: string) {
  if (href === '/admin') return path === '/admin';
  if (href === '/admin/clubs') return isConsolePath(path) && path.startsWith('/admin/clubs');
  return path === href || path.startsWith(href + '/');
}
