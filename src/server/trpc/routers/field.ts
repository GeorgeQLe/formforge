import { z } from "zod";
import { eq, and, asc, inArray, sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { router, protectedProcedure } from "../trpc";
import { forms, formFields } from "@/server/db/schema";
import type { Database } from "@/server/db";

const fieldInputSchema = z.object({
  type: z.enum([
    "text",
    "email",
    "number",
    "dropdown",
    "radio",
    "checkbox",
    "textarea",
    "date",
    "rating",
    "file_upload",
  ]),
  label: z.string().min(1).max(200),
  placeholder: z.string().max(200).optional(),
  helpText: z.string().max(500).optional(),
  required: z.boolean().optional(),
  options: z
    .array(z.object({ label: z.string(), value: z.string() }))
    .optional(),
  validation: z
    .object({
      min: z.number().optional(),
      max: z.number().optional(),
      pattern: z.string().optional(),
      fileTypes: z.array(z.string()).optional(),
      maxFileSize: z.number().optional(),
    })
    .optional(),
  conditionalLogic: z
    .object({
      showWhen: z.array(
        z.object({
          fieldId: z.string(),
          operator: z.enum([
            "equals",
            "not_equals",
            "contains",
            "greater_than",
            "less_than",
            "is_empty",
            "is_not_empty",
          ]),
          value: z.string().optional(),
        })
      ),
      logic: z.enum(["AND", "OR"]),
      action: z.enum(["show", "hide"]),
    })
    .optional(),
  sortOrder: z.number().int().optional(),
});

const savedFieldSchema = fieldInputSchema.extend({
  id: z.string().uuid(),
  placeholder: fieldInputSchema.shape.placeholder.nullable(),
  helpText: fieldInputSchema.shape.helpText.nullable(),
  options: fieldInputSchema.shape.options.nullable(),
  validation: fieldInputSchema.shape.validation.nullable(),
  conditionalLogic: fieldInputSchema.shape.conditionalLogic.nullable(),
});

/** Verify the form belongs to the current user */
async function verifyFormOwnership(
  db: Database,
  formId: string,
  userId: string
) {
  const [form] = await db
    .select({ id: forms.id })
    .from(forms)
    .where(and(eq(forms.id, formId), eq(forms.userId, userId)))
    .limit(1);

  if (!form) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Form not found" });
  }
}

export const fieldRouter = router({
  // -----------------------------------------------------------------------
  // List fields for a form
  // -----------------------------------------------------------------------
  list: protectedProcedure
    .input(z.object({ formId: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      await verifyFormOwnership(ctx.db, input.formId, ctx.user.id);

      return ctx.db
        .select()
        .from(formFields)
        .where(eq(formFields.formId, input.formId))
        .orderBy(asc(formFields.sortOrder));
    }),

  // -----------------------------------------------------------------------
  // Create
  // -----------------------------------------------------------------------
  create: protectedProcedure
    .input(z.object({ formId: z.string().uuid() }).merge(fieldInputSchema))
    .mutation(async ({ ctx, input }) => {
      await verifyFormOwnership(ctx.db, input.formId, ctx.user.id);

      const { formId, ...fieldData } = input;

      const [field] = await ctx.db
        .insert(formFields)
        .values({
          formId,
          type: fieldData.type,
          label: fieldData.label,
          placeholder: fieldData.placeholder ?? null,
          helpText: fieldData.helpText ?? null,
          required: fieldData.required ?? false,
          options: fieldData.options ?? null,
          validation: fieldData.validation ?? null,
          conditionalLogic: fieldData.conditionalLogic ?? null,
          sortOrder: fieldData.sortOrder ?? 0,
        })
        .returning();

      return field!;
    }),

  // -----------------------------------------------------------------------
  // Update
  // -----------------------------------------------------------------------
  update: protectedProcedure
    .input(
      z.object({
        id: z.string().uuid(),
        formId: z.string().uuid(),
      }).merge(fieldInputSchema.partial())
    )
    .mutation(async ({ ctx, input }) => {
      await verifyFormOwnership(ctx.db, input.formId, ctx.user.id);

      const { id, formId, ...data } = input;
      const updateData: Record<string, unknown> = {};

      if (data.type !== undefined) updateData.type = data.type;
      if (data.label !== undefined) updateData.label = data.label;
      if (data.placeholder !== undefined) updateData.placeholder = data.placeholder;
      if (data.helpText !== undefined) updateData.helpText = data.helpText;
      if (data.required !== undefined) updateData.required = data.required;
      if (data.options !== undefined) updateData.options = data.options;
      if (data.validation !== undefined) updateData.validation = data.validation;
      if (data.conditionalLogic !== undefined) updateData.conditionalLogic = data.conditionalLogic;
      if (data.sortOrder !== undefined) updateData.sortOrder = data.sortOrder;

      const [updated] = await ctx.db
        .update(formFields)
        .set(updateData)
        .where(and(eq(formFields.id, id), eq(formFields.formId, formId)))
        .returning();

      if (!updated) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Field not found" });
      }

      return updated;
    }),

  // -----------------------------------------------------------------------
  // Delete
  // -----------------------------------------------------------------------
  delete: protectedProcedure
    .input(z.object({ id: z.string().uuid(), formId: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      await verifyFormOwnership(ctx.db, input.formId, ctx.user.id);

      const [deleted] = await ctx.db
        .delete(formFields)
        .where(and(eq(formFields.id, input.id), eq(formFields.formId, input.formId)))
        .returning({ id: formFields.id });

      if (!deleted) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Field not found" });
      }

      return { success: true };
    }),

  // -----------------------------------------------------------------------
  // Reorder (bulk update sortOrder)
  // -----------------------------------------------------------------------
  reorder: protectedProcedure
    .input(
      z.object({
        formId: z.string().uuid(),
        fieldIds: z.array(z.string().uuid()),
      })
    )
    .mutation(async ({ ctx, input }) => {
      await verifyFormOwnership(ctx.db, input.formId, ctx.user.id);

      // Update each field's sortOrder to match its index in the array
      const updates = input.fieldIds.map((fieldId, index) =>
        ctx.db
          .update(formFields)
          .set({ sortOrder: index })
          .where(and(eq(formFields.id, fieldId), eq(formFields.formId, input.formId)))
      );

      await Promise.all(updates);
      return { success: true };
    }),

  // -----------------------------------------------------------------------
  // Save the editor's fields: order, edits and deletions in one transaction
  // -----------------------------------------------------------------------
  saveAll: protectedProcedure
    .input(
      z.object({
        formId: z.string().uuid(),
        fields: z.array(savedFieldSchema),
        deletedFieldIds: z.array(z.string().uuid()),
      })
    )
    .mutation(async ({ ctx, input }) => {
      await verifyFormOwnership(ctx.db, input.formId, ctx.user.id);

      await ctx.db.transaction(async (tx) => {
        if (input.deletedFieldIds.length > 0) {
          await tx
            .delete(formFields)
            .where(
              and(
                inArray(formFields.id, input.deletedFieldIds),
                eq(formFields.formId, input.formId)
              )
            );
        }

        if (input.fields.length === 0) return;

        // Insert covers a field restored by undo after its deletion was saved.
        const saved = await tx
          .insert(formFields)
          .values(
            input.fields.map((field, index) => ({
              id: field.id,
              formId: input.formId,
              type: field.type,
              label: field.label,
              placeholder: field.placeholder ?? null,
              helpText: field.helpText ?? null,
              required: field.required ?? false,
              options: field.options ?? null,
              validation: field.validation ?? null,
              conditionalLogic: field.conditionalLogic ?? null,
              sortOrder: index,
            }))
          )
          .onConflictDoUpdate({
            target: formFields.id,
            set: {
              type: sql`excluded.type`,
              label: sql`excluded.label`,
              placeholder: sql`excluded.placeholder`,
              helpText: sql`excluded.help_text`,
              required: sql`excluded.required`,
              options: sql`excluded.options`,
              validation: sql`excluded.validation`,
              conditionalLogic: sql`excluded.conditional_logic`,
              sortOrder: sql`excluded.sort_order`,
            },
            setWhere: eq(formFields.formId, input.formId),
          })
          .returning({ id: formFields.id });

        if (saved.length !== input.fields.length) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Field not found" });
        }
      });

      return { success: true };
    }),
});
