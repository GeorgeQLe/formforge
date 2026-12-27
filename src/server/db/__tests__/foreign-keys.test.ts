import { getTableConfig, PgTable } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import * as schema from "../schema";

const tables = Object.values(schema).filter(
  (value): value is PgTable => value instanceof PgTable
);

describe("foreign keys", () => {
  it("only sets nullable columns to null on delete", () => {
    const invalid = tables.flatMap((table) =>
      getTableConfig(table)
        .foreignKeys.filter((key) => key.onDelete === "set null")
        .flatMap((key) => key.reference().columns)
        .filter((column) => column.notNull)
        .map((column) => `${getTableConfig(table).name}.${column.name}`)
    );

    expect(tables.length).toBeGreaterThan(0);
    expect(invalid).toEqual([]);
  });
});
