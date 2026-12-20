import { sample, account } from "./sample.mjs";
export const state = { id: "p0", search: {} };
export function createFileRoute(id) {
  return (setup) => ({
    ...setup,
    id,
    useLoaderData: () => state.panel,
    component: setup.component,
    useParams: () => ({ id: state.id, slug: state.id }),
    useSearch: () =>
      setup.validateSearch?.parse?.(state.search) ??
      setup.validateSearch?.(state.search) ??
      state.search,
    useRouteContext: () => ({
      user: { id: state.guard ? state.id : account() },
    }),
  });
}
export function Link({ to, params, search, ...rest }) {
  const query = new URLSearchParams(search ?? {}).toString();
  return (
    <a
      {...rest}
      href={
        to
          .replace("$id", params?.id ?? "")
          .replace("$slug", params?.slug ?? "") + (query ? "?" + query : "")
      }
    />
  );
}
export function Outlet() {
  return <h1>Protected test</h1>;
}
export function redirect() {
  throw Error("Not routed in a component fixture");
}
export const useRouterState = ({ select }) =>
  select({
    matches: [{ routeId: state.routeId }],
    location: {
      pathname: state.path,
      search: state.search,
    },
  });
const navigate = (to) => {
  if (sample.browse && (to.to === "/search" || to.to === "/c/$slug")) {
    window.fixture.render(
      to.to === "/search" ? "search" : "category",
      to.params?.slug || state.id,
      to.search ?? {},
    );
    return;
  }

  if (sample.catalogue && to.to === "/seller/products") {
    sample.actions.push("catalogue");
    window.fixture.render("listed");
    return;
  }
  throw Error("Not routed in a component fixture");
};
export const useNavigate = () => navigate;

// This fixture always renders on the client. site-browser checks real SSR.
export const useHydrated = () => true;
