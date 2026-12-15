/** Synthetic general marketplace range. IDs map to the rows of the local 4 × 4 product sheet. */
import type { CollectionKey } from "./catalog-locale";
export const assortment = [
  {
    id: "prd_015",
    title: "Draadloze koptelefoon, lavendel",
    category: "Elektronica",
    priceCents: 6995,
    stockAvailable: 18,
    deliveryPromise: "Voorbeeld: 2-4 werkdagen",
  },
  {
    id: "prd_016",
    title: "Smartphone 128 GB, nachtblauw",
    category: "Elektronica",
    priceCents: 39900,
    stockAvailable: 7,
    deliveryPromise: "Voorbeeld: 2-4 werkdagen",
  },
  {
    id: "prd_017",
    title: "Draagbare bluetoothspeaker, koraal",
    category: "Elektronica",
    priceCents: 3495,
    stockAvailable: 11,
    deliveryPromise: "Voorbeeld: 2-4 werkdagen",
  },
  {
    id: "prd_018",
    title: "Instant camera, ijsblauw",
    category: "Elektronica",
    priceCents: 8900,
    stockAvailable: 3,
    deliveryPromise: "Voorbeeld: 2-4 werkdagen",
  },
  {
    id: "prd_019",
    title: "Bloemige eau de parfum, 50 ml",
    category: "Beauty",
    priceCents: 4295,
    stockAvailable: 22,
    deliveryPromise: "Voorbeeld: 2-4 werkdagen",
  },
  {
    id: "prd_020",
    title: "Haardroger 1800 W, donkerblauw",
    category: "Beauty",
    priceCents: 5995,
    stockAvailable: 5,
    deliveryPromise: "Voorbeeld: 2-4 werkdagen",
  },
  {
    id: "prd_021",
    title: "Houten stapelregenboog, 7 delen",
    category: "Speelgoed",
    priceCents: 2295,
    stockAvailable: 19,
    deliveryPromise: "Voorbeeld: 2-4 werkdagen",
  },
  {
    id: "prd_022",
    title: "Gele speelgoedkiepwagen, 22 cm",
    category: "Speelgoed",
    priceCents: 1795,
    stockAvailable: 8,
    deliveryPromise: "Voorbeeld: 2-4 werkdagen",
  },
  {
    id: "prd_023",
    title: "Hardloopschoenen, wit en koraal",
    category: "Sport",
    priceCents: 8495,
    stockAvailable: 6,
    deliveryPromise: "Voorbeeld: 2-4 werkdagen",
  },
  {
    id: "prd_024",
    title: "Yogamat met draagriem, groen",
    category: "Sport",
    priceCents: 2495,
    stockAvailable: 14,
    deliveryPromise: "Voorbeeld: 2-4 werkdagen",
  },
  {
    id: "prd_025",
    title: "Thermosfles 500 ml, lila",
    category: "Sport",
    priceCents: 1995,
    stockAvailable: 21,
    deliveryPromise: "Voorbeeld: 2-4 werkdagen",
  },
  {
    id: "prd_026",
    title: "Rugzak 20 liter, okergeel",
    category: "Reizen",
    priceCents: 3295,
    stockAvailable: 8,
    deliveryPromise: "Voorbeeld: 2-4 werkdagen",
  },
  {
    id: "prd_027",
    title: "Handbagagekoffer 55 cm, saliegroen",
    category: "Reizen",
    priceCents: 7900,
    stockAvailable: 10,
    deliveryPromise: "Voorbeeld: 2-4 werkdagen",
  },
  {
    id: "prd_028",
    title: "Compacte espressomachine, crème",
    category: "Huishouden",
    priceCents: 15900,
    stockAvailable: 4,
    deliveryPromise: "Voorbeeld: 2-4 werkdagen",
  },
  {
    id: "prd_029",
    title: "Heteluchtfriteuse 4 liter, zwart",
    category: "Huishouden",
    priceCents: 7995,
    stockAvailable: 9,
    deliveryPromise: "Voorbeeld: 2-4 werkdagen",
  },
  {
    id: "prd_030",
    title: "Retro waterkoker 1,7 liter, rood",
    category: "Huishouden",
    priceCents: 3900,
    stockAvailable: 15,
    deliveryPromise: "Voorbeeld: 2-4 werkdagen",
  },
] satisfies {
  id: string;
  category: CollectionKey;
  title: string;
  priceCents: number;
  stockAvailable: number;
  deliveryPromise: string;
}[];
