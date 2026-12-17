import { createClient } from "@supabase/supabase-js";

/**
 * Historical seed product photos under /images/products were not recovered.
 * Clear those references so the UI shows its explicit placeholder instead of
 * a broken or incorrect product image. Assign approved, item-specific media
 * through the seller/product flow when it exists.
 */
const SUPABASE_URL = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error("Missing env");
  process.exit(1);
}

const supabaseAdmin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
  auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
});

const seedTitles = [
  "Borvat Smart Hub Gen 2",
  "Borvat Robotstofzuiger V5",
  "Borvat Luchtreiniger PureAir",
  "Borvat Smartwatch FitPro",
  "Borvat Draadloze Oordjes AirBuds",
  "Borvat Opvouwbare E-bike",
  "Borvat Game Controller Pro",
  "Borvat Projector Mini 1080p",
  "Borvat Draadloze Sneloplader 15W",
  "Borvat Draagbare Espressomaker",
  "Borvat Fitness Tracker Band",
  "Borvat Gaming Headset RGB",
  "Borvat Huidanalyse Camera",
  "Borvat Indoor Cam 360°",
  "Borvat IPL Ontharingsapparaat",
  "Borvat Led-strip 5m RGBIC",
  "Borvat Programmeerbare Robot Dinobot",
  "Borvat RC Drone Mini",
  "Borvat Slimme Deurslot",
  "Borvat Slimme Knuffelbeer",
  "Borvat Slimme Rookmelder (2-pack)",
  "Borvat Slimme Springtouw",
  "Borvat Slimme Waterkoker",
  "Borvat Slimme Weegschaal",
  "Borvat Smart Deurbel Pro",
  "Borvat Smart Koelbox 20L",
  "Borvat Smart Ring",
  "Borvat Smart Stekker 4-pack",
  "Borvat Smart Tandenborstel",
  "Borvat Smart Thermostaat",
  "Borvat Sous-Vide Stick",
  "Borvat STEM Bouwset 250-delig",
  "Borvat Streaming Stick 4K",
  "Borvat UV-Sensor Armband",
  "Borvat WiFi Mesh Router (3-pack)",
  "Codeer je Eigen Robot — Voor kids",
  "Duurzaam Thuis in 30 Dagen",
  "Smart Living Handboek — Borvat Editie",
];

async function main() {
  let updated = 0;
  for (const title of seedTitles) {
    const { error } = await supabaseAdmin
      .from("products")
      .update({ image_url: null })
      .ilike("title", title)
      .like("image_url", "/images/products/%");
    if (error) {
      console.error("Clear failed", title, error.message);
    } else {
      updated++;
    }
  }
  console.log(`Cleared missing seed image references for ${updated} products`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
