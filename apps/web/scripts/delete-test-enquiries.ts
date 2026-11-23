import { parseArgs } from "node:util";
import { and, eq, inArray, sql } from "drizzle-orm";
import { getDb } from "../src/db/client";
import { auditLog, contacts, enquiries } from "../src/db/schema";

// Removes test enquiries (from preview deployments, is_test = true), their audit rows,
// and contacts left with no enquiries. Without --yes it only reports what it would delete.
//   pnpm --filter @tuego/web enquiries:delete-test          dry run
//   pnpm --filter @tuego/web enquiries:delete-test --yes    delete
const { values } = parseArgs({ options: { yes: { type: "boolean", default: false } } });
const db = getDb();

const tests = await db.select({ id: enquiries.id, contactId: enquiries.contactId, origin: enquiries.origin }).from(enquiries).where(eq(enquiries.isTest, true));
const origins = [...new Set(tests.map((t) => t.origin ?? "(none)"))];
console.log(`Test enquiries: ${tests.length}${tests.length ? ` from ${origins.join(", ")}` : ""}`);

if (!values.yes || tests.length === 0) {
  if (tests.length) console.log("Dry run. Re-run with --yes to delete them.");
  process.exit(0);
}

await db.transaction(async (tx) => {
  const ids = tests.map((t) => t.id);
  await tx.delete(auditLog).where(and(eq(auditLog.entity, "enquiry"), inArray(auditLog.entityId, ids)));
  await tx.delete(enquiries).where(inArray(enquiries.id, ids));
  const contactIds = [...new Set(tests.map((t) => t.contactId))];
  const orphans = await tx
    .delete(contacts)
    .where(and(inArray(contacts.id, contactIds), sql`not exists (select 1 from ${enquiries} where ${enquiries.contactId} = ${contacts.id})`))
    .returning({ id: contacts.id });
  console.log(`Deleted ${ids.length} test enquiries and ${orphans.length} contacts that had only test enquiries.`);
});
process.exit(0);
