// npm run clients:import-keystone [-- --apply] [--country XX] — D-22 (docs/spec/07-crm.md § 6, step 2): the one-time takeover of
// Keystone's clients into the customer register, read in keystone.pub_clients with Modulus's connection (DATABASE_URL, role
// modulus_app; read link asked of Matrix, M-3). Without --apply (default) it prints the plan only: customers to create, clients
// already known (never changed) and clients ignored with the reason. With --apply it creates the missing customers in one
// transaction (status client, source keystone, Keystone's name, code3 and subsidiary code, audit and activity log). A second run
// creates nothing. Allowed on any seed (an operation of the operator, not demo data). --country: the country given to the
// created customers (keystone.pub_clients has none; default FR; to be checked on each sheet). deploy/README.md.
//   npx tsx --conditions=react-server scripts/clients-import-keystone.ts [--apply] [--country FR]
import { loadEnvFiles } from '@/server/config/env-files';

function args(argv: readonly string[]): { apply: boolean; country: string } {
  let apply = false;
  let country = 'FR';
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--apply') apply = true;
    else if (a === '--dry-run') apply = false;
    else if (a === '--country') country = (argv[++i] ?? '').toUpperCase();
    else if (a.startsWith('--country=')) country = a.slice('--country='.length).toUpperCase();
    else throw new Error(`Unknown argument: ${a} (expected --dry-run, --apply, --country XX)`);
  }
  if (!/^[A-Z]{2}$/.test(country)) throw new Error('--country: an ISO country code of two letters is expected');
  return { apply, country };
}

async function main(): Promise<void> {
  const opts = args(process.argv.slice(2));
  loadEnvFiles(process.cwd());
  const { assertValidConfig } = await import('@/server/config');
  const { openPostgres } = await import('@/server/db/postgres');
  const { REAL_CLOCK, todayOf } = await import('@/domain/clock');
  const { describeTakeover } = await import('@/domain/keystone-clients');
  const { takeOverKeystoneClients, KEYSTONE_CLIENTS_VIEW } = await import('@/server/integrations/keystone/clients');
  const { config } = assertValidConfig({ strict: true });
  if (!config.database) throw new Error('DATABASE_URL is not set');
  const today = todayOf(config.clock ?? REAL_CLOCK);
  const h = await openPostgres({ url: config.database.url, poolMax: 1, applicationName: 'modulus-clients-import-keystone' });
  try {
    const plan = await h.db.transaction(async (tx) => {
      try {
        return await takeOverKeystoneClients(tx, { ...opts, today });
      } catch (e) {
        // Drizzle wraps PostgreSQL's error: its own message is the cause's.
        const cause = e instanceof Error && e.cause instanceof Error ? e.cause : e;
        const m = cause instanceof Error ? cause.message : String(cause);
        if (/pub_clients|permission denied|does not exist/i.test(m)) throw new Error(`${KEYSTONE_CLIENTS_VIEW} cannot be read (${m}): Matrix publishes it and grants modulus_app its reading (M-3). Nothing was written.`);
        throw e;
      }
    });
    console.log(`${opts.apply ? 'Takeover applied' : 'Dry run (nothing written; add --apply to create)'} — ${KEYSTONE_CLIENTS_VIEW}, country of the created customers: ${opts.country}`);
    console.log(describeTakeover(plan, opts.apply));
  } finally {
    await h.close().catch(() => null);
  }
}

main().then(() => process.exit(0), (e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
