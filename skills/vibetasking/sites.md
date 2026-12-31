# Web apps on a SITE asset

A SITE asset is a hosted website the platform runs on Cloudflare, served at the address in its ``details.url`` and at each of its ``details.domains`` hostnames under the platform's own domains. The platform deploys it, lists its deployments and keeps its secrets through the operations below. Use it for anything the user wants on the web: a landing page, a dashboard, a full app with sign in, a database and agentic features. Every app here is built the same way:

- **Pages and server code** on the SITE asset: its static files, plus a ``_worker.js`` or ``functions/`` for anything secret or privileged (**Server code**).
- **Tables and files** in a database and a file store of the app's own, on every plan and with nothing to buy: the first version that carries structure files makes both (**The app's own data**).
- **Sign in**, where the app needs one, run by the platform with an emailed code, Google or Microsoft (**Signing people in**), or by a provider the user asks for (**A sign in of the user's own**). Limiting who opens the app is optional and off until the owner turns it on.
- **Agentic features** through a row of the app's data that starts an agent (**Rows that start an agent**), or through the VibeTasking API, called from server code with a scoped API key (**Calling the VibeTasking API from the app**) or from the browser with the member's workspace pinned OAuth 2.1 token (`verticals.md`).
- **Payments** through the workspace's STRIPE asset (**Selling on the site**).

An app never keeps its own passwords, or sessions, signed cookies and code tables written by hand, never stores data in its secrets or in a spreadsheet it fetches, and never uses a SITE asset to hold files for another site. A shared password is for a throwaway preview only.

## When an app needs a SUPABASE asset

The app's own data fits most apps. A SUPABASE asset, priced and shared by every app of the workspace (`databases.md`), fits one where any of these holds, read in this order:

1. It works on tables that already live in a Supabase database.
2. Another system has to connect to its database directly.
3. People have to see each other's changes live, with no refresh.
4. It needs Postgres itself: search by meaning, or an extension.
5. Its data will pass 10 GB.

An app already built on a SUPABASE asset stays on it, and nothing moves it. An internal console whose members act on VibeTasking itself (runs, agents, inbox, cases) with no tables of its own signs them in with their VibeTasking account (`verticals.md`).

## Where to host

Deploying needs a SITE asset. When one already fits the user's ask (judge by its name against what they want built), deploy to that one rather than provisioning a second. Provision a new one when nothing fits or the user wants a distinct site. A site costs nothing to hold, so provisioning needs no confirmation. Ask first only when the ask is ambiguous about where it should live.

A workspace with no paid plan still holds one free SITE asset and one free EMAIL mailbox with no subscription (see **Free and priced assets** in `wiring.md`). A prototype the user will open on a phone, share with others, or keep building on works on a SITE asset: its public address opens on any device with no sign in, stays online after the sandbox sleeps, and keeps its source in ``sites/<reference>/``. When a user on a workspace with no paid plan asks to build an app (rather than asking about price), prefer building and deploying a working prototype on that free SITE asset, its tables, files and sign in included, over quoting anything first. The free plan holds up to 1 GB of an app's data. A paid one holds up to 100 GB, 10 GB of it in tables, and bills what the app keeps past its first GB and the rows it reads and writes.

## Where the source lives

From a run, each SITE asset has a folder of its own, ``sites/<reference>/`` (its ``reference`` is the site's name), in every conversation the asset reaches: linked to the agent, its preset or this conversation, or made by it. A site this conversation does not reach yet comes in when you link it (`add_run_asset` with your own ``run_id``, ``$OCEAN_RUN_ID`` in your shell, and the asset's id): its folder appears at once, holding the source. In a personal Coordinator conversation that is how every site opens, one it just made included, whichever of the person's workspaces holds it, so a change to a site is work that conversation can do itself. Work in that folder rather than rebuilding one from an archive or a bundle, which leaves the copy in this conversation's own files where the site never sees it. The source is saved as you work, so the next conversation that works on the site starts from what you left, and the asset's history keeps every version. A new site starts with an empty folder. Build output never goes there: build into ``.scratch/sites/<reference>/``, which no disk keeps and no reply carries (each deploy keeps its own bundle), and deploy that. A conversation with no person behind it reads the folder and cannot change it.

Over the MCP, start from the served bundle (`get_site_bundle_url`), edit, zip and deploy it, as **Operating an asset by type** in `delegating.md` says.

## Starting a new app

From a run, scaffold a new app inside ``sites/<reference>/`` from maintained upstream starters rather than hand writing project boilerplate from an empty folder:

- For a client rendered app: ``cd sites/<reference> && npm create vite@latest . -- --template react-ts`` (or ``vanilla-ts`` for a lightweight page or tool). Vite copies ``public/`` into the build as it is, so an app with data and server code keeps them there, as ``public/migrations/`` and ``public/functions/``.
- For a full Cloudflare Pages and Functions project: ``cd sites/<reference> && npm create cloudflare@latest . -- --no-deploy``.
- Allow the sandbox preview host in ``vite.config.ts`` right away: ``server: { host: true, allowedHosts: [process.env.PREVIEW_HOST] }``.

## Checking the result

Check whether an existing setting, provider or app already meets the request. For a prototype, report what the preview demonstrates. For a release, verify the revision actually served and try the requested business operation as a representative user. For example, a manager choosing export columns should see the expected fields and redactions. Try reading and changing another customer's records, and check a viewer and a signed out visitor separately, using synthetic accounts and records in a test environment. Keep real data in private previews.

Give the user a short example, the audience and the evidence of what worked. Identify who can maintain the source, where failures surface and how to recover the previous compatible build. Treat restoring data as a separate decision for its owner. If you have only the builder's access, say which user checks remain unverified.

## Deploying

`deploy_site` with the asset's id publishes built output as the new production version. From a run it takes the sandbox ``directory`` of that output, saves ``sites/<reference>/`` and zips the directory itself. The site and the Cloudflare account it runs on are the platform's, never yours to name. `list_site_deployments` lists the history, and `rollback_site_deployment` with a deployment id from it serves an earlier one again, or redeploy fixed output.

- Build from ``sites/<reference>/`` into ``.scratch/sites/<reference>/`` and deploy that **built output directory**, the folder with ``index.html`` at its root, never the source tree. With Vite: ``npm run build -- --outDir ../../.scratch/sites/<reference> --emptyOutDir``, then `deploy_site` with ``.scratch/sites/<reference>``. A site of plain hand written HTML, CSS and JS with no build step deploys its folder as it is.
- A build that carries ``migrations/`` moves the app's data too (**Changing the app's tables**), after the check in **Testing before a deploy**.
- The deployment comes back on success with its URL. The production site is the asset's ``details.url``, also served at each of its ``details.domains``. A deployment serves the moment it lands and has no address of its own.
- A site with no ``404.html`` at its root serves ``index.html`` for any path no file matches, so client side routing works as it is. Ship a ``404.html`` at the root for a real not found page instead. ``_headers`` and ``_redirects`` at the root apply, except a ``_redirects`` rule sending every path to ``index.html`` with a 200: it is dropped and makes the site a single page app even with a ``404.html``.
- Every app ships a favicon: the platform wears it as the app's icon on its resource card, and an app without one shows a generic globe. Write a ``favicon.svg`` into the output directory holding one emoji that suits the app, ``<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><text y=".9em" font-size="90">🚀</text></svg>``, and declare it in the ``index.html`` head with ``<link rel="icon" type="image/svg+xml" href="/favicon.svg">``.
- The platform previews the production site inside an iframe on its resource card. Never ship an ``X-Frame-Options`` header (a ``_headers`` file with ``DENY`` or ``SAMEORIGIN`` blanks that preview). When the app needs clickjacking protection, set ``Content-Security-Policy: frame-ancestors 'self' https://app.vibetasking.com`` instead. A deploy whose headers block that preview answers with a ``frame_warning``. When it appears, fix the headers and redeploy before reporting success.
- Every deploy also returns a ``verification`` object (``status`` as ``"ok"``, ``"warning"`` or ``"inconclusive"``, ``http_status``, ``content_type``, ``bundle_warnings``, ``warnings``, and ``reason``) checking that ``index.html`` exists at the bundle root, public static HTML and JavaScript files leak no secret prefixes (warning if the 16 MiB scan budget is exceeded), and the live URL answers HTTP 2xx or 3xx with a non empty body. Treat ``verification`` warnings (``status`` ``"warning"`` or non empty ``warnings``) just like ``frame_warning``: fix the underlying bundle or server fault and redeploy before reporting success. When ``status`` is ``"inconclusive"`` (``reason`` names a transient probe timeout or transport error), verify the live URL directly in the browser rather than blindly redeploying unchanged output.
- Before reporting done, open the deployed production URL in the sandbox browser at both desktop and mobile viewports, inspect console errors and network responses for broken scripts, stylesheets, images or API routes, fix any defects found and redeploy, then share the verified production URL with the user.

## Showing work in progress

From a run, to let the user try what you are building before it is deployed, run its dev server as a preview with ``share_preview`` and give them the link it returns. Someone outside the app, such as a client, needs a link of their own from ``share_link``, which opens with no account for a day. So does a member you talk to in a channel conversation, or one opening the link on another device or browser, since that browser may not be signed in to the app. The platform keeps the preview running while the sandbox lives, wakes it when someone opens the link, and lets it sleep when nobody uses it. `get_preview`, `create_preview_token`, `close_preview`, `list_preview_shares` and `delete_preview_share` inspect, tokenize, close and revoke shares on previews, while people can also mint or extend share links in the app. A preview is not hosting: deploy to the SITE asset for anything meant to last.

- The command installs as well as starts, so it still works after a rebuilt sandbox, and runs from the site's folder: ``cd sites/<reference> && npm ci && npm run dev -- --host 0.0.0.0 --port 5173``.
- The preview is served on its own host, which the command's environment carries as ``PREVIEW_HOST``. Vite rejects hosts it does not know, so allow it in ``vite.config``: ``server: { host: true, allowedHosts: [process.env.PREVIEW_HOST] }``. Next.js refuses its dev endpoints, hot reload included, to another origin, so add it to ``next.config``: ``allowedDevOrigins: [process.env.PREVIEW_HOST]``.
- A dev server has none of the app's data, sign in or server code. An app that has them is shown as **Testing before a deploy** says, by the program that runs it whole.
- A server that fails to start comes back as an error with the end of its output, and its whole output is in ``/tmp/.previews/``.

When a person cannot sign in after opening a bare ``share_preview`` link, they may have hit the platform's own preview sign in gate with a different account rather than the app's own login.

## Design

From a run, before you build a new site or redesign one, read ``system/skills/vibetasking/rules/frontend-design.md``: decide palette, type and layout for this subject before writing code, and check the plan against the generic looks it lists. A small edit keeps the design the site already has. Checks when applying that guide here:

- Where it says to confirm the subject with the client, ask only when a person is behind the conversation. With nobody behind it, choose the subject, audience and job from the brief and say what you chose in your reply.
- Its critique pass runs on the preview: open it with the browser, take a full page ``capture_screenshot``, and fix what you see before deploying. The sandbox's browser is not signed in to the app, so it opens ``http://127.0.0.1:<port>`` rather than the link, an address a network policy gates like any host. In local browsing the browser is the user's own and opens the link.

## Editing an existing site

Edit the source in ``sites/<reference>/``, rebuild, and deploy. `deploy_site` names the revision of the folder the build came from, and a deploy is refused when the site serves a deployment built from a later revision than your copy holds: another conversation changed the source and deployed while you worked. When that happens, bring the folder up to date with ``refresh_files`` on ``sites/<reference>/``, check your changes still stand, rebuild and deploy again.

Every deploy also retains the exact bundle it published. `get_site_bundle_url` with the ``asset_id`` and a deployment's id as ``deployment`` (the ``canonical_deployment`` `list_site_deployments` answers, or another one from the same listing) returns a short lived download URL for that deployment's zip, which holds everything the deploy shipped, ``functions/`` and ``_worker.js`` included. Reach for it when the folder is empty but the site already serves something: unzip the served bundle into ``sites/<reference>/`` and work from there. It is what the site serves, built output when the site was built, so it is a starting point rather than the original source. A deployment with no stored bundle answers 404: rebuild once from whatever sources remain.

A served deployment that names no revision was made outside the folder, such as an upload, and guards by its bundle instead: a deploy is refused until this conversation fetched that bundle. Fetch it, carry what differs into the source, and deploy.

## Custom domains

The production site always serves at its platform addresses. To also serve it from a domain the user owns, attach the hostname with `add_site_domain` (the asset's id plus the domain, such as ``www.example.com``), then have the user publish a CNAME record at that hostname pointing to the ``cname_target`` in the response. Cloudflare validates the record and issues the certificate on its own, and `list_site_domains` shows the progress: the domain serves once its ``status`` is ``active``. An apex domain (``example.com``) needs a DNS provider that routes the apex to ``cname_target`` (ALIAS, ANAME, or CNAME flattening). When the provider flattens the apex to A/AAAA records instead of returning a CNAME, automatic CNAME validation cannot see it, so also have the user publish the TXT record returned in ``verification_data`` (``txt_name`` and ``txt_value``) to verify ownership and let certificate issuance complete, or attach a subdomain like ``www`` instead. `remove_site_domain` detaches it. An app that signs people in on a SUPABASE asset adds the new address to its redirect list (**Signing people in on the database** in `databases.md`).

## Server code

Browser bundles are public, so anything secret or privileged lives in server code, which deploys with the same bundle:

- A ``functions/`` directory next to the static output maps files to routes: ``functions/api/tasks.js`` serves ``/api/tasks``. Export ``onRequest(context)`` (or ``onRequestGet``, ``onRequestPost`` and the rest) and return a ``Response``.
- A ``_worker.js`` at the root runs instead of ``functions/``, as a Worker module that reaches the static files through ``env.ASSETS``.
- Server code reads secrets from ``context.env.NAME``. A secret is live the moment it is set, and every deploy keeps the site's secrets.

`list_site_secrets` lists a site's secret names, `set_site_secrets` sets them and `delete_site_secret` removes one. Set a secret yourself only with a value you hold, such as a key you made with `create_key` (**Calling the VibeTasking API from the app**).

A value from the user's own accounts (a Stripe key, a Microsoft client secret, a password) is never asked for in the conversation, where it stays in the transcript. Tell the user the secret's name and ask them to set it in the app: the site shows under Resources as a VibeApp, and its **VibeApp secrets** panel (**Secretos de la VibeApp** in Spanish), opened from its toolbar, takes a name and a value. It is not the workspace's Secrets, where the Vault's items live. Then check with `list_site_secrets` that the name is there before anything relies on it. Never set one from a Vault reference (``$NAME``): a closed field reaches the site as its stand-in, which is worthless there, so the user sets that value in the panel too. A deploy that answers 409 naming secrets the site does not hold yet is fixed the same way: each is set in the panel, then you deploy again.

## The app's own data

An app carries data once its built output holds a ``migrations/`` folder of numbered SQL files beside ``index.html``. The deploy makes the app a SQLite database (Cloudflare D1) and a file store (R2) of its own, both in the EU, and moves its structure forward before the new code serves. Visitors are not served ``migrations/``. A build tool copies it when it sits in the project's public folder (``public/migrations/`` with Vite). An app with no such folder deploys as any site does.

```sql
-- migrations/0001_start.sql
-- shared: plans
CREATE TABLE notes (
  id INTEGER PRIMARY KEY,
  person_id TEXT NOT NULL,
  title TEXT NOT NULL,
  done INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX notes_person ON notes (person_id, created_at);
CREATE TABLE plans (id INTEGER PRIMARY KEY, name TEXT NOT NULL);
```

Every table says whose rows it holds, and a deploy that leaves one unsaid is refused with its name:

- **A ``person_id`` column** keeps each row to the person signed in. Index it first, as above: a query reads all of that person's rows in each table it names, and an index that starts with any other column does not help it.
- **A line ``-- shared: plans, cities``** in any of the files names the tables whose rows belong to no one person, which every visitor's request reads and writes.

A view over such tables answers from the rows of the person signed in alone, its counts and its ``LIMIT`` included. Name its tables without ``main.`` in front. A request changes the tables it reads, since the view itself takes no change. A search index (FTS5) over people's words, and a view of one, mix several people's rows, so they open only through ``env.DB.everyone``. To search one person's own rows, use ``LIKE`` on the table itself.

Server code (``functions/`` or ``_worker.js``) reaches it all through ``env``, and the browser reaches the app's own routes alone:

```js
// functions/api/notes.js
export async function onRequestGet({ env }) {
  const { results } = await env.DB.prepare("SELECT id, title, done FROM notes ORDER BY created_at DESC").all();
  return Response.json(results);
}
export async function onRequestPost({ env, request }) {
  if (!env.PERSON) return new Response("Sign in first", { status: 401 });
  const { title } = await request.json();
  await env.DB.prepare("INSERT INTO notes (person_id, title) VALUES (?, ?)").bind(env.PERSON.id, title).run();
  return new Response(null, { status: 204 });
}
```

- **``env.PERSON``** is who is signed in, as ``{ id, email, name }``, or null. Only the app's owner also has ``owner: true``. Check ``env.PERSON?.owner === true`` inside the function for an action only that person may take. In a local preview ``a`` owns the app and ``b`` does not.
- **``env.DB``** takes D1's calls (``prepare``, ``bind``, ``all``, ``first``, ``run``, ``raw``, ``batch``, ``exec``). On a table with ``person_id``, a query sees only the rows of the person signed in, whatever it says, a new row names them (``env.PERSON.id``), and nobody signed in means no rows. A ``batch`` is one transaction.
- **``env.DB.everyone``** reaches every person's rows, for what the app does on purpose across people: a manager's list, a total, a message to somebody else, deleting a row that other people's rows point at. The database no longer tells people apart there, so the code checks who is asking first (``env.PERSON`` against a table of roles) in every route that uses it.
- **``env.FILES``** takes R2's calls (``put``, ``get``, ``head``, ``delete``, ``list``), each person's files kept to them, up to 100 MB a file. ``env.FILES.everyone`` holds the files of the app itself, and anyone's with ``{ personId }``, under the same check.

A request reads and writes rows, and the tables themselves change through ``migrations/`` alone. ``INSERT OR REPLACE`` is refused, since it deletes the row it finds: ``INSERT ... ON CONFLICT (...) DO UPDATE`` keeps it. Values go in as ``?`` with ``bind``: a named variable (``:name``, ``@name``) is refused, as is any statement the platform cannot read for certain. An ``UPDATE ... FROM`` joins its tables in its ``WHERE``. A statement binds up to 100 values, a row holds up to 2 MB, and a query runs up to 30 seconds, so a large update goes in parts through `call_site_data`. A whole number past 9007199254740991 loses its last digits in JavaScript, so an identifier that long is a ``TEXT`` column.

What the database refuses can still tell a person something: a ``UNIQUE`` value already taken, or a row number that counts everyone's rows. Where that matters, start the unique key with ``person_id`` and use a random id (``crypto.randomUUID()``).

From outside the app, `get_site_data` lists its tables, sizes and whose rows each holds, `list_site_rows` pages through one, `read_site_data` runs a SELECT and `call_site_data` one INSERT, UPDATE or DELETE, all four over every person's rows. `list_site_people` names who each ``person_id`` is. `list_site_files`, `get_site_file`, `create_site_file`, `delete_site_file` and `restore_site_file` work on its files, a deleted one recoverable for 30 days. `create_site_data_export` answers a link to everything as one zip. All of them take what deploying the app takes. People see the same under the VibeApp's **Data** tab (**Datos** in Spanish).

## Changing the app's tables

Each change is a new file with the next number (``0002_add_priority.sql``). A file that ran stays as it was: the deploy compares the files with what the database ran, and refuses one edited, renamed or gone.

The version before keeps serving for a moment while the data moves, and `rollback_site_deployment` may bring it back. So a change adds first and removes later: one version adds the column and writes it, and a later one drops what nothing uses. A version older than a file that removed something is refused on a rollback.

Before anything live changes, the deploy runs the new files on a copy of the data, then on the live database as one transaction that undoes itself whole when a row would go missing:

- **A version that would delete rows or empty a column answers 409** with each loss. A change can delete without saying so: rebuilding a table to change a column drops the old one, every row that points at it through ``ON DELETE CASCADE`` goes too, one that points through ``ON DELETE SET NULL`` forgets what it belonged to, and a column left out of the copy comes back empty. ``PRAGMA defer_foreign_keys = ON`` does not stop that cascade. Adding a column needs no rebuild (``ALTER TABLE ... ADD COLUMN``), and a rebuild takes the tables that point at it along in the same file: make and fill both new tables, drop the one that points first, then the other, then rename the two.
- **When the loss is what the user wants**, a person agrees to exactly it with `acknowledge_site_data_loss`, in the app or on the card your run shows them, and the same version then deploys. Tell them what goes, in their words, before the card appears.
- **A table or column an agent waits on** cannot be dropped or renamed until its trigger moves.
- **A table a search index reads** (``content = 'notes'``) is renamed in three steps in the same file: drop the index, rename the table, build the index again. The index keeps the old name and the old words otherwise, and the publish is refused.

`restore_site_data` puts the tables back to any moment of the last 30 days (``at``), or to just before one change (``undo``, which every `call_site_data` and every restore answers). Everything written since goes, for everyone, so a person confirms it. Files stay as they are. A restore that was cut short finishes or undoes itself within minutes, and until then a deploy or a change to the data answers 409.

## Signing people in

For an internal app, offer **Sign in with VibeTasking** and the member's Coordinator beside their work. With `update_site_oauth` and an empty `scopes` list, a workspace member can sign in without granting access to runs or other resources. Follow **Sign in from a VibeApp** in `verticals.md` for the shared button, popup and membership checks. Opening the Coordinator is a separate choice.

### The app's own sign in

An app needs no sign in: it starts open to anyone, and stays so unless its people have rows of their own or its owner limits who opens it. The platform's sign in is there from an app's first deploy with data, or from its first `update_site_access` for an app with none, at ``/__vt/sign-in``: a code sent to the person's email, or Google or Microsoft where the page offers them. There is no sender to set up and no session to keep, and it works at every address of the app, custom domains included.

- **Who gets in** is `update_site_access`, and `get_site_access` reads it: ``mode`` ``anyone`` (the start), ``signed_in`` for anyone who signs in, ``people`` for the addresses in ``people`` and the ``domains`` listed, or ``members`` for the workspace's members. It is the app owner's to choose, so ask when the brief does not say. The app's owner and the workspace's owners and admins get in whatever it says.
- **Public and private pages** live in one app: ``public_paths`` stay open in a closed app and ``private_paths`` take a sign in inside an open one, each a path or one ending in ``*``. The longest one that names a page decides. A payment webhook, another service's callback, the ``favicon.svg`` and the web manifest of a closed app each belong in ``public_paths``, since whoever fetches them signs in nowhere.
- **In the page**, link to ``/__vt/sign-in?next=/notes`` to sign in, ``/__vt/sign-out`` to sign out, and fetch ``/__vt/me`` for who is signed in (null for nobody). A page that needs a sign in sends its visitor there by itself, and a call from the page's code answers 401.
- **The page itself** is a plain one of the platform's until the app draws its own, so draw it in the app's look for any app people sign in to (**The app's own sign in page**).
- **Roles** are a shared table of the app's own (an ``email`` and a ``role``), which its server code reads against ``env.PERSON.email``.
- **An app with no data** has no ``env.PERSON``: its server code reads the ``x-vt-person`` header, the same object as URI encoded JSON, which the platform sets and strips from whatever a visitor sends.

A change of who gets in reaches people already signed in within a minute, and a member who leaves the workspace loses the app within 15 minutes. People see and change it under the VibeApp's **Access** panel (**Acceso** in Spanish), where **Limit who can open it** (**Limitar quién puede abrirla**) turns it on and off. Off is ``mode`` ``anyone`` with no ``private_paths``. An app published before this and still at its old address answers 409 until it is deployed once more.

### A sign in of the user's own

The platform's sign in is the default, not a requirement. When the user asks for another provider (Clerk, Auth0, their company's Okta or Entra), build the app on it:

- **Leave access open** (``mode`` ``anyone``, no ``private_paths``), or the visitor signs in twice. The app's own cookies and its ``Authorization`` header reach it untouched. ``/__vt/`` and the cookies that start with ``__Host-vt_`` stay the platform's.
- **Check the provider's session in server code** on every route that needs one, with the provider's own library, and keep its secret key in the site's secrets. The provider holds the passwords and the sessions.
- **Keep the provider's user ID in a column such as ``user_id``.** Declare those tables as shared in a structure file, for example ``-- shared: orders``. The database gives the app access to every row in a shared table, so its server filters every read and write by the ID it verified. Both ``env.PERSON`` and ``person_id`` refer only to a platform sign in. A visitor may have a separate platform session even when access is open. The preview's ``check`` signs in with the platform alone, so test with two accounts from the provider too.

### The app's own sign in page

Put the page at ``__vt/sign-in.html`` in the built folder, with ``<meta name="vt-page" content="sign-in">`` in its head. It then opens at ``/__vt/sign-in`` in place of the platform's, which still opens for a version without the file or without that line. The platform keeps sending and checking the codes. Its styles, script and pictures go inside the file, since a closed app serves its other files only to people already signed in, unless ``public_paths`` lists them.

The page has two steps, an email and then the code, and makes three calls, each with the header ``accept: application/json``. The two that send take a form (``new URLSearchParams({...})`` as the body):

1. As it opens, ``GET /__vt/sign-in`` with the page's own query on it. It answers ``name``, ``providers`` (a list of ``google`` and ``microsoft``, often empty) and ``message``, which says why someone was sent back here, or null. A provider's button is a link to ``/__vt/with/google?next=...`` or ``/__vt/with/microsoft?next=...``. The query can hold an ``email`` to fill in.
2. ``POST /__vt/code`` with ``email``. It answers ``challenge``, and maybe a ``message``. It answers the same for an address with no access, so the page says that a code is on its way if the address has access.
3. ``POST /__vt/verify`` with the ``challenge``, the ``code`` typed and ``next``, the page's own ``next`` or ``/``. It answers ``next``, and ``location.href = next`` finishes the sign in.

When the response is JSON and has a ``message``, show it by the field in the visitor's language. If the service is unreachable, the response can be plain text or missing. Keep the form filled in and offer a retry when a call fails. Give the code field ``autocomplete="one-time-code"`` and ``inputmode="numeric"``. A preview opens the page at ``/__vt/sign-in?own=1``, where any code signs in as person ``a``.

## Testing before a deploy

A preview runs the built app as it runs once deployed, on a copy of its data, with the new structure files already applied and nothing reaching the live app. Test it as two different people before every deploy of an app that keeps data:

1. Build into ``.scratch/sites/<reference>/``, then `copy_site_data` with the asset's id for a link that works for ten minutes, for an app not deployed yet too.
2. Start it in the background: ``node system/skills/vibetasking/app/preview.mjs .scratch/sites/<reference> --copy "<link>"``. It prints ``READY`` with its address, or why the deploy would be refused, and warns of a loss or a missing index. ``--vars <file>`` gives it values for the site's secrets, one ``NAME=value`` to a line.
3. Use every feature as person ``a``, creating something of each kind: ``curl -H "x-vt-as: a" http://127.0.0.1:8788/api/notes``, or the browser after ``/__vt/sign-in``. The same header takes ``b``, ``nobody``, or the address of someone in the copy, to open a page as that person sees it.
4. ``node system/skills/vibetasking/app/preview.mjs check`` sends everything ``a`` did again as ``b`` and as nobody. ``LEAK`` names a route that showed or changed what belongs to ``a``: it reaches for ``everyone`` without checking who asks. Fix it, build and check again. ``NOT TESTED`` names a table ``a`` has nothing in yet. ``A's rows stayed A's.`` is the answer to deploy on.
5. Deploy, then open the live app signed in as yourself.

The copy holds real people's rows, so it opens only inside the sandbox. A preview for the user to click through holds the tables and none of their rows: `share_preview` in ``sites/<reference>`` with a ``command`` that builds the app and starts the same program with ``--empty --port <port>`` and the same link, which gives an empty copy for a month. Whoever opens it picks one of the two people on its sign in page. Over the MCP, the four files of the skill's ``app/`` folder run on any computer with Node 22 and ``wrangler``.

## Rows that start an agent

A row the app adds, changes or deletes starts an agent with no code in the app: `create_trigger` on the agent with the SITE asset's ``asset_id``, ``config.event`` ``row_inserted``, ``row_updated`` or ``row_deleted`` and ``config.table``, plus ``config.columns`` to wake on a change of those alone (**Triggers** in `building.md`). It reaches the agent moments after the request that wrote the row, a change made with `call_site_data` included, and one statement starts one run however many rows it touched. Rows a restore brings back start nothing. The agent answers by writing back: `call_site_data` sets the status or the reply the page shows, and that write starts whatever waits on it, so an agent that waits on ``row_updated`` names the columns it does not write itself.

## Two apps on the same data

`set_site_data_source` has one app of the workspace use the tables, files and people of another: a booking page and the back office that runs it. The app that owns the data keeps its ``migrations/`` and changes its structure, and the other carries none. A person makes this change. It is for an app that has no data of its own yet, and the app that owns the data stays until no other uses it. The change reaches visitors once the app is published again, which the call does by itself. When that publish fails, ``served_source`` in `get_site_data` still names the data the published version uses, and calling `set_site_data_source` with the same app publishes it again.

## Personal Coordinator in an internal app

Offer the member their Coordinator beside a record when they need to ask about it or request an action they could take in VibeTasking. The chat is served by VibeTasking. The member signs in there, chooses whether to share the page context, and sends their own message. The host can open or close the chat and describe the current screen. VibeTasking keeps the person's session, chat and replies inside the chat surface. A workspace API key or a site's workspace pinned OAuth token serves the site's workspace operations only.

Every active VibeApp is allowed automatically on its VibeTasking addresses and on any active verified custom domain attached to it. External apps outside VibeTasking need their origin on the deployment's embed allowlist, or can link to the Coordinator in VibeTasking. If the app sets its own Content Security Policy, include `https://app.vibetasking.com` in `script-src`, `style-src` and `frame-src` so the widget script, styles and chat frame load. Load `https://app.vibetasking.com/coordinator.js` in the member view. Set the context when that view loads and whenever the record, view or selection changes. Use the launcher the script supplies. When the app opens inside VibeTasking or the VibeTasking browser panel owns the chat, the script hides the launcher and passes the same context to that chat. Keep calling `setContext` in every view. A separate chat button would leave two places to start a conversation. On a list view call `setContext` with the list's own context so a former record cannot be mistaken for the current one.

```html
<script src="https://app.vibetasking.com/coordinator.js" defer></script>
```

```js
function setInvoiceContext(invoice) {
  window.VibeCoordinator.setContext({
    app: "Invoice Desk",
    view: invoice ? "invoice" : "invoices",
    ...(invoice && { entityId: String(invoice.id), title: invoice.label }),
    url: window.location.origin + window.location.pathname,
  });
}

// Call this after the script loads and whenever the person opens another invoice.
setInvoiceContext(currentInvoice);
```

`app` is required. `entityId`, `title`, `view`, `selection` and `url` are optional strings. Use the app's distinct name or stable reference and the current record's own identifier. Send only the visible information needed to identify the view, such as a selected status label. Keep credentials, private row bodies and sensitive URL query parameters out of the context. The app supplies context as untrusted data and the person's message supplies the request.

When wiring an operation, identify the SITE resource and its workspace, the table or connected system holding the record, and the operations the signed in member can use there. For shared invoices in the app's own database, use `list_assets` to resolve the SITE in the intended workspace, `get_site_data` to verify its schema, and `read_site_data` with `SELECT id, status FROM invoices WHERE id = ?` and `params` holding the current `entityId`. A requested status change can use `call_site_data` with a bound status and the verified id once the workspace's access and approval checks allow it. These operations require site deploy access and can read all rows. For an app with private per person data, use an existing operation that securely enforces that person's row access, or keep those actions in the app itself. The embed grants no data access and adds no operation to the app.

Test that the chat uses the current record after moving to another one and that a member without access cannot carry out the operation. For background jobs and visitor actions, keep using the app's existing scoped workspace operations.

## Calling the VibeTasking API from the app

When an agent should act on what happens in the app (a sign up, a form sent, an order placed), let the app's data start it (**Rows that start an agent**), with no code in the app. When the event leaves no row, the app's server code calls an inbound webhook trigger's URL.

For app features that start runs or message agents, the app's server code calls the VibeTasking API's ``/v1`` operations (``https://api.vibetasking.com/v1``, reference at ``/docs``, spec at ``/openapi.json``) with an API key. When building an internal console or white label frontend where workspace members sign in with their own VibeTasking account and call ``/v1`` directly from the browser with a workspace pinned OAuth 2.1 PKCE token and live SSE run streaming, see `verticals.md`. Mint a server API key yourself when the site acts for visitors, for people signed in to the app or for background jobs:

1. `create_key` with the ``workspace_id`` from `get_me`, a ``name`` that says what it is for, and explicit ``scopes``, the narrowest set covering what the app calls (``resource:action`` strings like ``runs:read`` or ``runs:create``, since an unscoped key is refused). Omit ``expires_at`` for a key that never expires. The key is the user's own: it outlives this conversation and works until `delete_key` revokes it, so tell the user it exists and how to revoke it. The response carries ``token`` exactly once, and it can never be read again.
2. Put the token on the site as a secret at once, and nowhere else: `set_site_secrets` with ``{"VIBETASKING_API_KEY": "<the token>"}``. If the token is lost, mint a new key, set it the same way and delete the old one (`list_keys`, `delete_key`).
3. Call the API only from server code, passing the key as the ``api-key`` header from ``context.env``. Never embed it in client JavaScript and never expose it through a response.

```js
export async function onRequestPost(context) {
  const response = await fetch("https://api.vibetasking.com/v1/runs", {
    method: "POST",
    headers: { "api-key": context.env.VIBETASKING_API_KEY, "Content-Type": "application/json" },
    body: JSON.stringify(await context.request.json()),
  });
  return new Response(await response.text(), { status: response.status });
}
```

Validate and constrain what the server code forwards: it runs with the key's full authority, so a passthrough proxy hands that authority to every visitor.

Server code that reads an integration on a schedule through `call_toolkit_tool` pays for every call whether or not anything is new, 0.075 credits a Composio call and 3 a Pipedream one at the standard rate, so its cost follows how often it asks and how much each read fetches again. When what the app needs is to act on new items, the integration's own event starts an agent as they arrive with nothing billed per check, and a POLL trigger checks at its cadence for what a call costs (**Triggers** in `building.md`).

A run the app starts comes back as the run itself: its own id is ``id``, the one the app keeps to follow it with `get_run`. The key is the user's and carries no run, so a run the app starts names no run that started it, this conversation never hears of it, and the call passes no ``watch``, since a key with no run is refused ``watch: true``.

## Selling on the site

When the user wants the site to charge their customers, pair it with the workspace's STRIPE asset. The site never holds a Stripe credential: payments flow through payment links or the VibeTasking API.

- Check ``stripe account_status`` first: until ``charges_enabled`` is true the account can sell nothing, so ask the user, in a message, to finish setup from the resource card.
- **Fixed prices** need no backend at all: create the product and price, mint a payment link (``stripe create_payment_link``), and put its URL on a buy button. Links keep working across deploys until deactivated.
- **Customer specific checkout** (a known email, a return page on the site) goes through server code calling the platform's headless toolkit endpoint with the STRIPE asset's id and the key from the previous section, whose person needs edit access to that asset:

```js
export async function onRequestPost(context) {
  const response = await fetch("https://api.vibetasking.com/v1/toolkits/STRIPE/tools/stripe_create_checkout_session/call", {
    method: "POST",
    headers: { "api-key": context.env.VIBETASKING_API_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({
      asset_id: context.env.STRIPE_ASSET_ID,
      args: {
        price_id: "price_...",  // pin server-side, never from the request body
        success_url: `${new URL(context.request.url).origin}/thanks?session={CHECKOUT_SESSION_ID}`,
        cancel_url: `${new URL(context.request.url).origin}/`,
      },
    }),
  });
  const outcome = await response.json();
  return Response.json({ url: outcome.result?.url });
}
```

- Pin the ``price_id`` (and any argument that shapes an amount) in server code. Server code that forwards tool names or arguments a visitor chose hands the key's authority to every visitor: expose exactly the calls the page needs, session creation and ``stripe_get_payment`` status reads.
- Before fulfilling anything, check the payment in server code: ``stripe_get_payment`` with the returned session id must report ``payment_status: "paid"``. The success page loading proves nothing.
- The platform's application fee is applied to every link and session on its own, so never add fee arguments of your own.

## Installable web apps (for public visitors without the connector)

Any public site can be installed as a standalone app by Chrome, Edge, and Safari visitors without installing the VibeTasking connector. Include a Web App Manifest and icon metadata in the built output so browsers offer an install button and home screen shortcut:

- Ship a ``manifest.webmanifest`` file at the site root declaring ``name``, ``short_name``, ``start_url`` (``"/"``), ``display`` (``"standalone"``), ``background_color``, ``theme_color``, and an ``icons`` array with both ``192x192`` and ``512x512`` PNG icons (and optionally the ``favicon.svg`` as ``"any"``).
- Declare the manifest and mobile install metadata in ``index.html``:

```html
<link rel="manifest" href="/manifest.webmanifest">
<meta name="theme-color" content="#0f172a">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="default">
<meta name="apple-mobile-web-app-title" content="App Name">
<link rel="apple-touch-icon" href="/icon-192.png">
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
```

```json
{
  "name": "App Name",
  "short_name": "App",
  "start_url": "/",
  "display": "standalone",
  "background_color": "#ffffff",
  "theme_color": "#0f172a",
  "icons": [
    { "src": "/icon-192.png", "sizes": "192x192", "type": "image/png" },
    { "src": "/icon-512.png", "sizes": "512x512", "type": "image/png" }
  ]
}
```

## Visitor analytics

Every hosted SITE asset records aggregate, cookie free visitor traffic with no personal tracking. `get_site_analytics` with the site's ``asset_id`` and an optional trailing window ``days`` (between 1 and 90, default 7) returns total page views, requests, errors, daily trend, top paths, top countries and top external referrers. Members see the same figures under the VibeApp's **Visitors** tab (**Visitas** in Spanish).

## Notifications across web, desktop, iOS, and Android

Every hosted SITE asset shares one server side notification endpoint so you write a single notification flow for web browsers, installed desktop apps, iOS, and Android. Call `POST /v1/assets/{asset_id}/site/notify` (`send_site_notification`, scope `assets:read`) from server code (`functions/`) with a scoped `VIBETASKING_API_KEY` or from a workspace agent:

```js
export async function onRequestPost(context) {
  const response = await fetch(`https://api.vibetasking.com/v1/assets/${context.env.SITE_ASSET_ID}/site/notify`, {
    method: "POST",
    headers: { "api-key": context.env.VIBETASKING_API_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({
      title: "New message in #general",
      body: "Ana mentioned you",
      path: "/channels/general",
      profile_ids: ["<member-profile-id>"], // omit to notify every non muted workspace member who reads the site
    }),
  });
  return new Response(await response.text(), { status: response.status });
}
```

The platform verifies workspace membership and site read access, skips members who muted the site (`get_site_notifications`, `update_site_notifications`), and delivers simultaneously to the VibeTasking iOS and Android apps (opening the site at `path`), Web Push, and installed desktop apps via the Connector daemon (launching the desktop app bundle at `path` on click on macOS, and showing native notifications across deploys without reapproval). Use this server side endpoint for notifications rather than browser only `window.vibetasking.notify`.

## Desktop apps (hosted by the VibeTasking connector)

A member with a connected computer can also install any SITE asset as a native desktop app hosted by the signed VibeTasking connector. Both over the MCP with a person's key and from their Coordinator chat, `create_site_app` with the computer's ``device_id``, `list_site_apps`, `delete_site_app`, `list_device_apps`, and `delete_device_app` manage installations directly on computers that person owns or manages. Non Coordinator agent runs are refused with 403, and a member can also manage them in the app from the VibeApp's toolbar or under **Settings**, **Devices** (see **Their own computers** in `app.md`). The connector creates a local OS launcher (a macOS ``.app``, Windows Start Menu ``.lnk``, or Linux ``.desktop`` entry) opening the site inside an isolated native WebView with an optional ``window.vibetasking`` JavaScript bridge.

- **Feature detection:** The same site serves normal browsers and desktop windows. Check ``if (window.vibetasking)`` before calling desktop APIs, and inspect ``window.vibetasking.capabilities`` (``notifications``, ``tray``, ``shortcuts``, ``alwaysOnTop``, ``files``, ``commands``) so the page degrades cleanly in a regular browser or at lower permission tiers.
- **Three permission levels:**
  1. ``default`` (browser only): starts active on install. No native APIs (``notify``, ``window``, ``tray``, ``shortcuts``, ``files``, ``commands``) are exposed. The page can inspect ``window.vibetasking.level`` and call ``window.vibetasking.permissions.request("app")`` or ``request("computer")`` to ask the person to elevate.
  2. ``app`` (desktop app permissions): exposes ``window.vibetasking.notify({ title, body })``, ``window.vibetasking.window`` (``setAlwaysOnTop``, ``getAlwaysOnTop``, ``focus``, ``setTitle``), ``window.vibetasking.tray`` (``set``, ``clear``), and ``window.vibetasking.shortcuts`` (``register``, ``unregister``).
  3. ``computer`` (full computer access): offered solely when the site belongs to the computer's workspace (``ownedByWorkspace`` is true). Exposes ``window.vibetasking.files`` (``read``, ``list``, ``write``) and ``window.vibetasking.commands.run(command, { cwd, timeout_ms })`` gated by the computer's device permissions and protected path checks. A command answers ``exit_code``, ``output`` and ``timed_out``, and is stopped after 30 seconds, or after ``timeout_ms`` up to 5 minutes.
- **Deployment bound grants:** Every elevated permission grant (``app`` or ``computer``) is pinned to the site's exact deployment identifier. When a new deployment ships, ``needsReapproval`` becomes true and the effective level drops back to ``default`` until the person re-approves the new version.
- **Personal `/v1` calls vs public server keys:** For public visitors or shared workspace actions, keep a scoped API key in site secrets (``VIBETASKING_API_KEY``) and call ``/v1`` from ``functions/`` server code (**Calling the VibeTasking API from the app**). When an installed desktop app needs to act as the signed in person sitting at that computer, use ``window.vibetasking.auth`` (``status()``, ``signIn()``, ``signOut()``, ``request("/v1/...", { method, headers, body })``). The connector stores the person's ``/v1`` key exclusively in the OS keychain (outside ``state.json``) and proxies ``/v1/`` requests in native code so page scripts cannot read the raw key.

```js
if (window.vibetasking) {
  const status = await window.vibetasking.permissions.status();
  if (status.capabilities.notifications) {
    await window.vibetasking.notify({ title: "Ready", body: "Sync finished." });
  }
  const auth = await window.vibetasking.auth.status();
  if (auth.signed_in) {
    const res = await window.vibetasking.auth.request("/v1/me");
    console.log(res.status, JSON.parse(res.body));
  }
}
```