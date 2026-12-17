// BORVAT Reels media-pipeline RLS checks for a DISPOSABLE database only.
// Apply the approved staging migration copy first; do not use the incomplete
// historical rebuild to generate Supabase types or claim Supabase readiness.
const fs = require('node:fs');
const { Client } = require(process.env.PG_MODULE || 'pg');
const OUT = process.argv[2] || 'reels-media-rls-result.json';
const host = process.env.PGHOST || '127.0.0.1';
const database = process.env.PGDATABASE || 'postgres';
if (process.env.REELS_RLS_DISPOSABLE !== '1') throw new Error('set REELS_RLS_DISPOSABLE=1');
if (!['127.0.0.1', 'localhost', '::1'].includes(host)) throw new Error('loopback only');
if (!/(test|disposable|reels|staging)/i.test(database) || /prod/i.test(database)) {
  throw new Error('database name must look disposable');
}

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const checksum = 'a'.repeat(64);
const results = [];
const record = (name, pass, detail = '') => {
  results.push({ name, pass: Boolean(pass), detail: String(detail).slice(0, 500) });
  console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${detail ? ` :: ${detail}` : ''}`);
};
const client = new Client({
  host,
  port: Number(process.env.PGPORT || 5432),
  user: process.env.PGUSER || 'postgres',
  database,
});

async function cleanup() {
  await client.query('delete from auth.users where id = any($1::uuid[])', [[A, B]]);
}
async function beginAs(role, sub) {
  await client.query('begin');
  await client.query(`set local role ${role}`);
  await client.query(
    `select set_config('request.jwt.claim.sub', $1, true),
            set_config('request.jwt.claim.role', $2, true),
            set_config('request.jwt.claims', $3, true)`,
    [sub || '', role, JSON.stringify({ sub: sub || undefined, role, app_metadata: {} })],
  );
}
async function asRole(role, sub, fn) {
  await beginAs(role, sub);
  try { return await fn(); } finally { await client.query('rollback'); }
}
async function expectError(name, role, sub, sql, params = []) {
  try {
    await asRole(role, sub, () => client.query(sql, params));
    record(name, false, 'statement unexpectedly succeeded');
  } catch (error) {
    record(name, true, `${error.code || ''} ${error.message}`.trim());
  }
}

(async () => {
  await client.connect();
  try {
    const { rows } = await client.query(
      `select count(*)::int as n from information_schema.tables
        where table_schema='public' and table_name in
        ('reel_upload_intents','reel_media_jobs','reel_generation_batches')`,
    );
    record('media pipeline tables exist', rows[0].n === 3, `tables=${rows[0].n}`);
    if (rows[0].n !== 3) throw new Error('media migration not applied');

    await cleanup();
    await client.query(
      `insert into auth.users (id,email) values
       ($1,'media-a@reels-test.invalid'),($2,'media-b@reels-test.invalid')`,
      [A, B],
    );
    await client.query(
      `insert into public.seller_commerce_identities (seller_id,commerce_seller_id)
       values ($1,'commerce-a'),($2,'commerce-b')`,
      [A, B],
    );
    await client.query(
      `insert into public.seller_reel_entitlements
       (seller_id,tier,monthly_generation_limit,generations_used_this_month,active)
       values ($1,'vip',3,0,true),($2,'standard',0,0,true)`,
      [A, B],
    );

    const intent = await asRole('authenticated', A, async () => {
      const { rows: created } = await client.query(
        `select (public.create_reel_upload_intent(
          'commerce-a','product-a','offer-a','sku-a','Grey',2,1495,
          'Organizer','Nine compartments',true,'reel.mp4','video/mp4',1024,
          $1,20,1080,1920,'media-upload-1')).*`,
        [checksum],
      );
      return created[0];
    });
    record(
      'seller A upload intent is private quarantine path',
      intent.bucket === 'borvat-reels-private' &&
        intent.object_path.startsWith(`${A}/quarantine/${intent.id}/`),
      intent.object_path,
    );

    await expectError(
      'seller B cannot create intent for seller A commerce identity',
      'authenticated', B,
      `select public.create_reel_upload_intent(
        'commerce-a','product-a','offer-a','sku-a','Grey',2,1495,
        'X','Y',true,'reel.mp4','video/mp4',1024,$1,20,1080,1920,'spoof')`,
      [checksum],
    );
    await expectError(
      'direct arbitrary-URL reel insert is forbidden',
      'authenticated', A,
      `insert into public.product_reels
       (seller_id,commerce_seller_id,product_id,offer_id,sku_id,variant_name,source,
        title,caption,media_url,price_cents_snapshot,rights_consent)
       values ($1,'commerce-a','product-a','offer-a','sku-a','Grey','seller_upload',
        'X','Y','https://example.invalid/reel.mp4',1495,true)`,
      [A],
    );
    await expectError(
      'upload intent rejects oversized file',
      'authenticated', A,
      `select public.create_reel_upload_intent(
        'commerce-a','product-a','offer-a','sku-a','Grey',2,1495,
        'X','Y',true,'reel.mp4','video/mp4',104857601,$1,20,1080,1920,'too-large')`,
      [checksum],
    );

    // Seed the issued intent as server, then complete as seller A.
    const seededIntent = (await client.query(
      `insert into public.reel_upload_intents
       (seller_id,commerce_seller_id,product_id,offer_id,sku_id,variant_name,pack_quantity,
        price_cents_snapshot,title,caption,rights_consent,file_name,content_type,size_bytes,
        checksum_sha256,duration_seconds,width,height,object_path,idempotency_key)
       values ($1,'commerce-a','product-a','offer-a','sku-a','Grey',2,1495,
        'Organizer','Nine compartments',true,'reel.mp4','video/mp4',1024,$2,20,1080,1920,
        $3,'seeded-upload') returning *`,
      [A, checksum, `${A}/quarantine/seeded/source.mp4`],
    )).rows[0];
    const quarantined = await asRole('authenticated', A, async () => {
      const { rows: completed } = await client.query(
        `select (public.complete_reel_upload_intent($1,$2,1024)).*`,
        [seededIntent.id, checksum],
      );
      return completed[0];
    });
    record(
      'completed upload enters quarantine, not pending/published',
      quarantined.status === 'quarantined' && quarantined.media_state === 'quarantined',
      quarantined.status,
    );
    const jobTypes = await asRole('authenticated', A, async () => {
      const { rows: jobs } = await client.query(
        `select job_type from public.reel_media_jobs where seller_id=$1 order by job_type`,
        [A],
      );
      return jobs.map((row) => row.job_type);
    });
    record(
      'seller A sees own transcode/poster/moderation jobs',
      JSON.stringify(jobTypes) === JSON.stringify(['final_moderation', 'poster', 'transcode']),
      jobTypes.join(','),
    );
    const bJobs = await asRole('authenticated', B, async () => {
      const { rows: jobs } = await client.query('select id from public.reel_media_jobs');
      return jobs.length;
    });
    record('seller B cannot see seller A media jobs', bJobs === 0);
    await expectError(
      'seller cannot claim media job',
      'authenticated', A,
      `select public.claim_reel_media_job('seller-worker')`,
    );
    await expectError(
      'seller cannot complete media job',
      'authenticated', A,
      `select public.complete_reel_media_job(gen_random_uuid(),'{}'::jsonb,'{}')`,
    );

    const drafts = ['introduction', 'real_use', 'pre_purchase_question'].map((variant) => ({
      variant,
      title: 'Organizer',
      caption: 'Nine compartments. شوف المنتج على بورفات.',
      posterUrl: null,
    }));
    const batch = await asRole('authenticated', A, async () => {
      const { rows: created } = await client.query(
        `select (public.enqueue_vip_reel_generation(
          'commerce-a','product-a','offer-a','sku-a','Grey',2,1495,$1::jsonb,'vip-batch-1')).*`,
        [JSON.stringify(drafts)],
      );
      return created[0];
    });
    record('VIP batch queued', batch.status === 'queued_generation', batch.status);
    await expectError(
      'VIP monthly limit blocks second batch',
      'authenticated', A,
      `select public.enqueue_vip_reel_generation(
        'commerce-a','product-a','offer-a','sku-a','Grey',2,1495,$1::jsonb,'vip-batch-2')`,
      [JSON.stringify(drafts)],
    );
    await expectError(
      'non-VIP seller cannot enqueue generation',
      'authenticated', B,
      `select public.enqueue_vip_reel_generation(
        'commerce-b','product-b','offer-b','sku-b','Grey',1,1295,$1::jsonb,'vip-b')`,
      [JSON.stringify(drafts)],
    );
  } finally {
    try { await cleanup(); } catch { /* preserve failure */ }
    await client.end();
  }
  const failed = results.filter((result) => !result.pass);
  fs.writeFileSync(OUT, JSON.stringify({
    ranAt: new Date().toISOString(), database, host,
    total: results.length, passed: results.length - failed.length,
    failed: failed.length, results,
  }, null, 2));
  console.log(`RESULT passed=${results.length - failed.length} failed=${failed.length} total=${results.length}`);
  process.exit(failed.length ? 2 : 0);
})().catch((error) => { console.error('FATAL', error.message); process.exit(1); });
