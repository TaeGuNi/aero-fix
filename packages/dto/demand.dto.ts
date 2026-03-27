import { z } from "zod/v4";

export const DemandSignalSchema = z.object({
	engineType: z.string(),
	sdrCount12m: z.number(),
	adCount: z.number(),
	demandLevel: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]),
});
export type DemandSignal = z.infer<typeof DemandSignalSchema>;

export const DemandResponseSchema = z.object({
	signals: z.array(DemandSignalSchema),
});
export type DemandResponse = z.infer<typeof DemandResponseSchema>;
