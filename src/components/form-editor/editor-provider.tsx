"use client";

import {
  createContext,
  useContext,
  useReducer,
  useCallback,
  useRef,
  useEffect,
  type ReactNode,
  type Dispatch,
} from "react";
import { trpc } from "@/lib/trpc/client";
import type { formFields, forms } from "@/server/db/schema";
import type { FieldType } from "@/lib/field-types";
import { getDeletedFieldIds } from "./deleted-fields";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
type FormField = typeof formFields.$inferSelect;
type Form = typeof forms.$inferSelect;

export interface EditorState {
  form: Form | null;
  fields: FormField[];
  selectedFieldId: string | null;
  isDirty: boolean;
  history: FormField[][];
  historyIndex: number;
  storedFieldIds: ReadonlySet<string>;
  save: { fields: FormField[]; status: "pending" | "failed" } | null;
}

export function getFieldSaveStatus(state: EditorState, creatingField = false) {
  if (state.save?.status === "failed" && state.save.fields === state.fields) {
    return "failed";
  }
  return state.isDirty || creatingField ? "saving" : "saved";
}

type EditorAction =
  | { type: "LOAD_FORM" | "SET_FORM"; form: Form; fields: FormField[] }
  | { type: "SELECT_FIELD"; fieldId: string | null }
  | { type: "ADD_FIELD"; field: FormField }
  | { type: "UPDATE_FIELD"; fieldId: string; updates: Partial<FormField> }
  | { type: "DELETE_FIELD"; fieldId: string }
  | { type: "REORDER_FIELDS"; fieldIds: string[] }
  | { type: "UNDO" }
  | { type: "REDO" }
  | { type: "SAVE_STARTED" | "SAVE_FAILED"; fields: FormField[] }
  | { type: "SAVE_SUCCEEDED"; fields: FormField[]; deletedFieldIds: string[] };

const MAX_HISTORY = 50;

// ---------------------------------------------------------------------------
// Reducer
// ---------------------------------------------------------------------------
function pushHistory(state: EditorState, newFields: FormField[]): EditorState {
  const newHistory = state.history.slice(0, state.historyIndex + 1);
  newHistory.push(newFields);
  if (newHistory.length > MAX_HISTORY) newHistory.shift();
  return {
    ...state,
    fields: newFields,
    isDirty: true,
    history: newHistory,
    historyIndex: newHistory.length - 1,
  };
}

export function editorReducer(state: EditorState, action: EditorAction): EditorState {
  switch (action.type) {
    case "LOAD_FORM":
    case "SET_FORM":
      // A cache refresh must not discard newer edits or the undo stack.
      // Regeneration uses SET_FORM to explicitly replace the whole snapshot.
      if (
        action.type === "LOAD_FORM" &&
        state.form?.id === action.form.id &&
        (state.isDirty || state.history.length > 1)
      ) {
        return state.form === action.form ? state : { ...state, form: action.form };
      }
      return {
        ...state,
        form: action.form,
        fields: action.fields,
        storedFieldIds: new Set(action.fields.map((field) => field.id)),
        save: null,
        isDirty: false,
        history: [action.fields],
        historyIndex: 0,
        selectedFieldId: null,
      };

    case "SELECT_FIELD":
      return { ...state, selectedFieldId: action.fieldId };

    case "ADD_FIELD": {
      const newFields = [...state.fields, action.field];
      return {
        ...pushHistory(state, newFields),
        // The palette creates the row before dispatching ADD_FIELD.
        storedFieldIds: new Set(state.storedFieldIds).add(action.field.id),
        selectedFieldId: action.field.id,
      };
    }

    case "UPDATE_FIELD": {
      const newFields = state.fields.map((f) =>
        f.id === action.fieldId ? { ...f, ...action.updates } : f
      );
      return pushHistory(state, newFields);
    }

    case "DELETE_FIELD": {
      const newFields = state.fields.filter((f) => f.id !== action.fieldId);
      const selectedFieldId =
        state.selectedFieldId === action.fieldId ? null : state.selectedFieldId;
      return { ...pushHistory(state, newFields), selectedFieldId };
    }

    case "REORDER_FIELDS": {
      const fieldMap = new Map(state.fields.map((f) => [f.id, f]));
      const reordered = action.fieldIds
        .map((id, index) => {
          const field = fieldMap.get(id);
          return field ? { ...field, sortOrder: index } : null;
        })
        .filter(Boolean) as FormField[];
      return pushHistory(state, reordered);
    }

    case "UNDO": {
      if (state.historyIndex <= 0) return state;
      const newIndex = state.historyIndex - 1;
      return {
        ...state,
        fields: state.history[newIndex]!,
        historyIndex: newIndex,
        isDirty: true,
      };
    }

    case "REDO": {
      if (state.historyIndex >= state.history.length - 1) return state;
      const newIndex = state.historyIndex + 1;
      return {
        ...state,
        fields: state.history[newIndex]!,
        historyIndex: newIndex,
        isDirty: true,
      };
    }

    case "SAVE_STARTED":
      return { ...state, save: { fields: action.fields, status: "pending" } };

    case "SAVE_FAILED":
      if (state.save?.fields !== action.fields) return state;
      return { ...state, save: { fields: action.fields, status: "failed" } };

    case "SAVE_SUCCEEDED": {
      if (state.save?.fields !== action.fields) return state;
      // Apply only this request's changes. A palette addition may already
      // have been stored separately while the request was running.
      const storedFieldIds = new Set(state.storedFieldIds);
      for (const id of action.deletedFieldIds) storedFieldIds.delete(id);
      for (const field of action.fields) storedFieldIds.add(field.id);
      return {
        ...state,
        storedFieldIds,
        save: null,
        // Undo can return to the very same array while a newly created
        // palette field still needs to be removed from the database.
        isDirty: state.fields !== action.fields || storedFieldIds.size !== action.fields.length,
      };
    }

    default:
      return state;
  }
}

// ---------------------------------------------------------------------------
// Context
// ---------------------------------------------------------------------------
interface EditorContextValue {
  state: EditorState;
  dispatch: Dispatch<EditorAction>;
  saveForm: () => void;
}

const EditorContext = createContext<EditorContextValue | null>(null);

export function useEditor() {
  const ctx = useContext(EditorContext);
  if (!ctx) throw new Error("useEditor must be used within EditorProvider");
  return ctx;
}

// ---------------------------------------------------------------------------
// Provider
// ---------------------------------------------------------------------------
export const initialState: EditorState = {
  form: null,
  fields: [],
  selectedFieldId: null,
  isDirty: false,
  history: [[]],
  historyIndex: 0,
  storedFieldIds: new Set(),
  save: null,
};

export function EditorProvider({
  children,
  formId,
}: {
  children: ReactNode;
  formId: string;
}) {
  const [state, dispatch] = useReducer(editorReducer, initialState);
  const saveTimerRef = useRef<NodeJS.Timeout | null>(null);

  const utils = trpc.useUtils();
  const formQuery = trpc.form.getById.useQuery({ id: formId });
  const fieldsQuery = trpc.field.list.useQuery({ formId });
  const { mutateAsync: saveFields } = trpc.field.saveAll.useMutation({
    onSuccess(_, input) {
      void utils.field.list.invalidate({ formId: input.formId });
    },
  });

  // Load form data
  useEffect(() => {
    if (formQuery.data && fieldsQuery.data && !fieldsQuery.isFetching) {
      dispatch({
        type: "LOAD_FORM",
        form: formQuery.data,
        fields: fieldsQuery.data,
      });
    }
  }, [formQuery.data, fieldsQuery.data, fieldsQuery.isFetching]);

  // Auto-save with debounce
  const saveForm = useCallback(() => {
    // Let the current request finish before computing the next deletion list.
    if (!state.form || !state.isDirty || state.save?.status === "pending") return;

    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
    }

    saveTimerRef.current = setTimeout(async () => {
      const fields = state.fields;
      const deletedFieldIds = getDeletedFieldIds(state.storedFieldIds, fields);
      dispatch({ type: "SAVE_STARTED", fields });
      try {
        await saveFields({
          formId: state.form!.id,
          fields: fields.map((field) => ({
            id: field.id,
            type: field.type as FieldType,
            label: field.label,
            placeholder: field.placeholder,
            helpText: field.helpText,
            required: field.required,
            options: field.options,
            validation: field.validation,
            conditionalLogic: field.conditionalLogic,
          })),
          deletedFieldIds,
        });

        dispatch({ type: "SAVE_SUCCEEDED", fields, deletedFieldIds });
      } catch (error) {
        dispatch({ type: "SAVE_FAILED", fields });
        console.error("Auto-save failed:", error);
      }
    }, 500);
  }, [state.form, state.fields, state.storedFieldIds, state.save, state.isDirty, saveFields]);

  // Trigger auto-save when dirty
  useEffect(() => {
    // A failed snapshot stays dirty without starting a retry loop.
    if (state.isDirty && state.save?.fields !== state.fields) {
      saveForm();
    }
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, [state.isDirty, state.save, state.fields, saveForm]);

  return (
    <EditorContext.Provider value={{ state, dispatch, saveForm }}>
      {children}
    </EditorContext.Provider>
  );
}
