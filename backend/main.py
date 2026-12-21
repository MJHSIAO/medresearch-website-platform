from __future__ import annotations

import logging
import os
import secrets
import time
import sys
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, unquote, urlencode, urlsplit, urlunsplit

import httpx
from authlib.integrations.base_client.errors import OAuthError
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse, RedirectResponse, HTMLResponse
from fastapi.staticfiles import StaticFiles
from starlette.middleware.sessions import SessionMiddleware

from .auth import OIDCConfigurationError, OIDCManager
from .biobank_preview import preview_content
from .config import get_settings
from .permissions import resolved_role
from .portal import portal_html
from .store import Store
from .management import install, profile, MANAGERS, visible
from .version import APP_VERSION


LOGGER = logging.getLogger(__name__)
PROJECT_ROOT = Path(__file__).resolve().parent.parent
SESSION_TTL_SECONDS = 8 * 60 * 60


class InMemorySessionStore:
    """Minimal single-process store; replace before multi-worker production use."""

    def __init__(self) -> None:
        self._sessions: dict[str, dict[str, Any]] = {}

    def create(self, user: dict[str, Any], claims: dict[str, Any]) -> str:
        now = int(time.time())
        self._delete_expired(now)
        session_id = secrets.token_urlsafe(32)
        self._sessions[session_id] = {
            "user": user,
            "claims": claims,
            "expires_at": now + SESSION_TTL_SECONDS,
        }
        return session_id

    def get(self, session_id: str | None) -> dict[str, Any] | None:
        if not session_id:
            return None
        record = self._sessions.get(session_id)
        if not record:
            return None
        if record["expires_at"] <= int(time.time()):
            self._sessions.pop(session_id, None)
            return None
        return record

    def delete(self, session_id: str | None) -> None:
        if session_id:
            self._sessions.pop(session_id, None)

    def _delete_expired(self, now: int) -> None:
        expired = [key for key, value in self._sessions.items() if value["expires_at"] <= now]
        for key in expired:
            self._sessions.pop(key, None)


settings = get_settings()
BIOBANK_UI_PREVIEW = not settings.is_production and os.getenv("BIOBANK_UI_PREVIEW") == "1"
PUBLIC_HTML_FILES = frozenset(
    path.name for path in PROJECT_ROOT.glob("*.html")
    if path.name != "login.html"
) | ({"biobank-demo.html"} if BIOBANK_UI_PREVIEW else set())
oidc = OIDCManager(settings)
sessions = InMemorySessionStore()
app = FastAPI(title="醫學研究部網站 OAuth2 Backend", docs_url=None, redoc_url=None)
app.add_middleware(
    SessionMiddleware,
    secret_key=settings.session_secret,
    session_cookie="medresearch_session",
    max_age=SESSION_TTL_SECONDS,
    same_site="lax",
    https_only=settings.secure_cookie,
    path=settings.cookie_path,
)
store = Store(settings.data_directory, PROJECT_ROOT / 'data')
store.upgrade_resource_content()
store.upgrade_biobank_content()
store.upgrade_biobank_documents()
store.upgrade_biobank_intake()
store.upgrade_biobank_home_reference()
store.retire_demo_documents()
store.upgrade_department()
store.upgrade_member_profiles()
store.upgrade_profile_sections()
store.repair_confirmed_live_profile_sections()
install(app, sys.modules[__name__], store)


@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    # Mounts may mutate scope/root_path; capture the external route first.
    path = request.url.path
    root_path = request.scope.get("root_path", "").rstrip("/")
    if root_path and path.startswith(f"{root_path}/"):
        path = path[len(root_path):]
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers['X-Medresearch-Version'] = APP_VERSION
    if path.startswith(("/api/", "/auth/", "/internal", "/admin")) or path == "/login.html":
        response.headers["Cache-Control"] = "no-store"
    elif path.startswith(('/assets/', '/ai-center/')) or path == '/' or path.endswith('.html'):
        response.headers['Cache-Control'] = 'no-cache'
    return response


def safe_login_return(value: str | None) -> str:
    """Only return to an existing site page within the configured deployment."""
    fallback = f"{settings.app_base_url}/"
    if not isinstance(value, str) or len(value) > 2048:
        return fallback
    try:
        base = urlsplit(settings.app_base_url)
        target = urlsplit(value)
        decoded = unquote(target.path)
        if any(ord(c) < 32 or c == '\\' for c in unquote(value)):
            return fallback
        if target.scheme or target.netloc:
            if (target.scheme, target.netloc) != (base.scheme, base.netloc):
                return fallback
        prefix = base.path.rstrip('/')
        if not decoded.startswith(prefix + '/'):
            return fallback
        page = decoded[len(prefix) + 1:]
        allowed = page in {'', 'internal', 'admin'} or page in PUBLIC_HTML_FILES
        if page.startswith('ai-center/'):
            local = page.removeprefix('ai-center/') or 'index.html'
            allowed = local in {p.name for p in (PROJECT_ROOT / 'ai-center').glob('*.html')}
        if not allowed:
            return fallback
        return urlunsplit((base.scheme, base.netloc, target.path, target.query, target.fragment))
    except ValueError:
        return fallback


@app.get("/auth/login", include_in_schema=False)
async def auth_login(request: Request):
    try:
        response = await oidc.login(request)
        state = parse_qs(urlsplit(response.headers.get('location', '')).query).get('state', [''])[0]
        if state:
            # Bind return pages to verified OAuth state, not callback parameters.
            returns = request.session.get('login_returns', {})
            returns = dict(list(returns.items())[-3:])
            returns[state] = safe_login_return(request.query_params.get('next'))
            while len(returns) > 1 and sum(len(k) + len(v) for k, v in returns.items()) > 1800:
                returns.pop(next(iter(returns)))
            request.session['login_returns'] = returns
        return response
    except (httpx.HTTPError, OIDCConfigurationError) as error:
        reason = error.reason if isinstance(error, OIDCConfigurationError) else "unavailable"
        LOGGER.error("Unable to start OAuth2 login: %s reason=%s", type(error).__name__, reason)
        raise HTTPException(status_code=503, detail="目前無法連接院內登入服務，請稍後再試。") from error


@app.get("/auth/callback", include_in_schema=False)
async def auth_callback(request: Request):
    try:
        user, claims = await oidc.complete_login(request)
    except (OAuthError, httpx.HTTPError, OIDCConfigurationError) as error:
        # Log only known error codes; provider descriptions can contain secrets.
        known_errors = {
            "access_denied", "invalid_scope", "invalid_client", "invalid_grant",
            "invalid_request", "unauthorized_client", "unsupported_grant_type",
            "mismatching_state", "server_error", "temporarily_unavailable",
        }
        error_code = getattr(error, "error", None)
        category = error_code if isinstance(error_code, str) and error_code in known_errors else type(error).__name__
        reason = error.reason if isinstance(error, OIDCConfigurationError) else "see_category"
        LOGGER.warning("OAuth2 callback rejected: %s reason=%s", category, reason)
        # Password errors belong to the hospital's Account/Login screen.
        # A callback error is an integration failure, not a password error.
        raise HTTPException(status_code=400, detail="本站登入串接驗證失敗，請從院內人員登入重新開始。") from error

    destination = safe_login_return(request.session.get('login_returns', {}).get(request.query_params.get('state', '')))
    sessions.delete(request.session.get("session_id"))
    request.session.clear()
    request.session["session_id"] = sessions.create(user, claims)
    response = RedirectResponse(url=destination, status_code=303)
    # Non-sensitive UI hint only. Authorization always uses the HttpOnly session.
    response.set_cookie(
        "medresearch_auth",
        "1",
        max_age=SESSION_TTL_SECONDS,
        secure=settings.secure_cookie,
        httponly=False,
        samesite="lax",
        path=settings.cookie_path,
    )
    return response


@app.get("/api/me")
async def api_me(request: Request):
    record = sessions.get(request.session.get("session_id"))
    if not record:
        return JSONResponse({"authenticated": False})

    user = dict(record["user"])
    access = profile(record['claims'], settings, store.read())
    user['role'] = access['role']
    user['units'] = access['units']
    user["claims"] = (
        record["claims"]
        if settings.oidc_debug_claims and not settings.is_production
        else {}
    )
    return JSONResponse({"authenticated": True, "user": user})


@app.get("/auth/logout", include_in_schema=False)
async def auth_logout(request: Request):
    sessions.delete(request.session.get("session_id"))
    request.session.clear()
    # Provider logout can be added later when end_session_endpoint is advertised.
    response = RedirectResponse(url=f"{settings.app_base_url}/", status_code=303)
    response.delete_cookie(
        "medresearch_auth", path=settings.cookie_path,
        secure=settings.secure_cookie, samesite="lax",
    )
    return response


async def protected_portal(request: Request, admin: bool = False):
    record = sessions.get(request.session.get("session_id"))
    if not record:
        destination = f"{settings.app_base_url}/{'admin' if admin else 'internal'}"
        return RedirectResponse(f"{settings.app_base_url}/auth/login?{urlencode({'next': destination})}", status_code=303)
    role = profile(record['claims'], settings, store.read())['role']
    denied = admin and role not in MANAGERS
    if admin and not denied:
        return FileResponse(PROJECT_ROOT / 'backend' / 'admin.html', headers={'Cache-Control': 'no-store'})
    return HTMLResponse(portal_html(record, role, settings, admin, denied), status_code=403 if denied else 200)


@app.api_route("/internal", methods=["GET", "HEAD"], include_in_schema=False)
async def internal_portal(request: Request):
    return await protected_portal(request)


@app.api_route("/admin", methods=["GET", "HEAD"], include_in_schema=False)
async def admin_portal(request: Request):
    return await protected_portal(request, admin=True)


@app.api_route('/admin/', methods=['GET', 'HEAD'], include_in_schema=False)
async def canonical_admin():
    return RedirectResponse(url=f'{settings.app_base_url}/admin', status_code=308)


@app.get("/healthz", include_in_schema=False)
async def healthz():
    return {"status": "ok"}


@app.get('/api/version', include_in_schema=False)
async def application_version():
    return {'version': APP_VERSION, 'management': 'server_authorized'}


@app.get("/", include_in_schema=False)
async def website_home():
    return FileResponse(PROJECT_ROOT / "index.html")


@app.get("/login.html", include_in_schema=False)
async def legacy_login_page():
    # Old bookmarks/images may retain the removed local login page.
    # Always enter the hospital authorization flow through a fresh state.
    return RedirectResponse(url=f"{settings.app_base_url}/auth/login", status_code=303)


@app.get("/biobank-preview-data.json", include_in_schema=False)
async def biobank_preview_data():
    if not BIOBANK_UI_PREVIEW:
        raise HTTPException(status_code=404)
    unit = next((item for item in store.collection(store.read(), 'units')
                 if item['id'] == 'biobank' and item.get('status') == 'active' and visible(item, 'units')), None)
    if unit is None:
        raise HTTPException(status_code=404)
    return JSONResponse(preview_content(store.source, unit), headers={"Cache-Control": "no-store"})


@app.get("/{page_name}.html", include_in_schema=False)
async def website_page(page_name: str, request: Request):
    filename = f"{page_name}.html"
    if filename not in PUBLIC_HTML_FILES:
        raise HTTPException(status_code=404)
    if (page_name in {"unit", "unit-about"} and request.query_params.get("unit") == "biobank" and
            not (BIOBANK_UI_PREVIEW and request.query_params.get("preview") == "legacy")):
        # The browser preserves the original fragment when the redirect target has none.
        target = "./biobank-demo.html" if BIOBANK_UI_PREVIEW else "./biobank.html"
        if page_name == "unit-about":
            target += "?page=about"
        return RedirectResponse(url=target, status_code=307)
    if BIOBANK_UI_PREVIEW and page_name == "search" and request.query_params.get("preview") != "biobank":
        query = [(key, value) for key, value in request.query_params.multi_items() if key != "preview"]
        return RedirectResponse(url="./search.html?" + urlencode([*query, ("preview", "biobank")]), status_code=307)
    if page_name == "biobank-demo":
        return FileResponse(PROJECT_ROOT / "biobank.html", headers={"X-Robots-Tag": "noindex, nofollow"})
    return FileResponse(PROJECT_ROOT / filename)


# Mount only known public directories. Never mount PROJECT_ROOT: doing so could
# expose .env, .git, backend source, or other non-public files.
app.mount("/assets", StaticFiles(directory=PROJECT_ROOT / "assets"), name="assets")
# /data is served exclusively by the filtering API; never expose raw runtime/source JSON.
# Retire the browser-local role switcher from backend deployment.
@app.api_route("/admin-demo", methods=["GET", "HEAD"], include_in_schema=False)
@app.api_route("/admin-demo/{legacy_path:path}", methods=["GET", "HEAD"], include_in_schema=False)
async def legacy_admin(request: Request, legacy_path: str = ""):
    # Old bookmarks must update the address bar, not render under the retired URL.
    # Authentication and authorization remain enforced at the canonical route.
    return RedirectResponse(url=f'{settings.app_base_url}/admin', status_code=308)

app.mount("/ai-center", StaticFiles(directory=PROJECT_ROOT / "ai-center", html=True), name="ai-center")
