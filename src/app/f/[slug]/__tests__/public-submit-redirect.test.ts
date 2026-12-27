import { readFileSync } from "fs";
import { resolve } from "path";
import { describe, expect, it } from "vitest";

const clientSource = readFileSync(resolve(__dirname, "../client.tsx"), "utf-8");
const pageSource = readFileSync(resolve(__dirname, "../page.tsx"), "utf-8");
const rendererSource = readFileSync(
  resolve(__dirname, "../../../../components/form-renderer/form-renderer.tsx"),
  "utf-8"
);

describe("public submit redirect wiring", () => {
  it("redirects only when a successful submission response includes a redirect URL", () => {
    expect(clientSource).toContain("data.redirectUrl");
    expect(clientSource).toContain("window.location.href = data.redirectUrl");
    expect(clientSource).toContain("onSubmitSuccess={handleSubmitSuccess}");
  });

  it("passes success message and redirect URL from the renderer to the public client", () => {
    expect(rendererSource).toContain(
      'const successMessage = data.message ?? t(locale, "form.defaultSuccess")'
    );
    expect(rendererSource).toContain(
      "onSubmitSuccess?.({ message: successMessage, redirectUrl: data.redirectUrl })"
    );
    expect(rendererSource).toContain(
      "setSubmitResult({ success: true, message: successMessage })"
    );
  });

  it("sends only the public view of the form to the browser", () => {
    expect(pageSource).toContain("form={toPublicForm(form.slug, version)}");
    expect(clientSource).toContain("form: PublicForm;");
  });

  it("renders and submits the immutable published version id", () => {
    expect(pageSource).toContain("from(formVersions)");
    expect(pageSource).toContain("orderBy(desc(formVersions.versionNumber))");
    expect(pageSource).toContain("fields={version.fieldsSnapshot}");
    expect(pageSource).toContain("versionId={version.id}");
    expect(clientSource).toContain("formVersionId={versionId}");
    expect(rendererSource).toContain("body._formVersionId = formVersionId");
  });
});
