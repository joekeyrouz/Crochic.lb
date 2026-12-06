import { randomUUID } from "node:crypto";
import type { Context } from "hono";
import { eq } from "drizzle-orm";
import { authenticateRequest } from "./auth";
import { customGalleryImages } from "@db/schema";
import { getDb } from "./queries/connection";
import {
  deleteImage,
  getPrivateImage,
  getPrivateImageUrl,
  uploadPrivateImage,
} from "./lib/r2";

const MAX_IMAGE_SIZE = 5 * 1024 * 1024;

const IMAGE_TYPES = {
  "image/jpeg": {
    extension: "jpg",
    matches: (bytes: Uint8Array) =>
      bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff,
  },
  "image/png": {
    extension: "png",
    matches: (bytes: Uint8Array) =>
      bytes.length >= 8 &&
      bytes
        .subarray(0, 8)
        .every(
          (byte, index) =>
            byte === [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a][index],
        ),
  },
  "image/webp": {
    extension: "webp",
    matches: (bytes: Uint8Array) =>
      bytes.length >= 12 &&
      String.fromCharCode(...bytes.subarray(0, 4)) === "RIFF" &&
      String.fromCharCode(...bytes.subarray(8, 12)) === "WEBP",
  },
  "image/gif": {
    extension: "gif",
    matches: (bytes: Uint8Array) =>
      bytes.length >= 6 &&
      ["GIF87a", "GIF89a"].includes(
        String.fromCharCode(...bytes.subarray(0, 6)),
      ),
  },
} as const;

async function isAdminSession(context: Context) {
  try {
    const session = await authenticateRequest(context.req.raw.headers);
    return (
      session.user.role === "admin" && session.authMethod === "admin_password"
    );
  } catch (error) {
    if (
      error instanceof Error &&
      [
        "No session cookie found.",
        "Invalid session token.",
        "Session user no longer exists.",
        "Session token has been revoked.",
      ].includes(error.message)
    ) {
      return false;
    }

    throw error;
  }
}

export async function uploadCustomGalleryImage(context: Context) {
  if (!(await isAdminSession(context))) {
    return context.json({ error: "Admin sign-in required." }, 401);
  }

  let formData: FormData;
  try {
    formData = await context.req.formData();
  } catch {
    return context.json({ error: "Invalid image upload." }, 400);
  }

  const image = formData.get("image");
  if (!(image instanceof File)) {
    return context.json({ error: "Choose an image file to upload." }, 400);
  }

  if (image.size === 0 || image.size > MAX_IMAGE_SIZE) {
    return context.json(
      { error: "Image must be between 1 byte and 5 MB." },
      400,
    );
  }

  const type = IMAGE_TYPES[image.type as keyof typeof IMAGE_TYPES];
  if (!type) {
    return context.json({ error: "Use a JPEG, PNG, WebP, or GIF image." }, 400);
  }

  const bytes = new Uint8Array(await image.arrayBuffer());
  if (!type.matches(bytes)) {
    return context.json(
      { error: "The selected file is not a valid image of that type." },
      400,
    );
  }

  const imageKey = `custom-gallery/${randomUUID()}.${type.extension}`;

  try {
    await uploadPrivateImage(Buffer.from(bytes), imageKey, image.type);
    return context.json({ imageKey });
  } catch (error) {
    console.error("Custom gallery image upload failed:", error);
    return context.json(
      { error: "Image upload failed. Please try again." },
      500,
    );
  }
}

export async function discardCustomGalleryImage(context: Context) {
  if (!(await isAdminSession(context))) {
    return context.json({ error: "Admin sign-in required." }, 401);
  }

  let body: { imageKey?: unknown };
  try {
    body = await context.req.json();
  } catch {
    return context.json({ error: "Invalid image cleanup request." }, 400);
  }

  const imageKey = body.imageKey;
  if (
    typeof imageKey !== "string" ||
    !/^custom-gallery\/[0-9a-f-]{8}-[0-9a-f-]{4}-[0-9a-f-]{4}-[0-9a-f-]{4}-[0-9a-f-]{12}\.(jpg|png|webp|gif)$/.test(
      imageKey,
    )
  ) {
    return context.json({ error: "Invalid gallery image." }, 400);
  }

  const existingImage = await getDb().query.customGalleryImages.findFirst({
    where: eq(customGalleryImages.imageKey, imageKey),
    columns: { id: true },
  });
  if (existingImage) {
    return context.json(
      { error: "This image is already attached to the gallery." },
      409,
    );
  }

  try {
    await deleteImage(imageKey);
    return context.json({ success: true });
  } catch (error) {
    console.error("Custom gallery image cleanup failed:", error);
    return context.json(
      { error: "The unused image could not be removed." },
      500,
    );
  }
}

export async function getPublishedCustomGalleryImage(context: Context) {
  const id = Number(context.req.param("id"));
  if (!Number.isSafeInteger(id) || id < 1) {
    return context.json({ error: "Image not found." }, 404);
  }

  const image = await getDb().query.customGalleryImages.findFirst({
    where: eq(customGalleryImages.id, id),
    columns: { imageKey: true, isPublished: true },
  });

  if (
    !image?.isPublished ||
    !image.imageKey.startsWith("custom-gallery/")
  ) {
    return context.json({ error: "Image not found." }, 404);
  }

  const storedImage = await getPrivateImage(image.imageKey);
  context.header("Cache-Control", "no-store");
  context.header("X-Content-Type-Options", "nosniff");
  return context.body(Buffer.from(storedImage.body), 200, {
    "Content-Type": storedImage.contentType || "application/octet-stream",
  });
}

export async function getAdminCustomGalleryImage(context: Context) {
  if (!(await isAdminSession(context))) {
    return context.json({ error: "Admin sign-in required." }, 401);
  }

  const id = Number(context.req.param("id"));
  if (!Number.isSafeInteger(id) || id < 1) {
    return context.json({ error: "Image not found." }, 404);
  }

  const image = await getDb().query.customGalleryImages.findFirst({
    where: eq(customGalleryImages.id, id),
    columns: { imageKey: true },
  });

  if (!image?.imageKey.startsWith("custom-gallery/")) {
    return context.json({ error: "Image not found." }, 404);
  }

  context.header("Cache-Control", "no-store");
  context.header("X-Content-Type-Options", "nosniff");
  return context.redirect(await getPrivateImageUrl(image.imageKey), 302);
}
