import assert from "node:assert/strict";

export async function enrollment(
  width,
  market,
  { begin, route, shot, btn, verify, change, wait, page },
) {
  await begin(width);
  const p = page();
  const field = (k) => p.locator("#intake-" + k);
  const text = (s) => p.getByText(s, { exact: true });
  const lang = () => p.getByRole("combobox", { name: "Taal", exact: true });
  await change(() => fixture.sample.beginIntake());
  await route("sell");
  await p.getByRole("heading", { name: "Mijn aanvraag" }).waitFor();
  assert.equal(await btn("Toegang activeren").count(), 0);
  await shot("become-" + market);
  await route("intake");
  await p
    .getByLabel("Bedrijfsnaam", { exact: true })
    .fill("Testbedrijf " + market);
  await change(() => {
    fixture.sample.intake.lost = "companies";
  });
  await btn("Bedrijf aanmaken en koppelen").click();
  await field("registration_country").waitFor();
  assert.deepEqual(
    await change(() => [
      fixture.sample.tables.companies.length,
      fixture.sample.tables.profiles[0].seller_shop_name,
    ]),
    [1, null],
  );
  assert.equal(
    await change(
      () =>
        fixture.sample.log.filter(
          (x) => x.name === "profiles" && x.method !== "read",
        ).length,
    ),
    0,
  );
  await field("registration_country").selectOption(market);
  await field("legal_entity_type").selectOption("private_limited");
  await field("legal_name").fill("Testbedrijf " + market);
  await field("register").fill("12");
  await btn("Bedrijfsgegevens opslaan").click();
  await p.getByRole("alert").waitFor();
  assert.equal(await field("register").getAttribute("aria-invalid"), "true");
  assert.equal(await change(() => fixture.sample.intake.replies.length), 0);
  const [id, vat, locale, registerLabel] = {
    NL: ["00123456", "NL000000000B00", "en", "KvK number"],
    DE: [
      "Bonn HRB 00123",
      "DE012345678",
      "de",
      "Registergericht · Registerart · Registernummer",
    ],
    BE: ["0123456789", "BE0123456789", "fr", "KBO / BCE"],
    FR: ["012345678", "FR00012345678", "fr", "SIREN"],
  }[market];
  await field("register").fill(id);
  await field("vat").fill(vat);
  await field("business_phone").fill("+31000000000");
  await field("business_email").fill("team@example.invalid");
  await field("website_url").fill("https://example.invalid");
  await field("address_line1").fill("Voorbeeldstraat 1");
  await field("address_line2").fill("Unit 3");
  await field("city").fill("Teststad");
  await field("postal_code").fill("1000 AA");
  assert.equal(await field("address_country").inputValue(), market);
  await lang().selectOption(locale);
  await p.getByText(registerLabel, { exact: false }).first().waitFor();
  assert.equal(await field("register").inputValue(), id);
  await shot("legal-" + market);
  await p
    .getByRole("combobox", {
      name:
        locale === "en" ? "Language" : locale === "de" ? "Sprache" : "Langue",
      exact: true,
    })
    .selectOption("nl");
  await change(() => {
    fixture.sample.intake.fail = "seller_upsert_legal_identifier";
  });
  await btn("Bedrijfsgegevens opslaan").click();
  await p.getByText(/Een deel is opgeslagen/).waitFor();
  assert.equal(await field("register").inputValue(), id);
  await change(() => {
    fixture.sample.intake.fail = "";
    fixture.sample.intake.lost = "seller_upsert_legal_identifier";
  });
  await btn("Bedrijfsgegevens opslaan").click();
  await field("contact_name").waitFor();
  assert.deepEqual(await change(() => fixture.sample.intake.replies), [
    "seller_upsert_legal_identity",
    "seller_upsert_legal_identifier",
    "seller_upsert_legal_identifier",
  ]);
  verify(
    market +
      " explicit company link and partial legal save resume without changing public name",
  );
  await field("contact_name").fill("Test persoon");
  await field("contact_email").fill("team@example.invalid");
  await field("categories").fill("Wonen, Tuin, Wonen");
  await field("expected_monthly_orders").fill("1.5");
  await btn("Verkoopplan opslaan").click();
  assert.equal(
    await field("expected_monthly_orders").getAttribute("aria-invalid"),
    "true",
  );
  await field("expected_monthly_orders").fill("150");
  await btn("Verkoopplan opslaan").click();
  await btn("Indienen voor beoordeling").waitFor();
  await text("Wonen, Tuin").waitFor();
  await text(id).waitFor();
  await text("Unit 3").waitFor();
  await shot("review-seller-" + market);
  const method =
    market === "NL"
      ? "seller_submit_application"
      : "seller_request_market_review_v1";
  if (market !== "NL") {
    await change(() => {
      fixture.sample.intake.fail = "seller_request_market_review_v1";
    });
    await btn("Indienen voor beoordeling").click();
    await p.getByText(/Geen bevestiging van de beoordelingsdienst/).waitFor();
    assert.equal(await btn("Indienen voor beoordeling").isDisabled(), true);
    assert.equal(
      await change(() =>
        fixture.sample.intake.calls.includes("seller_submit_application"),
      ),
      false,
    );
    await change(() => {
      fixture.sample.intake.fail = "";
    });
    await btn("Opnieuw laden").click();
    await wait(
      () =>
        !!document.querySelector('button[aria-current="step"]') &&
        [...document.querySelectorAll("button")].some(
          (b) =>
            b.textContent.includes("Indienen voor beoordeling") && !b.disabled,
        ),
    );
  }
  await p.evaluate((m) => (fixture.sample.intake.lost = m), method);
  await btn("Indienen voor beoordeling").click();
  await p.getByText(/Ingediend voor beoordeling/).waitFor();
  assert.equal(await btn("Indienen voor beoordeling").count(), 0);
  assert.equal(
    await change(() => fixture.sample.intake.replies.at(-1)),
    method,
  );
  await text("Verloop van de aanvraag").click();
  await shot("submitted-" + market);
  verify(
    market +
      " saved review has a single confirmed submission and no implied approval",
  );
  await change(() => {
    fixture.sample.intake.approved = true;
  });
  await route("sell");
  await btn("Toegang activeren").click();
  await text("Toegang bevestigd.").waitFor();
  const name = p.getByLabel("Nieuwe winkelnaam", { exact: true });
  await name.fill("user@example.invalid");
  assert.equal(await btn("Voorbeeld bekijken").isDisabled(), true);
  await name.fill("Test winkel");
  await btn("Voorbeeld bekijken").click();
  await change(() => {
    fixture.sample.tables.profiles[0].seller_shop_name = "Eerdere naam";
  });
  await btn("Naam publiceren").click();
  await btn("Status vernieuwen").waitFor();
  assert.equal(
    await change(() => fixture.sample.tables.profiles[0].seller_shop_name),
    "Eerdere naam",
  );
  await btn("Status vernieuwen").click();
  await text("Eerdere naam").waitFor();
  await name.fill("Test winkel");
  await btn("Voorbeeld bekijken").click();
  await shot("choose-trading-name-" + market);
  await change(() => {
    fixture.sample.intake.lost = "profiles";
  });
  await btn("Naam publiceren").click();
  await text("Naam gepubliceerd.").waitFor();
  assert.equal(
    await change(() => fixture.sample.tables.profiles[0].seller_shop_name),
    "Test winkel",
  );
  verify(
    market +
      " role and public profile are separate with stale acknowledgement protection",
  );
  await change(() => {
    const s = fixture.sample;
    s.tables.companies.push({
      name: "Tweede bedrijf",
      id: crypto.randomUUID(),
      owner_user_id: s.intake.owner,
    });
  });
  await route("intake");
  const companies = p.getByRole("combobox", {
    name: "Bedrijf en winkel",
    exact: true,
  });
  await companies.waitFor();
  assert.equal(await companies.inputValue(), "");
  assert.equal(await text("Unit 3").count(), 0);
  await companies.selectOption({ label: "Testbedrijf " + market });
  await text("Unit 3").waitFor();
  await companies.selectOption({ label: "Tweede bedrijf" });
  await field("legal_name").waitFor();
  assert.equal(await field("legal_name").inputValue(), "");
  await field("legal_name").fill("Ongedeelde wijziging");
  p.once("dialog", (d) => d.dismiss());
  await companies.selectOption({ label: "Testbedrijf " + market });
  assert.equal(await field("legal_name").inputValue(), "Ongedeelde wijziging");
  await change(() => {
    const s = fixture.sample;
    s.account(s.intake.alternate);
  });
  await btn("Bedrijf aanmaken en koppelen").waitFor();
  assert.doesNotMatch(
    await p.locator("body").innerText(),
    /Ongedeelde wijziging|Tweede bedrijf|Unit 3|private fixture/,
  );
  verify(
    market +
      " explicit multi-company choice and account switch cleared unsaved details",
  );
}
