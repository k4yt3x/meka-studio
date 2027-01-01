# API schema maintenance

`meka-0.100.0.json` was captured from Meka `0.100.0`, commit `b53be073d7ee862f7645ac3bca4c6506876708eb`, through `/v1/openapi.json` with `[serve].docs = true`. The generated REST types are committed in `web/src/api/schema.d.ts`; runtime connections do not require schema access.

Meka Studio requires Meka 0.100.0 or newer and refuses older servers when it connects. Compared with 0.68.0, the 0.70.0 and 0.71.0 APIs change these shapes the client used:

- `/v1/info` no longer reports `vision`; each `/v1/profiles` entry does.
- `/v1/sessions/{id}/context` no longer reports `used_percent`. The client divides `used` by `window`, rounding down as Meka did.
- `GET /v1/sessions/{id}/schedule` is gone; `GET /v1/schedule?session=<id>` lists one session's jobs.
- A message's `turn_id` is the id of the turn that added it, shared by its tool results; the positional label moved to `turn_label`. Message actions count the turns a rewind drops by `turn_label`, the rule Meka's rewind counts by.
- `subagent.activity` is gone from the session feed. A running sub-agent has a read-only feed of its own.
- The `todo_*` tools are `checklist_add`, `checklist_edit`, and `checklist_read`. Meka renames them in stored history, so the client labels only the new names.
- A hole in a feed is a `feed.gap` event, no longer a `notice`, and a reader that falls behind is caught up rather than told to re-attach. A notice is only what the agent or a provider said.
- A turn's `images` take `{hash}` for an image the session's history holds, so a message is sent again without uploading its images. `ImageInput` therefore types every field as optional; the client keeps its own types for an attached image and a stored one.
- A message Meka writes to send the model back to work opens with a `nudge` block. It stays in the agent's turn, is not counted as a turn, and arrives live as `turn.nudged`.

0.70.0 also adds turn records, the `/v1/stream` server feed, conditional rewind and fork through `ETag` and `If-Match`, `conversation.rewound`, `permission_resolved`, `approvals_pending`, the `parent` list filter, and the session's open `checklist` with `checklist.updated`. The client shows the open checklist above the message input. Notices are ephemeral: a running turn's show inline where they arrived, warnings and errors also stay below the conversation, once however often they are said, until dismissed or a later turn starts, and none survives a reload. The session feed parser ignores events it does not handle.

0.72.0 through 0.75.0 change no shape the client uses; the schema differs from 0.71.0's only in its descriptions. A title Meka derives from the first message keeps 200 characters rather than 80. `[session].turn_retention` deletes the turns a compaction summarized once they age past its window, without an event and without moving `revision`, which counts the rewrite rows and so can even fall when an old compaction's row goes. Every later message moves up, so a page of earlier history is read with one message more and must end with the first one shown; otherwise the conversation is read again.

0.76.0 changes these:

- A session's `cwd` is `working_directory`: on the record, in create, fork, and `PATCH` bodies, and as the listing's filter. Every request type denies unknown fields, so an older server refuses the new name and a newer one the old; the client therefore requires 0.76.0.
- A user message keeps the kind of what Meka wrote into it on another's behalf. An `inbox` block carries an item's `body`, the sender's words, with its `class` and the `source` it named; a `scheduled` block a job's fire, with `job_id` and `prompt`; and a `background_report` finished background work, with `task_ids`. On each, `text` is what the model read, header included. Meka types the rows and archives older versions wrote as `text` blocks, and moves a report out of the `turn_context` block it used to end, so the client reads no headers. A message counts as someone's input by its `text`, `inbox`, or `image` blocks, and its author is the inbox `source` when every word came from that one. A scheduled fire is Meka's message, but its `prompt` is the job's words, so it is copied, edited, deleted, and run again as a message is, as it was while it was a `text` block.
- A background task that finishes while a turn runs reaches it at the next tool-round boundary, as a `background_report` block behind that round's results, announced live as `task.reported` with `task_ids` and `text`. Like a nudge, it stays in the agent's turn. A turn that a scheduled fire or a report alone opens has no words from anyone, so it is shown as Meka's.
- An `agent_spawn` or `agent_followup` result opens `Agent: <id>`, then the sub-agent's permission and directories, where it opened `agent: <id>` and a blank line. The client reads the id from either, since saved results keep the old form.
- The export archive is format 11, naming a session's `working_directory` and `additional_workspace_directories` where it named `cwd` and `additional_roots`.

0.77.0 changes no request, so 0.76.0 remains the minimum. It adds these:

- A tool result may carry a `tool_reference` item, `{type, tool_name}`, in history and in `tool_call.completed`: a deferred tool that `tool_load` or `tool_search` made callable on a profile whose `deferred_tools` is `native`, the default on the official Anthropic and OpenAI endpoints and both subscriptions. Such a result is references alone, since the endpoint refuses text beside one. The client shows each as the tool it loaded.
- Each `GET /v1/mcp/{name}/tools` entry states `loading`: `eager`, `deferred`, or `hidden`, by `deferral` and the server's `eager_load_tools`. A hidden tool is not registered, so the agent never sees it.
- The export archive is format 12, whose thinking blocks may carry a Chat Completions endpoint's reasoning. Meka reads a format 11 archive as it is.

0.78.0 changes these, and the client therefore requires it:

- `POST /turn` takes `detach`. A detached request is only the trigger: Meka answers `202` at admission with the turn record, and the turn runs whether or not its client stays. A request without it holds its turn, now also with `stream: false`, which Meka stops at a round boundary once the request has been gone for `[serve] stream_reattach_grace` with nobody else listening; such a turn ends `canceled` with `reason: "abandoned"`. The client sends every idle turn detached, under its submission's `Idempotency-Key`, which a detached request commits at admission, so a send whose admission is unknown is retried safely on request, while Meka still holds the key: it keeps a turn's in memory for a day. A turn known to have started is therefore never sent again.
- `GET /v1/sessions/{id}/turns/{turn_id}` reads one turn's record. The client settles a sent turn by it when the feed did not deliver its terminal.
- The session capability `answers_prompts_on_return` keeps a prompt in a turn no request holds parked for the client to come back, until its expiry, rather than refused while nobody attends. New sessions declare it. Capabilities are fixed at creation, so older sessions keep refusing.
- `message.appended` announces each turn's opening, and a message an interrupt appends, with `role` and `content` typed as `GET /messages` types them. A scheduled fire or a report opening a turn is this event, no longer an `info` notice, and a reader joining mid-turn is handed the opening after the resumed `turn.started`. The client shows it in the live preview instead of reading the opening from history after the first provider event.
- `inbox.deferred` names items whose turn failed in a way waiting can help, with `not_before` and `error`, and `inbox.failed` carries `error`. Inbox items and replays show `retry_until`, `not_before`, `last_error`, and `failure`. The client keeps a deferred item queued, shows when it runs again and why, and shows the reason Meka gave up on one. Meka sends each failed attempt's `turn.failed`, with `message_withdrawn`, before the deferral, so the client neither notifies nor keeps a notice for an inbox turn that ended so; an `inbox.failed` is reported as a notice instead, and notifies for the client's own item. A replayed inbox key whose item Meka withdrew names why with `failure`, for a canceled turn as for a give-up, so the client says it was withdrawn.
- A turn's record and its terminal carry `profile` when a fallback profile served it, and `GET /v1/profiles` lists each profile's `fallbacks`. Meka also says so in a notice, which the client shows.
- A blocking `POST /turn` lists the turn's opening message first; the client does not use blocking turns.
- The export archive is format 14.

0.79.0 adds `protocol_version` to a connected server in `GET /v1/mcp`, which the client shows, and exports archive format 15. 0.80.0 and 0.81.0 change no API; 0.81.0 moves two configuration keys the client never reads. 0.82.0 removes the Swagger UI at `/v1/docs`, which now answers 404, so Settings links to Meka's online HTTP API reference; its schema differs from 0.80.0's only in its version.

0.83.0 changes these:

- A memory's `load`, `inline`, `index`, or `search`, decides how it reaches the agent's context, which priority 0 used to decide; priority is importance alone, and a priority-0 memory becomes `inline` on upgrade. A memory also carries `source`, `references`, `verified_at`, and `expires_at`, and its single read `referenced_by`. A write takes `load`, `source`, `references`, `expires`, and `verified`, each kept when omitted. The memory editor sets them and sends only what changed: Meka stores a date's expiry as the moment that day ends, so sending it back unchanged would move it a day.
- `GET /v1/memory` lists every memory, search-only and expired ones included, and takes `referencing`, `unverified`, and `expired`. The memory page asks which have expired, so it marks them by Meka's clock.
- `memory_edit` and `skill_edit` replace an exact string in a body, and are labeled by `name`.
- `tool_call.completed` carries `change`: the whole text a file, memory, or skill change left before and after. It is live only, and saved history replaces the live turn when it ends, so the client does not draw it. A large file's change can carry a completion past the parser's limit with a short result, which the parser keeps when it closes within the frame's kept head.

0.84.0 changes these, and the client therefore requires it:

- A memory is in a project's tier or the global one, named by `project`, `""` for global. Projects may share a memory name, but a global memory's name is in no project. `GET /v1/memory` lists every tier, or one with `project`; reading or deleting a name several projects hold is a 422 unless `?project=` names one, and so is a write unless `project` does. The memory page filters by project, names a memory's tier on every request, and files a new memory in a project. A write naming another project for an existing project memory adds a memory there rather than moving it, so the editor fixes a memory's tier when it is made.
- `/v1/projects` lists, adds, renames, and removes projects, its writes under `memory:w`; Meka removes only a project nothing is on. A session carries `project`, which create and `PATCH` take. The client picks one for a new session, changes it in settings, and names it in the session list.
- `context.compacting` opens a compaction and `context.compaction_failed` ends one that did not land; the client shows the session compacting between them, as Meka's screen does. `context.compacted` and a summary's `compaction` add `trigger`, `memories_written`, and `kept_recent`, from which the summary's row says what the compaction was, in the words of Meka's `CompactionRecord::note`.
- `context_replace`, the tool a compaction's checkpoint writes its summary with, is labeled by `summary`.

0.85.0 changes these, and the client therefore requires it:

- `/v1/accounts` and `/v1/profiles` add, rename, and remove accounts and profiles under `config:w`, which `config:r` reads. An account takes only the settings its backend reads, and a profile only the ones its account's backend sends; Meka refuses any other with a `422`, so the forms offer only those, by Meka's `Backend::reads_account_key` and `reads_profile_key`. A profile's `PATCH` keeps an omitted key, removes one sent as `null`, and takes a rename alone, so the client sends what changed, then the rename. A profile's account cannot change. Removing the default while two or more profiles would remain is a `422`; another is made the default first.
- A subscription account signs in through the browser: `POST …/login` answers `202` with the page to open and a `login_id`, and the code, or for ChatGPT the address the browser landed on, is posted to `…/login/{login_id}`. A wrong paste is a `422` that leaves the login pending. When Meka holds the redirect's port, `listening`, a browser on its machine completes it with nothing posted, so the client reads the login's state while it waits. An OAuth MCP server's login works the same way.
- `POST`, `PATCH` and `DELETE /v1/mcp` change MCP servers, and `…/login` and `…/logout` their credentials, under `config:w`. `GET /v1/mcp` answers `servers` and `orphaned_credentials`, names a credential is stored under with no entry, which `DELETE /v1/mcp/{name}` clears. `GET /v1/mcp/{name}` answers every key as written, the `auth` block whole, and `required` and `deferral` as in force, with `inherited` naming those left to `[mcp]`, which the form shows as Default. It names `env` and `headers` by their keys alone, and a `PATCH` merges those and `tool_permissions` key by key, `null` removing one, so the client sends the keys entered and `null` for each taken out. A stored secret is kept unless a new one is sent. A credential stored for another endpoint is listed apart and not sent. A `client_credentials` entry is added with its secret, and a login without a body connects it at once, answering the server rather than a browser login. `resource` is no longer an `auth` key.
- `PUT /v1/instructions` writes `instructions.md`, blank to remove it, and `GET` says whether a write would take effect, `writable`. `GET /v1/config` names `config_path` and `data_dir`, when the file was last read, whether a shell has changed it since, `config_changed`, and the sections only a restart applies, `restart_required`. `POST /v1/config/reload` applies a shell's edit and names the MCP servers it started, restarted, reconfigured, and removed, and what still needs a restart. A write of Meka's own reads the whole file again, so it applies an earlier shell edit too.
- `meka serve` starts with no profile, and refuses a session until one is added; readiness reports `profile_configured`.
- A session with `supports_elicitation` gets an MCP server's question as `elicitation_required`, a form with a `schema` or a `url`, answered at the responses route with `accept` and `content`, `decline`, or `cancel`, and closed by `elicitation_resolved`. The response body's outcome schema is `ResponseOutcome`, which `PermissionDecision` was.
- `context.measured` says what is in context after every provider round, compaction, and rewind.
- The export archive is format 16.

0.86.0 changes no shape the client uses. The export archive is format 17, and 0.86.0 reads a format 16 archive as it is.

0.87.0 changes these:

- A user message keeps the kind of what Meka expanded. An `invocation` block is a skill or an MCP prompt run by name, with its `kind`, `skill` or `mcp_prompt`, the `name`, and the `directive`, the words sent with it; a `resource` block is a file an editor attached, with its `uri` and `name`, in its place among the `text` blocks. On each, `text` is what the model read, body or contents included. A turn sent with `options.skill` opens with an `invocation` where it opened with the words and the skill's body as one `text` block; older rows keep that form. The client shows the directive and the skill's name, as it shows a skill it sent, and runs the skill again by name when the message is sent again. An MCP prompt is sent again as the words it expanded to, since a turn names only a skill. A resource shows as its mention, `@name`, joined into the words around it, as Meka's screen shows it.
- A steer or a finished background task that arrives while the model writes the reply that would end the turn follows that reply, and the turn goes on. Meka announces such an arrival with `message.appended`, not `task.reported`, so the client shows a report that arrived alone inside the agent's live turn, where history shows it.
- Feed event ids start above the clock's microseconds when a process loads the session, so a `Last-Event-ID` from before a restart is answered with a `feed.gap` naming no count. The client keeps ids as strings and compares them as `BigInt`s, which the larger values do not change.
- `openai-responses` asks for encrypted reasoning, a reasoning summary, and a cache key, and `openai-chat-completions` for usage on every streamed request. A profile turns the first two off with `encrypted_reasoning` and `reasoning_summary`, and an account the others with `prompt_cache_key` and `stream_usage`; `max_tool_name_bytes` caps an API-key account's tool names. The forms offer each where Meka's `Backend::reads_account_key` and `reads_profile_key` say the backend reads it. An account takes its settings only when it is added.
- A cron job takes `timezone`, and a job lists it; without one, a pattern is read in the server's zone as before, and the form still sends none.
- `GET /v1/instructions` names `path` and `source` only to a token with `config:r` or `config:w`; Meka Studio's token holds every scope.
- The export archive is format 18. BMP is converted to PNG rather than passed through; an image stored before keeps its type.

0.88.0 changes these:

- A turn's record carries `permission`, the level it ran under, and for a turn still opening the session's. The client does not show it.
- A round cut, or ended on an error the turn recovers from, leaves a `tool_call.composing` or `tool_call.executing` with no completion while the turn goes on, sometimes followed by a later call under the same `id`, and a provider may use an `id` again for a later call. The client takes a call announced again under its `id` for another: one that finished keeps its row, and one dropped loses its row, since the conversation keeps nothing of it. A call left open still ends with the turn.
- An MCP call's `display_summary` is its first argument that is text, else its first that reads as text, with no need of the tool's schema, so the client labels an MCP call in history by the same rule.
- The export archive is format 21, and 0.88.0 reads a 0.87.0 archive as it is.

0.88.1 through 0.88.3 change no API; 0.88.3's schema differs from 0.88.0's only in its version. 0.88.3 no longer says a provider failure's response is in Meka's log, since `provider_response` carries it, which the client shows after the `detail`.

0.89.0 changes these, and the client therefore requires it:

- A conversation is told two ways. `GET /history` is what was said: every turn, the ones a compaction summarized included, each once where it was said, without what a rewind took back. `GET /context/messages` is what the model sees. `GET /messages` is gone, and with it `revision`, `total`, `turn_label`, and paging by `offset`. The conversation shows the history, so turns before a compaction stay on screen above it.
- Every row of a session's log has a `position`, never reused, which orders the history and pages it with `before` and `after`. The client opens on the last page, reads the page before what it holds as the reader scrolls up, and after a turn's terminal, a feed gap, a compaction, or a rewind reads only what came after the position it holds. The conversation's `ETag` is its position, which an edit checks before it sends the tag as `If-Match`.
- A history item is a `message`, a `compaction` with its `summary` and the rounds its `checkpoint` ran, a `rewind` naming the position `ranges` it took out, or a `join` naming a prompt taken back to join a message to it. The client takes an edit's ranges out of what it holds, and keeps them, so an earlier page read before the edit cannot bring them back. A summary's `replaced_count` is gone.
- `POST /rewind` takes the `turn_id` of the first turn to drop, and refuses a turn the context does not hold. `POST /fork` takes `turn_id` to branch before a turn, in one call where the client forked and then rewound the copy, and answers with the new session. `POST /rewind` and `POST /compact` answer with the history item they wrote, which the session menu shows, where they answered with message counts. The client offers rewinds and branches on the turns the context holds: those the agent answered in after the last compaction, and, as `GET /context/messages` places the context in the history, those the compaction kept.
- A prompt withdrawn because its turn produced nothing stays in the history, though the context no longer holds it. While the history shows a turn that said nothing past its opening, the client reads `/context/messages` for the turns it holds, and offers rewinds and branches on those alone.
- A history page can hold a row written while it was read, past the `position` it reports, since Meka reads the position first. The client holds the history as far as the page reaches, so the next read does not take the row again.
- A compaction run between turns is a turn of its own, so it can be a session's `last_turn`; the session list does not report it as the agent finishing.
- Routes moved: `POST /turn` is `POST /turns`, a session's `/stream` is its `/feed`, and `/v1/stream` is `/v1/feed`. Search is `GET /v1/sessions?q=`. Tasks are `/v1/tasks?session=` and `/v1/tasks/{task_id}`, jobs `/v1/jobs`, with the session as `session_id` in a new job's body, and memories `/v1/memories`.
- Events renamed: `approval.requested` and `approval.resolved`, `elicitation.requested` and `elicitation.resolved`, and `tool_call.progress`, which names its call by `id`. Each terminal carries the conversation's `position`.
- A session's record carries `requests_pending` for `approvals_pending`, and `turn_count` and `usage`, its turns summed, which the context view shows where it read `/context`'s `totals`. `/context` loses `message_count`. A profile's `active` is `default`, and a memory search hit's `snippet` is `excerpt`.
- `GET /export` answers the JSON archive alone; the client no longer offers a Markdown transcript. The archive is format 22, and 0.89.0 reads a 0.88 archive as it is.
- Problem `type` URIs moved to `https://meka.bot/errors/`. The client reads the identifier after `/errors/` alone, so the move needed no change to what it recognizes.

0.90.0 adds two profile fields, which the profile form offers and therefore requires it for; nothing else in the schema changes:

- `parameters`: request fields sent as written, such as `temperature`, read by `anthropic-messages`, `openai-chat-completions` and `openai-responses`. A `PATCH` replaces them whole, and `null` removes them. Meka refuses a field it writes itself, naming the profile setting to use instead.
- `cyber_access_program`: the cyber access program a `chatgpt-subscription` profile asks for, such as `daybreak_blue`; unset leaves it to the server.

0.91.0 changes no shape the client uses. A spawn sent to the background answers `Started in the background as task <id> (<label>). It runs sub-agent <id>.`, from which the client reads the sub-agent; it takes the last such sentence, since the label holds the model's words.

0.92.0 changes these, and the client therefore requires it:

- A `thinking` block holds `parts`, each a `kind`, `reasoning` or `summary`, and its `text`, where it held one `thinking` string; Meka converts stored blocks on upgrade. The client joins the parts a blank line apart, as Meka's `reasoning_text` does, and draws a block with no words as nothing.
- What Meka writes into a conversation has a kind of its own. A `harness_note`, a block or a result's item, stands where Meka removed something, with `note` and the `text` the model read; the client shows the `note` as Meka's. A result's `image_caption` names where the image after it came from, which the client shows only when the image is missing, as Meka's screen does. A `large_output` is an output saved to the scratchpad, with `scratchpad_entry`, `size_bytes` and its opening, `preview`, which the client shows with the entry that holds all of it; a spawn's report kept so still names its sub-agent in its preview. A `summary` block is a compaction's message in the context, which the history's `compaction` item stands for, so the client draws nothing for it.
- `tool_call.completed` carries a result's items in the history's shapes, an image with its `hash`, and the feed's parser takes these and no others. The client reads the image by its hash while the turn runs. Meka serves it once a saved message holds it, and saves a round's results only after all its calls complete, so a `404` for a running turn's image is asked again, five times over about eight seconds.
- A `refusal` block holds the words an OpenAI model refused in, shown and copied as the agent's words. An `unrecognized` block holds what a provider returned that Meka reads nothing from, which the client draws as nothing. Blocks and messages carry `provider_fields`, which the client does not read.
- A reply's adjacent text blocks are one run of words, as Meka's `shown_content` reads them, since a provider splits an answer into blocks for a citation or an output item. The client joins them to show and copy a reply.
- A reply carries `reply`: its `stop` (`reason`, the provider's `word`, and `details`), `cut` (`stopped`, `interrupted` or `failed`), `model`, `profile`, `usage`, and `provider_fields`. A reply with no words and no call is empty, where Meka wrote a sentence into it, so the client says the model returned no answer after it unless it was cut, as Meka's screen does. A reply that stopped for a reason of its own, neither as an answer nor to have its calls run, has that said by its turn's summary when it ended the turn, and by a note after its calls when it made any, which ran. A cut reply's calls never ran, and the client draws them as nothing.
- `stop_reason` gains `tool_use`, `context_window`, `content_filter` and `unknown`. A turn's summary names the last three in place of "Finished", as it names `max_tokens` and `refusal`, in the words Meka's screen closes such a turn with.
- A call whose arguments did not parse has `input` `{}` and `unparsed` beside it, where its input held `_meka_invalid_arguments`. Its result says why it was refused.
- A `compaction_failed` history item stands where a compaction ended without replacing the context, with its `error`, absent when it was stopped, and the memories its checkpoint wrote. The client draws a line there, which opens to them.
- The feed sends `thinking.redacted` for reasoning the provider withheld, where it sent `[redacted thinking]` as a `thinking.delta`, and `tool_call.progress` always names its call by `id`.
- A ChatGPT sign-in sends the browser to `127.0.0.1` rather than `localhost`.
- The export archive is format 26, and 0.92.0 brings a 0.91 archive forward on import.

0.93.0 changes these, and the client therefore requires it:

- `POST /compact` without `keep_recent` keeps the summary alone, where Meka decided whether to keep a tail, and `true` keeps one whatever the checkpoint turn answers. The compact dialog's **Keep recent turns** sends `true` when on and leaves the field out otherwise, which asks for no tail only from 0.93.0.
- A compaction a person asked for carries `person_keeps_recent`, what they asked for; no other compaction carries it. Meka's note leaves out that no recent turns were kept when the person asked for none, and the client's line says it as Meka does.
- When the provider rejects the first request after a session's profile or model changed, or one a fallback serves, the turn fails with the provider's error, where Meka took attachments or tool results out and retried. After a session's own switch, a warning notice also says how to go on: switch back, compact, then switch again. The client shows both as it shows any failure and notice, and its compact default, no tail, is what lets the switch carry nothing the old provider returned.
- The export archive is format 27, and 0.93.0 brings a 0.92 archive forward on import.

0.94.0 changes these:

- A turn whose conversation and the profile's `max_output_tokens` do not fit its `context_window` fails as `output-cap-too-large`, a `502` whose detail names the profile and says to lower the cap, where Meka compacted. The client shows it as any failed turn.
- An emergency compaction's note says the provider rejected the request, where it said refused.
- The export archive is format 28, and 0.94.0 reads a 0.93 archive as it is.

0.95.0 changes these, and the client therefore requires it:

- Scheduled jobs are schedules. `/v1/jobs` is `/v1/schedules`, whose listing is `schedules`, a schedule's `schedule` is its `timing`, and a `scheduled` block names its `schedule_id` where it named `job_id`; Meka renames stored history on upgrade. The old routes answer `404`. The conversation says a fire as Meka's screen does: `Schedule <id> fired: <prompt>`.
- A schedule fires when it is due, whatever its session is doing, and its fire waits in the session's inbox as a `steer` item, which the listing names by `schedule_id` and the `occurrences` it stands for, with no `source`. The session feed's `schedule.fired` names the item, so the client reads the queue again and shows a waiting fire as its schedule's, which can be withdrawn. An occurrence that comes due while the fire waits joins it under a new id, which `replaces` names. A running turn reads a fire at its next pause, behind the round's results, and the client reads the history to show it there once Meka says it was read, as it does another client's steer.
- A turn opened on fires alone has `source: "schedule"` and names its `item_ids` and `schedule_ids`. A fire is retried as any inbox item is, so the client takes every turn that names `item_ids` for an inbox turn: an attempt Meka will try again makes no notice, and giving a fire up is said once, as a fire's, with the notification its turn would have made.
- `tool_call.completed` carries a result as the history holds it: an output over 30,000 bytes is a `large_output` item, which the client already draws.
- `session.created` and `session.updated` carry the record `GET /v1/sessions/{id}` answers, which is how the client already reads them.
- A turn that ends because a subscription account must sign in again is a `422` `invalid-body` naming the login route in its `detail`, as one on an account with no credential is. The client shows it as any failed turn.
- An import takes this installation's level and approvals, and leaves out a directory the archive names that is not one here. The client sends the archive as it is.
- The export archive is format 30, and 0.95.0 brings an archive of format 3 or later forward on import.

0.96.0 changes no shape the client uses, so 0.95.0 remains the minimum. It adds these:

- `GET /v1/info` states `default_working_directory`, where a session works when its creation names none, to a token holding a `sessions` scope. A new conversation's folder picker names it, and its Files and terminal start there; from 0.95.0, which does not state it, they start in the home folder.
- A working directory whose path is not valid Unicode is refused, which the client shows as any refused request.
- `meka serve --exit-on-stdin-close` drains and ends the server when its standard input closes. The desktop app starts its Meka so, holding the pipe for as long as Meka should run.

0.96.1 changes nothing in the HTTP API: its schema differs from 0.96.0's only in its version, so the baseline stays 0.96.0. The desktop app comes with 0.96.1.

0.97.0 changes no shape: its schema adds `409`, `429` and `503` answers. It changes these, and the client therefore requires it:

- A sub-agent's session takes a `PATCH` of its `title` and `pinned`, which 0.96 refused with `422`; its other settings stay its parent's. The client renames and pins a sub-agent as any session.
- A sub-agent at rest can be forked, its copy a sub-agent of the same parent. One at work answers a fork, delete, rewind or export with `409` `turn-in-flight`.
- `GET /export` answers `409` `turn-in-flight` while a turn or a compaction runs, so the client offers it only while the session is at rest.
- Any route that reaches a session or the installation can answer `503` `shutting-down` while the server shuts down. The client takes it, and the `503` `mcp-unavailable` of a turn whose required MCP server is down, as a refusal of something Meka never began, not as a request whose outcome is unknown.
- A session reads idle, and takes a new turn, from the moment its turn's end is announced, so a read right after `turn.finished` no longer says a turn is in flight.
- `turn.canceled` with `reason: "abandoned"` also ends a turn whose client let its session go mid-turn, as Meka's screen does moving to another session. The client says the client running it went away.
- Event ids rise but skip, and only `feed.gap` says events were missed. The client compares ids only to notice a restart.
- An interrupt's `message.appended` comes before the notice of the answer it cut, so the live turn shows the notice below the message. `context.measured` follows `context.compacted`, and `checklist.updated` and `context.measured` follow `conversation.rewound`; the client reads again on each.
- `inbox.delivered` and `inbox.deferred` name one item each. An item whose turn takes its prompt back after delivering it is followed by `inbox.deferred`, `inbox.failed` or `inbox.withdrawn`, ahead of that turn's terminal, and the queue shows it waiting again or what became of it.
- The feeds send `session.updated` when a session's first prompt titles it, when the server loads a session or lets it go, and when a sub-agent starts. The client takes the record, and the session list reads again.
- `POST /compact` at `max_concurrent_turns` is a `429`, a `before` naming no turn on `GET /turns` a `404`, and a blank `name` on `PATCH /v1/profiles/{name}` a `422`. The client shows each as a refused request.
- The export archive is format 32, and 0.97.0 brings an older archive forward on import.

0.97.1 changes nothing in the HTTP API: its schema differs from 0.97.0's only in its version, so the baseline stays 0.97.0.

0.97.2 changes no shape either: its schema too differs from 0.97.0's only in its version. It no longer skips `schedule.fired` when a session takes a fire before the fire is announced.

0.97.3 changes nothing in the HTTP API.

0.98.0 changes no shape: its schema differs from 0.97.0's only in its version and descriptions. It takes these, which the Providers page offers, and the client therefore requires it:

- Two backends reach Gemini. `gemini-interactions` takes an API key, `reasoning_summary`, and `parameters`, whose sampling settings go inside `generation_config`. `google-ai-subscription` signs in through the browser, with a code to paste as Claude's does, and its profiles take neither `effort`, which the model id carries, nor `parameters`.
- `deferred_tools` takes `indirect` too, and `openai-chat-completions` reads the key. `native` is a `422` on that backend and on `google-ai-subscription`, so the form leaves it out there. A profile and its fallbacks use `indirect` together or not at all; Meka refuses a change that would mix them, naming `config.toml` as the place to change a chain at once.
- Under `indirect` the agent calls a loaded tool through `tool_call`. Its events and the history carry the call as the model made it, so the client labels it by the tool its `name` holds, while `approval.requested` and a background task name that tool themselves.
- A deferred tool the agent calls before loading it is an error result, where 0.97 ran it. A schedule's gate cannot name `tool_call`; Meka refuses it, saying to name the tool itself.
- A reply cut while the agent writes a call no longer announces the call as `tool_call.executing`. The live turn shows it as composing until the turn ends. The history keeps it on a reply marked `cut`, whose calls the client leaves out, since they never ran.
- A `google-ai-subscription` sign-in makes two more requests once its code is exchanged, and either can end it, as can an account with no Cloud Code project. A `422` or `502` does not say whether the sign-in still waits for a code, so the client reads its state after one, and offers to start again once it has failed or is gone.
- A turn that ends because its `google-ai-subscription` account was signed in to again is a `422` `invalid-body`, which the client shows as any failed turn.
- `GET /v1/sessions/{id}/tools` lists `tool_load`, `tool_search`, and `tool_call` only while a request has them.
- The export archive is format 33, and 0.98.0 brings an older archive forward on import.

0.99.0 changes no shape either: its schema differs from 0.98.0's only in its version, so the baseline stays 0.98.0. A session's feed gains `thinking.progress`, sent to every reader as a thought begins and again with each count of the tokens spent on it; the client reads one with no count as the start of a thought, which parts its words from the thought before, and shows a thought by its `thinking.delta` and `thinking.redacted`. On `openai-chat-completions`, `tool_call.composing` comes as a call is written, and a call that does not state `type: "function"` is kept as an `unrecognized` block and not run. A command's output held back for its interval is sent as the interval ends, whether or not the command prints again. The desktop app comes with 0.99.0.

0.100.0 changes these, and the client therefore requires it; the baseline is its schema, which the released binary's equals:

- A reply's `stop` carries `explanation`, what its provider said of the stop for a person to read: why Claude's safeguards declined a request, or what a `google-ai-subscription` candidate's `finishMessage` or a blocked prompt's message says. Meka hands it whatever the stop. The client says it after a reply left unfinished, one whose `reason` is neither `end_turn` nor `tool_use`, as Meka's screen does. Replies saved before the upgrade take theirs as the store moves forward.
- `turn.finished` and the blocking turn answer carry `stop_explanation`, the last reply's, in place of `refusal_text`, the model's own words, which the reply holds. The client read `refusal_text` into a warning under the conversation, and reads neither now: the line after a reply comes from its saved record.
- `POST /v1/accounts` and an account's login take `token`, the long-lived token a `claude-subscription` account signs in with in place of a browser login. The Providers page sends it to the login route alone, from the dialog an account signs in through, which offers the browser or the token: an account is added signed out, as before, and that dialog follows. Meka reads a blank `token` as none and begins a browser login, so the client sends none that is blank.
- A `google-ai-subscription` reply's `finishMessage` is in its `stop.details`, where it was among the message's `provider_fields`. The client reads neither.
- The export archive is format 34, and 0.100.0 brings an older archive forward on import.

`tool_call.completed` still carries `change`, the whole text a file, memory, or skill change left before and after, which can run to megabytes. A command's output can come as much at a time. The SSE parser therefore cuts the long strings of any frame past 2,000,000 characters to their first and last 50,000, with how much is left out between them, and the event reads as any other. A frame too large whatever its strings is taken as a `feed.gap`, which the client fills from the history; it keeps its id, so a reconnect cannot replay it.

The feed's 409 covers `session-not-loaded`: a token with only `sessions:r` does not load a session by attaching. The client then shows the saved conversation and retries the feed until the server loads the session. `POST /compact` runs as a turn on the feed, with `source: "compaction"` on `turn.started`; the client shows it as compacting and does not notify when it ends.

Schema capture is a manual maintenance step. Choose a disposable Meka instance with `[serve].docs = true`, confirm its version, and download its schema. For a 0.100.0 instance listening on port 8081:

```sh
curl --fail --silent --show-error http://127.0.0.1:8081/v1/openapi.json --output docs/api/meka-0.100.0.json
cd web
npx prettier --write ../docs/api/meka-0.100.0.json
npm run api:generate
```

Review the captured version and schema diff before committing. When upgrading the baseline, update the versioned filename, generation command in `web/tools/schema/package.json`, the minimum and verified versions in `web/src/api/meka-versions.json`, and coverage documentation. Capture is separate from automated checks and does not start a Meka process.

`npm run api:generate` also writes Meka Studio's own API types: it runs `cargo run -p meka-studio -- openapi` into `web/src/api/meka-studio-openapi.json`, from which `web/src/api/meka-studio-schema.d.ts` is generated. Run it after changing anything Meka Studio's API serializes.

Generation uses an npm workspace with TypeScript 5 because openapi-typescript 7.13.0 declares a TypeScript 5 peer dependency. The application retains TypeScript 6. Generated types preserve the upstream wire schema, including nullable optional annotations, even though the API omits absent response values.

Problem Details use `https://meka.bot/errors/`, where 0.89.0 moved them from `https://meka.run/errors/`, as 0.59.0 had moved them from `https://meka.so/errors/`. The client reads only the identifier after `/errors/`, whatever the host, as Meka's upgrade guide advises, so a move of host changes nothing.

Session SSE validation is maintained separately in `web/src/session/events.ts`, against Meka's HTTP frontend and API reference. Streaming responses are not a complete event schema. No private database schema or transcript replay implementation is duplicated here.

When upgrading Meka, also compare `web/src/session/tool-summary.ts` with `resolve_primary_param` in Meka's `src/tools.rs`. This fallback labels stored tool calls whose history responses have no `display_summary`; live calls use the server's resolved summary.

Generation uses `--empty-objects-unknown` because Meka’s Problem Details extension object accepts arbitrary members. The command formats generated output so regeneration is reproducible, and CI checks that it produces no diff.
