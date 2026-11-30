import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  prisma: {
    form: { findUnique: vi.fn(), update: vi.fn() },
    user: { findUnique: vi.fn() },
  },
  uploadFormBannerImage: vi.fn(),
  writeAuditLog: vi.fn(),
}));

vi.mock("@/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/prisma", () => ({ prisma: mocks.prisma }));
vi.mock("@/lib/audit", () => ({ writeAuditLog: mocks.writeAuditLog }));
vi.mock("@/lib/image-storage", () => ({
  ImageUploadError: class ImageUploadError extends Error { status: number; constructor(message: string, status: number) { super(message); this.status = status; } },
  uploadFormBannerImage: mocks.uploadFormBannerImage,
}));

import { POST as uploadBanner, DELETE as removeBanner } from "@/app/api/forms/[id]/banner/route";
import { GET as getPublicForm } from "@/app/api/public/forms/[slug]/route";

function multipartReq(url: string, file: File) {
  const fd = new FormData();
  fd.append("file", file);
  return new Request(url, { method: "POST", body: fd });
}

const managedForm = {
  id: "form1",
  publicSlug: "slug1",
  title: "Form",
  titleAr: null,
  description: null,
  descriptionAr: null,
  bannerUrl: null,
  accessMode: "PUBLIC",
  status: "DRAFT",
  opensAt: null,
  closesAt: null,
  maxResponses: null,
  duplicatePolicy: "ALLOW",
  createdById: "admin1",
  fields: [],
  eventLinks: [],
  createdBy: { id: "admin1", name: "Admin" },
  _count: { submissions: 0 },
};

describe("form banner", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects banner upload for unauthorized user", async () => {
    mocks.auth.mockResolvedValue({ user: { id: "u1" } });
    mocks.prisma.user.findUnique.mockResolvedValue({ id: "u1", role: "MEMBER", committeeId: null, isActive: true, mustChangePassword: false, googleSubject: "g", telegramUserId: "t" });
    const file = new File(["img"], "banner.png", { type: "image/png" });
    const res = await uploadBanner(multipartReq("http://x/api/forms/form1/banner", file), { params: Promise.resolve({ id: "form1" }) } as any);
    expect(res.status).toBe(403);
    expect(mocks.uploadFormBannerImage).not.toHaveBeenCalled();
  });

  it("uploads and persists banner for authorized manager", async () => {
    mocks.auth.mockResolvedValue({ user: { id: "admin1" } });
    mocks.prisma.user.findUnique.mockResolvedValue({ id: "admin1", role: "ADMIN", committeeId: null, isActive: true, mustChangePassword: false, googleSubject: "g", telegramUserId: "t" });
    mocks.prisma.form.findUnique.mockResolvedValue({ ...managedForm });
    mocks.uploadFormBannerImage.mockResolvedValue("https://cdn.example/banner.webp");
    mocks.prisma.form.update.mockResolvedValue({ ...managedForm, bannerUrl: "https://cdn.example/banner.webp" });

    const file = new File(["img"], "banner.png", { type: "image/png" });
    const res = await uploadBanner(multipartReq("http://x/api/forms/form1/banner", file), { params: Promise.resolve({ id: "form1" }) } as any);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(mocks.uploadFormBannerImage).toHaveBeenCalledWith(file, "form1");
    expect(mocks.prisma.form.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "form1" },
      data: expect.objectContaining({ bannerUrl: "https://cdn.example/banner.webp", updatedById: "admin1" }),
    }));
    expect(body.bannerUrl).toBe("https://cdn.example/banner.webp");
  });

  it("removes banner for authorized manager", async () => {
    mocks.auth.mockResolvedValue({ user: { id: "admin1" } });
    mocks.prisma.user.findUnique.mockResolvedValue({ id: "admin1", role: "ADMIN", committeeId: null, isActive: true, mustChangePassword: false, googleSubject: "g", telegramUserId: "t" });
    mocks.prisma.form.findUnique.mockResolvedValue({ ...managedForm, bannerUrl: "https://cdn.example/banner.webp" });
    mocks.prisma.form.update.mockResolvedValue({ ...managedForm, bannerUrl: null });

    const res = await removeBanner(new Request("http://x/api/forms/form1/banner", { method: "DELETE" }), { params: Promise.resolve({ id: "form1" }) } as any);
    expect(res.status).toBe(200);
    expect(mocks.prisma.form.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "form1" },
      data: expect.objectContaining({ bannerUrl: null, updatedById: "admin1" }),
    }));
  });

  it("includes bannerUrl in public form response", async () => {
    mocks.auth.mockResolvedValue(null);
    mocks.prisma.form.findUnique.mockResolvedValue({
      ...managedForm,
      bannerUrl: "https://cdn.example/banner.webp",
      status: "PUBLISHED",
      eventLinks: [],
      fields: [],
      _count: { submissions: 0 },
    });
    const res = await getPublicForm(new Request("http://x/api/public/forms/slug1"), { params: Promise.resolve({ slug: "slug1" }) } as any);
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.form.bannerUrl).toBe("https://cdn.example/banner.webp");
  });
});
