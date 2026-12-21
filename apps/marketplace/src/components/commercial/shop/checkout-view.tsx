import { LocalLink } from "./local-link";
import { LegalGuaranteeNotice } from "../../legal-guarantee-notice";
import { useShopCopy, useShopMoney } from "./i18n";
import { useShopText, countryNames, usePaymentCopy } from "./i18n";
import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { Loader2, Lock } from "lucide-react";
import { COUNTRIES, MARKETS } from "../../../../../../packages/markets/index.mjs";
import { useCheckoutQuote } from "./use-checkout-quote";
import {
  deliveryProfile,
  deliveryPrice,
} from "../../../../../../packages/markets/delivery-rates.mjs";
import { deliveryWindow } from "../../../../../../packages/markets/delivery-calendar.mjs";
import { useDeliveryClock } from "./delivery-date";
import { Arrival } from "./delivery-info";
import { QuoteNotice } from "./checkout-quote";
import {
  validateCheckout,
  type CheckoutErrors,
  type CheckoutField,
  type CheckoutInput,
} from "../../../lib/commercial/checkout-validation";
import {
  SHIPPING_METHODS,
  orderTotals,
  type ShippingMethodId,
  marketPayments,
} from "../../../lib/commercial/shop-pricing";
import { useShop } from "./shop-context";
import { RestoringState } from "./cart-view";
import { TestNotice, TotalsBlock, primaryButton } from "./shop-parts";
const sampleAddresses = {
  NL: { street: "Teststraat", postalCode: "1234 AB", city: "Utrecht", phone: "+31 6 12345678" },
  BE: { street: "Teststraat", postalCode: "1000", city: "Brussel", phone: "+32 470 123456" },
  DE: { street: "Teststraße", postalCode: "10115", city: "Berlin", phone: "+49 30 1234567" },
  FR: { street: "rue Test", postalCode: "75001", city: "Paris", phone: "+33 1 23 45 67 89" },
};
const emptyDeliveryAddress = {
  street: "",
  houseNumber: "",
  addition: "",
  postalCode: "",
  city: "",
};
const deliveryAddress = ({ street, houseNumber, addition, postalCode, city }: CheckoutInput) => ({
  street,
  houseNumber,
  addition,
  postalCode,
  city,
});
type DeliveryDrafts = Partial<Record<CheckoutInput["country"], ReturnType<typeof deliveryAddress>>>;

const FIELD_ORDER: CheckoutField[] = [
  "firstName",
  "lastName",
  "email",
  "phone",
  "street",
  "houseNumber",
  "addition",
  "postalCode",
  "city",
  "country",
  "shippingMethod",
  "paymentMethod",
  "acceptTest",
];

function Field({
  id,
  label,
  error,
  children,
  optional,
}: {
  id: string;
  label: string;
  error?: string;
  children: ReactNode;
  optional?: boolean;
}) {
  const copy = useShopCopy();
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1 block text-sm font-medium">
        {label}{" "}
        {optional && (
          <span className="font-normal text-muted-foreground">{copy("(optioneel)")}</span>
        )}
      </label>
      {children}
      {error && (
        <p id={`${id}-error`} data-testid={`${id}-error`} className="mt-1 text-sm text-destructive">
          {copy(error)}
        </p>
      )}
    </div>
  );
}
const inputClass = (error?: string) =>
  `h-11 w-full rounded-md border bg-background px-3 focus-visible:outline-2 focus-visible:outline-ring ${error ? "border-destructive" : "border-border"}`;

export function CheckoutView() {
  const copy = useShopCopy();
  const formatEur = useShopMoney();
  const nl = useShopText();
  const { adapter, snapshot, route, link, navigate } = useShop();
  const paymentCopy = usePaymentCopy();
  const methods = marketPayments(route.country);
  const [values, setForm] = useState<CheckoutInput>({
    firstName: "",
    lastName: "",
    email: "",
    phone: "",
    street: "",
    houseNumber: "",
    addition: "",
    postalCode: "",
    city: "",
    country: route.country,
    shippingMethod: "standaard",
    paymentMethod: methods[0],
    acceptTest: false,
  });
  const [sampleUsed, setSampleUsed] = useState(false);
  const [deliveryDrafts, setDeliveryDrafts] = useState<DeliveryDrafts>({});
  const [consent, setConsent] = useState("");
  const offer = useCheckoutQuote(values.shippingMethod);
  const clock = useDeliveryClock();
  const card = deliveryProfile(offer.rate);
  const anchor = offer.quote?.deliveryWindow?.quotedAt ?? clock;
  const estimate =
    anchor === null ? null : deliveryWindow(anchor, route.country, offer.service, offer.rate);
  const priceKey = JSON.stringify([
    estimate?.dispatch,
    estimate?.from,
    estimate?.to,
    offer.rate,
    offer.quote?.id,
    route.country,
    route.checkoutSeller,
    offer.service,
    values.paymentMethod,
    snapshot.cart,
    snapshot.offers.map((o) => [o.id, o.priceCents]),
  ]);
  const form: CheckoutInput = {
    ...values,
    country: route.country,
    shippingMethod: offer.service,
    paymentMethod: methods.includes(values.paymentMethod) ? values.paymentMethod : methods[0],
    acceptTest: values.acceptTest && consent === priceKey,
  };
  const [errors, setErrors] = useState<CheckoutErrors>({});
  const [submitError, setSubmitError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [placedId, setPlacedId] = useState("");
  const busy = useRef(false);
  const key = useRef<string | null>(null);
  const newCountry = values.country !== route.country;
  const methodUnavailable = values.shippingMethod !== offer.service;
  if (newCountry || methodUnavailable) {
    // Switching destination can also remove express. Commit a single form transition so
    // the service fallback never overwrites the new sample address or payment method.
    const restoredAddress = newCountry ? deliveryDrafts[route.country] : undefined;
    if (newCountry && !sampleUsed) {
      // A five-digit postcode can look valid in several markets. Keep each
      // address in its own form-only draft rather than carrying it across.
      setDeliveryDrafts((drafts) => ({ ...drafts, [values.country]: deliveryAddress(values) }));
    }
    if (restoredAddress && sampleUsed) setSampleUsed(false);
    setForm({
      ...form,
      ...(newCountry &&
        (restoredAddress ??
          (sampleUsed
            ? { ...emptyDeliveryAddress, ...sampleAddresses[route.country], houseNumber: "12" }
            : emptyDeliveryAddress))),
      paymentMethod: newCountry ? methods[0] : form.paymentMethod,
      acceptTest: false,
    });
    setConsent("");
    setErrors({});
    setSubmitError(
      methodUnavailable
        ? "De snelle bezorging is voor dit aanbod niet beschikbaar. Controleer je keuze."
        : "",
    );
  }
  if (!snapshot.restored) return <RestoringState />;
  if (placedId)
    return (
      <p role="status" className="py-10 text-center">
        {nl.placing}
      </p>
    );
  const { lines, split, blocked } = offer;
  if (split)
    return (
      <div className="space-y-3 py-10" data-testid="checkout-separate">
        <h1 tabIndex={-1} className="text-2xl font-bold">
          {copy("Reken in deze testwinkel per verkoper af.")}
        </h1>
        <LocalLink href={link("/cart")} className="bv-link">
          {copy("Naar mandje")}
        </LocalLink>
      </div>
    );
  if (!lines.length)
    return (
      <div data-testid="checkout-empty" className="space-y-3 py-10 text-center">
        <h1 tabIndex={-1} className="text-2xl font-bold">
          {route.checkoutSeller
            ? copy("Deze winkel heeft geen artikelen meer in je mandje.")
            : nl.emptyCart}
        </h1>
        <LocalLink href={link("/cart")}>{copy("Retour naar mandje")}</LocalLink>
      </div>
    );
  const unavailable = blocked || offer.waiting || !estimate;
  const set = <K extends CheckoutField>(field: K, value: CheckoutInput[K]) => {
    if (field === "acceptTest") setConsent(value ? priceKey : "");
    if (field === "paymentMethod" || field === "shippingMethod") setConsent("");
    if (field in emptyDeliveryAddress || field === "phone") setSampleUsed(false);
    setForm((f) => ({ ...f, [field]: value }));
    if (errors[field]) setErrors((e) => ({ ...e, [field]: undefined }));
  };
  const blur = (field: CheckoutField) => {
    const message = validateCheckout(form)[field];
    setErrors((e) => ({ ...e, [field]: message }));
  };
  const text = (
    field: CheckoutField,
    label: string,
    extra: Record<string, string> = {},
    optional = false,
  ) => (
    <Field id={`checkout-${field}`} label={label} error={errors[field]} optional={optional}>
      <input
        id={`checkout-${field}`}
        data-testid={`checkout-${field}`}
        value={form[field] as string}
        aria-invalid={!!errors[field]}
        aria-describedby={errors[field] ? `checkout-${field}-error` : undefined}
        aria-required={!optional}
        onChange={(e) => set(field, e.target.value as never)}
        onBlur={() => blur(field)}
        className={inputClass(errors[field])}
        {...extra}
      />
    </Field>
  );
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy.current || unavailable) return;
    setSubmitError("");
    const found = validateCheckout(form);
    if (adapter.placeServerOrder && !form.email.trim().toLowerCase().endsWith(".test"))
      found.email = "Gebruik een fictief adres met een e-mailadres dat eindigt op .test.";
    setErrors(found);
    const first = FIELD_ORDER.find((f) => found[f]);
    if (first) {
      setSubmitError(nl.fixErrors);
      document.getElementById(`checkout-${first}`)?.focus();
      return;
    }
    busy.current = true;
    key.current ??= globalThis.crypto.randomUUID();
    setSubmitting(true);
    try {
      const id = adapter.placeServerOrder
        ? await adapter.placeServerOrder(form, key.current!, route.checkoutSeller, offer.quote)
        : adapter.placeTestOrder(form, key.current!, route.checkoutSeller, {
            rate: offer.rate,
            estimate,
          });
      setPlacedId(id);
      navigate(link(`/bestelling/${encodeURIComponent(id)}`));
    } catch (cause) {
      setSubmitError(
        cause instanceof Error ? cause.message : "De testbestelling kon niet worden geplaatst.",
      );
      setConsent("");
      busy.current = false;
      setSubmitting(false);
    }
  };
  const subtotal = orderTotals(lines, "standaard", form.country).subtotalCents;
  const radio =
    "flex cursor-pointer items-start gap-3 rounded-lg border border-border p-4 has-[:checked]:border-accent has-[:checked]:ring-1 has-[:checked]:ring-accent";
  return (
    <form
      onSubmit={submit}
      noValidate
      className="space-y-6"
      data-testid="checkout-form"
      aria-busy={submitting}
    >
      <h1 tabIndex={-1} className="text-2xl font-bold sm:text-3xl">
        {nl.checkoutTitle}
      </h1>
      <TestNotice />
      {route.checkoutSeller && (
        <div className="bv-subset" data-testid="checkout-subset">
          <b>
            {nl.soldBy} · {copy(lines[0].offer?.sellerName ?? "")}
          </b>
          <span>
            {copy(
              "De overige artikelen blijven in je mandje. Verzendkosten gelden per bestelling.",
            )}
          </span>
          <LocalLink className="bv-link" href={link("/cart")}>
            {copy("Retour naar mandje")}
          </LocalLink>
        </div>
      )}
      <div className="grid items-start gap-6 lg:grid-cols-[1fr_24rem]">
        <fieldset className="space-y-6 min-w-0" disabled={submitting}>
          <fieldset className="space-y-4 rounded-xl border border-border bg-card p-5">
            <legend className="px-1 text-lg font-bold">{nl.yourDetails}</legend>
            <button
              type="button"
              className="bv-link"
              data-testid="fill-example"
              onClick={() => {
                setForm((v) => ({
                  ...v,
                  ...sampleAddresses[form.country],
                  firstName: "Alex",
                  lastName: "Test",
                  houseNumber: "12",
                  addition: "",
                  email: "alex@example.test",
                  acceptTest: false,
                }));
                setSampleUsed(true);
                setErrors({});
                setSubmitError("");
                setConsent("");
              }}
            >
              {copy("Gegevens voor deze test invullen")}
            </button>
            {sampleUsed && (
              <span role="status" className="sr-only">
                {copy("Voorbeeldgegevens gebruikt")}
              </span>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              {text("firstName", copy("Voornaam"), { autoComplete: "given-name" })}
              {text("lastName", copy("Achternaam"), { autoComplete: "family-name" })}
              {text("email", copy("E-mailadres"), {
                type: "email",
                autoComplete: "email",
                inputMode: "email",
              })}
              {text("phone", copy("Telefoonnummer"), {
                type: "tel",
                autoComplete: "tel",
                inputMode: "tel",
              })}
            </div>
            {adapter.placeServerOrder && (
              <p
                className="flex items-start gap-2 rounded-lg bg-blue-50 p-3 text-sm text-blue-950"
                data-testid="checkout-contact-privacy"
              >
                <Lock aria-hidden size={16} className="mt-0.5 shrink-0" />
                {copy(
                  "Je verkoper krijgt je naam en bezorgadres. BORVAT houdt je e-mailadres en telefoonnummer privé. Vragen gaan via BORVAT.",
                )}
              </p>
            )}
            <p className="text-xs text-muted-foreground">
              {copy(
                "Gebruik alleen fictieve gegevens. Er wordt geen e-mail of bericht verstuurd.",
              )}{" "}
            </p>
          </fieldset>
          <fieldset className="space-y-4 rounded-xl border border-border bg-card p-5">
            <legend className="px-1 text-lg font-bold">{nl.address}</legend>
            <Field id="checkout-country" label={copy("Land")} error={errors.country}>
              <select
                id="checkout-country"
                data-testid="checkout-country"
                value={form.country}
                onChange={(e) => {
                  navigate(link("/afrekenen", { country: e.target.value }), true);
                }}
                className={inputClass(errors.country)}
              >
                {COUNTRIES.map((key) => (
                  <option key={key} value={key}>
                    {copy(countryNames[key])}
                  </option>
                ))}
              </select>
            </Field>
            <div className="grid gap-4 sm:grid-cols-[1fr_7rem_10.5rem]">
              {text("street", copy("Straat"), { autoComplete: "address-line1" })}
              {text("houseNumber", copy("Huisnummer"), { inputMode: "numeric" })}
              {text("addition", copy("Toevoeging"), {}, true)}
            </div>
            <div className="grid gap-4 sm:grid-cols-[10rem_1fr]">
              {text("postalCode", copy("Postcode"), {
                autoComplete: "postal-code",
                placeholder: MARKETS[form.country].postalExample,
              })}
              {text("city", copy("Plaats"), { autoComplete: "address-level2" })}
            </div>
          </fieldset>
          <fieldset
            className="space-y-3 rounded-xl border border-border bg-card p-5"
            aria-describedby={errors.shippingMethod ? "checkout-shippingMethod-error" : undefined}
          >
            <legend className="px-1 text-lg font-bold">{nl.shippingMethod}</legend>
            {(Object.keys(SHIPPING_METHODS) as ShippingMethodId[]).map((m) => {
              const service = card[m];
              if (!service) return null;
              const cost = deliveryPrice(m, subtotal, offer.rate);
              return (
                <label key={m} className={radio}>
                  <input
                    type="radio"
                    name="shipping"
                    data-testid={`shipping-${m}`}
                    checked={form.shippingMethod === m}
                    onChange={() => set("shippingMethod", m)}
                    className="mt-1 h-4 w-4 accent-[var(--accent)]"
                  />
                  <span className="flex-1">
                    <span className="flex justify-between font-semibold">
                      <span>
                        {m === "express" ? nl.express : nl.standard} {copy("(test)")}
                      </span>
                      <span>{cost === 0 ? nl.free : formatEur(cost)}</span>
                    </span>
                    <span className="block text-sm text-muted-foreground">
                      {copy("Verwachte bezorging")} ·{" "}
                      <Arrival rate={offer.rate} service={m} at={anchor} />
                      {m === "standaard" && service.freeFromCents !== null
                        ? ` · ${nl.freeFrom} ${formatEur(service.freeFromCents)}`
                        : ""}
                    </span>
                  </span>
                </label>
              );
            })}
            <p className="text-sm text-muted-foreground">
              {!card.express && <strong>{copy("Alleen standaardbezorging")} · </strong>}
              {copy(
                "Testindicatie voor de bezorgdatum. Weekenden en enkele feestdagen tellen niet mee.",
              )}
            </p>
          </fieldset>
          <fieldset className="space-y-3 rounded-xl border border-border bg-card p-5">
            <legend className="px-1 text-lg font-bold">{nl.paymentMethod}</legend>
            {methods.map((m) => {
              const [label, hint] = paymentCopy[m];
              return (
                <label key={m} className={radio}>
                  <input
                    type="radio"
                    name="payment"
                    data-testid={`payment-${m}`}
                    checked={form.paymentMethod === m}
                    onChange={() => set("paymentMethod", m)}
                    className="mt-1 h-4 w-4 accent-[var(--accent)]"
                  />
                  <span>
                    <span className="block font-semibold">{label}</span>
                    <span className="block text-sm text-muted-foreground">{hint}</span>
                  </span>
                </label>
              );
            })}
          </fieldset>
        </fieldset>
        <aside
          aria-label={nl.overview}
          className="space-y-4 rounded-xl border border-border bg-card p-5 lg:sticky lg:top-24"
        >
          <h2 className="text-lg font-bold">{nl.overview}</h2>
          <ul className="space-y-2 text-sm" data-testid="checkout-lines">
            {lines.map((l) => (
              <li key={l.offerId} className="flex justify-between gap-3">
                <span className="min-w-0">
                  {l.quantity} × {copy(l.product?.title ?? copy("Onbekend artikel"))}
                  <span className="block text-xs text-muted-foreground">
                    {l.offer?.variant &&
                      l.offer.variant !== "Voorbeeldvariant" &&
                      copy(l.offer.variant) + " · "}
                    {nl.perPack(l.offer?.packQuantity ?? 1)} · {copy(l.offer?.sellerName ?? "")}
                  </span>
                </span>
                <span className="shrink-0 font-medium">{formatEur(l.lineTotal)}</span>
              </li>
            ))}
          </ul>
          <div className="border-t border-border pt-3">
            <TotalsBlock
              country={form.country}
              lines={lines}
              method={form.shippingMethod}
              prefix="checkout"
            />
          </div>
          <QuoteNotice offer={offer} />
          <LegalGuaranteeNotice country={route.country} language={route.language} />
          {adapter.placeServerOrder && (
            <section
              className="space-y-1 rounded-lg border border-border p-3 text-sm"
              data-testid="checkout-withdrawal-info"
              aria-labelledby="checkout-withdrawal-title"
            >
              <h3 id="checkout-withdrawal-title" className="font-semibold">
                {copy("Overeenkomst herroepen")}
              </h3>
              <p>
                {copy(
                  "Kies bij de verkoper in je bestelling welke artikelen je wilt herroepen. Je krijgt meteen een bevestiging en kunt die als e-mailbestand bewaren.",
                )}
              </p>
            </section>
          )}
          <label className="flex cursor-pointer items-start gap-3 text-sm">
            <input
              type="checkbox"
              id="checkout-acceptTest"
              data-testid="checkout-acceptTest"
              disabled={submitting || unavailable}
              checked={form.acceptTest}
              aria-invalid={!!errors.acceptTest}
              aria-describedby={errors.acceptTest ? "checkout-acceptTest-error" : undefined}
              onChange={(e) => set("acceptTest", e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-[var(--accent)]"
            />
            <span>{nl.acceptTest}</span>
          </label>
          {errors.acceptTest && (
            <p
              id="checkout-acceptTest-error"
              data-testid="checkout-acceptTest-error"
              className="text-sm text-destructive"
            >
              {copy(errors.acceptTest)}
            </p>
          )}
          {submitError && (
            <p
              role="alert"
              data-testid="checkout-submit-error"
              className="rounded-lg border border-destructive p-3 text-sm text-destructive"
            >
              {copy(submitError)}{" "}
              {adapter.placeServerOrder && submitError !== nl.fixErrors && (
                <LocalLink href={link("/requests")}>
                  {copy("Controleer eerst je bestellingen voordat je opnieuw probeert.")}
                </LocalLink>
              )}
            </p>
          )}
          {blocked && (
            <p role="alert" className="text-sm text-destructive">
              {copy("Een artikel in je mandje is niet meer beschikbaar.")}{" "}
              <LocalLink href={link("/cart")}>{copy("Naar mandje")}</LocalLink>
            </p>
          )}
          <button
            type="submit"
            data-testid="place-order-button"
            className={`${primaryButton} w-full`}
            disabled={submitting || unavailable}
            aria-disabled={submitting || unavailable}
          >
            {submitting ? (
              <>
                <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> {nl.placing}
              </>
            ) : (
              <>
                <Lock aria-hidden className="h-4 w-4" /> {nl.placeOrder}
              </>
            )}
          </button>
          <p className="text-center text-xs text-muted-foreground">
            {copy("Er wordt niets afgeschreven.")}
          </p>
        </aside>
      </div>
    </form>
  );
}
