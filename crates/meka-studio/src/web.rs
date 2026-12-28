//! The web interface, built into `web/dist` and compiled into the binary (read from disk in debug
//! builds). The build writes a Brotli and a gzip copy beside each text file, which are served to a
//! browser that takes them. Files under `assets/` carry a hash of their content in their names and
//! are cached for good; everything else is checked every time. Every response carries headers that
//! keep the browser to what the interface needs, and that say which start of the server answered
//! and which build of the interface it has, so an open page knows when to reload. The page and
//! its manifest go out under the title and the logo the config gives this Meka Studio.

use std::{fmt::Write as _, io::Read as _, path::Path, sync::Arc};

use anyhow::{Context, bail};
use axum::{
    extract::{Request, State},
    http::{HeaderMap, HeaderName, HeaderValue, StatusCode, Uri, header},
    middleware::Next,
    response::{Html, IntoResponse, Response},
};
use bytes::Bytes;
use rust_embed::{Metadata, RustEmbed};
use sha2::{Digest, Sha256};

use crate::{config::Config, error::ApiError};

/// The built interface, without its source maps.
#[derive(RustEmbed)]
#[folder = "../../web/dist"]
#[exclude = "*.map"]
#[allow_missing = true]
struct Web;

/// The security headers every response gets, unless its handler set its own.
#[derive(Clone)]
pub(crate) struct SecurityHeaders(Arc<Vec<(HeaderName, HeaderValue)>>);

impl SecurityHeaders {
    /// The headers for Meka Studio at `origin`: the interface loads nothing from elsewhere, and a
    /// site reached over HTTPS tells browsers never to try it without. Styles may be inline, which
    /// KaTeX's markup and mermaid's diagrams need.
    pub(crate) fn new(origin: &url::Url) -> anyhow::Result<Self> {
        let https = origin.scheme() == "https";
        // Safari matched `'self'` to WebSockets only from 15.4 on; the terminal's address is named
        // outright for older ones.
        let socket = format!(
            "{}://{}",
            if https { "wss" } else { "ws" },
            origin.host_str().unwrap_or_default()
        );
        let socket = match origin.port() {
            Some(port) => format!("{socket}:{port}"),
            None => socket,
        };
        let policy = format!(
            "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; \
             img-src 'self' data: blob:; media-src 'self' blob:; font-src 'self' data:; \
             connect-src 'self' {socket}; worker-src 'self'; manifest-src 'self'; \
             frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'self'; \
             frame-ancestors 'none'"
        );
        let transport = https.then_some((header::STRICT_TRANSPORT_SECURITY, "max-age=31536000"));
        let headers = [
            (header::CONTENT_SECURITY_POLICY, policy.as_str()),
            (header::REFERRER_POLICY, "no-referrer"),
            (header::X_CONTENT_TYPE_OPTIONS, "nosniff"),
            (header::X_FRAME_OPTIONS, "DENY"),
            (
                HeaderName::from_static("permissions-policy"),
                "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
            ),
            (
                HeaderName::from_static("cross-origin-opener-policy"),
                "same-origin",
            ),
            (
                HeaderName::from_static("cross-origin-resource-policy"),
                "same-origin",
            ),
        ]
        .into_iter()
        .chain(transport)
        .map(|(name, value)| Ok((name, HeaderValue::from_str(value)?)))
        .collect::<anyhow::Result<Vec<_>>>()?;
        Ok(Self(Arc::new(headers)))
    }
}

/// Adds the security headers to a response that lacks them.
pub(crate) async fn security_headers(
    State(headers): State<SecurityHeaders>,
    request: Request,
    next: Next,
) -> Response {
    let mut response = next.run(request).await;
    let present = response.headers_mut();
    for (name, value) in headers.0.iter() {
        if !present.contains_key(name) {
            present.insert(name.clone(), value.clone());
        }
    }
    response
}

/// The file the page and its notifications show as this Meka Studio's logo.
const LOGO: &str = "logo.png";

/// The file that says what the page is called and looks like as an installed app.
const MANIFEST: &str = "manifest.webmanifest";

/// The largest logo taken.
const MAX_LOGO_BYTES: usize = 1024 * 1024;

/// The shortest side a logo may have, that of the smaller of Meka's own app icons: a browser asks
/// 144 pixels or more of the icon of an app it installs.
const MIN_LOGO_SIDE: u32 = 192;

/// What this Meka Studio is called and its logo: Meka Studio and Meka's, unless the config gives
/// its own, which tell one Meka Studio from another.
#[derive(Clone)]
pub(crate) struct Brand(Arc<BrandInner>);

struct BrandInner {
    title: String,
    logo: Option<Logo>,
}

/// A logo the config gives.
struct Logo {
    png: Bytes,
    /// How many pixels long each of its sides is.
    side: u32,
    /// What a browser that has it says it holds.
    tag: HeaderValue,
}

impl Brand {
    /// What `config` calls this Meka Studio, with its logo read and checked.
    pub(crate) fn open(config: &Config) -> anyhow::Result<Self> {
        let logo = config
            .logo
            .as_deref()
            .map(|path| {
                Logo::read(path)
                    .with_context(|| format!("the logo at {} cannot be used", path.display()))
            })
            .transpose()?;
        Ok(Self(Arc::new(BrandInner {
            title: config.title.clone(),
            logo,
        })))
    }

    /// The page `html` under this title, with a logo of the config's as the icon of its tab and
    /// of a home screen.
    fn page(&self, html: &str) -> String {
        let title = escaped(&self.0.title);
        let page = replaced(
            html,
            "<title>",
            "</title>",
            &format!("<title>{title}</title>"),
        );
        let page = replaced(
            &page,
            "<meta name=\"apple-mobile-web-app-title\"",
            ">",
            &format!("<meta name=\"apple-mobile-web-app-title\" content=\"{title}\" />"),
        );
        if self.0.logo.is_none() {
            return page;
        }
        let page = replaced(
            &page,
            "<link rel=\"icon\"",
            ">",
            &format!("<link rel=\"icon\" type=\"image/png\" href=\"/{LOGO}\" />"),
        );
        replaced(
            &page,
            "<link rel=\"apple-touch-icon\"",
            ">",
            &format!("<link rel=\"apple-touch-icon\" href=\"/{LOGO}\" />"),
        )
    }

    /// The manifest `built`, of an app under this title, whose icon is a logo of the config's at
    /// the size it has.
    fn manifest(&self, built: &[u8]) -> Vec<u8> {
        let Ok(mut manifest) =
            serde_json::from_slice::<serde_json::Map<String, serde_json::Value>>(built)
        else {
            return built.to_vec();
        };
        for name in ["name", "short_name"] {
            manifest.insert(name.to_owned(), self.0.title.clone().into());
        }
        if let Some(logo) = &self.0.logo {
            manifest.insert(
                "icons".to_owned(),
                serde_json::json!([{
                    "src": LOGO,
                    "sizes": format!("{0}x{0}", logo.side),
                    "type": "image/png",
                }]),
            );
        }
        serde_json::to_vec_pretty(&manifest).unwrap_or_else(|_| built.to_vec())
    }
}

impl Logo {
    /// The logo at `path`: a square PNG, neither too small to be an app's icon nor too large.
    fn read(path: &Path) -> anyhow::Result<Self> {
        let mut png = Vec::new();
        std::fs::File::open(path)?
            .take(MAX_LOGO_BYTES as u64 + 1)
            .read_to_end(&mut png)?;
        if png.len() > MAX_LOGO_BYTES {
            bail!("it is larger than {} KiB", MAX_LOGO_BYTES / 1024);
        }
        let Some((width, height)) = png_size(&png) else {
            bail!("it is not a PNG");
        };
        if width != height || width < MIN_LOGO_SIDE {
            bail!(
                "it is {width} by {height} pixels; a logo is square, {MIN_LOGO_SIDE} pixels a \
                 side or more"
            );
        }
        let tag = HeaderValue::from_str(&format!("\"{}\"", short_hex(&Sha256::digest(&png))))?;
        Ok(Self {
            png: png.into(),
            side: width,
            tag,
        })
    }

    /// The logo, or word that the browser's copy of it is the one to show. A logo is as large as
    /// its owner made it, so it is not sent again to a browser that has it.
    fn response(&self, headers: &HeaderMap) -> Response {
        let kept = [
            (header::ETAG, self.tag.clone()),
            (header::CACHE_CONTROL, HeaderValue::from_static("no-cache")),
        ];
        if headers.get(header::IF_NONE_MATCH) == Some(&self.tag) {
            return (StatusCode::NOT_MODIFIED, kept).into_response();
        }
        (
            kept,
            [(header::CONTENT_TYPE, "image/png")],
            self.png.clone(),
        )
            .into_response()
    }
}

/// The width and height the PNG `bytes` says it has, if it starts as a PNG does.
fn png_size(bytes: &[u8]) -> Option<(u32, u32)> {
    // After the signature comes the header's chunk: its length, its name, then the two sizes.
    let chunk = bytes.strip_prefix(b"\x89PNG\r\n\x1a\n")?;
    if chunk.get(4..8)? != b"IHDR" {
        return None;
    }
    let number = |at: usize| {
        let bytes = chunk.get(at..at + 4)?.try_into().ok()?;
        Some(u32::from_be_bytes(bytes))
    };
    Some((number(8)?, number(12)?))
}

/// `text` as HTML holds it, in an element or between an attribute's quotes.
fn escaped(text: &str) -> String {
    let mut escaped = String::with_capacity(text.len());
    for character in text.chars() {
        match character {
            '&' => escaped.push_str("&amp;"),
            '<' => escaped.push_str("&lt;"),
            '>' => escaped.push_str("&gt;"),
            '"' => escaped.push_str("&quot;"),
            other => escaped.push(other),
        }
    }
    escaped
}

/// `html` with `with` in place of what runs from its first `start` to the `end` after it.
fn replaced(html: &str, start: &str, end: &str, with: &str) -> String {
    let Some((before, rest)) = html.split_once(start) else {
        return html.to_owned();
    };
    let Some((_, after)) = rest.split_once(end) else {
        return html.to_owned();
    };
    format!("{before}{with}{after}")
}

/// The first eight bytes of `hash`, in hexadecimal.
fn short_hex(hash: &[u8]) -> String {
    hash.iter().take(8).fold(String::new(), |mut hex, byte| {
        let _ = write!(hex, "{byte:02x}");
        hex
    })
}

/// The header, and the page's `meta`, that say which build of the interface the server has.
const INTERFACE: HeaderName = HeaderName::from_static("x-meka-studio-interface");

/// The header that says which start of the server answered.
const RUN: HeaderName = HeaderName::from_static("x-meka-studio-run");

/// Which start of the server this is: another each time.
#[derive(Clone)]
pub(crate) struct Run(HeaderValue);

impl Run {
    pub(crate) fn new() -> anyhow::Result<Self> {
        let id = uuid::Uuid::new_v4().simple().to_string();
        Ok(Self(HeaderValue::from_str(&id)?))
    }
}

/// Says on a response which start of the server answered, and which interface it has.
pub(crate) async fn identify(State(run): State<Run>, request: Request, next: Next) -> Response {
    let mut response = next.run(request).await;
    let headers = response.headers_mut();
    headers.insert(RUN, run.0);
    if let Some(id) = Web::get("index.html")
        .and_then(|index| HeaderValue::from_str(&interface_id(&index.metadata)).ok())
    {
        headers.insert(INTERFACE, id);
    }
    response
}

/// Which build of the interface `index`, its `index.html`, is of: the start of its SHA-256. The
/// index names the scripts and styles, whose names carry a hash of what they hold, the names of
/// those they load among it, so a change to any of them changes the index too. The same source
/// builds to the same index, and a debug build's changes with the files on disk.
fn interface_id(index: &Metadata) -> String {
    short_hex(&index.sha256_hash())
}

/// The page `html`, told that it is of the interface `id`.
fn stamped(html: &str, id: &str) -> String {
    html.replacen(
        "</head>",
        &format!("  <meta name=\"{INTERFACE}\" content=\"{id}\" />\n  </head>"),
        1,
    )
}

/// Whether the interface was built into this binary.
pub(crate) fn is_built() -> bool {
    Web::get("index.html").is_some()
}

/// Serves a file of the web interface. Routes live in the address's fragment, so anything else is
/// not found: a page left open from an earlier build reloads rather than reading the index as a
/// script.
pub(crate) async fn serve(State(brand): State<Brand>, uri: Uri, headers: HeaderMap) -> Response {
    let path = uri.path().trim_start_matches('/');
    if path == "api" || path.starts_with("api/") || path == "meka" || path.starts_with("meka/") {
        return ApiError::not_found(format!("there is no endpoint {}", uri.path())).into_response();
    }
    let file = if path.is_empty() { "index.html" } else { path };
    // The compressed copies are served in their originals' place, never asked for by name.
    if file.ends_with(".br") || file.ends_with(".gz") {
        return (StatusCode::NOT_FOUND, "No such file.").into_response();
    }
    if file == LOGO
        && let Some(logo) = &brand.0.logo
    {
        return logo.response(&headers);
    }
    let Some(original) = Web::get(file) else {
        if file == "index.html" {
            return (
                StatusCode::NOT_FOUND,
                "The web interface is not built into this Meka Studio. Run `npm ci && npm run build` in web/, then build Meka Studio again.",
            )
                .into_response();
        }
        return (StatusCode::NOT_FOUND, "No such file.").into_response();
    };
    if file == "index.html" {
        let html = String::from_utf8_lossy(&original.data);
        let page = stamped(&brand.page(&html), &interface_id(&original.metadata));
        return ([(header::CACHE_CONTROL, "no-cache")], Html(page)).into_response();
    }
    let mime = mime_guess::from_path(file).first_or_octet_stream();
    if file == MANIFEST {
        return (
            [
                (header::CONTENT_TYPE, mime.to_string()),
                (header::CACHE_CONTROL, "no-cache".to_owned()),
            ],
            brand.manifest(&original.data),
        )
            .into_response();
    }
    let accepts = headers
        .get(header::ACCEPT_ENCODING)
        .and_then(|value| value.to_str().ok())
        .unwrap_or_default();
    let accepts = |coding: &str| {
        accepts.split(',').any(|part| {
            let mut pieces = part.split(';');
            let name = pieces.next().unwrap_or_default().trim();
            let refused = pieces.any(|parameter| {
                parameter
                    .trim()
                    .strip_prefix("q=")
                    .is_some_and(|quality| quality.trim().parse::<f32>().is_ok_and(|q| q == 0.0))
            });
            name.eq_ignore_ascii_case(coding) && !refused
        })
    };
    let (content, encoding) = [("br", ".br"), ("gzip", ".gz")]
        .into_iter()
        .filter(|(coding, _)| accepts(coding))
        .find_map(|(coding, suffix)| {
            Web::get(&format!("{file}{suffix}")).map(|content| (content, Some(coding)))
        })
        .unwrap_or((original, None));
    let cache = if file.starts_with("assets/") {
        "public, max-age=31536000, immutable"
    } else {
        "no-cache"
    };
    let mut response = (
        [
            (header::CONTENT_TYPE, mime.to_string()),
            (header::CACHE_CONTROL, cache.to_owned()),
            (header::VARY, "Accept-Encoding".to_owned()),
        ],
        content.data.into_owned(),
    )
        .into_response();
    if let Some(encoding) = encoding {
        response
            .headers_mut()
            .insert(header::CONTENT_ENCODING, HeaderValue::from_static(encoding));
    }
    response
}

/// The start of a PNG `width` by `height`, which is as far as one is read here.
#[cfg(test)]
pub(crate) fn png(width: u32, height: u32) -> Vec<u8> {
    let mut png = b"\x89PNG\r\n\x1a\n\0\0\0\x0dIHDR".to_vec();
    png.extend(width.to_be_bytes());
    png.extend(height.to_be_bytes());
    png.extend([8, 6, 0, 0, 0]);
    png
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The page and the manifest as the repository has them, which the built ones follow.
    const PAGE: &str = include_str!("../../../web/index.html");
    const MANIFEST_BUILT: &[u8] = include_bytes!("../../../web/public/manifest.webmanifest");

    fn brand(title: &str, logo: Option<Logo>) -> Brand {
        Brand(Arc::new(BrandInner {
            title: title.to_owned(),
            logo,
        }))
    }

    /// The logo a file holding `png` makes, or why it makes none.
    fn logo(png: &[u8]) -> anyhow::Result<Logo> {
        let dir = tempfile::tempdir()?;
        let path = dir.path().join("logo.png");
        std::fs::write(&path, png)?;
        Logo::read(&path)
    }

    #[test]
    fn the_page_goes_out_under_its_title_and_logo() {
        assert_eq!(brand("Meka Studio", None).page(PAGE), PAGE);
        let titled = brand("Lab & <co> \"2\"", None).page(PAGE);
        assert!(
            titled.contains("<title>Lab &amp; &lt;co&gt; &quot;2&quot;</title>"),
            "{titled}"
        );
        assert!(
            titled.contains(
                "<meta name=\"apple-mobile-web-app-title\" content=\"Lab &amp; &lt;co&gt; \
                 &quot;2&quot;\" />"
            ),
            "{titled}"
        );
        assert!(!titled.contains("Meka Studio"), "{titled}");
        // Without a logo of its own, Meka's stays.
        assert!(titled.contains("meka.ico\""), "{titled}");
        assert!(titled.contains("apple-touch-icon.png\""), "{titled}");
        let drawn = brand("Lab", Some(logo(&png(512, 512)).unwrap())).page(PAGE);
        assert!(
            drawn.contains("<link rel=\"icon\" type=\"image/png\" href=\"/logo.png\" />"),
            "{drawn}"
        );
        assert!(
            drawn.contains("<link rel=\"apple-touch-icon\" href=\"/logo.png\" />"),
            "{drawn}"
        );
        assert!(!drawn.contains("meka.ico"), "{drawn}");
        assert!(!drawn.contains("apple-touch-icon.png"), "{drawn}");
        assert_eq!(drawn.lines().count(), PAGE.lines().count());
    }

    #[test]
    fn the_manifest_names_the_app_and_gives_its_logo_at_its_size() {
        let read = |manifest: Vec<u8>| serde_json::from_slice::<serde_json::Value>(&manifest);
        let built = read(MANIFEST_BUILT.to_vec()).unwrap();
        assert_eq!(
            read(brand("Meka Studio", None).manifest(MANIFEST_BUILT)).unwrap(),
            built
        );
        let own = read(brand("Lab", Some(logo(&png(640, 640)).unwrap())).manifest(MANIFEST_BUILT))
            .unwrap();
        assert_eq!(own["name"], "Lab");
        assert_eq!(own["short_name"], "Lab");
        assert_eq!(
            own["icons"],
            serde_json::json!([{"src": "logo.png", "sizes": "640x640", "type": "image/png"}])
        );
        for kept in ["id", "start_url", "scope", "display"] {
            assert_eq!(own[kept], built[kept], "{kept}");
        }
        let titled = read(brand("Lab", None).manifest(MANIFEST_BUILT)).unwrap();
        assert_eq!(titled["icons"], built["icons"]);
    }

    #[test]
    fn a_logo_is_a_square_png_large_enough_for_an_app_and_no_larger_than_taken() {
        let refused = |png: &[u8]| format!("{:#}", logo(png).err().unwrap());
        assert_eq!(logo(&png(192, 192)).unwrap().side, 192);
        assert!(refused(b"<svg xmlns=\"http://www.w3.org/2000/svg\"/>").contains("not a PNG"));
        assert!(refused(&png(512, 512)[..20]).contains("not a PNG"));
        let misnamed = [&png(512, 512)[..12], b"IDAT", &png(512, 512)[16..]].concat();
        assert!(refused(&misnamed).contains("not a PNG"));
        assert!(refused(&png(512, 256)).contains("512 by 256"));
        assert!(refused(&png(191, 191)).contains("192 pixels a side"));
        let mut large = png(512, 512);
        large.resize(MAX_LOGO_BYTES, 0);
        assert!(logo(&large).is_ok());
        large.push(0);
        assert!(refused(&large).contains("larger than 1024 KiB"));
    }

    #[test]
    fn a_logo_is_not_sent_again_to_a_browser_that_has_it() {
        let logo = logo(&png(512, 512)).unwrap();
        let first = logo.response(&HeaderMap::new());
        assert_eq!(first.status(), StatusCode::OK);
        assert_eq!(first.headers()[header::CONTENT_TYPE], "image/png");
        let tag = first.headers()[header::ETAG].clone();
        let mut held = HeaderMap::new();
        held.insert(header::IF_NONE_MATCH, tag.clone());
        let again = logo.response(&held);
        assert_eq!(again.status(), StatusCode::NOT_MODIFIED);
        assert_eq!(again.headers()[header::ETAG], tag);
        held.insert(
            header::IF_NONE_MATCH,
            HeaderValue::from_static("\"another\""),
        );
        assert_eq!(logo.response(&held).status(), StatusCode::OK);
    }

    #[test]
    fn the_logo_is_asked_for_by_the_name_it_is_served_under() {
        // Meka's own is the file of that name, drawn unless the config gives a logo.
        let own = include_bytes!("../../../web/public/logo.png");
        assert_eq!(png_size(own), Some((192, 192)));
        for (asking, text) in [
            (
                "the page",
                include_str!("../../../web/src/components/layout.tsx"),
            ),
            (
                "the worker",
                include_str!("../../../web/public/notifications.js"),
            ),
            (
                "the manifest",
                include_str!("../../../web/public/manifest.webmanifest"),
            ),
        ] {
            assert!(text.contains(LOGO), "{asking}");
        }
    }

    #[test]
    fn the_page_says_which_interface_it_is_of() {
        let html = "<html>\n  <head>\n    <title>x</title>\n  </head>\n  <body></head></body>";
        assert_eq!(
            stamped(html, "0123"),
            "<html>\n  <head>\n    <title>x</title>\n    <meta name=\"x-meka-studio-interface\" content=\"0123\" />\n  </head>\n  <body></head></body>",
        );
    }
}
