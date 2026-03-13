import { NextResponse } from "next/server";
import { getDashboardStats } from "../../../src/storage/repository";

export async function GET() {
	try {
		const stats = await getDashboardStats();
		return NextResponse.json(stats);
	} catch (err) {
		return NextResponse.json(
			{ error: err instanceof Error ? err.message : String(err) },
			{ status: 500 },
		);
	}
}
