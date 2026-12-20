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
export function followsCatalogue(path: string) {
  return (
    path === "/" ||
    path === "/search" ||
    path === "/reels" ||
    path.startsWith("/c/") ||
    path.startsWith("/product/")
  );
}
