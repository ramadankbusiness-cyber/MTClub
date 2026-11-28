import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const listBuckets = vi.fn();
  const from = vi.fn();
  const storage = { listBuckets, from };
  const createClient = vi.fn(() => ({ storage }));
  const requirePermission = vi.fn();
  const getStorageDriver = vi.fn(() => "supabase");
  return { listBuckets, from, storage, createClient, requirePermission, getStorageDriver };
});

vi.mock("@supabase/supabase-js", () => ({ createClient: mocks.createClient }));
vi.mock("@/lib/auth-guards", () => ({ requirePermission: mocks.requirePermission }));
vi.mock("@/lib/image-storage", () => ({ getStorageDriver: mocks.getStorageDriver }));

import { GET } from "@/app/api/admin/diagnostics/storage/route";

const originalEnv = { ...process.env };

function setEnv(values: Record<string, string | undefined>) {
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}

describe("GET /api/admin/diagnostics/storage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env = { ...originalEnv };
    setEnv({
      SUPABASE_URL: "https://qscncifcvdqzqgeezazu.supabase.co",
      SUPABASE_SECRET_KEY: "test-secret-key",
      SUPABASE_STORAGE_BUCKET: "club-assets",
    });
    mocks.getStorageDriver.mockReturnValue("supabase");
    mocks.requirePermission.mockResolvedValue({ user: { id: "admin-1", role: "ADMIN" } });
    mocks.listBuckets.mockResolvedValue({
      data: [{ name: "club-assets", public: true }],
      error: null,
    });
  });

  it("returns 401 when authentication fails", async () => {
    mocks.requirePermission.mockResolvedValue({ error: "Unauthorized", status: 401 });
    const res = await GET();
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body).toEqual({ error: "Unauthorized" });
    expect(mocks.createClient).not.toHaveBeenCalled();
  });

  it("returns 403 for non-admin/forbidden users", async () => {
    mocks.requirePermission.mockResolvedValue({ error: "Forbidden", status: 403 });
    const res = await GET();
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body).toEqual({ error: "Forbidden" });
    expect(mocks.listBuckets).not.toHaveBeenCalled();
  });

  it("returns safe diagnostic payload when bucket exists", async () => {
    const res = await GET();
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const body = await res.json();
    expect(body).toEqual({
      projectRef: "qscncifcvdqzqgeezazu",
      configuredBucket: "club-assets",
      bucketExists: true,
      bucketPublic: true,
      storageDriver: "supabase",
    });
    expect(Object.keys(body).sort()).toEqual([
      "bucketExists",
      "bucketPublic",
      "configuredBucket",
      "projectRef",
      "storageDriver",
    ]);
  });

  it("uses club-assets default when SUPABASE_STORAGE_BUCKET is unset", async () => {
    delete process.env.SUPABASE_STORAGE_BUCKET;
    mocks.listBuckets.mockResolvedValue({ data: [{ name: "club-assets", public: false }], error: null });
    const res = await GET();
    expect(await res.json()).toMatchObject({
      configuredBucket: "club-assets",
      bucketExists: true,
      bucketPublic: false,
    });
  });

  it("reports missing bucket without exposing secrets", async () => {
    mocks.listBuckets.mockResolvedValue({ data: [{ name: "other-bucket", public: true }], error: null });
    const res = await GET();
    expect(await res.json()).toEqual({
      projectRef: "qscncifcvdqzqgeezazu",
      configuredBucket: "club-assets",
      bucketExists: false,
      bucketPublic: null,
      storageDriver: "supabase",
    });
  });

  it("handles missing Supabase configuration safely", async () => {
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_SECRET_KEY;
    const res = await GET();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({
      projectRef: null,
      configuredBucket: "club-assets",
      bucketExists: false,
      bucketPublic: null,
      storageDriver: "supabase",
    });
    expect(mocks.createClient).not.toHaveBeenCalled();
  });

  it("handles bucket lookup failures safely", async () => {
    mocks.listBuckets.mockResolvedValue({ data: null, error: { message: "Bucket not found" } });
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      projectRef: "qscncifcvdqzqgeezazu",
      configuredBucket: "club-assets",
      bucketExists: false,
      bucketPublic: null,
      storageDriver: "supabase",
    });
  });

  it("handles unexpected errors safely", async () => {
    mocks.requirePermission.mockRejectedValue(new Error("boom"));
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      projectRef: "qscncifcvdqzqgeezazu",
      configuredBucket: "club-assets",
      bucketExists: false,
      bucketPublic: null,
      storageDriver: "supabase",
    });
  });

  it("does not accept or use user input", async () => {
    await GET();
    expect(mocks.listBuckets).toHaveBeenCalledTimes(1);
    expect(mocks.listBuckets).toHaveBeenCalledWith();
  });
});
