#!/usr/bin/env node
// Runs a built app as it runs once published, on a copy of its data, with two people to be. See sites.md
//
//   node preview.mjs <built folder> [--copy <link>] [--empty] [--shared] [--port 8788] [--vars <file>]
//   node preview.mjs check [--port 8788]

import { spawn, spawnSync } from "node:child_process";
import { cp, mkdir, mkdtemp, readdir, readFile, realpath, rm, stat, writeFile } from "node:fs/promises";
import http from "node:http";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { admit, DOOR, ownSignIn, REFRESH_COOKIE, SESSION_COOKIE, withCookies } from "./access.js";
import { checkIsolation } from "./isolation.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const DATABASE = "VT_DATABASE";
const FILES = "VT_FILES";
const CONTROL = "x-vt-control";
const CONTROL_PATH = `${DOOR}control`;
const AS = "x-vt-as";

const START_SECONDS = 90;
const BODY_BYTES = 100_000_000;
const REMEMBERED = 2000;
const FILE_NAME = /^\d{4}_[\w-]+\.sql$/;
const SPA_REWRITE = /^\s*\/\*\s+\/(?:index(?:\.html)?)?\s+200!?\s*$/;
const IGNORED = ["/_worker.js", "/_routes.json", "/functions", "/.wrangler", ".DS_Store", "node_modules", ".git"];
// How a runtime older than the date the published app runs on names the newest one it knows
const NEWEST_DATE = /newest date supported by this server binary is \\?"(\d{4}-\d\d-\d\d)/;
const HOP = new Set(["connection", "keep-alive", "transfer-encoding", "content-length", "content-encoding", "location"]);

export const PEOPLE = {
  a: { id: "aaaaaaaa-0000-4000-8000-00000000000a", email: "person-a@example.com", name: "Person A" },
  b: { id: "bbbbbbbb-0000-4000-8000-00000000000b", email: "person-b@example.com", name: "Person B" },
};

const WORDS = {
  en: { title: "Who are you in this preview?", body: "The published app signs people in here. Nothing you do reaches its data.", nobody: "Nobody" },
  es: { title: "¿Quién eres en esta vista previa?", body: "La app publicada inicia sesión aquí. Nada de lo que hagas llega a sus datos.", nobody: "Nadie" },
};

class Refused extends Error {}

const exists = (path) => stat(path).then(() => true, () => false);

// ---- The app as a publish builds it ----

function wrangler(argv, options) {
  const env = { ...process.env, WRANGLER_SEND_METRICS: "false", CI: "true" };
  return { command: "wrangler", argv, options: { env, ...options } };
}

function build(argv, cwd) {
  const { command, options } = wrangler(argv, { cwd, encoding: "utf8" });
  const done = spawnSync(command, argv, options);
  if (done.error?.code === "ENOENT") throw new Refused("wrangler is not installed here.");
  if (done.status !== 0) throw new Refused(`The app does not build:\n${done.stderr || done.stdout}`);
}

async function routesOf(path) {
  const { include = [], exclude = [] } = JSON.parse(await readFile(path, "utf8"));
  return [...include, ...exclude.map((pattern) => `!${pattern}`)];
}

// The Worker a built folder runs and which paths reach it before the static files
async function entryOf(site, work, date) {
  const declared = join(site, "_routes.json");
  const advanced = join(site, "_worker.js");
  if (await exists(advanced)) {
    const main = (await stat(advanced)).isDirectory() ? join(advanced, "index.js") : advanced;
    return [main, (await exists(declared)) ? await routesOf(declared) : true];
  }
  if (await exists(join(site, "functions"))) {
    const generated = join(work, "_routes.json");
    build(
      [
        "pages", "functions", "build", join(site, "functions"), `--outdir=${join(work, "functions")}`,
        `--output-routes-path=${generated}`, `--project-directory=${site}`, `--compatibility-date=${date}`,
      ],
      work,
    );
    return [join(work, "functions", "index.js"), await routesOf((await exists(declared)) ? declared : generated)];
  }
  const main = join(work, "assets.js");
  await writeFile(main, "export default { fetch: (request, env) => env.ASSETS.fetch(request) };\n");
  return [main, false];
}

async function dropSpaRewrite(site) {
  const path = join(site, "_redirects");
  if (!(await exists(path))) return false;
  const lines = (await readFile(path, "utf8")).replace(/\r?\n$/, "").split(/\r?\n/);
  const kept = lines.filter((line) => !SPA_REWRITE.test(line));
  if (kept.length === lines.length) return false;
  if (kept.some((line) => line.trim() && !line.trimStart().startsWith("#"))) await writeFile(path, `${kept.join("\n")}\n`);
  else await rm(path);
  return true;
}

// The config a publish gives the app's Worker, by the same rules
export async function configOf(site, work, date) {
  const [main, workerFirst] = await entryOf(site, work, date);
  const spa = (await dropSpaRewrite(site)) || !(await exists(join(site, "404.html")));
  await writeFile(join(site, ".assetsignore"), `\n${IGNORED.join("\n")}\n`, { flag: "a" });
  const assets = {
    directory: site,
    binding: "ASSETS",
    html_handling: "auto-trailing-slash",
    not_found_handling: spa ? "single-page-application" : "404-page",
  };
  if (workerFirst && workerFirst.length !== 0) assets.run_worker_first = workerFirst;
  return { name: "preview", main, compatibility_date: date, assets };
}

// The app inside the runtime that holds its data, with a door only this program knows to read and fill its database
async function wrapped(config, work, settings, control) {
  const entry = join(work, "data.js");
  const runtime = JSON.stringify(await realpath(join(HERE, "runtime.js")));
  await writeFile(
    entry,
    `import app from ${JSON.stringify(config.main)};
import { wrap } from ${runtime};
const inner = wrap(app, ${JSON.stringify(settings)});
export default {
  async fetch(request, env, ctx) {
    if (request.headers.get(${JSON.stringify(CONTROL)}) !== ${JSON.stringify(control)}) return inner.fetch(request, env, ctx);
    const { statements = [], file } = await request.json();
    if (file) await env.${FILES}.put(file.file, Uint8Array.from(atob(file.content), (char) => char.charCodeAt(0)), { httpMetadata: { contentType: file.type ?? undefined } });
    if (!statements.length) return Response.json([]);
    const db = env.${DATABASE};
    const done = await db.batch(statements.map(({ sql, params = [] }) => (params.length ? db.prepare(sql).bind(...params) : db.prepare(sql))));
    return Response.json(done.map(({ results }) => results));
  },
};
`,
  );
  // The static files answer every path the app does not name, this program's own included
  const first = config.assets.run_worker_first ?? [];
  const assets = first === true ? config.assets : { ...config.assets, run_worker_first: [...first, CONTROL_PATH] };
  return {
    ...config,
    assets,
    main: entry,
    compatibility_flags: ["disallow_importable_env"],
    d1_databases: [{ binding: DATABASE, database_id: "preview", database_name: "preview" }],
    r2_buckets: [{ binding: FILES, bucket_name: "preview", jurisdiction: "eu" }],
  };
}

// ---- The copy ----

async function structureFiles(site) {
  const folder = join(site, "migrations");
  if (!(await exists(folder))) return null;
  const names = (await readdir(folder)).filter((name) => name.endsWith(".sql")).sort();
  if (!names.some((name) => FILE_NAME.test(name))) return null;
  return Object.fromEntries(await Promise.all(names.map(async (name) => [name, await readFile(join(folder, name), "utf8")])));
}

// The app's data as this version would leave it, which the platform answers one JSON object to a line
async function loadCopy(link, files, empty) {
  const response = await fetch(link, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ files: files ?? {}, empty }),
  });
  const text = await response.text();
  if (!response.ok) {
    let said = text;
    try {
      const { detail, error } = JSON.parse(text);
      said = detail ?? error?.message ?? text;
    } catch {
      // The platform's own words, already plain
    }
    throw new Refused(`A publish of this version would be refused: ${said}`);
  }
  const [about, ...lines] = text.split("\n").filter(Boolean).map((line) => JSON.parse(line));
  return { about, statements: lines.filter((line) => line.sql), kept: lines.filter((line) => line.file) };
}

// ---- Ports, processes and plain HTTP ----

const listening = (server, port, host) =>
  new Promise((done, fail) => server.once("error", fail).listen(port, host, () => done(server.address().port)));

async function freePort() {
  const server = http.createServer();
  const port = await listening(server, 0, "127.0.0.1");
  await new Promise((done) => server.close(done));
  return port;
}

const call = (port, { method = "GET", path = "/", headers = {}, body, signal }) =>
  new Promise((done, fail) => {
    const asked = http.request({ host: "127.0.0.1", port, method, path, headers, signal }, done);
    asked.once("error", fail);
    asked.end(body);
  });

async function bytesOf(stream, limit = Infinity) {
  const parts = [];
  let size = 0;
  for await (const part of stream) {
    size += part.length;
    if (size > limit) throw new Refused("The request is too large for a preview.");
    parts.push(part);
  }
  return Buffer.concat(parts);
}

// The app's Worker and its database, run by wrangler on this machine alone
class Engine {
  constructor(work, config, control, state = join(work, "state")) {
    Object.assign(this, { work, config, control, state, child: null, port: 0 });
  }

  // A second one on this one's data as it stands, which SQLite reads as it would after a power cut
  async twin() {
    const state = await mkdtemp(join(this.work, "twin-"));
    process.kill(-this.child.pid, "SIGSTOP");
    try {
      await cp(this.state, state, { recursive: true });
    } finally {
      process.kill(-this.child.pid, "SIGCONT");
    }
    return new Engine(this.work, this.config, this.control, state);
  }

  // Starts the app on the date it is published with, or on the newest one this machine's runtime knows
  async start() {
    const said = await this.launch();
    if (said === null) return;
    const newest = said.match(NEWEST_DATE)?.[1];
    if (!newest) throw new Refused(`The app does not start:\n${said}`);
    const config = JSON.parse(await readFile(this.config, "utf8"));
    await writeFile(this.config, JSON.stringify({ ...config, compatibility_date: newest }));
    const again = await this.launch();
    if (again !== null) throw new Refused(`The app does not start:\n${again}`);
  }

  // Null once the app answers, else what wrangler said
  async launch() {
    this.port = await freePort();
    const argv = [
      "dev", `--config=${this.config}`, `--port=${this.port}`, "--ip=127.0.0.1", `--inspector-port=${await freePort()}`,
      `--persist-to=${this.state}`, "--show-interactive-dev-session=false", "--log-level=log",
    ];
    const { command, options } = wrangler(argv, { cwd: this.work, stdio: ["ignore", "pipe", "pipe"], detached: true });
    const child = spawn(command, argv, options);
    this.child = child;
    let said = "";
    let ready = false;
    for (const stream of [child.stdout, child.stderr]) {
      stream.on("data", (part) => {
        if (ready) process.stdout.write(`${part}`.replace(/^.*\/__vt\/control .*\n/gm, ""));
        else said += part;
      });
    }
    let failed = null;
    child.once("error", (e) => (failed = e));
    for (const until = Date.now() + START_SECONDS * 1000; Date.now() < until; ) {
      if (failed || child.exitCode !== null || NEWEST_DATE.test(said)) break;
      // A Worker still loading may never answer the request that reached it first
      const answered = await this.run([{ sql: "SELECT 1" }], AbortSignal.timeout(2000)).catch(() => null);
      if (answered) {
        ready = true;
        return null;
      }
      await new Promise((done) => setTimeout(done, 250));
    }
    await this.stop();
    return failed?.message ?? said;
  }

  async stop() {
    const { child } = this;
    this.child = null;
    if (!child || child.exitCode !== null || !child.pid) return;
    const gone = new Promise((done) => child.once("exit", done));
    process.kill(-child.pid, "SIGTERM");
    const late = setTimeout(() => process.kill(-child.pid, "SIGKILL"), 5000);
    await gone;
    clearTimeout(late);
  }

  async send(body, signal) {
    const headers = { "content-type": "application/json", [CONTROL]: this.control };
    const answered = await call(this.port, { method: "POST", path: CONTROL_PATH, headers, body: JSON.stringify(body), signal });
    const text = `${await bytesOf(answered)}`;
    if (answered.statusCode !== 200) throw new Refused(`The preview's database refused: ${text.slice(0, 2000)}`);
    return JSON.parse(text);
  }

  // One transaction, each statement's rows in order
  run(statements, signal) {
    return this.send({ statements }, signal);
  }

  keepFile(file) {
    return this.send({ file });
  }
}

// ---- Signing in ----

const base64url = (bytes) => Buffer.from(bytes).toString("base64url");

export async function signerFor(id) {
  const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-384" }, true, ["sign", "verify"]);
  const { crv, x, y } = await crypto.subtle.exportKey("jwk", pair.publicKey);
  const sign = async (person) => {
    const claims = {
      sub: person.id, email: person.email, name: person.name, owner: person.id === PEOPLE.a.id,
      aud: id, use: "session", version: 0,
    };
    const exp = Math.floor(Date.now() / 1000) + 30 * 86400;
    const said = [{ alg: "ES384", typ: "JWT" }, { ...claims, exp }].map((part) => base64url(JSON.stringify(part))).join(".");
    const signature = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-384" }, pair.privateKey, Buffer.from(said));
    return `${said}.${base64url(signature)}`;
  };
  return { key: { crv, x, y }, sign };
}

const isLoopback = (host = "") => /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host);

function pickerPage(request, next) {
  const words = WORDS[/^\s*es\b/i.test(request.headers["accept-language"] ?? "") ? "es" : "en"];
  const to = (as) => `${DOOR}pass?as=${as}&next=${encodeURIComponent(next)}`.replaceAll("&", "&amp;");
  const choices = [["a", PEOPLE.a.name], ["b", PEOPLE.b.name], ["nobody", words.nobody]];
  return `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${words.title}</title>
<style>:root{color-scheme:light dark}body{font:16px/1.5 system-ui;max-width:360px;margin:15vh auto;padding:0 24px}h1{font-size:20px}
a{display:block;padding:12px 16px;margin-top:10px;border:1px solid #8886;border-radius:10px;color:inherit;text-decoration:none}</style>
<h1>${words.title}</h1><p>${words.body}</p>${choices.map(([as, name]) => `<a href="${to(as)}">${name}</a>`).join("")}`;
}

const localPath = (path) => (path && /^\/(?![/\\])[\x21-\x7e]*$/.test(path) ? path : "/");

// ---- The preview ----

class Preview {
  constructor({ engine, rule, sign, kinds, owned, shared, copied, port }) {
    Object.assign(this, { engine, rule, sign, kinds, owned, shared, copied, port, requests: [], checking: false });
  }

  // Who a request says it is by header: `a`, `b`, `nobody` or the address of someone in the copy
  async named(who) {
    if (PEOPLE[who.toLowerCase()]) return PEOPLE[who.toLowerCase()];
    const [found] = await this.engine.run([{ sql: "SELECT id, email, name FROM _vt_people WHERE email = ?", params: [who.toLowerCase()] }]);
    return found[0] ?? null;
  }

  async signedIn(headers, person) {
    const own = (headers.cookie ?? "").split(";").filter((part) => ![SESSION_COOKIE, REFRESH_COOKIE].includes(part.split("=")[0].trim()));
    const cookies = person ? [...own, `${SESSION_COOKIE}=${await this.sign(person)}`] : own;
    const { cookie: _, [AS]: __, ...kept } = headers;
    const sent = cookies.map((part) => part.trim()).filter(Boolean);
    return sent.length ? { ...kept, cookie: sent.join("; ") } : kept;
  }

  // What the published app answers its own sign in page with, any code signing in as person A
  toOwnPage(page, form) {
    if (page === "sign-in") return { name: "Preview", providers: [], error: null, message: null };
    if (page === "code") return { challenge: "preview", error: null, message: null };
    if (page === "verify") return { next: `${DOOR}pass?as=a&next=${encodeURIComponent(localPath(form.get("next")))}` };
    return null;
  }

  async atTheDoor(request, url, { path, headers: sent, body }, engine) {
    const next = localPath(url.searchParams.get("next"));
    const headers = { "cache-control": "no-store" };
    const page = url.pathname.slice(DOOR.length);
    if ((request.headers.get("accept") ?? "").includes("application/json")) {
      const said = this.toOwnPage(page, new URLSearchParams(`${body ?? ""}`));
      return said ? Response.json(said, { headers }) : new Response("Not found", { status: 404 });
    }
    if (page === "sign-in" && url.searchParams.has("own")) {
      const own = await ownSignIn(request, async (asked) => {
        const plain = { ...Object.fromEntries(asked.headers), host: sent.host ?? "localhost", "accept-encoding": "identity" };
        const answered = await call(engine.port, { path, headers: plain });
        const type = answered.headers["content-type"] ?? "";
        return new Response(await bytesOf(answered), { status: answered.statusCode, headers: { "content-type": type } });
      });
      if (own) return own;
      throw new Refused('The app has no sign in page of its own: __vt/sign-in.html with <meta name="vt-page" content="sign-in"> in its head.');
    }
    if (page === "sign-in") {
      return new Response(pickerPage({ headers: sent }, next), { headers: { ...headers, "content-type": "text/html; charset=utf-8" } });
    }
    if (page !== "pass") return new Response("Not found", { status: 404 });
    const person = PEOPLE[url.searchParams.get("as")];
    const answer = new Response(null, { status: 303, headers: { ...headers, location: person ? next : "/" } });
    const token = person ? await this.sign(person) : "";
    return withCookies(answer, [`${SESSION_COOKIE}=${token}; Path=/; Max-Age=${person ? 86400 : 0}; HttpOnly; Secure; SameSite=Lax`]);
  }

  // The app's answer to one request, past the same door the published app has
  async answer({ method, path, headers, body }, engine = this.engine) {
    const url = new URL(path, `http://${headers.host ?? "localhost"}`);
    const asked = new Request(url, { method, headers: Object.entries(headers).filter(([name]) => !HOP.has(name)).map(([name, value]) => [name, `${value}`]) });
    const admitted = await admit(asked, this.rule, async () => null);
    if (admitted.response) return { response: admitted.response };
    if (url.pathname.startsWith(DOOR)) return { response: await this.atTheDoor(asked, url, { path, headers, body }, engine) };
    const sent = Object.fromEntries(admitted.request.headers);
    if (body?.length) sent["content-length"] = `${body.length}`;
    return { incoming: await call(engine.port, { method, path, headers: { ...sent, host: headers.host ?? "localhost" }, body }), url };
  }

  async serve(request, response) {
    const { method, url: path } = request;
    let { headers } = request;
    const local = isLoopback(headers.host);
    if (!local && this.copied && !this.shared) {
      response.writeHead(403, { "content-type": "text/plain; charset=utf-8" });
      response.end("This preview runs on a copy of the app's data, so it opens only where it runs. Start it with --empty to share it.");
      return;
    }
    if (headers[AS] !== undefined) {
      if (!local) throw new Refused(`${AS} works only where the preview runs.`);
      const person = headers[AS] === "nobody" ? null : await this.named(headers[AS]);
      if (!person && headers[AS] !== "nobody") throw new Refused(`Nobody in the copy has the address ${headers[AS]}. Use a, b or nobody.`);
      headers = await this.signedIn(headers, person);
    }
    const body = await bytesOf(request, BODY_BYTES);
    const { response: own, incoming, url } = await this.answer({ method, path, headers, body });
    if (own) {
      response.writeHead(own.status, [...own.headers].filter(([name]) => name !== "set-cookie").concat(own.headers.getSetCookie().map((each) => ["set-cookie", each])).flat());
      response.end(Buffer.from(await own.arrayBuffer()));
      return;
    }
    await this.remember({ method, path, headers, body });
    const shown = [];
    for (let i = 0; i < incoming.rawHeaders.length; i += 2) {
      const [name, value] = [incoming.rawHeaders[i], incoming.rawHeaders[i + 1]];
      if (!HOP.has(name.toLowerCase()) || name.toLowerCase() === "content-encoding") shown.push(name, value);
      // An address of its own is one the visitor's browser reaches it by, whatever stands in front
      if (name.toLowerCase() === "location") {
        const to = new URL(value, url);
        shown.push(name, to.host === url.host ? `${to.pathname}${to.search}${to.hash}` : value);
      }
    }
    response.writeHead(incoming.statusCode, shown);
    incoming.pipe(response);
  }

  // What somebody signed in asked for, which a check sends again as somebody else
  async remember({ method, path, headers, body }) {
    const request = new Request("http://preview/", { headers: headers.cookie ? { cookie: headers.cookie } : {} });
    const { request: read } = await admit(request, { ...this.rule, mode: "anyone", public: [], private: [] }, async () => null);
    const person = read.headers.get("x-vt-person");
    if (!person) return;
    const { cookie: _, host: __, "content-length": ___, connection: ____, ...kept } = headers;
    const text = body.length ? body.toString("latin1") : "";
    this.requests.push({ as: JSON.parse(decodeURIComponent(person)).id, method, path, headers: kept, body: text });
    if (this.requests.length > REMEMBERED) this.requests.shift();
  }

  async rows(engine) {
    // What repeats people's rows without saying whose each is, as a search index and some views do, is left out
    const names = [...this.owned, ...Object.keys(this.kinds).filter((name) => this.kinds[name] === "shared")];
    if (!names.length) return {};
    const read = await engine.run(names.map((name) => ({ sql: `SELECT * FROM "${name.replaceAll('"', '""')}"` })));
    return Object.fromEntries(names.map((name, at) => [name, read[at]]));
  }

  async send(engine, { method, path, headers, body }, person) {
    const sent = { ...(await this.signedIn({ ...headers, host: `localhost:${this.port}` }, person)), "accept-encoding": "identity" };
    const { response, incoming } = await this.answer({ method, path, headers: sent, body: body && Buffer.from(body, "latin1") }, engine);
    if (response) return { status: response.status, text: await response.text() };
    return { status: incoming.statusCode, text: `${await bytesOf(incoming)}` };
  }

  // Checks the two people are kept apart, on a second copy that goes once it is done
  async check() {
    const engine = await this.engine.twin();
    this.checking = true;
    try {
      await engine.start();
      const send = (request, person) => this.send(engine, request, person);
      const rows = () => this.rows(engine);
      return await checkIsolation({ requests: [...this.requests], a: PEOPLE.a, b: PEOPLE.b, own: this.owned, rows, send });
    } finally {
      this.checking = false;
      await engine.stop();
      await rm(engine.state, { recursive: true, force: true });
    }
  }
}

const answering = (serve) => (request, response) =>
  serve(request, response).catch((e) => {
    if (!(e instanceof Refused)) console.error(e);
    if (!response.headersSent) response.writeHead(e instanceof Refused ? 400 : 502, { "content-type": "text/plain; charset=utf-8" });
    response.end(e instanceof Refused ? e.message : "The preview did not answer.");
  });

function announce(body) {
  for (const { table, event, count } of new Map(JSON.parse(body).changes.map((each) => [`${each.statement} ${each.watch}`, each])).values()) {
    console.log(`Rows changed: ${count} in ${table} (${event}). Published, this starts the agents that wait on it.`);
  }
}

const noteOf = (port) => join(tmpdir(), `vt-preview-${port}.json`);

async function run(folder, options) {
  const site = resolve(folder);
  if (!(await exists(site))) throw new Refused(`${folder} is not a folder. Build the app first.`);
  const files = await structureFiles(site);
  if (files && !options.copy) {
    throw new Refused("This app keeps data. Get a link to a copy of it, an app never published included, and give it as --copy.");
  }
  const copy = options.copy ? await loadCopy(options.copy, files, options.empty) : { about: {}, statements: [], kept: [] };
  const { about } = copy;

  const work = await mkdtemp(join(await realpath(tmpdir()), "vt-preview-"));
  const inside = join(work, basename(site));
  await cp(site, inside, { recursive: true, dereference: true, filter: (path) => !/(^|\/)(node_modules|\.git)$/.test(path) });
  if (files) await rm(join(inside, "migrations"), { recursive: true });
  if (options.vars) await cp(resolve(options.vars), join(work, ".dev.vars"));

  const control = base64url(crypto.getRandomValues(new Uint8Array(24)));
  const { key, sign } = await signerFor("preview");
  const inner = http.createServer();
  const innerPort = await listening(inner, 0, "127.0.0.1");
  const settings = { database: DATABASE, files: FILES, changes: `http://127.0.0.1:${innerPort}/changes`, secret: control, id: "preview", key };
  const made = join(work, "made");
  await mkdir(made);
  const config = await wrapped(await configOf(inside, made, about.compatibility_date ?? "2026-07-01"), work, settings, control);
  await writeFile(join(work, "wrangler.json"), JSON.stringify(config));

  const engine = new Engine(work, join(work, "wrangler.json"), control);
  const port = Number(options.port);
  const leave = async (code) => {
    await engine.stop();
    await rm(work, { recursive: true, force: true });
    await rm(noteOf(port), { force: true });
    process.exit(code);
  };
  for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, () => leave(0));

  try {
    await engine.start();
    if (copy.statements.length) {
      await engine.run([{ sql: "PRAGMA defer_foreign_keys = ON" }, ...copy.statements]);
      const people = Object.values(PEOPLE).map(({ id, email, name }) => ({
        sql: "INSERT INTO _vt_people (id, email, name) VALUES (?, ?, ?)", params: [id, email, name],
      }));
      await engine.run(people);
      for (const file of copy.kept) await engine.keepFile(file);
    }

    const access = about.access ?? { mode: "anyone", public: [], private: [] };
    const rule = { ...access, id: "preview", key, version: 0 };
    const preview = new Preview({
      engine,
      rule,
      sign,
      kinds: about.tables ?? {},
      owned: about.owned ?? [],
      shared: options.shared,
      copied: Boolean(options.copy) && !options.empty,
      port,
    });
    inner.on("request", answering(async (request, response) => {
      const body = await bytesOf(request);
      if (![control, `Bearer ${control}`].includes(request.headers.authorization)) throw new Refused("Not for you.");
      if (request.url === "/check") {
        response.end(JSON.stringify(await preview.check()));
        return;
      }
      if (!preview.checking) announce(body);
      response.end("{}");
    }));
    await listening(http.createServer(answering((request, response) => preview.serve(request, response))), port, "0.0.0.0");
    await writeFile(noteOf(port), JSON.stringify({ port: innerPort, control }), { mode: 0o600 });
  } catch (e) {
    console.error(e instanceof Refused ? e.message : e);
    await leave(1);
  }

  if (about.losses) console.log(`WARNING: ${about.losses} Publishing it waits until a person agrees.`);
  for (const warning of about.warnings ?? []) console.log(`WARNING: ${warning}`);
  console.log(`READY http://127.0.0.1:${port}`);
  console.log(`Be somebody with a header: curl -H "${AS}: a" http://127.0.0.1:${port}/ (a, b, nobody, or an address in the copy).`);
  console.log(`In a browser, sign in at ${DOOR}sign-in. Use the app as a, then run: node ${basename(fileURLToPath(import.meta.url))} check --port ${port}`);
}

async function runCheck(port) {
  let note;
  try {
    note = JSON.parse(await readFile(noteOf(port), "utf8"));
  } catch {
    throw new Refused(`No preview runs on port ${port}.`);
  }
  const answered = await call(note.port, { method: "POST", path: "/check", headers: { authorization: note.control } });
  const text = `${await bytesOf(answered)}`;
  if (answered.statusCode !== 200) throw new Refused(text);
  const { findings, reads, writes, untested } = JSON.parse(text);
  for (const { request, as, status, reads: read, changes } of findings) {
    console.log(`LEAK: ${request} as ${as} answered ${status} and ${read ? `held A's ${read.join(", ")}` : `changed A's rows in ${changes.join(", ")}`}.`);
  }
  console.log(`Sent again as somebody else and as nobody: ${reads} reads and ${writes} writes that A made.`);
  if (untested.length) console.log(`NOT TESTED: A has no rows in ${untested.join(", ")}. Use the app as a until it does, then check again.`);
  if (findings.length) return 1;
  if (!reads || untested.length) return 2;
  console.log("A's rows stayed A's.");
  return 0;
}

if (process.argv[1] && (await realpath(process.argv[1]).catch(() => null)) === fileURLToPath(import.meta.url)) {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      copy: { type: "string" }, empty: { type: "boolean", default: false }, shared: { type: "boolean", default: false },
      port: { type: "string", default: "8788" }, vars: { type: "string" },
    },
  });
  try {
    if (positionals[0] === "check") process.exit(await runCheck(values.port));
    if (!positionals[0]) throw new Refused("Name the folder the app was built into.");
    await run(positionals[0], values);
  } catch (e) {
    console.error(e instanceof Refused ? e.message : e);
    process.exit(1);
  }
}
