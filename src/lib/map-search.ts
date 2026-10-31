import { z } from "zod";

// The router parses unquoted query values as JSON numbers. Normalize both link formats.
export const mapSearchSchema = z.object({
  action: z.enum(["locate", "search"]).optional().catch(undefined),
  parcel: z.union([z.string(), z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)])
    .transform((value) => String(value)).optional().catch(undefined),
});