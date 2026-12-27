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
