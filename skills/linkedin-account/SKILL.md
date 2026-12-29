---
name: linkedin-account
description: Use the workspace's connected LinkedIn account (LinkedinToolkit, backed
  by Unipile) to read and send direct messages, manage connections and invitations
  both ways, search people, companies, jobs and posts, read profiles, publish and
  react to posts, and manage job postings. Use it first for any LinkedIn task when
  the run has this toolkit. The Composio LinkedIn integration is a separate OAuth
  integration with its own account and actions, and the browser linkedin skill covers
  runs with no connected account plus company employees, the feed and notifications.
---

# LinkedIn account (LinkedinToolkit)

It reaches the LINKEDIN channel or asset linked to this run through a clean
Unipile-backed API, no browser to drive. Over the MCP, `call_toolkit_tool` with
``name`` `linkedin` and the channel's ``channel_id`` or the asset's ``asset_id`` runs
an action, and `get_toolkit_tool` shows an action's parameters.

## Actions

Conversation:

| action | args | returns / notes |
|---|---|---|
| `whoami` | — | own `member_id`, `name`, `public_identifier`, `headline`, `premium_features`, and the `organizations` (company pages) this account can act as: cheapest auth check |
| `list_conversations` | `limit` (default 20), `cursor` | inbox, most recent first: `chat_id`, `contact_member_id`, `name`, `unread`, `last_activity` |
| `get_conversation` | `limit` (default 20), `chat_id` | the messages of **this run's bound conversation**, oldest first, each with `from_me` and `message_id`. Pass `chat_id` (from `list_conversations`) to read another thread of the same inbox |
| `send_message` | `text` (req), `recipient` (member id, defaults to the run's bound contact), `subject` (InMail only) | picks the transport itself: a plain DM to a 1st-degree connection, InMail to anyone else while credits last. An InMail send reports `transport` and `inmail_credits_left` and spends one credit |
| `get_inmail_balance` | — | remaining InMail credits per pool (`premium`, `sales_navigator`, `recruiter`), null meaning no such subscription. Check it before sizing an outreach batch that reaches beyond 1st-degree connections |
| `send_file` | `file_path` (sandbox-relative, 15MB max), `recipient` | needs an existing chat: send a text message first if this conversation has none |
| `react_to_message` | `message_id` (req), `emoji` (req, the emoji itself) | react to a message in the conversation |
| `edit_message` | `message_id` (req), `text` (req) | own messages only, within 60 minutes of sending |
| `delete_message` | `message_id` (req) | own messages only, within 60 minutes of sending |

Profiles and search:

| action | args | returns / notes |
|---|---|---|
| `get_profile` | `identifier` (req: `/in/<handle>` slug or member id), `sections` (csv, e.g. `experience,education,skills`) | a member's profile |
| `get_company` | `identifier` (req: `/company/<name>` slug or organization id) | a company page's profile (description, industry, followers) |
| `search_people` | `keywords`, `url`, or `filters` (one required), `limit` (default 10), `cursor` | `{hits:[{member_id, name, headline, location, public_identifier, network_distance}], search, total, cursor}`: a null `cursor` means results are exhausted. `search` says which product ran, and a Sales Navigator or Recruiter hit carries `sales_navigator_id` or `recruiter_id` in place of `member_id` |
| `search_companies` | `keywords`, `url`, or `filters`, `limit`, `cursor` | company hits. `search` says which product ran |
| `search_jobs` | `keywords`, `url`, or `filters`, `limit`, `cursor` | job listings with `job_id`, `title`, `company`, `location`, `url` |
| `search_posts` | `keywords`, `url`, or `filters`, `limit`, `cursor` | posts matching the query by content |
| `list_search_parameters` | `type` (req: `LOCATION`, `INDUSTRY`, `COMPANY`, `SCHOOL`, `JOB_TITLE`, …), `keywords`, `category` (default `people`), `limit` | the `{id, title}` pairs a search `filters` field takes, scoped to the product the `category`'s search runs on |

Network and invitations:

| action | args | returns / notes |
|---|---|---|
| `list_relations` | `limit` (default 50), `cursor` | 1st-degree connections, newest first |
| `list_followers` | `limit` (default 50), `cursor` | who follows this account |
| `list_following` | `limit` (default 50), `cursor` | who this account follows |
| `send_invitation` | `member_id` (req), `note` (300 chars max) | connection request. In a contact's conversation it reaches other people only where `send_message` does |
| `list_sent_invitations` | `limit` (default 50) | pending sent invitations, each with `invitation_id`, read across as many pages as `limit` needs |
| `cancel_invitation` | `invitation_id` (req, from `list_sent_invitations`) | withdraw a stale invitation. LinkedIn blocks re-inviting the same person for weeks afterwards |
| `list_received_invitations` | `limit` (default 50) | pending invitations others sent this account, each with `invitation_id`, the inviter, and any note |
| `accept_invitation` | `invitation_id` (req) | accept: the sender becomes a 1st-degree connection |
| `decline_invitation` | `invitation_id` (req) | decline, without notifying the sender |
| `endorse_skill` | `member_id` (req), `skill_endorsement_id` (req, from `get_profile` with `sections="skills"`) | endorse one skill on a member's profile |

Posts:

| action | args | returns / notes |
|---|---|---|
| `create_post` | `text` (req), `file_paths` (sandbox-relative), `external_link`, `mentions`, `as_organization` | publish as the member, or as a company page with an organization id from `whoami` |
| `list_posts` | `identifier` (defaults to the account itself), `is_company`, `limit`, `cursor` | a member's or company page's posts with counters |
| `get_post` | `post_id` (req, or the post's share URL) | one post's text and counters |
| `comment_on_post` | `post_id` (req), `text` (req), `reply_to_comment_id`, `mentions`, `as_organization` | comment, or reply to a comment |
| `react_to_post` | `post_id` (req), `reaction` (like/celebrate/support/love/insightful/funny), `comment_id`, `as_organization` | react to a post or one of its comments |
| `list_post_comments` | `post_id` (req), `comment_id`, `limit`, `cursor` | a post's comments, or a comment's replies |
| `list_post_reactions` | `post_id` (req), `comment_id`, `limit`, `cursor` | who reacted and how |
| `list_member_comments` | `identifier` (req), `limit`, `cursor` | comments a member has written |
| `list_member_reactions` | `identifier` (req), `limit`, `cursor` | reactions a member has left |

Jobs and recruiting (job postings work on any account. Pipeline actions need Recruiter,
`save_lead` needs Sales Navigator). A posting lives on Classic or on Recruiter, and `service`
(CLASSIC, the default, or RECRUITER) says which:

| action | args | returns / notes |
|---|---|---|
| `list_job_postings` | `category` (active/draft/closed), `limit`, `cursor` | the account's job postings |
| `create_job_posting` | `title`, `location`, `workplace` (ON_SITE/HYBRID/REMOTE), `description` (all req), `company_name` or `company_id`, `employment_status`, `screening_questions`, `auto_rejection_template` | creates a **draft**, nothing goes live |
| `get_job_posting` | `job_id` (req), `service` (CLASSIC/RECRUITER) | state, counters, cost |
| `edit_job_posting` | `job_id` (req), `title`, `location`, `workplace`, `description`, `employment_status`, `hiring_project_id` | only the fields passed change, and at least one is needed. A Recruiter posting needs its `hiring_project_id` |
| `publish_job_posting` | `draft_id` (req), `mode` (FREE default), `budget`, `service` | `published` with its `job_state`, or `checkpoint_required` while LinkedIn waits for a verification code. **PROMOTED modes spend the company's real LinkedIn job budget**: only with the user's explicit ask and budget |
| `solve_job_checkpoint` | `draft_id` (req), `code` (req) | answer the verification code LinkedIn emails on publish, returning the same two statuses. Some accounts publish without a code and do not have this action |
| `close_job_posting` | `job_id` (req), `service` | close a live posting |
| `list_job_applicants` | `job_id` (req), `keywords`, `sort_by`, `limit`, `cursor`, `service` | applicants with `profile_id` and rating |
| `get_job_applicant` | `applicant_id` (req), `service` | full record: contact info, work experience. Some accounts cannot read a Recruiter applicant one by one, and the entry in `list_job_applicants` holds the same record |
| `download_applicant_resume` | `applicant_id` (req), `service` | saves the resume into the sandbox, returns the path |
| `save_lead` | `member_id` (req), `list_id` | save as a Sales Navigator lead, `list_id` required on an account without a default list |
| `add_candidate_to_pipeline` | `member_id` (req), `hiring_project_id` (req), `stage`, `applicant` | add to a Recruiter hiring project |
| `move_candidate_stage` | `member_id`, `hiring_project_id`, `stage` (all req) | UNCONTACTED/CONTACTED/REPLIED |
| `reject_applicant` | `member_id`, `hiring_project_id`, `reason` (all req), `message` | optionally notifies the applicant. Some accounts do not have this action, and `auto_rejection_template` on `create_job_posting` still works there |
| `list_hiring_projects` | `limit`, `cursor` | Recruiter hiring projects |
| `get_hiring_project` | `project_id` (req) | one project, with its job posting |

`recipient`/`member_id` everywhere takes a LinkedIn member id (`ACoAA…`), a Sales Navigator
id (`ACwAA…`), or a `/in/<handle>` vanity slug. The last two are resolved to the member id
for you, at the cost of one profile read, so pass a member id when you already hold one.
Relations, invitations and profiles always report the member id, so a Sales Navigator id
never matches them: key people you store by `public_identifier`, or by the member id
`get_profile` returns.

## Search products

`search_people` runs on **Sales Navigator** when the account subscribes to it, else
**Recruiter**, else LinkedIn's **classic** search, and the result's `search` key says
which one ran. `search_companies` runs on Sales Navigator or classic. Jobs and posts
only exist on classic.

Faceted searches take a `filters` object in the running product's shape: classic
takes arrays of ids (`{"location": ["102299470"], "network_distance": [1]}`), Sales
Navigator include/exclude objects (`{"location": {"include": ["102299470"]}}`).
Resolve the ids with `list_search_parameters` first, passing the same `category` you
are about to search, since ids are scoped per product too.

## Company-page channels

A channel bound to one of the account's company pages replies as that page, and a page
can only answer people who wrote to it first, so on such a channel `send_message` never
opens new conversations and the invitation and search actions are absent. Posting as the
page works from anywhere via `as_organization`.

## Limits

LinkedIn sets these per account, whatever tool reaches it:

- **Invitations**: roughly 80 to 100 a day and about 200 a week on a paid account. A free
  account sends about 5 a month with a note and about 150 a week without one.
- **Profile reads**: about 100 a day.
- **Search results**: about 1,000 a day, or 2,500 with Sales Navigator or Recruiter,
  counted as the hits read, not the searches made.

Space calls out at irregular intervals, never in a burst or at a fixed rhythm, and spread
a day's batch over working hours. A new or long inactive account, or one with fewer than
about 150 connections, starts with small batches and grows them over the weeks.

A 429, or an invitation refused because the account reached its limit, raises a retry
telling you to stop that action type for now. Respect it instead of looping.
