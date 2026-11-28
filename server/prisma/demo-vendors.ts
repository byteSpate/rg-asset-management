/**
 * More demo vendors with full details, so the Vendors page and its download
 * look like a real list. Made-up names on .test addresses. Adds only the ones
 * missing (by name), so it can run on an already-seeded demo database:
 *
 *   cd server && DATABASE_URL=…/assets_test npm run seed:demo-vendors
 *
 * Same guard as the other demo seeds (a *_test / *_local database, or the one
 * DEMO_SEED_DATABASE names).
 */
import "dotenv/config"

import { assertDemoDatabase } from "./demo-guard"
import prisma from "../src/config/prisma"
import { createVendor } from "../src/modules/vendors/vendors.service"

const VENDORS = [
  { name: "Northstar IT Solutions", contactPerson: "Arif Chowdhury", email: "sales@northstar-it.test", phone: "01711-204518", address: "House 12, Road 7, Dhanmondi, Dhaka", tradeLicenseNo: "TRAD/DNCC/021458/2024", binVat: "000418762-0101" },
  { name: "Prime Networking Ltd", contactPerson: "Sumaiya Rahman", email: "orders@primenet.test", phone: "01819-337402", address: "Level 4, 58 Kemal Ataturk Ave, Banani, Dhaka", tradeLicenseNo: "TRAD/DNCC/034721/2023", binVat: "000529314-0102" },
  { name: "Metro Electronics", contactPerson: "Habibur Rahman", email: "corporate@metroelec.test", phone: "01552-418093", address: "Shop 3-14, Multiplan Center, Elephant Road, Dhaka", tradeLicenseNo: "TRAD/DSCC/118204/2024", binVat: "000631875-0201" },
  { name: "Dhaka Office Supplies", contactPerson: "Nasrin Akter", email: "info@dhakaoffice.test", phone: "01914-552671", address: "27 Purana Paltan, Dhaka", tradeLicenseNo: "TRAD/DSCC/097315/2022", binVat: "000742096-0101" },
  { name: "Bengal Furniture House", contactPerson: "Kamal Uddin", email: "sales@bengalfurniture.test", phone: "01675-901244", address: "Plot 9, Tejgaon I/A, Dhaka", tradeLicenseNo: "TRAD/DNCC/052870/2023", binVat: "000853317-0103" },
]

/** Creates any of the demo vendors not already on the list. Returns how many were added. */
export async function ensureDemoVendors(actorId: string): Promise<number> {
  let added = 0
  for (const v of VENDORS) {
    const exists = await prisma.vendor.findFirst({ where: { name: { equals: v.name, mode: "insensitive" } } })
    if (exists) continue
    await createVendor(v, actorId)
    added += 1
  }
  return added
}

export async function main(): Promise<void> {
  assertDemoDatabase(process.env.DATABASE_URL, process.env.DEMO_SEED_DATABASE)
  const itm = await prisma.user.findUniqueOrThrow({ where: { email: "demo@itmanager.com" } })
  console.log(`demo vendors added: ${await ensureDemoVendors(itm.id)}`)
}

if (require.main === module) {
  main()
    .catch((e) => { console.error(e); process.exitCode = 1 })
    .finally(() => prisma.$disconnect())
}
