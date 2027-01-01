# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/2.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.57.0] - 2027-01-01

### Added

- The path in a file call's title opens the file in the workbench.

### Changed

- Drafts are kept up to 2,000,000 characters together, no longer 50,000 characters each.
- The row under a change, with Show all and Wrap, has the card's colour, as its title has.

### Fixed

- A draft too long to keep says so above the message box while it is, not page-wide until a reload.
- A draft too long to keep is no longer lost by opening another session.
- A draft too long to keep no longer shows as changed in another tab.
- The line saying the browser could not save no longer covers the message box.
- The line saying the browser could not save leaves once the browser has saved.
- Two thoughts in a row show apart while a reply streams, no longer joined with stray asterisks.
- Open in Files shows for a file call whose path is relative, found from the session's folder.
- An edit that puts text in before or after its anchor shows its change, as other edits do.

## [0.56.0] - 2026-12-31

### Added

- The message box's profile list marks the default profile with a `*` after its name.
- Shift-clicking a profile in that list, or pressing Shift+Enter on it, makes it the default.

### Changed

- A turn's summary says how its last reply stopped, such as Stopped by a content filter at 10:36.
- Under a stopped reply, the provider's reason shows alone, with no label before it.
- A reply stopped short whose calls still ran says how it stopped after them.
- A turn's details no longer say how it stopped, which its summary says.

## [0.55.0] - 2026-12-31

### Added

- All changes, in Git's Changes, shows every changed file's comparison in one page of the workbench.
- With All changes in front, selecting a file in Changes scrolls to it; the list marks your place.
- A file's name in All changes folds its changes away, and shows them again.
- Fold all, over All changes, folds every file's changes, and Unfold all shows them again.
- Unchanged lines, over All changes, shows each file whole, as this browser remembers.
- Right-clicking in the editor offers Mention in Message, which adds the file's path and lines.
- An @ button over an open file mentions it in the message.
- `![caption](path)` in a reply shows a picture, sound or video on the Meka host in place.
- A Markdown file's preview shows its pictures, sound and video in place.
- A link to a file takes a range of lines as `path:10-20`, as a mention of lines writes it.
- A link to another site ends in an arrow, setting it apart from a link to a file.
- Opening a link to another site asks first, naming its site over the whole address.
- Don't ask again opens a site's links at once; General, in Settings, lists those sites.
- A reply that was refused, filtered or cut at a limit says so under it, with the provider's reason.
- A Claude subscription signs in with a long-lived token too, in Providers.
- The docs hold the text that tells Meka's agents what the display draws, for its instructions.

### Changed

- **Breaking:** Meka Studio requires Meka 0.100.0 or newer.
- The desktop app comes with Meka 0.100.0.
- The desktop app opens on the session you had open last, not on a new conversation.
- Scrolled up in a running turn, finished steps and thinking fold unless they are in your view.
- Steps and thinking kept open in your view fold once you scroll past them or back to the latest.
- A model's refusal is no longer repeated in a warning under the conversation.
- A picture you sent, or one in a tool's result, shows as large as it is, within the conversation.
- A diagram in a message is as tall as two thirds of the window at most, where it was 520 pixels.
- A picture or diagram opened in full floats over the dimmed window, its controls around it.
- A press beside a picture or diagram opened in full closes it; a diagram is enlarged to fit.
- A link's tooltip is the address it leads to, not a title written for it.
- Only web and mail addresses are links; an address of another kind shows as its words.
- A link in a PDF, an address in the editor and a terminal's hyperlink ask as any link does.
- The … menu over an open tab leaves Pin and the close options to the tab's own menu.
- Changes no longer names its repository over the list; a branch's details name it.
- Schedules folds a long prompt, and a gate's long command, to its first lines, with Show more.
- An explanation in Settings shows when the pointer rests on what it explains, not under it.

### Fixed

- Thinking you were reading scrolled up no longer folds under you as its turn ends.
- Notes, times and a tool's state in the conversation follow its font size, as its words do.
- A relative link in a skill, a memory or the instructions no longer opens a Meka Studio address.
- On a touch screen, comparing a long file changed in several places shows only what changed.
- Staging a new file with the keyboard keeps the keyboard on its row in Changes.

### Security

- GHSA-2xrw-5p2q-h55j: js-yaml, which reads a diagram's frontmatter, moves to 4.3.3.

## [0.54.0] - 2026-12-28

### Added

- `title` and `logo` in the config give a Meka Studio its own name and logo, to tell it from others.

### Changed

- Expand thinking as it streams is on by default.

### Fixed

- The logo heading the folded sidebar is as wide as it is tall.

## [0.53.0] - 2026-12-27

### Added

- A Workbench button in a session's header hides the workbench, its tabs left open, and shows it.
- With no tab open, the Workbench button shows the workbench empty, to start a file or a terminal.
- System title bar, in the desktop app's settings on Windows, has Windows draw the title bar.
- Mark all as read, in the menu beside Sessions, clears every session's unread mark.
- Wrap, under a change to a file, memory or skill with lines too wide to show, wraps them.
- Pin, in a workbench tab's menu, keeps the tab first, where it cannot be closed until unpinned.

### Changed

- The desktop app comes with Meka 0.99.0.
- The tabs beside the conversation are called the workbench, no longer the editor.
- The buttons down the right edge are the side panels' alone.
- A session's header is over the conversation alone.
- The workbench, the side panel and its buttons run from the top, their first rows lined up.
- On Windows the desktop app draws its own title bar, with its name and the window's buttons.
- The sidebar and a side panel both stay open wherever they fit with everything at its narrowest.
- Where the workbench and a side panel do not both fit, opening one closes the other.
- Running and All head the Tasks panel in its first row, as Changes and History head Git's.
- An image attached to a message shows as a thumbnail, which opens it in full.
- In-app notifications stand under the first row, clear of the side panels' buttons, evenly spaced.
- The conversation and the workbench share their room evenly until their divider is dragged.
- Double-clicking the workbench's divider goes back to the even split, no longer to 420 pixels.
- Notifications and the completion sound wait until a session's background tasks have finished.
- Where the message input rests on the bottom, as on a phone, the conversation ends closer to it.

### Removed

- The Terminal button: start a terminal from the workbench's + menu, or with Ctrl+`.
- The working directory in a session's header: Files' path and the session's Settings show it.

### Fixed

- The tab shown no longer slides out of sight when the workbench narrows.
- In the desktop app on Windows, the window's buttons work while a dialog is open.
- Narrowing the window no longer brings the sidebar back when the workbench or a side panel hides.
- The conversation has the same margin at each side, where it had more at the right.
- In Files, an item of a file's … menu, such as Mention in message, no longer opens the file too.
- Arrow keys and Enter in a file's … menu in Files act on the menu, no longer on the tree.
- A sub-agent left while it ran no longer shows as running in the list after it finishes.
- A sub-agent opened again after its run no longer repeats its last steps as still running.
- After the connection drops, steps that finished meanwhile no longer show again as running.

## [0.52.0] - 2026-12-24

### Added

- Accounts for Gemini, by an API key or a Google AI subscription.
- A profile's deferred tools can be `indirect`, and can be set on OpenAI Chat Completions.
- Clicking the line beside an open run of steps, thought, or note folds it, wherever you are in it.
- An hourglass marks a session whose turn is over but whose background task still runs.
- Ctrl+F finds text or a regular expression in the whole session, in browsers too.
- Ctrl+F pressed again opens the browser's own search.
- An open page says when Meka Studio was updated, with a button to reload it.

### Changed

- **Breaking:** Meka Studio requires Meka 0.98.0 or newer.
- The desktop app comes with Meka 0.98.0.
- A steer stays below the agent's work until the agent reads it, then moves to where it was read.
- A sub-agent's call shows what the agent gets back, without a list of the sub-agent's own calls.
- Every running sub-agent's call links to its session, not only the two most recent.
- A find bar's buttons, pressed with a pointer, leave the focus in its field.

### Fixed

- A tool the agent calls through Meka's `tool_call` keeps its name in saved turns.
- A sign-in that a rejected code ended offers to start again, not to finish.
- A schedule or another client's steer read mid-turn no longer disappears until the turn ends.
- A reply followed by a steer no longer shows twice after reloading mid-turn.
- A finished reply no longer disappears while the next turn starts.
- Live output no longer disappears when a provider uses the same tool call ID again.
- The Arguments and Result headings in a tool call look alike.
- A command that prints a lot at once shows its latest output, with no warning left on screen.
- A diagram that cannot be drawn no longer makes the page reload.
- Meka's version and settings show as they are after it restarts, without reloading the page.
- The editor's right-click menu is readable again, in the colors of the app's own menus.
- Escape closes a find bar when one of its buttons has the focus.

### Security

- GHSA-mc5p-3gj7-h877: es-toolkit, under diagrams, moves to 1.54.0.

## [0.51.1] - 2026-12-08

### Changed

- The desktop app comes with Meka 0.97.2.

### Security

- RUSTSEC-2026-0649, RUSTSEC-2026-0650: serde_json moves to 1.0.157.
- RUSTSEC-2026-0459: the SQLite built into Meka Studio moves to 3.54.1, with rusqlite 0.43.
- RUSTSEC-2026-0592: url moves to 2.5.9.
- RUSTSEC-2026-0594: cookie, under the desktop app, moves to 0.18.3.

## [0.51.0] - 2026-12-07

### Added

- About, in Settings, opens Meka's config file in an editor, with a link to Meka's page on it.

### Changed

- The desktop app comes with Meka 0.97.1.

### Fixed

- After Restart Meka, Settings shows what the new Meka reports instead of the old one's state.

## [0.50.0] - 2026-12-06

### Added

- Memories and Skills sort by the column whose heading is clicked.
- Hide a project from the sidebar on every device; the sidebar's … menu lists the hidden ones.
- Collapse all and Expand all in the sidebar's … menu fold or unfold every group.

### Changed

- The Projects page lists each project on one line, with rename and remove in its menu.
- The Memories and Skills pages list entries as a table, one line each, as `meka memory list` does.
- The sidebar lists as many sessions per project as fit, with Show more, not more on scroll.
- The sidebar's search moves into the … menu beside New session; Ctrl+K still opens it.
- A folded group in the sidebar still shows the session you have open.

## [0.49.1] - 2026-12-04

### Fixed

- A long conversation no longer reloads its messages every minute or when the window gains focus.

## [0.49.0] - 2026-12-03

### Added

- Sub-agent sessions can be renamed and pinned.

### Changed

- **Breaking:** Meka Studio requires Meka 0.97.0 or newer.
- Export archive is unavailable while a turn runs, as Meka exports only a session at rest.
- A turn stopped because its client went away says so, whichever client was running it.

### Fixed

- A notice in a reply lines its icon up with its text at every conversation font size.
- A message refused while Meka shuts down, or while a required MCP server is down, says why.
- Fork session on a sub-agent makes a copy under the same parent, where it failed.
- With Meka 0.97.0, a session no longer keeps showing a turn as running after it ends.

## [0.48.0] - 2026-12-01

### Added

- The working directory picker browses folders: recent ones, those in the folder shown, and up.
- Typing in the picker narrows its folders, or names a path from the folder shown, `~` or a root.

### Changed

- Session settings and Fork session choose the working directory with the same picker.
- A folder name typed that is not there offers **New folder**, in place of **Make this folder**.

### Fixed

- A working directory typed from `~` is sent as the absolute path Meka requires.
- On iPhone, the app no longer slides out of view while typing a message.

## [0.47.0] - 2026-11-29

### Added

- Session settings can add a project, as the project picker beside Send does.

### Changed

- In a narrow message box, one button showing the permission mode and profile replaces the pickers.
- In a narrow message box, the context ring shows the share of context used beside it again.
- Clicking the desktop app's tray icon while its window shows hides the window to the tray.

## [0.46.2] - 2026-11-29

### Changed

- Following the latest, a conversation holds at most 200 messages; older ones load as you scroll up.

### Fixed

- Typing and streamed replies no longer slow down as a long session and its sub-agents run on.

## [0.46.1] - 2026-11-24

### Fixed

- Scrolling a long change sideways no longer leaves its lines' shading ragged at the right.

## [0.46.0] - 2026-11-24

### Added

- Clicking the language in the editor's status line highlights the file as another language.
- The General settings choose the shell new terminals start, with its arguments, for every device.
- `terminal.shell_args` in the config gives `terminal.shell` its arguments.

### Changed

- **Breaking:** `terminal.shell` takes a program's name or a full path; a relative path is refused.
- Tasks lists the running tasks, and All lists finished ones too.
- Tasks folds a long task's description and result to their first lines, with Show more.
- Files remembers showing hidden files, its scroll and its selection for each session.
- A Markdown file shown with Preview stays rendered when you switch away and back.
- Preview takes Editor font size, and Ctrl with the wheel or zoom keys over it sizes its text.

### Fixed

- A background task's report no longer leaves a wide gap before the agent's reply.

## [0.45.1] - 2026-11-21

### Fixed

- A terminal's last row is no longer cut off at some window heights.

## [0.45.0] - 2026-11-21

### Added

- Terminals copy what is selected with Ctrl+Shift+C, and find text with Ctrl+Shift+F.
- In the desktop app, Ctrl+Shift+W closes a terminal's tab.
- Animation, in the Appearance settings, follows the system, or turns animations on or off.
- A message scrolled above the view stays at the top of the conversation; click it to go back.

### Changed

- Your messages show as you wrote them, line breaks included, rather than as Markdown.
- The Git panel's commit message spans the panel, with a grip on top to resize it.

### Fixed

- With many sub-agents running, the interface no longer freezes until some of them finish.

## [0.44.0] - 2026-11-20

### Added

- Meka Studio Desktop: an app for Linux, macOS and Windows that runs its own, separate Meka.
- The desktop app shows system notifications, and can keep Meka running in the tray.
- The desktop app has its own keys, such as Ctrl+Q to quit and Ctrl+F to find in the conversation.
- A Git panel beside Files lists changes, compares them with the last commit, stages and commits.
- PDFs open in the editor, with zoom, find, links and selectable text.
- A file clicked in Files or Git opens in a preview tab until you keep it.
- The new conversation screen has the terminal too.
- On Windows, Files can switch between drives.

### Changed

- Each session remembers its own side panel, starting with Files.
- Ctrl+Shift+2 opens Git; Context, Tasks and Schedules move to Ctrl+Shift+3, 4 and 5.
- With Meka 0.96.0 or newer, a new conversation starts in Meka's default folder.
- The completion sound is on by default.
- Building from source on Linux needs WebKitGTK, unless `-p meka-studio` builds the server alone.

### Fixed

- In narrow windows, the conversation stays centered in its area and the app no longer scrolls.
- Errors in the message box, new sessions and imports can be dismissed.
- On Windows, Files no longer fills the log with warnings about entries it cannot read.

## [0.43.0] - 2026-11-16

### Added

- A link to a file in the conversation or a Markdown preview opens it in the editor, at its line.
- A schedule's fire that waits for the agent shows in the queue, where it can be withdrawn.
- A right click on a session, or a long press on a touch screen, opens a menu of its actions.

### Changed

- **Breaking:** Meka Studio requires Meka 0.95.0 or newer.
- A session's row gives its title the whole width; pointing at it shows when it last changed.
- On a touch screen, a session's row is one line, with its buttons in that menu instead.
- In a narrow window with a mouse, a session's buttons show when pointing at it, as in a wide one.
- On a phone or in a narrow pane, your messages and the message box run edge to edge, square.
- A schedule's fire reads "Schedule 1a2b3c4d fired", as on Meka's screen.
- A failing schedule's fire is reported once, when Meka gives it up, not after every attempt.
- Meka giving up on another client's queued message notifies, as its turn would have.

### Fixed

- The editor's find and replace box and command palette no longer take on the page's styles.
- With Meka 0.95.0, a session holding a schedule's fire opens instead of an error page.
- With Meka 0.95.0, Schedules lists, adds and cancels schedules again.

## [0.42.0] - 2026-11-12

### Added

- A reply that holds no words and no call says the model returned no answer.
- A compaction that failed or was stopped shows its line where it ended, with why.
- A reply whose calls stopped at the output limit, or for another reason, says so after them.
- Reasoning the provider withheld shows as Thinking redacted while the turn runs.
- Words an OpenAI model refused in show as the agent's reply.
- A project picker beside the profile changes a session's project and can add a new one.

### Changed

- **Breaking:** Meka Studio requires Meka 0.93.0 or newer.
- An image a tool returns shows while the turn runs, not only once it ends.
- An output saved to the scratchpad shows its opening and the entry that holds all of it.
- A turn's details say when it stopped at the context window or a content filter.
- Reasoning the provider withheld says Thinking redacted, not Thinking unavailable.
- Compact context keeps only the summary unless Keep recent turns is on; Meka no longer decides.
- A compaction you asked to keep no recent turns no longer says that none were kept.

### Fixed

- With Meka 0.92.0 or newer, a session holding the agent's reasoning opens instead of a blank page.
- Reading an image during a turn no longer reports an invalid tool result.
- A reply split into several text blocks, such as one citing sources, reads as one run of words.
- A sub-agent sent to the background stays linked from its call after a reload.
- The ChatGPT sign-in says it sends the browser to a 127.0.0.1 address, not localhost.
- On a phone, a long working directory no longer pushes the header's buttons off the screen.

## [0.41.0] - 2026-11-08

### Changed

- **Breaking:** mekaweb is now Meka Studio, and its binary `meka-studio`.
- **Breaking:** the config is in `~/.config/meka-studio`, `%APPDATA%\meka-studio` on Windows.
- **Breaking:** state is in `~/.local/state/meka-studio`, `%LOCALAPPDATA%\meka-studio` on Windows.
- **Breaking:** the database is `meka-studio.db`, no longer `mekaweb.db`.
- **Breaking:** units are `meka-studio.service`; the macOS agent `com.github.k4yt3x.meka-studio`.
- **Breaking:** the Windows scheduled task in the install guide is `meka-studio`.
- **Breaking:** release files are `meka-studio-<target>`, from the `k4yt3x/meka-studio` repository.
- **Breaking:** every device signs in again; browsers' settings, workspaces and drafts start over.
- Tabs, notifications and a newly added Home Screen app are named Meka Studio.
- Meka is written with a capital M throughout, as Meka now writes its own name.

## [0.40.0] - 2026-11-07

### Added

- Files marks git's changes: a letter and colour for each file, a dot for folders holding changes.
- Files dims what git ignores, and shows the branch under the path, with commits ahead and behind.
- The marks follow edits, staging, commits and each tool call the agent finishes.
- Showing a repository in Files runs no program its own git config names, such as a filter.
- Show from here, in a folder's menu in Files, shows the tree from that folder.
- Files has its own font size in Appearance settings; Ctrl with the wheel resizes it for a while.
- A profile's Advanced settings take request parameters, such as temperature, as JSON.
- A ChatGPT subscription's profile can ask for a Daybreak cyber access program.

### Changed

- **Breaking:** Meka Studio requires Meka 0.90.0 or newer.
- Files' top takes two rows instead of four: the path, then the buttons and the branch.
- Refresh and Show hidden files moved into Files' … menu.
- The side panels lose their heading; a panel's button at the right edge closes it.

### Fixed

- A profile opened again right after a save shows what was saved, not the settings before it.

## [0.39.0] - 2026-11-06

### Changed

- **Breaking:** Meka Studio requires Meka 0.89.0 or newer.
- The conversation keeps the turns before a compaction instead of starting at its summary.
- Earlier messages load as you scroll up, without a button.
- A compaction shows as a line across the conversation; open it for its cause and summary.
- While Meka compacts, the line appears at once and moves until the compaction is done.
- The Agent heading appears only after someone else's message, not again after a compaction.
- Delete, edit, run again and branch appear only on turns the agent still has in context.
- Rewind in the session menu removes only turns the agent still has in context.
- Context's session usage counts every turn, and the context window drops its message count.
- The live turn no longer warns that it may be incomplete; the saved turn replaces it when done.

### Removed

- Export transcript, since Meka 0.89.0 no longer renders one; Export archive remains.

## [0.38.0] - 2026-11-05

### Added

- A General setting expands the agent's thinking while it streams, folding it once it is done.

### Changed

- Dismiss a notice below the conversation with its ×; a repeated one shows there once.
- An error shows the provider's own response to say why; a long one folds, with Show more.
- Recognize Meka 0.88.3 as a verified server version; Meka 0.85.0 and newer still connect.
- Settings opens 960px wide at most, from 1280px.
- Instructions, in Settings, shows the standing instructions as formatted Markdown.
- Pinned sessions show a coloured pin, and a line parts them from the rest; they no longer fold.

## [0.37.0] - 2026-11-02

### Changed

- Recognize Meka 0.88.0 as a verified server version; Meka 0.85.0 and newer still connect.

### Fixed

- An MCP call in a finished turn names what it was for, as it did while it ran.
- A tool call whose id the provider used again no longer takes the place of the earlier call.

## [0.36.1] - 2026-11-02

### Changed

- The sidebar lists more sessions as you scroll to the end of the list or a group, without a button.

## [0.36.0] - 2026-11-02

### Added

- The sidebar groups sessions by project once one is on a project; click a heading to fold it.
- A project's heading in the sidebar starts a new session on it.
- Session search names each match's project.

## [0.35.0] - 2026-11-02

### Added

- Drag the editor's tabs to put them in another order.
- A reload keeps each session's tabs, Files' open folders, and where each file's cursor was.

### Changed

- One sidebar holds the pages, sessions, your account and Settings; it folds to a column of icons.
- Settings opens over the session, in sections such as Account, Appearance, Providers and MCP.
- MCP servers are listed one to a row, so long names and commands fit.
- The side panel opens 300px wide, from 400px.
- The editor's word wrap sits beside save, out of the … menu; both are icons.

### Fixed

- On a touch screen, the editor beside the conversation has a save button.
- A session is not deleted while its editor holds changes not saved, which would be stranded.

## [0.34.0] - 2026-11-01

### Added

- Thinking and tool calls fold into a line once the agent replies; edits show what they change.

## [0.33.0] - 2026-11-01

### Added

- Buttons down a session's right edge open Files, Context, Tasks or Schedules, one at a time.
- A ring beside Send shows how full the session's context is, and opens Context.
- An editor opens files from Files beside the conversation: Monaco, or CodeMirror on touch screens.
- The editor follows changes on disk, and never saves over a newer file without asking.

### Changed

- Files shows a tree with Material icons: folders open in place, drag to move, rename in place.
- Terminals open as tabs in the editor, several per session; Files can open one in any folder.
- A session's heading is thinner, and runs above the editor, the side panel and their buttons.

## [0.32.0] - 2026-10-31

### Added

- Providers: drag accounts and profiles into order; profile pickers follow it, grouped by account.

### Changed

- Providers lists each account with its profiles beneath, a line apiece, with no scrolling box.

## [0.31.0] - 2026-10-31

### Added

- Providers: switch off the OpenAI requests Meka 0.87.0 adds, and cap an account's tool names.

### Changed

- Recognize Meka 0.87.0 as a verified server version; Meka 0.85.0 and newer still connect.

### Fixed

- A message that ran a skill or attached a file shows on Meka 0.87.0, and resends with its skill.
- An image in a message you sent no longer flickers and shifts the page while the reply streams.

## [0.30.0] - 2026-10-29

### Changed

- New session starts like the session you are in; pressed again, it starts from server defaults.
- The line saying when a turn finished is slightly smaller and fainter.
- Toasts and the chime cover turns started anywhere; a focused page gets no push of them.

### Fixed

- A tab in the background plays the completion sound, where nothing used to alert at all.
- A session opens where you left it, rather than at the top, after you scrolled up in it.

## [0.29.0] - 2026-10-29

### Added

- Providers: add accounts, sign in to them, and add, edit and choose the default profile.
- MCP: add, edit, enable, remove, sign in to and sign out of servers, and see why one failed.
- An MCP server's question waits beside approvals, as a form to fill in or a page to open.
- Settings: edit standing instructions, and reload Meka's config without restarting it.

### Changed

- **Breaking:** Meka Studio requires Meka 0.85.0 or newer; give its token `config:r` and `config:w`.
- Recognize Meka 0.86.0 as a verified server version; Meka 0.85.0 and newer still connect.

### Security

- seroval, under the router, moves to 1.7.3 for five advisories, GHSA-f86p-h4j2-7qgj among them.
- crypto-bigint and ctutils, under push's signing and encryption, move for RUSTSEC-2026-0387, -0385.

## [0.28.0] - 2026-10-26

### Added

- Projects: add, rename and remove them, put sessions on one, and filter and file memories by one.
- Each compaction says what set it going, and one Meka starts on its own shows while it runs.

### Changed

- **Breaking:** Meka Studio requires Meka 0.84.0 or newer.
- Memory search is Meka's own, so it finds words in a memory's body too.

### Fixed

- Memories that share a name across projects open, save and delete the right one.

### Security

- KaTeX moves to 0.18.11 for GHSA-238p-pmpm-9mq7, in math and diagrams alike.

## [0.27.0] - 2026-10-25

### Added

- Math renders however models write it, and copying a formula copies its TeX.

### Fixed

- Prices such as `$5` stay text, and math no longer breaks lists, quotes, tables, or later text.

## [0.26.0] - 2026-10-23

### Added

- Meka Studio runs on macOS and Windows; releases add Apple silicon and x86-64 Windows binaries.
- Files lists the folder shown again by itself whenever anything changes in it.
- Files takes Windows paths, from a drive or a share, and hides files Windows marks hidden.
- The terminal runs PowerShell on Windows, unless `terminal.shell` names another shell.
- Each ended turn shows when it finished and how long it ran; its details show tokens and more.

### Removed

- **Breaking:** Files has no trash. Delete removes for good, after asking.
- **Breaking:** The `/api/files/trash` endpoints are gone.

## [0.25.0] - 2026-10-23

### Added

- Files uploads folders, dropped or picked with Upload folder in the folder's … menu.
- Files goes up with `..` at the top of the list; a home button replaces the Up button.
- Files selects entries with a click, Ctrl-click and Shift-click, or a long press on touch screens.
- Files opens an entry with a double click or Enter; a tap still opens it on a touch screen.
- Several selected entries can be mentioned, downloaded as one zip, moved, trashed or deleted.
- A right click on an entry in Files opens its menu, or the selection's on one of several selected.
- A file's preview is sized to it: pictures and video fit, sound or a PDF's link is a small card.
- Files uploads ten files at a time; the rest wait their turn.
- Files that already exist can be replaced or skipped once for the whole upload.

### Fixed

- Files picked or dropped together are one upload, with a Mention for each file and one Dismiss.
- An upload's status no longer wraps beside a long file name.
- A large upload scrolls in its own box, so the folder stays in sight below it.
- A replaced upload no longer says the file already exists.
- Many files landing together refresh the folder once, not once for each.
- A running turn's prompt no longer shows twice once Meka Studio restarts with old history unloaded.
- After a reconnect, the live preview leaves out what history shows, with no second Agent heading.
- History never opens on a tool result apart from its call, under a heading of its own.
- Zips from Files open in 7-Zip, bsdtar and xarchiver; headers no longer carry bad ZIP64 sizes.
- Dialogs opened from Files on a phone dim the sheet behind them.

## [0.24.1] - 2026-10-22

### Fixed

- Appearance stays with each browser, since screens differ; it no longer follows the account.

## [0.24.0] - 2026-10-21

### Added

- Meka Studio is a server installed beside Meka: it serves the interface and passes on requests.
- Sign in with a password or a passkey; risky changes ask you to confirm it's you again.
- Settings lists the devices signed in, signs them out, and shows recent sign-in activity.
- Signing a device out ends its open connections; a new password signs out every other device.
- Files opens in a panel beside a session at its folder, browses anywhere, and mentions files.
- Uploads go in pieces and resume after a dropped connection; folders download as zip archives.
- A session's terminal docks under it, starts a shell when opened, and stays a bar while it runs.
- Ctrl+` shows or hides the session's terminal.
- Settings sets the terminal's font size; Ctrl with the wheel, =, - or 0 changes it for a while.
- Push notifications say when a turn finishes or fails, or waits for approval, with the app closed.
- Settings shows whether Meka answers and whether this Meka Studio supports its version.
- Meka Studio keeps your preferences, so every device you sign in on shares them.
- Data saver sends less over mobile data: fewer messages, pictures on tap, and batched replies.
- File tool calls open the file in the session's Files; Files starts a session in a folder.
- The new-session folder picker makes the folder it names.

### Changed

- **Breaking:** Meka Studio requires Meka 0.83.0 or newer.
- **Breaking:** Meka stays on loopback; browsers reach it only through Meka Studio, with no token.
- After a turn, only the messages that came after those shown are read again.
- The session list follows Meka's change feed, and polls only every five minutes.
- Event streams arrive compressed, and an edit's change carries its changed lines, not whole files.
- An image over Meka's 3.75 MB limit is shrunk to fit before sending, and says so.
- Push notifications replace the browser notifications an open page sent.

### Removed

- **Breaking:** web.meka.run, and connecting to Meka straight from a browser: install Meka Studio.
- **Breaking:** Saved connections, token storage, and settings import and export.

## [0.23.1] - 2026-10-21

### Deprecated

- web.meka.run is deprecated and will be removed soon; a closable banner links to this repo.

## [0.23.0] - 2026-10-21

### Added

- The memory editor sets how a memory loads, its expiry, source, and references, and verifies it.
- Memory cards mark inline, search-only, and expired memories; a memory links what references it.
- `memory_edit` and `skill_edit` calls show the memory or skill they edit.

### Changed

- Recognize Meka 0.83.0 as a verified server version.

### Fixed

- An edit to a file over 1 MB shows its result while the turn runs, not a too-large note.

## [0.22.0] - 2026-10-20

### Changed

- Recognize Meka 0.82.0 as a verified server version.
- Settings links to Meka's online HTTP API reference, since Meka 0.82.0 removed its Swagger UI.

### Fixed

- Errors and warnings below the conversation clear once the next turn starts, not only on reload.

## [0.21.0] - 2026-10-18

### Changed

- Session search stays hidden until opened from the search button beside New session, or Ctrl+K.

## [0.20.0] - 2026-10-18

### Added

- A turn keeps running after its tab closes; in new sessions, its approval prompts wait for you.
- Another client's message, a scheduled fire, or a report shows as soon as the turn it opens starts.
- A turn whose send went unconfirmed can be retried under the same key, as queued messages can.
- A queued message whose turn failed shows when Meka will try it again, and why.
- A queued message Meka gives up on is reported with the reason, and notifies when it was yours.
- The MCP page shows the protocol version each connected server speaks.
- Meka's session tools show an icon, and `session_search` shows what it searched for.

### Changed

- Meka Studio requires Meka 0.78.0 or newer, so a turn can go on without the request that sent it.
- Recognize Meka 0.80.0 as a verified server version.
- A turn Meka stopped because nobody was following it says so.

## [0.19.1] - 2026-10-18

### Fixed

- The message input's resize handle sits inside its top edge, clear of the checklist above it.
- The Latest button no longer lingers after folding a block leaves nothing below to scroll to.

## [0.19.0] - 2026-10-16

### Added

- The MCP tool list marks the tools Meka defers until the agent loads them, or hides from it.

### Changed

- Recognize Meka 0.77.0 as a verified server version; Meka 0.76.0 and newer still connect.

### Fixed

- On Meka 0.77.0, a call that loads tools completes and shows their names, not stuck running.

## [0.18.2] - 2026-10-16

### Fixed

- Switching connections no longer stops a running turn; Meka Studio follows it until it ends.

## [0.18.1] - 2026-10-16

### Fixed

- Switching to a connection on another server leaves the open session instead of showing not found.

## [0.18.0] - 2026-10-16

### Added

- Arrows in Settings reorder connections, and the connection menu follows that order.
- Suspend hides a connection that is down without forgetting its token; Resume brings it back.
- Export connections and preferences to a file, then import it in another browser.

### Changed

- The connection switcher moved to the bottom of the navigation, styled like its other entries.
- Editing a connection keeps its saved token when the field is left blank; a rename won't reconnect.

### Fixed

- Editing a connection no longer moves it to the end of the list.

## [0.17.0] - 2026-10-15

### Added

- Scheduled fires and background task reports show as notes from Meka, expanding to what was sent.
- A background task that finishes during a turn shows its report in that turn as it arrives.

### Changed

- Meka Studio requires Meka 0.76.0 or newer, which renames the session working directory field.
- Inbox messages show their sender's words without Meka's header, named by any source they give.

## [0.16.0] - 2026-10-14

### Changed

- Recognize Meka 0.75.0 as a verified server version; Meka 0.71.0 and newer still connect.

### Fixed

- Loading earlier messages no longer repeats some after Meka's turn retention deletes old turns.

## [0.15.2] - 2026-10-14

### Fixed

- Ctrl+scrolling the diagram and image viewer zooms one step per wheel notch, not nearly 3×.

## [0.15.1] - 2026-10-07

### Changed

- Sub-agents stay hidden until their parent's arrow shows them, the open session's included.

## [0.15.0] - 2026-10-07

### Added

- The open session's sub-agents are listed beneath it, without listing every session's sub-agents.
- An arrow at the start of each session's row shows or hides its sub-agents, loading them on demand.
- A running sub-agent's page shows its work live, and again whenever a follow-up runs it.
- Spawn and follow-up calls link to their sub-agent, listing the calls it makes while it runs.
- Copy, edit, or delete your messages, and copy, run again, or branch from the agent's turns.
- Approval prompts from a sub-agent name it and link to its session.
- When Meka sends the agent back to its checklist, the turn shows a note with what Meka wrote.
- The agent's open checklist shows above the message input while items remain open.

### Changed

- Session list statuses have their own shapes, such as a spinner for running and a check for done.
- Meka Studio requires Meka 0.71.0 or newer, and says so when connecting to an older server.
- Settings shows whether each profile accepts images, rather than only the default profile.
- The session list updates as soon as sessions change, rather than at the next 15-second refresh.
- Statuses include approvals and outcomes of turns run elsewhere, such as other tabs or schedules.
- Running sub-agents show as running in the session list.
- An open session's title and settings follow changes made in other tabs or clients.
- A conversation rewound in another tab or client updates without reloading.
- An approval prompt closes in every tab once it is answered elsewhere, expires, or is canceled.
- Tool calls are labeled with Meka 0.70.0's checklist tools, which replace the todo tools.
- A running turn's notices show where they arrived; warnings and errors also stay below it.
- Search also finds sub-agent sessions, marked as sub-agents in the results.

### Removed

- The button that listed every session's sub-agents; each session's arrow lists its own instead.

### Fixed

- A notice from a running turn no longer marks the live preview incomplete or reloads the history.

## [0.14.3] - 2026-10-05

### Fixed

- In Firefox, typing or pasting in the message input scrolls it to keep the cursor in view.
- Starting a conversation opens its session without a blank frame or a brief loading notice.

## [0.14.2] - 2026-10-03

### Fixed

- The composer's profile and permission names no longer cut off the bottoms of letters like g and y.

## [0.14.1] - 2026-10-02

### Changed

- Sending a message returns the conversation to the latest output.

### Fixed

- Scrolling up while the agent works stops following its output, without having to scroll hard.

## [0.14.0] - 2026-09-30

### Added

- Attach images by pasting them into the message input or dropping them on the conversation.

## [0.13.1] - 2026-09-29

### Fixed

- Code blocks no longer flicker to plain text on each update while the agent writes them.

## [0.13.0] - 2026-09-29

### Changed

- Recognize Meka 0.67.0 and 0.68.0 as supported server versions.
- On Meka 0.68.0, a running compaction shows as compacting and does not notify when it finishes.

### Fixed

- Read-only tokens open sessions Meka 0.68.0 hasn't loaded, following them once the server does.

## [0.12.1] - 2026-09-29

### Changed

- The delete session dialog focuses Delete, so Enter confirms it.

## [0.12.0] - 2026-09-28

### Changed

- Tool calls show an icon for their tool or tool group instead of the same ⌘ symbol.

## [0.11.1] - 2026-09-28

### Fixed

- Typing certain messages on the new conversation screen no longer crashes the page.

## [0.11.0] - 2026-09-27

### Changed

- The completion sound is a lower, softer two-note kalimba phrase with a light stereo echo.

### Fixed

- A long conversation no longer makes the whole page scrollable while the agent is working.

## [0.10.0] - 2026-09-27

### Added

- Toggle line wrapping for each code block and diagram source; wrapping is off by default.

### Changed

- Code blocks highlight every language Shiki bundles, such as Solidity and Kotlin.

## [0.9.0] - 2026-09-27

### Added

- Offset the conversation horizontally, such as for vertical tabs, within the conversation area.
- Center the conversation on the page or on the conversation area.
- Show a center line while dragging the offset slider and briefly after changing the position.
- Restore the default conversation font size, width, and position from the Appearance settings.

### Changed

- The conversation font size also applies to the message input.
- Reading options are available on the new conversation screen.
- Destructive buttons, such as Remove, Forget token, and Disconnect, turn red on hover or focus.

## [0.8.0] - 2026-09-27

### Added

- Mark sessions with activity since you last viewed them as unread in the session list.
- Colour session dots for running, awaiting approval, and unread finished or failed turns.

### Changed

- Recognize Meka 0.66.0 as a supported server version.
- The message input grows with its text until resized by hand, which holds until the next send.
- Running shell output gives way to the tool result when the command finishes, without repeating it.

### Fixed

- Show a note for tool results too large to stream instead of reconnecting the session feed.

## [0.7.1] - 2026-09-26

### Changed

- Recognize Meka 0.65.0 as a supported server version.

## [0.7.0] - 2026-09-26

### Added

- Keyboard shortcuts for sessions, stopping turns, and search, with a keymap in navigation.
- Start conversations from a setup screen; sessions are created when the first message is sent.
- Choose a new conversation's working directory from recently used directories.

### Removed

- The permission prompts switch for new sessions; approval mode decides whether tool calls ask.
- The reasoning switch for new sessions; reasoning is always shown when the provider supplies it.

## [0.6.0] - 2026-09-26

### Added

- Install Meka Studio with the Meka logo and a standalone Home Screen window on iPhone and iPad.

### Fixed

- Show messages sent from another client while the agent's response is streaming.
- Keep mobile controls clear of screen cutouts and the keyboard, and avoid input focus zoom.
- Keep the mobile layout when using a phone in landscape orientation.
- Render Mermaid title frontmatter and formatted labels, and fix Gantt layout and contrast.

## [0.5.0] - 2026-09-25

### Added

- In-app completion toasts and an optional chime, with separate browser notifications.

### Changed

- Use consistent switches for settings and checkbox styling for Markdown task lists.
- Group sub-agent sessions beneath their parents with indentation and tree guide lines.
- Recognize Meka 0.64.1 as a supported server version.

## [0.4.1] - 2026-09-25

### Changed

- Replace Working... with aligned activity dots that animate unless reduced motion is enabled.

## [0.4.0] - 2026-09-25

### Added

- Set a conversation max width, including full width, in the Appearance settings.
- Adjust conversation font size and width from the header, with direct entry and saved defaults.

### Changed

- Size table columns to their contents, keeping short values together and wrapping longer text.
- Open diagrams and images in a fitted viewer with zoom controls, dragging, and touch pinch/pan.
- Show submitted image previews immediately while the agent is working.
- Center the conversation and composer in the window as side panels change, when space allows.
- Keep mouse and touch interactions visually quiet while preserving keyboard focus indicators.

### Fixed

- Render bold and italic text correctly beside Chinese, Japanese, and Korean punctuation.

## [0.3.0] - 2026-09-24

### Added

- Rename sessions from their heading or list, and pin favorites, on Meka 0.64.0 or newer.
- Search session titles and conversations, with matching excerpts in the session list.
- Adjust conversation font size in the Appearance settings.
- Show primary arguments beside tool names in collapsed calls.

### Changed

- Update API support through Meka 0.64.0, including inbox items without a source label.
- Start the composer at two lines while keeping it expandable for longer drafts.
- Show one connection-loss banner, with automatic recovery and a Retry button.

### Fixed

- Refresh session headings after the first message without reloading the page.

## [0.2.0] - 2026-09-23

### Added

- Resize the message input with mouse, touch, or keyboard; it resets after a successful send.
- Shift+Tab in the message input cycles through enabled permission modes.
- A Working... indicator appears below responses during pauses in text output.

### Changed

- Idle messages start without relay prefixes; busy messages use Steer, Queue, or Interrupt.
- Profile selection moves into the composer; empty input shows Stop while the agent is working.
- Queued messages have inline withdrawal and recovery controls, replacing the separate queue panel.
- Warnings and errors appear in the conversation instead of a separate activity-notices section.
- Tool calls show arguments and results together; response rounds share a single Agent heading.
- New sessions stream thinking by default when available, with previews in collapsed entries.
- Context added by Meka is hidden by default and can be enabled in the Diagnostics settings.
- Permission modes use distinct icons, with a yellow warning for unrestricted access.

### Fixed

- Typing a message no longer scrolls to the bottom while reading earlier conversation content.
- Sent messages appear immediately, before the agent finishes responding.
- Unreachable connections time out after 10 seconds; connection attempts can also be canceled.

## [0.1.0] - 2026-09-18

### Added

- A static web interface for Meka 0.59.0 and 0.60.0, with no separate application server.
- Saved connections with API tokens kept in local storage or session storage.
- Live conversations with reasoning, tool activity, and approvals that stay visible across pages.
- Steer, queue, interrupt, and cancel controls, with permission mode beside the message input.
- Image attachments, skill activation, and Markdown with tables, code, math, and Mermaid diagrams.
- Session creation, settings, forks, compaction, rewind, archive import, and transcript export.
- Memory and skill editors, plus one-time and recurring schedules with optional gates.
- MCP status, tool catalogs, and reconnect controls; profiles and instructions are read-only.
- Context usage, cache hit rate, background tasks, and session schedules in a pinned details panel.
- Saved text drafts and recovery controls for interrupted feeds and uncertain submissions.
- Light and dark themes, narrow layouts, and collapsible, resizable session panels.
- Hosting at the root or a subpath, with GitHub Pages deployment on version tags.

[Unreleased]: https://github.com/k4yt3x/meka-studio/compare/0.57.0...HEAD
[0.57.0]: https://github.com/k4yt3x/meka-studio/compare/0.56.0...0.57.0
[0.56.0]: https://github.com/k4yt3x/meka-studio/compare/0.55.0...0.56.0
[0.55.0]: https://github.com/k4yt3x/meka-studio/compare/0.54.0...0.55.0
[0.54.0]: https://github.com/k4yt3x/meka-studio/compare/0.53.0...0.54.0
[0.53.0]: https://github.com/k4yt3x/meka-studio/compare/0.52.0...0.53.0
[0.52.0]: https://github.com/k4yt3x/meka-studio/compare/0.51.1...0.52.0
[0.51.1]: https://github.com/k4yt3x/meka-studio/compare/0.51.0...0.51.1
[0.51.0]: https://github.com/k4yt3x/meka-studio/compare/0.50.0...0.51.0
[0.50.0]: https://github.com/k4yt3x/meka-studio/compare/0.49.1...0.50.0
[0.49.1]: https://github.com/k4yt3x/meka-studio/compare/0.49.0...0.49.1
[0.49.0]: https://github.com/k4yt3x/meka-studio/compare/0.48.0...0.49.0
[0.48.0]: https://github.com/k4yt3x/meka-studio/compare/0.47.0...0.48.0
[0.47.0]: https://github.com/k4yt3x/meka-studio/compare/0.46.2...0.47.0
[0.46.2]: https://github.com/k4yt3x/meka-studio/compare/0.46.1...0.46.2
[0.46.1]: https://github.com/k4yt3x/meka-studio/compare/0.46.0...0.46.1
[0.46.0]: https://github.com/k4yt3x/meka-studio/compare/0.45.1...0.46.0
[0.45.1]: https://github.com/k4yt3x/meka-studio/compare/0.45.0...0.45.1
[0.45.0]: https://github.com/k4yt3x/meka-studio/compare/0.44.0...0.45.0
[0.44.0]: https://github.com/k4yt3x/meka-studio/compare/0.43.0...0.44.0
[0.43.0]: https://github.com/k4yt3x/meka-studio/compare/0.42.0...0.43.0
[0.42.0]: https://github.com/k4yt3x/meka-studio/compare/0.41.0...0.42.0
[0.41.0]: https://github.com/k4yt3x/meka-studio/compare/0.40.0...0.41.0
[0.40.0]: https://github.com/k4yt3x/meka-studio/compare/0.39.0...0.40.0
[0.39.0]: https://github.com/k4yt3x/meka-studio/compare/0.38.0...0.39.0
[0.38.0]: https://github.com/k4yt3x/meka-studio/compare/0.37.0...0.38.0
[0.37.0]: https://github.com/k4yt3x/meka-studio/compare/0.36.1...0.37.0
[0.36.1]: https://github.com/k4yt3x/meka-studio/compare/0.36.0...0.36.1
[0.36.0]: https://github.com/k4yt3x/meka-studio/compare/0.35.0...0.36.0
[0.35.0]: https://github.com/k4yt3x/meka-studio/compare/0.34.0...0.35.0
[0.34.0]: https://github.com/k4yt3x/meka-studio/compare/0.33.0...0.34.0
[0.33.0]: https://github.com/k4yt3x/meka-studio/compare/0.32.0...0.33.0
[0.32.0]: https://github.com/k4yt3x/meka-studio/compare/0.31.0...0.32.0
[0.31.0]: https://github.com/k4yt3x/meka-studio/compare/0.30.0...0.31.0
[0.30.0]: https://github.com/k4yt3x/meka-studio/compare/0.29.0...0.30.0
[0.29.0]: https://github.com/k4yt3x/meka-studio/compare/0.28.0...0.29.0
[0.28.0]: https://github.com/k4yt3x/meka-studio/compare/0.27.0...0.28.0
[0.27.0]: https://github.com/k4yt3x/meka-studio/compare/0.26.0...0.27.0
[0.26.0]: https://github.com/k4yt3x/meka-studio/compare/0.25.0...0.26.0
[0.25.0]: https://github.com/k4yt3x/meka-studio/compare/0.24.1...0.25.0
[0.24.1]: https://github.com/k4yt3x/meka-studio/compare/0.24.0...0.24.1
[0.24.0]: https://github.com/k4yt3x/meka-studio/compare/0.23.1...0.24.0
[0.23.1]: https://github.com/k4yt3x/meka-studio/compare/0.23.0...0.23.1
[0.23.0]: https://github.com/k4yt3x/meka-studio/compare/0.22.0...0.23.0
[0.22.0]: https://github.com/k4yt3x/meka-studio/compare/0.21.0...0.22.0
[0.21.0]: https://github.com/k4yt3x/meka-studio/compare/0.20.0...0.21.0
[0.20.0]: https://github.com/k4yt3x/meka-studio/compare/0.19.1...0.20.0
[0.19.1]: https://github.com/k4yt3x/meka-studio/compare/0.19.0...0.19.1
[0.19.0]: https://github.com/k4yt3x/meka-studio/compare/0.18.2...0.19.0
[0.18.2]: https://github.com/k4yt3x/meka-studio/compare/0.18.1...0.18.2
[0.18.1]: https://github.com/k4yt3x/meka-studio/compare/0.18.0...0.18.1
[0.18.0]: https://github.com/k4yt3x/meka-studio/compare/0.17.0...0.18.0
[0.17.0]: https://github.com/k4yt3x/meka-studio/compare/0.16.0...0.17.0
[0.16.0]: https://github.com/k4yt3x/meka-studio/compare/0.15.2...0.16.0
[0.15.2]: https://github.com/k4yt3x/meka-studio/compare/0.15.1...0.15.2
[0.15.1]: https://github.com/k4yt3x/meka-studio/compare/0.15.0...0.15.1
[0.15.0]: https://github.com/k4yt3x/meka-studio/compare/0.14.3...0.15.0
[0.14.3]: https://github.com/k4yt3x/meka-studio/compare/0.14.2...0.14.3
[0.14.2]: https://github.com/k4yt3x/meka-studio/compare/0.14.1...0.14.2
[0.14.1]: https://github.com/k4yt3x/meka-studio/compare/0.14.0...0.14.1
[0.14.0]: https://github.com/k4yt3x/meka-studio/compare/0.13.1...0.14.0
[0.13.1]: https://github.com/k4yt3x/meka-studio/compare/0.13.0...0.13.1
[0.13.0]: https://github.com/k4yt3x/meka-studio/compare/0.12.1...0.13.0
[0.12.1]: https://github.com/k4yt3x/meka-studio/compare/0.12.0...0.12.1
[0.12.0]: https://github.com/k4yt3x/meka-studio/compare/0.11.1...0.12.0
[0.11.1]: https://github.com/k4yt3x/meka-studio/compare/0.11.0...0.11.1
[0.11.0]: https://github.com/k4yt3x/meka-studio/compare/0.10.0...0.11.0
[0.10.0]: https://github.com/k4yt3x/meka-studio/compare/0.9.0...0.10.0
[0.9.0]: https://github.com/k4yt3x/meka-studio/compare/0.8.0...0.9.0
[0.8.0]: https://github.com/k4yt3x/meka-studio/compare/0.7.1...0.8.0
[0.7.1]: https://github.com/k4yt3x/meka-studio/compare/0.7.0...0.7.1
[0.7.0]: https://github.com/k4yt3x/meka-studio/compare/0.6.0...0.7.0
[0.6.0]: https://github.com/k4yt3x/meka-studio/compare/0.5.0...0.6.0
[0.5.0]: https://github.com/k4yt3x/meka-studio/compare/0.4.1...0.5.0
[0.4.1]: https://github.com/k4yt3x/meka-studio/compare/0.4.0...0.4.1
[0.4.0]: https://github.com/k4yt3x/meka-studio/compare/0.3.0...0.4.0
[0.3.0]: https://github.com/k4yt3x/meka-studio/compare/0.2.0...0.3.0
[0.2.0]: https://github.com/k4yt3x/meka-studio/compare/0.1.0...0.2.0
[0.1.0]: https://github.com/k4yt3x/meka-studio/releases/tag/0.1.0
