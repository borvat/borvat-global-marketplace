import { createContext } from "react";
import type { CommercialDemoAdapter } from "../../lib/commercial/demo-adapter";

export const ApplicationContext = createContext<CommercialDemoAdapter | null>(null);
