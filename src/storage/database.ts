import Database from "better-sqlite3";
import { readFileSync, mkdirSync, existsSync } from "node:fs";
import { join } from "node:path";

const DATA_DIR = join(process.cwd(), "data");
const DB_PATH = join(DATA_DIR, "aerofix.db");
const SCHEMA_PATH = join(process.cwd(), "src", "storage", "schema.sql");

/**
 * Dev 환경(HMR)에서의 DB 연결 leak 방지를 위해 globalThis에 바인딩.
 */
const globalStore = globalThis as unknown as {
	__aerofix_db?: Database.Database;
};

export function getDb(): Database.Database {
	if (globalStore.__aerofix_db) return globalStore.__aerofix_db;

	if (!existsSync(DATA_DIR)) {
		mkdirSync(DATA_DIR, { recursive: true });
	}

	const db = new Database(DB_PATH);
	db.pragma("journal_mode = WAL");
	db.pragma("foreign_keys = ON");

	const schema = readFileSync(SCHEMA_PATH, "utf-8");
	db.exec(schema);

	globalStore.__aerofix_db = db;
	return db;
}

export function closeDb(): void {
	if (globalStore.__aerofix_db) {
		globalStore.__aerofix_db.close();
		globalStore.__aerofix_db = undefined;
	}
}

export function getDbPath(): string {
	return DB_PATH;
}
