"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { useIsMutating } from "@tanstack/react-query";
import { getMutationKey } from "@trpc/react-query";
import { RefreshCw, Sparkles } from "lucide-react";
import { trpc } from "@/lib/trpc/client";
import { EditorProvider, getFieldSaveStatus, useEditor } from "@/components/form-editor/editor-provider";
import { confirmEditorNavigation, hasUnsavedChanges, warnBeforeUnload } from "@/components/form-editor/unsaved-changes";
import { FieldPalette } from "@/components/form-editor/field-palette";
import { EditorCanvas } from "@/components/form-editor/editor-canvas";
import { FieldProperties } from "@/components/form-editor/field-properties";
import { FormRenderer } from "@/components/form-renderer/form-renderer";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";

function EditorTopBar() {
  const { state, dispatch, saveForm } = useEditor();
  const { toast } = useToast();
  const [titleDraft, setTitleDraft] = useState<string | null>(null);
  const [isPreview, setIsPreview] = useState(false);
  const [regenerateOpen, setRegenerateOpen] = useState(false);
  const [regeneratePrompt, setRegeneratePrompt] = useState("");
  const [replaceConfirmed, setReplaceConfirmed] = useState(false);

  const utils = trpc.useUtils();
  const updateFormMutation = trpc.form.update.useMutation();
  const publishMutation = trpc.form.publish.useMutation();
  const regenerateMutation = trpc.form.regenerateWithAI.useMutation();
  const creatingFields = useIsMutating({ mutationKey: getMutationKey(trpc.field.create) });
  const saveStatus = getFieldSaveStatus(state, creatingFields > 0);
  const unsaved = hasUnsavedChanges(saveStatus, titleDraft, updateFormMutation.isPending);
  const busy = unsaved || publishMutation.isPending || regenerateMutation.isPending;

  useEffect(() => {
    if (!unsaved) return;
    window.addEventListener("beforeunload", warnBeforeUnload);
    return () => window.removeEventListener("beforeunload", warnBeforeUnload);
  }, [unsaved]);

  const guardNavigation = (event: { preventDefault(): void }) => {
    confirmEditorNavigation(event, unsaved, (message) => window.confirm(message));
  };

  if (!state.form) return null;

  const handleTitleChange = async (newTitle: string) => {
    if (!state.form || titleDraft === null || updateFormMutation.isPending) return;
    try {
      const saved = await updateFormMutation.mutateAsync({
        id: state.form.id,
        title: newTitle,
      });
      utils.form.getById.setData({ id: state.form.id }, saved);
      setTitleDraft((current) => current === newTitle ? null : current);
    } catch {
      toast({
        title: "Title could not be saved",
        description: "Edit the title again and leave the field to retry.",
        variant: "destructive",
      });
    }
  };

  const handlePublish = async () => {
    if (!state.form || busy) return;
    try {
      const published = await publishMutation.mutateAsync({ id: state.form.id });
      utils.form.getById.setData({ id: state.form.id }, published);
      toast({
        title: "Form published!",
        description: "Your form is now live and accepting responses.",
        variant: "success",
      });
    } catch (error) {
      toast({
        title: "Publish failed",
        description: error instanceof Error ? error.message : "Could not publish form",
        variant: "destructive",
      });
    }
  };

  const handleRegenerate = async () => {
    if (!state.form || busy || !regeneratePrompt.trim() || !replaceConfirmed) return;

    try {
      const result = await regenerateMutation.mutateAsync({
        id: state.form.id,
        prompt: regeneratePrompt,
      });

      dispatch({ type: "SET_FORM", form: result.form, fields: result.fields });
      await Promise.all([
        utils.form.getById.invalidate({ id: state.form.id }),
        utils.field.list.invalidate({ formId: state.form.id }),
      ]);

      setRegenerateOpen(false);
      setRegeneratePrompt("");
      setReplaceConfirmed(false);
      toast({
        title: "Form regenerated",
        description: "The editor has been updated with the new AI-generated fields.",
        variant: "success",
      });
    } catch (error) {
      toast({
        title: "Regeneration failed",
        description: error instanceof Error ? error.message : "Could not regenerate this form",
        variant: "destructive",
      });
    }
  };

  if (isPreview) {
    return (
      <div className="bg-white border-b border-gray-200">
        <div className="flex items-center justify-between px-4 py-3">
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="sm" onClick={() => setIsPreview(false)}>
              <svg className="w-4 h-4 mr-1" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 15L3 9m0 0l6-6M3 9h12a6 6 0 010 12h-3" />
              </svg>
              Back to Editor
            </Button>
            <Badge variant="outline">Preview Mode</Badge>
          </div>
        </div>
        <div className="max-w-2xl mx-auto p-8">
          <FormRenderer
            mode="preview"
            form={state.form}
            fields={state.fields}
          />
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="bg-white border-b border-gray-200 px-4 py-3 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <Link onNavigate={guardNavigation} href="/" className="text-gray-400 hover:text-gray-600">
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5L8.25 12l7.5-7.5" />
            </svg>
          </Link>
          <Input
            value={titleDraft ?? state.form.title}
            readOnly={updateFormMutation.isPending}
            onChange={(e) => setTitleDraft(e.target.value === state.form?.title ? null : e.target.value)}
            onBlur={(e) => handleTitleChange(e.target.value)}
            className="border-none bg-transparent font-semibold text-gray-900 text-lg px-0 focus:ring-0 focus:border-none max-w-xs"
          />
          <Badge
            variant={
              state.form.status === "published"
                ? "success"
                : state.form.status === "closed"
                ? "destructive"
                : "outline"
            }
          >
            {state.form.status}
          </Badge>
          {saveStatus === "failed" && (
            <span role="alert" className="flex items-center gap-2 text-xs text-red-700">
              Changes not saved.
              <Button type="button" size="sm" variant="outline" onClick={saveForm}>
                Retry save
              </Button>
            </span>
          )}
          {saveStatus === "saving" && (
            <span role="status" className="text-xs text-gray-500">Saving...</span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" onClick={() => dispatch({ type: "UNDO" })}>
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 15L3 9m0 0l6-6M3 9h12a6 6 0 010 12h-3" />
            </svg>
          </Button>
          <Button variant="ghost" size="sm" onClick={() => dispatch({ type: "REDO" })}>
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" d="M15 15l6-6m0 0l-6-6m6 6H9a6 6 0 000 12h3" />
            </svg>
          </Button>
          <div className="w-px h-6 bg-gray-200 mx-1" />
          <Button variant="outline" size="sm" onClick={() => setIsPreview(true)}>
            <svg className="w-4 h-4 mr-1" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" d="M2.036 12.322a1.012 1.012 0 010-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178z" />
              <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
            </svg>
            Preview
          </Button>
          <Button variant="outline" size="sm" disabled={busy} onClick={() => setRegenerateOpen(true)}>
            <Sparkles className="w-4 h-4 mr-1" />
            Regenerate
          </Button>
          <Link onNavigate={guardNavigation} href={`/forms/${state.form.id}/responses`}>
            <Button variant="outline" size="sm">
              Responses
            </Button>
          </Link>
          <Link onNavigate={guardNavigation} href={`/forms/${state.form.id}/settings`}>
            <Button variant="outline" size="sm">
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" d="M9.594 3.94c.09-.542.56-.94 1.11-.94h2.593c.55 0 1.02.398 1.11.94l.213 1.281c.063.374.313.686.645.87.074.04.147.083.22.127.324.196.72.257 1.075.124l1.217-.456a1.125 1.125 0 011.37.49l1.296 2.247a1.125 1.125 0 01-.26 1.431l-1.003.827c-.293.24-.438.613-.431.992a6.759 6.759 0 010 .255c-.007.378.138.75.43.99l1.005.828c.424.35.534.954.26 1.43l-1.298 2.247a1.125 1.125 0 01-1.369.491l-1.217-.456c-.355-.133-.75-.072-1.076.124a6.57 6.57 0 01-.22.128c-.331.183-.581.495-.644.869l-.213 1.28c-.09.543-.56.941-1.11.941h-2.594c-.55 0-1.02-.398-1.11-.94l-.213-1.281c-.062-.374-.312-.686-.644-.87a6.52 6.52 0 01-.22-.127c-.325-.196-.72-.257-1.076-.124l-1.217.456a1.125 1.125 0 01-1.369-.49l-1.297-2.247a1.125 1.125 0 01.26-1.431l1.004-.827c.292-.24.437-.613.43-.992a6.932 6.932 0 010-.255c.007-.378-.138-.75-.43-.99l-1.004-.828a1.125 1.125 0 01-.26-1.43l1.297-2.247a1.125 1.125 0 011.37-.491l1.216.456c.356.133.751.072 1.076-.124.072-.044.146-.087.22-.128.332-.183.582-.495.644-.869l.214-1.281z" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
              </svg>
            </Button>
          </Link>
          {state.form.status === "draft" && (
            <Button size="sm" disabled={busy} onClick={handlePublish}>
              Publish
            </Button>
          )}
        </div>
      </div>
      <div className="flex flex-1 overflow-hidden">
        <FieldPalette />
        <EditorCanvas />
        <FieldProperties />
      </div>
      <Dialog open={regenerateOpen} onOpenChange={setRegenerateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Regenerate with AI</DialogTitle>
            <DialogDescription>
              Enter a revised prompt. This replaces the current field set after generation.
            </DialogDescription>
          </DialogHeader>
          <div className="mt-5 space-y-4">
            <Textarea
              value={regeneratePrompt}
              onChange={(event) => setRegeneratePrompt(event.target.value)}
              className="min-h-[140px]"
              placeholder="Example: Make this a shorter lead qualification form for B2B SaaS buyers, with budget and timeline questions."
            />
            <label className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
              <input
                type="checkbox"
                checked={replaceConfirmed}
                onChange={(event) => setReplaceConfirmed(event.target.checked)}
                className="mt-1 h-4 w-4 rounded border-amber-300"
              />
              <span>
                Replace the current fields with the regenerated version. Existing response
                snapshots remain intact, but old field IDs will no longer be used for new
                submissions.
              </span>
            </label>
            <div className="flex justify-end gap-2">
              <Button
                variant="ghost"
                onClick={() => {
                  setRegenerateOpen(false);
                  setReplaceConfirmed(false);
                }}
              >
                Cancel
              </Button>
              <Button
                onClick={handleRegenerate}
                disabled={busy || !regeneratePrompt.trim() || !replaceConfirmed}
              >
                {regenerateMutation.isPending ? (
                  <>
                    <RefreshCw className="w-4 h-4 mr-2 animate-spin" />
                    Regenerating
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4 mr-2" />
                    Regenerate form
                  </>
                )}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

export default function FormEditorPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);

  return (
    <EditorProvider key={id} formId={id}>
      <div className="flex flex-col h-screen -m-8 -mx-6">
        <EditorTopBar />
      </div>
    </EditorProvider>
  );
}
