import { NextResponse } from "next/server";
import { generateWeeklyReport } from "../../../src/analyzer/report-generator";

export async function GET(request: Request) {
	const { searchParams } = new URL(request.url);
	const engine = searchParams.get("engine") ?? "CFM56-7B";

	try {
		const report = await generateWeeklyReport(engine);
		return NextResponse.json(report);
	} catch (err) {
		return NextResponse.json(
			{ error: err instanceof Error ? err.message : String(err) },
			{ status: 500 },
		);
	}
}
