import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowRight,
  PlayCircle,
  LayoutGrid,
  BookOpen,
  Headphones,
  Blocks,
  House,
  Shirt,
  Dumbbell,
  Sparkles,
  Gamepad2,
  CookingPot,
  Flower,
  Lightbulb,
  Package,
} from "lucide-react";
import { FreshProducts, RetryCatalogue } from "@/components/catalogue-browse";
import { useCategories } from "@/hooks/use-public-catalogue";
import { IsolatedBuyerApplication } from "../components/commercial/application-provider";
import { CONNECTED_TEST_COMMERCE, ISOLATED_COMMERCE } from "../lib/commercial/runtime-mode";
import { categoryImage } from "@/lib/category-images";

// Approved BORVAT signature scene; historical hero.jpg was not recovered.
const heroImage = "/demo/signature/weekend.webp";

export const Route = createFileRoute("/")({
  head: () => ({
    links:
      ISOLATED_COMMERCE && !CONNECTED_TEST_COMMERCE
        ? [
            {
              rel: "preload",
              as: "image",
              href: "/demo/signature/gifts.webp",
              fetchpriority: "high",
            },
          ]
        : [],
    meta: ISOLATED_COMMERCE
      ? [{ title: "BORVAT · Marketplace" }]
      : [
          { title: "BORVAT · Ontdek en vergelijk artikelen" },
          {
            name: "description",
            content:
              "Bekijk het assortiment van BORVAT en vergelijk artikelen op prijs, verkoper en kenmerken.",
          },
          { property: "og:title", content: "BORVAT · Ontdek en vergelijk artikelen" },
          {
            property: "og:description",
            content: "Vind artikelen op naam, prijs en voorraad. Vergelijk je keuzes op BORVAT.",
          },
          { property: "og:type", content: "website" },
          { name: "twitter:card", content: "summary_large_image" },
        ],
  }),
  component: Home,
});

function Home() {
  return ISOLATED_COMMERCE ? <IsolatedBuyerApplication /> : <LegacyHome />;
}

const symbols = {
  boeken: [BookOpen, "bg-[#e4e6ff]"],
  elektronica: [Headphones, "bg-[#cdeafc]"],
  speelgoed: [Blocks, "bg-[#fee1cf]"],
  wonen: [House, "bg-[#d5efe6]"],
  mode: [Shirt, "bg-[#fbe1ed]"],
  sport: [Dumbbell, "bg-[#ffedb9]"],
  beauty: [Sparkles, "bg-[#fbe1ed]"],
  games: [Gamepad2, "bg-[#e4e6ff]"],
  tuin: [Flower, "bg-[#d5efe6]"],
  verlichting: [Lightbulb, "bg-[#ffedb9]"],
  textiel: [Shirt, "bg-[#fbe1ed]"],
  koken: [CookingPot, "bg-[#fee1cf]"],
  opbergen: [Package, "bg-[#cdeafc]"],
} as const;
function CategorySymbol({ slug }: { slug: string }) {
  const [Icon, background] = Object.hasOwn(symbols, slug)
    ? symbols[slug as keyof typeof symbols]
    : [LayoutGrid, "bg-accent"];
  return (
    <div
      aria-hidden
      className={`relative flex size-full items-center justify-center ${background}`}
    >
      <span className="absolute top-[15%] right-[22%] size-[10%] rotate-45 rounded-tl-[70%] rounded-br-[70%] bg-white" />
      <Icon
        strokeWidth={1.6}
        className="h-[49%] w-[56%] -rotate-6 fill-white text-[#12357f] drop-shadow-sm motion-safe:transition-transform motion-safe:group-hover:rotate-0"
      />
    </div>
  );
}
function LegacyHome() {
  const cats = useCategories();
  // Use a consistent illustrated set when the department has no dedicated
  // local scene. A suitcase photo says little about books or clothing.
  const highlights = cats.data?.slice(0, 6) ?? [];
  const scenes = highlights.every((c) => !!categoryImage(c.slug));
  return (
    <div className="mx-auto max-w-7xl space-y-7 px-3 py-4 sm:space-y-9 sm:py-6">
      <section
        aria-labelledby="marketplace-home"
        className="grid overflow-hidden rounded-[1.4rem] bg-[#103384] text-white sm:grid-cols-[1.12fr_1fr] lg:grid-cols-[1fr_1.2fr]"
      >
        <div className="relative flex min-w-0 flex-col justify-center gap-4 p-5 sm:gap-5 sm:p-8 lg:px-11 lg:py-10">
          <div className="flex items-center gap-2 text-sm font-bold text-[#ffeba5]">
            <svg viewBox="0 0 32 32" width={24} height={24} fill="currentColor" aria-hidden>
              <path d="M16 0q1 14 16 16Q17 18 16 32 14 18 0 16 14 14 16 0" />
            </svg>
            Ontdek BORVAT
          </div>
          <h1
            id="marketplace-home"
            className="max-w-[13em] text-balance text-4xl font-extrabold leading-[1.04] tracking-tight lg:text-[3.55rem]"
          >
            Vergelijk vóór je kiest.
          </h1>
          <p className="max-w-[26rem] text-pretty leading-relaxed text-blue-50 sm:text-lg">
            Kies tot drie artikelen en bekijk de prijzen, verkopers en kenmerken naast elkaar.
          </p>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
            <Link
              to="/search"
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-[#ffe79d] px-5 py-2 text-sm font-extrabold text-[#102858] transition hover:bg-[#fff1c4]"
            >
              Bekijk het assortiment <ArrowRight aria-hidden size={18} />
            </Link>
            <Link
              to="/reels"
              className="inline-flex min-h-11 items-center gap-2 text-sm font-bold underline underline-offset-4"
            >
              <PlayCircle aria-hidden size={20} />
              Bekijk Reels
            </Link>
          </div>
        </div>
        <div className="relative min-h-0 overflow-hidden max-sm:aspect-[2.4]">
          <img
            src={heroImage}
            fetchPriority="high"
            alt=""
            className="absolute inset-0 size-full object-cover object-[72%_56%]"
          />
        </div>
      </section>
      {cats.isPending ? (
        <p role="status">Categorieën laden…</p>
      ) : cats.isError ? (
        <RetryCatalogue what="Categorieën" retry={() => void cats.refetch()} />
      ) : (
        !!cats.data.length && (
          <section aria-labelledby="home-categories">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-x-3">
              <h2
                className="text-xl font-extrabold tracking-tight sm:text-2xl"
                id="home-categories"
              >
                Winkel per categorie
              </h2>
              <Link
                className="inline-flex min-h-11 items-center gap-2 text-sm font-bold text-brand underline underline-offset-4"
                to="/search"
              >
                Alle categorieën <ArrowRight size={16} aria-hidden />
              </Link>
            </div>
            <div className="grid grid-cols-3 gap-x-2 gap-y-4 sm:grid-cols-6 sm:gap-4">
              {highlights.map((c) => {
                const image = scenes ? categoryImage(c.slug) : null;
                return (
                  <Link
                    key={c.id}
                    to="/c/$slug"
                    params={{ slug: c.slug }}
                    className="group min-w-0 rounded-2xl text-center text-sm font-bold hover:underline sm:text-base"
                  >
                    <div className="mb-2 flex aspect-square items-center justify-center overflow-hidden rounded-2xl bg-accent text-brand lg:aspect-[1.4]">
                      {image ? (
                        <img
                          className="size-full object-cover motion-safe:transition-transform motion-safe:group-hover:scale-105"
                          alt=""
                          src={image}
                        />
                      ) : (
                        <CategorySymbol slug={c.slug} />
                      )}
                    </div>
                    <span className="block [overflow-wrap:anywhere]">{c.name}</span>
                  </Link>
                );
              })}
            </div>
          </section>
        )
      )}
      <FreshProducts />
    </div>
  );
}
