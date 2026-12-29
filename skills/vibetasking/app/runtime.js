// What an app that carries data runs inside: `env.DB`, `env.FILES` and `env.PERSON` around the app's own Worker.
// `env.DB` reaches the signed in person's own rows and `env.DB.everyone` reaches all of them. See sites.md

import { personIn, SESSION_HEADER } from "./access.js";

// The session value of a request nobody signed in to, which owns no row
const NOBODY = "-";

const INTERNAL = /^(_vt_|_cf_|sqlite_|pragma_)/;
const VERBS = new Set(["select", "values", "insert", "update", "delete", "replace"]);

// Words of a FROM that stand before a bracket without calling anything
const NO_CALL = new Set(["join", "using"]);

// The functions of SQLite that answer rows, so a FROM may name them
const ROWS_OF = new Set(["json_each", "json_tree", "jsonb_each", "jsonb_tree"]);

// How many statements' changes one message to the platform carries, and how many rows of each. The platform collects by
// itself whatever a request leaves behind
const STATEMENTS_PER_POST = 20;
const POSTS_PER_REQUEST = 20;
const ROWS_PER_STATEMENT = 50;

const LOAD_STATE =
  "SELECT structure, epoch, tables, views, statement, watched, limit_bytes, file_limit_bytes, files_bytes FROM _vt_state";
const OPEN =
  "UPDATE _vt_state SET person_id = ?1, statement = statement + 1, structure = CASE WHEN structure = ?2 THEN structure ELSE -1 END";
const CLOSE = "UPDATE _vt_state SET person_id = NULL";
// The constraint OPEN breaks when the database's structure moved on since this Worker last read it
const MOVED_ON = "_vt_structure";

// The rows each statement changed, the first few of them beside how many there were
const LIST_CHANGES = `
  SELECT statement, watch, "table", event, count, key, record, old_record FROM (
    SELECT *, count(*) OVER (PARTITION BY statement, watch) AS count,
      row_number() OVER (PARTITION BY statement, watch ORDER BY id) AS place
    FROM _vt_changes WHERE statement BETWEEN ?1 AND ?2
  ) WHERE place <= ${ROWS_PER_STATEMENT} ORDER BY statement, watch, place`;

export class DataError extends Error {
  constructor(message, status = 500) {
    super(message);
    this.name = "DataError";
    this.status = status;
  }
}

// Every form a piece of a statement may take, each ending where SQLite's own tokenizer ends it. ocean/utilities/sites/sql.py
// holds the same forms
const FORM = new RegExp(
  [
    /(?<space>[ \t\n\f\r]+|--[^\n]*|\/\*[^]*?\*\/)/,
    /(?<string>'[^']*(?:''[^']*)*'(?!'))/,
    /(?<name>"[^"]*(?:""[^"]*)*"(?!")|`[^`]*(?:``[^`]*)*`(?!`)|\[[^\]]*\])/,
    /(?<blob>[xX]'(?:[0-9a-fA-F]{2})*')/,
    /(?<number>(?:0[xX][0-9a-fA-F]+(?:_[0-9a-fA-F]+)*|(?:[0-9]+(?:_[0-9]+)*(?:\.(?:[0-9]+(?:_[0-9]+)*)?)?|\.[0-9]+(?:_[0-9]+)*)(?:[eE][+-]?[0-9]+(?:_[0-9]+)*)?)(?![.0-9A-Za-z_$\u0080-\u{10ffff}]))/u,
    /(?<param>\?[0-9]*)/,
    /(?<word>(?![xX]')[\p{L}_][\p{L}\p{M}\p{N}_$]*)/u,
    /(?<mark>->>|->|<=|>=|<>|<<|>>|!=|==|\|\||\/(?!\*)|[-+*%=<>|&~(),.;])/,
  ]
    .map((form) => form.source)
    .join("|"),
  "uy",
);

// SQLite tells names apart by their letters from A to Z alone
const lower = (text) => text.replace(/[A-Z]+/g, (letters) => letters.toLowerCase());

// Splits SQL the way SQLite does, comments dropped, so a name is found however it is quoted. Whatever is none of the forms is
// refused, since SQLite may read it as something else
export function tokens(sql) {
  if (typeof sql !== "string") throw new DataError("A statement is text.");
  if (sql.includes("\0") || !sql.isWellFormed()) throw new DataError("The statement holds a null or broken character.");
  const found = [];
  let depth = 0;
  for (let start = 0; start < sql.length; ) {
    FORM.lastIndex = start;
    const groups = FORM.exec(sql)?.groups;
    if (!groups) {
      const char = String.fromCodePoint(sql.codePointAt(start));
      if (`'"\`[/`.includes(char)) throw new DataError(`The statement has an unclosed ${char === "/" ? "comment" : char}.`);
      throw new DataError(`The statement holds ${JSON.stringify(char)} where SQL has no use for it. Values go in as ? with bind.`);
    }
    const end = FORM.lastIndex;
    const kind = Object.keys(groups).find((name) => groups[name] !== undefined);
    const text = groups[kind];
    if (kind !== "space") {
      if (text === ")") depth -= 1;
      if (depth < 0) throw new DataError("The statement closes a bracket it never opened.");
      const quote = kind === "string" || kind === "name" ? text[0] : "";
      const inner = quote ? text.slice(1, -1) : text;
      const value = quote && quote !== "[" ? inner.replaceAll(quote + quote, quote) : inner;
      found.push({ kind, value: lower(value), start, end, depth });
      if (text === "(") depth += 1;
    }
    start = end;
  }
  if (depth) throw new DataError("The statement leaves a bracket open.");
  return found;
}

const isWord = (token, value) => token?.kind === "word" && token.value === value;
const isMark = (token, value) => token?.kind === "mark" && token.value === value;
// Whether SQLite could take a token for the name of something, which it does of a string too
const isName = (token) => ["word", "name", "string"].includes(token?.kind);

// Where the verb of a statement stands, past the WITH it may open on, -1 for none
function verbAt(all) {
  if (all[0].kind !== "word") return -1;
  return all[0].value === "with" ? all.findIndex((token) => !token.depth && token.kind === "word" && VERBS.has(token.value)) : 0;
}

// Refuses what no request may run, answering the statement's verb and its text without the closing semicolon
export function inspect(sql) {
  const all = tokens(sql);
  while (isMark(all.at(-1), ";")) all.pop();
  if (!all.length) throw new DataError("The statement is empty.");
  if (all.some((token) => isMark(token, ";"))) throw new DataError("One statement at a time. Use DB.batch for several.");

  const at = verbAt(all);
  const verb = all[at]?.value;
  if (!VERBS.has(verb)) {
    throw new DataError("A request only reads and writes rows. A change of structure is a numbered file in migrations/.");
  }
  all.forEach((token, place) => {
    if (!isName(token)) return;
    if (INTERNAL.test(token.value)) throw new DataError(`${token.value} belongs to the platform.`);
    if ((token.value === "main" || token.value === "temp") && isMark(all[place + 1], ".")) {
      throw new DataError(`Name the table without ${token.value} in front.`);
    }
    // The function of the same name stands before a bracket, the conflict clause never does
    if (isWord(token, "replace") && (verb === "replace" || (isWord(all[place - 1], "or") && !isMark(all[place + 1], "(")))) {
      throw new DataError("REPLACE deletes the row it finds. Use INSERT ... ON CONFLICT (...) DO UPDATE SET ... instead.");
    }
  });
  return { verb, at, all, text: sql.slice(all[0].start, all.at(-1).end), writes: verb !== "select" && verb !== "values" };
}

const quoted = (name) => `"${name.replaceAll('"', '""')}"`;

// The first place after `from`, inside the same brackets, where one of the words stands, or where those brackets close.
// SQLite keeps these words for itself, so none of them names anything there
function nextOf(all, from, words) {
  const { depth } = all[from];
  let at = from + 1;
  while (at < all.length && all[at].depth >= depth && !(all[at].depth === depth && all[at].kind === "word" && words.has(all[at].value))) {
    at += 1;
  }
  return at;
}

const isCall = (all, at) => isName(all[at]) && isMark(all[at + 1], "(") && !(all[at].kind === "word" && NO_CALL.has(all[at].value));

const ENDS = new Set(["returning", "order", "limit"]);
const CONFLICT_ENDS = new Set([...ENDS, "on"]);
const WHERE = new Set(["where"]);
const FROM = new Set(["from"]);

const NONE = new Set();
const QUERY = new Set(["select", "values", "with"]);

// Whether an UPDATE joins the tables of its FROM by a condition or a function, brackets that only group them included. A
// query of its own in brackets joins apart from the table the statement changes
function joined(all, from, to) {
  for (let i = from + 1; i < to; i += 1) {
    if (isWord(all[i], "on") || isCall(all, i)) return true;
    if (isMark(all[i], "(") && all[i + 1].kind === "word" && QUERY.has(all[i + 1].value)) i = nextOf(all, i + 1, NONE);
  }
  return false;
}

// What to add to a write so it looks at nobody else's rows, as [place, text] pairs. A condition tried on someone else's row
// tells what it holds by failing or by taking long, so it stands behind the test of whose row it is in one CASE, whose order
// SQLite keeps. The database's own triggers hold the write too, once its conditions and new values are worked out
function fences({ verb, at, all }, sql, kinds, views, personId) {
  const unclear = new DataError(`Write ${verb.toUpperCase()} with its table right after it.`);
  let next = isWord(all[at + 1], "or") ? at + 3 : at + 1;
  if (verb !== "update") {
    if (!isWord(all[next], verb === "insert" ? "into" : "from")) throw unclear;
    next += 1;
  }
  const target = all[next];
  if (!isName(target) || isMark(all[next + 1], ".")) throw unclear;
  if (kinds.get(target.value) !== "person") return [];
  // A trigger of the app's may take a view's new row, and writes it under its own table's triggers
  const isView = Object.keys(views).some((name) => lower(name) === target.value);
  if (isView && verb !== "insert") throw new DataError(`${target.value} is a view. Change the table it reads.`);
  const called = isWord(all[next + 1], "as") ? all[next + 2] : target;
  if (!isName(called)) throw unclear;
  const mine = `${sql.slice(called.start, called.end)}.person_id = '${personId}'`;

  const upserts = verb === "insert";
  const starts = upserts ? all.flatMap((token, i) => (i > next && !token.depth && isWord(token, "update") ? [i] : [])) : [next];
  return starts.flatMap((start) => {
    const end = nextOf(all, start, upserts ? CONFLICT_ENDS : ENDS);
    const where = nextOf(all, start, WHERE);
    const picks = Math.min(where, end);
    let from = verb === "update" ? nextOf(all, start, FROM) : picks;
    // The one of IS DISTINCT FROM names no table
    while (from < picks && isWord(all[from - 1], "distinct")) from = nextOf(all, from, FROM);
    // A condition that joins the tables beside the one it changes is tried before the fence is
    if (joined(all, from, picks)) {
      throw new DataError("Say how the tables of an UPDATE ... FROM join in its WHERE, without ON or a function in its FROM.");
    }
    const last = all[end - 1].end;
    if (where >= end) return [[last, ` WHERE ${mine}`]];
    return [
      [all[where].end, ` ${mine} AND CASE WHEN ${mine} THEN (`],
      [last, ") END"],
    ];
  });
}

// Rewrites a statement so every table kept per person holds only that person's rows. SQLite itself resolves each name to
// the narrowed table, whatever the statement says, and MATERIALIZED works that table out before anything else looks at it.
// A view over such tables is put in as its own query, which then reads the narrowed ones
export function narrowed(sql, { tables, views }, personId) {
  const found = inspect(sql);
  const { all, at, writes } = found;
  const kinds = new Map(Object.entries(tables).map(([name, kind]) => [lower(name), kind]));
  for (const { value } of all.filter(isName)) {
    if (kinds.has(value) && kinds.get(value) !== "shared" && kinds.get(value) !== "person") {
      throw new DataError(`${value} mixes several people's rows. Read it through DB.everyone, after checking who is asking.`);
    }
  }
  const own = Object.keys(tables).filter((name) => tables[name] === "person" && !Object.hasOwn(views, name));
  if (!own.length) return { sql: found.text, writes };

  const made = [
    ...own.map((name) => `${quoted(name)} AS MATERIALIZED (SELECT * FROM main.${quoted(name)} WHERE person_id = '${personId}')`),
    ...Object.entries(views).map(([name, query]) => `${quoted(name)} ${query}`),
  ].join(", ");
  const edits = writes ? fences(found, sql, kinds, views, personId) : [];
  if (all[0].value === "with") {
    const opening = isWord(all[1], "recursive") ? 1 : 0;
    // A view would read what the statement calls by the name of a table, or of a function it reads rows from, in its place
    const isTaken = ({ value }) => kinds.has(value) || ROWS_OF.has(value);
    const taken = all.find(
      (token, i) => i > opening && i < at && !token.depth && isTaken(token) && (i === opening + 1 || isMark(all[i - 1], ",")),
    )?.value;
    if (taken) {
      throw new DataError(`${taken} is a ${kinds.has(taken) ? "table of this app" : "function of SQLite"}. Give the WITH another name.`);
    }
    edits.push([all[opening].end, ` ${made},`]);
  } else {
    edits.push([all[0].start, `WITH ${made} `]);
  }

  let guarded = "";
  let from = all[0].start;
  for (const [place, text] of edits.sort(([a], [b]) => a - b)) {
    guarded += sql.slice(from, place) + text;
    from = place;
  }
  return { sql: guarded + sql.slice(from, all.at(-1).end), writes };
}

// An answer as the app gets it. D1 also counts the rows it read and the pages the whole app fills, which tell whether a row
// nobody showed is there
const answered = ({ results, success, meta }) => ({
  results,
  success,
  meta: { changes: meta.changes, last_row_id: meta.last_row_id, duration: meta.duration },
});

// The database as this Worker last saw it, shared by every request the isolate serves
let known = null;

// Holds the bindings themselves, so whatever the app is handed keeps it in a private field
class Store {
  constructor(raw, bucket, person) {
    this.raw = raw;
    this.bucket = bucket;
    this.person = person;
    // The numbers of the statements this request ran, as [first, last] pairs
    this.ran = [];
  }

  get session() {
    return this.person?.id ?? NOBODY;
  }

  learn(row) {
    if (!row) throw new DataError("This app's database is not ready.");
    const { tables, views } =
      known?.structure === row.structure ? known : { tables: JSON.parse(row.tables), views: JSON.parse(row.views) };
    known = { ...row, tables, views, database_bytes: known?.database_bytes ?? 0 };
    return known;
  }

  async state() {
    return known ?? this.learn(await this.raw.prepare(LOAD_STATE).first());
  }

  // A full app still reads and deletes, which is how it makes room
  refuseWhenFull(state, plans) {
    const full = state.limit_bytes && state.database_bytes + state.files_bytes > state.limit_bytes;
    if (full && plans.some(({ verb, writes }) => writes && verb !== "delete")) {
      throw new DataError("This app's storage is full.", 507);
    }
  }

  // Runs the statements in one transaction, each seeing only what its handle may, and runs them again when the structure
  // the rewriting relied on turns out to have moved on
  async run(statements) {
    for (let attempt = 0; ; attempt += 1) {
      const state = await this.state();
      const plans = statements.map(({ sql, params, everyone }) => {
        const { verb, writes, text } = inspect(sql);
        return { verb, writes, params, everyone, sql: everyone ? text : narrowed(sql, state, this.session).sql };
      });
      this.refuseWhenFull(state, plans);

      const writes = plans.some((plan) => plan.writes);
      const batch = [];
      const places = [];
      let numbered = 0;
      for (const plan of plans) {
        // A write for everyone is numbered too, with nobody's session to hold it to
        const guarded = plan.writes || (writes && !plan.everyone);
        if (guarded) batch.push(this.raw.prepare(OPEN).bind(plan.everyone ? null : this.session, state.structure));
        numbered += guarded ? 1 : 0;
        places.push(batch.length);
        batch.push(this.raw.prepare(plan.sql).bind(...plan.params));
        if (guarded) batch.push(this.raw.prepare(CLOSE));
      }
      batch.push(this.raw.prepare(LOAD_STATE));

      let results;
      try {
        results = await this.raw.batch(batch);
      } catch (e) {
        if (attempt === 0 && String(e.message).includes(MOVED_ON)) {
          known = null;
          continue;
        }
        throw e;
      }

      const now = this.learn(results.at(-1).results[0]);
      now.database_bytes = results.at(-1).meta?.size_after ?? now.database_bytes;
      // A read narrowed by an older structure is dropped unseen. A batch that writes checked it inside the transaction
      if (!writes && now.structure !== state.structure && plans.some((plan) => !plan.everyone)) {
        if (attempt < 2) continue;
        throw new DataError("The app is being updated. Try again.", 503);
      }
      if (numbered && now.watched) this.ran.push([now.statement - numbered + 1, now.statement]);
      return places.map((at) => answered(results[at]));
    }
  }

  // Hands the platform the rows this request changed that some agent waits on. A statement's number is its event's id, so
  // one sent twice starts nothing twice
  async flush(settings) {
    let posts = 0;
    for (const [first, last] of this.ran) {
      for (let from = first; from <= last; from += STATEMENTS_PER_POST) {
        if (posts === POSTS_PER_REQUEST) return;
        posts += 1;
        const to = Math.min(last, from + STATEMENTS_PER_POST - 1);
        const [found, state] = await this.raw.batch([
          this.raw.prepare(LIST_CHANGES).bind(from, to),
          this.raw.prepare("SELECT epoch FROM _vt_state"),
        ]);
        if (!found.results.length) continue;
        const response = await fetch(settings.changes, {
          method: "POST",
          headers: { "content-type": "application/json", authorization: `Bearer ${settings.secret}` },
          body: JSON.stringify({ epoch: state.results[0].epoch, changes: found.results }),
        });
        if (!response.ok) return;
        // A restore meanwhile counts its statements from the past again, and their rows are not handed over yet
        await this.raw
          .prepare("DELETE FROM _vt_changes WHERE statement BETWEEN ?1 AND ?2 AND (SELECT epoch FROM _vt_state) = ?3")
          .bind(from, to, state.results[0].epoch)
          .run();
      }
    }
  }
}

// What a statement says stays out of the app's reach, so the one that runs is the one that was read
class Statement {
  #store;
  #said;

  constructor(store, everyone, sql, params = []) {
    inspect(sql);
    this.#store = store;
    this.#said = Object.freeze({ everyone, sql, params });
  }

  static said(statement) {
    if (!(#said in Object(statement))) throw new DataError("DB.batch takes what DB.prepare answers.");
    return statement.#said;
  }

  bind(...params) {
    return new Statement(this.#store, this.#said.everyone, this.#said.sql, params);
  }

  async all() {
    return (await this.#store.run([this.#said]))[0];
  }

  async run() {
    return this.all();
  }

  async first(column) {
    const row = (await this.all()).results?.[0] ?? null;
    if (row === null || column === undefined) return row;
    if (!(column in row)) throw new DataError(`The row has no column ${column}.`);
    return row[column];
  }

  // Rows as arrays. A read keeps two columns that share a name, which rows as objects cannot
  async raw(options = {}) {
    const { everyone, sql, params } = this.#said;
    const { writes, text } = inspect(sql);
    if (writes) {
      const { results = [] } = await this.all();
      const rows = results.map((row) => Object.values(row));
      return options.columnNames ? [Object.keys(results[0] ?? {}), ...rows] : rows;
    }
    if (everyone) return this.#store.raw.prepare(text).bind(...params).raw(options);
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const state = await this.#store.state();
      const guarded = narrowed(sql, state, this.#store.session).sql;
      const rows = await this.#store.raw.prepare(guarded).bind(...params).raw(options);
      const now = this.#store.learn(await this.#store.raw.prepare(LOAD_STATE).first());
      if (now.structure === state.structure) return rows;
    }
    throw new DataError("The app is being updated. Try again.", 503);
  }
}

class Database {
  #store;

  constructor(store, everyone = false) {
    this.#store = store;
    this.isEveryone = everyone;
  }

  // Every row of every person. The app's code decides who is asking before it reaches for this
  get everyone() {
    return new Database(this.#store, true);
  }

  prepare(sql) {
    return new Statement(this.#store, this.isEveryone, sql);
  }

  async batch(statements) {
    const said = Array.from(statements, Statement.said);
    return said.length ? this.#store.run(said) : [];
  }

  async exec(sql) {
    const started = Date.now();
    const parts = [];
    let from = 0;
    for (const token of tokens(sql)) {
      if (token.kind !== "mark" || token.value !== ";") continue;
      parts.push(sql.slice(from, token.start));
      from = token.end;
    }
    parts.push(sql.slice(from));
    const statements = parts.filter((part) => tokens(part).length).map((part) => this.prepare(part));
    await this.batch(statements);
    return { count: statements.length, duration: Date.now() - started };
  }

  withSession() {
    return this;
  }
}

const FILE_COLUMNS = "id, key, person_id, size, type, uploaded_at";

// One page of files, those sharing a folder answered once as that folder. `place` orders two people's files of one name
const LIST_FILES = `
  WITH matching AS (
    SELECT ${FILE_COLUMNS}, ?2 <> '' AND instr(substr(key, length(?1) + 1), ?2) > 0 AS folder
    FROM _vt_files
    WHERE deleted_at IS NULL AND substr(key, 1, length(?1)) = ?1 AND (?3 OR person_id IS ?4)
  ), entries AS (
    SELECT *, substr(key, 1, length(?1) + instr(substr(key, length(?1) + 1), ?2) + length(?2) - 1) AS entry, char(1) AS place
    FROM matching WHERE folder
    UNION ALL
    SELECT *, key, char(1) || id FROM matching WHERE NOT folder
  )
  SELECT ${FILE_COLUMNS}, folder, entry, entry || place AS cursor FROM entries
  WHERE entry || place > ?5 GROUP BY entry || place ORDER BY entry || place LIMIT ?6`;

const sizeOf = (value) => {
  if (value === null) return 0;
  if (typeof value === "string") return new TextEncoder().encode(value).length;
  if (value instanceof Blob) return value.size;
  if (value instanceof ArrayBuffer || ArrayBuffer.isView(value)) return value.byteLength;
  return null;
};

// A stored object under the name the app gave it
function named(object, row) {
  return new Proxy(object, {
    get(target, property) {
      if (property === "key") return row.key;
      if (property === "personId") return row.person_id;
      const value = target[property];
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}

class Files {
  #store;

  constructor(store, everyone = false) {
    this.#store = store;
    this.isEveryone = everyone;
  }

  // The app's own files, and any person's with `{ personId }`. The app's code decides who is asking first
  get everyone() {
    return new Files(this.#store, true);
  }

  owner(options = {}) {
    if (this.isEveryone) return options.personId ?? null;
    if (!this.#store.person) throw new DataError("Nobody is signed in, so there is no one to keep the file for.", 401);
    return this.#store.person.id;
  }

  async row(key, options) {
    if (!this.isEveryone && !this.#store.person) return null;
    return this.#store.raw
      .prepare(`SELECT ${FILE_COLUMNS} FROM _vt_files WHERE key = ?1 AND person_id IS ?2 AND deleted_at IS NULL`)
      .bind(key, this.owner(options))
      .first();
  }

  async put(key, value, options = {}) {
    if (typeof key !== "string" || !key) throw new DataError("A file needs a name.");
    if (options.onlyIf) throw new DataError("FILES.put takes no onlyIf.");
    const owner = this.owner(options);
    const { limit_bytes: limit, file_limit_bytes: fileLimit, files_bytes: files, database_bytes: database } = await this.#store.state();
    const refuse = (size) => {
      if (fileLimit && size > fileLimit) throw new DataError(`A file may hold up to ${Math.floor(fileLimit / 1e6)} MB.`, 413);
      if (limit && files + database + size > limit) throw new DataError("This app's storage is full.", 507);
    };
    refuse(sizeOf(value) ?? 0);

    const id = crypto.randomUUID();
    const { personId: _, ...stored } = options;
    const object = await this.#store.bucket.put(id, value, stored);
    try {
      refuse(object.size);
      const type = object.httpMetadata?.contentType ?? null;
      const results = await this.#store.raw.batch([
        this.#store.raw
          .prepare("UPDATE _vt_files SET deleted_at = unixepoch() WHERE key = ?1 AND person_id IS ?2 AND deleted_at IS NULL")
          .bind(key, owner),
        this.#store.raw
          .prepare("INSERT INTO _vt_files (id, key, person_id, size, type, uploaded_at) VALUES (?1, ?2, ?3, ?4, ?5, unixepoch())")
          .bind(id, key, owner, object.size, type),
        this.#store.raw.prepare(LOAD_STATE),
      ]);
      this.#store.learn(results[2].results[0]);
    } catch (e) {
      await this.#store.bucket.delete(id);
      throw e;
    }
    return named(object, { key, person_id: owner });
  }

  async get(key, options = {}) {
    const row = await this.row(key, options);
    if (!row) return null;
    const { personId: _, ...read } = options;
    const object = await this.#store.bucket.get(row.id, read);
    return object && named(object, row);
  }

  async head(key, options = {}) {
    const row = await this.row(key, options);
    const object = row && (await this.#store.bucket.head(row.id));
    return object ? named(object, row) : null;
  }

  // A deleted file stays recoverable for 30 days
  async delete(keys, options = {}) {
    const owner = this.owner(options);
    const all = Array.isArray(keys) ? keys : [keys];
    if (!all.length) return;
    await this.#store.raw.batch(
      all.map((key) =>
        this.#store.raw
          .prepare("UPDATE _vt_files SET deleted_at = unixepoch() WHERE key = ?1 AND person_id IS ?2 AND deleted_at IS NULL")
          .bind(key, owner),
      ),
    );
  }

  async list({ prefix = "", limit = 1000, cursor = "", delimiter = "", personId } = {}) {
    if (!this.isEveryone && !this.#store.person) return { objects: [], delimitedPrefixes: [], truncated: false };
    const every = this.isEveryone && personId === undefined;
    const size = Math.min(Math.max(limit, 1), 1000);
    const { results } = await this.#store.raw
      .prepare(LIST_FILES)
      .bind(prefix, delimiter, every ? 1 : 0, every ? null : this.owner({ personId }), decodeURIComponent(cursor), size + 1)
      .all();

    const page = results.slice(0, size);
    const truncated = results.length > size;
    return {
      objects: page
        .filter((row) => !row.folder)
        .map((row) => ({
          key: row.key,
          size: row.size,
          uploaded: new Date(row.uploaded_at * 1000),
          httpMetadata: row.type ? { contentType: row.type } : {},
          personId: row.person_id,
        })),
      delimitedPrefixes: page.filter((row) => row.folder).map((row) => row.entry),
      truncated,
      ...(truncated ? { cursor: encodeURIComponent(page.at(-1).cursor) } : {}),
    };
  }
}

// Runs the app with its data in place of the raw bindings, and sends its row changes once every piece of its work is done.
// Whose rows it reaches comes from the session the platform signed for this app, checked here again, so no header a visitor
// sends makes them someone else
export function wrap(app, settings) {
  const isClass = typeof app === "function";
  return {
    async fetch(request, env, ctx) {
      const { [settings.database]: raw, [settings.files]: bucket, ...own } = env;
      const person = await personIn(request.headers.get(SESSION_HEADER), settings);
      const store = new Store(raw, bucket, person);
      const pending = [];
      const context = new Proxy(ctx, {
        get(target, property) {
          if (property === "waitUntil") {
            return (work) => {
              pending.push(work);
              target.waitUntil(work);
            };
          }
          const value = target[property];
          return typeof value === "function" ? value.bind(target) : value;
        },
      });
      const bound = { ...own, DB: new Database(store), FILES: new Files(store), PERSON: person };
      try {
        return isClass ? await new app(ctx, bound).fetch(request) : await app.fetch(request, bound, context);
      } catch (e) {
        if (!(e instanceof DataError) || e.status === 500) throw e;
        return new Response(e.message, { status: e.status, headers: { "content-type": "text/plain; charset=utf-8" } });
      } finally {
        ctx.waitUntil(
          (async () => {
            for (let seen = 0; seen < pending.length; ) {
              const waiting = pending.slice(seen);
              seen = pending.length;
              await Promise.allSettled(waiting);
            }
            await store.flush(settings);
          })(),
        );
      }
    },
  };
}
