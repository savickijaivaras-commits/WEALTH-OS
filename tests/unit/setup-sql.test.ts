import { readdirSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";

it("setup.sql apima visas migracijas (kitu atveju: npm run db:setup-file)", () => {
  const setup = readFileSync("supabase/setup.sql", "utf8");
  for (const file of readdirSync("supabase/migrations")) {
    expect(setup, file).toContain(readFileSync(`supabase/migrations/${file}`, "utf8").trim());
    const [, version, name] = /^(\d+)_(.+)\.sql$/.exec(file)!;
    expect(setup).toContain(`('${version}', '${name}')`);
  }
});
