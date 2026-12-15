// Entry for the intercepted Playwright test only. Never built by the shop.
import "../portable-schema";
import { createRoot } from "react-dom/client";
import { ShopLanguageContext, type ShopLanguage } from "../../src/components/commercial/shop/i18n";
import { ConnectedInvoices } from "../../src/components/commercial/operations/merchant/invoices";
import "../../src/components/commercial/operations/merchant/merchant.css";
import "./preview.css";
const language = document.documentElement.lang as ShopLanguage;
createRoot(document.getElementById("register")!).render(
  <ShopLanguageContext.Provider value={language}>
    <ConnectedInvoices
      seller="seller-a"
      company="test-a"
      showOrder={(id) => {
        document.body.dataset.open = id;
      }}
    />
  </ShopLanguageContext.Provider>,
);
