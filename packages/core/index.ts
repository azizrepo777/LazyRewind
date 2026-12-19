import { z } from "zod";
const sensitive =
  /pass|otp|one.?time|verification|security|secret|token|session|auth|card|credit|debit|cc(?:number|num|exp|name|csc)|cv[vdc]|csc|cvc|pin\b|payment|bank|iban|routing|account|ssn|social.security|private|sensitive|billing|code|login|expir|2fa|mfa|api.?key|username/i;
export function safeMetadata(value: string) {
  return (
    !sensitive.test(value) && !sensitive.test(value.replace(/[^a-z]/gi, ""))
  );
}
export const draft = z
  .string()
  .max(16000)
  .refine(
    (v) =>
      !/(?:\d[ -]?){12,}|^\s*\d{3,10}\s*$|bearer\s|[a-z0-9_+/-]{32}|eyJ\w+\.|(?:token|password|secret|otp|api.key)\s*[:=]/i.test(
        v,
      ),
  );
export const hash = z.string().regex(/^[a-f0-9]{64}$/);
export const field = z.strictObject({
  id: z
    .string()
    .regex(/^[a-zA-Z][\w-]{0,63}$/)
    .refine(safeMetadata),
  fingerprint: hash,
  context: hash.optional(),
  kind: z
    .enum(["text", "textarea", "checkbox", "select", "radio", "plaintext"])
    .optional(),
});
export const edit = z.strictObject({ field, value: draft });
export const message = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("save"), page: hash, edit }),
  z.strictObject({ type: z.literal("lookup"), page: hash }),
  z.strictObject({
    type: z.literal("badge"),
    page: hash,
    count: z.number().int().min(0).max(100),
  }),
]);
export const revision = edit.extend({
  version: z.literal(1),
  time: z.number().int().nonnegative(),
  sequence: z.number().int().positive(),
});
export type Revision = z.infer<typeof revision>;
export const reading = z.strictObject({ documentId: z.uuid(), value: draft });
export const plan = z.strictObject({
  type: z.literal("restore"),
  documentId: z.uuid(),
  page: hash,
  field,
  before: draft,
  after: draft,
  expires: z.number().int(),
});
export async function digest(value: string) {
  const data = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );
  return Array.from(new Uint8Array(data), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");
}
export function latest(history: Revision[]) {
  const seen = new Set<string>();
  return history.filter(
    ({ field: { fingerprint: f } }) => !seen.has(f) && !!seen.add(f),
  );
}
export const limit = 100;
export const lifetime = 7 * 86400000;
export function append(
  history: Revision[],
  change: z.infer<typeof edit>,
  time: number,
): Revision[] {
  const prev = history.find(
    (r) => r.field.fingerprint === change.field.fingerprint,
  );
  if (prev?.value === change.value) return history;
  return [
    {
      ...change,
      time,
      version: 1 as const,
      sequence: (history[0]?.sequence ?? 0) + 1,
    },
    ...history,
  ].slice(0, limit);
}

// Compare Unicode code points so a shared surrogate never splits a character.
export function difference(before: string, after: string) {
  const a = Array.from(before),
    b = Array.from(after);
  let start = 0,
    end = 0;
  while (start < a.length && a[start] === b[start]) start++;
  while (
    end < Math.min(a.length, b.length) - start &&
    a[a.length - 1 - end] === b[b.length - 1 - end]
  )
    end++;
  return {
    prefix: a.slice(0, start).join(""),
    removed: a.slice(start, a.length - end).join(""),
    added: b.slice(start, b.length - end).join(""),
    suffix: a.slice(a.length - end).join(""),
  };
}
export function adjacent(rows: Revision[], row: Revision, live: string) {
  const versions = rows.filter(
    (r) => r.field.fingerprint === row.field.fingerprint,
  );
  const matches = versions.filter((r) => r.value === live);
  if (matches.length !== 1) return;
  const index = versions.indexOf(matches[0]!);
  return { older: versions[index + 1], newer: versions[index - 1] };
}

// Edges point to a recorded predecessor. Baselines have no inverse.
export const step = z.strictObject({ before: revision, after: revision });
export type Step = z.infer<typeof step>;
