-- Historical seed product photos were not recovered.
-- Clear only the exact 38 seed product/title + old image_url pairs below.
-- Product UUIDs are generated at seed time and are not recorded in the repo,
-- so the exact title is the stable seed identifier. Any other product, even
-- under /images/products/, is untouched. Approved item-specific media can be
-- assigned later through the product flow; the UI placeholder is explicit.
UPDATE public.products AS p
SET image_url = NULL
FROM (VALUES
    ('Borvat Smart Hub Gen 2', '/images/products/smart-hub.jpg'),
    ('Borvat Robotstofzuiger V5', '/images/products/robot-vacuum.jpg'),
    ('Borvat Luchtreiniger PureAir', '/images/products/air-purifier.jpg'),
    ('Borvat Smartwatch FitPro', '/images/products/smartwatch.jpg'),
    ('Borvat Draadloze Oordjes AirBuds', '/images/products/earbuds.jpg'),
    ('Borvat Opvouwbare E-bike', '/images/products/e-bike.jpg'),
    ('Borvat Game Controller Pro', '/images/products/game-controller.jpg'),
    ('Borvat Projector Mini 1080p', '/images/products/projector.jpg'),
    ('Borvat Draadloze Sneloplader 15W', '/images/products/wireless-charger.jpg'),
    ('Borvat Draagbare Espressomaker', '/images/products/espresso-maker.jpg'),
    ('Borvat Fitness Tracker Band', '/images/products/fitness-tracker.jpg'),
    ('Borvat Gaming Headset RGB', '/images/products/gaming-headset.jpg'),
    ('Borvat Huidanalyse Camera', '/images/products/skin-camera.jpg'),
    ('Borvat Indoor Cam 360°', '/images/products/indoor-cam.jpg'),
    ('Borvat IPL Ontharingsapparaat', '/images/products/ipl-device.jpg'),
    ('Borvat Led-strip 5m RGBIC', '/images/products/led-strip.jpg'),
    ('Borvat Programmeerbare Robot Dinobot', '/images/products/robot-dino.jpg'),
    ('Borvat RC Drone Mini', '/images/products/drone.jpg'),
    ('Borvat Slimme Deurslot', '/images/products/smart-lock.jpg'),
    ('Borvat Slimme Knuffelbeer', '/images/products/smart-teddy.jpg'),
    ('Borvat Slimme Rookmelder (2-pack)', '/images/products/smoke-detector.jpg'),
    ('Borvat Slimme Springtouw', '/images/products/smart-jumprope.jpg'),
    ('Borvat Slimme Waterkoker', '/images/products/smart-kettle.jpg'),
    ('Borvat Slimme Weegschaal', '/images/products/smart-scale.jpg'),
    ('Borvat Smart Deurbel Pro', '/images/products/doorbell.jpg'),
    ('Borvat Smart Koelbox 20L', '/images/products/cooler-box.jpg'),
    ('Borvat Smart Ring', '/images/products/smart-ring.jpg'),
    ('Borvat Smart Stekker 4-pack', '/images/products/smart-plug.jpg'),
    ('Borvat Smart Tandenborstel', '/images/products/smart-toothbrush.jpg'),
    ('Borvat Smart Thermostaat', '/images/products/thermostat.jpg'),
    ('Borvat Sous-Vide Stick', '/images/products/sous-vide.jpg'),
    ('Borvat STEM Bouwset 250-delig', '/images/products/stem-kit.jpg'),
    ('Borvat Streaming Stick 4K', '/images/products/streaming-stick.jpg'),
    ('Borvat UV-Sensor Armband', '/images/products/uv-band.jpg'),
    ('Borvat WiFi Mesh Router (3-pack)', '/images/products/mesh-router.jpg'),
    ('Codeer je Eigen Robot — Voor kids', '/images/products/book-coding-robot.jpg'),
    ('Duurzaam Thuis in 30 Dagen', '/images/products/book-sustainable-home.jpg'),
    ('Smart Living Handboek — Borvat Editie', '/images/products/book-smart-living.jpg')
) AS seed(title, image_url)
WHERE p.title = seed.title
  AND p.image_url = seed.image_url;
