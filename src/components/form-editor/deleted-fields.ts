type WithId = { id: string };

/**
 * Fields that were on the form during this editing session and are not any
 * more. Undoing a deletion puts the field back, so it drops off this list.
 */
export function getDeletedFieldIds(history: WithId[][], fields: WithId[]): string[] {
  const current = new Set(fields.map((field) => field.id));
  const seen = new Set(history.flat().map((field) => field.id));
  return [...seen].filter((id) => !current.has(id));
}
