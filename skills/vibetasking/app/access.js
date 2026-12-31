// Who gets in to an app and as whom, shared by the Worker in front of every app, the runtime that holds an app's data and
// the preview of one, so all three decide alike. See sites.md

export const SESSION_COOKIE = "__Host-vt_session";
export const REFRESH_COOKIE = "__Host-vt_refresh";
// What the sign in pages keep: the browser a sign in started in, and that it proved an address before
export const DOOR_COOKIES = ["__Host-vt_state", "__Host-vt_known"];
// Every cookie of the platform's, which no app reads or sets
export const COOKIES = [SESSION_COOKIE, REFRESH_COOKIE, ...DOOR_COOKIES];

// What the app is told about its visitor, which no visitor can send: the signed session, and the person as plain JSON
export const SESSION_HEADER = "x-vt-session";
export const PERSON_HEADER = "x-vt-person";
// What the platform's own checks of a closed app carry
export const PASS_HEADER = "x-vt-pass";
const HEADERS = [SESSION_HEADER, PERSON_HEADER, PASS_HEADER];

// The paths of every app that are the platform's: signing in and out, and who is signed in
export const DOOR = "/__vt/";

const PERSON_ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

const bytesOf = (text) => Uint8Array.from(atob(text.replaceAll("-", "+").replaceAll("_", "/")), (char) => char.charCodeAt(0));
const jsonOf = (text) => JSON.parse(new TextDecoder().decode(bytesOf(text)));

// How a token is signed on each curve an app's key may be on. A key that names none is on P-256
const SIGNED_WITH = { "P-256": { alg: "ES256", hash: "SHA-256" }, "P-384": { alg: "ES384", hash: "SHA-384" } };

const signers = new Map();

function signerOf(crv, { x, y }) {
  const id = `${crv}.${x}.${y}`;
  if (!signers.has(id)) {
    const key = { kty: "EC", crv, x, y };
    signers.set(id, crypto.subtle.importKey("jwk", key, { name: "ECDSA", namedCurve: crv }, false, ["verify"]));
  }
  return signers.get(id);
}

// What a token the platform signed for this app says, null for one signed by someone else, for another app or for another
// use, and for one that lapsed
export async function claimsOf(token, { id, key }, use) {
  const parts = (token ?? "").split(".");
  if (parts.length !== 3) return null;
  try {
    const curve = key.crv ?? "P-256";
    const { alg, hash } = SIGNED_WITH[curve];
    if (jsonOf(parts[0]).alg !== alg) return null;
    const signed = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
    const algorithm = { name: "ECDSA", hash };
    if (!(await crypto.subtle.verify(algorithm, await signerOf(curve, key), bytesOf(parts[2]), signed))) return null;
    const claims = jsonOf(parts[1]);
    return claims.aud === id && claims.use === use && claims.exp * 1000 > Date.now() ? claims : null;
  } catch {
    return null;
  }
}

// The person a session is for, null for no valid session
export async function personIn(token, rule) {
  const claims = await claimsOf(token, rule, "session");
  if (!claims || !PERSON_ID.test(claims.sub)) return null;
  const person = { id: claims.sub, email: claims.email, name: claims.name ?? null };
  return claims.owner === true ? { ...person, owner: true } : person;
}

function cookiesOf(request) {
  const found = new Map();
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const at = part.indexOf("=");
    if (at > 0) found.set(part.slice(0, at).trim(), part.slice(at + 1).trim());
  }
  return found;
}

// A path as its page is named, whatever the case, the slashes or the file ending it was written with
function plain(path) {
  const { pathname } = new URL(`http://a${path.replaceAll("\\", "/").replace(/\/{2,}/g, "/")}`);
  return pathname.toLowerCase().replace(/\/+$/, "").replace(/(\/index)?\.html?$|\/index$/, "") || "/";
}

// Every page an app might take a path for, unescaping it as often as the app may
function readings(pathname) {
  const found = new Set();
  let path = pathname;
  for (let turn = 0; turn < 5; turn += 1) {
    found.add(plain(path)).add(plain(path.replace(/[?#].*$/s, "") || "/"));
    let next;
    try {
      next = decodeURIComponent(path);
    } catch {
      break;
    }
    if (next === path) break;
    path = next;
  }
  return found;
}

// How closely the patterns name a page, 0 for not at all. `/shop/*` names /shop and every page under it
function fit(patterns, page) {
  let best = 0;
  for (const pattern of patterns) {
    const start = new URL(`http://a${pattern.replace(/\*$/, "")}`).pathname.toLowerCase();
    const named = pattern.endsWith("*") ? `${page}/`.startsWith(start) : plain(pattern) === page;
    if (named) best = Math.max(best, start.length + (pattern.endsWith("*") ? 0 : 1));
  }
  return best;
}

// Whether a visitor has to be signed in to reach a path. The pattern that names a page most closely decides, a private one
// wins a tie, and a path is open only when every page it might be taken for is
export function isPrivate(rule, pathname) {
  return [...readings(pathname)].some((page) => {
    const [shown, hidden] = [fit(rule.public, page), fit(rule.private, page)];
    return shown || hidden ? hidden >= shown : rule.mode !== "anyone";
  });
}

const cookie = (name, value, seconds, embedded) =>
  `${name}=${value}; Path=/; Max-Age=${seconds}; HttpOnly; Secure; SameSite=${embedded ? "None; Partitioned" : "Lax"}`;

const signedIn = ({ session, refresh, seconds, embedded }) => [
  cookie(SESSION_COOKIE, session, seconds, embedded),
  cookie(REFRESH_COOKIE, refresh, seconds, embedded),
];

const signedOut = () =>
  [SESSION_COOKIE, REFRESH_COOKIE].flatMap((name) => [cookie(name, "", 0, false), cookie(name, "", 0, true)]);

// The request as the app gets it: nothing in it that only the platform may say, and nothing that signs its visitor in
// anywhere else
function forApp(request, token, person) {
  const sent = request.headers.get("cookie") ?? "";
  const kept = sent.split(";").filter((part) => !COOKIES.includes(part.split("=")[0].trim()));
  const changed = kept.length !== sent.split(";").length;
  if (!person && !changed && !HEADERS.some((name) => request.headers.has(name))) return request;

  const headers = new Headers(request.headers);
  for (const name of HEADERS) headers.delete(name);
  if (changed && kept.length) headers.set("cookie", kept.join(";").trim());
  if (changed && !kept.length) headers.delete("cookie");
  if (person) {
    headers.set(SESSION_HEADER, token);
    headers.set(PERSON_HEADER, encodeURIComponent(JSON.stringify(person)));
  }
  return new Request(request, { headers });
}

// What a page has to say to be the app's sign in page, since many apps answer every path with their first page
const SIGN_IN_PAGE = /<meta\s+name=["']vt-page["']\s+content=["']sign-in["']/i;
// How long the app has to answer with it
const OWN_PAGE_MS = 5000;

// The page an app draws for `/__vt/sign-in`, null where it has none that works, which leaves the platform's. `ask` hands a
// request to the app
export async function ownSignIn(request, ask, wait = OWN_PAGE_MS) {
  if (request.method !== "GET" || (request.headers.get("accept") ?? "").includes("application/json")) return null;
  let timer;
  const late = new Promise((resolve) => {
    timer = setTimeout(resolve, wait, null);
  });
  const drawn = async () => {
    const response = await ask(forApp(request, null, null));
    if (response.status !== 200 || !(response.headers.get("content-type") ?? "").startsWith("text/html")) return null;
    const body = await response.text();
    return SIGN_IN_PAGE.test(body) ? { response, body } : null;
  };
  const found = await Promise.race([drawn().catch(() => null), late]);
  clearTimeout(timer);
  if (!found) return null;

  const { response, body } = found;
  const headers = new Headers(response.headers);
  for (const name of ["etag", "last-modified", "content-length", "content-encoding"]) headers.delete(name);
  headers.set("cache-control", "no-store");
  headers.set("referrer-policy", "same-origin");
  headers.set("x-robots-tag", "noindex");
  return new Response(body, { headers });
}

function turnedAway(request, url) {
  const headers = { "cache-control": "no-store" };
  const navigates =
    (request.method === "GET" || request.method === "HEAD") &&
    (request.headers.get("sec-fetch-mode") === "navigate" || (request.headers.get("accept") ?? "").includes("text/html"));
  if (!navigates) return Response.json({ error: "Sign in to continue." }, { status: 401, headers });
  const next = encodeURIComponent(`${url.pathname}${url.search}`);
  return new Response(null, { status: 302, headers: { ...headers, location: `${DOOR}sign-in?next=${next}` } });
}

// Lets a request through to its app, as `{ request, cookies }`, or answers it, as `{ response }`. `renew` trades a refresh
// token for a new session, null for a person who no longer gets in. An app with no rule is open and signs nobody in
export async function admit(request, rule, renew) {
  if (!rule) return { request: forApp(request, null, null), cookies: [] };
  const url = new URL(request.url);
  const held = cookiesOf(request);

  let token = held.get(SESSION_COOKIE);
  let claims = await claimsOf(token, rule, "session");
  let cookies = [];
  // Whoever signed in before a change of who gets in is checked against it
  if ((!claims || claims.version < rule.version) && (await claimsOf(held.get(REFRESH_COOKIE), rule, "refresh"))) {
    const renewed = await renew(held.get(REFRESH_COOKIE));
    token = renewed?.session;
    claims = await claimsOf(token, rule, "session");
    cookies = claims ? signedIn(renewed) : signedOut();
  } else if (claims && claims.version < rule.version) {
    claims = null;
  }
  const person = claims && (await personIn(token, rule));
  const answered = (response) => ({ response: withCookies(response, cookies) });

  if (url.pathname === `${DOOR}me`) return answered(Response.json(person, { headers: { "cache-control": "no-store" } }));
  if (url.pathname === `${DOOR}sign-out`) {
    return { response: withCookies(new Response(null, { status: 303, headers: { location: "/" } }), signedOut()) };
  }
  if (url.pathname.startsWith(DOOR)) return { request, cookies: [] };
  // A signed demo admits the visitor to their copy without supplying an identity to the app.
  if (!person && claims?.demo !== true && isPrivate(rule, url.pathname) && !(await claimsOf(request.headers.get(PASS_HEADER), rule, "pass"))) {
    return answered(turnedAway(request, url));
  }
  return { request: forApp(request, token, person), cookies };
}

// An answer with the cookies that keep its visitor signed in
export function withCookies(response, cookies) {
  if (!cookies.length) return response;
  const headers = new Headers(response.headers);
  for (const each of cookies) headers.append("set-cookie", each);
  const { status, statusText, webSocket } = response;
  return new Response(response.body, { status, statusText, headers, webSocket });
}
