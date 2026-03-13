declare module "sql.js" {
	export interface Database {
		run(sql: string, params?: unknown): void;
		prepare(sql: string): Statement;
		close(): void;
		export(): Uint8Array;
	}

	export interface Statement {
		bind(params?: unknown): boolean;
		step(): boolean;
		getAsObject(): Record<string, unknown>;
		free(): boolean;
	}

	export interface SqlJsStatic {
		Database: new (data?: ArrayLike<number> | Buffer | null) => Database;
	}

	export default function initSqlJs(
		config?: Record<string, unknown>,
	): Promise<SqlJsStatic>;
}
