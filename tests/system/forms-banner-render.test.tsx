// @vitest-environment jsdom
import React from "react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { PublicFormRenderer } from "@/components/public-form-renderer";

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string) => key,
}));

describe("form banner rendering", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("renders banner image on public form", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        form: {
          id: "f1",
          publicSlug: "slug1",
          title: "My Form",
          titleAr: null,
          description: "Desc",
          descriptionAr: null,
          bannerUrl: "https://cdn.example/banner.webp",
          accessMode: "PUBLIC",
          status: "PUBLISHED",
          isOpen: true,
          fields: [],
        },
      }),
    })) as any);

    render(<PublicFormRenderer slug="slug1" locale="en" />);
    await waitFor(() => expect(screen.getByText("My Form")).toBeTruthy());
    await waitFor(() => {
      const imgs = document.querySelectorAll('img[src="https://cdn.example/banner.webp"]');
      expect(imgs.length).toBeGreaterThan(0);
    });
  });

  it("renders without banner when bannerUrl is missing", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        form: {
          id: "f1",
          publicSlug: "slug1",
          title: "No Banner Form",
          titleAr: null,
          description: null,
          descriptionAr: null,
          bannerUrl: null,
          accessMode: "PUBLIC",
          status: "PUBLISHED",
          isOpen: true,
          fields: [],
        },
      }),
    })) as any);

    render(<PublicFormRenderer slug="slug1" locale="en" />);
    await waitFor(() => expect(screen.getByText("No Banner Form")).toBeTruthy());
    expect(document.querySelector(".public-form-banner")).toBeNull();
  });
});
