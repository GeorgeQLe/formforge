import { drizzle } from "drizzle-orm/pg-proxy";
import { beforeEach, describe, expect, it } from "vitest";
import { appRouter } from "../_app";
import type { Context } from "../../context";

const FORM_ID = "10000000-0000-4000-8000-000000000001";
const RESPONSE_IDS = [
  "50000000-0000-4000-8000-000000000001",
  "50000000-0000-4000-8000-000000000002",
  "50000000-0000-4000-8000-000000000003",
];

let updates: { sql: string; params: unknown[] }[] = [];

// Runs the real query builder and records the updates it produces.
const db = drizzle(async (sql, params) => {
  if (sql.startsWith("update")) {
    updates.push({ sql, params });
    return { rows: [] };
  }
  const now = "2026-05-18T12:00:00.000Z";
  return sql.includes('from "users"')
    ? { rows: [["user-1", "clerk-1", "owner@example.com", null, "free", null, null, now, now]] }
    : { rows: [[FORM_ID, "user-1", "Contact", null, "contact", "published", {}, null, now, now]] };
});

const caller = appRouter.createCaller({
  db,
  clerkUserId: "clerk-1",
} as unknown as Context);

describe("response.bulkUpdateStatus", () => {
  beforeEach(() => {
    updates = [];
  });

  it("updates every selected response in one statement scoped to the form", async () => {
    await caller.response.bulkUpdateStatus({
      formId: FORM_ID,
      responseIds: RESPONSE_IDS,
      status: "archived",
    });

    expect(updates).toHaveLength(1);
    expect(updates[0]!.sql).toContain('"form_responses"."form_id" = ');
    expect(updates[0]!.params).toEqual(["archived", ...RESPONSE_IDS, FORM_ID]);
  });

  it("does nothing when no responses are selected", async () => {
    await expect(
      caller.response.bulkUpdateStatus({ formId: FORM_ID, responseIds: [], status: "read" })
    ).resolves.toEqual({ success: true });
    expect(updates).toHaveLength(0);
  });
});
