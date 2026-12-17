import { useContext } from "react";
import type { CommercialDemoAdapter } from "../../lib/commercial/demo-adapter";
import { ApplicationContext } from "./application-context";

export function useIsolatedCommerceAdapter(): CommercialDemoAdapter {
  const adapter = useContext(ApplicationContext);
  if (!adapter) throw new Error("Isolated commerce provider is missing.");
  return adapter;
}
