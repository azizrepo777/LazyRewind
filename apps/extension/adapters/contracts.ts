import { draft, field, hash, limit, plan } from "@lazy/core";
import { z } from "zod";

export type Field = z.infer<typeof field>;
const fieldMatch = z.strictObject({
  field,
  live: field.nullable(),
  value: draft.nullable(),
  match: z.enum(["exact", "missing", "ambiguous"]),
  reason: z.string().max(256),
});
export const prepared = z.strictObject({
  documentId: z.uuid(),
  fields: fieldMatch.array().max(limit),
});
const ids = field.shape.id.array().max(limit);
export const applied = z.strictObject({
  status: z.enum(["verified", "stale", "rolled-back", "partial"]),
  verified: ids,
  failed: ids,
  rolledBack: ids,
});
const operation = z.strictObject({ field, before: draft, after: draft });
export const requests = z.discriminatedUnion("type", [
  plan,
  z.strictObject({ type: z.literal("read"), page: hash, field }),
  z.strictObject({ type: z.literal("discover"), page: hash }),
  z.strictObject({
    type: z.literal("prepare"),
    page: hash,
    fields: field.array().min(1).max(limit),
  }),
  z.strictObject({
    type: z.literal("apply"),
    page: hash,
    documentId: z.uuid(),
    expires: z.number().int(),
    operations: operation.array().min(1).max(limit),
  }),
]);
export type Prepared = z.infer<typeof prepared>;
export type Applied = z.infer<typeof applied>;
export type Match = z.infer<typeof fieldMatch>;
export type Operation = z.infer<typeof operation>;
