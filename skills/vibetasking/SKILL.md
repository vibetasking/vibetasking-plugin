---
name: vibetasking
description: Build, run and operate automations on the user's VibeTasking workspaces
  (agents, presets, runs, integrations, channels, assets/Resources, triggers/Automatic
  starts, Secrets/Vault, Quality checks/cases, Suggestions/insights, Brain/disks,
  VibeApps, computers, billing, keys), from an MCP client or from a run's shell
---

# VibeTasking

VibeTasking is a cloud platform for building, refining, running, and monitoring agentic automations. Users brief LLM agents in natural language, and the platform runs them. An automation is made of agents, presets, integrations, channels, assets, triggers and webhooks, and a **run** is one execution of one. Through the platform's operations you author those resources, start and inspect runs, and read each resource through its own operations. A few values (a secret's plaintext, an API key's token, a webhook's signing secret) are answered once, when they are made, and never read back.

Every resource lives under a **workspace**. Your key acts as one profile, pinned to one workspace or reaching every workspace the profile belongs to.

This file is the map: how the operations reach you, where to start, which companion file covers which area, and how a new user or a client is set up. The companion files carry the body, one per area, each holding its area's contracts, which change as the platform does, so what you remember of one may no longer hold.

## Two surfaces, one vocabulary

The same operations reach you two ways, and every file here is written once for both:

- **From an MCP client** (Claude Code, Codex, any MCP host) each operation is a tool of the VibeTasking MCP, and the tool's schema is its contract. Skills and packages are fetched with `get_skill` and `get_skill_file`, `get_package` and `get_package_file`. A client that installed the VibeTasking plugin holds the platform's skills already, each companion file in the skill's own folder beside its `SKILL.md`.

Reading rules that hold in every file:

- A name in single backticks (`create_run`, `list_agents`) is a platform operation, the MCP tool of that name. None of them is a tool of your own runtime.
- A name in double backticks (``shell_exec``, ``message_user``, ``create_run``) is a tool a run's agent holds, or a field or a value, named to describe that run from the outside.
- Where a file describes what a run's agent has and does, it describes a run from the outside. When you are yourself a run, the rest of your instructions describe what *you* have, and they win wherever the two differ.
- Where the two surfaces differ, the sentence says so in place, naming them "over the MCP" and "from a run". Seven things differ: how a file gets into or out of an entity, how a toolkit tool is called without a run, what delegating to a run buys, how a channel connection or a credential is requested from the user, where a skill's companion script lands, where a parameter contract lives, and how a run you start tells you it settled.

## Where to start

- **Resolve your workspace and profile.** Call `get_me`: it returns the ``workspace_id``, ``profile_id``, and ``scopes`` your key is bound to, plus the ``workspaces`` and ``partners`` the profile belongs to (discovery, not the key's reach). Every ``workspace_id`` / ``profile_id`` argument must match the key's binding, and ``scopes`` tells you up front what the key may do (``null`` = unrestricted). When the key is bound to a run it also returns that run's ``run_id``, ``preset_id``, and ``agent_id``. That ``agent_id`` is the authoritative answer to which agent you are running, so use it rather than an id you read off the user's screen. In a private Coordinator chat, ``app_seen_at`` gives the person's last recorded activity across the app or ``null`` if unknown. It cannot tell you whether they read a particular chat.
- **Read the workspace overview.** Before work that touches the company, if your client did not already include the workspace summary in its MCP server instructions on connect, call `get_overview` (passing ``workspace_id`` on a multi workspace key): it returns the Brain disk name and description, the person's own ``people.md`` entry, other readable disks, resource counts, and the Brain's ``index.md`` map of pages.
- **Discover presets.** `list_presets` lists the workspace's presets and the platform's, a platform preset carrying a null ``workspace_id``. A preset's ``config`` is what cascades into the run (``models``, ``language``, …). Pass the chosen ``preset_id`` to `create_agent`, or leave it unset so the agent follows the workspace's default preset (see **Choosing a tier** in `configuration.md`). A platform preset is read only to you, and a bare one-off run needs no preset at all (see **Choosing the delegation target** in `delegating.md`). A preset you create replaces the tier for its agents: copy into it the ``config.models`` of the tier they should run on (see **A preset you create** in `configuration.md`).
- **Identifiers come from listings.** `list_providers` searches what a workspace can connect (``q``, and ``category`` set to ``integration``, ``channel`` or ``asset``), each entry with the exact ``type`` its create takes and a ``tool_count`` as a hint of how many tools it carries. It does **not** embed the tools themselves. Integration entries do embed the event ``triggers`` the integration can fire agents from, each with the ``slug`` to pass as ``trigger_slug`` and, for Composio entries, the ``config_keys`` its ``trigger_config`` accepts, and this is the only place to discover them (see **Triggers** in `building.md`). An integration entry's ``connection`` says what connecting it takes: ``available`` connects as usual, ``unavailable`` means the platform cannot connect it through that provider yet and refuses its create, so turn to another entry for the same app or to **When a remote handshake fails** in `wiring.md`, and ``not_needed`` means runs use it with no integration at all.
- **Finding a toolkit's tools.** `list_toolkit_tools` takes a toolkit identifier as ``name`` (any backing: integration, asset, channel, or Composio/Pipedream slug) and lists that toolkit's tools, each tool's name and description (the names also being what a backing's tool rules and a restriction's ``exempt`` take). When you know the job but not the toolkit, `search_tools` ranks the workspace's connected tools against a plain-language ``q``, each hit carrying its ``parameters`` schema and the instance it runs on. Use the connected integration’s type as ``name`` and pass its ``integration_id`` to select its provider, version and permissions. A custom MCP server uses ``MCP`` as its name. Its display label can differ. Without an integration, pass ``provider`` for a name several providers share. If ``search_tools`` lists ``unavailable`` connections, their tools are missing from the results. Check the relevant connection before concluding that a tool is absent.
- **Calling one.** Check the account and the actions available to this caller. A run uses the linked toolkit's command. A personal Coordinator or an MCP client with `call_toolkit_tool` can also call an eligible connected tool by id with the required consent. For account selection, arguments and when to delegate, read **Calling a toolkit tool directly vs. delegating** in `delegating.md`.
- **Telling VibeTasking support.** When the person asks you to tell VibeTasking about something, or a fault of the platform's own stands between them and what they want, `send_support_message` writes it to the support team. Write ``text`` plainly in the person's language (what happened and what they expected instead, without raw ids, since they read and approve it on its card) and put any affected ids or technical diagnostics in ``details`` for the team (the workspace and this run are attached automatically). From a run, the message opens this run's own conversation with the team, and each answer reaches you as a notice that starts your next turn, so carry on with the work it concerns once it arrives. Without a run it joins the person's own support conversation, where the team answers and they read the reply. The person approves that very message on its card before it goes.
- **Writing to a colleague.** When the person wants a colleague told or asked something, `send_note` leaves it in that colleague's inbox from the person, whoever writes it. The colleague sees it in the app and by push and email, and a Coordinator listening to their inbox passes it on. It reaches nobody else and stays open in their inbox until they answer it, mark it done or dismiss it. Say what the person wants them to know or answer, with every id it concerns, since they may open nothing else. A file it should carry goes in ``file_paths`` (from a run) or ``files`` (over the MCP), and whoever reads the note reads it, so a long text goes as a file with the note saying what it holds. The person approves that very note on its card, where they can change it, before it goes. The colleague answers on the note or through their Coordinator, and the answer reaches the person's inbox, and this run as a notice that starts its next turn, as a support answer does, with the files it carries in this run's files. A note's ``files``, which `get_insight` lists, open with `get_file`.
- **Asking for a decision.** Use `send_note` with one reviewer, the work's stable `reference` and exact `revision` in `question`, and an optional `due_at` with time zone. Describe the choice and version in the text. A clarification is an ordinary reply. To decide, reply to the original question with the same reference and revision in `answer` and `decision` set to `accept` or `decline` according to the person's decision. Check the question's `answer_id` and the actual reply against the current work before proceeding. A closed item alone proves no decision. Changed work needs a fresh review. For ongoing responsibility see `operations.md`.
- **Read resources through their operations.** Every resource answers its own representation: `list_*` pages through it newest first and filters by the fields it declares, `get_*` reads one in full, and `expand` embeds a related row (`get_agent` with ``expand=preset``). There are no tables to inspect and no `data` bags to dig through: a field the representation does not answer is not part of the platform's surface. See **Reading resources** in `data.md` for paging, filters, merges and the error shape.
- **Writes are merges.** An `update_*` changes only the fields it is sent, a null clearing a field that may be cleared. Send ``If-Match`` with the ``etag`` you read to refuse a write when the row moved since, and an ``Idempotency-Key`` on a create or a start so a retried call never does the work twice (a run's own calls send theirs on their own).
- **Files.** Every file lives on a disk: a run's, an agent's, a preset's or a shared one. `get_run`, `get_agent` and `get_preset` list the disks they see under ``mounts``, each with its ``disk_id``, and `list_files` with a ``disk_id`` lists the files stored there, each with its ``id`` and its ``path`` (relative, e.g. ``downloads/report.xls``, ``path`` for one file, ``path_prefix`` for one folder). `get_file` takes that id as its ``file_id``. Over the MCP, `get_file` answers a short-lived link to fetch the bytes yourself: there is deliberately no raw-bytes tool, since bytes through a text tool channel would arrive corrupted. From a run, `get_file` with the ``file_id`` and an ``output_path`` lands the file in your sandbox. On either surface, when you need more than a couple of files, call `create_file_archive` instead: one link to a zip of a disk's files (``path_prefix`` narrows it to one folder), fetched (with ``curl`` from a run) and unzipped in a single round trip. Writing files is `agents.md`'s **Resource files**.
- **Platform changelog.** Recent platform releases and API updates are published at ``https://api.vibetasking.com/changelog`` (append ``?raw=true`` for plain Markdown when checking recent changes).

## The files

A file whose area needs a fact about the account says so: skip it while the fact does not hold, and read it once it does.

- `runs.md`: a run's lifecycle, starting and messaging runs, channel contacts, parking a message on a schedule, replay and abridging.
- `agents.md`: the agent as an authored object and its artifact files.
- `configuration.md`: presets, the run configuration keys, tiers and models, and where the workspace's AI runs.
- `wiring.md`: connecting integrations, assets and channels, personal VibeApp connections, the AI notice to offer on any work on a channel an agent answers, checking incoming email and processing blind copies, WhatsApp numbers and groups, voice agents and SIP trunks, cold outreach domains and mailboxes (orders, DNS repair, rotation), Stripe catalog and payment links, `CLOUD_COMPUTER`, LinkedIn seats and contracts, regulated phone number bundles, and custom channels.
- `confidential.md`: keeping data out of the AI's reach when the person asks for it: an integration's protected fields, and a custom integration for an API no provider offers.
- `runtime.md`: how the agent executes inside a run, needed to read a trace and to write prompts in the runtime's own terms.
- `delegating.md`: delegating to a run, operating an asset by type, and choosing the delegation target.
  - Over the MCP, it also covers calling a toolkit tool directly instead.
- `data.md`: reading resources (paging, filters, expanding), merges and errors.
  - It also covers reaching a database asset's own project.
- `building.md`: the build and iterate loop, changing what existing agents do (their history first, a change tested on an ordinary input too, a check some agents cannot make), watching what runs (cases, restrictions), the field rules, packages, writing agent prompts, fixing a misbehaving agent, routing agents, triggers, and pausing triggers or halting the workspace.
- `webhooks.md`: a webhook to any HTTP destination: the ``filter`` expression that also narrows triggers, watches and MCP subscriptions, the request template, its escaping and secrets, previewing one, echo loops, and recipes for Slack, Discord, Teams and Google Chat.
  - Its recipes also cover PagerDuty, Linear, Twilio and a JSON API.
- `operations.md`: the asks inbox (reading, delegating, closing, reopening, surfacing held items), suggestions and activity logs, notifications, webhooks, API keys, removing what was connected, workspace members, privacy erasures, emergency halt, network refusals, workspace overview and previews, a demo workspace's company record and the connect pages' branding, sharing, conventions and worked examples.
  - It also covers secrets and the Vault.
  - It also covers referrals and partner tools (billing, premiums, seats, quality and earnings for a partner membership).
- `costs.md`: credit metering, diagnosing spend and price changes, own subscription limits and fallbacks, and cost optimization levers.
  - It also covers plans, credit top-ups, auto-recharge and partner client billing.
- `transfers.md`: copying or moving agents, apps and databases to other workspaces, what a plan says and what is left to set up, workspaces named in a message, a workspace of its own for a service the user sells, and the ready made apps VibeTasking offers.
- `sites.md`: web apps on a SITE asset: deploying and editing a site, the tables, files and sign in every app has of its own with nothing to buy, who gets in, changing tables without losing rows, testing a version as two different people before it deploys, embedding the member's Coordinator with context from the current record, rows that start an agent, two apps on the same data, server code and secrets, calling the API from server code, selling with the STRIPE asset, and installing a site as a native desktop app on a connected computer with `window.vibetasking`.
- `databases.md`: an app on a SUPABASE asset, for the few that need one (tables already there, another system connecting directly, live changes, Postgres itself, over 10 GB) and those already built on one: its auth, email sender, tables under row level security and storage.
- `verticals.md`: Sign in with VibeTasking for workspace members, the shared popup, identity only access and OAuth 2.1 PKCE for VibeApps and white label frontends on a SITE asset: registering a site's public PKCE client (`update_site_oauth`, `get_site_oauth`, `delete_site_oauth`), workspace pinned consent, copy ready TypeScript starter modules for OAuth PKCE, typed `/v1` calls, direct browser SSE run streaming, previews, voice calls, and speech.
- `disks.md`: named disks (the workspace's Brain and standalone disks), making and sharing them, attaching them to agents, presets, runs or sites, searching their files and citing them, teaching them, skills kept on a disk, reading raw Brain captures (`get_disk_log`, `search_logs`), and the Brain and its curator.
- `app.md`: what a person does in the app, in the Chrome extension, and with the desktop connector, and the operation that makes the same change where there is one: workspace and account settings (General, Plan & billing, People & permissions, Inbox, Security Sign in/SSO/SCIM/Privacy/Network/Activity, Coordinator, Agent defaults, Code of conduct, Approvals, AI providers, Developers and MCP access, Profile, Preferences, Notifications, Referrals), Analytics, sharing a run, VibeTasking Line, Partner Console, recording a task and learning a procedure from desktop episodes, the Chrome extension (install link, connecting a browser, pinning a browser, side panel), connecting a computer (direct install commands, macOS screen grants, Chrome bridge, putting an agent or chat on it, SSH reach, CLI session recording and backfill, computer instructions and automatic CLI plugin setup, desktop apps, device permissions and gates, standalone CLI), dictating and talking with the Coordinator, taking over a channel conversation, and the Academy.
- `staff.md`: VibeTasking staff console operations, campaign links, preparing and publishing app and agent editions, demos, routing, platform accounts and pools, billing limits, flags, finances, promotions, payouts, support and partner admin. Read only when `get_me` answers ``support`` true.

## App names

The app shows people plain names rather than API names: the Vault and its vault items are **Secrets** (Secretos), assets are **Resources** (Recursos), triggers are **Automatic starts** (Inicios automáticos), cases are **Quality checks** (Controles de calidad), insights are **Suggestions** (Sugerencias), the workspace's brain disk is the **Brain** (Cerebro), any other named disk is a **disk** (disco), and presets are **Presets** (Configuraciones). A run a person talks in is a **chat**, and a contact's run on a channel is a **conversation** (conversación).

## First contact and billing

Start every session with `get_me`. It names your profile, the workspace the key is pinned to (``null`` for a key across every workspace), the ``workspaces`` the profile belongs to with the role held in each, and the ``partners`` it belongs to. When it answers ``support`` true, the key is a VibeTasking staff member's own: read `staff.md` for staff workspace reach and staff console operations.

Then `get_billing` on the workspace you will act in: the plan, the account type and the spendable balance govern everything that follows, and a fresh account starts on a trial balance.

Everything runs on workspace credits, which people buy at 100 per euro (one credit equals one euro cent). Usage, run, and resource costs are stated in credits, and when you also give the euro equivalent (for example, when a person asks in euros), pair it with the credits (for example, `453 credits (€4.53)`), never euros on their own, so it stays clear the cost is drawn from workspace credits rather than charged directly in euros. Only subscription plans and credit packages from `list_plans` are priced directly in euros.

Two shapes cover most users:

- **One workspace, one subscription.** The user builds for themselves, in their own workspace.
- **A builder working for clients.** The user builds automations for other companies. Each client gets its own workspace: `create_workspace` with the client's name, build there, then `create_invitation` to bring the client in as ``OWNER`` once the automation stands so the client runs the workspace, its members and its billing beside you, and can release you. On a personal workspace you are its ``OWNER``. With ``partner_id``, the partner organisation's ``OWNER``s join as ``OWNER`` and a partner ``ADMIN`` creator joins as ``ADMIN`` (so a partner ``ADMIN`` has a partner ``OWNER`` send the client's ``OWNER`` invitation). A key across every workspace or the user's own Coordinator chat reaches the new workspace at once.
  - Clients who want to manage their workspace from a messaging app rather than the web app can use a **VibeTasking line** (see **VibeTasking Line** in `app.md`): `list_lines` returns every currently live line with its channel type, address, and direct link (check it before naming specific platforms), and calling `create_invitation` without ``email`` produces a link invitation with the web link plus prefilled links for open lines that support prefilled invite messages (such as WhatsApp and Telegram) so a new client joins and binds their Coordinator chat in one step.

## Mentions

A **mention** is an inline reference to another platform object, written as ``@[NAME](ref:TYPE:ID)`` with the type lowercase, one of ``agent``, ``preset``, ``run``, ``integration``, ``channel``, ``asset``, ``folder``, ``vault`` (a vault item), ``trigger``, ``case`` (an evaluation case), ``insight``, ``workspace`` (a reference to one, which gives no access to it, see `transfers.md`), ``disk`` for a named disk, and ``file`` for a file of one, whose id is the file's ``file_id`` with ``:<page>`` after it to open a PDF at that page, or ``@<second>`` to play a recording from that second (see `disks.md`). Any other shape is invalid. Mentions can appear in preset and agent prompts, in user messages, and in your own messages, and render as links in the app that open the object, each with the object's own icon beside its name (an agent's, preset's or folder's emoji, an integration's logo). Whenever your copy creates, changes, or discusses a specific platform object, write it as a mention rather than a bare name so it resolves to the real entity, in otherwise plain prose, and let the link carry the icon. A mention of an integration, asset, or channel carries that backing's id, which is also the ``--account <id>`` handle the agent passes to pick it when more than one of its type is connected. A mention of an agent carries the agent's id and doubles as the allow-list entry an ownerless run's ``create_run`` checks (see **Routing agents** in `building.md`).

---

Companion files, each in this skill's folder beside this file:
- agents.md
- app.md
- app/access.js
- app/isolation.mjs
- app/preview.mjs
- app/runtime.js
- building.md
- confidential.md
- configuration.md
- costs.md
- data.md
- databases.md
- delegating.md
- disks.md
- operations.md
- runs.md
- runtime.md
- sites.md
- staff.md
- transfers.md
- verticals.md
- webhooks.md
- wiring.md

A ``system/skills/<skill>/<file>`` path cited above names ``<file>`` in the ``<skill>`` folder of this plugin's skills, next to this skill's own folder.
