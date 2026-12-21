import { PayoutPractice } from "../commercial/operations/merchant/example/practice";
import { ShopLanguageContext } from "../commercial/shop/i18n";
import practiceCss from "../../practice.css?url";
import { useFinance } from "./finance-labels";

export default function PayoutLab() {
  const { lang } = useFinance();
  return (
    <ShopLanguageContext.Provider value={lang}>
      <link rel="stylesheet" href={practiceCss} precedence="default" />
      <div className="bv" lang={lang} dir={lang === "ar" ? "rtl" : "ltr"}>
        <PayoutPractice />
      </div>
    </ShopLanguageContext.Provider>
  );
}
