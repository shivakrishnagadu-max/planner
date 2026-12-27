/**
 * Azure Blob Storage for photos. The container is private; clients get short-lived read-only SAS
 * URLs. With a connection string (local Azurite / key-based) we sign with the account key; with
 * managed identity we sign with a user-delegation key, so no storage keys exist in the app.
 */
import {
  BlobSASPermissions,
  BlobServiceClient,
  generateBlobSASQueryParameters,
  SASProtocol,
  StorageSharedKeyCredential,
  type ContainerClient,
  type UserDelegationKey,
} from '@azure/storage-blob';
import { DefaultAzureCredential } from '@azure/identity';
import { config, storageConfigured } from './config';
import { unavailable } from './errors';

let service: BlobServiceClient | undefined;
let sharedKey: StorageSharedKeyCredential | undefined;
let container: ContainerClient | undefined;
let delegation: { key: UserDelegationKey; expires: number } | undefined;
let ensured = false;

function client(): BlobServiceClient {
  if (service) return service;
  if (!storageConfigured()) throw unavailable('Photo storage is not configured');
  if (config.storage.connectionString) {
    // Azurite's well-known development account (public, documented by Microsoft).
    const conn =
      config.storage.connectionString === 'UseDevelopmentStorage=true'
        ? 'DefaultEndpointsProtocol=http;AccountName=devstoreaccount1;AccountKey=Eby8vdM02xNOcqFlqUwJPLlmEtlCDXJ1OUzFT50uSRZ6IFsuFq2UVErCz4I6tq/K1SZFPTOtr/KBHBeksoGMGw==;BlobEndpoint=http://127.0.0.1:10000/devstoreaccount1;'
        : config.storage.connectionString;
    service = BlobServiceClient.fromConnectionString(conn);
    const cs = Object.fromEntries(
      conn.split(';').filter(Boolean).map((p) => {
        const i = p.indexOf('=');
        return [p.slice(0, i), p.slice(i + 1)];
      }),
    );
    if (cs.AccountName && cs.AccountKey) sharedKey = new StorageSharedKeyCredential(cs.AccountName, cs.AccountKey);
  } else {
    service = new BlobServiceClient(config.storage.accountUrl!, new DefaultAzureCredential());
  }
  return service;
}

export async function photos(): Promise<ContainerClient> {
  container ??= client().getContainerClient(config.storage.photosContainer ?? 'photos');
  if (!ensured) {
    await container.createIfNotExists(); // private by default (no public access)
    ensured = true;
  }
  return container;
}

export async function putBlob(path: string, data: Buffer, contentType: string) {
  const c = await photos();
  await c.getBlockBlobClient(path).uploadData(data, {
    blobHTTPHeaders: { blobContentType: contentType, blobCacheControl: 'private, max-age=900' },
  });
}

export async function deleteBlobs(paths: (string | null | undefined)[]) {
  const c = await photos();
  await Promise.all(paths.filter(Boolean).map((p) => c.deleteBlob(p!, { deleteSnapshots: 'include' }).catch(() => undefined)));
}

/** Like deleteBlobs but fails loudly (except already-gone blobs) so account
 * deletion never silently orphans photos. */
export async function deleteBlobsStrict(paths: (string | null | undefined)[]) {
  const c = await photos();
  const results = await Promise.allSettled(
    paths.filter(Boolean).map((p) => c.deleteBlob(p!, { deleteSnapshots: 'include' })),
  );
  const failures = results.filter(
    (r): r is PromiseRejectedResult =>
      r.status === 'rejected' && (r.reason as { statusCode?: number })?.statusCode !== 404,
  );
  if (failures.length) throw new Error(`Photo deletion failed for ${failures.length} file(s); account not deleted`);
}

export async function readBlob(path: string): Promise<Buffer> {
  const c = await photos();
  return c.getBlobClient(path).downloadToBuffer();
}

async function userDelegationKey(): Promise<UserDelegationKey> {
  const now = Date.now();
  if (delegation && delegation.expires - now > 30 * 60_000) return delegation.key;
  const expires = now + 6 * 3600_000;
  const key = await client().getUserDelegationKey(new Date(now - 5 * 60_000), new Date(expires));
  delegation = { key, expires };
  return key;
}

/** Read-only SAS URL valid for `config.storage.sasMinutes`. */
export async function signedUrl(path: string): Promise<string> {
  const c = await photos();
  const startsOn = new Date(Date.now() - 2 * 60_000);
  // Round expiry to 5 minutes so URLs (and the browser cache) stay stable between renders.
  const bucket = 5 * 60_000;
  const expiresOn = new Date(Math.ceil((Date.now() + config.storage.sasMinutes * 60_000) / bucket) * bucket);
  const params = {
    containerName: c.containerName,
    blobName: path,
    permissions: BlobSASPermissions.parse('r'),
    startsOn,
    expiresOn,
    // Azure endpoints are HTTPS; only local Azurite (http://127.0.0.1) needs HTTP allowed,
    // otherwise its SAS validation rejects the signed URL with 403 in integration tests.
    protocol: c.getBlobClient(path).url.startsWith('https://') ? SASProtocol.Https : SASProtocol.HttpsAndHttp,
  };
  const sas = sharedKey
    ? generateBlobSASQueryParameters(params, sharedKey)
    : generateBlobSASQueryParameters(params, await userDelegationKey(), client().accountName);
  return `${c.getBlobClient(path).url}?${sas.toString()}`;
}
