---
name: pipedream
description: Use the third-party services a person connected (Gmail, Google Sheets
  and thousands of others) through Pipedream, by discovering an app's actions and
  their parameters and calling them with a JSON payload. Read it before the first
  call to a service that has no skill of its own, for how to list the valid values
  of a parameter, and for how to filter and save a large answer.
---

# Pipedream

Thousands of third-party services (Gmail, Google Sheets, etc.) through a unified CLI.

## Commands

Over the MCP, `list_toolkit_tools` with the app as ``name`` lists its actions, `get_toolkit_tool` shows an action's parameters, and `call_toolkit_tool` runs one.

## Tips & Tricks

- Some parameters offer remote options (channel ids, sheet ids, pipeline ids). When you already know the id (from a prior read action), pass it directly. Otherwise call the app's `configure_prop` action to list the valid label/value pairs:

The app may answer one page of options at a time. When yours is missing, search with `query`, or ask for `"page": 1` and up, passing the `context` of the last answer, if it had one, as `prev_context`.

- Most query actions have parameters that allow you to apply filters or paginate their results. Use them. Third-party services can have tons of data, and it's not practical to read all of it at once. Apply strict filters, gradually relaxing them if required.
