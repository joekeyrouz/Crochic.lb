import { Hono } from "hono";
import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  authenticateRequest,
  deleteImage,
  insertValues,
  uploadImage,
} = vi.hoisted(() => ({
  authenticateRequest: vi.fn(),
  deleteImage: vi.fn(),
  insertValues: vi.fn(),
  uploadImage: vi.fn(),
}));

vi.mock("./auth", () => ({ authenticateRequest }));
vi.mock("./lib/r2", () => ({ deleteImage, uploadImage }));
vi.mock("./queries/connection", () => ({
  getDb: () => ({
    insert: () => ({ values: insertValues }),
  }),
}));

import { uploadProductImage } from "./product-images";

const app = new Hono().post("/upload", uploadProductImage);

function formRequest(image?: File) {
  const form = new FormData();
  if (image) form.set("image", image);
  return app.request("/upload", { method: "POST", body: form });
}

function pngFile(bytes: Uint8Array, name = "test.png") {
  return new File([bytes], name, { type: "image/png" });
}

describe("product image upload validation", () => {
  beforeEach(() => {
    authenticateRequest.mockReset();
    deleteImage.mockReset().mockResolvedValue(undefined);
    insertValues.mockReset().mockResolvedValue(undefined);
    uploadImage.mockReset().mockResolvedValue("https://cdn.example.test/test.png");
  });

  it("rejects unauthenticated and non-admin sessions before storage access", async () => {
    authenticateRequest.mockRejectedValue(new Error("No session cookie found."));
    const unauthenticated = await formRequest(pngFile(new Uint8Array([0x89])));
    expect(unauthenticated.status).toBe(401);

    authenticateRequest.mockResolvedValue({
      user: { id: 8, role: "user" },
      authMethod: "google",
    });
    const customer = await formRequest(pngFile(new Uint8Array([0x89])));
    expect(customer.status).toBe(401);
    expect(uploadImage).not.toHaveBeenCalled();
    expect(insertValues).not.toHaveBeenCalled();
  });

  it("rejects mismatched file signatures and files over the size limit", async () => {
    authenticateRequest.mockResolvedValue({
      user: { id: 1, role: "admin" },
      authMethod: "admin_password",
    });

    const invalid = await formRequest(
      pngFile(new TextEncoder().encode("not a PNG")),
    );
    expect(invalid.status).toBe(400);

    const oversized = await formRequest(
      pngFile(new Uint8Array(5 * 1024 * 1024 + 1)),
    );
    expect(oversized.status).toBe(400);
    expect(uploadImage).not.toHaveBeenCalled();
  });

  it("stores valid signed images in R2 and records the storage key", async () => {
    authenticateRequest.mockResolvedValue({
      user: { id: 1, role: "admin" },
      authMethod: "admin_password",
    });
    const image = pngFile(
      new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    );

    const response = await formRequest(image);

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      url: "https://cdn.example.test/test.png",
    });
    expect(uploadImage).toHaveBeenCalledWith(
      expect.any(Buffer),
      expect.stringMatching(/^library\/[0-9a-f-]{36}\.png$/),
      "image/png",
    );
    expect(insertValues).toHaveBeenCalledWith(
      expect.objectContaining({
        url: "https://cdn.example.test/test.png",
        fileName: "test.png",
        mimeType: "image/png",
        fileSize: 8,
      }),
    );
  });

  it("returns an explicit failure when R2 storage is unavailable", async () => {
    authenticateRequest.mockResolvedValue({
      user: { id: 1, role: "admin" },
      authMethod: "admin_password",
    });
    uploadImage.mockRejectedValue(new Error("test storage outage"));

    const response = await formRequest(
      pngFile(
        new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      ),
    );

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({
      error: "Image upload failed. Please try again.",
    });
    expect(insertValues).not.toHaveBeenCalled();
  });

  it("removes the R2 object if database persistence fails", async () => {
    authenticateRequest.mockResolvedValue({
      user: { id: 1, role: "admin" },
      authMethod: "admin_password",
    });
    insertValues.mockRejectedValue(new Error("test database outage"));

    const response = await formRequest(
      pngFile(
        new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      ),
    );

    const uploadedKey = uploadImage.mock.calls[0][1];
    expect(response.status).toBe(500);
    expect(deleteImage).toHaveBeenCalledWith(uploadedKey);
  });
});
