import { z } from "zod/v4";

export const DashboardStatsSchema = z.object({
	totalAircraft: z.number(),
	totalCfm56: z.number(),
	parkedCount: z.number(),
	storedCount: z.number().optional(),
	reducingCount: z.number(),
	hotLeadCount: z.number(),
});
export type DashboardStats = z.infer<typeof DashboardStatsSchema>;
