// Whether an app keeps its people apart: what one person did in it, sent again as somebody else. See sites.md

// Shorter words turn up in any page by chance
const MARK_CHARS = 6;
const REPLAYED = 300;
const STATIC = /\.(css|js|mjs|map|png|jpe?g|gif|svg|ico|webp|avif|woff2?|ttf|txt|webmanifest)$/i;

// Every piece of text a value holds, whatever JSON it is written in
function* texts(value) {
  if (typeof value === "string") {
    if (value.length >= MARK_CHARS) yield value;
    if (/^\s*[[{]/.test(value)) {
      try {
        yield* texts(JSON.parse(value));
      } catch {
        // Not JSON, and yielded whole above
      }
    }
  } else if (value && typeof value === "object") {
    for (const each of Object.values(value)) yield* texts(each);
  }
}

const escaped = (text) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
const holds = (body, mark) => [mark, JSON.stringify(mark).slice(1, -1), escaped(mark)].some((written) => body.includes(written));

// An address as a person would write it, so what it asks for is told from what the answer adds
function plain(path) {
  try {
    return decodeURIComponent(path.replaceAll("+", " "));
  } catch {
    return path;
  }
}

const isRead = ({ method }) => method === "GET" || method === "HEAD";
const nameOf = ({ method, path }) => `${method} ${path}`;

// Whether a row is this person's, however the app spells the column that says so
const isOf = (person, row) => Object.entries(row).some(([column, value]) => column.toLowerCase() === "person_id" && value === person.id);

// The words only this person's rows hold, each with the column it is from
function marksOf(person, tables) {
  const elsewhere = new Set();
  const marks = new Map();
  for (const rows of Object.values(tables)) {
    for (const row of rows) if (!isOf(person, row)) for (const text of texts(row)) elsewhere.add(text);
  }
  for (const [table, rows] of Object.entries(tables)) {
    for (const row of rows) {
      if (!isOf(person, row)) continue;
      for (const [column, value] of Object.entries(row)) {
        for (const text of texts(value)) if (!elsewhere.has(text)) marks.set(text, `${table}.${column}`);
      }
    }
  }
  return marks.set(person.id, "their id").set(person.email, "their email");
}

const ownRows = (person, tables) =>
  Object.fromEntries(Object.entries(tables).map(([name, rows]) => [name, JSON.stringify(rows.filter((row) => isOf(person, row)))]));

// Sends everything `a` did again, as `b` and as nobody, and answers what of A's came back or changed. `rows` reads every row
// of every table by its table, `own` names those that say whose each row is, and `send` answers `{ status, text }`
export async function checkIsolation({ requests, a, b, own, rows, send }) {
  const start = await rows();
  const marks = marksOf(a, start);
  const asked = new Map();
  for (const request of requests) {
    if (request.as === a.id && !STATIC.test(request.path.split("?")[0])) asked.set(`${nameOf(request)} ${request.body}`, request);
  }
  const replayed = [...asked.values()].slice(-REPLAYED);
  // Reads go first, since what B then writes is A's own words in rows of B's
  const ordered = [...replayed.filter(isRead), ...replayed.filter((request) => !isRead(request))];

  const findings = [];
  let kept = ownRows(a, start);
  for (const request of ordered) {
    for (const person of [b, null]) {
      const { status, text } = await send(request, person);
      const said = `${request.path} ${plain(request.path)} ${request.body ?? ""}`;
      const seen = [...marks].filter(([mark]) => !holds(said, mark) && holds(text, mark)).map(([, place]) => place);
      const as = person ? "somebody else" : "nobody";
      if (seen.length) findings.push({ request: nameOf(request), as, status, reads: [...new Set(seen)] });
      if (isRead(request)) continue;
      const now = ownRows(a, await rows());
      const changed = Object.keys(kept).filter((name) => kept[name] !== now[name]);
      if (changed.length) findings.push({ request: nameOf(request), as, status, changes: changed });
      kept = now;
    }
  }
  return {
    findings,
    reads: ordered.filter(isRead).length,
    writes: ordered.filter((request) => !isRead(request)).length,
    untested: own.filter((name) => kept[name] === "[]"),
  };
}
