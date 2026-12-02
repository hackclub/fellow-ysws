import "server-only";
import { randomUUID } from "node:crypto";
import { DeleteObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { env } from "@/lib/env";

export function screenshotStoreConfig() {
  const { R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET, R2_PUBLIC_URL, R2_ENDPOINT } = env();
  const endpoint = R2_ENDPOINT || (R2_ACCOUNT_ID && `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`);
  if (!endpoint || !R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY || !R2_BUCKET || !R2_PUBLIC_URL) return null;
  return { endpoint, bucket: R2_BUCKET, accessKeyId: R2_ACCESS_KEY_ID, secretAccessKey: R2_SECRET_ACCESS_KEY };
}

function screenshotClient() {
  const config = screenshotStoreConfig();
  if (!config) throw new Error("Screenshot storage is unavailable");
  const client = new S3Client({
    endpoint: config.endpoint,
    region: "auto",
    credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey },
  });
  return { client, bucket: config.bucket };
}

export async function putScreenshot(bytes: Buffer): Promise<string> {
  const { client, bucket } = screenshotClient();
  const key = `screenshots/${randomUUID()}.webp`;
  try {
    await client.send(new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: bytes,
      ContentType: "image/webp",
      CacheControl: "public, max-age=31536000, immutable",
    }));
    return key;
  } finally {
    client.destroy();
  }
}

export async function deleteScreenshot(key: string) {
  const { client, bucket } = screenshotClient();
  try {
    await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
  } finally {
    client.destroy();
  }
}

export function screenshotUrl(key?: string | null): string | null {
  const base = env().R2_PUBLIC_URL;
  return key && base ? `${base.replace(/\/+$/, "")}/${key}` : null;
}
