/** Internal test-only product insert. A review build carries no supplier or certification claim. */
export function demoProduct(productId) {
  return {
    productId,
    model: "TEST-" + productId.toUpperCase().replace(/_/g, "-"),
    restricted: false,
    manufacturer: {
      name: "Example Studio · TEST",
      address: "Teststraat 1, 1234 AB Teststad, NL",
      email: "studio@example.test",
    },
    responsible: {
      name: "Example EU · TEST",
      address: "Testplein 2, 1000 Teststad, BE",
      email: "eu@example.test",
    },
    instruction: {
      nl: "Testartikel. Dit voorbeeld heeft geen fysieke uitvoering of gebruiksaanwijzing.",
      de: "Testartikel. Für dieses Beispiel gibt es weder ein physisches Produkt noch eine Gebrauchsanleitung.",
      fr: "Article de démonstration. Cet exemple ne correspond à aucun produit physique et ne comprend pas de mode d’emploi.",
      en: "Demonstration item. This example has no physical product or instructions for use.",
      ar: "منتج تجريبي للعرض فقط. لا توجد سلعة فعلية أو تعليمات استخدام لهذا المثال.",
    },
  };
}
