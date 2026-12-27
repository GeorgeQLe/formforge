type WithId = { id: string };

/** Compare against stored rows even when an edit has discarded their undo entries. */
export function getDeletedFieldIds(storedIds: ReadonlySet<string>, fields: WithId[]): string[] {
  const current = new Set(fields.map((field) => field.id));
  return [...storedIds].filter((id) => !current.has(id));
}
