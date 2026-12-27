import type { FormSettings, formVersions } from "@/server/db/schema";

/** The parts of a form a respondent's browser needs, and nothing else. */
export type PublicForm = {
  slug: string;
  title: string;
  description: string | null;
  settings: Pick<FormSettings, "gdprConsentEnabled">;
};

type PublishedVersion = Pick<
  typeof formVersions.$inferSelect,
  "title" | "description" | "settings"
>;

/** Builds the public view of a published form from its version snapshot. */
export function toPublicForm(slug: string, version: PublishedVersion): PublicForm {
  return {
    slug,
    title: version.title,
    description: version.description,
    settings: { gdprConsentEnabled: version.settings.gdprConsentEnabled === true },
  };
}
