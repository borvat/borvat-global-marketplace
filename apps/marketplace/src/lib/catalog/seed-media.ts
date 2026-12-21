// Missing local files from the original catalogue. A new approved photo on
// another path must remain visible, even when it uses one of these basenames.
// Verified against the recovery manifest by scripts/assign-product-images.ts.
export const missingSeedNames = Object.freeze([
  "air-purifier.jpg",
  "book-coding-robot.jpg",
  "book-smart-living.jpg",
  "book-sustainable-home.jpg",
  "cooler-box.jpg",
  "doorbell.jpg",
  "drone.jpg",
  "e-bike.jpg",
  "earbuds.jpg",
  "espresso-maker.jpg",
  "fitness-tracker.jpg",
  "game-controller.jpg",
  "gaming-headset.jpg",
  "indoor-cam.jpg",
  "ipl-device.jpg",
  "led-strip.jpg",
  "mesh-router.jpg",
  "projector.jpg",
  "robot-dino.jpg",
  "robot-vacuum.jpg",
  "skin-camera.jpg",
  "smart-hub.jpg",
  "smart-jumprope.jpg",
  "smart-kettle.jpg",
  "smart-lock.jpg",
  "smart-plug.jpg",
  "smart-ring.jpg",
  "smart-scale.jpg",
  "smart-teddy.jpg",
  "smart-toothbrush.jpg",
  "smartwatch.jpg",
  "smoke-detector.jpg",
  "sous-vide.jpg",
  "stem-kit.jpg",
  "streaming-stick.jpg",
  "thermostat.jpg",
  "uv-band.jpg",
  "wireless-charger.jpg",
]);
const unavailable = new Set(missingSeedNames);
export function missingSeedPhoto(pathname: string) {
  const match = /^\/images\/products\/([\w-]+\.jpg)$/iu.exec(pathname);
  return !!match && unavailable.has(match[1].toLowerCase());
}
