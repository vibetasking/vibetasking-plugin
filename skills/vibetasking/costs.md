# Credits and metering

Everything on the platform runs on workspace credits, sold at 100 credits per euro (one credit equals one euro cent). Usage, run, and resource costs are stated in credits, and when you also give the euro equivalent (for example, when a person asks in euros), pair it with the credits (for example, `453 credits (€4.53)`), never euros on their own, so it stays clear the cost is drawn from workspace credits rather than charged directly in euros. Only subscription plans and credit packages from `list_plans` are priced directly in euros.

- **What consumes credits.** Model turns, sandbox compute (CPU, memory and runtime), metered tools and searches, auxiliary platform calls around a run (naming, summaries, memory), managed assets (monthly rentals plus per-use SMS, email, voice telephony and running hours on a Cloud Computer), scheduled poll checks, and evaluations. Pending micro-accruals (such as sandbox storage or fractional metered calls) settle nightly and show under ``pending`` in `get_billing`.
- **Included Coordinator use and free windows.** Paid plans include a monthly allowance of Coordinator use, which covers Coordinator turns at zero credits until it runs out (`get_billing_allowance` reports the percent used and reset date, and 404 when none applies). Promotional free windows waive a role's turns until their end date (`free_credits` on `get_run_costs`). Past the allowance or window, Coordinator turns bill credits normally.
- **Own subscriptions and API accounts.** When a workspace connects its own Claude Code, Codex or Antigravity subscription (or on Enterprise, its own API key or cloud tenancy), turns served by that account bill the model to the user's provider and add only a reduced platform share in credits, while sandbox compute and platform auxiliary calls around the run still bill credits. Under ``provider: "automatic"`` (the default), if an own subscription hits its usage window or loses login, the run automatically falls back to VibeTasking's providers and bills full model credits so work does not stall. That fallback is one of the most common reasons workspace spend suddenly jumps.
- **Shared billing and partner billing.** A workspace's `get_billing` reports ``shared`` (several workspaces pooling one subscription and balance), ``linked`` (originated by another workspace), and ``billed_by`` (whether the workspace pays itself or its partner carries the bill). In partner-billed workspaces, a partner's allotment can cover included usage while partner premiums (``multiplier``, ``stipend``, ``soft_limit``) shape what the client workspace sees per run.

# Diagnosing spend and price changes

When a user or partner asks why spend jumped, why one run cost more than another, or why prices changed in a workspace, follow the live records in order rather than guessing from memory:

1. **Check the workspace's billing state and rate.**
   - Call `get_billing` for the active plan, ``credit_total``, ``pending`` accruals, ``shared``/``linked`` billing, ``billed_by``, and auto-recharge settings (``recharge``).
   - Call `get_billing_pending` to break down today's unbilled non run accruals by ``day``, ``kind``, ``subjects`` (tool names, trigger IDs, resource IDs) and calling API ``keys``.
   - Call `get_billing_allowance` to check whether included Coordinator use is exhausted (100 percent) or reset recently.
   - Call `get_billing_rate` to check the workspace's platform base rate (partner premiums are inspected separately with `get_partner_client_premiums` or via ``stipend_credits`` and ``floor`` on `get_run_costs`).

2. **Split spend over time and by driver.**
   - Call `list_usage` with ``start``, ``end``, ``bucket_width`` (``1h``, ``1d`` or ``1mo``), and ``group_by`` combining ``agent_id``, ``asset_id``, ``profile_id``, ``variant`` and ``kind`` (comma separated) to compare before and after the change. Category splits into ``agent``, ``direct_calls``, ``automations``, ``voice``, ``sms``, ``email``, ``asset_usage``, ``asset_rental``, ``asset_purchase``, ``evaluation``, ``adjustment`` and ``other``, and ``kind`` splits non run charges into ``direct_call``, ``poll_checks``, ``trigger_condition``, ``weekly_digest``, ``prompt_review``, ``rules_distillation``, ``assets`` and ``computer_hours``. Debits only: credit purchases and refunds stay out of this series. Page with ``cursor`` while ``next_cursor`` is set. Requires ADMIN role and ``usage:read``.
   - Call `list_billing_ledger` (requires ADMIN role and ``billings:read``) to inspect individual ledger movements: pass ``has_run`` set to ``false`` (and optional ``kind``, ``start``, ``end``) to read the exact ``note``, ``count``, ``subjects`` (tool names for ``direct_call``, trigger IDs for ``poll_checks`` and ``trigger_condition``, agent or preset IDs for ``prompt_review``, document paths for ``rules_distillation``) and calling API ``keys`` behind any non run charge. Cross reference ``keys`` with `list_keys` and trigger IDs with `list_triggers`. Pass ``types`` set to ``REFUND,ADJUSTMENT`` to verify any credit refunds or adjustments before quoting net spend.
   - From a Partner Coordinator or account-wide partner key, call `list_partner_client_usage` with ``partner_id`` and ``workspace_id`` (same parameters and shape as `list_usage`), and compare across clients with `list_partner_clients`, `get_partner_client_billing` and `get_partner_client_premiums`.

3. **Find the top runs and inspect their breakdown.**
   - Call `list_runs` with ``sort`` set to ``-credit_used`` (narrowed by ``agent_id``, ``variant`` or ``created_gte``) to surface the highest-spending runs directly.
   - On each outlier run, call `get_run_costs` with ``run_id``. Read:
     - ``models``: every model called (main agent, sub-agents, auxiliary), its ``requests`` count, and its ``source`` (``own`` for the workspace's own account or subscription, ``vibetasking`` for VibeTasking's providers, or ``mixed`` when both an own provider and VibeTasking served the same model in this run).
     - ``breakdown``: billed usage credits split cleanly across ``models``, ``compute`` (sandbox compute), ``other`` (metered tools and native tool fees) and ``auxiliary`` (platform calls around the run).
     - ``stipend_credits`` and ``floor``: any partner per-run fee or minimum floor added on top.
     - ``waived_credits``, ``included_share`` and ``free_credits``: what Coordinator included use, a recorded local session, a partner allotment, or a free window covered.
     - ``assets`` (each with ``counted`` showing whether ``credit_used`` already includes it, so total non-evaluation cost is ``credit_used`` plus uncounted asset credits) and ``evaluations``.
   - Remember a turn bills when it ends, so an in-progress run reads below its final total.

4. **Check own subscription limits, provider fallbacks and alerts.**
   - Call `list_accounts` to inspect connected workspace accounts and check ``refused_at`` / ``refusal`` for expired logins, revoked keys or quota refusals.
   - Call `get_account_usage` with ``account_id`` (and optional ``days``) on any Claude Code, Codex or Antigravity subscription to read its live 5-hour and 7-day utilization windows, reset times, and which recent runs drew the most from it.
   - Call `get_purposes` (passing ``agent_id`` or ``preset_id`` when checking a specific agent) to inspect ``options`` and see whether an own provider has a ``reason`` blocking it (``busy`` at its limit window, ``refused``, ``role`` switched off for agents, or ``off``) and whether ``tiers`` show a discount or relative cost shift.
   - Call `list_activities` with ``type`` to check cost and provider events: ``ENGINE_ACCOUNT_LIMITED`` (subscription hit its usage window), ``ENGINE_ACCOUNT_REFUSED`` (account rejected a turn), ``ENGINE_SWITCHED`` (run fell back to another engine or provider), ``COST_DRIFT`` (agent spent above its usual range), ``ALLOWANCE_USED`` (included Coordinator use reached 80 percent or 100 percent), ``TRIGGER_LIMIT`` (trigger hit its cap), ``LOW_CREDIT`` and ``CREDITS_EXHAUSTED``.

5. **Check recent edits to agents, presets and triggers.**
   - Call `list_edits` with ``table_name`` set to ``agents``, ``presets`` or ``triggers`` (and optional ``record_id``) to see whether someone switched a tier or ``preset_id``, pinned an expensive model or higher ``effort``, lengthened prompts, added an evaluation case with ``on_change`` replays, or tightened a cron trigger right before spend climbed.

6. **Partner-level checks (Partner Coordinator and partner admins).**
   - Call `get_partner_billing` for partner-wide balance, shared client billings and allotments, `get_partner_client_billing` for one client's billing shape, `get_partner_client_premiums` and `preview_partner_client_premiums` for workspace or per-agent multipliers/stipends/floors, `list_partner_movements` and `list_partner_months` for billed history and monthly totals, and `get_partner_earnings` for commission and payout state.

# What a case costs and catches

`list_evaluation_checks` breaks down evaluations by case and agent. Compare `get_evaluation_stats` and `list_evaluations` with the runs that triggered them. Look for useful interventions, overrides, missed mistakes, duplicate coverage and the cost of checking each run. More flags may mean better detection. A rare but costly failure can justify a quiet check. Consider a narrower condition or a rehearsal example where it preserves protection. A change to a live safeguard deserves evidence about what would get through and the owner's decision where required.

# Keeping spend under control

Base every recommendation on what the live state above actually shows, and state the concrete tradeoff before making changes.

- **Bring your own harness subscriptions (Claude Code, Codex, Antigravity).**
  - **Which subscription to recommend:** recommend **Claude Code** first when the user asks which subscription to connect for lower credit spend, as it is the most reliable option for both workspace agents and Coordinator chats. **Codex** (ChatGPT) and **Antigravity** are also supported when the user already pays for one, with Claude Code still the stronger primary pick. On **Codex**, warn the user up front that sessions disconnect frequently whenever the same account is also used elsewhere (such as on their own computer), which requires reconnecting or causes ``automatic`` runs to fall back to VibeTasking credits.
  - **For workspace agents, Brain and shared Coordinator:** a workspace owner connects a Claude Code, Codex or Antigravity subscription under **Settings > Connections > AI providers** (in Spanish, **Ajustes > Conexiones > Proveedores de IA**) and switches on the roles it should serve (Coordinator, Brain, Agents).
  - **For individual Coordinator chats:** any member can connect their own personal Claude Code, Codex or Antigravity subscription under **Settings > Agents > Coordinator** (in Spanish, **Ajustes > Agentes > Coordinador**, **Your personal subscription** / **Tu suscripción personal**) so their own Coordinator chats draw on their subscription without changing workspace agents.
  - **Preventing silent credit spillovers when a subscription hits its limit:** explain the two choices on ``config.models.turn`` entries. ``provider: "automatic"`` keeps runs going by falling back to VibeTasking credits whenever the subscription hits its 5-hour or 7-day limit, whereas pinning ``provider`` to the subscription's ``account_id`` (from `list_accounts`) keeps that agent strictly on the subscription and stops the run if the limit is reached instead of billing full model credits. Add a second entry (such as a lighter model or another connected subscription) if the user wants a controlled fallback chain.
  - **Enterprise API accounts:** Enterprise workspaces can also connect their own OpenAI, Anthropic, Google Gemini, Azure OpenAI, AWS Bedrock (with `get_account_trust` returning the IAM trust policy's principal, external ID and permissions), Google Vertex or OpenAI-compatible accounts under **Settings > Connections > AI providers** (**AI provider keys** / **Claves de proveedores de IA**).

- **Right-size model tiers, effort and sub-agents.**
  - Compare tiers using ``relative`` from `get_purposes` (passing ``agent_id`` for that agent) rather than guessing from tier badges: moving from ``Ultra`` to ``Balanced`` or ``Efficient`` cuts per-turn model spend substantially, while switching tier on an agent turn whose ``on`` is ``own`` saves no credits on the model itself. Before switching a live agent's tier or effort, benchmark the candidate safely against its examples with `test_agent` (passing ``preset_id``, optional ``config``, and ``trials`` up to 5, using ``config`` when the agent pins its own ``config.models`` since agent settings take precedence over a candidate ``preset_id``) so you report measured pass rate stability and credits per run.
  - Lower ``effort`` on ``config.models.turn`` entries where deep reasoning is unnecessary, and check whether heavy runs browse where ``web_search`` or ``curl`` suffices, or dispatch sub-agents on a costlier preset than their work needs.

- **Trim per-run overhead and agent architecture.**
  - Split fan-out tasks into a lightweight launcher plus per-item agent runs so one conversation's context does not grow quadratically across items (see **Architect for cost** in `building.md`).
  - Move deterministic repeated steps into scripts on the agent disk and use the ``decision`` toolkit for repeated item classifications.
  - For long-lived ``VIBETASKING`` runs, compress stale history between turns with `abridge_run`.
  - On high-frequency simple agents, turn off ``planning``, ``describe_task`` and ``describe_events`` in ``config`` to drop auxiliary calls.
  - Audit evaluation cases (`list_cases`): prefer ``Decision`` over ``Judge`` where pass/fail suffices, set ``policy.sample`` below 1.0 on high-volume agents, and watch the cost of ``on_change`` or ``cron`` example replays.

- **Eliminate idle trigger and channel spend.**
  - Replace frequent polling crons with event triggers, inbound webhooks or integration polls (which start a run only when new items arrive).
  - Set ``coalesce_seconds`` on bursty triggers to fold rapid events into one run, and set channel ``settings.hours`` so off-hours messages park without spinning up runs.

- **Cut sandbox compute costs.**
  - If ``breakdown.compute`` dominates `get_run_costs`, check for long waits inside ``shell_exec``, oversized dependencies reinstalled every run, or heavy data loops. Moving recurring desktop or persistent-environment agents onto a member's connected computer (`list_devices`, ``config.computer``) incurs zero cloud sandbox compute (billing model and tool credits normally). For shared persistent cloud environments, compare a hosted ``CLOUD_COMPUTER`` asset's monthly rent and running hours against repeated ephemeral sandbox rebuilds.

- **Put hard spending guardrails in place.**
  - Set ``daily_credit_limit`` on unattended agents or presets (`update_agent` / `update_preset`) so a runaway loop parks on a card until midnight UTC or manual approval.
  - Set ``credit_limit`` paired with ``daily_reset: true`` on channel agents to bound spend per contact per day (without ``daily_reset``, ``credit_limit`` is a lifetime cap on that conversation).