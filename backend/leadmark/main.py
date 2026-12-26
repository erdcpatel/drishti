"""FastAPI application for Leadmark — Local Work Hub (Python 3.13)."""

from __future__ import annotations

import shutil
import threading
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from leadmark import __version__
from leadmark.config import load_config, update_config
from leadmark.services import store
from leadmark.services.git_service import (
    commit_if_due,
    get_git_log,
    get_pending_count,
    git_commit,
    is_git_available,
)

_STOP_EVENT = threading.Event()


def _git_backup_loop() -> None:
    while not _STOP_EVENT.wait(300):  # check every 5 minutes
        try:
            cfg = load_config()
            commit_if_due(cfg.data_dir, cfg.git_commit_interval_minutes)
        except Exception:
            pass


@asynccontextmanager
async def lifespan(_app: FastAPI):
    cfg = load_config()
    if cfg.demo_mode:
        store.ensure_workspace(cfg.data_dir)
        if not store.list_tasks(cfg.data_dir) and not store.list_people(cfg.data_dir):
            store.seed_sample_data(cfg.data_dir)
    _STOP_EVENT.clear()
    thread = threading.Thread(target=_git_backup_loop, daemon=True)
    thread.start()
    try:
        yield
    finally:
        _STOP_EVENT.set()


app = FastAPI(title="Leadmark — Local Work Hub", version=__version__, lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://localhost:5174",
        "http://localhost:5175",
        "http://127.0.0.1:5173",
        "http://127.0.0.1:5174",
        "http://127.0.0.1:5175",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ============================================================================
# REQUEST MODELS
# ============================================================================

class SettingsUpdate(BaseModel):
    dataDir: str | None = None
    jiraBaseUrl: str | None = None
    gitCommitIntervalMinutes: int | None = None


class GitCommitRequest(BaseModel):
    message: str = "Manual backup"


class TaskCreate(BaseModel):
    title: str = Field(min_length=1)
    assignee: str = "me"
    status: str = "todo"
    urgent: bool = False
    important: bool = True
    myDay: bool = False
    type: str = "management"
    dueDate: str = ""
    jiraId: str = ""
    source: str = "manual"
    details: str = ""


class TaskUpdate(BaseModel):
    title: str | None = None
    assignee: str | None = None
    status: str | None = None
    urgent: bool | None = None
    important: bool | None = None
    myDay: bool | None = None
    type: str | None = None
    dueDate: str | None = None
    jiraId: str | None = None
    details: str | None = None
    note: str | None = None


class TaskComment(BaseModel):
    comment: str = ""
    status: str | None = None


class TaskComplete(BaseModel):
    feedback: str = ""
    copyToReview: bool = False


class TaskReorder(BaseModel):
    quadrant: str
    taskIds: list[str]


class IdeaCreate(BaseModel):
    title: str = Field(min_length=1)
    proposedBy: str = "me"
    status: str = "proposed"
    category: str = "other"
    impact: str = "medium"
    source: str = "ideas-hub"
    problem: str = ""
    solution: str = ""


class IdeaUpdate(BaseModel):
    title: str | None = None
    proposedBy: str | None = None
    status: str | None = None
    category: str | None = None
    impact: str | None = None
    problem: str | None = None
    solution: str | None = None


class PersonCreate(BaseModel):
    name: str = Field(min_length=1)
    role: str = "Software Engineer"


class LeadCreate(BaseModel):
    name: str = Field(min_length=1)
    role: str = "Stakeholder / Lead"


class MeetingCreate(BaseModel):
    title: str = Field(min_length=1)
    cadence: str = "Weekly"


class LogSaveRequest(BaseModel):
    index: int | None = None
    entry: dict[str, Any]


class ListUpdate(BaseModel):
    items: list[str]


class ExpectationsUpdate(BaseModel):
    expectations: list[dict[str, Any]]


class SummaryBulletAdd(BaseModel):
    bucket: str
    text: str = Field(min_length=1)


class RitualsUpdate(BaseModel):
    rituals: list[dict[str, Any]]


# ============================================================================
# HEALTH, BOOTSTRAP & SETTINGS
# ============================================================================

def _current_data_dir() -> Path:
    cfg = load_config()
    store.ensure_workspace(cfg.data_dir)
    return cfg.data_dir


@app.get("/api/health")
def health() -> dict[str, Any]:
    cfg = load_config()
    store.ensure_workspace(cfg.data_dir)
    errors: list[str] = []
    store.list_tasks(cfg.data_dir, errors)
    store.list_people(cfg.data_dir, errors)
    store.list_leads(cfg.data_dir, errors)
    store.list_meetings(cfg.data_dir, errors)
    store.list_ideas(cfg.data_dir, errors)
    return {
        "ok": True,
        "demoMode": cfg.demo_mode,
        "dataDir": cfg.data_dir_raw,
        "resolvedDataDir": str(cfg.data_dir),
        "jiraBaseUrl": cfg.jira_base_url,
        "gitAvailable": is_git_available(),
        "gitInitialized": (cfg.data_dir / ".git").exists(),
        "parseErrors": errors,
    }


@app.get("/api/bootstrap")
def bootstrap() -> dict[str, Any]:
    cfg = load_config()
    data_dir = cfg.data_dir
    store.ensure_workspace(data_dir)
    errors: list[str] = []
    return {
        "today": store.today_iso(),
        "demoMode": cfg.demo_mode,
        "settings": {
            "dataDir": cfg.data_dir_raw,
            "resolvedDataDir": str(data_dir),
            "jiraBaseUrl": cfg.jira_base_url,
            "gitAvailable": is_git_available(),
            "gitCommitIntervalMinutes": cfg.git_commit_interval_minutes,
            "gitPendingChanges": get_pending_count(data_dir),
            "demoMode": cfg.demo_mode,
        },
        "tasks": store.list_tasks(data_dir, errors),
        "ideas": store.list_ideas(data_dir, errors),
        "people": store.list_people(data_dir, errors),
        "leads": store.list_leads(data_dir, errors),
        "meetings": store.list_meetings(data_dir, errors),
        "rituals": store.load_rituals(data_dir),
        "archiveBatches": store.list_archive_batches(data_dir),
        "gitLog": get_git_log(data_dir),
        "parseErrors": errors,
    }


@app.put("/api/settings")
def put_settings(body: SettingsUpdate) -> dict[str, Any]:
    cfg = update_config(
        data_dir=body.dataDir,
        jira_base_url=body.jiraBaseUrl,
        git_commit_interval_minutes=body.gitCommitIntervalMinutes,
    )
    store.ensure_workspace(cfg.data_dir)
    return {
        "dataDir": cfg.data_dir_raw,
        "resolvedDataDir": str(cfg.data_dir),
        "jiraBaseUrl": cfg.jira_base_url,
        "gitCommitIntervalMinutes": cfg.git_commit_interval_minutes,
    }


@app.post("/api/settings/seed")
def seed_data() -> dict[str, Any]:
    data_dir = _current_data_dir()
    result = store.seed_sample_data(data_dir)
    return {**result, "gitLog": get_git_log(data_dir)}


@app.post("/api/settings/cleanup")
def cleanup_sample() -> dict[str, Any]:
    data_dir = _current_data_dir()
    result = store.cleanup_sample_to_archive(data_dir)
    return {
        **result,
        "archiveBatches": store.list_archive_batches(data_dir),
        "gitLog": get_git_log(data_dir),
    }


@app.post("/api/demo/reset")
def reset_demo() -> dict[str, Any]:
    cfg = load_config()
    if not cfg.demo_mode:
        raise HTTPException(
            status_code=400,
            detail="Demo reset is only available when running in demo mode (`leadmark --demo`).",
        )
    if cfg.data_dir.exists():
        shutil.rmtree(cfg.data_dir)
    store.ensure_workspace(cfg.data_dir)
    result = store.seed_sample_data(cfg.data_dir)
    return {"ok": True, **result}


@app.get("/api/git/log")
def git_log(limit: int = Query(default=20, ge=1, le=100)) -> list[dict[str, str]]:
    return get_git_log(_current_data_dir(), limit=limit)


@app.get("/api/git/status")
def git_status() -> dict[str, Any]:
    cfg = load_config()
    store.ensure_workspace(cfg.data_dir)
    return {
        "gitAvailable": is_git_available(),
        "pendingChanges": get_pending_count(cfg.data_dir),
        "intervalMinutes": cfg.git_commit_interval_minutes,
    }


@app.post("/api/git/commit")
def git_commit_now(body: GitCommitRequest | None = None) -> dict[str, Any]:
    data_dir = _current_data_dir()
    msg = (body.message if body and body.message.strip() else "Manual backup").strip()
    committed = git_commit(data_dir, msg, force=True)
    return {
        "committed": committed,
        "pendingChanges": get_pending_count(data_dir),
        "gitLog": get_git_log(data_dir),
    }


@app.get("/api/search")
def search(q: str = Query(default="")) -> list[dict[str, str]]:
    return store.global_search(_current_data_dir(), q)


@app.get("/api/tags")
def get_tags(tag: str = Query(default="")) -> list[dict[str, str]]:
    return store.query_tags(_current_data_dir(), tag or None)


@app.get("/api/backlinks/{kind}/{slug}")
def get_backlinks(kind: str, slug: str) -> list[dict[str, str]]:
    try:
        return store.get_backlinks(_current_data_dir(), kind, slug)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


# ============================================================================
# TASKS
# ============================================================================

@app.get("/api/tasks")
def get_tasks() -> list[dict[str, Any]]:
    return store.list_tasks(_current_data_dir())


@app.post("/api/tasks")
def post_task(body: TaskCreate) -> dict[str, Any]:
    return store.create_task(_current_data_dir(), body.model_dump())


@app.post("/api/tasks/reorder")
def post_tasks_reorder(body: TaskReorder) -> list[dict[str, Any]]:
    try:
        return store.reorder_tasks(_current_data_dir(), body.quadrant, body.taskIds)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.patch("/api/tasks/{task_id}")
def patch_task(task_id: str, body: TaskUpdate) -> dict[str, Any]:
    try:
        return store.update_task(_current_data_dir(), task_id, body.model_dump(exclude_unset=True))
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.post("/api/tasks/{task_id}/comments")
def post_task_comment(task_id: str, body: TaskComment) -> dict[str, Any]:
    try:
        return store.add_task_comment(_current_data_dir(), task_id, body.comment, body.status)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.post("/api/tasks/{task_id}/complete")
def post_task_complete(task_id: str, body: TaskComplete) -> dict[str, Any]:
    try:
        return store.complete_task(_current_data_dir(), task_id, body.feedback, body.copyToReview)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


# ============================================================================
# IDEAS
# ============================================================================

@app.get("/api/ideas")
def get_ideas() -> list[dict[str, Any]]:
    return store.list_ideas(_current_data_dir())


@app.post("/api/ideas")
def post_idea(body: IdeaCreate) -> dict[str, Any]:
    return store.create_idea(_current_data_dir(), body.model_dump())


@app.patch("/api/ideas/{idea_id}")
def patch_idea(idea_id: str, body: IdeaUpdate) -> dict[str, Any]:
    try:
        return store.update_idea(_current_data_dir(), idea_id, body.model_dump(exclude_unset=True))
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.post("/api/ideas/{idea_id}/promote")
def post_idea_promote(idea_id: str) -> dict[str, Any]:
    try:
        idea, task = store.promote_idea_to_task(_current_data_dir(), idea_id)
        return {"idea": idea, "task": task}
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.post("/api/ideas/{idea_id}/credit")
def post_idea_credit(idea_id: str) -> dict[str, Any]:
    try:
        return store.credit_idea_proposer(_current_data_dir(), idea_id)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


# ============================================================================
# PEOPLE
# ============================================================================

@app.get("/api/people")
def get_people() -> list[dict[str, Any]]:
    return store.list_people(_current_data_dir())


@app.post("/api/people")
def post_person(body: PersonCreate) -> dict[str, Any]:
    return store.create_person(_current_data_dir(), body.name, body.role)


@app.post("/api/people/{slug}/logs")
def post_person_log(slug: str, body: LogSaveRequest) -> dict[str, Any]:
    try:
        return store.save_person_log(_current_data_dir(), slug, body.index, body.entry)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.put("/api/people/{slug}/parking-lot")
def put_person_parking_lot(slug: str, body: ListUpdate) -> dict[str, Any]:
    try:
        return store.update_person_parking_lot(_current_data_dir(), slug, body.items)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.post("/api/people/{slug}/summary")
def post_person_summary(slug: str, body: SummaryBulletAdd) -> dict[str, Any]:
    try:
        return store.add_summary_bullet(_current_data_dir(), slug, body.bucket, body.text)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.delete("/api/people/{slug}/summary/{bucket}/{index}")
def delete_person_summary(slug: str, bucket: str, index: int) -> dict[str, Any]:
    try:
        return store.remove_summary_bullet(_current_data_dir(), slug, bucket, index)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.get("/api/people/{slug}/ai-bundle")
def get_person_ai_bundle(slug: str) -> dict[str, str]:
    try:
        return {"bundle": store.get_ai_bundle(_current_data_dir(), slug)}
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


# ============================================================================
# LEADS
# ============================================================================

@app.get("/api/leads")
def get_leads() -> list[dict[str, Any]]:
    return store.list_leads(_current_data_dir())


@app.post("/api/leads")
def post_lead(body: LeadCreate) -> dict[str, Any]:
    return store.create_lead(_current_data_dir(), body.name, body.role)


@app.post("/api/leads/{slug}/logs")
def post_lead_log(slug: str, body: LogSaveRequest) -> dict[str, Any]:
    try:
        return store.save_lead_log(_current_data_dir(), slug, body.index, body.entry)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.put("/api/leads/{slug}/expectations")
def put_lead_expectations(slug: str, body: ExpectationsUpdate) -> dict[str, Any]:
    try:
        return store.update_lead_expectations(_current_data_dir(), slug, body.expectations)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.put("/api/leads/{slug}/parking-lot")
def put_lead_parking_lot(slug: str, body: ListUpdate) -> dict[str, Any]:
    try:
        return store.update_lead_parking_lot(_current_data_dir(), slug, body.items)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


# ============================================================================
# MEETINGS
# ============================================================================

@app.get("/api/meetings")
def get_meetings() -> list[dict[str, Any]]:
    return store.list_meetings(_current_data_dir())


@app.post("/api/meetings")
def post_meeting(body: MeetingCreate) -> dict[str, Any]:
    return store.create_meeting(_current_data_dir(), body.title, body.cadence)


@app.post("/api/meetings/{slug}/logs")
def post_meeting_log(slug: str, body: LogSaveRequest) -> dict[str, Any]:
    try:
        return store.save_meeting_log(_current_data_dir(), slug, body.index, body.entry)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.put("/api/meetings/{slug}/parking-lot")
def put_meeting_parking_lot(slug: str, body: ListUpdate) -> dict[str, Any]:
    try:
        return store.update_meeting_parking_lot(_current_data_dir(), slug, body.items)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.post("/api/meetings/{slug}/logs/{log_index}/actions/{action_index}/create-task")
def post_meeting_action_create_task(slug: str, log_index: int, action_index: int) -> dict[str, Any]:
    try:
        meeting, task = store.create_task_from_meeting_action(
            _current_data_dir(), slug, log_index, action_index
        )
        return {"meeting": meeting, "task": task}
    except (FileNotFoundError, IndexError) as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


# ============================================================================
# RITUALS
# ============================================================================

@app.get("/api/rituals")
def get_rituals() -> list[dict[str, Any]]:
    return store.load_rituals(_current_data_dir())


@app.put("/api/rituals")
def put_rituals(body: RitualsUpdate) -> list[dict[str, Any]]:
    return store.save_rituals(_current_data_dir(), body.rituals)


# ============================================================================
# PRODUCTION STATIC SERVING (bundled leadmark/static/ first, then frontend/dist/)
# ============================================================================

_BUNDLED_STATIC = Path(__file__).resolve().parent / "static"
_DEV_DIST = Path(__file__).resolve().parents[2] / "frontend" / "dist"
FRONTEND_DIST = _BUNDLED_STATIC if (_BUNDLED_STATIC / "index.html").exists() else _DEV_DIST
if (FRONTEND_DIST / "assets").exists():
    app.mount("/assets", StaticFiles(directory=str(FRONTEND_DIST / "assets")), name="assets")


@app.get("/{full_path:path}")
def serve_spa(full_path: str):
    if full_path.startswith("api/"):
        raise HTTPException(status_code=404, detail="API endpoint not found")
    candidate = FRONTEND_DIST / full_path
    if full_path and candidate.exists() and candidate.is_file():
        return FileResponse(str(candidate))
    index_file = FRONTEND_DIST / "index.html"
    if index_file.exists():
        return FileResponse(str(index_file))
    return {"message": "Leadmark backend running. Build frontend with: cd frontend && npm run build"}
