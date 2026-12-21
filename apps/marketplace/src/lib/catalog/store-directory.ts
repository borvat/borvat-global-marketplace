import { labels } from "./store-market";
// Dutch, German, French, English and optional Arabic.
export const directoryLabels = labels({
  name: ["Categorieën", "Kategorien", "Catégories", "Categories", "الأقسام"],
  search: [
    "Categorie zoeken",
    "Kategorie suchen",
    "Rechercher une catégorie",
    "Find a category",
    "البحث عن قسم",
  ],
  reset: ["Wissen", "Löschen", "Effacer", "Clear", "مسح"],
  close: ["Sluiten", "Schließen", "Fermer", "Close", "إغلاق"],
  loading: [
    "Categorieën laden…",
    "Kategorien werden geladen…",
    "Chargement des catégories…",
    "Loading categories…",
    "جارٍ تحميل الأقسام…",
  ],
  error: [
    "Categorieën konden niet worden geladen.",
    "Kategorien konnten nicht geladen werden.",
    "Impossible de charger les catégories.",
    "Couldn’t load categories.",
    "تعذّر تحميل الأقسام.",
  ],
  retry: ["Opnieuw proberen", "Erneut versuchen", "Réessayer", "Try again", "إعادة المحاولة"],
  empty: [
    "Geen categorieën beschikbaar.",
    "Keine Kategorien verfügbar.",
    "Aucune catégorie disponible.",
    "No categories available.",
    "لا توجد أقسام متاحة.",
  ],
  none: [
    "Geen categorie gevonden. Probeer een ander woord.",
    "Keine Kategorie gefunden. Versuche ein anderes Wort.",
    "Aucune catégorie trouvée. Essayez un autre mot.",
    "No category found. Try a different word.",
    "لم نعثر على قسم مطابق. جرّب كلمة أخرى.",
  ],
  previous: ["Vorige", "Zurück", "Précédente", "Previous", "السابق"],
  next: ["Volgende", "Weiter", "Suivante", "Next", "التالي"],
  list: [
    "Categoriepagina’s",
    "Kategorieseiten",
    "Pages des catégories",
    "Category pages",
    "صفحات الأقسام",
  ],
  open: [
    "Alle categorieën",
    "Alle Kategorien",
    "Toutes les catégories",
    "All categories",
    "كل الأقسام",
  ],
});
