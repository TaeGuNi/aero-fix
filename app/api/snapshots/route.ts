import { NextResponse } from "next/server";
import { getSnapshots } from "../../../src/storage/repository";

export async function GET(request: Request) {
	const { searchParams } = new URL(request.url);
	const nNumber = searchParams.get("nNumber");

	if (!nNumber) {
		return NextResponse.json(
			{ error: "nNumber query parameter is required" },
			{ status: 400 },
		);
	}

	try {
		const snapshots = await getSnapshots(nNumber);
		return NextResponse.json({ snapshots });
	} catch (err) {
		return NextResponse.json(
			{ error: err instanceof Error ? err.message : String(err) },
			{ status: 500 },
		);
	}
}
