import { describe, expect, it, vi } from "vitest";
import { confirmEditorNavigation, warnBeforeUnload } from "../unsaved-changes";
import { getFieldSaveStatus, initialState } from "../editor-provider";

describe("editor navigation", () => {
  it("keeps a pending edit when the user chooses to stay during debounce", () => {
    const event = { preventDefault: vi.fn() };
    const status = getFieldSaveStatus({ ...initialState, isDirty: true });
    confirmEditorNavigation(event, status !== "saved", () => false);
    expect(event.preventDefault).toHaveBeenCalledOnce();
  });

  it("allows an explicit discard and does not prompt after a successful save", () => {
    const event = { preventDefault: vi.fn() };
    const leave = vi.fn(() => true);
    confirmEditorNavigation(event, true, leave);
    confirmEditorNavigation(event, false, leave);
    expect(leave).toHaveBeenCalledOnce();
    expect(event.preventDefault).not.toHaveBeenCalled();
  });

  it("requests a browser warning for a full page unload", () => {
    const event = { preventDefault: vi.fn(), returnValue: false };
    warnBeforeUnload(event as unknown as BeforeUnloadEvent);
    expect(event.preventDefault).toHaveBeenCalledOnce();
    expect(event.returnValue).toBe(true);
  });
});
