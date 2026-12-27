import { getTableConfig, type PgTable } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import {
  fieldResponses,
  formFields,
  formResponses,
  forms,
  formVersions,
} from "../schema";

function indexedColumns(table: PgTable) {
  return getTableConfig(table).indexes.map((index) =>
    index.config.columns.map((column) => ("name" in column ? column.name : null))
  );
}

describe("query indexes", () => {
  it("covers the columns the app filters and sorts by", () => {
    expect(indexedColumns(forms)).toContainEqual(["user_id"]);
    expect(indexedColumns(formFields)).toContainEqual(["form_id"]);
    expect(indexedColumns(formVersions)).toContainEqual(["form_id", "version_number"]);
    expect(indexedColumns(formResponses)).toContainEqual(["form_id", "submitted_at"]);
    expect(indexedColumns(fieldResponses)).toContainEqual(["response_id"]);
    expect(indexedColumns(fieldResponses)).toContainEqual(["field_id"]);
  });
});
