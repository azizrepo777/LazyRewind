import { limit, revision, type Revision } from "./index";
import { z } from "zod";
const encoder = new TextEncoder();
const history = revision.array().max(limit);
const envelope = z.strictObject({
  version: z.literal(2),
  iv: z.instanceof(Uint8Array).refine((v) => v.length === 12),
  cipher: z.instanceof(ArrayBuffer),
});
export type Envelope = z.infer<typeof envelope>;
export function generateKey() {
  return crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, [
    "encrypt",
    "decrypt",
  ]);
}
function parameters(origin: string, page: string, iv: Uint8Array<ArrayBuffer>) {
  return {
    name: "AES-GCM",
    iv,
    additionalData: encoder.encode(JSON.stringify([2, origin, page])),
  };
}
export async function seal(
  key: CryptoKey,
  origin: string,
  page: string,
  rows: Revision[],
): Promise<Envelope> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const bytes = encoder.encode(JSON.stringify(history.parse(rows)));
  const cipher = await crypto.subtle.encrypt(
    parameters(origin, page, iv),
    key,
    bytes,
  );
  return { version: 2, iv, cipher };
}
export async function unseal(
  key: CryptoKey,
  origin: string,
  page: string,
  data: unknown,
) {
  const { iv, cipher } = envelope.parse(data);
  const bytes = await crypto.subtle.decrypt(
    parameters(origin, page, new Uint8Array(iv)),
    key,
    cipher,
  );
  return history.parse(JSON.parse(new TextDecoder().decode(bytes)));
}

// Separate associated-data namespace keeps a workspace envelope from being
// substituted for a revision list, even on the same page.
export async function wrapWorkspace(
  key: CryptoKey,
  origin: string,
  page: string,
  data: unknown,
): Promise<Envelope> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const bytes = encoder.encode(JSON.stringify(data));
  if (bytes.byteLength > 4 * 1024 * 1024)
    throw Error("Workspace exceeds 4 MiB. Remove older checkpoints.");
  const cipher = await crypto.subtle.encrypt(
    parameters(origin, "workspace/" + page, iv),
    key,
    bytes,
  );
  return { version: 2, iv, cipher };
}
export async function openWorkspace(
  key: CryptoKey,
  origin: string,
  page: string,
  data: unknown,
): Promise<unknown> {
  const { iv, cipher } = envelope.parse(data);
  const bytes = await crypto.subtle.decrypt(
    parameters(origin, "workspace/" + page, new Uint8Array(iv)),
    key,
    cipher,
  );
  return JSON.parse(new TextDecoder().decode(bytes));
}
