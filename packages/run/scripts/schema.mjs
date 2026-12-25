// Generates schema/run-event.schema.json from src/types.ts. `--check` fails if the committed file is
// stale, so the schema (which the Python mirror is tested against) cannot drift from the types.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createGenerator } from "ts-json-schema-generator";

const root = fileURLToPath(new URL("..", import.meta.url));
const out = `${root}schema/run-event.schema.json`;

const schema = createGenerator({
  path: `${root}src/types.ts`,
  tsconfig: `${root}tsconfig.json`,
  type: "RunEvent",
  additionalProperties: false,
}).createSchema("RunEvent");
const text = `${JSON.stringify(schema, null, 2)}\n`;

if (process.argv.includes("--check")) {
  let current = "";
  try {
    current = readFileSync(out, "utf8");
  } catch {
    // Missing counts as stale.
  }
  if (current !== text) {
    console.error("schema/run-event.schema.json is out of date. Run: npm run schema -w @reachable/run");
    process.exit(1);
  }
} else {
  writeFileSync(out, text);
}
