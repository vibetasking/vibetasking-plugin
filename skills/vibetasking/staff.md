## VibeTasking staff operations

Read this file only when `get_me` answers ``support`` true. A VibeTasking staff key reaches, as an ``OWNER``, every workspace that allows support, which `list_workspaces` finds by name (``q``). Naming such a workspace enters it, and its owners and admins see each entry.

A staff key also holds the staff console's operations:

- **Routing:** `list_routes`, `list_routing_rates`, `delete_routing_rate`, `delete_routing_rate_key`, `list_routing_sources`, `set_routes`, `set_routing_rate`, `get_routing_matrix`, `get_routing_shares`, `set_routing_shares`, `list_routing_changes`, `search_routing_workspaces`, `list_routing_workspace_agents`, `list_routing_groups`, `create_routing_group`, `get_routing_group`, `update_routing_group`, `delete_routing_group`, `list_routing_group_members`, `add_routing_group_member` and `remove_routing_group_member`.
- **Platform purposes, AI accounts and engine pool:** `get_platform_purposes`, `set_platform_purpose`, `delete_platform_purpose`, `list_platform_purpose_choices`, `list_platform_accounts`, `create_platform_account`, `update_platform_account`, `delete_platform_account`, `get_platform_account_trust`, `list_pool_accounts`, `create_pool_account`, `update_pool_account`, `list_pool_plans`, `get_pool_draws`.
- **Billing limits and plan prices:** `get_billing_limits`, `update_billing_limits`.
- **Platform flags, prompt reviews and shapes:** `list_platform_flags`, `get_platform_flag_summary`, `review_platform_flag`, `get_prompt_review`, `review_prompt_flag`, `retract_shape`.
- **Demos, short links and campaigns:** `list_demos`, `create_demo`, `preview_demo_research`, `create_demo_opening`, `create_short_link`, `list_campaigns`, `get_campaign`, `create_campaign`, `update_campaign`, `archive_campaign`.
- **Support console and insights:** `list_support_runs`, `get_support_run_stats`, `set_support_run_flag`, `delete_support_run_flag`, `list_support_workspaces`, `search_people`, `list_platform_insights`, `get_platform_insight_stats`.
- **Partner console:** `list_partner_clients`, `get_partner_earnings`, `review_partner`, `update_partner`.
- **Platform webhooks:** `list_platform_webhooks`, `create_platform_webhook`, `get_platform_webhook`, `update_platform_webhook`, `delete_platform_webhook` and `list_platform_webhook_deliveries` manage cross tenant platform activity subscriptions.

Every staff operation that moves money or changes pricing, routing, platform accounts, engine pools, promotions, payouts, billing limits, demos or partner commercial terms (plus partner money reads) is served to the staff member's own key and their Coordinator alone, never to another run of theirs. Read before you change: `preview_routes` and `preview_routing_matrix` show what a routing change does before `set_routes` saves it, and a rate that bills customers below cost needs ``below_cost`` true, which you send only when the staff member asked for exactly that.