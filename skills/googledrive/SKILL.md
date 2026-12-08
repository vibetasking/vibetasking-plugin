---
name: googledrive
description: Find, upload, move, share and inspect files and folders in a person's
  Google Drive. Covers the working action names and their JSON shapes (Composio's
  names often differ from Google's), the four upload actions and which to pick by
  size, how to check an upload landed, which metadata fields to ask for, and how to
  grant sharing permissions. Read it before the first Google Drive call.
---

# Google Drive (GoogleDriveComposioToolkit)

The shapes below cover the actions most tasks need: call them as written. Over
the MCP, `get_toolkit_tool` with ``name`` `google_drive` shows the parameters of
an action this file leaves undocumented, and `call_toolkit_tool` runs one.

## Known action names

Composio's action names often don't match Google's own API. Use the name on
the right, not the guess on the left:

- Finding a folder is `call_toolkit_tool(name="google_drive", tool="googledrive_find_folder", integration_id="<integration_id>", args={"name_exact": "<name>"})`, or
  `call_toolkit_tool(name="google_drive", tool="googledrive_find_folder", integration_id="<integration_id>", args={"name_contains": "<text>"})` for part of a name, not
  `search_file` and not `name`.
- Finding or listing files by query is `find_file`, not `list_files` (that
  action doesn't exist).
- Creating a folder is `call_toolkit_tool(name="google_drive", tool="googledrive_create_folder", integration_id="<integration_id>", args={"name": "<name>", "parent_id": "<id>"})`, not
  `folder_name` or `parent_folder_id`.
- Moving a file is `call_toolkit_tool(name="google_drive", tool="googledrive_move_file", integration_id="<integration_id>", args={"file_id": "<id>", "add_parents": "<folder id>", "remove_parents": "<old folder id>"})`.
- Sharing a file or granting access is `create_permission`.

## Uploads

Uploading a file takes `file_to_upload` and `folder_to_upload_to`, not
`file_path`/`parent_id`. There are four upload actions. Pick by size and
intent, don't just try `upload_file` and fall back by trial and error:

- `call_toolkit_tool(name="google_drive", tool="googledrive_upload_file", integration_id="<integration_id>", args={"file_to_upload": "<path>", "folder_to_upload_to": "<id>"})`: new file,
  **5MB max**. An invalid or missing folder id silently lands the file in
  Drive root with exit 0, so resolve the folder id first (`find_folder`).
- `call_toolkit_tool(name="google_drive", tool="googledrive_resumable_upload", integration_id="<integration_id>", args={"file_to_upload": "<path>", "folder_to_upload_to": "<id>", "chunk_size": 5242880})`:
  new file over 5MB (`chunk_size` must be a multiple of 256KB).
- `call_toolkit_tool(name="google_drive", tool="googledrive_upload_update_file", integration_id="<integration_id>", args={"file_id": "<id>", "file_to_upload": "<path>"})`: replace an
  existing file's content.
- `call_toolkit_tool(name="google_drive", tool="googledrive_upload_from_url", integration_id="<integration_id>", args={"name": "<name>", "source_url": "<url>"})`: persist an
  externally-hosted file server-side. `source_url` must be a direct,
  publicly-fetchable file URL. A landing or share page (e.g. a WeTransfer
  share link, not the raw asset URL behind it) downloads as HTML, not the
  file, and the action still exits 0.

After uploading a large or externally-sourced file, call `get_file_metadata`
and confirm the returned `size` roughly matches the source file's size before
treating the upload as done. A mismatch means you uploaded the wrong content
(e.g. a redirect or landing page). Don't proceed as if it succeeded.

## Metadata and sharing

- `call_toolkit_tool(name="google_drive", tool="googledrive_get_file_metadata", integration_id="<integration_id>", args={"file_id": "<id>"})` omits most fields by default (`size`,
  `webViewLink`, `parents`, `owners`, `modifiedTime` among them). Add
  `"fields": "id,name,mimeType,size,webViewLink"`, or `"*"` for everything,
  whenever you need more than the basics, including the upload size check
  above. `file_id` is the opaque Drive id, never a file name: resolve names
  with `find_file` first.
- Sharing is `call_toolkit_tool(name="google_drive", tool="googledrive_create_permission", integration_id="<integration_id>", args={"file_id": "<id>", "role": "reader", "type": "anyone"})`
  for a public link, or `"type": "user", "email_address": "<addr>"` for one person
  (`"type": "group"` works the same). Roles are `reader`, `commenter`,
  `writer`, `owner`. The shareable link itself comes from
  `get_file_metadata` with `"fields": "webViewLink"`.
