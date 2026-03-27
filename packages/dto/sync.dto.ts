import { z } from "zod/v4";

export const SyncResponseSchema = z.object({
	status: z.enum(["ok", "error"]),
	durationSeconds: z.number().optional(),
	error: z.string().optional(),
	logs: z.array(z.string()),
});
export type SyncResponse = z.infer<typeof SyncResponseSchema>;
