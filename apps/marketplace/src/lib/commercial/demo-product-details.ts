/** Synthetic product copy for the isolated test shop. Not supplier data; replace via the catalog source. */
export type DemoProductDetails = { description: string; specs: [string, string][] };

const details: Record<string, DemoProductDetails> = {
  prd_001: {
    description:
      "Robuuste eettafel van massief eiken met een natuurlijk geoliede afwerking. Biedt ruimte aan zes tot acht personen.",
    specs: [
      ["Materiaal", "Massief eiken"],
      ["Afmetingen", "180 × 90 × 76 cm"],
      ["Zitplaatsen", "6–8"],
      ["Montage", "Poten zelf monteren"],
    ],
  },
  prd_002: {
    description:
      "Comfortabele driezitsbank met linnen bekleding en koudschuim zitting. Leverbaar in twee voorbeeldkleuren.",
    specs: [
      ["Bekleding", "Linnenmix"],
      ["Afmetingen", "214 × 92 × 84 cm"],
      ["Zithoogte", "45 cm"],
      ["Zitplaatsen", "3"],
    ],
  },
  prd_003: {
    description: "Ruime wandkast van massief grenen met verstelbare planken en twee deuren.",
    specs: [
      ["Materiaal", "Massief grenen"],
      ["Breedte", "200 cm"],
      ["Planken", "4, verstelbaar"],
    ],
  },
  prd_004: {
    description:
      "Elegante vloerlamp met messing voet en een zachte linnen kap voor sfeervol licht.",
    specs: [
      ["Materiaal", "Messing, linnen"],
      ["Hoogte", "160 cm"],
      ["Fitting", "E27"],
      ["Lamp inbegrepen", "Nee"],
    ],
  },
  prd_005: {
    description: "Handgeweven wollen vloerkleed in een warme zandtint.",
    specs: [
      ["Materiaal", "Wol"],
      ["Afmetingen", "200 × 300 cm"],
    ],
  },
  prd_006: {
    description: "Keramische plantenpot voor binnen, verkrijgbaar in twee maten.",
    specs: [
      ["Materiaal", "Keramiek"],
      ["Waterafvoer", "Ja"],
    ],
  },
  prd_007: {
    description:
      "Complete tuinset van teakhout met tafel en zes stoelen, bestand tegen alle weersomstandigheden.",
    specs: [
      ["Materiaal", "Teakhout"],
      ["Personen", "6"],
      ["Tafel", "200 × 100 cm"],
    ],
  },
  prd_008: {
    description: "Grote parasol met UV-werend doek en kantelfunctie. Voet niet inbegrepen.",
    specs: [
      ["Diameter", "300 cm"],
      ["Doek", "Polyester, UV 50+"],
      ["Kantelbaar", "Ja"],
    ],
  },
  prd_009: {
    description: "Stevige vuurkorf van gietijzer voor gezellige avonden in de tuin.",
    specs: [
      ["Materiaal", "Gietijzer"],
      ["Diameter", "60 cm"],
      ["Gewicht", "14 kg"],
    ],
  },
  prd_010: {
    description:
      "Een zandkleurige keramische voet en linnen kap geven zacht licht op je nachtkastje.",
    specs: [
      ["Materiaal", "Keramiek, linnen"],
      ["Fitting", "E27"],
      ["Lamp inbegrepen", "Nee"],
    ],
  },
  prd_011: {
    description: "Vier diepe borden, vier platte borden en vier kommen in bijpassende tinten.",
    specs: [
      ["Materiaal", "Keramiek"],
      ["Onderdelen", "12"],
      ["Personen", "4"],
    ],
  },
  prd_012: {
    description:
      "Een gevlochten mand met twee handvatten voor plaids, tijdschriften en klein speelgoed.",
    specs: [
      ["Materiaal", "Riet"],
      ["Handvatten", "2"],
    ],
  },
  prd_013: {
    description: "Een zachte katoenen plaid in een warme, neutrale tint voor op de bank.",
    specs: [
      ["Materiaal", "Katoen"],
      ["Afmetingen", "130 × 170 cm"],
    ],
  },
  prd_014: {
    description: "Een zware braadpan met deksel voor stoofgerechten en langzaam garen.",
    specs: [
      ["Materiaal", "Gietijzer"],
      ["Diameter", "28 cm"],
      ["Deksel", "Ja"],
    ],
  },
  prd_015: {
    description:
      "Zachte oorkussens omsluiten je oren. Verbind de koptelefoon draadloos met je telefoon of laptop.",
    specs: [
      ["Uitvoering", "Over-ear"],
      ["Verbinding", "Bluetooth 5.3"],
    ],
  },
  prd_016: {
    description: "Een ruim scherm en 128 GB opslag voor je foto’s, apps en muziek.",
    specs: [
      ["Scherm", "6,4″"],
      ["Opslag", "128 GB"],
    ],
  },
  prd_017: {
    description: "Compacte speaker met draaglus voor muziek onderweg.",
    specs: [
      ["Verbinding", "Bluetooth 5.2"],
      ["Vermogen", "10 W"],
    ],
  },
  prd_018: {
    description:
      "Leg een moment vast en houd direct een kleine foto in je hand. Film is apart verkrijgbaar.",
    specs: [
      ["Fotoformaat", "62 × 46 mm"],
      ["Batterijen", "2 × AA"],
    ],
  },
  prd_019: {
    description: "Een bloemengeur met zachte noten van roos en jasmijn in een roze glazen flacon.",
    specs: [
      ["Volume", "50 ml"],
      ["Type", "Eau de parfum"],
    ],
  },
  prd_020: {
    description: "Een föhn met smal mondstuk om je haar gericht te drogen.",
    specs: [
      ["Vermogen", "1800 W"],
      ["Spanning", "220–240 V"],
    ],
  },
  prd_021: {
    description: "Zeven gekleurde houten bogen om te stapelen en vormen te bouwen.",
    specs: [
      ["Onderdelen", "7"],
      ["Afmetingen", "26 × 13 cm"],
    ],
  },
  prd_022: {
    description: "Speelgoedwagen met grote wielen en een kantelbare laadbak.",
    specs: [
      ["Lengte", "22 cm"],
      ["Schaal", "1:24"],
    ],
  },
  prd_023: {
    description:
      "Lichte hardloopschoenen met veters en een zachte tussenzool. Eén paar in maat 40.",
    specs: [
      ["Maat", "EU 40"],
      ["Onderdelen", "2"],
    ],
  },
  prd_024: {
    description: "Rol de mat na je training op en neem hem mee aan de draagriem.",
    specs: [
      ["Afmetingen", "183 × 61 cm"],
      ["Dikte", "6 mm"],
    ],
  },
  prd_025: {
    description: "Dubbelwandige drinkfles met een bijpassende schroefdop.",
    specs: [
      ["Volume", "500 ml"],
      ["Diameter", "Ø 7 cm"],
    ],
  },
  prd_026: {
    description: "Een ruim hoofdvak en een kleiner voorvak met rits voor je dagelijkse spullen.",
    specs: [
      ["Volume", "20 L"],
      ["Afmetingen", "42 × 30 × 16 cm"],
    ],
  },
  prd_027: {
    description:
      "Harde koffer met vier wielen en een uitschuifbare trekstang. Controleer de handbagagematen bij je vervoerder.",
    specs: [
      ["Afmetingen", "55 × 36 × 22 cm"],
      ["Volume", "35 L"],
    ],
  },
  prd_028: {
    description: "Zet espresso met gemalen koffie in een compacte machine met filterhouder.",
    specs: [
      ["Pompdruk", "15 bar"],
      ["Volume", "1,2 L"],
    ],
  },
  prd_029: {
    description: "Heteluchtfriteuse met een uitneembare mand van vier liter.",
    specs: [
      ["Volume", "4 L"],
      ["Vermogen", "1500 W"],
    ],
  },
  prd_030: {
    description: "Rode waterkoker met afneembaar deksel en een brede handgreep.",
    specs: [
      ["Volume", "1,7 L"],
      ["Vermogen", "2200 W"],
    ],
  },
};

export function productDetails(productId: string): DemoProductDetails {
  return details[productId] ?? { description: "", specs: [] };
}

/** Only the two documented pot sizes have additional size-specific data. */
export function offerSpecs(productId: string, skuId: string) {
  const specs = productDetails(productId).specs.slice();
  if (productId === "prd_006") {
    if (skuId === "sku-prd_006-medium") specs.push(["Diameter", "30 cm"]);
    if (skuId === "sku-prd_006") specs.push(["Diameter", "45 cm"]);
  }
  return specs;
}
