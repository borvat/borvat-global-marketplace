/* Interface copy for the seller desk. Keep one row per key in NL, DE, FR, EN, AR order. */
export const languages = Object.freeze({
  nl: "Nederlands",
  de: "Deutsch",
  fr: "Français",
  en: "English",
  ar: "العربية",
});
const labels = String.raw`
home|Vandaag|Heute|Aujourd’hui|Today|لوحة اليوم
navHome|Vandaag|Heute|Accueil|Today|اليوم
navOrders|Orders|Aufträge|Commandes|Orders|الطلبات
navProducts|Artikelen|Artikel|Produits|Products|المنتجات
navInvoices|Facturen|Belege|Factures|Invoices|الفواتير
products|Producten|Produkte|Produits|Products|المنتجات
orders|Bestellingen|Bestellungen|Commandes|Orders|الطلبات
returns|Retouren|Retouren|Retours|Returns|المرتجعات
support|Berichten|Nachrichten|Messages|Messages|الرسائل
invoices|Facturen|Rechnungen|Factures|Invoices|الفواتير
issuancePool|Facturen per bedrijf|Rechnungen je Unternehmen|Factures par entreprise|Invoices by company|الفواتير حسب الشركة
issuerRule|De eerste 10 originelen via BORVAT zijn per bedrijf gratis, van maandag tot zondag in Amsterdam. De uitgiftedatum bepaalt de week.|Die ersten 10 Originale über BORVAT sind je Unternehmen von Montag bis Sonntag gratis. Es zählt die Ausstellung nach Amsterdamer Zeit.|Les 10 premiers originaux émis via BORVAT sont gratuits par entreprise, du lundi au dimanche, heure d’Amsterdam. La date d’émission détermine la semaine.|Each company gets its first 10 originals through BORVAT free each week, Monday to Sunday. The issue date in Amsterdam determines the week.|أول 10 فواتير أصلية عبر BORVAT مجانية لكل شركة من الإثنين للأحد، حسب تاريخ الإصدار بتوقيت أمستردام.
activeShopOnly|Referenties van deze winkel|Belege dieses Shops|Références de cette boutique|This shop’s references|مراجع هذا المتجر
currentIssuerFee|Bedrijf deze week|Firma diese Woche|Entreprise cette semaine|Company this week|الشركة هذا الأسبوع
issuerPosition|Volgnummer|Position|Rang|Position|الترتيب
issuerExport|Posities van deze winkel (.csv)|Positionen dieses Shops (.csv)|Rangs de cette boutique (.csv)|This shop’s positions (.csv)|ترتيب فواتير المتجر (.csv)
issuerEmpty|Deze winkel heeft in deze week geen originelen via BORVAT.|Dieser Shop hat in dieser Woche keine Originale über BORVAT ausgestellt.|Aucun original émis via BORVAT pour cette boutique cette semaine.|No originals through BORVAT for this shop this week.|لا توجد فواتير أصلية عبر BORVAT لهذا المتجر في الأسبوع المختار.
issuerPartial|Het bedrijfsregister is onvolledig. Controleer de testwinkels van dit bedrijf. Eigen documenten blijven beschikbaar.|Das Register ist unvollständig. Prüfe die Testshops des Unternehmens. Eigene Belege bleiben verfügbar.|Le registre est incomplet. Vérifiez les boutiques test de cette entreprise. Vos propres documents restent accessibles.|Incomplete register. Check this company’s test shops. Your own documents remain available.|سجل الشركة غير مكتمل. راجع متاجر الشركة التجريبية. ملفاتك الخاصة ما زالت متاحة.
shareCount|Via BORVAT|Über BORVAT|Via BORVAT|Via BORVAT|عبر BORVAT
issuerUsage|Gebruikt van de 10 gratis|Von 10 gratis genutzt|Sur les 10 gratuites|Used of 10 free|المُستخدم من العشر المجانية
issuerOnly|Eigen uitgifte|Selbst ausgestellt|Émission directe|Self-issued|إصدار ذاتي
issuerPositionNote|Het volgnummer telt alle winkels van dit bedrijf mee. Je ziet alleen de referenties van deze winkel.|Die Position gilt für alle Shops des Unternehmens. Hier stehen nur Belege dieses Shops.|Le rang tient compte de toutes les boutiques de cette entreprise. Seules les références de cette boutique sont visibles.|Positions include every shop in this company. Only this shop’s references appear here.|الترتيب يشمل كل متاجر الشركة. تظهر هنا مراجع فواتير هذا المتجر فقط.
issuerUnavailable|Onbekend|Unbekannt|Indisponible|Unavailable|غير متاح
issuedElsewhere|Winkels van dit bedrijf|Shops des Unternehmens|Boutiques de l’entreprise|Shops in this company|متاجر الشركة
issuerRecordLabel|Uitgifte per winkel|Ausstellung je Shop|Émission par boutique|Issues by shop|الإصدار حسب المتجر
issuerReviewLabel|Raming vóór btw · per bedrijf|Schätzung vor USt. je Unternehmen|Estimation HT par entreprise|Company estimate before VAT|تقدير الشركة قبل الضريبة
finance|Financiën|Finanzen|Finances|Finance|المالية
promos|Acties|Angebote|Promotions|Promotions|العروض
ads|Advertenties|Anzeigen|Publicités|Ads|الإعلانات
analytics|Inzichten|Analysen|Analyses|Analytics|التحليلات
perf|Prestaties|Leistung|Performances|Performance|الأداء
rewards|Voordelen|Vorteile|Avantages|Rewards|المكافآت
team|Team en rechten|Team und Rechte|Équipe et accès|Team and access|الفريق والصلاحيات
register|Aanmelding|Registrierung|Inscription vendeur|Seller registration|تسجيل البائع
settings|Instellingen|Einstellungen|Paramètres|Settings|الإعدادات
daily|Dagelijks werk|Tagesgeschäft|Au quotidien|Daily tasks|العمل اليومي
growth|Verkoop en groei|Verkauf und Wachstum|Ventes et croissance|Sales and growth|البيع والنمو
account|Mijn winkel|Mein Shop|Ma boutique|My shop|حساب المتجر
sellerDesk|Verkoopcentrum|Verkäuferportal|Espace vendeur|Seller Center|مركز البائع
shop|Winkel|Shop|Boutique|Shop|المتجر
allShops|Wissel testwinkel|Testshop wechseln|Changer de boutique test|Switch test shop|تبديل المتجر التجريبي
language|Taal|Sprache|Langue|Language|اللغة
country|Land|Land|Pays|Country|البلد
markets|Landen|Länder|Pays|Markets|الأسواق
all|Alles|Alle|Tout|All|الكل
owner|Eigenaar|Inhaber|Propriétaire|Owner|المالك
user|Testteam|Testteam|Équipe de test|Test team|فريق الاختبار
today|Vandaag|Heute|Aujourd’hui|Today|اليوم
menu|Menu|Menü|Menu|Menu|القائمة
more|Meer|Mehr|Plus|More|المزيد
back|Terug|Zurück|Retour|Back|رجوع
next|Verder|Weiter|Suivant|Next|متابعة
close|Sluiten|Schließen|Fermer|Close|إغلاق
cancel|Annuleren|Abbrechen|Annuler|Cancel|إلغاء
open|Openen|Öffnen|Ouvrir|Open|فتح
showAll|Alles bekijken|Alle anzeigen|Tout voir|View all|عرض الكل
view|Bekijken|Ansehen|Voir|View|عرض
save|Opslaan|Speichern|Enregistrer|Save|حفظ
saved|Opgeslagen in deze testwinkel|In diesem Testshop gespeichert|Enregistré dans cette boutique test|Saved in this test shop|تم الحفظ في المتجر التجريبي
apply|Toepassen|Übernehmen|Appliquer|Apply|تطبيق
clear|Wissen|Löschen|Effacer|Clear|مسح
resetFilters|Filters wissen|Filter löschen|Effacer les filtres|Clear filters|مسح عوامل التصفية
change|Wijzigen|Ändern|Modifier|Change|تغيير
edit|Bewerken|Bearbeiten|Modifier|Edit|تعديل
filter|Filter|Filter|Filtrer|Filter|تصفية
selection|Geselecteerd|Ausgewählt|Sélection|Selected|المحدد
preview|Voorbeeld|Vorschau|Aperçu|Preview|معاينة
download|Downloaden|Herunterladen|Télécharger|Download|تنزيل
print|Afdrukken|Drucken|Imprimer|Print|طباعة
search|Zoeken|Suchen|Rechercher|Search|بحث
global|Order, retour, SKU of GTIN|Bestellung, Retoure, SKU oder GTIN|Commande, retour, SKU ou GTIN|Order, return, SKU or GTIN|رقم الطلب أو المرتجع أو SKU أو GTIN
searchAll|Zoek in deze winkel|In diesem Shop suchen|Rechercher dans cette boutique|Search this shop|ابحث في هذا المتجر
none|Geen resultaten gevonden|Keine Ergebnisse|Aucun résultat|No matching results|ما في نتائج مطابقة
nothing|Hier is nu niets te doen.|Hier ist derzeit nichts zu tun.|Aucune action en attente.|Nothing due here.|ما في إجراءات مطلوبة هون
no|Nee|Nein|Non|No|لا
yes|Ja|Ja|Oui|Yes|نعم
date|Datum|Datum|Date|Date|التاريخ
details|Details|Details|Détails|Details|التفاصيل
status|Status|Status|État|Status|الحالة
whatNext|Volgende stap|Nächster Schritt|Étape suivante|Next step|الخطوة التالية
number|Nummer|Nummer|Numéro|Number|الرقم
value|Bedrag|Betrag|Montant|Amount|القيمة
qty|Aantal|Anzahl|Quantité|Quantity|الكمية
time|Tijd|Uhrzeit|Heure|Time|الوقت
total|Totaal|Gesamt|Total|Total|الإجمالي
amount|Bedrag|Betrag|Montant|Amount|المبلغ
actions|Acties|Aktionen|Actions|Actions|الإجراءات
local|Testwinkel|Testshop|Boutique test|Test shop|متجر تجريبي
demo|Oefenomgeving|Übungsbereich|Mode démo|Demo mode|وضع تجريبي
help|Hulp bij deze test|Hilfe zum Test|Aide sur la démo|Demo help|دليل التجربة
notices|Taken|Aufgaben|Tâches|Tasks|المهام
disclaimer|Alleen testgegevens. Geen verzending, betaling, publicatie of echte documenten.|Nur Testdaten. Kein Versand, keine Zahlung, keine Veröffentlichung oder echten Dokumente.|Données fictives. Aucun envoi, paiement, publication ou document réel.|Sample data only. No shipping, payment, publishing or real documents.|بيانات وهمية فقط. ما في شحن أو دفع أو نشر أو إصدار وثائق حقيقية.
privacy|Gebruik alleen testgegevens. Voer geen contactgegevens, wachtwoorden of bankgegevens in.|Nur Testdaten verwenden. Keine Kontakt-, Zugangs- oder Bankdaten eingeben.|Utilisez uniquement des données fictives. Aucune coordonnée, aucun mot de passe ni compte bancaire.|Use sample data only. Leave out personal, login and bank details.|استعمل بيانات وهمية فقط. لا تدخل معلومات شخصية أو كلمات مرور أو بيانات بنك.
storage|Wijzigingen blijven in dit tabblad tot je het sluit of de test wist.|Änderungen bleiben bis zum Schließen oder Zurücksetzen in diesem Tab.|Les modifications restent dans cet onglet jusqu’à sa fermeture ou la réinitialisation.|Changes last until you close this tab or clear the demo.|التعديلات محفوظة بهالتبويب حتى تسكّره أو تعيد التجربة.
volatile|Opslag is niet beschikbaar. Wijzigingen verdwijnen bij vernieuwen.|Speichern ist nicht möglich. Änderungen gehen beim Neuladen verloren.|Stockage indisponible. Le rechargement effacera les modifications.|Storage unavailable. Reloading will discard changes.|التخزين غير متاح. إعادة تحميل الصفحة ستمسح التعديلات.
damagedSession|De vorige sessie kon niet worden hersteld. Je ziet een nieuwe kopie in het geheugen.|Sitzung nicht wiederherstellbar. Eine neue Kopie ist im Speicher geöffnet.|Session non récupérable. Une nouvelle copie temporaire est ouverte.|Could not recover the last session. This is a new temporary copy.|تعذّر استرجاع الجلسة السابقة. المعروض نسخة مؤقتة جديدة.
reset|Testwinkel opnieuw starten|Testshop zurücksetzen|Réinitialiser la boutique test|Reset test shop|إعادة ضبط المتجر التجريبي
resetNote|Alleen wijzigingen in deze testwinkel gaan verloren.|Nur Änderungen in diesem Testshop gehen verloren.|Seules les modifications de cette boutique test seront perdues.|Only changes to this test shop will be cleared.|رح تنمسح تعديلات هالمتجر التجريبي فقط.
skip|Naar de inhoud|Zum Inhalt|Aller au contenu|Skip to content|انتقل للمحتوى
overview|Overzicht|Übersicht|Aperçu|Overview|نظرة عامة
clock|Testklok|Testuhr|Horloge test|Test clock|ساعة التجربة
shortHours|UUR|STD|H|HR|سا
shortMinutes|MIN|MIN|MIN|MIN|د
shortSeconds|SEC|SEK|S|SEC|ث
firstTask|Eerst|Zuerst|Priorité|Up next|الأولوية
throughToday|Te verzenden t/m vandaag|Bis heute zu versenden|À expédier au plus tard aujourd’hui|Due by today|للشحن حتى اليوم
emptySales|Vandaag zijn er nog geen bestellingen.|Heute gibt es noch keine Bestellungen.|Aucune commande aujourd’hui pour le moment.|No orders yet today.|لا توجد طلبات لهذا اليوم بعد.
activeReturns|Lopende retouren|Offene Retouren|Retours en cours|Open returns|مرتجعات قيد المتابعة
handoverDone|Alle pakketten zijn overgedragen|Alle Pakete übergeben|Tous les colis ont été remis|All parcels handed over|سُلّمت كل الطرود للناقل
beforeCutoff|Tot de sluitingstijd|Bis Annahmeschluss|Avant la collecte|Until cut-off|المتبقي لموعد القطع
cutoff|Uiterlijk om|Frist|Heure limite|Cut-off|موعد القطع
greeting|Goedendag|Willkommen|Bonjour|Welcome|أهلاً
readyToday|Vandaag te verzenden|Heute zu versenden|À expédier aujourd’hui|Due to ship today|لازم تطلع اليوم
openOrders|Open bestellingen|Offene Bestellungen|Commandes à traiter|Open orders|طلبات مفتوحة
todayOrders|Besteld vandaag|Heute bestellt|Commandes du jour|Orders today|طلبات اليوم
salesToday|Omzet vandaag|Umsatz heute|Ventes du jour|Sales today|مبيعات اليوم
newRequests|Factuurverzoeken|Rechnungsanfragen|Demandes de facture|Invoice requests|طلبات الفواتير
pendingResponse|Te beantwoorden|Zu beantworten|Réponses attendues|Awaiting reply|بانتظار الرد
prepare|Start met inpakken|Versand vorbereiten|Préparer les colis|Prepare orders|جهّز الطلبات
priority|Eerst doen|Zuerst erledigen|Priorités|Do these first|الأولوية اليوم
pickToday|Voor 16.00 uur naar de vervoerder|Vor 16 Uhr an den Paketdienst|À remettre avant 16 h|Hand over before 16:00|سلّم للناقل قبل الساعة ١٦
handoverTip|Begin met de oudste bestellingen. Een afgedrukt etiket is nog geen overdracht.|Älteste Bestellungen zuerst. Ein Etikett belegt noch keine Übergabe.|Traitez les plus anciennes commandes en premier. Une étiquette ne confirme pas la remise.|Start with the oldest orders. A printed label does not confirm handover.|ابدأ بأقدم الطلبات. طباعة الملصق وحدها ما بتأكد التسليم للناقل.
pickedUp|In afwachting van ontvangst|Auf Empfang warten|En attente de réception|Awaiting customer receipt|بانتظار استلام المشتري
readyAll|Alles is voorbereid|Alles vorbereitet|Tout est prêt|All caught up|خلصت تحضير الطلبات
acrossMarkets|Alle landen|Alle Länder|Tous les pays|All markets|كل الأسواق
inspected|Gecontroleerd|Geprüft|Inspecté|Inspected|مفحوص
freeStock|Beschikbaar|Verfügbar|Disponible|Available|المتاح للبيع
lowStock|Bijna op|Niedriger Bestand|Stock faible|Low stock|مخزون منخفض
nextPayout|Volgende woensdag|Nächster Mittwoch|Prochain mercredi|Next Wednesday|الأربعاء القادم
yourSales|Meest verkocht|Bestseller|Meilleures ventes|Top sellers|الأكثر مبيعاً
dayPlan|Je werkdag in één oogopslag|Dein Arbeitstag im Überblick|Votre journée en un coup d’œil|Your day at a glance|كل شغلك اليوم بمكان واحد
due|Uiterste tijd|Fällig|Échéance|Due|المهلة
dueSoon|Binnenkort|Demnächst|Bientôt|Due soon|قريباً
reviewNow|Controleren|Prüfen|Vérifier|Review|مراجعة
revenue|Omzet|Umsatz|Chiffre d’affaires|Revenue|المبيعات
tasksDone|Klaar voor vandaag|Für heute erledigt|À jour pour aujourd’hui|Done for today|خلصت مهام اليوم
workQueue|Werkvoorraad|Aufgabenliste|File de travail|Work queue|قائمة العمل
catalogue|Assortiment|Sortiment|Catalogue|Catalogue|المنتجات والكتالوج
product|Product|Produkt|Produit|Product|المنتج
myOffers|Mijn aanbod|Meine Angebote|Mes offres|My offers|عروضي
live|Te koop|Aktiv|En vente|For sale|قابل للبيع
paused|Gepauzeerd|Pausiert|En pause|Paused|موقوف
soldOut|Uitverkocht|Ausverkauft|Épuisé|Sold out|بلا مخزون
blocked|Niet actief|Inaktiv|Inactif|Inactive|غير نشط
draft|Concept|Entwurf|Brouillon|Draft|مسودة
submitDraft|Concept ter controle indienen|Entwurf zur Prüfung einreichen|Soumettre le brouillon pour vérification|Submit draft for review|إرسال المسودة للمراجعة
testMaker|Testfabrikant|Testhersteller|Fabricant fictif|Test manufacturer|المصنّع التجريبي
testContact|EU-contact in deze demo|EU-Kontakt in der Demo|Contact UE fictif|Sample EU contact|جهة الاتصال التجريبية بالاتحاد الأوروبي
testSheet|Veiligheidsblad voor deze oefening|Test-Sicherheitsblatt|Fiche de sécurité fictive|Sample safety sheet|نشرة السلامة التجريبية
lockedPrice|Prijzen blijven gelijk.|Preise bleiben unverändert.|Les prix restent inchangés.|Prices stay unchanged.|الأسعار بتضل متل ما هي.
lockedStock|Voorraad blijft gelijk.|Bestand bleibt unverändert.|Le stock reste inchangé.|Stock stays unchanged.|المخزون بيضل متل ما هو.
changes|Gewijzigde regels|Geänderte Zeilen|Lignes modifiées|Changed rows|الأسطر المعدّلة
review|In behandeling|In Prüfung|En vérification|Under review|قيد المراجعة
needsReview|Goedkeuring vereist|Freigabe erforderlich|Validation requise|Approval required|تحتاج موافقة
firstOffer|Uitgelicht aanbod|Hervorgehobenes Angebot|Offre en vedette|Featured offer|الظهور الأول
notAssessed|Geen geverifieerde rangschikking|Keine bestätigte Platzierung|Aucun classement vérifié|No verified ranking|الترتيب غير مُثبت
sku|Eigen SKU|Eigene SKU|Référence SKU|Seller SKU|رمز المخزون SKU
gtin|GTIN of EAN|GTIN oder EAN|GTIN ou EAN|GTIN or EAN|GTIN أو EAN
title|Productnaam|Produktname|Nom du produit|Product name|اسم المنتج
price|Prijs|Preis|Prix|Price|السعر
marginStudy|Wat houd ik over per verpakking?|Was bleibt mir pro Packung?|Que me reste-t-il par lot ?|What do I earn per pack?|كم يتبقى لي من كل عبوة؟
marginHint|Vul de kosten van de hele verkoopverpakking in, na aftrek van verrekenbare btw. Vul 0 in als er geen kosten zijn. De cijfers verdwijnen bij sluiten.|Kosten für die ganze Verkaufspackung nach Vorsteuerabzug eintragen. 0 für keine Kosten. Beim Schließen werden die Angaben gelöscht.|Saisissez les frais du lot entier après déduction de la TVA récupérable. Entrez 0 si le coût est nul. Les données sont effacées à la fermeture.|Enter costs for the full pack after deducting recoverable VAT. Enter 0 for no cost. Closing clears your figures.|أدخل التكاليف لكامل العبوة بعد خصم الضريبة القابلة للاسترداد. أدخل 0 لأي بند بلا تكلفة. تُمسح الأرقام عند إغلاق النافذة.
costDelivery|Verzending en verpakking|Versand und Verpackung|Envoi et emballage|Shipping and packaging|الشحن والتغليف
costStorage|Opslag|Lagerung|Stockage|Storage|التخزين
costReturns|Verwachte retourkosten|Erwartete Retourenkosten|Coût attendu des retours|Expected return cost|تكلفة المرتجعات المتوقّعة
costOther|Reclame en overige kosten|Werbung und Sonstiges|Publicité et autres frais|Ads and other costs|الإعلانات وبقية التكاليف
feeOn|Commissie over|Provision auf|Commission calculée sur|Commission charged on|تُحسب العمولة على
amountGross|Prijs incl. btw|Preis inkl. MwSt.|Prix TTC|Price incl. VAT|السعر شامل الضريبة
amountNet|Prijs excl. btw|Preis ohne MwSt.|Prix HT|Price excl. VAT|السعر قبل الضريبة
vatEstimate|Btw op verkoop|Umsatzsteuer|TVA sur la vente|Sales VAT|ضريبة القيمة المضافة
targetMargin|Gewenste marge|Zielmarge|Marge visée|Target margin|الهامش المطلوب
computedMargin|Marge op prijs excl. btw|Marge auf Nettopreis|Marge sur prix HT|Margin on price excl. VAT|الهامش من السعر قبل الضريبة
estProfit|Geschatte winst per verpakking|Geschätzter Gewinn je Packung|Bénéfice estimé par lot|Estimated profit per pack|الربح المقدّر للعبوة
costTotal|Opgegeven kosten|Angegebene Kosten|Frais saisis|Entered costs|التكاليف المدخلة
fillExample|Vul een rekenvoorbeeld in|Beispielwerte einsetzen|Charger un exemple|Fill in sample figures|جرّب أرقاماً توضيحية
clearCosts|Wis invoer|Eingaben löschen|Effacer les données|Clear inputs|مسح الأرقام
modelRange|Vul alle bedragen en percentages in met maximaal twee decimalen. Kies de grondslag voor de commissie.|Alle Beträge und Prozentsätze mit bis zu zwei Dezimalstellen eingeben. Grundlage der Provision wählen.|Indiquez tous les montants et taux avec deux décimales au maximum. Choisissez la base de la commission.|Enter all amounts and rates with at most two decimals. Choose the commission basis.|أكمل المبالغ والنسب بمنزلتين عشريّتين كحدّ أقصى، واختر أساس احتساب العمولة.
modelLimits|Btw tot 30%, commissie tot 50% en marge tot 90%.|MwSt. bis 30 %, Provision bis 50 % und Marge bis 90 %.|TVA max. 30 %, commission max. 50 %, marge max. 90 %.|Up to 30% VAT, 50% commission and 90% margin.|الحد الأقصى للضريبة 30% والعمولة 50% والهامش 90%.
modelScope|Schatting voor deze prijs, los van je uitbetaling. Netto-omzet en marge naar beneden afgerond, commissie naar boven. Controleer de marge bij elke prijswijziging.|Schätzung für diesen Preis unabhängig von der Auszahlung. Nettoerlös und Marge werden abgerundet, die Provision aufgerundet. Bei jeder Preisänderung neu prüfen.|Estimation distincte du versement. Prix HT et marge arrondis vers le bas, commission vers le haut. Vérifiez la marge à chaque changement de prix.|Estimate for this price, separate from payouts. Net sales and margin round down, commission rounds up. Recheck the margin at every new price.|تقدير لهذا السعر مستقل عن دفعتك. نقرّب المبيعات قبل الضريبة والهامش للأسفل، والعمولة للأعلى. تحقّق من الهامش عند كل تغيير للسعر.
priceGoal|Laagste prijs voor dit doel, incl. btw|Niedrigster Zielpreis inkl. MwSt.|Prix TTC minimal pour cet objectif|Lowest price meeting target incl. VAT|أدنى سعر يحقّق الهدف شامل الضريبة
priceUse|Neem deze prijs over in het concept|Preis in Entwurf übernehmen|Utiliser ce prix dans le brouillon|Use this price in the draft|استخدم هذا السعر في المسودة
meetsGoal|Gewenste marge behaald|Zielmarge erreicht|Marge visée atteinte|Target margin met|السعر يحقّق الهامش المطلوب
underGoal|Onder de gewenste marge|Unter der Zielmarge|Sous la marge visée|Below target margin|أقل من الهامش المطلوب
priceUnavailable|Geen richtprijs. Controleer je kosten en je margedoel.|Kein Richtpreis verfügbar. Kosten und Zielmarge prüfen.|Aucun prix proposé. Vérifiez les coûts et la marge visée.|No suggested price. Check your costs and target margin.|لا يوجد سعر مقترح. تحقّق من التكاليف والهامش المطلوب.
cost|Inkoopprijs|Einkaufspreis|Prix d’achat|Purchase cost|سعر الشراء
pack|Stuks per verpakking|Stück pro Packung|Unités par lot|Units per pack|قطع بالعبوة
packs|Verpakkingen|Packungen|Lots|Packs|عبوات
units|Stuks|Stück|Unités|Units|قطع
stock|Fysieke voorraad|Lagerbestand|Stock physique|On hand|المخزون الفعلي
stockShort|Voorraad|Bestand|Stock|Stock|المخزون
held|Gereserveerd|Reserviert|Réservé|Reserved|محجوز
heldStock|Lager dan gereserveerd|Unter dem reservierten Bestand|Stock inférieur aux réservations|Below reserved stock|أقل من الكمية المحجوزة
inventory|Voorraad per verpakking|Bestand je Packung|Stock par lot|Stock by pack|مخزون العبوات
service|Verwerking|Bearbeitung|Préparation|Handling|التجهيز
standard|Eén werkdag|Ein Werktag|Un jour ouvré|One working day|يوم عمل
economy|Twee werkdagen|Zwei Werktage|Deux jours ouvrés|Two working days|يومان عمل
future|De prijs en verwerking gelden alleen voor nieuwe bestellingen.|Preis und Bearbeitung gelten nur für neue Bestellungen.|Le prix et le délai s’appliquent aux nouvelles commandes.|Price and handling apply to new orders only.|السعر ومدة التجهيز للطلبات الجديدة فقط.
packNote|Voorraad en reserveringen zijn hele verpakkingen.|Bestand und Reservierungen in ganzen Packungen.|Stock et réservations en lots entiers.|Stock and reservations use whole packs.|المخزون والحجز بالعبوة الكاملة.
editProduct|Aanbod bewerken|Angebot bearbeiten|Modifier l’offre|Edit offer|تعديل العرض
create|Product toevoegen|Produkt hinzufügen|Ajouter un produit|Add product|إضافة منتج
matchStep|Herkennen|Abgleichen|Vérifier|Match|مطابقة
dataStep|Gegevens|Angaben|Données|Details|البيانات
offerStep|Aanbod|Angebot|Offre|Offer|العرض
checkStep|Controleren|Prüfen|Aperçu|Preview|معاينة
sendStep|Indienen|Einreichen|Soumettre|Submit|تقديم
match|Dit artikel bestaat al|Artikel bereits vorhanden|Article déjà présent|Item already exists|هالمنتج موجود
matchHint|Controleer eerst de GTIN. Een andere verpakking heeft een eigen code nodig.|Zuerst die GTIN prüfen. Eine andere Packung benötigt einen eigenen Code.|Vérifiez le GTIN. Un conditionnement différent nécessite un code distinct.|Match the GTIN first. A different pack needs its own code.|طابق GTIN أولاً. كل عبوة مختلفة بحاجة لكود خاص.
sample|Voorbeeld invullen|Beispieldaten einsetzen|Remplir un exemple|Fill sample|تعبئة مثال
safety|Productveiligheid|Produktsicherheit|Sécurité du produit|Product safety|سلامة المنتج
evidence|Ik heb de testgegevens voor fabrikant, EU-contact en toepasselijke veiligheidsregels gecontroleerd.|Ich habe die Testangaben zu Hersteller, EU-Kontakt und geltenden Sicherheitsvorschriften geprüft.|J’ai vérifié les données fictives du fabricant, du contact dans l’UE et des règles de sécurité applicables.|I checked the sample manufacturer, EU contact and applicable safety details.|راجعت بيانات المصنّع التجريبية وجهة الاتصال الأوروبية وشروط السلامة المناسبة.
notApproval|GTIN-controle bewijst geen eigendom. Publicatie vereist afzonderlijke controle van GPSR en waar nodig CE.|Die GTIN belegt kein Eigentum. GPSR und ggf. CE sind vor Veröffentlichung getrennt zu prüfen.|Le GTIN ne prouve pas la propriété. Vérification du RSGP et du marquage CE si nécessaire avant publication.|A valid GTIN does not prove ownership. Publication requires a separate GPSR and, where applicable, CE review.|صلاحية الرقم لا تثبت الملكية. النشر يحتاج مراجعة GPSR ومتطلبات CE عند انطباقها.
sentReview|Klaar voor controle in deze demo|Im Test zur Prüfung vorgemerkt|Prêt pour vérification dans la démo|Queued for local review|جاهز للمراجعة داخل التجربة
bulk|Batch bewerken|Stapelbearbeitung|Modifier en lot|Bulk edit|تحديث جماعي
import|CSV inlezen|CSV einlesen|Importer un CSV|Import CSV|رفع دفعة
bulkPrice|Prijzen bijwerken|Preise aktualisieren|Mettre les prix à jour|Update prices|تعديل أسعار جماعي
bulkStock|Voorraad bijwerken|Bestand aktualisieren|Mettre le stock à jour|Update stock|تعديل مخزون جماعي
bulkHelp|Maximaal 500 regels, 64 KB. Scheid met puntkomma’s en behoud voorloopnullen. Alle regels moeten kloppen.|Bis 500 Zeilen und 64 KB. Semikolon verwenden und führende Nullen behalten. Jede Zeile muss stimmen.|Maximum 500 lignes et 64 Ko. Séparateur point-virgule, conservez les zéros initiaux. Toutes les lignes doivent être valides.|Up to 500 rows, 64 KB. Use semicolons and preserve leading zeros. Every row must pass.|حتى ٥٠٠ سطر و٦٤ كيلوبايت. استخدم الفاصلة المنقوطة وحافظ على الأصفار بالبداية. لازم تنجح كل الأسطر.
bulkData|Testbestand of geplakte regels|Testdatei oder eingefügte Zeilen|Fichier test ou lignes collées|Test file or pasted rows|ملف التجربة أو الأسطر المنسوخة
line|Regel|Zeile|Ligne|Row|السطر
before|Voor|Vorher|Avant|Before|قبل
after|Na|Nachher|Après|After|بعد
errors|Fouten|Fehler|Erreurs|Errors|أخطاء
valid|Goedgekeurde regels|Gültige Zeilen|Lignes valides|Valid rows|أسطر سليمة
undo|Laatste batch terugdraaien|Letzten Stapel rückgängig machen|Annuler le dernier lot|Undo last batch|تراجع عن آخر دفعة
reviewBatch|Wijzigingen bekijken|Änderungen prüfen|Vérifier les modifications|Review changes|معاينة التعديلات
quality|Inhoudskwaliteit|Inhaltsqualität|Qualité du contenu|Content quality|جودة المحتوى
variants|Varianten en verpakkingen|Varianten und Packungen|Variantes et lots|Variants and packs|المتغيّرات والعبوات
complete|Volledig|Vollständig|Complet|Complete|مكتمل
incomplete|Onvolledig|Unvollständig|Incomplet|Incomplete|ناقص
reduced|Lagere commissie|Ermäßigte Provision|Commission réduite|Reduced commission|عمولة مخفّضة
sort|Sorteren|Sortieren|Trier|Sort|الترتيب
cheapest|Laagste prijs|Niedrigster Preis|Prix croissant|Lowest price|الأقل سعراً
lowestStock|Minste voorraad|Niedrigster Bestand|Stock croissant|Lowest stock|الأقل مخزوناً
bestSelling|Meest besteld|Meistbestellt|Les plus commandés|Most ordered|الأكثر طلباً
check|Controleren|Prüfen|Vérifier|Check|تحقّق
error|Controleer je invoer|Eingabe prüfen|Vérifiez les données|Check your entries|تحقّق من المدخلات
reason|Reden|Grund|Motif|Reason|السبب
invalidBatch|Geen wijzigingen toegepast|Keine Änderungen übernommen|Aucune modification appliquée|No changes applied|ما تم تطبيق أي تعديل
fields|Onverwachte velden|Unerwartete Felder|Champs inattendus|Unexpected fields|حقول غير مطابقة
header|Kolomnamen kloppen niet|Falsche Spaltennamen|En-têtes incorrects|Invalid columns|عناوين الأعمدة غير مطابقة
size|Controleer de omvang|Größe prüfen|Vérifiez la taille|Check size|تحقق من الحجم
duplicate|Dubbel|Doppelt|Doublon|Duplicate|مكرّر
stale|De gegevens zijn gewijzigd. Controleer ze opnieuw.|Die Daten haben sich geändert. Erneut prüfen.|Les données ont changé. Vérifiez à nouveau.|The data changed. Review it again.|البيانات تغيّرت. راجعها من جديد.
unchanged|Geen wijzigingen|Keine Änderungen|Aucune modification|No changes|ما في تغييرات
scope|Andere winkel|Anderer Shop|Autre boutique|Different shop|متجر مختلف
stage|Niet beschikbaar in deze stap|In diesem Schritt nicht verfügbar|Indisponible à cette étape|Unavailable at this stage|غير متاح بهالمرحلة
unknown|Actie niet beschikbaar|Aktion nicht verfügbar|Action indisponible|Action unavailable|الإجراء غير متاح
order|Bestelling|Bestellung|Commande|Order|الطلب
parcel|Pakket|Paket|Colis|Parcel|الطرد
borvat|Via BORVAT|Über BORVAT|Via BORVAT|Via BORVAT|شحن عبر BORVAT
self|Eigen verzending|Eigenversand|Envoi vendeur|Self-shipping|شحن ذاتي
warehouse|BORVAT-magazijn|BORVAT-Lager|Entrepôt BORVAT|BORVAT warehouse|مستودع المنصة
dispatched|Verzonden|Versendet|Expédiées|Dispatched|تم الشحن
channel|Verzendwijze|Versandart|Mode d’envoi|Shipping channel|طريقة الشحن
new|Nieuw|Neu|Nouvelle|New|جديد
picked|Verzameld|Kommissioniert|Prélevée|Picked|تم الانتقاء
packed|Ingepakt|Verpackt|Emballée|Packed|مغلّف
labelled|Etiket klaar|Etikett erstellt|Étiquette prête|Label ready|الملصق جاهز
handed|Bij de vervoerder|Beim Paketdienst|Chez le transporteur|With carrier|مع الناقل
ready|Op het afhaalpunt|Am Abholort|Au point relais|At pickup point|بنقطة الاستلام
delivered|Door klant ontvangen|Vom Kunden erhalten|Reçue par le client|Received by buyer|استلمه المشتري
pick|Verzamelen|Kommissionieren|Prélever|Pick|انتقاء
packAction|Inpakken|Verpacken|Emballer|Pack|تأكيد التغليف
label|Testetiket maken|Testetikett erstellen|Créer une étiquette test|Create test label|تجهيز ملصق تجريبي
handOver|Testoverdracht registreren|Testübergabe erfassen|Simuler la remise|Record test handover|تسجيل تسليم تجريبي للناقل
tracking|Volgcode|Sendungsnummer|Numéro de suivi|Tracking code|رقم التتبّع
proof|Ontvangstbewijs|Empfangsnachweis|Preuve de réception|Receipt evidence|دليل الاستلام
simulateProof|Testgebeurtenis|Testereignis|Événement test|Simulated event|حدث تجريبي
homeDelivery|Thuis ontvangen|Zu Hause empfangen|Reçu à domicile|Received at home|استلام بالمنزل
collection|Afgehaald door koper|Vom Käufer abgeholt|Retiré par le client|Collected by buyer|المشتري استلم من النقطة
proofNote|Alleen de testklok simuleert deze melding. Een verkoper kan de ontvangst niet vaststellen.|Nur die Testumgebung simuliert den Beleg. Verkäufer bestätigen den Empfang nicht.|Seul le simulateur crée ce signal. Le vendeur ne confirme pas la réception.|Only the simulator can supply this evidence. Sellers cannot confirm receipt.|المحاكي فقط بيولّد دليل الاختبار. التاجر ما بيقدر يأكّد استلام المشتري.
waitingProof|Nog geen ontvangstdatum|Empfang noch offen|Réception non constatée|Receipt pending|الاستلام غير مُثبت
pickList|Verzamellijst|Pickliste|Liste de prélèvement|Picking list|قائمة الانتقاء
packingList|Pakbon|Lieferschein|Bon de livraison|Packing slip|قائمة التعبئة
labels|Etiketten|Etiketten|Étiquettes|Labels|الملصقات
printGroup|Samen afdrukken|Gemeinsam drucken|Imprimer ensemble|Print together|طباعة جماعية
selectionAll|Alle zichtbare orders|Alle sichtbaren Bestellungen|Toutes les commandes visibles|All visible orders|كل الطلبات الظاهرة
group|Bundel per locatie en SKU|Nach Standort und SKU bündeln|Regrouper par site et SKU|Group by location and SKU|تجميع حسب المستودع والصنف
scan|Scan of typ de volledige GTIN of SKU|GTIN oder SKU scannen oder eingeben|Scannez ou saisissez le GTIN ou SKU complet|Scan or enter the full GTIN or SKU|امسح أو اكتب GTIN أو SKU كاملاً
checked|Afgevinkt|Geprüft|Vérifié|Checked|تم التحقّق
wrongScan|Code komt niet overeen|Code stimmt nicht überein|Le code ne correspond pas|Code does not match|الكود غير مطابق
mark|Aantal gecontroleerd|Menge geprüft|Quantité vérifiée|Quantity checked|تأكيد الكمية
location|Locatie|Standort|Lieu|Location|المكان
mix|Selecteer bestellingen in dezelfde fase om samen door te gaan.|Bestellungen in derselben Phase wählen.|Choisissez des commandes à la même étape.|Select orders at the same stage to proceed together.|اختار طلبات بنفس المرحلة لتنفّذ الإجراء مع بعض.
dispatchHint|Etiketten zijn ongeldig voor verzending. Alleen een overdrachtsbewijs telt voor de verzendkosten.|Testetiketten sind ungültig. Versandkosten erst mit Übergabenachweis.|Étiquettes non valables. Frais simulés à la remise au transporteur.|Test labels are invalid for shipping. Shipping only counts on handover evidence.|الملصقات التجريبية غير صالحة للشحن. رسم الشحن التجريبي مرتبط بدليل التسليم للناقل.
invalidShip|Testdocument · ongeldig voor verzending|Testdokument · nicht versandfähig|Document test · envoi impossible|Test document · invalid for shipping|وثيقة تجريبية غير صالحة للشحن
part|Orderregels|Positionen|Lignes|Lines|الأسطر
late|Te laat|Überfällig|En retard|Overdue|متأخّر
readyFor|Klaar voor|Bereit für|Prêt pour|Ready for|جاهز لـ
testBuyer|Testkoper|Testkäufer|Acheteur test|Test buyer|مشتري تجريبي
masked|Contact via BORVAT|Kontakt über BORVAT|Contact via BORVAT|Contact via BORVAT|التواصل عبر BORVAT
return|Retour|Retoure|Retour|Return|المرتجع
openReturn|Retour aanmelden|Retoure anmelden|Créer un retour|Open return|فتح مرتجع
returnOpen|Aangemeld|Angemeldet|Déclaré|Opened|مفتوح
transit|Onderweg|Unterwegs|En transit|In transit|بالطريق
received|Ontvangen|Eingegangen|Reçu|Received|تم الاستلام
dispute|In geschil|Strittig|En litige|Disputed|نزاع
credited|Gecrediteerd|Gutgeschrieben|Avoir créé|Credited|إشعار دائن
released|Vrijgegeven|Freigegeben|Libéré|Released|تحرّر الحجز
receive|Ontvangst bevestigen|Eingang bestätigen|Confirmer la réception|Confirm arrival|تأكيد وصول المرتجع
inTransit|Testscan vervoerder|Testscan Paketdienst|Simuler le dépôt|Simulate drop-off|محاكاة استلام الناقل
inspect|Inspectie vastleggen|Prüfung erfassen|Enregistrer le contrôle|Record inspection|تسجيل الفحص
decision|Beslissing|Entscheidung|Décision|Decision|القرار
sizeReason|Maat of voorkeur|Größe oder Auswahl|Taille ou préférence|Size or preference|قياس أو تفضيل
damage|Beschadigd|Beschädigt|Endommagé|Damaged|تالف
wrongItem|Verkeerd artikel|Falscher Artikel|Mauvais article|Wrong item|صنف مختلف
other|Anders|Sonstiges|Autre|Other|سبب آخر
inspection|Inspectie|Prüfung|Contrôle|Inspection|الفحص
sealed|Ongeopend|Ungeöffnet|Non ouvert|Sealed|مغلق
refund|Terugbetaling simuleren|Erstattung simulieren|Simuler le remboursement|Simulate refund|محاكاة ردّ المبلغ
replace|Vervanging voorstellen|Ersatz vorschlagen|Proposer un échange|Propose replacement|اقتراح استبدال
repair|Reparatie voorstellen|Reparatur vorschlagen|Proposer une réparation|Propose repair|اقتراح إصلاح
decline|Bezwaar voorleggen|Einwand vorlegen|Contester le retour|Dispute return|اعتراض مع السبب
missing|Onderdelen ontbreken|Teile fehlen|Pièces manquantes|Parts missing|قطع ناقصة
mismatch|Ander product ontvangen|Anderer Artikel eingegangen|Autre article reçu|Different item received|صنف غير مطابق
customerRequest|Op verzoek van de klant|Auf Kundenwunsch|À la demande du client|Buyer request|بطلب المشتري
returnHold|Een melding reserveert het bedrag meteen. Bij overdracht, geschil of beoordeling blijft het gereserveerd.|Der Betrag wird sofort reserviert. Bei Übergabe, Streit oder Prüfung bleibt er reserviert.|Réservation immédiate du montant, maintenue en cas de dépôt, de litige ou d’examen.|Opening a return immediately reserves its value. Handover, dispute or review keeps the hold.|فتح المرتجع يحجز المبلغ فوراً. يبقى الحجز عند تسليم المرتجع للناقل أو وجود نزاع أو مراجعة.
expires|Mogelijke vrijgave na 20 kalenderdagen|Mögliche Freigabe nach 20 Kalendertagen|Libération possible après 20 jours calendaires|Possible release after 20 calendar days|موعد التحرير المحتمل بعد ٢٠ يوماً تقويمياً
mixed|Per verpakking beoordelen|Jede Packung einzeln prüfen|Examiner chaque lot séparément|Check each pack separately|فحص كل عبوة على حدة
opened|Geopend en compleet|Geöffnet und vollständig|Ouvert et complet|Opened and complete|مفتوحة وكاملة
packChecks|Voorraadcontrole|Bestandsprüfung|Contrôle du stock|Stock check|فحص المخزون
pendingChecks|Nog te controleren retouren|Retouren zur Prüfung|Retours à contrôler|Returns to check|مرتجعات بانتظار الفحص
packNo|Verpakking|Packung|Lot|Pack|العبوة
packChecked|Verpakkingen nagekeken|Geprüfte Packungen|Lots contrôlés|Packs checked|العبوات المفحوصة
checkPack|Verpakking controleren|Packung prüfen|Contrôler le lot|Check pack|فحص العبوة
recheckPack|Opnieuw controleren|Erneut prüfen|Contrôler à nouveau|Recheck pack|إعادة الفحص
packJournal|Alle controles|Alle Prüfungen|Historique des contrôles|Check history|سجل الفحوص
packCaution|Alle verpakkingen blijven apart. Alleen een advies voor de voorraadbeheerder. Het saldo verandert niet.|Alle Packungen bleiben gesperrt. Nur eine Empfehlung für die Lagerleitung. Der Saldo bleibt gleich.|Tous les lots restent isolés. Cet avis est destiné au responsable du stock. Le solde reste inchangé.|All packs stay quarantined. This advice is for the stock manager. Your balance stays the same.|تبقى جميع العبوات معزولة. التوصية لمسؤول المخزون فقط والرصيد لا يتغير.
packReviewNote|Een nieuwe controle voegt een regel toe. Eerdere waarschuwingen over veiligheid en privacy blijven actief.|Eine weitere Prüfung ergänzt den Verlauf. Frühere Sicherheits- und Datenschutzwarnungen bleiben aktiv.|Chaque contrôle ajoute une ligne. Les alertes de sécurité et de confidentialité restent actives.|Each recheck adds a record. Earlier safety and privacy alerts stay active.|يضيف الفحص سجلاً جديداً وتبقى تنبيهات السلامة والخصوصية السابقة فعّالة.
packScan|Scan de GTIN op de verpakking|GTIN der Packung scannen|Scannez le GTIN du lot|Scan the GTIN on the pack|امسح رمز GTIN على العبوة
packUnreadable|Code ontbreekt of wijkt af|Code fehlt oder weicht ab|Code absent ou différent|Missing or different code|الرمز مفقود أو مختلف
packCount|Aantal stuks in deze verpakking|Stückzahl in dieser Packung|Unités dans ce lot|Units in this pack|عدد القطع في العبوة
packUncounted|Aantal onbekend|Anzahl unbekannt|Quantité inconnue|Count unknown|عدد غير معروف
labelMismatch|De code klopt niet. Scan opnieuw of markeer de afwijking.|Dieser Code passt nicht. Erneut scannen oder Abweichung markieren.|Code incorrect. Scannez à nouveau ou signalez l’écart.|Code does not match. Rescan or flag the difference.|الرمز غير مطابق. أعد المسح أو سجّل الاختلاف.
packCountError|Vul 0 tot 1.000 in of kies onbekend.|0 bis 1.000 eingeben oder unbekannt wählen.|Saisissez un nombre de 0 à 1 000 ou choisissez « Quantité inconnue ».|Enter 0 to 1,000 or choose unknown.|أدخل عدداً من ٠ إلى ١٠٠٠ أو اختر عدد غير معروف.
controlResult|Uitkomst van de controle|Prüfergebnis|Résultat du contrôle|Check result|نتيجة الفحص
controlTip|Controleer eigendom, terugroepacties, veiligheid en persoonsgegevens. Bewaar geen klantgegevens.|Eigentum, Rückrufe, Sicherheit und personenbezogene Daten prüfen. Keine Kundendaten speichern.|Vérifiez la propriété, les rappels, la sécurité et les données personnelles. Ne conservez aucune donnée client.|Check ownership, recalls, safety and personal data. Do not retain any buyer details.|تحقّق من الملكية وسحب المنتجات من السوق والسلامة والبيانات الشخصية. لا تحتفظ ببيانات المشتري.
controlchecked|Eigendom bevestigd, geen veiligheids- of privacyrisico gevonden|Eigentum bestätigt, kein Sicherheits- oder Datenschutzrisiko festgestellt|Propriété confirmée, aucun risque de sécurité ou de confidentialité relevé|Ownership confirmed, no safety or privacy risk found|الملكية مؤكدة ولم يُرصد خطر على السلامة أو الخصوصية
packAlerts|Veiligheids- of privacymelding|Sicherheits- oder Datenschutzwarnung|Alerte de sécurité ou de confidentialité|Safety or privacy alert|تنبيه سلامة أو خصوصية
isolatePack|Apart houden en laten beoordelen|Getrennt lagern und prüfen lassen|Isoler et faire contrôler|Keep isolated for expert review|أبقِ العبوة معزولة واطلب مراجعة مختص
controlsafety|Veiligheidsrisico of terugroepactie|Sicherheitsrisiko oder Rückruf|Risque de sécurité ou rappel|Safety risk or recall|خطر سلامة أو سحب من السوق
controldata|Persoonsgegevens aanwezig|Personenbezogene Daten vorhanden|Données personnelles présentes|Personal data present|توجد بيانات شخصية
controlboth|Veiligheidsrisico én persoonsgegevens|Sicherheitsrisiko und persönliche Daten|Risque de sécurité et données personnelles|Safety risk and personal data|خطر سلامة وبيانات شخصية معاً
controlownership|Eigendom onzeker|Eigentum ungeklärt|Propriété incertaine|Ownership uncertain|الملكية غير مؤكدة
controlunknown|Controle nog niet volledig|Prüfung noch unvollständig|Vérification incomplète|Checks incomplete|الفحص غير مكتمل
checkAdvice|Advies voor het magazijn|Empfehlung für das Lager|Conseil pour l’entrepôt|Warehouse recommendation|التوصية للمستودع
recordCheck|Controle vastleggen|Prüfung speichern|Enregistrer le contrôle|Record check|تسجيل الفحص
stockReview|Ongeopend. Laat het magazijn beoordelen of dit terug op voorraad mag.|Ungeöffnet. Das Lager muss eine mögliche Wiedereinlagerung prüfen.|Emballage intact. Demandez à l’entrepôt de vérifier si le lot peut être remis en stock.|Sealed. Ask the warehouse to assess a possible return to stock.|العبوة مختومة. اطلب من المستودع تقييم إمكانية إعادتها للمخزون.
boxReview|Geopend. Laat werking en staat beoordelen voor verkoop als geopend artikel.|Geöffnet. Funktion und Zustand für einen Verkauf mit geöffneter Verpackung prüfen lassen.|Lot ouvert. Faites vérifier son état et son fonctionnement avant d’envisager une vente en emballage ouvert.|Opened. Request a condition and function check for a possible open-box sale.|العبوة مفتوحة. اطلب فحص الحالة والأداء لدراسة بيعها كمنتج مفتوح العبوة.
repairReview|Beschadigd. Laat een specialist de herstelbaarheid beoordelen.|Beschädigt. Reparaturfähigkeit fachlich prüfen lassen.|Lot endommagé. Faites évaluer la possibilité d’une réparation.|Damaged. Ask a specialist to assess repair options.|العبوة متضررة. اطلب تقييم إمكانية الإصلاح من مختص.
partsReview|Onvolledig. Controleer welke onderdelen ontbreken.|Unvollständig. Fehlende Teile ermitteln.|Lot incomplet. Vérifiez les pièces manquantes.|Incomplete. Check which parts are missing.|العبوة ناقصة. تحقّق من الأجزاء المفقودة.
safetyReview|Veiligheidsmelding. Houd apart en schakel de veiligheidsverantwoordelijke in.|Sicherheitswarnung. Getrennt lagern und Sicherheitsbeauftragte informieren.|Alerte de sécurité. Isolez le lot et prévenez le responsable de la sécurité.|Safety alert. Isolate the pack and contact the safety lead.|تنبيه سلامة. اعزل العبوة وأبلغ مسؤول السلامة.
privacyReview|Privacyrisico. Beperk de toegang en schakel de privacyverantwoordelijke in.|Datenschutzrisiko. Zugriff beschränken und Datenschutzbeauftragte informieren.|Risque pour la vie privée. Limitez l’accès et prévenez le responsable de la confidentialité.|Privacy risk. Restrict access and contact the privacy lead.|خطر على الخصوصية. قيّد الوصول وأبلغ مسؤول حماية البيانات.
rightsReview|Wacht op bevestiging van eigendom of afhandeling van de zaak.|Eigentum oder Abschluss des Falls noch offen. Klärung abwarten.|Attendez la confirmation de propriété ou la résolution du dossier.|Wait for proof of ownership or resolution of the case.|انتظر إثبات الملكية أو حسم الطلب.
identityReview|Geen passende code. Controleer de identiteit van het artikel.|Code fehlt oder passt nicht. Artikelzuordnung prüfen.|Code absent ou différent. Vérifiez l’identité de l’article.|No matching code. Verify the item’s identity.|لا يوجد رمز مطابق. تحقّق من هوية الصنف.
packReview|Aantal ontbreekt of wijkt af. Controleer de inhoud opnieuw.|Anzahl fehlt oder weicht ab. Inhalt nachzählen.|Quantité inconnue ou différente. Vérifiez à nouveau le contenu.|Missing or different quantity. Recount the contents.|العدد غير معروف أو غير مطابق. أعد عدّ محتويات العبوة.
itemReview|Melding en controle komen mogelijk niet overeen. Laat het artikel opnieuw beoordelen.|Meldung und Befund können abweichen. Artikel erneut prüfen lassen.|Le signalement et le constat peuvent diverger. Demandez un nouvel examen.|The report may conflict with the check. Request another inspection.|قد يتعارض بلاغ العميل مع الفحص. اطلب مراجعة إضافية.
controlReview|Controle nog niet rond. Vraag de ontbrekende bevestiging op.|Noch nicht vollständig geprüft. Fehlende Bestätigung einholen.|Contrôle incomplet. Demandez la confirmation manquante.|Checks incomplete. Request the missing confirmation.|الفحص غير مكتمل. اطلب تأكيد المعلومات الناقصة.
quarantine|Apart gehouden en niet beschikbaar voor verkoop|Separat gelagert und für den Verkauf gesperrt|Lot isolé et indisponible à la vente|Quarantined and unavailable for sale|معزول وغير متاح للبيع
pendingReview|BORVAT beoordeelt het verzoek. Het bedrag blijft gereserveerd.|BORVAT prüft die Anfrage. Der Betrag bleibt reserviert.|BORVAT examine la demande. Le montant reste réservé.|BORVAT must review this request. The amount stays on hold.|الطلب عند BORVAT للمراجعة والمبلغ ما زال محجوزاً.
original|Oorspronkelijke factuur|Originalrechnung|Facture initiale|Original invoice|الفاتورة الأصلية
credit|Creditnota|Gutschrift|Avoir|Credit note|إشعار دائن
missingInvoice|Maak eerst het originele testdocument.|Zuerst den ursprünglichen Testbeleg erstellen.|Créez d’abord le document test initial.|Create the original test document first.|أنشئ وثيقة الاختبار الأصلية أولاً.
invoice|Factuur|Rechnung|Facture|Invoice|فاتورة
request|Factuur aanvragen|Rechnung anfordern|Demander une facture|Request invoice|طلب فاتورة
issue|Testfactuur maken|Testrechnung erstellen|Créer une facture test|Create test invoice|إنشاء فاتورة تجريبية
issuer|Uitgever|Aussteller|Émetteur|Issuer|الجهة المصدرة
legalCompany|Juridische entiteit|Rechtsträger|Entité juridique|Legal entity|الشركة القانونية
delegated|Namens de verkoper|Im Auftrag des Verkäufers|Au nom du vendeur|On the seller’s behalf|باسم البائع
own|Zelf beheerd|Selbst verwaltet|Gérée par le vendeur|Seller managed|بإدارة التاجر
ownFile|Eigen testdocument koppelen|Eigenen Testbeleg zuordnen|Joindre le document test|Link own test document|ربط وثيقة تجريبية خاصة
ownFileHelp|Alleen het bijbehorende testbestand kan worden gebruikt.|Nur die zugehörige Testdatei ist zulässig.|Seul le fichier test correspondant est accepté.|Only the matching sample file can be used.|استخدم فقط ملف الاختبار الخاص بهالطلب.
invoiceExists|Geen openstaand factuurverzoek|Keine offene Anfrage|Pas de demande en attente|No pending invoice request|ما في طلب فاتورة مفتوح
invalidDoc|Bestand hoort niet bij deze testorder|Datei gehört nicht zur Testbestellung|Fichier non lié à cette commande test|File does not match this test order|الملف لا يخص طلب الاختبار
issued|Uitgegeven|Ausgestellt|Émises|Issued|صادرة
credits|Creditnota’s|Gutschriften|Avoirs|Credit notes|إشعارات دائنة
invoiceMode|Facturatie door BORVAT testen|Abrechnung über BORVAT testen|Simuler la facturation par BORVAT|Try BORVAT invoicing|تجربة خدمة فواتير BORVAT
consent|Toestemming vereist|Zustimmung erforderlich|Accord requis|Consent required|التفويض مطلوب
consentNote|Vrijwillig per testwinkel. Alleen een nieuw origineel op verzoek telt mee in de uitgifteweek.|Freiwillig je Testshop. Nur neu ausgestellte Originale zählen in der Ausstellungswoche.|Option par boutique test. Seul un nouvel original compte dans la semaine d’émission.|Optional per test shop. Only new originals count in the week of issue.|خيار لكل متجر تجريبي. تُحتسب الوثيقة الأصلية الجديدة فقط ضمن أسبوع إصدارها.
enable|Inschakelen|Aktivieren|Activer|Enable|تفعيل
disable|Uitschakelen|Deaktivieren|Désactiver|Disable|إيقاف
enabled|Aan|Aktiv|Activé|On|مفعّل
disabled|Uit|Aus|Désactivé|Off|متوقّف
costStudy|Raming factuurkosten|Geschätzte Rechnungskosten|Estimation des frais|Estimated issuance cost|تقدير كلفة الإصدار
noCharge|Geen kosten voor downloads, kopieën, creditnota’s en eigen documenten. Dit bedrag wordt nergens afgeschreven.|Downloads, Kopien, Gutschriften und eigene Belege sind ausgenommen. Keine Abbuchung.|Téléchargements, copies, avoirs et documents du vendeur exclus. Aucun prélèvement.|Downloads, copies, credits and own documents are excluded. Nothing is charged.|التنزيل والنسخ والإشعارات الدائنة ووثائق التاجر لا تدخل بالحساب. ما في خصم فعلي.
perWeek|Per week|Pro Woche|Par semaine|Per week|بالأسبوع
perOriginal|Per origineel|Je Original|Par original|Per original|لكل أصل
band|Schijf|Stufe|Tranche|Tier|الشريحة
estimate|Raming|Schätzung|Estimation|Estimate|تقدير
nextOriginal|Volgend origineel|Nächstes Original|Prochain original|Next original|الأصل القادم
free|Gratis|Kostenlos|Gratuit|Free|مجاني
issuedWeek|Uitgifteweek|Ausstellungswoche|Semaine d’émission|Issue week|أسبوع الإصدار
week|Week|Woche|Semaine|Week|الأسبوع
perCompany|Per bedrijf en uitgifteweek|Pro Firma und Ausstellungswoche|Par société et semaine d’émission|Per company and issue week|لكل شركة وأسبوع إصدار
settlement|Weekoverzicht|Wochenabrechnung|Décompte hebdomadaire|Weekly statement|الكشف الأسبوعي
receipts|Ontvangst door de klant|Empfang durch Kunden|Réception par le client|Buyer receipt|استلام المشتري
earnings|Opgebouwd|Gutgeschrieben|Acquis|Accrued|مستحقات مكتسبة
expected|Verwacht|Erwartet|Prévu|Expected|المتوقّع
payout|Uitbetaling|Auszahlung|Versement|Payout|الدفعة
gross|Bruto|Brutto|Brut|Gross|الإجمالي
commission|Commissie|Provision|Commission|Commission|العمولة
commissions|Commissies|Provisionen|Commissions|Commissions|العمولات
holdWhere|Hoe is de reservering verdeeld?|Wie verteilt sich der Einbehalt?|Comment la retenue est-elle répartie ?|How is the hold split?|كيف يتوزّع الحجز؟
holdAlready|De reservering is al verwerkt. We beginnen met de oudste openstaande week.|Der Einbehalt ist bereits berücksichtigt. Die älteste offene Woche zählt zuerst.|La retenue est déjà prise en compte, à partir de la semaine impayée la plus ancienne.|Already included in the estimate, starting with the oldest unpaid week.|الحجز محسوب ضمن التقدير من أقدم أسبوع بقيت فيه مستحقات.
holdUncovered|Nog niet gedekt|Noch nicht gedeckt|Part non couverte|Not yet covered|لا تغطيه المستحقات الحالية
holdPast|Afgehandelde reserveringen|Abgeschlossene Einbehalte|Retenues clôturées|Past holds|الحجوزات المنتهية
holdNone|Geen openstaande reserveringen|Keine offenen Einbehalte|Aucune retenue en cours|No active holds|لا توجد حجوزات مفتوحة
scheduledWeek|Oorspronkelijke betaaldag|Ursprünglicher Termin|Date prévue initialement|Original due date|موعد الاستحقاق الأصلي
dueAgain|Restant in de raming voor|Restbetrag in der Schätzung für|Solde inclus dans l’estimation du|Remainder in estimate for|المتبقي ضمن تقدير يوم
weeklyFile|Alle weken als CSV|Alle Wochen als CSV|Toutes les semaines en CSV|All weeks CSV|تنزيل كل الأسابيع CSV
weeklyHint|Kies een week voor de berekening. De CSV bevat alle weken in centen.|Woche für die Berechnung wählen. Die CSV enthält alle Wochen in Cent.|Sélectionnez une semaine pour voir le calcul. Le CSV reprend toutes les semaines en centimes.|Select a week to see the calculation. The CSV covers all weeks in cents.|اختر أسبوعاً لمراجعة الحساب. يشمل الملف كل الأسابيع بالسنت.
priorNet|Eerdere betalingen en netto terugbetalingen|Frühere Zahlungen und Nettoerstattungen|Versements passés et remboursements nets|Prior transfers and net refunds|تحويلات سابقة وصافي المبالغ المستردّة
holdConditions|Een reservering vervalt na 20 kalenderdagen zonder afgiftebewijs, ontvangen retour, geschil of controle.|Freigabe nach 20 Kalendertagen ohne Einlieferungsbeleg, Wareneingang, Streitfall oder laufende Prüfung.|Libération après 20 jours calendaires sans preuve de dépôt, retour reçu, litige ni vérification en cours.|Release after 20 calendar days without proof of hand-in, receipt, dispute or ongoing review.|يتحرّر الحجز بعد 20 يوماً تقويمياً إذا لم يصل المرتجع ولم يثبت التسليم للناقل، ولا يوجد نزاع أو مراجعة جارية.
heldCents|Retourreserveringen|Retourenrücklage|Retenues pour retours|Return holds|حجز المرتجعات
creditedCents|Terugbetalingen|Erstattungen|Remboursements|Refunds|المبالغ المستردّة
restoredCents|Teruggeboekte commissie|Erstattete Provision|Commission restituée|Restored commission|عمولة مسترجعة
paid|Al uitbetaald|Bereits ausgezahlt|Déjà versé|Already paid|مدفوع سابقاً
net|Netto|Netto|Net|Net|الصافي
remaining|Resterend|Verbleibend|Restant|Remaining|المتبقي
futureWeek|Latere weken|Spätere Wochen|Semaines suivantes|Later weeks|أسابيع لاحقة
deductions|Verrekend|Verrechnet|Déduit|Offsets|المحسوم
awaiting|Nog niet ontvangen|Noch nicht erhalten|Non encore reçus|Not received yet|بانتظار الاستلام
carry|Mee naar volgende week|Übertrag|Report|Carried forward|مرحّل للأسبوع القادم
needsAttention|Controle nodig|Prüfung nötig|Contrôle requis|Needs review|بحاجة لمراجعة
rule|Elke levering telt vanaf de ontvangst door de koper. De tweede woensdag na die week is de verwachte betaaldag.|Jedes Paket zählt ab Empfang durch den Käufer. Auszahlung am zweiten Mittwoch nach dieser Woche.|Chaque colis compte à partir de sa réception par le client. Versement prévu le deuxième mercredi suivant cette semaine.|Each parcel counts when received by the buyer. Payout is due on the second Wednesday after that week.|يبدأ الحساب من استلام المشتري لكل طرد. موعد الدفعة تاني أربعاء بعد نهاية أسبوع الاستلام.
feesOnly|Voorbeeld met 10% commissie. Verzend- en factuurkosten staan apart. Geen geldbeweging.|Beispiel mit 10 % Provision. Versand und Rechnungen separat. Kein Geldtransfer.|Exemple avec commission de 10 %. Envoi et facturation séparés. Aucun transfert.|Example at 10% commission. Shipping and invoicing shown separately. No money moves.|مثال بعمولة ١٠٪. الشحن والفوترة معروضين بشكل منفصل. ما في تحويل فعلي.
shipping|Verzendkosten excl. btw|Versand ohne MwSt.|Frais de port HT|Shipping ex VAT|الشحن قبل الضريبة
example|Rekenvoorbeeld|Rechenbeispiel|Exemple de calcul|Worked example|مثال حسابي
beforeTicket|Voor de melding|Vor der Meldung|Avant la demande|Before opening|قبل فتح التذكرة
oldTicket|Retour van eerdere verkoop|Retoure aus früherem Verkauf|Retour d’une vente antérieure|Return from a past sale|مرتجع من بيع أقدم
exampleHint|Ontvangen op 6 december. Uitbetaling op 16 december. Een eerdere, al betaalde verkoop krijgt op 13 december een retourmelding.|Empfang am 6. Dezember, Auszahlung am 16. Dezember. Am 13. Dezember wird eine Retoure zu einem bezahlten Verkauf gemeldet.|Réception le 6 décembre, versement le 16. Le 13 décembre, un retour porte sur une vente déjà réglée.|Received on 6 December, due on 16 December. A return opens on 13 December for a previously paid sale.|الاستلام ٦ ديسمبر والدفعة ١٦ ديسمبر. انفتحت تذكرة يوم ١٣ ديسمبر لطلب أقدم قبض التاجر حقّه من قبل.
day|Dag|Tag|Jour|Day|يوم
simulation|Simulatie|Simulation|Simulation|Simulation|محاكاة
taxReport|Gegevensoverzicht DAC7|Datenübersicht DAC7|Données DAC7|DAC7 data overview|بيانات DAC7
taxNote|Oefenoverzicht zonder fiscale aangifte. Bedragen en identificatie vereisen aparte verificatie.|Übersicht ohne Meldung. Beträge und Identität separat prüfen.|Aucune déclaration. Identité et montants à vérifier séparément.|No filing. Amounts and identity require a separate check.|كشف تجريبي بدون إقرار ضريبي. الهوية والمبالغ بحاجة لتحقّق مستقل.
sampleDoc|Voorbeeld zonder fiscale waarde|Muster ohne steuerliche Gültigkeit|Exemple sans valeur fiscale|Sample with no tax validity|نموذج بلا قيمة ضريبية
brief|Vraag van BORVAT|Anfrage von BORVAT|Demande de BORVAT|BORVAT request|طلب من BORVAT
waitingSeller|Antwoord nodig|Antwort nötig|Réponse attendue|Awaiting your reply|بانتظار ردّك
waitingPlatform|Bij BORVAT|Bei BORVAT|Chez BORVAT|With BORVAT|عند المنصة
message|Bericht|Nachricht|Message|Message|الرسالة
reply|Antwoord aan BORVAT|Antwort an BORVAT|Répondre à BORVAT|Reply to BORVAT|ردّ للمنصة
ask|Vraag aan BORVAT|BORVAT kontaktieren|Contacter BORVAT|Ask BORVAT|مراسلة المنصة
topic|Onderwerp|Thema|Sujet|Topic|الموضوع
delivery|Bezorging|Lieferung|Livraison|Delivery|التوصيل
billing|Facturatie|Abrechnung|Facturation|Billing|الفوترة
contactBlocked|Schrijf 10 tot 750 tekens zonder contactgegevens of links.|10 bis 750 Zeichen ohne Kontaktdaten oder Links.|Entre 10 et 750 caractères, sans coordonnées ni liens.|Use 10–750 characters. Leave out links and contact details.|اكتب بين ١٠ و٧٥٠ حرف بدون روابط أو معلومات تواصل.
messageHelp|BORVAT beantwoordt eerst de klant. Je ziet alleen een aparte vraag van het platform. Je antwoord gaat naar BORVAT.|BORVAT betreut Kunden zuerst. Du siehst nur eine separate Anfrage und antwortest an BORVAT.|BORVAT traite d’abord la demande du client. Seule une question distincte vous est adressée. Votre réponse va à BORVAT.|BORVAT assists buyers first. You see a separate request from the platform and reply to BORVAT.|المنصة بتساعد المشتري أولاً. بيوصلك طلب منفصل من BORVAT وبيوصل ردك للمنصة.
saveReply|Testantwoord opslaan|Testantwort speichern|Enregistrer la réponse test|Save test reply|حفظ الرد التجريبي
useTemplate|Sjabloon gebruiken|Vorlage verwenden|Utiliser le modèle|Use template|استخدم القالب
brief_delivery|Controleer de laatste scan van dit pakket.|Bitte die letzte Paketmeldung prüfen.|Veuillez vérifier le dernier scan du colis.|Please check the latest parcel scan.|تحقّق من آخر مسح للطرد.
brief_wrongItem|Controleer welke variant is ingepakt.|Bitte die verpackte Variante prüfen.|Quelle variante a été emballée ?|Which variant was packed?|تأكّد من النوع اللي تم تغليفه.
brief_damage|Hoe was het product beschermd?|Wie war das Produkt geschützt?|Comment l’article a-t-il été protégé ?|How was the product protected?|كيف تمّت حماية المنتج؟
brief_other|Controleer of de handleiding is meegeleverd.|Lag die Anleitung bei?|La notice a-t-elle été jointe ?|Was the manual included?|تأكّد من وجود دليل الاستخدام.
replyTemplate|We controleren de gegevens van de zending en melden de uitkomst bij BORVAT.|Wir prüfen die Versanddaten und melden das Ergebnis an BORVAT.|Nous vérifions les informations du colis et reviendrons vers BORVAT.|We will check the shipment details and report back to BORVAT.|رح نراجع تفاصيل الشحنة ونرجع بالنتيجة للمنصة.
askTemplate|Willen jullie de verwerking van deze zending controleren?|Bitte den Status dieser Sendung prüfen.|Pouvez-vous vérifier le traitement de cet envoi ?|Please check the processing status of this shipment.|يرجى مراجعة حالة معالجة هالشحنة.
company|Bedrijf|Unternehmen|Entreprise|Company|الشركة
contact|Servicekanaal|Servicekanal|Service client|Service channel|قناة خدمة العملاء
logo|Winkellogo|Shoplogo|Logo de la boutique|Shop logo|شعار المتجر
bank|Uitbetalingsprofiel|Auszahlungsprofil|Profil de versement|Payout profile|ملف التحويلات
tax|Belastinggegevens|Steuerangaben|Données fiscales|Tax information|المعلومات الضريبية
returnsAddress|Retouradres|Retourenadresse|Adresse de retour|Return address|عنوان المرتجعات
remainingSteps|Nog aan te vullen|Noch zu ergänzen|Éléments manquants|Complete missing details|إكمال الناقص
completion|Volledigheid|Vollständigkeit|Progression|Profile completion|اكتمال البيانات
fixtures|Testgegevens|Testdaten|Données fictives|Sample data|بيانات تجريبية
submit|Naar testcontrole|Zur Testprüfung|Soumettre au contrôle test|Send for test review|إرسال لمراجعة تجريبية
submitNote|Alleen een oefening. Een volledig profiel geeft geen verkooprechten.|Nur eine Übung. Ein vollständiges Profil gewährt keine Verkaufsrechte.|Exercice uniquement. Un profil complet ne donne aucun droit de vente.|Practice only. A complete profile grants no selling rights.|تجربة فقط. اكتمال الملف ما بيعطي صلاحية للبيع.
verified|Ingevuld|Ausgefüllt|Renseigné|Completed|تمت التعبئة
required|Verplicht|Erforderlich|Requis|Required|مطلوب
propose|Concept maken|Entwurf erstellen|Créer un brouillon|Create draft|إنشاء مسودة
promotion|Actieprijs|Aktionspreis|Prix promotionnel|Promo price|سعر العرض
proposal|Actievoorstel|Aktionsentwurf|Projet de promotion|Promotion draft|مسودة العرض
ad|Dagbudget|Tagesbudget|Budget quotidien|Daily budget|ميزانية يومية
adNote|Gesponsorde posities staan apart. Een budget verandert de gewone rangschikking niet.|Werbeplätze bleiben getrennt. Budgets ändern die organische Reihenfolge nicht.|Les placements sponsorisés sont séparés. Le budget ne change pas le classement naturel.|Paid placements are separate. A budget leaves organic ranking unchanged.|الظهور المموّل منفصل. الميزانية ما بتغيّر ترتيب العروض العادي.
promoNote|Alleen een prijsvoorstel. Voor publicatie moeten onder meer de prijsgeschiedenis en de marge worden gecontroleerd.|Nur ein Entwurf. Vor Veröffentlichung Preisverlauf und Marge prüfen.|Projet uniquement. L’historique des prix et la marge restent à vérifier.|Draft only. Check price history and margin before publication.|اقتراح فقط. النشر بحاجة لمراجعة سجل الأسعار والهامش.
margin|Verschil|Differenz|Différence|Difference|الفرق
campaigns|Concepten|Entwürfe|Brouillons|Drafts|المسودات
coverage|Assortiment|Sortiment|Assortiment|Assortment|التشكيلة
keywords|Zoekwoorden|Suchbegriffe|Recherches|Search terms|كلمات البحث
opportunities|Kansen|Chancen|Opportunités|Opportunities|الفرص
brand|Merk|Marke|Marque|Brand|العلامة
reports|Rapporten|Berichte|Rapports|Reports|التقارير
noData|Geen geverifieerde gegevens voor deze weergave.|Keine verifizierten Daten für diese Ansicht.|Aucune donnée vérifiée pour cette vue.|No verified data for this view.|لا توجد بيانات موثّقة لهالعرض.
noEffect|Alleen een lokale simulatie. Geen uitnodiging of wijziging van toegangsrechten.|Nur lokale Simulation. Keine Einladung oder Rechteänderung.|Simulation locale. Aucun envoi ni changement d’accès.|Local simulation only. No invitations or changes to permissions.|محاكاة محلية فقط. ما في دعوات أو تغيير صلاحيات حقيقية.
teamRole|Rol|Rolle|Rôle|Role|الدور
members|Teamleden|Mitglieder|Membres|Members|الأعضاء
activity|Activiteiten|Aktivitäten|Activité|Activity|سجل النشاط
roleCatalog|Productbeheer|Produktpflege|Catalogue|Product manager|مسؤول المنتجات
roleShipping|Magazijn|Lager|Entrepôt|Warehouse|مسؤول المستودع
roleReports|Rapportage|Berichte|Rapports|Reports|مسؤول التقارير
autoprint|Documenten na aanmaken tonen|Belege nach Erstellung anzeigen|Afficher les documents créés|Show documents after creation|عرض الوثيقة بعد إنشائها
compact|Compacte tabellen|Kompakte Tabellen|Tableaux compacts|Compact tables|جداول مدمجة
warnings|Voorraadmeldingen|Bestandswarnungen|Alertes de stock|Stock alerts|تنبيهات المخزون
preferences|Werkvoorkeuren|Arbeitsweise|Préférences|Preferences|تفضيلات العمل
alerts|Meldingen|Benachrichtigungen|Notifications|Notifications|الإشعارات
licenses|Bronnen en licenties|Quellen und Lizenzen|Sources et licences|Sources and licenses|المصادر والتراخيص
serviceLevel|Servicekwaliteit|Servicequalität|Qualité de service|Service quality|جودة الخدمة
strikes|Waarschuwingen|Verwarnungen|Avertissements|Warnings|الإنذارات
policy|Beleidspunten|Richtlinienpunkte|Points de conformité|Policy points|نقاط السياسة
badges|Winkelstatus|Shopstatus|Statut de la boutique|Shop status|حالة المتجر
rewardsNote|Geen automatisch voordeel of keurmerk. Alleen gecontroleerde voorwaarden kunnen aanspraak geven.|Keine automatische Vergünstigung oder Auszeichnung. Voraussetzungen müssen geprüft sein.|Aucun avantage ou badge automatique. Les critères doivent être vérifiés.|No automatic perks or badges. Eligibility needs independent evidence.|المزايا والشارات تحتاج أدلة مستقلة قبل منحها.
payable|Beschikbaar|Verfügbar|Disponible|Available|المتاح
timer|Resterende tijd|Restzeit|Temps restant|Time left|الوقت الباقي
timeline|Tijdlijn|Verlauf|Historique|Timeline|التسلسل الزمني
recovery|Herstel|Wiederherstellung|Récupération|Recovery|استعادة
active|Actief|Aktiv|Actif|Active|نشط
resetDone|Nieuwe testsessie gestart|Neue Testsitzung gestartet|Nouvelle session de test|Fresh session started|بدأت جلسة تجريبية جديدة
confirm|Bevestigen|Bestätigen|Confirmer|Confirm|تأكيد
waiting|In afwachting|Ausstehend|En attente|Pending|بانتظار
askFirst|Eerst controleren|Zuerst prüfen|À vérifier d’abord|Review first|تحقّق أولاً
downloadStock|Voorraadbestand|Bestandsdatei|Fichier de stock|Stock file|ملف المخزون
languageNote|De taal verandert niets aan prijzen of de testwinkel.|Die Sprache ändert weder Preise noch Testshop.|La langue ne change ni les prix ni la boutique test.|Changing language keeps prices and the selected shop.|تغيير اللغة ما بيغيّر الأسعار ولا المتجر المختار.
`;

const dictionary = new Map();
for (const row of labels.trim().split("\n")) {
  const [key, ...entries] = row.split("|");
  if (
    dictionary.has(key) ||
    !key ||
    entries.length !== Object.keys(languages).length ||
    entries.some((v) => !v.trim())
  )
    throw Error("Invalid translation: " + key);
  dictionary.set(key, entries);
}
export function translator(language) {
  const index = Object.keys(languages).indexOf(language);
  if (index < 0) throw Error("Unsupported locale");
  return (key) => {
    if (!dictionary.has(key)) throw Error("Missing seller label: " + key);
    return dictionary.get(key)[index];
  };
}
export const sections = Object.freeze({
  daily: ["home", "orders", "returns", "support", "invoices"],
  growth: ["products", "promos", "ads", "analytics", "perf", "rewards"],
  account: ["register", "finance", "team", "settings"],
});
export const pages = Object.freeze(Object.values(sections).flat());

// The offline guide may select a starting view only. It never supplies
// workflow input, an account identity, financial parameters, or a redirect.
export function guideEntry(hash) {
  const match =
    /^#demo\/(nl|de|fr|en|ar)\/(home|orders|products|returns|finance)$/.exec(
      hash,
    );
  return match ? { lang: match[1], page: match[2] } : null;
}
