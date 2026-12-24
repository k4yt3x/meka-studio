//! Finding text in a session: which of its messages say it, for the page to go to. Meka's own
//! search is across sessions, by whole words, and names one message of each, so the history is read
//! here, next to Meka, and the page gets the matches' positions alone. A message is looked through
//! in the pieces the page draws it in, each as it shows there, so the matches counted here are the
//! ones the page can mark.

use std::sync::Arc;

use anyhow::Context as _;
use axum::{
    Json,
    extract::{Path, Query, State},
};
use futures_util::StreamExt as _;
use pulldown_cmark::{CodeBlockKind, Event, Options, Parser, Tag, TagEnd};
use regex::{Regex, RegexBuilder};
use serde::{Deserialize, Serialize};
use url::Url;
use utoipa::{IntoParams, ToSchema};
use uuid::Uuid;

use crate::{
    app::App,
    auth::Signed,
    error::{ApiError, ApiResult},
    meka::Meka,
};

/// How many entries of the history are read at once, the most Meka gives.
const PAGE: usize = 1000;

/// The largest answer of Meka's that is read, which a page of the history may come near.
const MAX_ANSWER_BYTES: usize = 256 * 1024 * 1024;

/// The most matches found, past which older ones are not looked for.
const MAX_FOUND: usize = 10_000;

/// The longest text looked for.
const MAX_QUERY_BYTES: usize = 1000;

/// What to look for.
#[derive(Debug, Deserialize, IntoParams)]
pub(crate) struct FindQuery {
    /// The text, found whatever its letters' case.
    pub(crate) q: String,
    /// Whether it is a regular expression, whose `^` and `$` are a line's.
    #[serde(default)]
    pub(crate) regex: bool,
}

/// The matches found.
#[derive(Debug, Default, Serialize, ToSchema)]
pub(crate) struct Found {
    /// The position in the session's history of each one's message, oldest first: a message that
    /// matches twice is there twice.
    pub(crate) positions: Vec<i64>,
    /// Whether older ones were not looked for, as the most were found.
    pub(crate) more: bool,
}

/// Where the session `id` says `q`: in what people and the agent wrote, as the page shows it, not
/// in tool calls, their results or thinking.
#[utoipa::path(
    get,
    path = "/api/sessions/{id}/find",
    tag = "sessions",
    params(("id" = String, Path), FindQuery),
    responses((status = 200, body = Found), (status = 400, description = "`q` is no regular expression, or is too long", body = crate::error::Problem), (status = 404, body = crate::error::Problem), (status = 502, body = crate::error::Problem))
)]
pub(crate) async fn find(
    State(app): State<App>,
    _signed: Signed,
    Path(id): Path<Uuid>,
    Query(query): Query<FindQuery>,
) -> ApiResult<Json<Found>> {
    let pattern = Arc::new(pattern(&query)?);
    let prompted = is_prompted(&app.meka, id).await?;
    let mut found = Found::default();
    let mut before = None;
    loop {
        let body = history(&app.meka, id, before).await?;
        let pattern = Arc::clone(&pattern);
        let (positions, next) =
            tokio::task::spawn_blocking(move || matches(&body, &pattern, prompted))
                .await
                .context("looking through a session")??;
        found.positions.extend(positions);
        if found.positions.len() > MAX_FOUND {
            found.positions.truncate(MAX_FOUND);
            found.more = true;
            break;
        }
        match next {
            Some(next) if before.is_none_or(|before| next < before) => before = Some(next),
            _ => break,
        }
    }
    found.positions.reverse();
    Ok(Json(found))
}

/// What `query` looks for, as a pattern.
fn pattern(query: &FindQuery) -> ApiResult<Regex> {
    if query.q.len() > MAX_QUERY_BYTES {
        return Err(ApiError::bad_request(format!(
            "Look for at most {MAX_QUERY_BYTES} bytes of text"
        )));
    }
    let text = if query.regex {
        query.q.clone()
    } else {
        regex::escape(&query.q)
    };
    RegexBuilder::new(&text)
        .case_insensitive(true)
        .multi_line(true)
        .build()
        .map_err(|error| ApiError::bad_request(error.to_string()))
}

/// Whether the session `id` is a sub-agent's, which the agent that started it prompts: the page
/// draws what it was sent as Markdown, where it draws a person's words as they wrote them.
async fn is_prompted(meka: &Meka, id: Uuid) -> ApiResult<bool> {
    /// A session's record, as far as it says so.
    #[derive(Deserialize)]
    struct Session {
        parent_id: Option<Uuid>,
    }
    let url = meka.url(&format!("/v1/sessions/{id}"))?;
    let body = read(meka, url, "record").await?;
    let session: Session = serde_json::from_slice(&body).context("reading a session's record")?;
    Ok(session.parent_id.is_some())
}

/// The page of the session `id`'s history before the position `before`, or its last page, as JSON.
async fn history(meka: &Meka, id: Uuid, before: Option<i64>) -> ApiResult<Vec<u8>> {
    let mut url = meka.url(&format!("/v1/sessions/{id}/history"))?;
    url.query_pairs_mut()
        .append_pair("limit", &PAGE.to_string());
    if let Some(before) = before {
        url.query_pairs_mut()
            .append_pair("before", &before.to_string());
    }
    read(meka, url, "history").await
}

/// What Meka answers at `url`, where it holds `what` of a session.
async fn read(meka: &Meka, url: Url, what: &str) -> ApiResult<Vec<u8>> {
    let sent = meka.client().get(url).bearer_auth(meka.token()).send();
    let response = meka.answer(sent.await)?;
    match response.status() {
        reqwest::StatusCode::OK => {}
        reqwest::StatusCode::NOT_FOUND => {
            return Err(ApiError::not_found("Meka has no such session."));
        }
        status => {
            return Err(ApiError::meka_unavailable(format!(
                "Meka answered {status} for the session's {what}."
            )));
        }
    }
    let mut body = Vec::new();
    let mut chunks = response.bytes_stream();
    while let Some(chunk) = chunks.next().await {
        let chunk = chunk.map_err(|error| {
            ApiError::meka_unavailable(format!("The request to Meka failed: {error}"))
        })?;
        if body.len() + chunk.len() > MAX_ANSWER_BYTES {
            return Err(ApiError::too_large(format!(
                "The session's {what} is too large to look through."
            )));
        }
        body.extend_from_slice(&chunk);
    }
    Ok(body)
}

/// A page of a session's history, as far as it is looked through.
#[derive(Deserialize)]
struct Page {
    items: Vec<Item>,
    next_before: Option<i64>,
}

/// An entry of the history; one that is not a message has no content.
#[derive(Deserialize)]
struct Item {
    position: i64,
    #[serde(default)]
    role: String,
    #[serde(default)]
    content: Vec<Block>,
}

/// A block of a message, with the fields that hold what someone wrote.
#[derive(Deserialize)]
struct Block {
    #[serde(rename = "type")]
    kind: String,
    text: Option<String>,
    body: Option<String>,
    directive: Option<String>,
    name: Option<String>,
}

/// The position of the message of each match of `pattern` in the page `body`, newest first, and the
/// position the page before it is read before, if there is one. A match of nothing is none, nor is
/// one across two pieces of a message, which the page draws apart. `prompted` is whether the
/// session is a sub-agent's.
fn matches(
    body: &[u8],
    pattern: &Regex,
    prompted: bool,
) -> anyhow::Result<(Vec<i64>, Option<i64>)> {
    let page: Page = serde_json::from_slice(body).context("reading a session's history")?;
    let mut positions = Vec::new();
    for item in page.items.iter().rev() {
        for piece in said(item, prompted) {
            let found = pattern.find_iter(&piece).filter(|found| !found.is_empty());
            positions.extend(found.map(|_| item.position));
        }
    }
    Ok((positions, page.next_before))
}

/// What someone wrote in the message `item`, in the pieces the page draws it in, each as it shows.
/// A reply's blocks of text side by side are one piece, which a provider splits for reasons of its
/// own, shown as Markdown. Someone else's blocks are a piece each, as they wrote them, but where an
/// editor attached files among the words: it sends the words around each as blocks of their own,
/// which are one piece with the file's mention, `@name`, between them. In a sub-agent's session,
/// `prompted`, they are an agent's, and show as Markdown too.
fn said(item: &Item, prompted: bool) -> Vec<String> {
    let reply = item.role == "assistant";
    let mentions = !reply && item.content.iter().any(|block| block.kind == "resource");
    let mut pieces: Vec<String> = Vec::new();
    // Whether the block before is words the next ones go on from.
    let mut open = false;
    for block in &item.content {
        let (words, joins) = match block.kind.as_str() {
            "text" => (block.text.clone(), reply || mentions),
            "resource" if mentions => (block.name.as_ref().map(|name| format!("@{name}")), true),
            "refusal" => (block.text.clone(), false),
            "inbox" => (block.body.clone(), false),
            "invocation" => (block.directive.clone(), false),
            _ => (None, false),
        };
        let Some(words) = words else {
            open = false;
            continue;
        };
        match pieces.last_mut() {
            Some(piece) if joins && open => piece.push_str(&words),
            _ => pieces.push(words),
        }
        open = joins;
    }
    if prompted || item.role != "user" {
        for piece in &mut pieces {
            *piece = shown(piece);
        }
    }
    pieces
}

/// The text `markdown` shows as, a line for each of its blocks: without its marks, the addresses
/// its links go to, the source of its diagrams, and HTML, which the page leaves out, and with a
/// footnote's mark as its number among them. A formula is its source, of which the page draws the
/// letters and digits, not the commands.
fn shown(markdown: &str) -> String {
    let options = Options::ENABLE_TABLES
        | Options::ENABLE_FOOTNOTES
        | Options::ENABLE_STRIKETHROUGH
        | Options::ENABLE_TASKLISTS
        | Options::ENABLE_GFM;
    let mut text = String::with_capacity(markdown.len());
    let mut in_diagram = false;
    let mut footnotes = Vec::new();
    for event in Parser::new_ext(markdown, options) {
        if let Event::Start(Tag::CodeBlock(kind)) = &event {
            in_diagram = matches!(kind, CodeBlockKind::Fenced(language)
                if language.split_whitespace().next().is_some_and(|name| name.eq_ignore_ascii_case("mermaid")));
        }
        match event {
            Event::Text(_) if in_diagram => {}
            Event::End(TagEnd::CodeBlock) if in_diagram => in_diagram = false,
            Event::Text(words) | Event::Code(words) => text.push_str(&words),
            Event::FootnoteReference(label) => {
                let known = footnotes.iter().position(|seen| *seen == label);
                let number = known.unwrap_or_else(|| {
                    footnotes.push(label);
                    footnotes.len() - 1
                });
                text.push_str(&(number + 1).to_string());
            }
            Event::Start(
                Tag::Emphasis
                | Tag::Strong
                | Tag::Strikethrough
                | Tag::Link { .. }
                | Tag::Image { .. },
            )
            | Event::End(
                TagEnd::Emphasis
                | TagEnd::Strong
                | TagEnd::Strikethrough
                | TagEnd::Link
                | TagEnd::Image,
            ) => {}
            Event::Start(_) | Event::End(_) | Event::SoftBreak | Event::HardBreak
                if !text.ends_with('\n') =>
            {
                text.push('\n');
            }
            _ => {}
        }
    }
    text
}

#[cfg(test)]
mod tests {
    use super::*;

    /// How many times a message of `role` holding `content` matches `q`, in a person's session.
    fn count(q: &str, regex: bool, role: &str, content: &serde_json::Value) -> usize {
        count_in(false, q, regex, role, content)
    }

    /// The same, in a sub-agent's session where `prompted`.
    fn count_in(
        prompted: bool,
        q: &str,
        regex: bool,
        role: &str,
        content: &serde_json::Value,
    ) -> usize {
        let pattern = pattern(&FindQuery {
            q: q.to_owned(),
            regex,
        })
        .unwrap();
        let page = serde_json::json!({"items": [
            {"type": "message", "position": 7, "role": role, "content": content},
            {"type": "compaction", "position": 8, "summary": q},
        ], "position": 8});
        let (positions, next) = matches(page.to_string().as_bytes(), &pattern, prompted).unwrap();
        assert_eq!(next, None);
        assert!(positions.iter().all(|position| *position == 7));
        positions.len()
    }

    /// How many times the agent's Markdown `text` matches `q`.
    fn replied(q: &str, text: &str) -> usize {
        count(
            q,
            false,
            "assistant",
            &serde_json::json!([{"type": "text", "text": text}]),
        )
    }

    #[test]
    fn finds_what_people_and_the_agent_wrote_and_nothing_else() {
        for wrote in [
            serde_json::json!([{"type": "text", "text": "a Needle here"}]),
            serde_json::json!([{"type": "refusal", "text": "needle"}]),
            serde_json::json!([{"type": "inbox", "body": "needle", "text": "[from x] ..."}]),
            serde_json::json!([{"type": "invocation", "directive": "needle", "text": "..."}]),
        ] {
            for role in ["user", "assistant"] {
                assert_eq!(count("needle", false, role, &wrote), 1, "{wrote}");
            }
        }
        for other in [
            serde_json::json!([{"type": "tool_use", "id": "1", "name": "x", "input": {"text": "needle"}}]),
            serde_json::json!([{"type": "tool_result", "tool_use_id": "1", "content": [{"type": "text", "text": "needle"}]}]),
            serde_json::json!([{"type": "thinking", "parts": [{"text": "needle"}]}]),
            serde_json::json!([{"type": "turn_context", "text": "needle"}]),
            serde_json::json!([{"type": "inbox", "body": "hi", "text": "[from needle] hi"}]),
        ] {
            assert_eq!(count("needle", false, "user", &other), 0, "{other}");
        }
    }

    #[test]
    fn a_message_is_looked_through_in_the_pieces_the_page_draws() {
        // A reply's text split by its provider, in the middle of a word, is one piece; a person's
        // blocks are a paragraph each.
        let split =
            serde_json::json!([{"type": "text", "text": "nee"}, {"type": "text", "text": "dle"}]);
        assert_eq!(count("needle", false, "assistant", &split), 1);
        assert_eq!(count("needle", false, "user", &split), 0);
        // Anything between two pieces parts them, whatever the pattern takes for space.
        let apart = serde_json::json!([
            {"type": "text", "text": "nee"},
            {"type": "tool_use", "id": "1", "name": "x", "input": {}},
            {"type": "text", "text": "dle"},
        ]);
        for q in ["needle", r"nee\s*dle", r"(?s)nee.*dle"] {
            assert_eq!(count(q, true, "assistant", &apart), 0, "{q}");
        }
        // The files an editor attached among someone's words are mentions in them, and what the
        // files hold is not shown.
        let mentioned = serde_json::json!([
            {"type": "text", "text": "look at "},
            {"type": "resource", "uri": "file:///notes.md", "name": "notes.md", "text": "<resource>needle</resource>"},
            {"type": "text", "text": " and "},
            {"type": "resource", "uri": "file:///b.md", "name": "b.md", "text": "<resource/>"},
            {"type": "inbox", "body": "@c.md too", "text": "..."},
            {"type": "text", "text": "then"},
        ]);
        assert_eq!(
            count("look at @notes.md and @b.md", false, "user", &mentioned),
            1
        );
        assert_eq!(count("needle", false, "user", &mentioned), 0);
        assert_eq!(count(r"md\s*@c|too\s*then", true, "user", &mentioned), 0);
        assert_eq!(count(r"^@c\.md too$|^then$", true, "user", &mentioned), 2);
    }

    #[test]
    fn a_sub_agent_s_prompt_is_searched_as_markdown() {
        let prompt = serde_json::json!([{"type": "text", "text": "run `just check` **now**"}]);
        for (prompted, shown, written) in [(false, 0, 1), (true, 1, 0)] {
            let count = |q| count_in(prompted, q, false, "user", &prompt);
            assert_eq!(count("run just check now"), shown);
            assert_eq!(count("`just check`"), written);
        }
    }

    #[test]
    fn plain_text_is_taken_as_written_and_a_pattern_by_the_line() {
        let wrote = serde_json::json!([{"type": "text", "text": "run a.b\nthen axb"}]);
        let count = |q, regex| count(q, regex, "user", &wrote);
        assert_eq!(count("A.B", false), 1);
        assert_eq!(count("a.b", true), 2);
        assert_eq!(count("^then a.b$", true), 1);
        assert_eq!(count("^then a.b$", false), 0);
        assert_eq!(count("^a.b", true), 0);
        // Nothing is no match, though this pattern finds it everywhere.
        assert_eq!(count("z*", true), 0);
    }

    #[test]
    fn the_agent_s_markdown_is_searched_as_the_page_shows_it() {
        // Marks do not part the words they are in, and are not shown themselves.
        assert_eq!(replied("run just check now", "run `just check` **now**"), 1);
        assert_eq!(replied("`just check`", "run `just check`"), 0);
        // A link shows its words, not where it goes.
        let link = "see [the guide](https://example.com/guide#guide) and https://example.com";
        assert_eq!(replied("guide", link), 1);
        assert_eq!(replied("example.com", link), 1);
        assert_eq!(replied("see the guide and", link), 1);
        // Code shows as written, and HTML not at all.
        assert_eq!(
            replied("a * b", "```c\na * b\n```\n\n<b title=\"a * b\">x</b>"),
            1
        );
        assert_eq!(
            replied("start", "```mermaid\nflowchart TD\n  start\n```\n\nstart"),
            1
        );
        // A line for each item, cell and paragraph.
        assert_eq!(
            replied(
                "onetwo",
                "- one\n- two\n\n|one|two|\n|-|-|\n|one|two|\n\none\n\ntwo"
            ),
            0
        );
        // A footnote's mark shows as its number among them, whatever it is named.
        let noted = "a[^x] b[^y] c[^x]\n\n[^x]: one\n[^y]: two";
        assert_eq!(replied("a1 b2 c1", noted), 1);
        assert_eq!(replied("x", noted), 0);
        // A person's words show as they wrote them.
        let wrote = serde_json::json!([{"type": "text", "text": "[x](https://example.com)"}]);
        assert_eq!(count("](https", false, "user", &wrote), 1);
    }

    #[test]
    fn a_pattern_that_is_none_is_refused() {
        for (q, regex) in [("(", true), (&"a".repeat(MAX_QUERY_BYTES + 1), false)] {
            let q = q.to_owned();
            assert!(pattern(&FindQuery { q, regex }).is_err());
        }
    }
}
