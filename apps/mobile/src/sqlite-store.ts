import { CapacitorSQLite, SQLiteConnection, type SQLiteDBConnection } from '@capacitor-community/sqlite';
export interface SqlDatabase {
 execute(sql: string,transaction?:boolean): Promise<unknown>;
 run(sql: string, values?: unknown[], transaction?: boolean): Promise<unknown>;
 query(sql: string, values?: unknown[]): Promise<{ values?: Record<string, unknown>[] }>;
}
export async function openDatabase(): Promise<SqlDatabase> {
 const sqlite = new SQLiteConnection(CapacitorSQLite);
 const db: SQLiteDBConnection = await sqlite.createConnection('cue_club_v1', false, 'no-encryption', 1, false);
 await db.open();
 return db as SqlDatabase;
}
