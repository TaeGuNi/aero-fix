import { z } from "zod/v4";

export const SnapshotSchema = z.object({
	nNumber: z.string(),
	icao24: z.string(),
	snapshotDate: z.string(),
	flightCount: z.number(),
	lastSeen: z.string().nullable(),
	callsign: z.string().nullable(),
	operatorIcao: z.string().nullable(),
});
export type Snapshot = z.infer<typeof SnapshotSchema>;

export const SnapshotsResponseSchema = z.object({
	snapshots: z.array(SnapshotSchema),
});
export type SnapshotsResponse = z.infer<typeof SnapshotsResponseSchema>;
