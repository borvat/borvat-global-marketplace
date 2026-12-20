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
  async function reviewer() {
    await change(() => fixture.sample.account(fixture.sample.intake.alternate));
    await route("review");
    await p
      .getByRole("heading", { name: "Verkopersaanvragen", exact: true })
      .waitFor();
  }
  const openReview = () =>
    p.getByRole("button", { name: /^Aanvraag bekijken/ });
  const status = () => p.getByRole("combobox", { name: "Status", exact: true });
  const check = () => p.getByRole("checkbox");
  async function start() {
    await openReview().click();
    await btn("Beoordeling starten").waitFor();
    assert.equal(await btn("Afwijzen").count(), 0);
    assert.doesNotMatch(
      await p.locator("main").innerText(),
      /team@example|3100000|private fixture/,
    );
    await btn("Beoordeling starten").click();
    assert.equal(await btn("Besluit vastleggen").isDisabled(), true);
    await check().check();
    await btn("Besluit vastleggen").click();
    await p.getByText(/^Besluit vastgelegd/).waitFor();
    await status().selectOption("under_review");
    await openReview().click();
    await btn("Goedkeuren").waitFor();
  }
  await reviewer();
  if (market === "DE") {
    await change(() => {
      fixture.sample.intake.fail = "review_seller_application_v2";
    });
    await openReview().click();
    await p.getByText(/Dit dossier is gewijzigd/).waitFor();
    assert.equal(await btn("Besluit vastleggen").count(), 0);
    await change(() => {
      fixture.sample.intake.fail = "";
    });
    await btn("Terug naar de lijst").click();
  }
  if (market === "NL") {
    await openReview().click();
    await btn("Beoordeling starten").click();
    await check().check();
    await change(() => {
      Object.values(fixture.sample.intake.drafts)[0].app.updated_at =
        "2030-01-01T10:00:00.000001Z";
    });
    await btn("Besluit vastleggen").click();
    await p.getByText(/Geen betrouwbare bevestiging/).waitFor();
    assert.equal(
      await change(() =>
        fixture.sample.intake.replies.includes("start_review"),
      ),
      false,
    );
    await btn("Terug naar de lijst").click();
  }
  await start();
  if (market === "NL") {
    await btn("Afwijzen").click();
    const reason = p.getByRole("textbox", { name: /Reden voor de verkoper/ });
    await reason.fill("test@example.invalid");
    await check().check();
    assert.equal(await btn("Besluit vastleggen").isDisabled(), true);
    await reason.fill("Controleer het adres.");
    assert.equal(await check().isChecked(), false);
    await check().check();
    await btn("Besluit vastleggen").click();
    await p.getByText(/^Besluit vastgelegd/).waitFor();
    await change(() => fixture.sample.account(fixture.sample.intake.owner));
    await route("intake");
    await text("Controleer het adres.").waitFor();
    await btn("Als concept heropenen").click();
    await field("address_line2").waitFor();
    assert.equal(await field("address_line2").inputValue(), "Unit 3");
    await field("city").fill("Nieuwe stad");
    await btn("Bedrijfsgegevens opslaan").click();
    await btn("Verkoopplan opslaan").click();
    await btn("Indienen voor beoordeling").click();
    await p.getByText(/Ingediend voor beoordeling/).waitFor();
    await reviewer();
    await start();
    await text("Controleer het adres.").waitFor({ state: "attached" });
    verify(
      "stale reviewer, reason, rejection, joint reopen and buyer-independent resubmission",
    );
  }
  await btn("Goedkeuren").click();
  await shot("reviewer-" + market);
  assert.equal(await btn("Besluit vastleggen").isDisabled(), true);
  await check().check();
  if (market === "BE")
    await change(() => {
      fixture.sample.intake.lost = "review_seller_application_v2";
    });
  await btn("Besluit vastleggen").click();
  if (market === "BE") {
    await p.getByText(/Geen betrouwbare bevestiging/).waitFor();
    assert.equal(await btn("Besluit vastleggen").count(), 0);
    await btn("Terug naar de lijst").click();
    await status().selectOption("approved");
    await openReview().waitFor();
  } else await p.getByText(/^Besluit vastgelegd/).waitFor();
  assert.equal(
    await change(
      () => fixture.sample.intake.replies.filter((k) => k === "approve").length,
    ),
    1,
  );
  await change(() => fixture.sample.account(fixture.sample.intake.owner));
  await route("sell");
  verify(
    market +
      " independent reviewer, manual confirmation, one recorded decision",
  );

  if (market !== "NL")
    await change(() => {
      fixture.sample.intake.listed = true;
    });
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
  await text("Nog niet openbaar").waitFor();
  await name.fill("Test winkel");
  await btn("Voorbeeld bekijken").click();
  await shot("choose-trading-name-" + market);
  await change(() => {
    fixture.sample.intake.lost = "seller_set_public_name_v1";
  });
  await btn("Naam publiceren").click();
  await text(
    market === "NL" ? "Naam vastgelegd." : "Naam gepubliceerd.",
  ).waitFor();
  assert.equal(
    await change(() => fixture.sample.tables.profiles[0].seller_shop_name),
    "Test winkel",
  );
  assert.deepEqual(
    await change(() => [
      fixture.sample.intake.revision,
      fixture.sample.intake.choice,
      fixture.sample.log.filter(
        (x) => x.name === "profiles" && x.method !== "read",
      ).length,
    ]),
    [1, "Test winkel", 0],
  );
  verify(
    market +
      " role, saved choice and public visibility are separate, with stale acknowledgement protection",
  );
  if (market === "NL") {
    await change(() => {
      fixture.sample.intake.listed = true;
    });
    await route("intake");
    await route("sell");
    await text("Zichtbaar bij je gepubliceerde artikelen").waitFor();
    await shot("name-visible");
    await btn("Naam intrekken").click();
    await btn("Terug").click();
    assert.equal(await change(() => fixture.sample.intake.revision), 1);
    await btn("Naam intrekken").click();
    await btn("Intrekken bevestigen").click();
    await text("Naam ingetrokken.").waitFor();
    assert.deepEqual(
      await change(() => [
        fixture.sample.intake.revision,
        fixture.sample.intake.choice,
      ]),
      [2, null],
    );
    await shot("name-hidden");
    verify(
      "a name can be withdrawn after explicit review, even on a lost acknowledgement",
    );
  }
  if (market === "BE") {
    await change(() => {
      fixture.sample.tables.user_roles = [];
    });
    await route("intake");
    await route("sell");
    await btn("Naam intrekken").click();
    assert.equal(await name.count(), 0);
    await btn("Intrekken bevestigen").click();
    await text("Naam ingetrokken.").waitFor();
    assert.deepEqual(
      await change(() => [
        fixture.sample.intake.revision,
        fixture.sample.intake.choice,
      ]),
      [2, null],
    );
    verify("withdrawal remains available to the owner after a role is lost");
  }
  if (market === "FR") {
    await change(() => {
      fixture.sample.intake.fail = "seller_name_state_v1";
    });
    await route("intake");
    await route("sell");
    await text("De openbare naam kan nu niet worden gecontroleerd.").waitFor();
    assert.equal(await name.count(), 0);
    assert.equal(await btn("Naam publiceren").count(), 0);
    await shot("name-off");
    verify(
      "an absent name service keeps the account reachable and offers no publication or success message",
    );
  }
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
