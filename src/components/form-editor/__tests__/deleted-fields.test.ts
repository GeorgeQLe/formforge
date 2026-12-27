import { describe, expect, it } from "vitest";
import { getDeletedFieldIds } from "../deleted-fields";
import { editorReducer, getFieldSaveStatus, initialState, type EditorState } from "../editor-provider";

const form = {
  id: "form", userId: "owner", title: "Example", description: null, slug: "example",
  status: "draft", settings: {}, themeId: null, createdAt: new Date(), updatedAt: new Date(),
};

function field(id: string): EditorState["fields"][number] {
  return {
    id, formId: form.id, label: id, type: "text", required: false, placeholder: null,
    helpText: null, options: null, validation: null, conditionalLogic: null,
    sortOrder: 0, createdAt: new Date(),
  };
}

function load(...ids: string[]) {
  return editorReducer(initialState, { type: "SET_FORM", form, fields: ids.map(field) });
}

function edit(state: EditorState, label: string) {
  return editorReducer(state, { type: "UPDATE_FIELD", fieldId: "a", updates: { label } });
}

function deletions(state: EditorState) {
  return getDeletedFieldIds(state.storedFieldIds, state.fields);
}

describe("editor field persistence", () => {
  it("keeps deletions after the last snapshot containing a field expires", () => {
    let state = editorReducer(load("a", "b", "c"), { type: "DELETE_FIELD", fieldId: "b" });
    state = editorReducer(state, { type: "DELETE_FIELD", fieldId: "c" });
    for (let i = 0; i < 55; i++) state = edit(state, String(i));
    expect(state.history.every((fields) => fields.length === 1)).toBe(true);
    expect(deletions(state)).toEqual(["b", "c"]);
  });

  it("does not delete a field restored by undo", () => {
    const state = editorReducer(load("a", "b"), { type: "DELETE_FIELD", fieldId: "b" });
    expect(deletions(editorReducer(state, { type: "UNDO" }))).toEqual([]);
  });

  it("ignores changes to a field's contents", () => {
    expect(deletions(edit(load("a"), "Name"))).toEqual([]);
  });

  it("remembers a persisted palette addition when an edit discards the redo branch", () => {
    const added = editorReducer(load("a"), { type: "ADD_FIELD", field: field("b") });
    const state = edit(editorReducer(added, { type: "UNDO" }), "Name");
    expect(state.history.flat().some((f) => f.id === "b")).toBe(false);
    expect(deletions(state)).toEqual(["b"]);
  });

  it("tracks additions and undo while deletion is being saved", () => {
    const removed = editorReducer(load("a", "b"), { type: "DELETE_FIELD", fieldId: "b" });
    const fields = removed.fields;
    let state = editorReducer(removed, { type: "SAVE_STARTED", fields });
    state = editorReducer(state, { type: "UNDO" });
    state = editorReducer(state, { type: "ADD_FIELD", field: field("c") });
    state = editorReducer(state, { type: "UNDO" });
    state = edit(state, "Name");
    state = editorReducer(state, { type: "SAVE_SUCCEEDED", fields, deletedFieldIds: ["b"] });
    expect(state.isDirty).toBe(true);
    expect([...state.storedFieldIds]).toEqual(["a", "c"]);
    expect(deletions(state)).toEqual(["c"]);

    const restored = state.fields;
    state = editorReducer(state, { type: "SAVE_STARTED", fields: restored });
    state = editorReducer(state, { type: "SAVE_SUCCEEDED", fields: restored, deletedFieldIds: ["c"] });
    expect(state.isDirty).toBe(false);
    expect([...state.storedFieldIds]).toEqual(["a", "b"]);
    expect(deletions(state)).toEqual([]);
  });

  it("stays dirty after adding and undoing a field during another save", () => {
    const edited = edit(load("a"), "Name");
    const fields = edited.fields;
    let state = editorReducer(edited, { type: "SAVE_STARTED", fields });
    state = editorReducer(state, { type: "ADD_FIELD", field: field("b") });
    state = editorReducer(state, { type: "UNDO" });
    expect(state.fields).toBe(fields);
    state = editorReducer(state, { type: "SAVE_SUCCEEDED", fields, deletedFieldIds: [] });
    expect(state.isDirty).toBe(true);
    expect(deletions(state)).toEqual(["b"]);
  });

  it("blocks publishing from the first edit until a successful retry", () => {
    const clean = load("a", "b");
    expect(getFieldSaveStatus(clean, true)).toBe("saving");
    const removed = editorReducer(clean, { type: "DELETE_FIELD", fieldId: "b" });
    const fields = removed.fields;
    expect(getFieldSaveStatus(removed)).toBe("saving");
    const saving = editorReducer(removed, { type: "SAVE_STARTED", fields });
    expect(getFieldSaveStatus(saving)).toBe("saving");
    const failed = editorReducer(saving, { type: "SAVE_FAILED", fields });
    expect(getFieldSaveStatus(failed)).toBe("failed");
    expect(getFieldSaveStatus(edit(failed, "Name"))).toBe("saving");

    const retry = editorReducer(failed, { type: "SAVE_STARTED", fields });
    expect(getFieldSaveStatus(retry)).toBe("saving");
    expect(deletions(retry)).toEqual(["b"]);
    const done = editorReducer(retry, { type: "SAVE_SUCCEEDED", fields, deletedFieldIds: ["b"] });
    expect(getFieldSaveStatus(done)).toBe("saved");
  });

  it("preserves edits and undo across a field cache refresh after saving", () => {
    const changed = edit(load("a"), "Name");
    const fields = changed.fields;
    const saving = editorReducer(changed, { type: "SAVE_STARTED", fields });
    const done = editorReducer(saving, { type: "SAVE_SUCCEEDED", fields, deletedFieldIds: [] });
    const refresh = { type: "LOAD_FORM" as const, form, fields: [...fields] };
    const refreshed = editorReducer(done, refresh);
    expect(editorReducer(refreshed, { type: "UNDO" }).fields[0]?.label).toBe("a");

    const newer = edit(done, "Full name");
    const updated = editorReducer(newer, { ...refresh, form: { ...form, status: "published" } });
    expect(updated.fields[0]?.label).toBe("Full name");
    expect(updated.form?.status).toBe("published");
    expect(getFieldSaveStatus(updated)).toBe("saving");

    const reset = editorReducer(updated, { type: "SET_FORM", form, fields: [field("c")] });
    expect(reset.fields.map((f) => f.id)).toEqual(["c"]);
    expect(getFieldSaveStatus(reset)).toBe("saved");
  });

  it("retains pending deletions when the save fails", () => {
    const removed = editorReducer(load("a", "b"), { type: "DELETE_FIELD", fieldId: "b" });
    const fields = removed.fields;
    const saving = editorReducer(removed, { type: "SAVE_STARTED", fields });
    const failed = editorReducer(saving, { type: "SAVE_FAILED", fields });
    expect(failed.isDirty).toBe(true);
    expect(deletions(edit(failed, "Retry"))).toEqual(["b"]);
  });
});
