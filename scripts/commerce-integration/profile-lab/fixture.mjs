import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

const pkg = process.env.PGLITE_PACKAGE_DIR;
assert.ok(pkg, "Local PGlite package required");
const meta = JSON.parse(readFileSync(resolve(pkg, "package.json"), "utf8"));
assert.equal(meta.name, "@electric-sql/pglite");
assert.equal(meta.version, "0.6.3");
const { PGlite } = await import(pathToFileURL(resolve(pkg, "dist/index.js")));
const base = "../../../apps/marketplace/supabase/migrations/";
function reviewed(path, digest, lines) {
  const content = readFileSync(new URL(path, import.meta.url), "utf8");
  assert.equal(
    createHash("sha256").update(content).digest("hex"),
    digest,
    "unreviewed SQL " + path,
  );
  return lines
    ? lines
        .map(([first, last]) =>
          content
            .split("\n")
            .slice(first - 1, last)
            .join("\n"),
        )
        .join("\n")
    : content;
}

// Disposable original reader only. No write trigger, grant or function
// here is applied to an existing database or used to change a real shop.
export const longSlug = "a".repeat(64);
export async function publishedFixture() {
  const db = new PGlite();
  const original = reviewed(
    base + "20260726222113_03979829-84cc-4227-9acc-4af87c59d72b.sql",
    "fe151e1b92bcd176c0960a5ca520e18c22002a0f17f0ba08224cf58171ed56ed",
    [
      [98, 154],
      [628, 658],
      [683, 683],
      [691, 691],
    ],
  );
  try {
    await db.exec(`
      create schema auth;
      create role anon;
      create role authenticated;
      create role service_role;
      create role sandbox_exec;
      create table auth.users(id uuid primary key);
      create table public.merchant_stores (id uuid primary key, company_id uuid, unique(id, company_id));
      create table public.company_legal_identities (company_id uuid primary key, verification_status text, owner_mail text);
      ${original}
      insert into public.company_legal_identities
        values (md5('group')::uuid,'approved','owner@example.invalid'),
          (md5('pending')::uuid,'submitted','staff@example.invalid');
      insert into public.merchant_stores
        select md5(k)::uuid, md5(case k when 'pending' then 'pending' else 'group' end)::uuid
        from unnest(array['linde', 'noord-test', 'hidden', 'pending', '${longSlug}']) k;
      insert into public.merchant_store_public_profiles
        (merchant_store_id,company_id,public_slug,display_name,visibility_status,published_at)
        select s.id,s.company_id,k,
          case k when 'linde' then 'Linde West' when 'noord-test' then 'Noord Handel' else 'Verborgen winkel' end,
          case k when 'hidden' then 'hidden' else 'published' end, now()
        from public.merchant_stores s
        join unnest(array['linde', 'noord-test', 'hidden', 'pending', '${longSlug}']) k on md5(k)::uuid=s.id;
      update public.merchant_store_public_profiles set
        short_description='Meubels voor binnen en buiten.',
        full_description=E'Familiebedrijf in Utrecht.\nWij ontwerpen onze eigen tafels.',
        logo_url='https://media.example.invalid/visitor.gif',
        cover_image_url='https://media.example.invalid/banner.png',
        customer_service_summary='Hulp via hulp@example.invalid',
        return_policy_summary='Meld een retour aan via BORVAT.',
        warranty_summary='Uitsluitend via https://example.invalid',
        seller_since='2040-01-01', suspension_reason='confidential'
        where public_slug='linde';
      insert into public.merchant_store_public_profile_categories(merchant_store_id,category_code,position)
        values(md5('linde')::uuid,'tuin',2),(md5('linde')::uuid,'wonen',1);
      insert into public.merchant_store_public_profile_shipping_countries(merchant_store_id,country_code)
        values(md5('linde')::uuid,'FR'), (md5('linde')::uuid,'NL'), (md5('linde')::uuid,'BE'), (md5('linde')::uuid,'DE');
    `);
    return {
      async read(slug, role = "anon") {
        assert.ok(["anon", "authenticated"].includes(role));
        return db.transaction(async (tx) => {
          await tx.exec("set local role " + role);
          const { rows } = await tx.query(
            "select public.public_get_store_profile($1::text) as p",
            [slug],
          );
          return rows[0].p;
        });
      },
      async revoke() {
        await db.exec(
          "update public.company_legal_identities set verification_status='rejected' where company_id=md5('group')::uuid",
        );
      },
      close: () => db.close(),
    };
  } catch (e) {
    await db.close();
    throw e;
  }
}
