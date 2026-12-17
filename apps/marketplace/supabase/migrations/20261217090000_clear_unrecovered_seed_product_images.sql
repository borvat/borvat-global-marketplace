-- Historical /images/products/*.jpg seed photos were not recovered.
-- Clear only those broken references; approved item-specific media can be
-- assigned later through the product flow. The UI placeholder is explicit.
UPDATE public.products
SET image_url = NULL
WHERE image_url LIKE '/images/products/%';
