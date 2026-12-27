export type CsvExportField = {
  id: string;
  label: string;
};

export type CsvExportResponse = {
  id: string;
  status: string;
  submittedAt: Date;
  completionTime: number | null;
};

export type CsvExportFieldResponse = {
  responseId: string;
  fieldId: string | null; // null when the field has been deleted
  fieldLabelSnapshot: string;
  value: string | null;
};

const BASE_HEADERS = [
  "Response ID",
  "Status",
  "Submitted At",
  "Completion Time (s)",
];

const PLAIN_NUMBER = /^[+-]?\d+(\.\d+)?$/;

/**
 * Spreadsheets evaluate cells that start with = + - @ (or a tab or carriage
 * return) as formulas. Prefix those with an apostrophe so answers stay text;
 * plain numbers such as -5 are left alone.
 */
function toTextCell(value: string) {
  return /^[=+\-@\t\r]/.test(value) && !PLAIN_NUMBER.test(value)
    ? `'${value}`
    : value;
}

export function escapeCsvValue(value: string) {
  const cell = toTextCell(value);

  if (/[",\n\r]/.test(cell)) {
    return `"${cell.replace(/"/g, '""')}"`;
  }

  return cell;
}

function deletedKey(label: string) {
  return `deleted:${label}`;
}

export function buildResponsesCsv({
  fields,
  responses,
  fieldResponses,
  truncated,
}: {
  fields: CsvExportField[];
  responses: CsvExportResponse[];
  fieldResponses: CsvExportFieldResponse[];
  truncated: boolean;
}) {
  // Answers to deleted fields get their own columns after the current fields.
  const deletedLabels = new Set<string>();
  const valuesByResponseId = new Map<string, Map<string, string>>();

  for (const fieldResponse of fieldResponses) {
    const values =
      valuesByResponseId.get(fieldResponse.responseId) ?? new Map<string, string>();
    if (fieldResponse.fieldId === null) {
      const label = fieldResponse.fieldLabelSnapshot;
      const key = deletedKey(label);
      const earlier = values.get(key);
      const value = fieldResponse.value ?? "";
      deletedLabels.add(label);
      values.set(key, earlier === undefined ? value : `${earlier}; ${value}`);
    } else {
      values.set(fieldResponse.fieldId, fieldResponse.value ?? "");
    }
    valuesByResponseId.set(fieldResponse.responseId, values);
  }

  const headers = [
    ...BASE_HEADERS,
    ...fields.map((field) => field.label),
    ...[...deletedLabels].map((label) => `${label} (deleted field)`),
  ];
  const valueKeys = [
    ...fields.map((field) => field.id),
    ...[...deletedLabels].map(deletedKey),
  ];

  const rows = responses.map((response) => {
    const values = valuesByResponseId.get(response.id) ?? new Map<string, string>();

    return [
      response.id,
      response.status,
      response.submittedAt.toISOString(),
      String(response.completionTime ?? ""),
      ...valueKeys.map((key) => values.get(key) ?? ""),
    ];
  });

  const csvLines = [
    headers.map(escapeCsvValue).join(","),
    ...rows.map((row) => row.map(escapeCsvValue).join(",")),
  ];

  return { csv: csvLines.join("\n"), truncated };
}
