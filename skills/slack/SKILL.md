---
name: slack
description: Look up Slack users and send Slack messages by the right action names.
  Composio's Slack action names do not match Slack's own API, so finding a user by
  email is find_user_by_email_address and a name or handle search is find_users or
  list_all_users. Read it before looking up a person in Slack.
---

# Slack (SlackComposioToolkit)

Over the MCP, `get_toolkit_tool` with ``name`` `slack` shows an action's
parameters before your first call to it, and `call_toolkit_tool` runs the action.

## Known action names

Composio's action names don't match Slack's own API. Use the name on the
right, not the guess on the left:

- Finding a user by email is `find_user_by_email_address`, not
  `users_lookup_by_email`.
- There is no `search_user` action. For a name or handle search use
  `find_users`, or `list_all_users` if you need to filter client-side.
