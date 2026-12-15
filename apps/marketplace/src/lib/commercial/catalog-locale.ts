import type { MarketLanguage } from "../../../../../packages/markets/index.mjs";
export type { MarketLanguage } from "../../../../../packages/markets/index.mjs";
type Label = readonly [de: string, fr: string, en: string, ar: string];
export type Translations = Record<string, Label>;
const column = { de: 0, fr: 1, en: 2, ar: 3 } as const;

export const categoryLabels = {
  Wonen: ["Wohnen", "Salon", "Living", "الأثاث"],
  Tuin: ["Garten", "Jardin", "Garden", "الحديقة"],
  Verlichting: ["Beleuchtung", "Luminaires", "Lighting", "الإضاءة"],
  Textiel: ["Textilien", "Textiles", "Textiles", "المنسوجات"],
  Koken: ["Küche", "Cuisine", "Kitchen", "المطبخ"],
  Opbergen: ["Aufbewahrung", "Rangement", "Storage", "التخزين"],
  Elektronica: ["Elektronik", "Électronique", "Electronics", "الإلكترونيات"],
  Speelgoed: ["Spielzeug", "Jouets", "Toys", "الألعاب"],
  Beauty: ["Beauty", "Beauté", "Beauty", "العناية والجمال"],
  Sport: ["Sport", "Sport", "Sport", "الرياضة"],
  Reizen: ["Reisen", "Voyage", "Travel", "السفر"],
  Huishouden: ["Haushalt", "Électroménager", "Appliances", "الأجهزة المنزلية"],
} as const satisfies Translations;
export type CollectionKey = keyof typeof categoryLabels;
export const collectionKeys = Object.keys(categoryLabels) as CollectionKey[];

/** Keep original source values in order snapshots. Translate known demo names on display. */
export const catalogLabels: Translations = {
  ...categoryLabels,
  "Eiken eettafel 180×90 — natuurlijke afwerking": [
    "Esstisch aus Eiche 180 × 90 cm, natur geölt",
    "Table en chêne 180 × 90 cm, finition naturelle",
    "Oak dining table 180 × 90 cm, natural finish",
    "طاولة طعام من البلوط الطبيعي 180 × 90 سم",
  ],
  "Linnen bankstel 3-zits": [
    "Dreisitzer mit Leinenbezug",
    "Canapé trois places en lin",
    "Three-seat linen sofa",
    "أريكة كتّان بثلاثة مقاعد",
  ],
  "Wandkast massief grenen 200cm": [
    "Wandschrank aus massiver Kiefer, 200 cm",
    "Armoire en pin massif, 200 cm",
    "Solid pine cabinet, 200 cm",
    "خزانة من خشب الصنوبر 200 سم",
  ],
  "Vloerlamp messing met linnen kap": [
    "Stehlampe aus Messing mit Leinenschirm",
    "Lampadaire en laiton avec abat-jour en lin",
    "Brass floor lamp with linen shade",
    "مصباح أرضي نحاسي بغطاء كتّاني",
  ],
  "Wollen vloerkleed 200×300 — zand": [
    "Wollteppich 200 × 300 cm, Sand",
    "Tapis en laine 200 × 300 cm, sable",
    "Sand wool rug, 200 × 300 cm",
    "سجادة صوفية رملية 200 × 300 سم",
  ],
  "Keramische plantenpot — off-white": [
    "Keramikübertopf in Cremeweiß",
    "Cache-pot en céramique, blanc cassé",
    "Off-white ceramic planter",
    "أصيص سيراميك أبيض عاجي",
  ],
  "Teakhouten tuinset 6 personen": [
    "Gartengarnitur aus Teak für sechs Personen",
    "Salon de jardin en teck pour six personnes",
    "Teak garden set for six",
    "طقم حديقة من خشب الساج لستة أشخاص",
  ],
  "Weerbestendige parasol 300cm": [
    "Wetterfester Sonnenschirm, 300 cm",
    "Parasol résistant aux intempéries, 300 cm",
    "Weatherproof parasol, 300 cm",
    "مظلّة حديقة مقاومة للعوامل الجوية 300 سم",
  ],
  "Vuurkorf gietijzer 60cm": [
    "Feuerschale aus Gusseisen, 60 cm",
    "Brasero en fonte, 60 cm",
    "Cast iron fire bowl, 60 cm",
    "موقد حديقة من الحديد الزهر 60 سم",
  ],
  "Keramische tafellamp — zand": [
    "Keramik-Tischlampe, Sand",
    "Lampe de table en céramique, sable",
    "Sand ceramic table lamp",
    "مصباح طاولة سيراميك بلون الرمل",
  ],
  "Keramisch servies 12-delige set": [
    "Keramikgeschirr, 12-teilig",
    "Service en céramique, 12 pièces",
    "Ceramic dinner set, 12 pieces",
    "طقم سفرة سيراميك من 12 قطعة",
  ],
  "Rieten opbergmand met handvatten": [
    "Aufbewahrungskorb mit Griffen",
    "Panier de rangement en osier avec anses",
    "Wicker storage basket with handles",
    "سلّة خوص بمقبضين للتخزين",
  ],
  "Katoenen plaid — warm oatmeal": [
    "Baumwolldecke in warmem Naturton",
    "Plaid en coton, avoine",
    "Cotton throw, warm oatmeal",
    "بطانية قطنية بلون الشوفان الدافئ",
  ],
  "Gietijzeren braadpan 28 cm": [
    "Bräter aus Gusseisen, 28 cm",
    "Cocotte en fonte, 28 cm",
    "Cast iron casserole, 28 cm",
    "قدر من الحديد الزهر 28 سم",
  ],
  "Voorbeeldwinkel A": ["Testshop A", "Boutique test A", "Demo shop A", "متجر تجريبي A"],
  "Voorbeeldwinkel C": ["Testshop C", "Boutique test C", "Demo shop C", "متجر تجريبي C"],
  "Voorbeeldwinkel B": ["Testshop B", "Boutique test B", "Demo shop B", "متجر تجريبي B"],
  Voorbeeldvariant: ["Standard", "Standard", "Standard", "قياسي"],
  Antraciet: ["Anthrazit", "Anthracite", "Anthracite", "رمادي فحمي"],
  Zandbeige: ["Sandbeige", "Beige sable", "Sand beige", "بيج رملي"],
  "Medium (30 cm)": ["Mittel (30 cm)", "Moyen (30 cm)", "Medium (30 cm)", "متوسط (30 سم)"],
  "XL (45 cm)": ["XL (45 cm)", "XL (45 cm)", "XL (45 cm)", "كبير جداً (45 سم)"],
  "Robuuste eettafel van massief eiken met een natuurlijk geoliede afwerking. Biedt ruimte aan zes tot acht personen.":
    [
      "Stabiler Esstisch aus massiver Eiche mit natürlich geölter Oberfläche. Bietet Platz für sechs bis acht Personen.",
      "Cette table en chêne massif huilé accueille six à huit personnes.",
      "A solid oak dining table with a natural oil finish. Seats six to eight.",
      "طاولة طعام من خشب البلوط الصلب بطبقة زيت طبيعي. تتّسع لستة إلى ثمانية أشخاص.",
    ],
  "Comfortabele driezitsbank met linnen bekleding en koudschuim zitting. Leverbaar in twee voorbeeldkleuren.":
    [
      "Bequemes Dreisitzer-Sofa mit Leinenbezug und Kaltschaumpolsterung. In zwei Farben erhältlich.",
      "Un canapé trois places en lin avec assise en mousse haute résilience. Disponible en deux coloris.",
      "A three-seat linen sofa with resilient foam cushions. Available in two colours.",
      "أريكة مريحة لثلاثة أشخاص بكسوة كتّانية ومقاعد إسفنجية مرنة. متوفرة بلونين.",
    ],
  "Ruime wandkast van massief grenen met verstelbare planken en twee deuren.": [
    "Geräumiger Schrank aus massiver Kiefer mit verstellbaren Böden und zwei Türen.",
    "Une armoire spacieuse en pin massif à deux portes et étagères réglables.",
    "Solid pine cabinet with adjustable shelves and two doors.",
    "خزانة صنوبر ببابين ورفوف قابلة للتعديل.",
  ],
  "Elegante vloerlamp met messing voet en een zachte linnen kap voor sfeervol licht.": [
    "Die Stehlampe mit Messingfuß und Leinenschirm sorgt für sanftes Licht.",
    "Un pied en laiton et un abat-jour en lin pour une lumière douce.",
    "A brass floor lamp with a linen shade that softly diffuses the light.",
    "مصباح أرضي بقاعدة نحاسية وغطاء كتّان يوزّع الضوء بنعومة.",
  ],
  "Handgeweven wollen vloerkleed in een warme zandtint.": [
    "Handgewebter Wollteppich in einem warmen Sandton.",
    "Un tapis en laine tissé à la main dans un ton sable chaleureux.",
    "A handwoven wool rug in a warm sandy shade.",
    "سجادة صوفية منسوجة يدوياً بلون رملي دافئ.",
  ],
  "Keramische plantenpot voor binnen, verkrijgbaar in twee maten.": [
    "Keramikübertopf für den Innenbereich in zwei Größen.",
    "Un cache-pot en céramique pour l’intérieur, disponible en deux tailles.",
    "An indoor ceramic planter, available in two sizes.",
    "أصيص سيراميك للنباتات الداخلية متوفر بمقاسين.",
  ],
  "Complete tuinset van teakhout met tafel en zes stoelen, bestand tegen alle weersomstandigheden.":
    [
      "Wetterfeste Gartengarnitur aus Teak mit einem Tisch und sechs Stühlen.",
      "Un ensemble en teck résistant aux intempéries avec une table et six chaises.",
      "A weather-resistant teak garden set with a table and six chairs.",
      "طقم حديقة مقاوم للعوامل الجوية من خشب الساج يضم طاولة وستة كراسٍ.",
    ],
  "Grote parasol met UV-werend doek en kantelfunctie. Voet niet inbegrepen.": [
    "Großer, neigbarer Sonnenschirm mit UV-Schutz. Lieferung ohne Ständer.",
    "Grand parasol inclinable avec protection UV. Pied vendu séparément.",
    "A wide tilting parasol with UV protection. Base sold separately.",
    "مظلّة كبيرة قابلة للإمالة بقماش واقٍ من الأشعة فوق البنفسجية. القاعدة تُباع منفصلة.",
  ],
  "Stevige vuurkorf van gietijzer voor gezellige avonden in de tuin.": [
    "Eine robuste Feuerschale aus Gusseisen für gemütliche Gartenabende.",
    "Un brasero en fonte pour les soirées au jardin.",
    "A sturdy cast iron fire bowl for evenings in the garden.",
    "موقد متين من الحديد الزهر لأمسيات الحديقة.",
  ],
  "Een zandkleurige keramische voet en linnen kap geven zacht licht op je nachtkastje.": [
    "Ein sandfarbener Keramikfuß und ein Leinenschirm für sanftes Licht am Bett.",
    "Un pied en céramique sable et un abat-jour en lin pour une lumière douce au chevet du lit.",
    "A sand-coloured ceramic base and linen shade bring soft light to your bedside.",
    "قاعدة سيراميك رملية وغطاء كتّاني لإضاءة هادئة بجانب السرير.",
  ],
  "Vier diepe borden, vier platte borden en vier kommen in bijpassende tinten.": [
    "Vier tiefe und vier flache Teller sowie vier Schalen in abgestimmten Farben.",
    "Quatre assiettes creuses, quatre assiettes plates et quatre bols assortis.",
    "Four deep plates, four dinner plates and four bowls in matching tones.",
    "أربعة أطباق عميقة وأربعة مسطّحة وأربع زبديات بألوان متناسقة.",
  ],
  "Een gevlochten mand met twee handvatten voor plaids, tijdschriften en klein speelgoed.": [
    "Geflochtener Korb mit zwei Griffen für Decken, Zeitschriften und kleines Spielzeug.",
    "Un panier tressé à deux anses pour les plaids, magazines et petits jouets.",
    "A woven two-handle basket for throws, magazines and small toys.",
    "سلّة منسوجة بمقبضين لتنظيم البطانيات والمجلّات والألعاب الصغيرة.",
  ],
  "Een zachte katoenen plaid in een warme, neutrale tint voor op de bank.": [
    "Weiche Baumwolldecke in einem warmen Naturton für das Sofa.",
    "Un plaid en coton doux dans un ton neutre et chaleureux pour le canapé.",
    "A soft cotton throw in a warm neutral shade for the sofa.",
    "بطانية قطنية ناعمة بلون دافئ ومحايد للأريكة.",
  ],
  "Een zware braadpan met deksel voor stoofgerechten en langzaam garen.": [
    "Schwerer Bräter mit Deckel zum Schmoren und langsamen Garen.",
    "Une cocotte épaisse avec couvercle pour les plats mijotés et la cuisson lente.",
    "A heavy lidded casserole for stews and slow cooking.",
    "قدر ثقيل مع غطاء لليخنات والطهي البطيء.",
  ],
  Materiaal: ["Material", "Matière", "Material", "المادة"],
  Afmetingen: ["Maße", "Dimensions", "Dimensions", "الأبعاد"],
  Zitplaatsen: ["Sitzplätze", "Places", "Seats", "عدد المقاعد"],
  Montage: ["Montage", "Montage", "Assembly", "التركيب"],
  "Massief eiken": ["Massive Eiche", "Chêne massif", "Solid oak", "خشب بلوط صلب"],
  "Poten zelf monteren": [
    "Beine selbst montieren",
    "Pieds à monter",
    "Attach the legs",
    "تحتاج الأرجل إلى تركيب",
  ],
  Bekleding: ["Bezug", "Revêtement", "Upholstery", "الكسوة"],
  Linnenmix: ["Leinenmischung", "Lin mélangé", "Linen blend", "مزيج كتّان"],
  Zithoogte: ["Sitzhöhe", "Hauteur d’assise", "Seat height", "ارتفاع المقعد"],
  "Massief grenen": ["Massive Kiefer", "Pin massif", "Solid pine", "خشب صنوبر صلب"],
  Breedte: ["Breite", "Largeur", "Width", "العرض"],
  Planken: ["Einlegeböden", "Étagères", "Shelves", "الرفوف"],
  "4, verstelbaar": ["4, verstellbar", "4, réglables", "4, adjustable", "4، قابلة للتعديل"],
  "Messing, linnen": ["Messing, Leinen", "Laiton, lin", "Brass, linen", "نحاس وكتّان"],
  Hoogte: ["Höhe", "Hauteur", "Height", "الارتفاع"],
  Fitting: ["Fassung", "Culot", "Socket", "قاعدة اللمبة"],
  "Lamp inbegrepen": ["Leuchtmittel inklusive", "Ampoule incluse", "Bulb included", "تشمل اللمبة"],
  Nee: ["Nein", "Non", "No", "لا"],
  Wol: ["Wolle", "Laine", "Wool", "صوف"],
  Keramiek: ["Keramik", "Céramique", "Ceramic", "سيراميك"],
  Waterafvoer: ["Wasserablauf", "Drainage", "Drainage", "تصريف الماء"],
  Ja: ["Ja", "Oui", "Yes", "نعم"],
  Teakhout: ["Teakholz", "Teck", "Teak", "خشب الساج"],
  Personen: ["Personen", "Personnes", "People", "عدد الأشخاص"],
  Tafel: ["Tisch", "Table", "Table", "الطاولة"],
  Doek: ["Bespannung", "Toile", "Canopy", "القماش"],
  "Polyester, UV 50+": [
    "Polyester, UV 50+",
    "Polyester, UV 50+",
    "Polyester, UV 50+",
    "بوليستر، حماية +50",
  ],
  Kantelbaar: ["Neigbar", "Inclinable", "Tilting", "قابل للإمالة"],
  Gietijzer: ["Gusseisen", "Fonte", "Cast iron", "حديد زهر"],
  Diameter: ["Durchmesser", "Diamètre", "Diameter", "القطر"],
  Gewicht: ["Gewicht", "Poids", "Weight", "الوزن"],
  Riet: ["Weide", "Osier", "Wicker", "خوص"],
  Katoen: ["Baumwolle", "Coton", "Cotton", "قطن"],
  Onderdelen: ["Teile", "Pièces", "Pieces", "عدد القطع"],
  Handvatten: ["Griffe", "Anses", "Handles", "المقابض"],
  Deksel: ["Deckel", "Couvercle", "Lid", "الغطاء"],
  "Keramiek, linnen": ["Keramik, Leinen", "Céramique, lin", "Ceramic, linen", "سيراميك وكتان"],
  Uitvoering: ["Ausführung", "Modèle", "Style", "النمط"],
  Verbinding: ["Verbindung", "Connexion", "Connectivity", "الاتصال"],
  Scherm: ["Display", "Écran", "Display", "الشاشة"],
  Opslag: ["Speicher", "Stockage", "Storage", "التخزين"],
  Vermogen: ["Leistung", "Puissance", "Power", "القدرة"],
  Fotoformaat: ["Fotoformat", "Format des photos", "Print size", "حجم الصورة"],
  Batterijen: ["Batterien", "Piles", "Batteries", "البطاريات"],
  Volume: ["Volumen", "Volume", "Volume", "السعة"],
  Type: ["Typ", "Type", "Type", "النوع"],
  Spanning: ["Spannung", "Tension", "Voltage", "الجهد"],
  Lengte: ["Länge", "Longueur", "Length", "الطول"],
  Schaal: ["Maßstab", "Échelle", "Scale", "المقياس"],
  Maat: ["Größe", "Taille", "Size", "المقاس"],
  Dikte: ["Dicke", "Épaisseur", "Thickness", "السماكة"],
  Pompdruk: ["Pumpendruck", "Pression", "Pump pressure", "ضغط المضخّة"],
  "Draadloze koptelefoon, lavendel": [
    "Kabelloser Kopfhörer, Lavendel",
    "Casque sans fil, lavande",
    "Wireless headphones, lavender",
    "سماعات رأس لاسلكية بلون الخزامى",
  ],
  "Zachte oorkussens omsluiten je oren. Verbind de koptelefoon draadloos met je telefoon of laptop.":
    [
      "Weiche Polster umschließen die Ohren. Kabellos mit Handy oder Laptop verbinden.",
      "Les coussinets enveloppent vos oreilles. Connectez le casque sans fil à votre téléphone ou ordinateur.",
      "Soft ear cushions surround your ears. Connect wirelessly to a phone or laptop.",
      "وسائد ناعمة تحيط بالأذنين مع اتصال لاسلكي بالهاتف أو الحاسوب.",
    ],
  "Smartphone 128 GB, nachtblauw": [
    "Smartphone 128 GB, Nachtblau",
    "Smartphone 128 Go, bleu nuit",
    "Smartphone 128 GB, midnight blue",
    "هاتف ذكي أزرق داكن 128 غيغابايت",
  ],
  "Een ruim scherm en 128 GB opslag voor je foto’s, apps en muziek.": [
    "Großes Display und 128 GB Speicher für Fotos, Apps und Musik.",
    "Un grand écran et 128 Go de stockage pour vos photos, applications et morceaux.",
    "A spacious display and 128 GB for photos, apps and music.",
    "شاشة واسعة وذاكرة 128 غيغابايت للصور والتطبيقات والموسيقى.",
  ],
  "Draagbare bluetoothspeaker, koraal": [
    "Tragbarer Bluetooth-Lautsprecher, Koralle",
    "Enceinte Bluetooth portable, corail",
    "Portable Bluetooth speaker, coral",
    "مكبّر صوت بلوتوث محمول مرجاني",
  ],
  "Compacte speaker met draaglus voor muziek onderweg.": [
    "Kompakter Lautsprecher mit Trageschlaufe für Musik unterwegs.",
    "Une enceinte compacte avec dragonne pour la musique en déplacement.",
    "A compact speaker with a carrying loop for music on the move.",
    "مكبّر صوت صغير بحلقة حمل للموسيقى أثناء التنقل.",
  ],
  "Instant camera, ijsblauw": [
    "Sofortbildkamera, Eisblau",
    "Appareil photo instantané, bleu glacier",
    "Instant camera, ice blue",
    "كاميرا فورية بلون أزرق فاتح",
  ],
  "Leg een moment vast en houd direct een kleine foto in je hand. Film is apart verkrijgbaar.": [
    "Halte einen Moment fest und sieh das Bild sofort. Film separat erhältlich.",
    "Capturez un instant et repartez avec une photo. Film vendu séparément.",
    "Capture a moment and hold a small print straight away. Film sold separately.",
    "التقط اللحظة واحصل على صورة مطبوعة فوراً. يُباع الفيلم منفصلاً.",
  ],
  "Bloemige eau de parfum, 50 ml": [
    "Blumiges Eau de Parfum, 50 ml",
    "Eau de parfum florale, 50 ml",
    "Floral eau de parfum, 50 ml",
    "عطر زهري 50 مل",
  ],
  "Een bloemengeur met zachte noten van roos en jasmijn in een roze glazen flacon.": [
    "Ein blumiger Duft mit zarten Rosen- und Jasminnoten im rosa Glasflakon.",
    "Un parfum floral aux notes de rose et de jasmin dans un flacon en verre rose.",
    "A floral scent with gentle rose and jasmine notes in a pink glass bottle.",
    "عطر بلمسات ناعمة من الورد والياسمين في زجاجة وردية.",
  ],
  "Haardroger 1800 W, donkerblauw": [
    "Haartrockner 1800 W, Dunkelblau",
    "Sèche-cheveux 1 800 W, bleu marine",
    "Hair dryer 1800 W, navy",
    "مجفّف شعر كحلي 1800 واط",
  ],
  "Een föhn met smal mondstuk om je haar gericht te drogen.": [
    "Haartrockner mit schmaler Düse für gezieltes Trocknen.",
    "Un sèche-cheveux à embout fin pour un séchage précis.",
    "A narrow nozzle directs the airflow as you dry your hair.",
    "مجفّف بفوهة ضيّقة لتوجيه الهواء بدقة.",
  ],
  "Houten stapelregenboog, 7 delen": [
    "Stapelregenbogen aus Holz, 7 Teile",
    "Arc-en-ciel en bois à empiler, 7 pièces",
    "Wooden stacking rainbow, 7 pieces",
    "قوس قزح خشبي للتكديس من 7 قطع",
  ],
  "Zeven gekleurde houten bogen om te stapelen en vormen te bouwen.": [
    "Sieben bunte Holzbögen zum Stapeln und Bauen.",
    "Sept arches en bois coloré à empiler et combiner.",
    "Seven coloured wooden arches to stack and arrange.",
    "سبعة أقواس خشبية ملوّنة للتكديس وبناء الأشكال.",
  ],
  "Gele speelgoedkiepwagen, 22 cm": [
    "Gelber Spielzeug-Kipplaster, 22 cm",
    "Camion-benne miniature jaune, 22 cm",
    "Yellow toy dump truck, 22 cm",
    "شاحنة ألعاب قلّابة صفراء 22 سم",
  ],
  "Speelgoedwagen met grote wielen en een kantelbare laadbak.": [
    "Spielzeuglaster mit großen Rädern und kippbarer Ladefläche.",
    "Camion miniature à grandes roues et benne basculante.",
    "A toy truck with chunky wheels and a tilting bed.",
    "شاحنة بعجلات كبيرة وصندوق قابل للإمالة.",
  ],
  "Hardloopschoenen, wit en koraal": [
    "Laufschuhe, Weiß und Koralle",
    "Chaussures de course, blanc et corail",
    "Running shoes, white and coral",
    "حذاء جري أبيض ومرجاني",
  ],
  "Lichte hardloopschoenen met veters en een zachte tussenzool. Eén paar in maat 40.": [
    "Leichte Schnürschuhe mit weicher Zwischensohle. Ein Paar in Größe 40.",
    "Chaussures légères à lacets avec semelle intermédiaire souple. Une paire en pointure 40.",
    "Light lace-up running shoes with a soft midsole. One pair in EU size 40.",
    "حذاء جري خفيف برباط ونعل أوسط ناعم. زوج واحد بمقاس أوروبي 40.",
  ],
  "Yogamat met draagriem, groen": [
    "Yogamatte mit Tragegurt, Grün",
    "Tapis de yoga avec sangle, vert",
    "Yoga mat with carry strap, green",
    "بساط يوغا أخضر مع حزام حمل",
  ],
  "Rol de mat na je training op en neem hem mee aan de draagriem.": [
    "Nach dem Training aufrollen und am Gurt mitnehmen.",
    "Enroulez le tapis après votre séance et emportez-le avec la sangle.",
    "Roll up the mat after your workout and carry it by the strap.",
    "لُف البساط بعد التمرين واحمله بالحزام.",
  ],
  "Thermosfles 500 ml, lila": [
    "Isolierflasche 500 ml, Flieder",
    "Gourde isotherme 500 ml, lilas",
    "Insulated bottle 500 ml, lilac",
    "زجاجة معزولة 500 مل بلون الليلك",
  ],
  "Dubbelwandige drinkfles met een bijpassende schroefdop.": [
    "Doppelwandige Trinkflasche mit passendem Schraubdeckel.",
    "Gourde à double paroi avec bouchon à vis assorti.",
    "Double-wall bottle with a matching screw cap.",
    "زجاجة مزدوجة الجدار بغطاء لولبي بلون مطابق.",
  ],
  "Rugzak 20 liter, okergeel": [
    "Rucksack 20 Liter, Senfgelb",
    "Sac à dos 20 litres, jaune moutarde",
    "Backpack 20 litres, mustard yellow",
    "حقيبة ظهر صفراء 20 لتر",
  ],
  "Een ruim hoofdvak en een kleiner voorvak met rits voor je dagelijkse spullen.": [
    "Ein großes Hauptfach und ein Reißverschlussfach vorn für den Alltag.",
    "Un grand compartiment et une poche avant zippée pour vos affaires du quotidien.",
    "A large main compartment and a zipped front pocket for everyday essentials.",
    "جيب رئيسي واسع وآخر أمامي بسحّاب لمستلزماتك اليومية.",
  ],
  "Handbagagekoffer 55 cm, saliegroen": [
    "Handgepäckkoffer 55 cm, Salbeigrün",
    "Valise cabine 55 cm, vert sauge",
    "Cabin suitcase 55 cm, sage green",
    "حقيبة سفر خضراء للمقصورة 55 سم",
  ],
  "Harde koffer met vier wielen en een uitschuifbare trekstang. Controleer de handbagagematen bij je vervoerder.":
    [
      "Hartschalenkoffer mit vier Rollen und Teleskopgriff. Prüfe die Handgepäckmaße deiner Fluggesellschaft.",
      "Valise rigide à quatre roues et poignée télescopique. Vérifiez les dimensions autorisées par votre compagnie.",
      "A hard-shell case with four wheels and a telescopic handle. Check your airline’s size rules.",
      "حقيبة صلبة بأربع عجلات ومقبض قابل للتمديد. تحقّق من الأبعاد المسموح بها لدى شركة الطيران.",
    ],
  "Compacte espressomachine, crème": [
    "Kompakte Espressomaschine, Creme",
    "Machine à expresso compacte, crème",
    "Compact espresso machine, cream",
    "ماكينة إسبرسو صغيرة كريمية",
  ],
  "Zet espresso met gemalen koffie in een compacte machine met filterhouder.": [
    "Kompakte Siebträgermaschine für Espresso aus gemahlenem Kaffee.",
    "Préparez un expresso avec du café moulu dans cette machine compacte à porte-filtre.",
    "Make espresso with ground coffee in a compact machine with a portafilter.",
    "حضّر الإسبرسو بالبن المطحون في ماكينة صغيرة بمقبض فلتر.",
  ],
  "Heteluchtfriteuse 4 liter, zwart": [
    "Heißluftfritteuse 4 Liter, Schwarz",
    "Friteuse à air 4 litres, noir",
    "Air fryer 4 litres, black",
    "قلاية هوائية سوداء 4 لتر",
  ],
  "Heteluchtfriteuse met een uitneembare mand van vier liter.": [
    "Heißluftfritteuse mit herausnehmbarem Vier-Liter-Korb.",
    "Friteuse à air avec panier amovible de quatre litres.",
    "Air fryer with a removable four-litre basket.",
    "قلاية هوائية بسلّة قابلة للإزالة سعتها أربعة لترات.",
  ],
  "Retro waterkoker 1,7 liter, rood": [
    "Retro-Wasserkocher 1,7 Liter, Rot",
    "Bouilloire rétro 1,7 litre, rouge",
    "Retro kettle 1.7 litres, red",
    "غلّاية حمراء بتصميم كلاسيكي 1.7 لتر",
  ],
  "Rode waterkoker met afneembaar deksel en een brede handgreep.": [
    "Roter Wasserkocher mit abnehmbarem Deckel und breitem Griff.",
    "Bouilloire rouge avec couvercle amovible et poignée large.",
    "Red kettle with a removable lid and a wide handle.",
    "غلّاية حمراء بغطاء قابل للإزالة ومقبض عريض.",
  ],
};

export function translated(labels: Translations, source: string, language: MarketLanguage) {
  if (language === "nl" || !Object.hasOwn(labels, source)) return undefined;
  return labels[source][column[language]];
}

export function catalogText(source: string, language: MarketLanguage) {
  const local = translated(catalogLabels, source, language);
  if (local) return local;
  if (language === "ar" && /^[\d.,Ø ×–-]+ (cm|kg|mm|ml|L|W|V|GB)$/.test(source))
    return source
      .replace(" cm", " سم")
      .replace(" kg", " كغ")
      .replace(" mm", " مم")
      .replace(" ml", " مل")
      .replace(" L", " لتر")
      .replace(" W", " واط")
      .replace(" V", " فولت")
      .replace(" GB", " غيغابايت");
  return source;
}
