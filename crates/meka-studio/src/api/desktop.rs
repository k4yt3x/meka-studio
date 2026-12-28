//! The desktop app's settings and the Meka it runs, which only Meka Studio inside the app has.

use std::sync::Arc;

use axum::{
    Json,
    extract::{Path, Query, State},
    http::{StatusCode, header},
    response::{IntoResponse, Response},
};
use serde::Deserialize;
use utoipa::ToSchema;

use crate::{
    app::App,
    auth::Signed,
    desktop::{Desktop, DesktopSettings, DesktopState, Folder, Host, Notification, ZoomStep},
    error::{ApiError, ApiResult},
};

/// The desktop app this server runs in, or the refusal of a server that runs on its own.
fn desktop(app: &App) -> ApiResult<&Desktop> {
    app.desktop
        .as_ref()
        .ok_or_else(|| ApiError::disabled("Only the desktop app has these."))
}

/// What the desktop app this server runs in does for it; see [`desktop`].
fn host(app: &App) -> ApiResult<&Arc<dyn Host>> {
    Ok(&desktop(app)?.host)
}

/// The interface's address of the session the window had open last, or of a new conversation when
/// it has none: where the app's window opens.
const LAST_SESSION: &str = "/#/sessions/last";

/// The ticket the desktop app opens its window with.
#[derive(Debug, Deserialize)]
pub(crate) struct EnterQuery {
    pub(crate) ticket: String,
}

#[utoipa::path(
    get,
    path = "/api/desktop/enter",
    tag = "desktop",
    params(("ticket" = String, Query, description = "The ticket the app opened the window with")),
    responses(
        (status = 303, description = "Signed in, if the ticket was not used yet; on to the interface"),
        (status = 404, description = "Not the desktop app", body = crate::error::Problem)
    )
)]
pub(crate) async fn enter(
    State(app): State<App>,
    Query(query): Query<EnterQuery>,
) -> ApiResult<Response> {
    // A ticket used already goes on all the same: the window holds the sign-in it was for.
    Ok(match desktop(&app)?.redeem(&query.ticket) {
        Some(token) => (StatusCode::SEE_OTHER, [
            (header::LOCATION, LAST_SESSION.to_owned()),
            (header::SET_COOKIE, app.auth.session_cookie(&token)),
        ])
            .into_response(),
        None => (StatusCode::SEE_OTHER, [(header::LOCATION, LAST_SESSION)]).into_response(),
    })
}

#[utoipa::path(
    get,
    path = "/api/desktop",
    tag = "desktop",
    responses(
        (status = 200, body = DesktopState),
        (status = 404, description = "Not the desktop app", body = crate::error::Problem)
    )
)]
pub(crate) async fn state(
    State(app): State<App>,
    _signed: Signed,
) -> ApiResult<Json<DesktopState>> {
    Ok(Json(host(&app)?.state()))
}

#[utoipa::path(
    put,
    path = "/api/desktop/settings",
    tag = "desktop",
    request_body = DesktopSettings,
    responses(
        (status = 200, description = "Saved; how the app stands now", body = DesktopState),
        (status = 404, description = "Not the desktop app", body = crate::error::Problem)
    )
)]
pub(crate) async fn save_settings(
    State(app): State<App>,
    _signed: Signed,
    Json(settings): Json<DesktopSettings>,
) -> ApiResult<Json<DesktopState>> {
    let host = host(&app)?;
    host.save_settings(settings)?;
    Ok(Json(host.state()))
}

#[utoipa::path(
    post,
    path = "/api/desktop/meka/restart",
    tag = "desktop",
    responses(
        (status = 202, description = "Meka is stopping, to start again"),
        (status = 404, description = "Not the desktop app", body = crate::error::Problem)
    )
)]
pub(crate) async fn restart_meka(State(app): State<App>, _signed: Signed) -> ApiResult<StatusCode> {
    host(&app)?.restart_meka();
    Ok(StatusCode::ACCEPTED)
}

#[utoipa::path(
    post,
    path = "/api/desktop/folders/{folder}/open",
    tag = "desktop",
    params(("folder" = Folder, Path, description = "The folder to open")),
    responses(
        (status = 204, description = "The folder is open in the file manager"),
        (status = 404, description = "Not the desktop app", body = crate::error::Problem)
    )
)]
pub(crate) async fn open_folder(
    State(app): State<App>,
    _signed: Signed,
    Path(folder): Path<Folder>,
) -> ApiResult<StatusCode> {
    host(&app)?.open_folder(folder)?;
    Ok(StatusCode::NO_CONTENT)
}

#[utoipa::path(
    post,
    path = "/api/desktop/quit",
    tag = "desktop",
    responses(
        (status = 202, description = "The app quits, asking first while a turn runs"),
        (status = 404, description = "Not the desktop app", body = crate::error::Problem)
    )
)]
pub(crate) async fn quit(State(app): State<App>, _signed: Signed) -> ApiResult<StatusCode> {
    host(&app)?.quit();
    Ok(StatusCode::ACCEPTED)
}

/// How the window's zoom is to change.
#[derive(Debug, Deserialize, ToSchema)]
pub(crate) struct Zooming {
    pub(crate) step: ZoomStep,
}

#[utoipa::path(
    post,
    path = "/api/desktop/window/zoom",
    tag = "desktop",
    request_body = Zooming,
    responses(
        (status = 204, description = "The window is zoomed, and opens so from then on"),
        (status = 404, description = "Not the desktop app", body = crate::error::Problem)
    )
)]
pub(crate) async fn zoom(
    State(app): State<App>,
    _signed: Signed,
    Json(zooming): Json<Zooming>,
) -> ApiResult<StatusCode> {
    host(&app)?.zoom(zooming.step)?;
    Ok(StatusCode::NO_CONTENT)
}

#[utoipa::path(
    post,
    path = "/api/desktop/window/full-screen",
    tag = "desktop",
    responses(
        (status = 204, description = "The window is over the whole screen, or as it was before"),
        (status = 404, description = "Not the desktop app", body = crate::error::Problem)
    )
)]
pub(crate) async fn toggle_full_screen(
    State(app): State<App>,
    _signed: Signed,
) -> ApiResult<StatusCode> {
    host(&app)?.toggle_full_screen()?;
    Ok(StatusCode::NO_CONTENT)
}

#[utoipa::path(
    post,
    path = "/api/desktop/notifications/test",
    tag = "desktop",
    responses(
        (status = 204, description = "A test notification is shown"),
        (status = 404, description = "Not the desktop app", body = crate::error::Problem)
    )
)]
pub(crate) async fn test_notification(
    State(app): State<App>,
    _signed: Signed,
) -> ApiResult<StatusCode> {
    host(&app)?.notify(Notification {
        title: app.config.title.clone(),
        body: crate::push::PushKind::Test.words().to_owned(),
        session: None,
    });
    Ok(StatusCode::NO_CONTENT)
}
