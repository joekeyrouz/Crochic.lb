import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  authenticateRequest: vi.fn(),
  deleteImage: vi.fn(),
  getDb: vi.fn(),
}));

vi.mock("./auth", () => ({
  authenticateRequest: mocks.authenticateRequest,
}));
vi.mock("./lib/r2", () => ({
  deleteImage: mocks.deleteImage,
  getPrivateImage: vi.fn(),
  getPrivateImageUrl: vi.fn(),
  uploadPrivateImage: vi.fn(),
}));
vi.mock("./queries/connection", () => ({ getDb: mocks.getDb }));

import { Hono } from "hono";
import { discardCustomGalleryImage } from "./custom-gallery-images";
import { discardCustomRequestImage } from "./custom-request-images";

const requestImageKey =
  "custom-requests/users/7/123e4567-e89b-12d3-a456-426614174000.jpg";
const galleryImageKey =
  "custom-gallery/123e4567-e89b-12d3-a456-426614174000.jpg";

const app = new Hono()
  .delete("/api/custom-request-images", discardCustomRequestImage)
  .delete("/api/admin/custom-gallery-images", discardCustomGalleryImage);

function createDb() {
  return {
    query: {
      customOrderRequests: { findFirst: vi.fn() },
      customGalleryImages: { findFirst: vi.fn() },
    },
  };
}

function discard(path: string, keyName: string, key: string) {
  return app.request(path, {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ [keyName]: key }),
  });
}

describe("temporary uploaded image cleanup endpoints", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.deleteImage.mockResolvedValue(undefined);
  });

  it("allows customers to remove their unreferenced request image", async () => {
    const db = createDb();
    db.query.customOrderRequests.findFirst.mockResolvedValue(undefined);
    mocks.getDb.mockReturnValue(db);
    mocks.authenticateRequest.mockResolvedValue({
      user: { id: 7, role: "user" },
      authMethod: "email_otp",
    });

    const response = await discard(
      "/api/custom-request-images",
      "photoKey",
      requestImageKey,
    );

    expect(response.status).toBe(200);
    expect(mocks.deleteImage).toHaveBeenCalledWith(requestImageKey);
  });

  it("protects request images already referenced by a saved request", async () => {
    const db = createDb();
    db.query.customOrderRequests.findFirst.mockResolvedValue({ id: 19 });
    mocks.getDb.mockReturnValue(db);
    mocks.authenticateRequest.mockResolvedValue({
      user: { id: 7, role: "user" },
      authMethod: "email_otp",
    });

    const response = await discard(
      "/api/custom-request-images",
      "photoKey",
      requestImageKey,
    );

    expect(response.status).toBe(409);
    expect(mocks.deleteImage).not.toHaveBeenCalled();
  });

  it("rejects attempts to discard another customer's image", async () => {
    mocks.authenticateRequest.mockResolvedValue({
      user: { id: 8, role: "user" },
      authMethod: "email_otp",
    });

    const response = await discard(
      "/api/custom-request-images",
      "photoKey",
      requestImageKey,
    );

    expect(response.status).toBe(400);
    expect(mocks.deleteImage).not.toHaveBeenCalled();
  });

  it("requires admin auth and preserves gallery images already in use", async () => {
    const db = createDb();
    db.query.customGalleryImages.findFirst
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce({ id: 21 });
    mocks.getDb.mockReturnValue(db);
    mocks.authenticateRequest.mockResolvedValue({
      user: { id: 1, role: "admin" },
      authMethod: "admin_password",
    });

    const unusedImageResponse = await discard(
      "/api/admin/custom-gallery-images",
      "imageKey",
      galleryImageKey,
    );
    expect(unusedImageResponse.status).toBe(200);
    expect(mocks.deleteImage).toHaveBeenCalledWith(galleryImageKey);

    mocks.deleteImage.mockClear();
    const response = await discard(
      "/api/admin/custom-gallery-images",
      "imageKey",
      galleryImageKey,
    );

    expect(response.status).toBe(409);
    expect(mocks.deleteImage).not.toHaveBeenCalled();

    mocks.authenticateRequest.mockRejectedValue(
      new Error("Session token has been revoked."),
    );
    const unauthenticated = await discard(
      "/api/admin/custom-gallery-images",
      "imageKey",
      galleryImageKey,
    );

    expect(unauthenticated.status).toBe(401);
    expect(mocks.deleteImage).not.toHaveBeenCalled();
  });
});
