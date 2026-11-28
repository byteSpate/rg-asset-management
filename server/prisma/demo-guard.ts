/**
 * Demo data only goes into a database that is plainly a demo: one whose name ends in
 * "_test" or "_local", or the one database DEMO_SEED_DATABASE names exactly (the hosted
 * demo, whose name the host chose). Returns the database name; throws otherwise.
 */
export function assertDemoDatabase(databaseUrl: string | undefined, optIn: string | undefined): string {
  const db = new URL(databaseUrl ?? "").pathname.slice(1)
  if (/_(test|local)$/.test(db)) return db
  if (optIn && optIn === db) return db
  throw new Error(`Refusing to put demo data into "${db}". Use a *_test or *_local database, or set DEMO_SEED_DATABASE=${db} if this database is the demo.`)
}
