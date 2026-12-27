import { drizzle } from "drizzle-orm/pg-proxy";
import { beforeEach, describe, expect, it } from "vitest";
import { appRouter } from "../_app";
import type { Context } from "../../context";

const FORM_ID = "10000000-0000-4000-8000-000000000001";
const FIELD_ID = "20000000-0000-4000-8000-000000000001";

type Statement = { sql: string; params: unknown[] };

let statements: Statement[] = [];

// Runs the real query builder and records the SQL it produces. Reads of users
// and forms succeed (signed in, owns FORM_ID); writes to form_fields match no row.
const db = drizzle(async (sql, params) => {
  statements.push({ sql, params });
  if (sql.startsWith("select") && sql.includes('from "users"')) {
    return {
      rows: [["user-1", "clerk-1", "owner@example.com", null, "free", null, null, "2026-05-18", "2026-05-18"]],
    };
  }
  if (sql.startsWith("select") && sql.includes('from "forms"')) {
    return { rows: [[FORM_ID]] };
  }
  return { rows: [] };
});

const caller = appRouter.createCaller({
  db,
  clerkUserId: "clerk-1",
} as unknown as Context);

function fieldWrites() {
  return statements.filter((s) => /^(update|delete from) "form_fields"/.test(s.sql));
}

describe("field writes are scoped to their form", () => {
  beforeEach(() => {
    statements = [];
  });

  it("filters an update by form and reports a missing field", async () => {
    await expect(
      caller.field.update({ id: FIELD_ID, formId: FORM_ID, label: "Name" })
    ).rejects.toMatchObject({ code: "NOT_FOUND" });

    const [write] = fieldWrites();
    expect(write!.sql).toMatch(/"form_fields"\."id" = \$\d+ and "form_fields"\."form_id" = \$\d+/);
    expect(write!.params).toEqual(expect.arrayContaining([FIELD_ID, FORM_ID]));
  });

  it("filters a delete by form and reports a missing field", async () => {
    await expect(
      caller.field.delete({ id: FIELD_ID, formId: FORM_ID })
    ).rejects.toMatchObject({ code: "NOT_FOUND" });

    const [write] = fieldWrites();
    expect(write!.sql).toMatch(/"form_fields"\."id" = \$\d+ and "form_fields"\."form_id" = \$\d+/);
    expect(write!.params).toEqual([FIELD_ID, FORM_ID]);
  });

  it("filters every reorder write by form", async () => {
    const second = "20000000-0000-4000-8000-000000000002";
    await caller.field.reorder({ formId: FORM_ID, fieldIds: [FIELD_ID, second] });

    const writes = fieldWrites();
    expect(writes).toHaveLength(2);
    for (const write of writes) {
      expect(write.sql).toContain('"form_fields"."form_id" = ');
      expect(write.params).toContain(FORM_ID);
    }
  });
});
