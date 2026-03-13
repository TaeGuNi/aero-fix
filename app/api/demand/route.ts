import { NextResponse } from "next/server";
import { analyzeDemandSignals } from "../../../src/analyzer/demand-signal";

export async function GET() {
	try {
		const signals = await analyzeDemandSignals();
		return NextResponse.json({ signals });
	} catch (err) {
		return NextResponse.json(
			{ error: err instanceof Error ? err.message : String(err) },
			{ status: 500 },
		);
	}
}
