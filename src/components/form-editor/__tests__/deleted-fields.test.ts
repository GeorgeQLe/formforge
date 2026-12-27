import { describe, expect, it } from "vitest";
import { getDeletedFieldIds } from "../deleted-fields";

const a = { id: "a" };
const b = { id: "b" };
const c = { id: "c" };

describe("getDeletedFieldIds", () => {
  it("lists fields removed during the session", () => {
    expect(getDeletedFieldIds([[a, b, c], [a, c], [c]], [c])).toEqual(["a", "b"]);
  });

  it("does not list a field that undo brought back", () => {
    expect(getDeletedFieldIds([[a, b], [a]], [a, b])).toEqual([]);
  });

  it("is empty when nothing was removed", () => {
    expect(getDeletedFieldIds([[a], [a, b]], [a, b])).toEqual([]);
  });
});
