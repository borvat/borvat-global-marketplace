import {
  demoProduct,
  type ProductContact,
} from "../../../../../../packages/markets/demo-product.mjs";
import { MARKETS } from "../../../../../../packages/markets/index.mjs";
import { CONNECTED_TEST_COMMERCE } from "../../../lib/commercial/runtime-mode";
import { useShopCopy, useShopLanguage } from "./i18n";
import { useShop } from "./shop-context";

function Contact({ contact }: { contact: ProductContact }) {
  return (
    <dd dir="ltr" className="text-start [overflow-wrap:anywhere]">
      {contact.name}
      <br />
      {contact.address}
      <br />
      {contact.email}
    </dd>
  );
}

export function ProductInformation({ productId }: { productId: string }) {
  const { snapshot, route } = useShop(),
    copy = useShopCopy(),
    language = useShopLanguage();
  const info = CONNECTED_TEST_COMMERCE
    ? snapshot.productSheets?.[productId]
    : demoProduct(productId);
  if (!info || info.productId !== productId) return null;
  const displayed = info.instruction[language] ? language : MARKETS[route.country].language;
  return (
    <details
      data-testid="product-info"
      className="mt-6 border-y border-border py-3 text-sm [overflow-wrap:anywhere]"
    >
      <summary className="cursor-pointer py-1 font-bold text-primary">
        {copy("Productveiligheid en fabrikant")}
      </summary>
      <p className="mt-3" lang={displayed} dir={displayed === "ar" ? "rtl" : "ltr"}>
        {info.instruction[displayed]}
      </p>
      <dl>
        <div>
          <dt>{copy("Modelnummer")}</dt>
          <dd>
            <bdi>{info.model}</bdi>
          </dd>
        </div>
        <div>
          <dt>{copy("Fabrikant")}</dt>
          <Contact contact={info.manufacturer} />
        </div>
        <div>
          <dt>{copy("Verantwoordelijke in de EU")}</dt>
          <Contact contact={info.responsible} />
        </div>
      </dl>
      <p className="mt-2 text-xs text-muted-foreground">
        {copy("Fictieve contactgegevens, alleen voor deze test.")}
      </p>
    </details>
  );
}
