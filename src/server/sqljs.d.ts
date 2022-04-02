declare module 'sql.js' {
  export interface SqlJsStatement {
    bind(values?: unknown[]): boolean;
    step(): boolean;
    getAsObject(params?: unknown[]): Record<string, unknown>;
    run(values?: unknown[]): void;
    free(): boolean;
  }

  export interface Database {
    run(sql: string, params?: unknown[]): Database;
    prepare(sql: string, params?: unknown[]): SqlJsStatement;
    export(): Uint8Array;
    close(): void;
  }

  export interface SqlJsStatic {
    Database: new (data?: ArrayLike<number> | Buffer | null) => Database;
  }

  export default function initSqlJs(config?: {
    locateFile?: (file: string) => string;
    wasmBinary?: Uint8Array | Buffer;
  }): Promise<SqlJsStatic>;
}
