// A small in-memory stand-in for the parts of the Supabase query builder the
// operator route endpoints use. Tables are plain arrays of rows; unique
// rules can be declared per table so a duplicate insert fails like Postgres
// (error code 23505). Embeds like `operator:operators(id, display_name)` are
// resolved from `<name>_id` columns.

type Row = Record<string, unknown>;
type Filter = (row: Row) => boolean;

export type FakeDb = {
  tables: Record<string, Row[]>;
  unique: Record<string, string[][]>;
  /** Column defaults, added to rows made by upsert. */
  defaults: Record<string, Row>;
  from: (table: string) => Query;
};

let counter = 0;
const newId = () => `id-${++counter}`;

class Query {
  private filters: Filter[] = [];
  private mode: "select" | "insert" | "update" | "delete" = "select";
  private payload: Row[] = [];
  private patch: Row = {};
  private wantRows = false;
  private columns = "*";
  private countMode = false;
  private headOnly = false;
  private limitN: number | null = null;
  private rangeOf: [number, number] | null = null;
  private orders: { col: string; asc: boolean }[] = [];

  private db: FakeDb;
  private table: string;

  constructor(db: FakeDb, table: string) {
    this.db = db;
    this.table = table;
  }

  select(columns = "*", opts?: { count?: string; head?: boolean }) {
    if (this.mode !== "select") this.wantRows = true;
    this.columns = columns;
    this.countMode = Boolean(opts?.count);
    this.headOnly = Boolean(opts?.head);
    return this;
  }
  insert(rows: Row | Row[]) { this.mode = "insert"; this.payload = Array.isArray(rows) ? rows : [rows]; return this; }
  upsert(row: Row, opts: { onConflict: string; ignoreDuplicates?: boolean }) {
    const cols = opts.onConflict.split(",");
    const rows = this.rows();
    const existing = rows.find((r) => cols.every((c) => r[c] === row[c]));
    if (!existing) rows.push({ id: newId(), created_at: new Date().toISOString(), ...this.db.defaults[this.table], ...row });
    else if (!opts.ignoreDuplicates) Object.assign(existing, row);
    return Promise.resolve({ data: null, error: null });
  }
  update(patch: Row) { this.mode = "update"; this.patch = patch; return this; }
  delete() { this.mode = "delete"; return this; }
  eq(col: string, value: unknown) { this.filters.push((r) => r[col] === value); return this; }
  neq(col: string, value: unknown) { this.filters.push((r) => r[col] !== value); return this; }
  gte(col: string, value: unknown) { this.filters.push((r) => String(r[col]) >= String(value)); return this; }
  is(col: string, value: null) { this.filters.push((r) => (r[col] ?? null) === value); return this; }
  lte(col: string, value: unknown) { this.filters.push((r) => r[col] != null && String(r[col]) <= String(value)); return this; }
  lt(col: string, value: unknown) { this.filters.push((r) => r[col] != null && String(r[col]) < String(value)); return this; }
  gt(col: string, value: unknown) { this.filters.push((r) => r[col] != null && String(r[col]) > String(value)); return this; }
  not(col: string, op: string, value: unknown) {
    if (op === "is" && value === null) this.filters.push((r) => r[col] != null);
    else if (op === "in" && typeof value === "string") {
      const list = value.replace(/^\(|\)$/g, "").split(",");
      this.filters.push((r) => !list.includes(String(r[col])));
    } else throw new Error(`fake not(${op}) unsupported`);
    return this;
  }
  in(col: string, values: unknown[]) { this.filters.push((r) => values.includes(r[col])); return this; }
  or(expr: string) {
    const parts = expr.split(",").map((p) => p.split("."));
    this.filters.push((r) =>
      parts.some(([col, op, ...rest]) => {
        const v = rest.join(".").replace(/^"(.*)"$/, "$1");
        if (op === "eq") return String(r[col]) === v;
        if (op === "not" && v === "is.null") return r[col] !== null && r[col] !== undefined;
        return false;
      })
    );
    return this;
  }
  order(col: string, opts?: { ascending?: boolean }) { this.orders.push({ col, asc: opts?.ascending !== false }); return this; }
  range(from: number, to: number) { this.rangeOf = [from, to + 1]; return this; }
  limit(n: number) { this.limitN = n; return this; }
  maybeSingle() { return this.run().then((r) => ({ ...r, data: Array.isArray(r.data) ? r.data[0] ?? null : r.data })); }
  single() { return this.run().then((r) => ({ ...r, data: Array.isArray(r.data) ? r.data[0] ?? null : r.data })); }
  then<T>(resolve: (v: { data: unknown; error: unknown; count?: number }) => T, reject?: (e: unknown) => T) {
    return this.run().then(resolve, reject);
  }

  private rows() { return (this.db.tables[this.table] ??= []); }
  private matches(row: Row) { return this.filters.every((f) => f(row)); }

  private embed(row: Row): Row {
    const out: Row = { ...row };
    const re = /(\w+):(\w+)\(([^)]*)\)/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(this.columns))) {
      const [, alias, target] = m;
      const fk = row[`${alias}_id`];
      out[alias] = (this.db.tables[target] ?? []).find((t) => t.id === fk) ?? null;
    }
    return out;
  }

  private async run(): Promise<{ data: unknown; error: unknown; count?: number }> {
    const rows = this.rows();
    if (this.mode === "insert") {
      const created: Row[] = [];
      for (const raw of this.payload) {
        const row: Row = { id: newId(), created_at: new Date().toISOString(), ...raw };
        for (const cols of this.db.unique[this.table] ?? []) {
          if ([...rows, ...created].some((r) => cols.every((c) => r[c] === row[c]))) {
            return { data: null, error: { code: "23505", message: `duplicate ${cols.join(",")}` } };
          }
        }
        created.push(row);
      }
      rows.push(...created);
      return { data: this.wantRows ? created.map((r) => this.embed(r)) : null, error: null };
    }
    if (this.mode === "update") {
      const hit = rows.filter((r) => this.matches(r));
      hit.forEach((r) => Object.assign(r, this.patch));
      return { data: this.wantRows ? hit : null, error: null };
    }
    if (this.mode === "delete") {
      const keep = rows.filter((r) => !this.matches(r));
      this.db.tables[this.table] = keep;
      return { data: null, error: null };
    }
    let out = rows.filter((r) => this.matches(r));
    for (const o of [...this.orders].reverse()) {
      out = [...out].sort((a, b) => (String(a[o.col] ?? "") < String(b[o.col] ?? "") ? -1 : String(a[o.col] ?? "") > String(b[o.col] ?? "") ? 1 : 0) * (o.asc ? 1 : -1));
    }
    const count = out.length;
    if (this.rangeOf) out = out.slice(...this.rangeOf);
    if (this.limitN !== null) out = out.slice(0, this.limitN);
    if (this.headOnly) return { data: null, error: null, count };
    return { data: out.map((r) => this.embed(r)), error: null, count: this.countMode ? count : undefined };
  }
}

/** What save_route_stops() does in Postgres (db/migrations/2026_12_27_stop_prices.sql). */
export function saveRouteStops(db: FakeDb, args: Record<string, unknown>) {
  const routeId = args.p_route_id;
  const old = (db.tables.route_stops ??= []).filter((s) => s.route_id === routeId);
  const kept = new Set<unknown>();
  const next = (args.p_stops as Row[]).map((stop, index) => {
    const free = old.filter((s) => !kept.has(s.id));
    const same = free.find((s) => s.label === stop.label) ?? free.find((s) => stop.place && s.place === stop.place);
    const id = same?.id ?? newId();
    kept.add(id);
    return { id, route_id: routeId, position: index + 1, label: stop.label, place: stop.place ?? null, minutes_after_start: stop.minutesAfterStart, fare_from_start: stop.fareFromStart ?? null };
  });
  db.tables.route_stops = [...db.tables.route_stops.filter((s) => s.route_id !== routeId), ...next];
  const route = db.tables.routes.find((r) => r.id === routeId);
  if (route && args.p_fare !== undefined) Object.assign(route, { fare: args.p_fare, arrival_minutes: args.p_arrival_minutes, pending_stops: null, pending_fare: null });
  return { data: null, error: null };
}

export function createFakeDb(seed: Record<string, Row[]> = {}, unique: Record<string, string[][]> = {}, defaults: Record<string, Row> = {}): FakeDb {
  const db: FakeDb = {
    tables: Object.fromEntries(Object.entries(seed).map(([k, v]) => [k, v.map((r) => ({ ...r }))])),
    unique,
    defaults,
    from: (table: string) => new Query(db, table),
  };
  return db;
}
