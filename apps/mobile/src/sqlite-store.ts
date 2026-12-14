import { CapacitorSQLite, SQLiteConnection, type SQLiteDBConnection } from '@capacitor-community/sqlite';
export interface SqlDatabase {
 execute(sql: string,transaction?:boolean): Promise<unknown>;
 run(sql: string, values?: unknown[], transaction?: boolean): Promise<unknown>;
 query(sql: string, values?: unknown[]): Promise<{ values?: Record<string, unknown>[] }>;
}
/** The database of the first (and, on Free, only) club on this phone. */
export const DEFAULT_DB = 'cue_club_v1';
/**
 * The native plugin keeps a connection open after the web page reloads (switching club reloads the page),
 * but the new page has lost its handle to it. Close any such leftover so the database can be opened again.
 * Only called when nothing in this page has the database open.
 */
async function dropStaleConnection(name: string) {
 try { await CapacitorSQLite.closeConnection({ database: name, readonly: false }); } catch { /* no leftover connection */ }
}
export async function openDatabase(name: string = DEFAULT_DB): Promise<SqlDatabase> {
 await dropStaleConnection(name);
 const sqlite = new SQLiteConnection(CapacitorSQLite);
 const db: SQLiteDBConnection = await sqlite.createConnection(name, false, 'no-encryption', 1, false);
 await db.open();
 return db as SqlDatabase;
}
/** Opens a second club's database for a short job and always closes it again. Never use it on the club that is open. */
export async function withDatabase<T>(name: string, job: (db: SqlDatabase) => Promise<T>): Promise<T> {
 await dropStaleConnection(name);
 const sqlite = new SQLiteConnection(CapacitorSQLite);
 const db: SQLiteDBConnection = await sqlite.createConnection(name, false, 'no-encryption', 1, false);
 await db.open();
 try { return await job(db as SqlDatabase); }
 finally { try { await db.close(); } catch { /* already closed */ } try { await sqlite.closeConnection(name, false); } catch { /* not tracked */ } }
}
