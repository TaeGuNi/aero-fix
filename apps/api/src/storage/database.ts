import { PrismaPg } from "@prisma/adapter-pg";
import pg from "pg";
import { PrismaClient } from "../../generated/prisma/client.js";

// ─── Singleton Prisma Client ─────────────────────────

const globalStore = globalThis as unknown as {
	__aerofix_prisma?: PrismaClient;
};

/** Prisma Client 싱글톤 반환 */
export function getPrisma(): PrismaClient {
	if (!globalStore.__aerofix_prisma) {
		const connectionString =
			process.env.DATABASE_URL ?? "postgresql://aerofix:aerofix_dev@localhost:5432/aerofix";
		const pool = new pg.Pool({ connectionString });
		const adapter = new PrismaPg(pool);
		globalStore.__aerofix_prisma = new PrismaClient({ adapter });
	}
	return globalStore.__aerofix_prisma;
}

/** Prisma 연결 종료 */
export async function closePrisma(): Promise<void> {
	if (globalStore.__aerofix_prisma) {
		await globalStore.__aerofix_prisma.$disconnect();
		globalStore.__aerofix_prisma = undefined;
	}
}
