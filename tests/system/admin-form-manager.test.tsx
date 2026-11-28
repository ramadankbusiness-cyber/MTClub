// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot } from "react-dom/client";
import { act } from "react";

const pushMock = vi.fn();
vi.mock("@/i18n/navigation", () => ({
  useRouter: () => ({ push: pushMock }),
}));
vi.mock("next-intl", () => ({
  useTranslations: () => (key: string) => {
    const map: Record<string, string> = {
      create: "Create form",
      createFromTemplate: "Create from template",
      templates: "Templates",
      search: "Search forms...",
      noForms: "No forms yet.",
      saving: "Saving...",
      name: "Title",
      status: "Status",
      access: "Access",
      responses: "Responses",
      updated: "Updated",
      actions: "Actions",
      edit: "Edit",
      duplicate: "Duplicate",
      preview: "Preview",
      delete: "Delete",
      close: "Close",
      reopen: "Reopen",
      publish: "Publish",
      saveError: "Save failed",
      duplicateConfirm: "Duplicate?",
      deleteConfirm: "Delete?",
    };
    return map[key] ?? key;
  },
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: any) => <a href={typeof href === "string" ? href : String(href)} {...props}>{children}</a>,
}));

import { AdminFormManager } from "@/components/admin-form-manager";

function flush() { return act(async () => { await Promise.resolve(); await Promise.resolve(); }); }

describe("AdminFormManager", () => {
  let container: HTMLDivElement;
  let root: ReturnType<typeof createRoot>;
  const fetchMock = vi.fn();

  beforeEach(() => {
    pushMock.mockReset();
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("confirm", vi.fn(() => true));
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });
  afterEach(async () => {
    await act(async () => { root.unmount(); });
    container.remove();
    vi.unstubAllGlobals();
  });

  it("shows prominent create button in empty state for authorized users", async () => {
    await act(async () => {
      root.render(<AdminFormManager initialForms={[]} locale="en" canCreate canUpdate canDelete={false} />);
    });
    await flush();
    expect(container.textContent).toContain("No forms yet.");
    const toolbarBtn = container.querySelector('[data-testid="create-form-btn"]');
    const emptyBtn = container.querySelector('[data-testid="create-form-empty-btn"]');
    expect(toolbarBtn).toBeTruthy();
    expect(emptyBtn).toBeTruthy();
    expect(toolbarBtn?.textContent).toContain("Create form");
  });

  it("hides create/manage actions for unauthorized users", async () => {
    await act(async () => {
      root.render(<AdminFormManager initialForms={[]} locale="en" canCreate={false} canUpdate={false} canDelete={false} />);
    });
    await flush();
    expect(container.querySelector('[data-testid="create-form-btn"]')).toBeNull();
    expect(container.querySelector('[data-testid="create-form-empty-btn"]')).toBeNull();
    expect(container.textContent).toContain("No forms yet.");
  });

  it("calls create API and navigates to new form", async () => {
    fetchMock
      .mockResolvedValueOnce({ ok: true, json: async () => ({ form: { id: "f-new" } }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ forms: [] }) });
    await act(async () => {
      root.render(<AdminFormManager initialForms={[]} locale="en" canCreate canUpdate canDelete />);
    });
    await flush();
    const btn = container.querySelector('[data-testid="create-form-btn"]') as HTMLButtonElement | null;
    expect(btn).toBeTruthy();
    await act(async () => { btn?.click(); });
    await flush();
    expect(fetchMock).toHaveBeenCalledWith("/api/forms", expect.objectContaining({ method: "POST" }));
    expect(pushMock).toHaveBeenCalledWith("/admin/forms/f-new");
  });
});
