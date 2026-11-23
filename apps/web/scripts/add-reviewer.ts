import { parseArgs } from "node:util";
import { getDb } from "../src/db/client";
import { addReviewer } from "../src/server/reviewers";

// pnpm reviewer:add --email name@elchaigroup.com --name "Name" --role admin
const { values } = parseArgs({
  options: { email: { type: "string" }, name: { type: "string" }, role: { type: "string", default: "reviewer" } },
});
if (!values.email) throw new Error("--email is required");
await addReviewer(getDb(), { email: values.email, name: values.name, role: values.role === "admin" ? "admin" : "reviewer" }, "cli");
console.log(`Added ${values.email} as ${values.role}.`);
process.exit(0);
