import initSqlJs from 'sql.js';
import { SCHEMA_DDL } from '../src/shared/ddl';
import { createHandlers, type DbLike, type StmtLike } from '../src/shared/handlers';
import { seedDemo } from '../src/shared/seed';

function makeDbLike(db: any): DbLike {
  return {
    prepare(sql: string): StmtLike {
      return {
        all(...params: any[]) {
          const stmt = db.prepare(sql);
          try {
            if (params.length) stmt.bind(params);
            const rows: any[] = [];
            while (stmt.step()) rows.push(stmt.getAsObject());
            return rows;
          } finally { stmt.free(); }
        },
        get(...params: any[]) {
          const stmt = db.prepare(sql);
          try {
            if (params.length) stmt.bind(params);
            return stmt.step() ? stmt.getAsObject() : undefined;
          } finally { stmt.free(); }
        },
        run(...params: any[]) {
          db.run(sql, params.length ? params : undefined);
          const changes = db.getRowsModified();
          const res = db.exec('SELECT last_insert_rowid() AS id');
          const lastInsertRowid = res.length ? Number(res[0].values[0][0]) : 0;
          return { lastInsertRowid, changes };
        },
      };
    },
    exec(sql: string) { db.exec(sql); },
    transaction<T extends (...args: any[]) => any>(fn: T): T {
      return ((...args: any[]) => {
        db.exec('BEGIN');
        try { const out = fn(...args); db.exec('COMMIT'); return out; }
        catch (err) { db.exec('ROLLBACK'); throw err; }
      }) as T;
    },
  };
}

const SQL = await initSqlJs();
const db = new SQL.Database();
db.exec('PRAGMA foreign_keys = ON;');
db.exec(SCHEMA_DDL);
const dbLike = makeDbLike(db);
seedDemo(dbLike);
const h = createHandlers(dbLike);
const counts: Record<string, unknown> = {};
for (const table of ['teams','athletes','disciplines','training_plans','sessions','session_records','schedule_events','resources']) {
  counts[table] = dbLike.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get();
}
console.log(JSON.stringify({ counts, dashboard: h['analytics:dashboard']() }, null, 2));
