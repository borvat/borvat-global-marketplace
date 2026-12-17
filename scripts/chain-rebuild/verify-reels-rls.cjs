// BORVAT Reels RLS verification for a DISPOSABLE local database only.
//
// Prerequisite: apply the migration chain first, e.g.
//   node scripts/chain-rebuild/apply.cjs apps/marketplace/supabase/migrations \
//     apply-result.json --reset --seed-before 20260725220916
//
// Then run against that same disposable database:
//   REELS_RLS_DISPOSABLE=1 PGHOST=127.0.0.1 PGPORT=5434 PGUSER=postgres \
//   PGDATABASE=borvat_reels_test PG_MODULE=/path/to/node_modules/pg \
//     node scripts/chain-rebuild/verify-reels-rls.cjs reels-rls-result.json
//
// Safety gates: explicit disposable flag, loopback host only, and a database
// name that clearly looks like a test/staging database. Seeds only fixed fake
// sellers/products/offers/orders and deletes them before and after the run.
const fs = require('node:fs');

const pg = process.env.PG_MODULE || 'pg';
const { Client } = require(pg);
const OUT = process.argv[2] || 'reels-rls-result.json';

const host = process.env.PGHOST || '127.0.0.1';
const database = process.env.PGDATABASE || 'postgres';
if (process.env.REELS_RLS_DISPOSABLE !== '1') {
  console.error('Refusing: set REELS_RLS_DISPOSABLE=1 for a disposable database.');
  process.exit(2);
}
if (!['127.0.0.1', 'localhost', '::1'].includes(host)) {
  console.error(`Refusing non-loopback PGHOST: ${host}`);
  process.exit(2);
}
if (!/(test|disposable|reels|staging)/i.test(database) || /prod/i.test(database)) {
  console.error(`Refusing database name that does not look disposable: ${database}`);
  process.exit(2);
}

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const ADMIN = '33333333-3333-4333-8333-333333333333';
const REELS = {
  aPublished: 'a1111111-1111-4111-8111-111111111111',
  aPending: 'a2222222-2222-4222-8222-222222222222',
  aOutOfStock: 'a3333333-3333-4333-8333-333333333333',
  aPriceChanged: 'a4444444-4444-4444-8444-444444444444',
  aUnpublishedOffer: 'a5555555-5555-4555-8555-555555555555',
  bPublished: 'b1111111-1111-4111-8111-111111111111',
  bPending: 'b2222222-2222-4222-8222-222222222222',
};

const results = [];
function record(name, pass, detail = '') {
  results.push({ name, pass: Boolean(pass), detail: String(detail).slice(0, 500) });
  console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${detail ? ` :: ${detail}` : ''}`);
}

const client = new Client({
  host,
  port: Number(process.env.PGPORT || 5432),
  user: process.env.PGUSER || 'postgres',
  database,
  connectionTimeoutMillis: 8000,
  statement_timeout: 60000,
});

async function cleanup() {
  await client.query('delete from auth.users where id = any($1::uuid[])', [[A, B, ADMIN]]);
}

async function seed() {
  await cleanup();
  await client.query(
    `insert into auth.users (id, email) values
       ($1, 'seller-a@reels-test.invalid'),
       ($2, 'seller-b@reels-test.invalid'),
       ($3, 'admin@reels-test.invalid')`,
    [A, B, ADMIN],
  );
  await client.query(
    `insert into public.seller_commerce_identities (seller_id, commerce_seller_id) values
       ($1, 'commerce-a'), ($2, 'commerce-b')`,
    [A, B],
  );
  await client.query(
    `insert into public.seller_reel_entitlements
       (seller_id, tier, monthly_generation_limit, generations_used_this_month, active)
     values ($1, 'vip', 3, 0, true), ($2, 'standard', 0, 0, true)`,
    [A, B],
  );

  const reel = async (id, seller, commerce, offer, status, offerState, price, current, stock) => {
    await client.query(
      `insert into public.product_reels
         (id, seller_id, commerce_seller_id, product_id, offer_id, sku_id,
          variant_name, pack_quantity, source, status, title, caption, media_url,
          price_cents_snapshot, offer_state, current_price_cents, stock_quantity,
          offer_state_checked_at, rights_consent)
       values ($1,$2,$3,$4,$5,$6,'Grey',2,'seller_upload',$7,'Fake reel','Fake caption',
               'https://example.invalid/reel.mp4',$8,$9,$10,$11,now(),true)`,
      [id, seller, commerce, `product-${offer}`, offer, `sku-${offer}`, status, price, offerState, current, stock],
    );
  };
  await reel(REELS.aPublished, A, 'commerce-a', 'offer-a', 'published', 'published', 1495, 1495, 5);
  await reel(REELS.aPending, A, 'commerce-a', 'offer-a-pending', 'pending_review', 'unknown', 1495, null, 0);
  await reel(REELS.aOutOfStock, A, 'commerce-a', 'offer-a-oos', 'published', 'published', 1495, 1495, 0);
  await reel(REELS.aPriceChanged, A, 'commerce-a', 'offer-a-price', 'published', 'published', 1495, 1595, 5);
  await reel(REELS.aUnpublishedOffer, A, 'commerce-a', 'offer-a-draft', 'published', 'unpublished', 1495, 1495, 5);
  await reel(REELS.bPublished, B, 'commerce-b', 'offer-b', 'published', 'published', 1295, 1295, 4);
  await reel(REELS.bPending, B, 'commerce-b', 'offer-b-pending', 'pending_review', 'unknown', 1295, null, 0);

  await client.query(
    `insert into public.reel_events
       (reel_id, product_id, offer_id, seller_id, event_type, session_id, idempotency_key)
     values
       ($1,'product-offer-a','offer-a',$3,'view','seed-a','seed-event-a'),
       ($2,'product-offer-b','offer-b',$4,'view','seed-b','seed-event-b')`,
    [REELS.aPublished, REELS.bPublished, A, B],
  );
  await client.query(
    `insert into public.reel_sync_jobs
       (reel_id, seller_id, product_id, offer_id, channel, tracking_code, product_url, caption, idempotency_key)
     values
       ($1,$3,'product-offer-a','offer-a','facebook','seed-a','https://example.invalid/a','A','seed-sync-a'),
       ($2,$4,'product-offer-b','offer-b','facebook','seed-b','https://example.invalid/b','B','seed-sync-b')`,
    [REELS.aPublished, REELS.bPublished, A, B],
  );
  await client.query(
    `insert into public.reel_order_attributions
       (reel_id, seller_id, product_id, offer_id, order_id, units, returned_units)
     values
       ($1,$3,'product-offer-a','offer-a','fake-order-a',2,0),
       ($2,$4,'product-offer-b','offer-b','fake-order-b',1,1)`,
    [REELS.aPublished, REELS.bPublished, A, B],
  );
}

function claimsFor(role, sub, admin = false) {
  return {
    sub: sub || undefined,
    role,
    app_metadata: admin ? { role: 'admin' } : {},
  };
}

async function beginAs(role, sub, admin = false) {
  await client.query('begin');
  await client.query(`set local role ${role}`);
  const claims = claimsFor(role, sub, admin);
  await client.query(
    `select set_config('request.jwt.claim.sub', $1, true),
            set_config('request.jwt.claim.role', $2, true),
            set_config('request.jwt.claims', $3, true)`,
    [sub || '', role, JSON.stringify(claims)],
  );
}

async function asRole(role, sub, fn, admin = false) {
  await beginAs(role, sub, admin);
  try {
    return await fn();
  } finally {
    await client.query('rollback');
  }
}

async function expectError(name, role, sub, sql, params = [], admin = false) {
  try {
    await asRole(role, sub, () => client.query(sql, params), admin);
    record(name, false, 'statement unexpectedly succeeded');
  } catch (error) {
    record(name, true, `${error.code || ''} ${error.message}`.trim());
  }
}

async function idsAs(role, sub, sql, params = []) {
  return asRole(role, sub, async () => {
    const { rows } = await client.query(sql, params);
    return rows.map((row) => row.id);
  });
}

(async () => {
  await client.connect();
  try {
    const { rows: versionRows } = await client.query('show server_version');
    const { rows: tableRows } = await client.query(
      `select count(*)::int as n from information_schema.tables
        where table_schema = 'public'
          and table_name in ('seller_commerce_identities','seller_reel_entitlements',
            'product_reels','reel_events','reel_sync_jobs','reel_order_attributions')`,
    );
    record('reels tables exist', tableRows[0].n === 6, `server=${versionRows[0].server_version} tables=${tableRows[0].n}`);
    if (tableRows[0].n !== 6) throw new Error('reels migration not applied');

    await seed();

    const publicIds = await idsAs('anon', null, 'select id from public.product_reels order by id');
    record(
      'anon reads only published in-stock current-price reels',
      publicIds.length === 2 && publicIds.includes(REELS.aPublished) && publicIds.includes(REELS.bPublished),
      publicIds.join(','),
    );

    const aVisible = await idsAs('authenticated', A, 'select id from public.product_reels order by id');
    record(
      'seller A reads own reels plus public B, not B pending',
      aVisible.includes(REELS.aPending) && aVisible.includes(REELS.aOutOfStock) &&
        aVisible.includes(REELS.bPublished) && !aVisible.includes(REELS.bPending),
      aVisible.join(','),
    );
    const bVisible = await idsAs('authenticated', B, 'select id from public.product_reels order by id');
    record(
      'seller B reads own reels plus public A, not A pending/stale',
      bVisible.includes(REELS.bPending) && bVisible.includes(REELS.aPublished) &&
        !bVisible.includes(REELS.aPending) && !bVisible.includes(REELS.aPriceChanged) &&
        !bVisible.includes(REELS.aOutOfStock),
      bVisible.join(','),
    );

    for (const [label, table] of [
      ['entitlement', 'seller_reel_entitlements'],
      ['commerce identity', 'seller_commerce_identities'],
      ['events', 'reel_events'],
      ['sync jobs', 'reel_sync_jobs'],
      ['sales attribution', 'reel_order_attributions'],
    ]) {
      const sellers = await asRole('authenticated', A, async () => {
        const { rows } = await client.query(`select distinct seller_id from public.${table}`);
        return rows.map((row) => row.seller_id);
      });
      record(`seller A ${label} isolation`, sellers.length === 1 && sellers[0] === A, sellers.join(','));
    }

    const upload = await asRole('authenticated', A, async () => {
      const { rows } = await client.query(
        `insert into public.product_reels
           (seller_id, commerce_seller_id, product_id, offer_id, sku_id, variant_name,
            source, status, title, caption, media_url, price_cents_snapshot,
            offer_state, current_price_cents, stock_quantity, rights_consent, moderation_reasons)
         values ($1,'commerce-a','product-new','offer-new','sku-new','Grey','seller_upload',
                 'published','New','Caption','https://example.invalid/new.mp4',1495,
                 'published',1495,99,true,array['client-forged'])
         returning status, offer_state, current_price_cents, stock_quantity, moderation_reasons`,
        [A],
      );
      return rows[0];
    });
    record(
      'seller upload forced pending_review with server fields reset',
      upload.status === 'pending_review' && upload.offer_state === 'unknown' &&
        upload.current_price_cents === null && upload.stock_quantity === 0 &&
        upload.moderation_reasons.length === 0,
      JSON.stringify(upload),
    );

    await expectError(
      'seller A cannot link seller B commerce identity/offer',
      'authenticated', A,
      `insert into public.product_reels
         (seller_id, commerce_seller_id, product_id, offer_id, sku_id, variant_name,
          source, title, caption, media_url, price_cents_snapshot, rights_consent)
       values ($1,'commerce-b','product-offer-b','offer-b','sku-offer-b','Grey',
               'seller_upload','Spoof','Caption','https://example.invalid/x.mp4',1295,true)`,
      [A],
    );
    await expectError(
      'unprovisioned commerce identity fails closed',
      'authenticated', A,
      `insert into public.product_reels
         (seller_id, commerce_seller_id, product_id, offer_id, sku_id, variant_name,
          source, title, caption, media_url, price_cents_snapshot, rights_consent)
       values ($1,'commerce-unknown','p','o','s','Grey','seller_upload','X','Y',
               'https://example.invalid/x.mp4',100,true)`,
      [A],
    );

    const vip = await asRole('authenticated', A, async () => {
      const { rows } = await client.query(
        `insert into public.product_reels
           (seller_id, commerce_seller_id, product_id, offer_id, sku_id, variant_name,
            source, variant, status, title, caption, price_cents_snapshot, rights_consent)
         values ($1,'commerce-a','product-offer-a','offer-a','sku-offer-a','Grey',
                 'vip_generated','introduction','queued_generation','VIP','Caption',1495,true)
         returning status`,
        [A],
      );
      return rows[0];
    });
    record('VIP seller can submit generated reel as pending_review', vip.status === 'pending_review', vip.status);
    await expectError(
      'non-VIP seller cannot submit vip_generated reel',
      'authenticated', B,
      `insert into public.product_reels
         (seller_id, commerce_seller_id, product_id, offer_id, sku_id, variant_name,
          source, variant, title, caption, price_cents_snapshot, rights_consent)
       values ($1,'commerce-b','product-offer-b','offer-b','sku-offer-b','Grey',
               'vip_generated','introduction','VIP','Caption',1295,true)`,
      [B],
    );

    const crossUpdate = await asRole('authenticated', A, async () => {
      const result = await client.query(
        `update public.product_reels set title = 'Hijacked' where id = $1`,
        [REELS.bPending],
      );
      return result.rowCount;
    });
    record('seller A cannot modify seller B reel', crossUpdate === 0, `rowCount=${crossUpdate}`);

    const ownEdit = await asRole('authenticated', A, async () => {
      const { rows } = await client.query(
        `update public.product_reels set title = 'Edited', status = 'published'
          where id = $1 returning status`,
        [REELS.aPublished],
      );
      return rows[0];
    });
    record('seller edit returns reel to pending_review', ownEdit.status === 'pending_review', ownEdit.status);

    for (const [label, assignment] of [
      ['price snapshot', 'price_cents_snapshot = 1'],
      ['offer identity', "offer_id = 'offer-b'"],
      ['moderation reasons', "moderation_reasons = array['client-forged']"],
      ['offer state', "offer_state = 'published', stock_quantity = 99"],
    ]) {
      await expectError(
        `seller cannot mutate server-owned ${label}`,
        'authenticated', A,
        `update public.product_reels set ${assignment} where id = $1`,
        [REELS.aPublished],
      );
    }
    await expectError(
      'seller cannot delete reel directly',
      'authenticated', A,
      'delete from public.product_reels where id = $1',
      [REELS.aPublished],
    );
    await expectError(
      'seller cannot decide publication',
      'authenticated', A,
      `select public.decide_product_reel($1, 'published', '{}')`,
      [REELS.aPending],
    );
    await expectError(
      'anon cannot decide publication',
      'anon', null,
      `select public.decide_product_reel($1, 'published', '{}')`,
      [REELS.aPending],
    );
    await expectError(
      'seller cannot refresh offer state',
      'authenticated', A,
      `select public.refresh_product_reel_offer_state($1, 'published', 1495, 5)`,
      [REELS.aPending],
    );

    // Admin decision + refresh + public visibility in one rolled-back scenario.
    await beginAs('authenticated', ADMIN, true);
    try {
      const decided = await client.query(
        `select (public.decide_product_reel($1, 'published', '{}')).status as status`,
        [REELS.aPending],
      );
      record('admin can decide publication', decided.rows[0].status === 'published', decided.rows[0].status);
      await client.query('reset role');
      await client.query(`set local role anon`);
      await client.query(
        `select set_config('request.jwt.claim.sub', '', true),
                set_config('request.jwt.claim.role', 'anon', true),
                set_config('request.jwt.claims', '{"role":"anon"}', true)`,
      );
      const beforeRefresh = await client.query('select id from public.product_reels where id = $1', [REELS.aPending]);
      record('published reel stays public-hidden until offer state refresh', beforeRefresh.rowCount === 0);
      await client.query('reset role');
      await client.query(`set local role authenticated`);
      await client.query(
        `select set_config('request.jwt.claim.sub', $1, true),
                set_config('request.jwt.claim.role', 'authenticated', true),
                set_config('request.jwt.claims', $2, true)`,
        [ADMIN, JSON.stringify(claimsFor('authenticated', ADMIN, true))],
      );
      await client.query(
        `select public.refresh_product_reel_offer_state($1, 'published', 1495, 5)`,
        [REELS.aPending],
      );
      await client.query('reset role');
      await client.query(`set local role anon`);
      await client.query(
        `select set_config('request.jwt.claim.sub', '', true),
                set_config('request.jwt.claim.role', 'anon', true),
                set_config('request.jwt.claims', '{"role":"anon"}', true)`,
      );
      const afterRefresh = await client.query('select id from public.product_reels where id = $1', [REELS.aPending]);
      record('admin refresh makes sellable published reel public', afterRefresh.rowCount === 1);
    } finally {
      await client.query('rollback');
    }

    const serviceDecision = await asRole('service_role', null, async () => {
      const { rows } = await client.query(
        `select (public.decide_product_reel($1, 'paused', array['server-pause'])).status as status`,
        [REELS.aPublished],
      );
      return rows[0].status;
    });
    record('service role can decide publication', serviceDecision === 'paused', serviceDecision);

    for (const eventType of ['view', 'complete', 'product_click', 'add_to_cart']) {
      const inserted = await asRole('anon', null, async () => {
        const result = await client.query(
          `insert into public.reel_events
             (reel_id, product_id, offer_id, seller_id, event_type, session_id, idempotency_key)
           values ($1,'product-offer-a','offer-a',$2,$3,'visitor', $4)`,
          [REELS.aPublished, A, eventType, `visitor-${eventType}`],
        );
        return result.rowCount;
      });
      record(`visitor can insert ${eventType}`, inserted === 1);
    }
    await expectError(
      'visitor cannot insert purchase event',
      'anon', null,
      `insert into public.reel_events
         (reel_id, product_id, offer_id, seller_id, event_type, session_id, idempotency_key)
       values ($1,'product-offer-a','offer-a',$2,'purchase','visitor','visitor-purchase')`,
      [REELS.aPublished, A],
    );
    await expectError(
      'visitor cannot insert return event',
      'anon', null,
      `insert into public.reel_events
         (reel_id, product_id, offer_id, seller_id, event_type, session_id, idempotency_key)
       values ($1,'product-offer-a','offer-a',$2,'return','visitor','visitor-return')`,
      [REELS.aPublished, A],
    );
    await expectError(
      'visitor event on pending reel rejected',
      'anon', null,
      `insert into public.reel_events
         (reel_id, product_id, offer_id, seller_id, event_type, session_id, idempotency_key)
       values ($1,'product-offer-a-pending','offer-a-pending',$2,'view','visitor','visitor-pending')`,
      [REELS.aPending, A],
    );
    await expectError(
      'visitor event with mismatched seller rejected',
      'anon', null,
      `insert into public.reel_events
         (reel_id, product_id, offer_id, seller_id, event_type, session_id, idempotency_key)
       values ($1,'product-offer-a','offer-a',$2,'view','visitor','visitor-mismatch')`,
      [REELS.aPublished, B],
    );
    await expectError(
      'anon cannot read event metrics',
      'anon', null,
      'select * from public.reel_events',
    );

    await expectError(
      'seller cannot insert sales attribution',
      'authenticated', A,
      `insert into public.reel_order_attributions
         (reel_id, seller_id, product_id, offer_id, order_id, units)
       values ($1,$2,'product-offer-a','offer-a','forged-order',99)`,
      [REELS.aPublished, A],
    );
    await expectError(
      'seller cannot update sales attribution',
      'authenticated', A,
      `update public.reel_order_attributions set units = 99 where seller_id = $1`,
      [A],
    );
    const serviceAttribution = await asRole('service_role', null, async () => {
      const result = await client.query(
        `insert into public.reel_order_attributions
           (reel_id, seller_id, product_id, offer_id, order_id, units, returned_units)
         values ($1,$2,'product-offer-a','offer-a','fake-order-reconciled',1,0)`,
        [REELS.aPublished, A],
      );
      return result.rowCount;
    });
    record('service role can write reconciled sales attribution', serviceAttribution === 1);

    for (const [label, sql, params] of [
      ['entitlement insert', `insert into public.seller_reel_entitlements (seller_id, tier) values ($1,'vip')`, [B]],
      ['commerce identity insert', `insert into public.seller_commerce_identities (seller_id, commerce_seller_id) values ($1,'commerce-b')`, [A]],
      ['sync job insert', `insert into public.reel_sync_jobs (reel_id,seller_id,product_id,offer_id,channel,tracking_code,product_url,caption,idempotency_key) values ($1,$2,'p','o','facebook','x','https://example.invalid','x','forged-sync')`, [REELS.aPublished, A]],
    ]) {
      await expectError(`seller cannot ${label}`, 'authenticated', A, sql, params);
    }
  } finally {
    try { await cleanup(); } catch { /* preserve original failure */ }
    await client.end();
  }

  const failed = results.filter((result) => !result.pass);
  const summary = {
    ranAt: new Date().toISOString(),
    database,
    host,
    total: results.length,
    passed: results.length - failed.length,
    failed: failed.length,
    results,
  };
  fs.writeFileSync(OUT, JSON.stringify(summary, null, 2));
  console.log(`RESULT passed=${summary.passed} failed=${summary.failed} total=${summary.total}`);
  process.exit(failed.length === 0 ? 0 : 2);
})().catch((error) => {
  console.error('FATAL', error.message);
  process.exit(1);
});
