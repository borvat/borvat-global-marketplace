import { offlineValidatorConfig } from "../portable-schema";
import { createRoot } from "react-dom/client";
import { App } from "./app";
import "../../src/components/commercial/operations/merchant/merchant.css";
import "../../src/components/commercial/operations/merchant/example/calculator.css";
import "./preview.css";
if (!offlineValidatorConfig.jitless) throw Error("Offline configuration missing");
createRoot(document.getElementById("workshop")!).render(<App />);
