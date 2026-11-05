import { randomUUID } from "node:crypto";
import type { Context } from "hono";
import { authenticateRequest } from "./auth";
import { uploadPrivateImage } from "./lib/r2";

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

export async function uploadCustomRequestImage(context: Context) {
  let session;

  try {
    session = await authenticateRequest(context.req.raw.headers);
  } catch {
    return context.json({ error: "Please sign in to upload an image." }, 401);
  }

  if (session.user.role !== "user") {
    return context.json({ error: "Customer sign-in is required." }, 403);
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

  const key = `custom-requests/users/${session.user.id}/${randomUUID()}.${type.extension}`;

  try {
    await uploadPrivateImage(Buffer.from(bytes), key, image.type);
    return context.json({ photoKey: key });
  } catch (error) {
    console.error("Custom request image upload failed:", error);
    return context.json(
      { error: "Image upload failed. Please try again." },
      500,
    );
  }
}
