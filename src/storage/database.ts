import initSqlJs, { type Database as SqlJsDb } from "sql.js";
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";

const DEFAULT_DATA_DIR = join(process.cwd(), "data");
const DEFAULT_DB_PATH = join(DEFAULT_DATA_DIR, "aerofix.db");
const DB_PATH = process.env.AEROFIX_DB_PATH ?? DEFAULT_DB_PATH;
const DB_DIR = dirname(DB_PATH);
const SCHEMA_PATH = join(process.cwd(), "src", "storage", "schema.sql");

// ─── better-sqlite3 호환 래퍼 ─────────────────────────

// SAFETY: better-sqlite3 호환 API. 호출부에서 `as RowType[]`로 캐스팅하여 사용.
// 각 호출부의 SAFETY 주석이 캐스팅의 안전성을 증명.
interface PreparedResult {
	run(...args: unknown[]): void;
	// SAFETY: unknown[] 반환 — 호출부에서 Zod 검증 또는 SAFETY 주석으로 캐스팅 증명
	all(...args: unknown[]): unknown[];
	get(...args: unknown[]): unknown;
}

/** better-sqlite3 API와 1:1 호환되는 sql.js 래퍼 */
export class SqliteWrapper {
	constructor(private db: SqlJsDb) {}

	prepare(sql: string): PreparedResult {
		const db = this.db;
		return {
			run: (...args: unknown[]): void => {
				const params = resolveParams(args);
				db.run(sql, params);
			},
			all: (...args: unknown[]): Record<string, unknown>[] => {
				const params = resolveParams(args);
				const stmt = db.prepare(sql);
				if (params) stmt.bind(params);
				const results: Record<string, unknown>[] = [];
				while (stmt.step()) {
					results.push(stmt.getAsObject() as Record<string, unknown>);
				}
				stmt.free();
				return results;
			},
			get: (...args: unknown[]): Record<string, unknown> | undefined => {
				const params = resolveParams(args);
				const stmt = db.prepare(sql);
				if (params) stmt.bind(params);
				const result = stmt.step()
					? (stmt.getAsObject() as Record<string, unknown>)
					: undefined;
				stmt.free();
				return result;
			},
		};
	}

	exec(sql: string): void {
		this.db.run(sql);
	}

	pragma(directive: string): void {
		this.db.run(`PRAGMA ${directive}`);
	}

	transaction<T extends (...args: unknown[]) => unknown>(fn: T): T {
		const db = this.db;
		const wrapped = (...args: unknown[]) => {
			db.run("BEGIN");
			try {
				const result = fn(...args);
				db.run("COMMIT");
				return result;
			} catch (err) {
				db.run("ROLLBACK");
				throw err;
			}
		};
		// SAFETY: wrapped는 fn과 동일한 시그니처를 가짐
		return wrapped as unknown as T;
	}

	close(): void {
		this.db.close();
	}

	/** DB를 파일에 저장 */
	save(): void {
		const data = this.db.export();
		writeFileSync(DB_PATH, Buffer.from(data));
	}
}

/** named params(@key) 또는 positional params를 sql.js 형식으로 변환 */
function resolveParams(
	args: unknown[],
): Record<string, unknown> | unknown[] | undefined {
	if (args.length === 0) return undefined;
	if (
		args.length === 1 &&
		typeof args[0] === "object" &&
		args[0] !== null &&
		!Array.isArray(args[0])
	) {
		const obj = args[0] as Record<string, unknown>;
		const prefixed: Record<string, unknown> = {};
		for (const [key, value] of Object.entries(obj)) {
			prefixed[`@${key}`] = value;
		}
		return prefixed;
	}
	return args;
}

// ─── Singleton DB 관리 ────────────────────────────────

const globalStore = globalThis as unknown as {
	__aerofix_db?: SqliteWrapper;
	__aerofix_db_promise?: Promise<SqliteWrapper>;
};

async function initializeDb(): Promise<SqliteWrapper> {
	if (!existsSync(DB_DIR)) {
		mkdirSync(DB_DIR, { recursive: true });
	}

	// Why: Docker 환경에서 sql.js가 WASM 파일 경로를 올바르게 찾지 못하므로
	// wasmBinary로 직접 Buffer를 주입
	const wasmPath = join(
		process.cwd(),
		"node_modules",
		"sql.js",
		"dist",
		"sql-wasm.wasm",
	);
	const wasmBinary = readFileSync(wasmPath);
	const SQL = await initSqlJs({ wasmBinary });
	let db: SqlJsDb;

	if (existsSync(DB_PATH)) {
		const buffer = readFileSync(DB_PATH);
		db = new SQL.Database(buffer);
	} else {
		db = new SQL.Database();
	}

	const wrapper = new SqliteWrapper(db);
	wrapper.pragma("journal_mode = WAL");
	wrapper.pragma("foreign_keys = ON");

	const schema = readFileSync(SCHEMA_PATH, "utf-8");
	wrapper.exec(schema);

	return wrapper;
}

/** async 초기화 후 DB 반환 — 최초 1회만 WASM 로드 */
export async function getDb(): Promise<SqliteWrapper> {
	if (globalStore.__aerofix_db) return globalStore.__aerofix_db;

	if (!globalStore.__aerofix_db_promise) {
		globalStore.__aerofix_db_promise = initializeDb().then((wrapper) => {
			globalStore.__aerofix_db = wrapper;
			return wrapper;
		});
	}

	return globalStore.__aerofix_db_promise;
}

export async function closeDb(): Promise<void> {
	if (globalStore.__aerofix_db) {
		globalStore.__aerofix_db.save();
		globalStore.__aerofix_db.close();
		globalStore.__aerofix_db = undefined;
		globalStore.__aerofix_db_promise = undefined;
	}
}

export function getDbPath(): string {
	return DB_PATH;
}
