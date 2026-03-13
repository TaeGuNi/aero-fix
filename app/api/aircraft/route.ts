import { NextResponse } from "next/server";
import { findAircraftWithLeads } from "../../../src/storage/repository";

export async function GET(request: Request) {
	const { searchParams } = new URL(request.url);

	try {
		const rows = await findAircraftWithLeads({
			engineType: searchParams.get("engine") ?? "CFM56-7B",
			status: searchParams.get("status") ?? undefined,
			minAge: Number.parseInt(searchParams.get("minAge") ?? "0", 10),
			minParkedDays: Number.parseInt(
				searchParams.get("minParkedDays") ?? "0",
				10,
			),
			ownerCategory: searchParams.get("ownerCategory") ?? undefined,
			hotOnly: searchParams.get("hotOnly") === "true",
		});

		return NextResponse.json({
			count: rows.length,
			aircraft: rows,
		});
	} catch (err) {
		return NextResponse.json(
			{ error: err instanceof Error ? err.message : String(err) },
			{ status: 500 },
		);
	}
}
