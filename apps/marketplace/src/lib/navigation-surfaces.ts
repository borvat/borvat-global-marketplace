// Public shop profiles are children of /seller, the entry page for selling.
// All other seller paths have their own navigation and shop selector.
export function managerSurface(pathname: string, publicSeller: boolean) {
  return (
    pathname === "/owner-review" ||
    (!publicSeller && pathname.startsWith("/seller/")) ||
    pathname.startsWith("/admin/") ||
    pathname.startsWith("/review/") ||
    pathname.startsWith("/support/")
  );
}
// A second sticky header can hide the focused filter above the comparison
// on small product screens. Keep only the comparison in view there.
export function catalogueHeader(path: string) {
  if (path.startsWith("/product/")) return "desktop";
  if (path === "/" || path === "/search" || path === "/reels" || path.startsWith("/c/"))
    return "all";
  return "none";
}
