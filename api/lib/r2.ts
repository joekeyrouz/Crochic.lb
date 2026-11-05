import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

const accountId = process.env.R2_ACCOUNT_ID;
const accessKeyId = process.env.R2_ACCESS_KEY_ID;
const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
const bucketName = process.env.R2_BUCKET;
const publicUrl = process.env.R2_PUBLIC_URL?.replace(/\/+$/, "");

if (!accountId || !accessKeyId || !secretAccessKey || !bucketName) {
  throw new Error("Missing Cloudflare R2 environment variables");
}

const r2 = new S3Client({
  region: "auto",
  endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
  credentials: { accessKeyId, secretAccessKey },
});

// Existing public product-image upload. Keep its behavior unchanged.
export async function uploadImage(
  buffer: Buffer,
  key: string,
  contentType: string,
) {
  if (!publicUrl) {
    throw new Error("R2_PUBLIC_URL is required for public image uploads");
  }

  await r2.send(
    new PutObjectCommand({
      Bucket: bucketName,
      Key: key,
      Body: buffer,
      ContentType: contentType,
    }),
  );

  return `${publicUrl}/${key.split("/").map(encodeURIComponent).join("/")}`;
}

// Private customer inspiration-image upload.
export async function uploadPrivateImage(
  buffer: Buffer,
  key: string,
  contentType: string,
) {
  await r2.send(
    new PutObjectCommand({
      Bucket: bucketName,
      Key: key,
      Body: buffer,
      ContentType: contentType,
    }),
  );

  return key;
}

// Temporary private image URL. Default expiration: 5 minutes.
export async function getPrivateImageUrl(key: string, expiresIn = 300) {
  const command = new GetObjectCommand({
    Bucket: bucketName,
    Key: key,
  });

  return getSignedUrl(r2, command, { expiresIn });
}

export async function getPrivateImage(key: string) {
  const response = await r2.send(
    new GetObjectCommand({
      Bucket: bucketName,
      Key: key,
    }),
  );

  if (!response.Body) {
    throw new Error("Stored image has no response body");
  }

  return {
    body: await response.Body.transformToByteArray(),
    contentType: response.ContentType,
  };
}

export async function deleteImage(key: string) {
  await r2.send(
    new DeleteObjectCommand({
      Bucket: bucketName,
      Key: key,
    }),
  );
}
