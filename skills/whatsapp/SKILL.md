---
name: whatsapp
description: Read and send WhatsApp messages through WhatsApp Web or a WhatsApp Business
  Cloud API channel. Covers chats, contacts, groups, files, voice notes, reactions,
  templates and the Business reply window. Read before the first WhatsApp send.
---

# WhatsApp (WhatsappToolkit)

The commands below carry each action's complete argument shape: call them
as written. Over the MCP, `get_toolkit_tool` with ``name`` `whatsapp` shows the
parameters of the management actions documented by name only.

## WhatsApp Web

A connected WHATSAPP asset links the WhatsApp or WhatsApp Business app on a phone. Its optional channel receives new messages and routes replies to the conversation. Check the selected account before acting. With the native toolkit, `whatsapp` on each tool is `web`, `business` or `both`. Only use actions the selected account supports.

Use `list_conversations` and `get_conversation` to read chats. Pass the chat ID exactly as returned, including any suffix. An ID ending in `@lid` identifies a user and cannot be dialed as a number. Use `list_contacts`, `get_contact`, `list_group_members` and `list_reactions` for details. `mark_read` sends a read receipt.

Send a reply with `send_message`, `send_file` or `send_voice_note`. For a new conversation use `send_first_message` with an international phone number. Only the Cloud API channel uses approved templates and the customer service window.

### Pace on a linked account

WhatsApp can restrict or ban a linked account that writes the way software does. It watches how many new chats the
account opens, how many of them nobody answers, and how many people report or block it. Answering people who wrote
first carries little risk.

- Open few new chats, with people likely to answer, and write a first message that invites a reply. A campaign to many
  people belongs on a WhatsApp Business channel with approved templates: say so before starting one from a linked account.
- An account with little history can be blocked after two or three new chats. After it is connected or reconnected, leave
  24 hours before opening new chats.
- Leave 10 to 20 seconds between messages to different people. `send_first_message` waits for its turn, so call it for one
  person at a time, never several at once.
- When WhatsApp refuses a send because of the account's pace, stop sending from that account, tell the person and continue
  later. Do not retry it, and do not switch to another of their accounts to get around the limit.

### Manage groups

`create_group` takes `members`, a list of international phone numbers or WhatsApp user IDs, and an optional `name`. It returns the new `chat_id` without sending a first message. Use `send_message` separately to write to the group.

`add_group_member` takes `chat_id` and one `member`, an international number or user ID. It does not send a private invitation when WhatsApp refuses the addition. For `remove_group_member`, pass `chat_id` and the other person's `user.id` from `list_group_members` as `member`. Only a group admin can remove someone. A conversation restricted to its own contact cannot create a group or bring someone else into it.

## WhatsApp Business commands

### Send a free-form text message

```bash
call_toolkit_tool(name="whatsapp", tool="send_message", channel_id="<channel_id>", args={"text": "Your order has shipped!"})
```

Only delivers inside the 24-hour customer service window (since the
contact's last inbound message). Omit `to`: sends default to the run's
bound contact (see Notes for when an explicit recipient is allowed).

### Send an approved template message (works outside the 24h window)

```bash
call_toolkit_tool(name="whatsapp", tool="list_templates", channel_id="<channel_id>", args={})
call_toolkit_tool(name="whatsapp", tool="send_template_message", channel_id="<channel_id>", args={"name": "order_confirmed", "language": "en_US", "body_variables": ["Alice", "#1234"]})
```

`list_templates` returns each approved template's `variables.body` /
`header` / `buttons` counts: pass exactly that many strings, in order, as
`body_variables` / `header_variables` / `button_url_variables`. Named
placeholders (`{{order_id}}`) take their values in the order they first
appear. A template
whose header is an image, video, document or location cannot be sent with
this command, so the list leaves it out.

### Send media

```bash
call_toolkit_tool(name="whatsapp", tool="send_media", channel_id="<channel_id>", args={"media_type": "image", "file_path": "chart.png", "caption": "Q3 results"})
```

Provide exactly one source: `link` (public URL, Meta fetches it),
`media_id` (from a prior `upload_media`), or `file_path` (sandbox-relative,
uploaded for you). `media_type` is one of `image`, `video`, `audio`,
`document`, `sticker`. Audio and stickers take no `caption`: send the text
with `send_message`. Only delivers inside the 24-hour window.

```bash
call_toolkit_tool(name="whatsapp", tool="upload_media", channel_id="<channel_id>", args={"file_path": "brochure.pdf"})
```

The returned `media_id` is valid 30 days. Reuse it across sends instead
of re-uploading the same asset.

### Location, contact cards, interactive messages

```bash
call_toolkit_tool(name="whatsapp", tool="send_location", channel_id="<channel_id>", args={"latitude": 41.3874, "longitude": 2.1686, "name": "Office"})
call_toolkit_tool(name="whatsapp", tool="send_contacts", channel_id="<channel_id>", args={"contacts": [{"name": {"formatted_name": "Alice Smith"}, "phones": [{"phone": "+34600123456"}]}]})
call_toolkit_tool(name="whatsapp", tool="send_interactive_buttons", channel_id="<channel_id>", args={"body_text": "Confirm your appointment?", "buttons": [{"id": "yes", "title": "Yes"}, {"id": "no", "title": "No"}]})
call_toolkit_tool(name="whatsapp", tool="send_interactive_list", channel_id="<channel_id>", args={"body_text": "Pick a slot", "button_label": "Choose", "rows": [{"id": "am", "title": "Morning"}, {"id": "pm", "title": "Afternoon"}]})
```

`send_interactive_buttons` takes up to 3 buttons. `send_interactive_list`
takes up to 10 rows. More than that, or a label too long to show whole, is
refused and nothing is sent. Both are free-form sends, so the 24-hour window rule
applies. The tapped button/row `id` comes back as the contact's next
inbound message.

### Management

```bash
call_toolkit_tool(name="whatsapp", tool="get_business_profile", channel_id="<channel_id>", args={})
call_toolkit_tool(name="whatsapp", tool="get_phone_number", channel_id="<channel_id>", args={})
call_toolkit_tool(name="whatsapp", tool="list_phone_numbers", channel_id="<channel_id>", args={})
call_toolkit_tool(name="whatsapp", tool="get_template_status", channel_id="<channel_id>", args={"name": "order_confirmed"})
```

`create_template` / `delete_template` submit or remove templates for Meta
approval.

Over the MCP, `get_toolkit_tool` shows the component shape of `create_template`.

## WhatsApp Business notes

- Omit `to`: every send defaults to the run's bound contact (the person
  this conversation is with). On contact-bound runs, and in the tasks they
  start, an explicit `to` addressing anyone else is rejected unless the
  settings of the channel this conversation is on list them or let it reach
  anyone. Don't assume it's allowed. Runs
  with no bound contact must pass `to` explicitly, in E.164 format
  (e.g. `+34600123456`).
- Meta's 24-hour customer service window gates free-form sends
  (`send_message`, `send_media`, `send_location`, `send_contacts`,
  interactive buttons/lists). Outside it, use `send_template_message`
  to re-open the conversation.

## WhatsApp Web through the browser

For tasks that operate `web.whatsapp.com` with the browser toolkit rather
than this CLI:

- Open a chat with the deep link `https://web.whatsapp.com/send?phone=<number>`
  (E.164 digits without the `+`). The deep link checks the number against
  WhatsApp's global directory. The in-page search box only searches chats
  and contacts the account already knows, so an empty search result is not
  evidence the number lacks WhatsApp. Mark a number as not on WhatsApp only
  when the deep link makes WhatsApp show its own invalid-number notice.
- The chat re-renders after text entry, detaching elements snapshotted
  earlier, and a click on a stale element index fails with "Element ... is
  gone or detached". Re-snapshot right before clicking Send, or click by
  coordinates.
- A chat can hold an unsent draft from an earlier attempt. Clear the
  compose box before typing so the leftover text does not ride along or
  duplicate the send.
