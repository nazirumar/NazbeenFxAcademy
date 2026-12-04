import "server-only";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";

/**
 * Neon Object Storage (S3-compatible) adapter.
 *
 * `neon env pull` injects the standard AWS_* variables (endpoint, region,
 * branch-scoped credentials), so the AWS SDK picks them up automatically. Neon
 * requires path-style addressing. Every caller treats a `null` config as
 * "storage not configured" and reports that state truthfully.
 *
 * Bucket objects are private: bytes are only ever served through the app's
 * ownership/access-checked download routes.
 */

export interface ObjectStorageConfig {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
}

export function getObjectStorageConfig(
  env: NodeJS.ProcessEnv = process.env,
): ObjectStorageConfig | null {
  const endpoint = env.AWS_ENDPOINT_URL_S3 ?? env.STORAGE_ENDPOINT;
  const region = env.AWS_REGION ?? env.STORAGE_REGION;
  const accessKeyId = env.AWS_ACCESS_KEY_ID ?? env.STORAGE_ACCESS_KEY_ID;
  const secretAccessKey = env.AWS_SECRET_ACCESS_KEY ?? env.STORAGE_SECRET_ACCESS_KEY;
  const inlineBucket = env.STORAGE_BUCKET;
  if (!endpoint || !region || !accessKeyId || !secretAccessKey) return null;
  // `neon.ts` declares the branch bucket as `uploads`; only assume it when the
  // Neon endpoint is in use (never for arbitrary S3 endpoints).
  const bucket = inlineBucket ?? (env.AWS_ENDPOINT_URL_S3 ? "uploads" : null);
  if (!bucket) return null;
  return { endpoint, region, bucket, accessKeyId, secretAccessKey };
}

export function objectStorageConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return getObjectStorageConfig(env) !== null;
}

const globalForS3 = globalThis as unknown as {
  neonS3?: { signature: string; client: S3Client };
};

function clientFor(config: ObjectStorageConfig): S3Client {
  const signature = `${config.endpoint}|${config.region}|${config.accessKeyId}`;
  if (globalForS3.neonS3?.signature === signature) return globalForS3.neonS3.client;
  const client = new S3Client({
    endpoint: config.endpoint,
    region: config.region,
    forcePathStyle: true, // required by Neon Object Storage
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
  });
  globalForS3.neonS3 = { signature, client };
  return client;
}

export async function putObject(
  key: string,
  bytes: Uint8Array,
  options: { contentType?: string } = {},
): Promise<void> {
  const config = getObjectStorageConfig();
  if (!config) throw new Error("storage_not_configured");
  await clientFor(config).send(
    new PutObjectCommand({
      Bucket: config.bucket,
      Key: key,
      Body: bytes,
      ContentType: options.contentType,
    }),
  );
}

export async function getObject(key: string): Promise<Uint8Array | null> {
  const config = getObjectStorageConfig();
  if (!config) throw new Error("storage_not_configured");
  try {
    const result = await clientFor(config).send(
      new GetObjectCommand({ Bucket: config.bucket, Key: key }),
    );
    if (!result.Body) return null;
    return new Uint8Array(await result.Body.transformToByteArray());
  } catch (error) {
    const name = (error as { name?: string }).name;
    if (name === "NoSuchKey" || name === "NotFound" || name === "404") return null;
    throw error;
  }
}

export async function deleteObject(key: string): Promise<void> {
  const config = getObjectStorageConfig();
  if (!config) throw new Error("storage_not_configured");
  await clientFor(config)
    .send(new DeleteObjectCommand({ Bucket: config.bucket, Key: key }))
    .catch(() => undefined);
}
