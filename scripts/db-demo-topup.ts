// npm run db:demo-topup — completes an existing demonstration database (MODULUS_SEED=demo) with what later lots added to the data
// set and is missing (today the spare-parts deal AF-2026-0052 of DMO-1), in one transaction, without changing or removing anything
// (src/server/db/seed/demo-topup.ts). Refused on a database seeded with MODULUS_SEED=production. A second run adds nothing.
// Run it once on a demonstration server created before those lots (Coolify: Terminal of the container). deploy/README.md.
//   npx tsx --conditions=react-server scripts/db-demo-topup.ts
import { loadEnvFiles } from '@/server/config/env-files';

async function main(): Promise<void> {
  loadEnvFiles(process.cwd());
  const { assertValidConfig } = await import('@/server/config');
  const { openPostgres } = await import('@/server/db/postgres');
  const { topUpDemo } = await import('@/server/db/seed/demo-topup');
  const { config } = assertValidConfig({ strict: true });
  if (!config.database) throw new Error('DATABASE_URL is not set');
  const h = await openPostgres({ url: config.database.url, poolMax: 1, applicationName: 'modulus-demo-topup' });
  try {
    const r = await h.db.transaction((tx) => topUpDemo(tx));
    console.log([
      'Demonstration data set completed:',
      `  spare-parts deal AF-2026-0052 (Veldspar Quarries, offer A, order VLD-112, shipment request queued for Vector): ${r.sparePartsDeal}`,
      `  short code VLD of Veldspar Quarries (chrono numbers reserved in Keystone, DK-3): ${r.sparePartsCode3}`,
    ].join('\n'));
  } finally {
    await h.close().catch(() => null);
  }
}

main().then(() => process.exit(0), (e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
