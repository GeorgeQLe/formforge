export function hasUnsavedChanges(
  fieldStatus: "saved" | "saving" | "failed",
  titleDraft: string | null,
  savingTitle: boolean,
) {
  // An empty edit is still a draft until the user saves or reverts it.
  return fieldStatus !== "saved" || titleDraft !== null || savingTitle;
}

export function confirmEditorNavigation(
  event: { preventDefault(): void },
  unsaved: boolean,
  confirmLeave: (message: string) => boolean,
) {
  if (unsaved && !confirmLeave("Leave the editor? Changes that have not been saved may be lost.")) {
    event.preventDefault();
  }
}

export function warnBeforeUnload(event: BeforeUnloadEvent) {
  event.preventDefault();
  event.returnValue = true;
}
