---
name: composio
description: Use the third-party services a person connected (Gmail, Slack, Google
  Sheets and more than a thousand others) through Composio, by discovering an integration's
  actions and their parameters and calling them with a JSON payload. Read it before
  the first call to a service that has no skill of its own, and for how to filter,
  paginate and save a large answer.
---

# Composio

1000+ third-party services (Gmail, Slack, Google Sheets, etc.) through a unified CLI.

## Commands

```bash
list_toolkit_tools(name="gmail")                 # list actions for a toolkit
get_toolkit_tool(name="gmail", tool="gmail_fetch_emails")    # show parameters for an action
call_toolkit_tool(name="gmail", tool="gmail_fetch_emails", integration_id="<integration_id>", args={"query": "from:user@example.com", "max_results": 5})
call_toolkit_tool(name="slack", tool="slack_send_message", integration_id="<integration_id>", args={"channel": "#general", "markdown_text": "Hello"})
```

Over the MCP, `list_toolkit_tools` with the toolkit as ``name`` lists its actions, `get_toolkit_tool` shows an action's parameters, and `call_toolkit_tool` runs one.

## Tips & Tricks

- Most query actions have parameters that allow you to apply filters or paginate their results. Use them. Third-party services can have tons of data, and it's not practical to read all of it at once, as most of it won't be relevant for the task at hand. Apply strict filters, gradually relaxing them if required.
