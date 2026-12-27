import { describe, it, expect } from "vitest";
import * as fs from "fs";
import * as path from "path";

const routersDir = path.resolve(__dirname, "..");
const responseRouterSrc = fs.readFileSync(
  path.join(routersDir, "response.ts"),
  "utf-8"
);

const presignedRouteSrc = fs.readFileSync(
  path.resolve(__dirname, "../../../../app/api/upload/presigned/route.ts"),
  "utf-8"
);

const middlewareSrc = fs.readFileSync(
  path.resolve(__dirname, "../../../../middleware.ts"),
  "utf-8"
);

describe("CR-003: Response mutations scope by formId", () => {
  it.each([
    ["updateStatus", "eq(formResponses.id, input.id)"],
    ["bulkUpdateStatus", "inArray(formResponses.id, input.responseIds)"],
    ["delete", "eq(formResponses.id, input.id)"],
  ])("scopes %s to the selected responses in the specified form", (name, ids) => {
    const start = responseRouterSrc.indexOf(name + ": protectedProcedure");
    expect(start).toBeGreaterThan(-1);
    const mutation = responseRouterSrc.slice(start).split(/\n  \w+: protectedProcedure/)[0];
    // Ignore formatting, but require both predicates in the same WHERE clause.
    expect(mutation.replace(/\s+/g, "")).toContain(
      (".where(and(" + ids + ",eq(formResponses.formId,input.formId)))").replace(/\s+/g, "")
    );
  });
});

describe("CR-002: Presigned URL auth", () => {
  it("should require authentication in the presigned URL route", () => {
    expect(presignedRouteSrc).toContain("await auth()");
  });

  it("should not list presigned route as public in middleware", () => {
    expect(middlewareSrc).not.toContain("presigned");
  });
});

describe("response analytics router", () => {
  it("keeps analytics owner-scoped before reading response data", () => {
    const analyticsStart = responseRouterSrc.indexOf("analytics: protectedProcedure");
    const exportStart = responseRouterSrc.indexOf("exportCsv: protectedProcedure");
    const analyticsSrc = responseRouterSrc.slice(analyticsStart, exportStart);

    expect(analyticsStart).toBeGreaterThan(-1);
    expect(analyticsSrc).toContain("eq(forms.id, input.formId)");
    expect(analyticsSrc).toContain("eq(forms.userId, ctx.user.id)");
    expect(analyticsSrc).toContain('throw new TRPCError({ code: "NOT_FOUND" })');
    expect(analyticsSrc.indexOf("from(forms)")).toBeLessThan(
      analyticsSrc.indexOf("from(formResponses)")
    );
  });
});
