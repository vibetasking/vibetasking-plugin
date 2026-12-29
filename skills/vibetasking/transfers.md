# Copying, moving and ready made apps

What a user built in one workspace reaches another through one operation, a **transfer**: it takes agents, apps (SITE assets) and Supabase databases, with everything they cannot work without. A **ready made app** is one VibeTasking prepared, which a workspace takes as a copy of its own.

## Planning a transfer

`create_transfer` works out a plan and changes nothing. It takes the ``type`` and ``workspace_ids``, the workspaces it goes to, with what to take:

- ``resources`` names each thing by its ``kind`` (``agent``, ``app`` or ``database``) and ``id``. The agents an agent's instructions mention, the apps it uses and the app whose data another one uses come along by themselves, listed in ``brought``.
- ``workspace_id`` in its place takes every agent and app of a workspace that the user may change. The plan spells each one out.

A ``COPY`` leaves the originals as they are and may go to up to 50 workspaces. A ``MOVE`` goes to one and retires the originals once everything landed. Taking something out needs edit access to it, and bringing it in needs a seat that creates there, both checked again when it runs.

The plan is what the user agrees to, so it reads best in their words, one workspace after another:

- ``copied`` arrives as a new one of its own. An app brings its tables, files and people, and gets a new address (``new_address``). Schedules arrive switched off (``switched_off``).
- ``mapped`` uses a connection the workspace already has.
- ``setup`` is left to do there: a service to connect, a secret whose value nobody can read back, an app's own domain (``app_domain``), which stays with the original and stops with it after a move, a channel, a computer, what the Brain knows.
- ``blocking`` stops it, in one workspace or, under the plan's own ``blocking``, everywhere. An app whose published version was not kept (``version_not_kept``) or that was never published (``never_published``) is deployed once from its source first, and naming which app it is lets the user decide.
  An app or an agent that holds a database's own key (``holds_database_key``) goes nowhere until the key is out of it, since the copy would change the first database.
- ``retired`` is what a move does to an original: an agent is archived, and an app is released, so its old address stops (``old_address_stops``). Someone who shared that address needs to know before the move.

Connections, secrets, channels, members, conversations, past runs and memories stay in their workspace.

## Running it

`run_transfer` with the plan's id carries it out exactly as it was shown. When anything behind it changed since, it answers a conflict and a new `create_transfer` shows how it stands now. `get_transfer` reads each workspace's ``state`` and what landed there.

A workspace that answers ``unfinished`` got part of it. Running the same transfer again does only what is missing, in that workspace alone, and makes nothing twice. A move that fails anywhere leaves the originals working. While a move runs, its apps show their data and take no changes, for a few minutes at most.

What is left afterwards is each destination's ``setup`` lines. A Coordinator that reaches the workspace can do most of it there: `create_connection` for a service, `list_integrations` for what is connected already, `resume_triggers` or `update_trigger` once the user wants the schedules on.

## A database

An app built on a SUPABASE asset stops at ``database_not_chosen`` until the database is named in ``resources``, since a copy is a new database that is paid for every month. The plan gives its ``monthly_credits`` for each workspace, and the user hears that cost before anything runs. The workspace needs a paid plan.

The copy has the structure (tables, policies, functions) and only the rows of the ``tables`` named with it, meant for catalogs and sample data somebody looked through. Rows that belong to people who sign in never come. The copied app and agents reach the new database and no longer the first one. Its sign in providers, edge functions and stored files are set up again, and its database webhooks arrive switched off and without their headers, which are written again there (``webhook_headers``). A move does not take a database: it stays with its people.

## Workspaces named in the conversation

A message may name workspaces as ``@[Acme](ref:workspace:UUID)``. The id says which workspace is meant, and names repeat, so the id is what goes in ``workspace_ids``. The mention is a reference alone: it gives no access, changes nobody's workspace and does not decide who pays. `get_me` lists the workspaces the user belongs to and `list_workspaces` the ones their partner organization runs. A workspace neither lists is out of reach, which is all there is to tell about it.

When a name written without a mention fits two workspaces, asking which one costs a message and a wrong guess puts one client's work in another's workspace.

## A service sold to customers

When what the user is building gives each of their customers connections, numbers, mailboxes or records of their own, one workspace for the whole service keeps those apart from the user's own work: its spending, its people and its secrets are its own. It is worth offering when the design shows it, with the reason in a sentence. If the user wants it, `create_workspace` makes it and a transfer of type ``MOVE`` takes the resources there. Customers are rows of the app or conversations of its agents, and a workspace for each customer is for customers who run their own.

## Ready made apps

`list_offers` lists what VibeTasking offers now: an app or a complete starter, each with its ``code``, and `get_offer` reads the one a ``code`` or a link names. When a user asks for something one of them covers, a working copy in minutes is worth offering before building from nothing, and the user chooses.

Call `claim_offer` with the ``code``, ``workspace_id`` and ``dry_run`` set to true. Show the user the apps and agents, what remains to connect, any paused schedules and what stops the copy. Once they choose it, send the same code and workspace with the plan's ``offer.edition_id`` and no ``dry_run``. If the answer names another edition, show the new plan and get the user's choice again before copying. A partial copy can finish on the edition it began. A completed one answers with the same receipt.

Workspace members can open the copy until `update_site_access` says otherwise. If a copy includes examples, explain what they show and ask before removing anything. The original stays the same. The free plan holds one app, so a workspace that already has one makes room or upgrades first.

A link to try one app can open a private copy beside you. Check the app on the user's screen and the workspace before making a copy. If it is there, help them use it and ask what to change first. They can keep it with the conversation by signing up from the banner. A direct sign up, a collection of apps or an offer with agents can instead leave them choosing where to put it. Check what is already there before you offer to add it.