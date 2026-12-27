import { drizzle } from "drizzle-orm/pg-proxy";
import { beforeEach, describe, expect, it } from "vitest";
import { appRouter } from "../_app";
import type { Context } from "../../context";

const FORM_ID = "10000000-0000-4000-8000-000000000001";
const KEPT = "20000000-0000-4000-8000-000000000001";
const DELETED = "20000000-0000-4000-8000-000000000002";

let writes: { sql: string; params: unknown[] }[] = [];
let savedRows: string[][] = [];

// Runs the real query builder and records the writes it produces.
const db = drizzle(async (sql, params) => {
  if (sql.startsWith("select")) {
    const now = "2026-05-18T12:00:00.000Z";
    return sql.includes('from "users"')
      ? { rows: [["user-1", "clerk-1", "owner@example.com", null, "free", null, null, now, now]] }
      : { rows: [[FORM_ID]] };
  }
  writes.push({ sql, params });
  return { rows: sql.startsWith("insert") ? savedRows : [] };
});
// The proxy driver has no transactions; run the callback on the same recorder.
Object.assign(db, { transaction: (run: (tx: typeof db) => unknown) => run(db) });

const caller = appRouter.createCaller({
  db,
  clerkUserId: "clerk-1",
} as unknown as Context);

describe("field.saveAll", () => {
  beforeEach(() => {
    writes = [];
    savedRows = [[KEPT]];
  });

  it("deletes removed fields and saves the rest, all scoped to the form", async () => {
    await caller.field.saveAll({
      formId: FORM_ID,
      fields: [{ id: KEPT, type: "text", label: "Name", placeholder: null }],
      deletedFieldIds: [DELETED],
    });

    expect(writes).toHaveLength(2);
    expect(writes[0]!.sql).toMatch(/^delete from "form_fields"/);
    expect(writes[0]!.params).toEqual([DELETED, FORM_ID]);
    expect(writes[1]!.sql).toMatch(/^insert into "form_fields"/);
    expect(writes[1]!.sql).toMatch(/on conflict \("id"\) do update .* where "form_fields"\."form_id" = /);
  });

  it("can delete the last field", async () => {
    await caller.field.saveAll({ formId: FORM_ID, fields: [], deletedFieldIds: [DELETED] });

    expect(writes).toHaveLength(1);
    expect(writes[0]!.params).toEqual([DELETED, FORM_ID]);
  });

  it("fails when a field belongs to another form", async () => {
    savedRows = [];
    await expect(
      caller.field.saveAll({
        formId: FORM_ID,
        fields: [{ id: KEPT, type: "text", label: "Name" }],
        deletedFieldIds: [],
      })
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
