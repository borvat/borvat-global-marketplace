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

const seedProducts: { title: string; imageUrl: string }[] = [
  { title: "Borvat Smart Hub Gen 2", imageUrl: "/images/products/smart-hub.jpg" },
  { title: "Borvat Robotstofzuiger V5", imageUrl: "/images/products/robot-vacuum.jpg" },
  { title: "Borvat Luchtreiniger PureAir", imageUrl: "/images/products/air-purifier.jpg" },
  { title: "Borvat Smartwatch FitPro", imageUrl: "/images/products/smartwatch.jpg" },
  { title: "Borvat Draadloze Oordjes AirBuds", imageUrl: "/images/products/earbuds.jpg" },
  { title: "Borvat Opvouwbare E-bike", imageUrl: "/images/products/e-bike.jpg" },
  { title: "Borvat Game Controller Pro", imageUrl: "/images/products/game-controller.jpg" },
  { title: "Borvat Projector Mini 1080p", imageUrl: "/images/products/projector.jpg" },
  { title: "Borvat Draadloze Sneloplader 15W", imageUrl: "/images/products/wireless-charger.jpg" },
  { title: "Borvat Draagbare Espressomaker", imageUrl: "/images/products/espresso-maker.jpg" },
  { title: "Borvat Fitness Tracker Band", imageUrl: "/images/products/fitness-tracker.jpg" },
  { title: "Borvat Gaming Headset RGB", imageUrl: "/images/products/gaming-headset.jpg" },
  { title: "Borvat Huidanalyse Camera", imageUrl: "/images/products/skin-camera.jpg" },
  { title: "Borvat Indoor Cam 360°", imageUrl: "/images/products/indoor-cam.jpg" },
  { title: "Borvat IPL Ontharingsapparaat", imageUrl: "/images/products/ipl-device.jpg" },
  { title: "Borvat Led-strip 5m RGBIC", imageUrl: "/images/products/led-strip.jpg" },
  { title: "Borvat Programmeerbare Robot Dinobot", imageUrl: "/images/products/robot-dino.jpg" },
  { title: "Borvat RC Drone Mini", imageUrl: "/images/products/drone.jpg" },
  { title: "Borvat Slimme Deurslot", imageUrl: "/images/products/smart-lock.jpg" },
  { title: "Borvat Slimme Knuffelbeer", imageUrl: "/images/products/smart-teddy.jpg" },
  { title: "Borvat Slimme Rookmelder (2-pack)", imageUrl: "/images/products/smoke-detector.jpg" },
  { title: "Borvat Slimme Springtouw", imageUrl: "/images/products/smart-jumprope.jpg" },
  { title: "Borvat Slimme Waterkoker", imageUrl: "/images/products/smart-kettle.jpg" },
  { title: "Borvat Slimme Weegschaal", imageUrl: "/images/products/smart-scale.jpg" },
  { title: "Borvat Smart Deurbel Pro", imageUrl: "/images/products/doorbell.jpg" },
  { title: "Borvat Smart Koelbox 20L", imageUrl: "/images/products/cooler-box.jpg" },
  { title: "Borvat Smart Ring", imageUrl: "/images/products/smart-ring.jpg" },
  { title: "Borvat Smart Stekker 4-pack", imageUrl: "/images/products/smart-plug.jpg" },
  { title: "Borvat Smart Tandenborstel", imageUrl: "/images/products/smart-toothbrush.jpg" },
  { title: "Borvat Smart Thermostaat", imageUrl: "/images/products/thermostat.jpg" },
  { title: "Borvat Sous-Vide Stick", imageUrl: "/images/products/sous-vide.jpg" },
  { title: "Borvat STEM Bouwset 250-delig", imageUrl: "/images/products/stem-kit.jpg" },
  { title: "Borvat Streaming Stick 4K", imageUrl: "/images/products/streaming-stick.jpg" },
  { title: "Borvat UV-Sensor Armband", imageUrl: "/images/products/uv-band.jpg" },
  { title: "Borvat WiFi Mesh Router (3-pack)", imageUrl: "/images/products/mesh-router.jpg" },
  {
    title: "Codeer je Eigen Robot — Voor kids",
    imageUrl: "/images/products/book-coding-robot.jpg",
  },
  { title: "Duurzaam Thuis in 30 Dagen", imageUrl: "/images/products/book-sustainable-home.jpg" },
  {
    title: "Smart Living Handboek — Borvat Editie",
    imageUrl: "/images/products/book-smart-living.jpg",
  },
];

async function main() {
  let updated = 0;
  for (const { title, imageUrl } of seedProducts) {
    const { error } = await supabaseAdmin
      .from("products")
      .update({ image_url: null })
      .eq("title", title)
      .eq("image_url", imageUrl);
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
