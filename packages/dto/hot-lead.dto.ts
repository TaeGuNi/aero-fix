import { z } from "zod/v4";

export const HotLeadDtoSchema = z.object({
	nNumber: z.string(),
	isHotLead: z.boolean(),
	dealScore: z.number().nullable().optional(),
	reasons: z.string().nullable(),
	contactFound: z.boolean(),
	contactEmail: z.string().nullable(),
	contactName: z.string().nullable(),
	emailSent: z.boolean(),
	emailSentDate: z.string().nullable(),
	response: z.string(),
	notes: z.string().nullable(),
});
export type HotLeadDto = z.infer<typeof HotLeadDtoSchema>;
