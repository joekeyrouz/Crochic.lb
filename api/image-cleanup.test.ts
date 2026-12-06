import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getDb: vi.fn(),
  deleteImage: vi.fn(),
  getPrivateImage: vi.fn(),
  getPrivateImageUrl: vi.fn(),
  uploadPrivateImage: vi.fn(),
}));

vi.mock("./queries/connection", () => ({ getDb: mocks.getDb }));
vi.mock("./lib/r2", () => ({
  deleteImage: mocks.deleteImage,
  getPrivateImage: mocks.getPrivateImage,
  getPrivateImageUrl: mocks.getPrivateImageUrl,
  uploadPrivateImage: mocks.uploadPrivateImage,
}));

import type { User } from "@db/schema";
import { adminRouter } from "./admin-router";
import { customRequestRouter } from "./custom-request-router";

const adminUser: User = {
  id: 7,
  unionId: "admin@example.test",
  name: "QA Admin",
  email: "admin@example.test",
  avatar: null,
  passwordHash: null,
  role: "admin",
  sessionVersion: 0,
  createdAt: new Date(),
  updatedAt: new Date(),
  lastSignInAt: new Date(),
};

const customerUser: User = { ...adminUser, role: "user", email: "qa@example.test" };

function createDb() {
  return {
    query: {
      customGalleryImages: {
        findFirst: vi.fn(),
        findMany: vi.fn(),
      },
      customOrderRequests: {
        findFirst: vi.fn(),
      },
      customers: {
        findFirst: vi.fn(),
      },
    },
    insert: vi.fn(),
    delete: vi.fn(),
  };
}

describe("R2 cleanup compensation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("deletes a newly uploaded gallery object when record creation fails", async () => {
    const db = createDb();
    const failure = new Error("database write failed");
    const returningId = vi.fn().mockRejectedValue(failure);
    db.insert.mockReturnValue({
      values: vi.fn().mockReturnValue({ $returningId: returningId }),
    });
    db.query.customGalleryImages.findFirst.mockResolvedValue(undefined);
    mocks.getDb.mockReturnValue(db);
    mocks.deleteImage.mockResolvedValue(undefined);

    await expect(
      adminRouter
        .createCaller({
          req: new Request("http://localhost/api/trpc"),
          resHeaders: new Headers(),
          user: adminUser,
          authMethod: "admin_password",
        })
        .createCustomGalleryImage({
          imageKey: "custom-gallery/123e4567-e89b-12d3-a456-426614174000.jpg",
          title: "Test image",
          description: null,
        }),
    ).rejects.toThrow("database write failed");

    expect(mocks.deleteImage).toHaveBeenCalledWith(
      "custom-gallery/123e4567-e89b-12d3-a456-426614174000.jpg",
    );
  });

  it("keeps a gallery record when storage deletion fails", async () => {
    const db = createDb();
    const image = {
      id: 4,
      imageKey: "custom-gallery/123e4567-e89b-12d3-a456-426614174000.jpg",
    };
    db.query.customGalleryImages.findFirst.mockResolvedValue(image);
    db.query.customGalleryImages.findMany.mockResolvedValue([{ id: image.id }]);
    mocks.getDb.mockReturnValue(db);
    mocks.getPrivateImage.mockResolvedValue({
      body: new Uint8Array([1, 2, 3]),
      contentType: "image/jpeg",
    });
    mocks.deleteImage.mockRejectedValue(new Error("storage unavailable"));

    await expect(
      adminRouter
        .createCaller({
          req: new Request("http://localhost/api/trpc"),
          resHeaders: new Headers(),
          user: adminUser,
          authMethod: "admin_password",
        })
        .deleteCustomGalleryImage({ id: image.id }),
    ).rejects.toMatchObject({ code: "INTERNAL_SERVER_ERROR" });

    expect(db.delete).not.toHaveBeenCalled();
  });

  it("does not delete a gallery object still referenced by another record", async () => {
    const db = createDb();
    const image = {
      id: 4,
      imageKey: "custom-gallery/123e4567-e89b-12d3-a456-426614174000.jpg",
    };
    db.query.customGalleryImages.findFirst.mockResolvedValue(image);
    db.query.customGalleryImages.findMany.mockResolvedValue([
      { id: image.id },
      { id: image.id + 1 },
    ]);
    db.delete.mockReturnValue({
      where: vi.fn().mockResolvedValue([{ affectedRows: 1 }]),
    });
    mocks.getDb.mockReturnValue(db);

    await expect(
      adminRouter
        .createCaller({
          req: new Request("http://localhost/api/trpc"),
          resHeaders: new Headers(),
          user: adminUser,
          authMethod: "admin_password",
        })
        .deleteCustomGalleryImage({ id: image.id }),
    ).resolves.toEqual({ success: true });

    expect(mocks.deleteImage).not.toHaveBeenCalled();
  });

  it("restores the R2 object if deleting its gallery record fails", async () => {
    const db = createDb();
    const image = {
      id: 4,
      imageKey: "custom-gallery/123e4567-e89b-12d3-a456-426614174000.jpg",
    };
    db.query.customGalleryImages.findFirst.mockResolvedValue(image);
    db.query.customGalleryImages.findMany
      .mockResolvedValueOnce([{ id: image.id }])
      .mockResolvedValueOnce([{ id: image.id }]);
    db.delete.mockReturnValue({
      where: vi.fn().mockRejectedValue(new Error("database unavailable")),
    });
    mocks.getDb.mockReturnValue(db);
    mocks.getPrivateImage.mockResolvedValue({
      body: new Uint8Array([1, 2, 3]),
      contentType: "image/jpeg",
    });
    mocks.deleteImage.mockResolvedValue(undefined);
    mocks.uploadPrivateImage.mockResolvedValue(image.imageKey);

    await expect(
      adminRouter
        .createCaller({
          req: new Request("http://localhost/api/trpc"),
          resHeaders: new Headers(),
          user: adminUser,
          authMethod: "admin_password",
        })
        .deleteCustomGalleryImage({ id: image.id }),
    ).rejects.toMatchObject({ code: "INTERNAL_SERVER_ERROR" });

    expect(mocks.uploadPrivateImage).toHaveBeenCalledWith(
      Buffer.from([1, 2, 3]),
      image.imageKey,
      "image/jpeg",
    );
  });

  it("removes an unpersisted custom-request image after database failure", async () => {
    const db = createDb();
    const failure = new Error("database write failed");
    db.query.customers.findFirst.mockResolvedValue({
      id: 12,
      email: customerUser.email,
    });
    db.insert.mockReturnValue({
      values: vi.fn().mockReturnValue({
        $returningId: vi.fn().mockRejectedValue(failure),
      }),
    });
    db.query.customOrderRequests.findFirst.mockResolvedValue(undefined);
    mocks.getDb.mockReturnValue(db);
    mocks.deleteImage.mockResolvedValue(undefined);

    const photoKey =
      "custom-requests/users/7/123e4567-e89b-12d3-a456-426614174000.jpg";
    await expect(
      customRequestRouter
        .createCaller({
          req: new Request("http://localhost/api/trpc"),
          resHeaders: new Headers(),
          user: customerUser,
          authMethod: "email_otp",
        })
        .submit({
          description: "A custom request description",
          photoKey,
        }),
    ).rejects.toThrow("database write failed");

    expect(mocks.deleteImage).toHaveBeenCalledWith(photoKey);
  });
});
