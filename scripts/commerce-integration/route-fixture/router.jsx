import { sample, account } from "./sample.mjs";
export const state = { id: "p0", search: {} };
export function createFileRoute() {
  return (setup) => ({
    ...setup,
    useLoaderData: () => state.panel,
    component: setup.component,
    useParams: () => ({ id: state.id }),
    useSearch: () => setup.validateSearch?.(state.search) ?? state.search,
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
  select({ location: { pathname: "/seller/products" } });
const navigate = (to) => {
  if (sample.catalogue && to.to === "/seller/products") {
    sample.actions.push("catalogue");
    window.fixture.render("listed");
    return;
  }
  throw Error("Not routed in a component fixture");
};
export const useNavigate = () => navigate;
