"""Markdown + YAML storage layer aligned 1-to-1 with AGENT.md schemas."""

from __future__ import annotations

import json
import re
import shutil
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Any

from leadmark.services.file_io import atomic_write, read_markdown, slugify, write_markdown
from leadmark.services.git_service import ensure_git_repo, git_commit
from leadmark.services.templates import AGENT_MD_CONTENT, MIDYEAR_REVIEW_PROMPT

DATE_RE = re.compile(r"^###\s+(\d{4}-\d{2}-\d{2})\s*$")
BULLET_RE = re.compile(r"^-\s+(.*)$")
EXP_RE = re.compile(r"^-\s+\[([ xX])\]\s+(.*?)(?:\s+\(Target:\s*([^)]+)\))?\s*$")
ACTION_ID_RE = re.compile(r"^(T-\d+)\s*:\s*(.+?)(?:\s+@([\w-]+))?\s*$", re.IGNORECASE)


def today_iso() -> str:
    return date.today().isoformat()


def _archive_timestamp() -> str:
    return datetime.now().strftime("%Y-%m-%d-%H%M%S")


def _initials(name: str, fallback: str = "TM") -> str:
    parts = [p[0].upper() for p in name.split() if p]
    return "".join(parts[:2]) or fallback


def _split_h2_sections(body: str) -> dict[str, str]:
    """Split Markdown body by '## Heading' preserving raw text under each heading."""
    sections: dict[str, str] = {}
    current: str | None = None
    buf: list[str] = []
    for line in body.splitlines():
        if line.startswith("## "):
            if current is not None:
                sections[current] = "\n".join(buf).strip()
            current = line[3:].strip()
            buf = []
        else:
            if current is not None:
                buf.append(line)
    if current is not None:
        sections[current] = "\n".join(buf).strip()
    return sections


def _parse_bullets(text: str) -> list[str]:
    items: list[str] = []
    for line in text.splitlines():
        m = BULLET_RE.match(line.strip())
        if m:
            val = m.group(1).strip()
            if val:
                items.append(val)
    return items


def _clean_comment_placeholder(text: str) -> str:
    cleaned = re.sub(r"<!--.*?-->", "", text, flags=re.DOTALL).strip()
    return cleaned


def _split_dated_logs(text: str) -> list[tuple[str, str]]:
    """Return list of (YYYY-MM-DD, block_text) newest-first."""
    entries: list[tuple[str, str]] = []
    current_date: str | None = None
    buf: list[str] = []
    for line in text.splitlines():
        m = DATE_RE.match(line.strip())
        if m:
            if current_date is not None:
                entries.append((current_date, "\n".join(buf).strip()))
            current_date = m.group(1)
            buf = []
        elif current_date is not None:
            buf.append(line)
    if current_date is not None:
        entries.append((current_date, "\n".join(buf).strip()))
    entries.sort(key=lambda pair: pair[0], reverse=True)
    return entries


def _parse_labeled_fields(block: str) -> tuple[dict[str, str], list[str]]:
    """Parse '* **Label:** value' (multiline friendly) and '* **Action Items:**' bullets."""
    fields: dict[str, str] = {}
    actions: list[str] = []
    current_key: str | None = None
    in_actions = False

    for raw in block.splitlines():
        stripped = raw.strip()
        m_field = re.match(r"^\*\s+\*\*([^*]+?):\*\*\s*(.*)$", stripped)
        if m_field:
            current_key = m_field.group(1).strip().lower()
            rest = m_field.group(2).strip()
            in_actions = current_key == "action items"
            if in_actions:
                if rest:
                    actions.append(rest)
            else:
                fields[current_key] = rest
            continue

        if in_actions:
            m_act = re.match(r"^[-*]\s+(.*)$", stripped)
            if m_act and m_act.group(1).strip():
                actions.append(m_act.group(1).strip())
        elif current_key is not None:
            # Strip the 2-space indent written by _format_multiline_field so repeated saves never drift.
            dedented = raw[2:] if raw.startswith("  ") else raw
            prev = fields.get(current_key, "")
            fields[current_key] = f"{prev}\n{dedented}".strip() if prev else stripped

    return fields, actions


def _format_multiline_field(label: str, value: str) -> str:
    clean = (value or "").strip()
    if not clean:
        return f"* **{label}:**"
    lines = clean.splitlines()
    if len(lines) == 1:
        return f"* **{label}:** {lines[0]}"
    indented = "\n".join(f"  {ln}" if ln.strip() else "" for ln in lines)
    return f"* **{label}:**\n{indented}"


def ensure_workspace(data_dir: Path) -> None:
    """Create canonical directory structure, AGENT.md, prompt template, and .git."""
    for rel in (
        "people",
        "leads",
        "meetings",
        "ideas",
        "tasks/active",
        "tasks/done",
        "archive",
        "prompts",
    ):
        (data_dir / rel).mkdir(parents=True, exist_ok=True)

    agent_path = data_dir / "AGENT.md"
    if not agent_path.exists():
        atomic_write(agent_path, AGENT_MD_CONTENT)

    prompt_path = data_dir / "prompts" / "midyear-review.md"
    if not prompt_path.exists():
        atomic_write(prompt_path, MIDYEAR_REVIEW_PROMPT)

    ensure_git_repo(data_dir)


# ============================================================================
# TASKS
# ============================================================================

def _find_task_file(data_dir: Path, task_id: str) -> Path | None:
    target = task_id.upper()
    for folder in (data_dir / "tasks" / "active", data_dir / "tasks" / "done"):
        if not folder.exists():
            continue
        for path in sorted(folder.glob("*.md")):
            if path.name.upper().startswith(f"{target}-") or path.stem.upper() == target:
                return path
    return None


def _next_task_id(data_dir: Path) -> str:
    highest = 0
    for folder in (data_dir / "tasks" / "active", data_dir / "tasks" / "done"):
        if not folder.exists():
            continue
        for path in folder.glob("*.md"):
            m = re.match(r"^T-(\d+)", path.stem, re.IGNORECASE)
            if m:
                highest = max(highest, int(m.group(1)))
    return f"T-{highest + 1:03d}"


def _serialize_task(task: dict[str, Any]) -> tuple[dict[str, Any], str]:
    meta: dict[str, Any] = {
        "id": task["id"],
        "title": task["title"],
        "assignee": task.get("assignee") or "me",
        "status": task.get("status") or "todo",
        "urgent": bool(task.get("urgent", False)),
        "important": bool(task.get("important", True)),
        "my_day": bool(task.get("my_day", False)),
        "type": task.get("type") or "management",
        "due_date": task.get("due_date") or None,
        "jira_id": task.get("jira_id") or None,
        "source": task.get("source") or "",
        "created": task.get("created") or today_iso(),
        "updated": today_iso(),
        "completed": task.get("completed") or None,
    }
    raw_rank = task.get("rank")
    if isinstance(raw_rank, int) and raw_rank > 0:
        meta["rank"] = raw_rank
    if task.get("sample"):
        meta["sample"] = True

    details = (task.get("details") or "").strip()
    feedback = (task.get("completion_feedback") or "").strip()
    history_lines = [f"- {h}" for h in task.get("history", []) if h.strip()]

    body = "\n".join(
        [
            "## Details & Notes",
            details,
            "",
            "## Completion Feedback",
            feedback or "<!-- Filled when marking status: done -->",
            "",
            "## Update History",
            "\n".join(history_lines) if history_lines else f"- {today_iso()}: Created.",
        ]
    )
    return meta, body


def _parse_rank(value: Any) -> int:
    try:
        parsed = int(value)
        return parsed if parsed > 0 else 0
    except (TypeError, ValueError):
        return 0


def _deserialize_task(path: Path) -> dict[str, Any]:
    meta, body = read_markdown(path)
    sections = _split_h2_sections(body)
    task_id = str(meta.get("id") or path.stem.split("-", 2)[0]).upper()
    return {
        "id": task_id,
        "title": str(meta.get("title") or path.stem),
        "assignee": str(meta.get("assignee") or "me"),
        "status": str(meta.get("status") or ("done" if path.parent.name == "done" else "todo")),
        "urgent": bool(meta.get("urgent", False)),
        "important": bool(meta.get("important", False)),
        "myDay": bool(meta.get("my_day", False)),
        "rank": _parse_rank(meta.get("rank")),
        "type": str(meta.get("type") or "management"),
        "dueDate": str(meta.get("due_date") or ""),
        "jiraId": str(meta.get("jira_id") or ""),
        "source": str(meta.get("source") or ""),
        "created": str(meta.get("created") or ""),
        "updated": str(meta.get("updated") or ""),
        "completed": str(meta.get("completed") or ""),
        "details": _clean_comment_placeholder(sections.get("Details & Notes", "")),
        "completionFeedback": _clean_comment_placeholder(sections.get("Completion Feedback", "")),
        "history": _parse_bullets(sections.get("Update History", "")),
        "sample": bool(meta.get("sample", False)),
    }


def list_tasks(data_dir: Path, errors: list[str] | None = None) -> list[dict[str, Any]]:
    ensure_workspace(data_dir)
    tasks: list[dict[str, Any]] = []
    for folder in (data_dir / "tasks" / "active", data_dir / "tasks" / "done"):
        for path in sorted(folder.glob("*.md")):
            try:
                tasks.append(_deserialize_task(path))
            except Exception as exc:
                if errors is not None:
                    errors.append(f"{path.relative_to(data_dir)}: {exc}")
    tasks.sort(key=lambda t: t["id"], reverse=True)
    return tasks


def create_task(data_dir: Path, payload: dict[str, Any]) -> dict[str, Any]:
    ensure_workspace(data_dir)
    task_id = _next_task_id(data_dir)
    title = payload["title"].strip()
    assignee = (payload.get("assignee") or "me").strip()
    task_obj: dict[str, Any] = {
        "id": task_id,
        "title": title,
        "assignee": assignee,
        "status": payload.get("status") or "todo",
        "urgent": bool(payload.get("urgent", False)),
        "important": bool(payload.get("important", True)),
        "my_day": bool(payload.get("myDay", False)),
        "type": payload.get("type") or "management",
        "due_date": payload.get("dueDate") or None,
        "jira_id": (payload.get("jiraId") or "").strip().upper() or None,
        "source": payload.get("source") or "manual",
        "created": today_iso(),
        "completed": None,
        "details": payload.get("details") or "",
        "completion_feedback": "",
        "history": [f"{today_iso()}: Created and assigned to `{assignee}`."],
        "sample": bool(payload.get("sample", False)),
    }
    meta, body = _serialize_task(task_obj)
    path = data_dir / "tasks" / "active" / f"{task_id}-{slugify(title, 'task')}.md"
    write_markdown(path, meta, body)
    git_commit(data_dir, f"Create {task_id}: {title[:48]}")
    return _deserialize_task(path)


def update_task(data_dir: Path, task_id: str, payload: dict[str, Any]) -> dict[str, Any]:
    path = _find_task_file(data_dir, task_id)
    if not path:
        raise FileNotFoundError(f"Task {task_id} not found")
    current = _deserialize_task(path)
    changes: list[str] = []

    field_map = {
        "title": "title",
        "assignee": "assignee",
        "status": "status",
        "urgent": "urgent",
        "important": "important",
        "myDay": "myDay",
        "type": "type",
        "dueDate": "dueDate",
        "jiraId": "jiraId",
        "details": "details",
    }
    for api_key, local_key in field_map.items():
        if api_key in payload and payload[api_key] is not None:
            new_val = payload[api_key]
            if api_key == "jiraId":
                new_val = str(new_val).strip().upper()
            if current.get(local_key) != new_val:
                if api_key in ("status", "assignee", "urgent", "important", "myDay", "jiraId"):
                    changes.append(f"{api_key} -> {new_val}")
                current[local_key] = new_val

    note = (payload.get("note") or "").strip()
    if note:
        changes.append(note)

    if changes:
        current["history"] = [f"{today_iso()}: {' | '.join(changes)}", *current["history"]]
    else:
        current["history"] = [f"{today_iso()}: Updated task details.", *current["history"]]

    meta, body = _serialize_task(
        {
            **current,
            "my_day": current["myDay"],
            "due_date": current["dueDate"] or None,
            "jira_id": current["jiraId"] or None,
            "completion_feedback": current["completionFeedback"],
        }
    )

    target_dir = data_dir / "tasks" / ("done" if current["status"] == "done" else "active")
    target_path = target_dir / path.name
    write_markdown(target_path, meta, body)
    if target_path != path and path.exists():
        path.unlink()

    git_commit(data_dir, f"Update {current['id']}: {', '.join(changes)[:48] or 'details'}")
    return _deserialize_task(target_path)


def add_task_comment(data_dir: Path, task_id: str, comment: str, status: str | None = None) -> dict[str, Any]:
    path = _find_task_file(data_dir, task_id)
    if not path:
        raise FileNotFoundError(f"Task {task_id} not found")
    current = _deserialize_task(path)

    parts: list[str] = []
    if status and status != current["status"]:
        current["status"] = status
        parts.append(f"[{status.replace('_', ' ').upper()}]")
    clean = comment.strip()
    if clean:
        parts.append(clean)
    if not parts:
        return current

    current["history"] = [f"{today_iso()}: {' '.join(parts)}", *current["history"]]
    meta, body = _serialize_task(
        {
            **current,
            "my_day": current["myDay"],
            "due_date": current["dueDate"] or None,
            "jira_id": current["jiraId"] or None,
            "completion_feedback": current["completionFeedback"],
        }
    )
    target_dir = data_dir / "tasks" / ("done" if current["status"] == "done" else "active")
    target_path = target_dir / path.name
    write_markdown(target_path, meta, body)
    if target_path != path and path.exists():
        path.unlink()

    git_commit(data_dir, f"Comment {current['id']}: {' '.join(parts)[:48]}")
    return _deserialize_task(target_path)


def complete_task(
    data_dir: Path,
    task_id: str,
    feedback: str,
    copy_to_review: bool,
) -> dict[str, Any]:
    path = _find_task_file(data_dir, task_id)
    if not path:
        raise FileNotFoundError(f"Task {task_id} not found")
    current = _deserialize_task(path)
    clean_fb = feedback.strip()

    current["status"] = "done"
    current["myDay"] = False
    current["completed"] = today_iso()
    current["completionFeedback"] = clean_fb
    current["history"] = [f"{today_iso()}: Status -> done | Moved to tasks/done/", *current["history"]]

    meta, body = _serialize_task(
        {
            **current,
            "my_day": False,
            "due_date": current["dueDate"] or None,
            "jira_id": current["jiraId"] or None,
            "completion_feedback": clean_fb,
        }
    )
    dest = data_dir / "tasks" / "done" / path.name
    write_markdown(dest, meta, body)
    if dest != path and path.exists():
        path.unlink()

    if copy_to_review and current["assignee"] != "me" and clean_fb:
        person_path = data_dir / "people" / f"{current['assignee']}.md"
        if person_path.exists():
            add_summary_bullet(
                data_dir,
                current["assignee"],
                "impact",
                f"({current['id']}) {clean_fb}",
                commit=False,
            )

    git_commit(data_dir, f"Complete {current['id']}: moved to done")
    return _deserialize_task(dest)


_QUADRANT_FLAGS: dict[str, tuple[bool, bool]] = {
    "Q1": (True, True),
    "Q2": (False, True),
    "Q3": (True, False),
    "Q4": (False, False),
}


def reorder_tasks(data_dir: Path, quadrant: str, task_ids: list[str]) -> list[dict[str, Any]]:
    """Reorder tasks within a quadrant (and move cross-quadrant if dropped from another).

    Backward compatible: only writes files whose rank or quadrant actually changed.
    Pure rank changes are silent (no noisy ## Update History spam).
    """
    ensure_workspace(data_dir)
    q = quadrant.upper()
    if q not in _QUADRANT_FLAGS:
        raise ValueError(f"Invalid quadrant '{quadrant}'. Expected Q1, Q2, Q3, or Q4.")
    urgent, important = _QUADRANT_FLAGS[q]

    seen: set[str] = set()
    changed_any = False

    for position, raw_id in enumerate(task_ids, start=1):
        task_id = str(raw_id).strip().upper()
        if not task_id or task_id in seen:
            continue
        seen.add(task_id)

        path = _find_task_file(data_dir, task_id)
        if not path:
            continue
        current = _deserialize_task(path)
        quadrant_changed = current["urgent"] != urgent or current["important"] != important
        rank_changed = current.get("rank", 0) != position

        if not quadrant_changed and not rank_changed:
            continue

        current["urgent"] = urgent
        current["important"] = important
        current["rank"] = position
        if quadrant_changed:
            current["history"] = [f"{today_iso()}: Moved to {q} (urgent={urgent}, important={important})", *current["history"]]

        meta, body = _serialize_task(
            {
                **current,
                "my_day": current["myDay"],
                "due_date": current["dueDate"] or None,
                "jira_id": current["jiraId"] or None,
                "completion_feedback": current["completionFeedback"],
            }
        )
        write_markdown(path, meta, body)
        changed_any = True

    if changed_any:
        git_commit(data_dir, f"Reorder tasks in {q}")
    return list_tasks(data_dir)


# ============================================================================
# PEOPLE (DIRECT REPORTS)
# ============================================================================

def _parse_summary_buckets(text: str) -> dict[str, list[str]]:
    buckets: dict[str, list[str]] = {"impact": [], "coaching": [], "concerns": []}
    for bullet in _parse_bullets(text):
        upper = bullet.upper()
        if "[COACHING]" in upper:
            buckets["coaching"].append(bullet)
        elif "[CONCERN]" in upper:
            buckets["concerns"].append(bullet)
        else:
            buckets["impact"].append(bullet)
    return buckets


def _serialize_person(person: dict[str, Any]) -> tuple[dict[str, Any], str]:
    meta: dict[str, Any] = {
        "name": person["name"],
        "role": person.get("role") or "Software Engineer",
        "type": "direct_report",
        "last_met": person.get("lastMet") or today_iso(),
        "status": person.get("status") or "active",
    }
    if person.get("sample"):
        meta["sample"] = True

    summary_lines = [
        *[f"- {b}" for b in person["summary"]["impact"]],
        *[f"- {b}" for b in person["summary"]["coaching"]],
        *[f"- {b}" for b in person["summary"]["concerns"]],
    ]
    parking_lines = [f"- {p}" for p in person.get("parkingLot", [])]

    log_blocks: list[str] = []
    for log in sorted(person.get("logs", []), key=lambda x: x["date"], reverse=True):
        lines = [
            f"### {log['date']}",
            _format_multiline_field("Working On & Approach", log.get("workingOn", "")),
            _format_multiline_field("Inputs / Coaching Given", log.get("coaching", "")),
            _format_multiline_field("Feedback Requested", log.get("feedbackRequested", "")),
            _format_multiline_field("Concerns Raised", log.get("concerns", "")),
        ]
        acts = [a.strip() for a in log.get("actionItems", []) if a.strip()]
        if acts:
            lines.append("* **Action Items:**")
            lines.extend([f"  * {a}" for a in acts])
        log_blocks.append("\n".join(lines))

    body = "\n".join(
        [
            "## Review & Growth Summary",
            "\n".join(summary_lines),
            "",
            "## Parking Lot (Next 1-on-1)",
            "\n".join(parking_lines),
            "",
            "---",
            "",
            "## 1-on-1 Log",
            "",
            "\n\n".join(log_blocks),
        ]
    )
    return meta, body


def _deserialize_person(path: Path) -> dict[str, Any]:
    meta, body = read_markdown(path)
    sections = _split_h2_sections(body)
    name = str(meta.get("name") or path.stem.replace("-", " ").title())
    logs: list[dict[str, Any]] = []
    for log_date, block in _split_dated_logs(sections.get("1-on-1 Log", "")):
        fields, actions = _parse_labeled_fields(block)
        logs.append(
            {
                "date": log_date,
                "workingOn": fields.get("working on & approach", ""),
                "coaching": fields.get("inputs / coaching given", ""),
                "feedbackRequested": fields.get("feedback requested", ""),
                "concerns": fields.get("concerns raised", ""),
                "actionItems": actions,
            }
        )
    parking_raw = sections.get("Parking Lot (Next 1-on-1)", sections.get("Parking Lot", ""))
    return {
        "slug": path.stem,
        "name": name,
        "initials": _initials(name),
        "role": str(meta.get("role") or "Software Engineer"),
        "lastMet": str(meta.get("last_met") or (logs[0]["date"] if logs else today_iso())),
        "status": str(meta.get("status") or "active"),
        "summary": _parse_summary_buckets(sections.get("Review & Growth Summary", "")),
        "parkingLot": _parse_bullets(parking_raw),
        "logs": logs,
        "sample": bool(meta.get("sample", False)),
    }


def list_people(data_dir: Path, errors: list[str] | None = None) -> list[dict[str, Any]]:
    ensure_workspace(data_dir)
    out: list[dict[str, Any]] = []
    for path in sorted((data_dir / "people").glob("*.md")):
        try:
            out.append(_deserialize_person(path))
        except Exception as exc:
            if errors is not None:
                errors.append(f"{path.relative_to(data_dir)}: {exc}")
    return out


def create_person(data_dir: Path, name: str, role: str, sample: bool = False) -> dict[str, Any]:
    ensure_workspace(data_dir)
    slug = slugify(name, "person")
    path = data_dir / "people" / f"{slug}.md"
    if path.exists():
        slug = f"{slug}-{int(datetime.now().timestamp())}"
        path = data_dir / "people" / f"{slug}.md"
    person = {
        "slug": slug,
        "name": name.strip(),
        "role": role.strip() or "Software Engineer",
        "lastMet": today_iso(),
        "summary": {"impact": [], "coaching": [], "concerns": []},
        "parkingLot": [],
        "logs": [],
        "sample": sample,
    }
    meta, body = _serialize_person(person)
    write_markdown(path, meta, body)
    git_commit(data_dir, f"Add person: {slug}")
    return _deserialize_person(path)


def save_person_log(
    data_dir: Path,
    slug: str,
    index: int | None,
    entry: dict[str, Any],
) -> dict[str, Any]:
    path = data_dir / "people" / f"{slug}.md"
    if not path.exists():
        raise FileNotFoundError(f"Person {slug} not found")
    person = _deserialize_person(path)

    log_date = (entry.get("date") or today_iso()).strip()
    saved_log = {
        "date": log_date,
        "workingOn": entry.get("workingOn", ""),
        "coaching": entry.get("coaching", ""),
        "feedbackRequested": entry.get("feedbackRequested", ""),
        "concerns": entry.get("concerns", ""),
        "actionItems": [a.strip() for a in entry.get("actionItems", []) if a.strip()],
    }

    if index is None or index < 0 or index >= len(person["logs"]):
        person["logs"].insert(0, saved_log)
    else:
        person["logs"][index] = saved_log
    person["logs"].sort(key=lambda x: x["date"], reverse=True)
    if person["logs"]:
        person["lastMet"] = person["logs"][0]["date"]

    # Auto-promote unique [IMPACT], [COACHING], [CONCERN] lines
    all_lines = "\n".join(
        [saved_log["workingOn"], saved_log["coaching"], saved_log["feedbackRequested"], saved_log["concerns"]]
    ).splitlines()
    for raw in all_lines:
        ln = raw.strip().lstrip("-*").strip()
        if not ln:
            continue
        if "[IMPACT]" in ln:
            bullet = f"[{log_date}] [IMPACT] {ln.replace('[IMPACT]', '').strip()}"
            if bullet not in person["summary"]["impact"]:
                person["summary"]["impact"].insert(0, bullet)
        if "[COACHING]" in ln:
            bullet = f"[{log_date}] [COACHING] {ln.replace('[COACHING]', '').strip()}"
            if bullet not in person["summary"]["coaching"]:
                person["summary"]["coaching"].insert(0, bullet)
        if "[CONCERN]" in ln:
            bullet = f"[{log_date}] [CONCERN] {ln.replace('[CONCERN]', '').strip()}"
            if bullet not in person["summary"]["concerns"]:
                person["summary"]["concerns"].insert(0, bullet)

    meta, body = _serialize_person(person)
    write_markdown(path, meta, body)
    git_commit(data_dir, f"Log 1-on-1: {slug} ({log_date})")
    return _deserialize_person(path)


def add_summary_bullet(
    data_dir: Path,
    slug: str,
    bucket: str,
    text: str,
    *,
    commit: bool = True,
) -> dict[str, Any]:
    path = data_dir / "people" / f"{slug}.md"
    if not path.exists():
        raise FileNotFoundError(f"Person {slug} not found")
    person = _deserialize_person(path)
    tag = "IMPACT" if bucket == "impact" else "COACHING" if bucket == "coaching" else "CONCERN"
    key = "impact" if bucket == "impact" else "coaching" if bucket == "coaching" else "concerns"
    bullet = f"[{today_iso()}] [{tag}] {text.strip()}"
    if bullet not in person["summary"][key]:
        person["summary"][key].insert(0, bullet)
    meta, body = _serialize_person(person)
    write_markdown(path, meta, body)
    if commit:
        git_commit(data_dir, f"Update {slug} review summary")
    return _deserialize_person(path)


def remove_summary_bullet(data_dir: Path, slug: str, bucket: str, index: int) -> dict[str, Any]:
    path = data_dir / "people" / f"{slug}.md"
    if not path.exists():
        raise FileNotFoundError(f"Person {slug} not found")
    person = _deserialize_person(path)
    key = "impact" if bucket == "impact" else "coaching" if bucket == "coaching" else "concerns"
    if 0 <= index < len(person["summary"][key]):
        person["summary"][key].pop(index)
    meta, body = _serialize_person(person)
    write_markdown(path, meta, body)
    git_commit(data_dir, f"Remove {slug} review summary bullet")
    return _deserialize_person(path)


def update_person_parking_lot(data_dir: Path, slug: str, items: list[str]) -> dict[str, Any]:
    path = data_dir / "people" / f"{slug}.md"
    if not path.exists():
        raise FileNotFoundError(f"Person {slug} not found")
    person = _deserialize_person(path)
    person["parkingLot"] = [x.strip() for x in items if x.strip()]
    meta, body = _serialize_person(person)
    write_markdown(path, meta, body)
    git_commit(data_dir, f"Update {slug} parking lot")
    return _deserialize_person(path)


def get_ai_bundle(data_dir: Path, slug: str) -> str:
    path = data_dir / "people" / f"{slug}.md"
    if not path.exists():
        raise FileNotFoundError(f"Person {slug} not found")
    prompt_path = data_dir / "prompts" / "midyear-review.md"
    prompt = prompt_path.read_text(encoding="utf-8") if prompt_path.exists() else MIDYEAR_REVIEW_PROMPT
    person_md = path.read_text(encoding="utf-8")

    done_tasks = [t for t in list_tasks(data_dir) if t["status"] == "done" and t["assignee"] == slug]
    done_section = "\n".join(
        f"- {t['id']} ({t['completed'] or t['updated']}): {t['title']}"
        + (f" — Feedback: {t['completionFeedback']}" if t["completionFeedback"] else "")
        for t in done_tasks
    )

    ideas = [i for i in list_ideas(data_dir) if i["proposedBy"] == slug]
    idea_section = "\n".join(f"- {i['id']} ({i['status']}): {i['title']}" for i in ideas)

    parts = [
        prompt.strip(),
        "",
        f"--- SOURCE: people/{slug}.md ---",
        person_md.strip(),
    ]
    if done_section:
        parts.extend(["", "--- COMPLETED TASKS ---", done_section])
    if idea_section:
        parts.extend(["", "--- INNOVATION IDEAS ---", idea_section])
    return "\n".join(parts)


# ============================================================================
# LEADS (STAKEHOLDERS)
# ============================================================================

def _serialize_lead(lead: dict[str, Any]) -> tuple[dict[str, Any], str]:
    meta: dict[str, Any] = {
        "name": lead["name"],
        "role": lead.get("role") or "Stakeholder / Lead",
        "type": "lead",
        "last_met": lead.get("lastMet") or today_iso(),
        "status": lead.get("status") or "active",
    }
    if lead.get("sample"):
        meta["sample"] = True

    exp_lines: list[str] = []
    for exp in lead.get("expectations", []):
        mark = "x" if exp.get("status") == "done" else " "
        target = f" (Target: {exp['target']})" if exp.get("target") else ""
        exp_lines.append(f"- [{mark}] {exp['text']}{target}")

    parking_lines = [f"- {p}" for p in lead.get("parkingLot", [])]

    log_blocks: list[str] = []
    for log in sorted(lead.get("logs", []), key=lambda x: x["date"], reverse=True):
        lines = [
            f"### {log['date']}",
            _format_multiline_field("Expectations / Inputs Received", log.get("inputs", "")),
            _format_multiline_field("Content Covered", log.get("covered", "")),
            _format_multiline_field("Decisions Made", log.get("decisions", "")),
        ]
        acts = [a.strip() for a in log.get("actionItems", []) if a.strip()]
        if acts:
            lines.append("* **Action Items:**")
            lines.extend([f"  * {a}" for a in acts])
        log_blocks.append("\n".join(lines))

    body = "\n".join(
        [
            "## Active Expectations & Commitments",
            "\n".join(exp_lines),
            "",
            "## Parking Lot (Next Sync)",
            "\n".join(parking_lines),
            "",
            "---",
            "",
            "## Sync Log",
            "",
            "\n\n".join(log_blocks),
        ]
    )
    return meta, body


def _deserialize_lead(path: Path) -> dict[str, Any]:
    meta, body = read_markdown(path)
    sections = _split_h2_sections(body)
    name = str(meta.get("name") or path.stem.replace("-", " ").title())

    expectations: list[dict[str, str]] = []
    for idx, line in enumerate(sections.get("Active Expectations & Commitments", "").splitlines()):
        m = EXP_RE.match(line.strip())
        if m:
            expectations.append(
                {
                    "id": f"E-{idx + 1}",
                    "text": m.group(2).strip(),
                    "target": (m.group(3) or "").strip(),
                    "status": "done" if m.group(1).lower() == "x" else "todo",
                }
            )

    logs: list[dict[str, Any]] = []
    for log_date, block in _split_dated_logs(sections.get("Sync Log", "")):
        fields, actions = _parse_labeled_fields(block)
        logs.append(
            {
                "date": log_date,
                "inputs": fields.get("expectations / inputs received", ""),
                "covered": fields.get("content covered", ""),
                "decisions": fields.get("decisions made", ""),
                "actionItems": actions,
            }
        )

    return {
        "slug": path.stem,
        "name": name,
        "initials": _initials(name, "LD"),
        "role": str(meta.get("role") or "Stakeholder / Lead"),
        "lastMet": str(meta.get("last_met") or (logs[0]["date"] if logs else today_iso())),
        "status": str(meta.get("status") or "active"),
        "expectations": expectations,
        "parkingLot": _parse_bullets(sections.get("Parking Lot (Next Sync)", "")),
        "logs": logs,
        "sample": bool(meta.get("sample", False)),
    }


def list_leads(data_dir: Path, errors: list[str] | None = None) -> list[dict[str, Any]]:
    ensure_workspace(data_dir)
    out: list[dict[str, Any]] = []
    for path in sorted((data_dir / "leads").glob("*.md")):
        try:
            out.append(_deserialize_lead(path))
        except Exception as exc:
            if errors is not None:
                errors.append(f"{path.relative_to(data_dir)}: {exc}")
    return out


def create_lead(data_dir: Path, name: str, role: str, sample: bool = False) -> dict[str, Any]:
    ensure_workspace(data_dir)
    slug = slugify(name, "lead")
    path = data_dir / "leads" / f"{slug}.md"
    if path.exists():
        slug = f"{slug}-{int(datetime.now().timestamp())}"
        path = data_dir / "leads" / f"{slug}.md"
    lead = {
        "slug": slug,
        "name": name.strip(),
        "role": role.strip() or "Stakeholder / Lead",
        "lastMet": today_iso(),
        "expectations": [],
        "parkingLot": [],
        "logs": [],
        "sample": sample,
    }
    meta, body = _serialize_lead(lead)
    write_markdown(path, meta, body)
    git_commit(data_dir, f"Add lead: {slug}")
    return _deserialize_lead(path)


def save_lead_log(data_dir: Path, slug: str, index: int | None, entry: dict[str, Any]) -> dict[str, Any]:
    path = data_dir / "leads" / f"{slug}.md"
    if not path.exists():
        raise FileNotFoundError(f"Lead {slug} not found")
    lead = _deserialize_lead(path)
    log_date = (entry.get("date") or today_iso()).strip()
    saved_log = {
        "date": log_date,
        "inputs": entry.get("inputs", ""),
        "covered": entry.get("covered", ""),
        "decisions": entry.get("decisions", ""),
        "actionItems": [a.strip() for a in entry.get("actionItems", []) if a.strip()],
    }
    if index is None or index < 0 or index >= len(lead["logs"]):
        lead["logs"].insert(0, saved_log)
    else:
        lead["logs"][index] = saved_log
    lead["logs"].sort(key=lambda x: x["date"], reverse=True)
    if lead["logs"]:
        lead["lastMet"] = lead["logs"][0]["date"]
    meta, body = _serialize_lead(lead)
    write_markdown(path, meta, body)
    git_commit(data_dir, f"Log sync: {slug} ({log_date})")
    return _deserialize_lead(path)


def update_lead_expectations(data_dir: Path, slug: str, expectations: list[dict[str, Any]]) -> dict[str, Any]:
    path = data_dir / "leads" / f"{slug}.md"
    if not path.exists():
        raise FileNotFoundError(f"Lead {slug} not found")
    lead = _deserialize_lead(path)
    lead["expectations"] = expectations
    meta, body = _serialize_lead(lead)
    write_markdown(path, meta, body)
    git_commit(data_dir, f"Update {slug} expectations")
    return _deserialize_lead(path)


def update_lead_parking_lot(data_dir: Path, slug: str, items: list[str]) -> dict[str, Any]:
    path = data_dir / "leads" / f"{slug}.md"
    if not path.exists():
        raise FileNotFoundError(f"Lead {slug} not found")
    lead = _deserialize_lead(path)
    lead["parkingLot"] = [x.strip() for x in items if x.strip()]
    meta, body = _serialize_lead(lead)
    write_markdown(path, meta, body)
    git_commit(data_dir, f"Update {slug} parking lot")
    return _deserialize_lead(path)


# ============================================================================
# MEETINGS
# ============================================================================

def _serialize_meeting(meeting: dict[str, Any]) -> tuple[dict[str, Any], str]:
    meta: dict[str, Any] = {
        "title": meeting["title"],
        "cadence": meeting.get("cadence") or "Weekly",
        "last_met": meeting.get("lastMet") or today_iso(),
    }
    if meeting.get("sample"):
        meta["sample"] = True

    parking_lines = [f"- {p}" for p in meeting.get("parkingLot", [])]
    log_blocks: list[str] = []
    for log in sorted(meeting.get("logs", []), key=lambda x: x["date"], reverse=True):
        lines = [
            f"### {log['date']}",
            _format_multiline_field("Key Updates", log.get("updates", "")),
            _format_multiline_field("Blockers / Concerns", log.get("concerns", "")),
            _format_multiline_field("Decisions", log.get("decisions", "")),
        ]
        acts = log.get("actionItems", [])
        if acts:
            lines.append("* **Action Items:**")
            for a in acts:
                if a.get("taskId"):
                    lines.append(f"  * {a['taskId']}: {a['text']} @{a.get('owner') or 'me'}")
                else:
                    lines.append(f"  * {a['text']}")
        log_blocks.append("\n".join(lines))

    body = "\n".join(
        [
            "## Parking Lot (Next Meeting)",
            "\n".join(parking_lines),
            "",
            "---",
            "",
            "## Meeting Log",
            "",
            "\n\n".join(log_blocks),
        ]
    )
    return meta, body


def _deserialize_meeting(path: Path) -> dict[str, Any]:
    meta, body = read_markdown(path)
    sections = _split_h2_sections(body)
    logs: list[dict[str, Any]] = []
    for log_date, block in _split_dated_logs(sections.get("Meeting Log", "")):
        fields, raw_actions = _parse_labeled_fields(block)
        parsed_actions: list[dict[str, str]] = []
        for a in raw_actions:
            m = ACTION_ID_RE.match(a.strip())
            if m:
                parsed_actions.append(
                    {"taskId": m.group(1).upper(), "text": m.group(2).strip(), "owner": m.group(3) or "me"}
                )
            else:
                parsed_actions.append({"taskId": "", "text": a.strip(), "owner": "me"})
        logs.append(
            {
                "date": log_date,
                "updates": fields.get("key updates", ""),
                "concerns": fields.get("blockers / concerns", ""),
                "decisions": fields.get("decisions", ""),
                "actionItems": parsed_actions,
            }
        )

    return {
        "slug": path.stem,
        "title": str(meta.get("title") or path.stem.replace("-", " ").title()),
        "cadence": str(meta.get("cadence") or "Weekly"),
        "lastMet": str(meta.get("last_met") or (logs[0]["date"] if logs else today_iso())),
        "parkingLot": _parse_bullets(sections.get("Parking Lot (Next Meeting)", "")),
        "logs": logs,
        "sample": bool(meta.get("sample", False)),
    }


def list_meetings(data_dir: Path, errors: list[str] | None = None) -> list[dict[str, Any]]:
    ensure_workspace(data_dir)
    out: list[dict[str, Any]] = []
    for path in sorted((data_dir / "meetings").glob("*.md")):
        try:
            out.append(_deserialize_meeting(path))
        except Exception as exc:
            if errors is not None:
                errors.append(f"{path.relative_to(data_dir)}: {exc}")
    return out


def create_meeting(data_dir: Path, title: str, cadence: str, sample: bool = False) -> dict[str, Any]:
    ensure_workspace(data_dir)
    slug = slugify(title, "meeting")
    path = data_dir / "meetings" / f"{slug}.md"
    if path.exists():
        slug = f"{slug}-{int(datetime.now().timestamp())}"
        path = data_dir / "meetings" / f"{slug}.md"
    meeting = {
        "slug": slug,
        "title": title.strip(),
        "cadence": cadence.strip() or "Weekly",
        "lastMet": today_iso(),
        "parkingLot": [],
        "logs": [],
        "sample": sample,
    }
    meta, body = _serialize_meeting(meeting)
    write_markdown(path, meta, body)
    git_commit(data_dir, f"Add meeting: {slug}")
    return _deserialize_meeting(path)


def save_meeting_log(data_dir: Path, slug: str, index: int | None, entry: dict[str, Any]) -> dict[str, Any]:
    path = data_dir / "meetings" / f"{slug}.md"
    if not path.exists():
        raise FileNotFoundError(f"Meeting {slug} not found")
    meeting = _deserialize_meeting(path)
    log_date = (entry.get("date") or today_iso()).strip()
    saved_log = {
        "date": log_date,
        "updates": entry.get("updates", ""),
        "concerns": entry.get("concerns", ""),
        "decisions": entry.get("decisions", ""),
        "actionItems": entry.get("actionItems", []),
    }
    if index is None or index < 0 or index >= len(meeting["logs"]):
        meeting["logs"].insert(0, saved_log)
    else:
        meeting["logs"][index] = saved_log
    meeting["logs"].sort(key=lambda x: x["date"], reverse=True)
    if meeting["logs"]:
        meeting["lastMet"] = meeting["logs"][0]["date"]
    meta, body = _serialize_meeting(meeting)
    write_markdown(path, meta, body)
    git_commit(data_dir, f"Log meeting: {slug} ({log_date})")
    return _deserialize_meeting(path)


def update_meeting_parking_lot(data_dir: Path, slug: str, items: list[str]) -> dict[str, Any]:
    path = data_dir / "meetings" / f"{slug}.md"
    if not path.exists():
        raise FileNotFoundError(f"Meeting {slug} not found")
    meeting = _deserialize_meeting(path)
    meeting["parkingLot"] = [x.strip() for x in items if x.strip()]
    meta, body = _serialize_meeting(meeting)
    write_markdown(path, meta, body)
    git_commit(data_dir, f"Update {slug} parking lot")
    return _deserialize_meeting(path)


_TRAILING_MENTION_RE = re.compile(r"\s+@([\w-]+)\s*$")


def _resolve_assignee_mention(data_dir: Path, raw_text: str) -> tuple[str, str]:
    """Extract optional trailing @owner from action text and match against people/*.md."""
    cleaned = raw_text.strip()
    m = _TRAILING_MENTION_RE.search(cleaned)
    if not m:
        return cleaned, "me"
    mention = m.group(1).strip().lower()
    title = cleaned[: m.start()].strip() or cleaned
    if mention == "me":
        return title, "me"
    for person in list_people(data_dir):
        slug = person["slug"].lower()
        first = person["name"].split()[0].lower() if person["name"].split() else ""
        if mention == slug or (first and mention == first):
            return title, person["slug"]
    return title, "me"


def create_task_from_meeting_action(
    data_dir: Path,
    slug: str,
    log_index: int,
    action_index: int,
) -> tuple[dict[str, Any], dict[str, Any]]:
    """Create a task from an unlinked meeting action item and write T-XXX back into the log."""
    path = data_dir / "meetings" / f"{slug}.md"
    if not path.exists():
        raise FileNotFoundError(f"Meeting {slug} not found")
    meeting = _deserialize_meeting(path)
    if log_index < 0 or log_index >= len(meeting["logs"]):
        raise IndexError(f"Meeting log index {log_index} out of range")
    log = meeting["logs"][log_index]
    actions = log.get("actionItems", [])
    if action_index < 0 or action_index >= len(actions):
        raise IndexError(f"Action item index {action_index} out of range")

    action = actions[action_index]
    existing_id = (action.get("taskId") or "").strip().upper()
    if existing_id:
        existing_path = _find_task_file(data_dir, existing_id)
        if existing_path:
            return meeting, _deserialize_task(existing_path)

    clean_title, assignee = _resolve_assignee_mention(data_dir, action.get("text", ""))
    task = create_task(
        data_dir,
        {
            "title": clean_title,
            "assignee": assignee,
            "urgent": False,
            "important": True,
            "myDay": False,
            "type": "dev_work" if assignee != "me" else "management",
            "source": f"meetings/{slug}.md",
            "details": f"Created from {meeting['title']} ({log['date']}).",
        },
    )

    action["taskId"] = task["id"]
    action["text"] = clean_title
    action["owner"] = assignee

    meta, body = _serialize_meeting(meeting)
    write_markdown(path, meta, body)
    git_commit(data_dir, f"Link {task['id']} in meeting: {slug}")
    return _deserialize_meeting(path), task


# ============================================================================
# IDEAS (INNOVATION HUB)
# ============================================================================

def _find_idea_file(data_dir: Path, idea_id: str) -> Path | None:
    target = idea_id.upper()
    folder = data_dir / "ideas"
    if not folder.exists():
        return None
    for path in sorted(folder.glob("*.md")):
        if path.name.upper().startswith(f"{target}-") or path.stem.upper() == target:
            return path
    return None


def _next_idea_id(data_dir: Path) -> str:
    highest = 0
    folder = data_dir / "ideas"
    if folder.exists():
        for path in folder.glob("*.md"):
            m = re.match(r"^IDEA-(\d+)", path.stem, re.IGNORECASE)
            if m:
                highest = max(highest, int(m.group(1)))
    return f"IDEA-{highest + 1:03d}"


def _serialize_idea(idea: dict[str, Any]) -> tuple[dict[str, Any], str]:
    meta: dict[str, Any] = {
        "id": idea["id"],
        "title": idea["title"],
        "proposed_by": idea.get("proposedBy") or "me",
        "status": idea.get("status") or "proposed",
        "category": idea.get("category") or "other",
        "impact": idea.get("impact") or "medium",
        "source": idea.get("source") or "ideas-hub",
        "linked_task_id": idea.get("linkedTaskId") or None,
        "credited": bool(idea.get("credited", False)),
        "created": idea.get("created") or today_iso(),
        "updated": today_iso(),
    }
    if idea.get("sample"):
        meta["sample"] = True

    notes = [f"- {n}" for n in idea.get("notes", []) if n.strip()]
    body = "\n".join(
        [
            "## Problem / Opportunity",
            (idea.get("problem") or "").strip(),
            "",
            "## Proposed Solution",
            (idea.get("solution") or "").strip(),
            "",
            "## Notes & Updates",
            "\n".join(notes) if notes else f"- {today_iso()}: Captured.",
        ]
    )
    return meta, body


def _deserialize_idea(path: Path) -> dict[str, Any]:
    meta, body = read_markdown(path)
    sections = _split_h2_sections(body)
    return {
        "id": str(meta.get("id") or path.stem.split("-", 2)[0]).upper(),
        "title": str(meta.get("title") or path.stem),
        "proposedBy": str(meta.get("proposed_by") or "me"),
        "status": str(meta.get("status") or "proposed"),
        "category": str(meta.get("category") or "other"),
        "impact": str(meta.get("impact") or "medium"),
        "source": str(meta.get("source") or ""),
        "linkedTaskId": str(meta.get("linked_task_id") or "") or None,
        "credited": bool(meta.get("credited", False)),
        "created": str(meta.get("created") or ""),
        "updated": str(meta.get("updated") or ""),
        "problem": sections.get("Problem / Opportunity", ""),
        "solution": sections.get("Proposed Solution", ""),
        "notes": _parse_bullets(sections.get("Notes & Updates", "")),
        "sample": bool(meta.get("sample", False)),
    }


def list_ideas(data_dir: Path, errors: list[str] | None = None) -> list[dict[str, Any]]:
    ensure_workspace(data_dir)
    out: list[dict[str, Any]] = []
    for path in sorted((data_dir / "ideas").glob("*.md")):
        try:
            out.append(_deserialize_idea(path))
        except Exception as exc:
            if errors is not None:
                errors.append(f"{path.relative_to(data_dir)}: {exc}")
    out.sort(key=lambda i: i["id"], reverse=True)
    return out


def create_idea(data_dir: Path, payload: dict[str, Any]) -> dict[str, Any]:
    ensure_workspace(data_dir)
    idea_id = _next_idea_id(data_dir)
    title = payload["title"].strip()
    idea = {
        "id": idea_id,
        "title": title,
        "proposedBy": payload.get("proposedBy") or "me",
        "status": payload.get("status") or "proposed",
        "category": payload.get("category") or "other",
        "impact": payload.get("impact") or "medium",
        "source": payload.get("source") or "ideas-hub",
        "problem": payload.get("problem") or "To be detailed.",
        "solution": payload.get("solution") or "To be explored.",
        "linkedTaskId": None,
        "credited": False,
        "created": today_iso(),
        "notes": [f"{today_iso()}: Captured."],
        "sample": bool(payload.get("sample", False)),
    }
    meta, body = _serialize_idea(idea)
    path = data_dir / "ideas" / f"{idea_id}-{slugify(title, 'idea')}.md"
    write_markdown(path, meta, body)
    git_commit(data_dir, f"Create {idea_id}: {title[:44]}")
    return _deserialize_idea(path)


def update_idea(data_dir: Path, idea_id: str, payload: dict[str, Any]) -> dict[str, Any]:
    path = _find_idea_file(data_dir, idea_id)
    if not path:
        raise FileNotFoundError(f"Idea {idea_id} not found")
    idea = _deserialize_idea(path)
    changes: list[str] = []
    for key in ("title", "proposedBy", "status", "category", "impact", "problem", "solution"):
        if key in payload and payload[key] is not None and idea.get(key) != payload[key]:
            if key == "status":
                changes.append(f"Status -> `{payload[key]}`")
            idea[key] = payload[key]
    note = f"{today_iso()}: {' | '.join(changes) if changes else 'Updated idea details.'}"
    idea["notes"] = [note, *idea.get("notes", [])]
    meta, body = _serialize_idea(idea)
    write_markdown(path, meta, body)
    git_commit(data_dir, f"Update {idea['id']}: {', '.join(changes)[:44] or 'details'}")
    return _deserialize_idea(path)


def promote_idea_to_task(data_dir: Path, idea_id: str) -> tuple[dict[str, Any], dict[str, Any]]:
    path = _find_idea_file(data_dir, idea_id)
    if not path:
        raise FileNotFoundError(f"Idea {idea_id} not found")
    idea = _deserialize_idea(path)
    person_exists = (data_dir / "people" / f"{idea['proposedBy']}.md").exists()
    assignee = idea["proposedBy"] if person_exists else "me"
    task = create_task(
        data_dir,
        {
            "title": idea["title"],
            "assignee": assignee,
            "type": "management" if idea["category"] in ("product", "process") else "dev_work",
            "urgent": False,
            "important": True,
            "myDay": False,
            "source": f"ideas/{path.name}",
            "details": f"Promoted from {idea['id']}.\n\nProblem: {idea['problem']}\nSolution: {idea['solution']}",
        },
    )
    idea["linkedTaskId"] = task["id"]
    if idea["status"] == "proposed":
        idea["status"] = "accepted"
    idea["notes"] = [f"{today_iso()}: Promoted to task {task['id']}.", *idea.get("notes", [])]
    meta, body = _serialize_idea(idea)
    write_markdown(path, meta, body)
    git_commit(data_dir, f"Promote {idea['id']} -> {task['id']}")
    return _deserialize_idea(path), task


def credit_idea_proposer(data_dir: Path, idea_id: str) -> dict[str, Any]:
    path = _find_idea_file(data_dir, idea_id)
    if not path:
        raise FileNotFoundError(f"Idea {idea_id} not found")
    idea = _deserialize_idea(path)
    slug = idea["proposedBy"]
    if slug == "me" or not (data_dir / "people" / f"{slug}.md").exists():
        raise ValueError(f"Proposer '{slug}' is not a direct report in people/")
    add_summary_bullet(
        data_dir,
        slug,
        "impact",
        f'Proposed innovation idea "{idea["title"]}" (Ref: {idea["id"]}).',
        commit=False,
    )
    idea["credited"] = True
    idea["notes"] = [f"{today_iso()}: Credited in people/{slug}.md Review Summary.", *idea.get("notes", [])]
    meta, body = _serialize_idea(idea)
    write_markdown(path, meta, body)
    git_commit(data_dir, f"Credit {idea['id']} to {slug}")
    return _deserialize_idea(path)


# ============================================================================
# RITUALS
# ============================================================================

DEFAULT_RITUALS: list[dict[str, Any]] = [
    {
        "id": "morning",
        "title": "Morning Triage",
        "duration": "5 min",
        "cadence": "Daily · 9:30 AM",
        "completed": False,
        "steps": [
            {"id": "m1", "text": "Scan overnight emails & flag anything taking >2 mins as Email Reply", "done": False},
            {"id": "m2", "text": "Review Q1 & Q2 in Eisenhower Matrix and pin 3–5 tasks to My Day", "done": False},
            {"id": "m3", "text": "Check Needs Attention strip for overdue items or 1-on-1 prep", "done": False},
        ],
    },
    {
        "id": "eod",
        "title": "End-of-Day Sweep",
        "duration": "5 min",
        "cadence": "Daily · 5:30 PM",
        "completed": False,
        "steps": [
            {"id": "e1", "text": "Check Teams/Slack saved messages and capture any missed follow-ups", "done": False},
            {"id": "e2", "text": "Update status on tasks touched today and log quick completion feedback", "done": False},
            {"id": "e3", "text": "Clear completed items from My Day so tomorrow starts clean", "done": False},
        ],
    },
    {
        "id": "friday",
        "title": "Friday Weekly Reset",
        "duration": "15 min",
        "cadence": "Weekly · Fri 4:00 PM",
        "completed": False,
        "steps": [
            {"id": "f1", "text": "Sweep week's 1-on-1 notes and verify [IMPACT]/[CONCERN] are in Review Summaries", "done": False},
            {"id": "f2", "text": "Review Waiting On / On Hold tasks & new Innovation Ideas", "done": False},
            {"id": "f3", "text": "Groom Q4 Backlog and pull 2 high-leverage Q2 items for next week", "done": False},
        ],
    },
]


def load_rituals(data_dir: Path) -> list[dict[str, Any]]:
    ensure_workspace(data_dir)
    path = data_dir / ".rituals.json"
    if not path.exists():
        return [dict(r, steps=[dict(s) for s in r["steps"]]) for r in DEFAULT_RITUALS]
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        if isinstance(data, list) and data:
            return data
    except Exception:
        pass
    return [dict(r, steps=[dict(s) for s in r["steps"]]) for r in DEFAULT_RITUALS]


def save_rituals(data_dir: Path, rituals: list[dict[str, Any]]) -> list[dict[str, Any]]:
    ensure_workspace(data_dir)
    path = data_dir / ".rituals.json"
    atomic_write(path, json.dumps(rituals, indent=2) + "\n")
    git_commit(data_dir, "Update rituals checklist")
    return rituals


# ============================================================================
# ARCHIVE CLEANUP (ZERO DELETE) & SAMPLE SEEDING
# ============================================================================

def list_archive_batches(data_dir: Path) -> list[dict[str, Any]]:
    archive_dir = data_dir / "archive"
    if not archive_dir.exists():
        return []
    batches: list[dict[str, Any]] = []
    for sub in sorted((p for p in archive_dir.iterdir() if p.is_dir()), reverse=True):
        count = sum(1 for _ in sub.rglob("*.md"))
        batches.append({"timestamp": sub.name, "count": count})
    return batches


def cleanup_sample_to_archive(data_dir: Path) -> dict[str, Any]:
    """Move all files tagged sample: true into archive/<YYYY-MM-DD-HHMMSS>/ (never deletes)."""
    ensure_workspace(data_dir)
    ts = _archive_timestamp()
    archive_root = data_dir / "archive" / ts
    moved = 0

    for rel in ("people", "leads", "meetings", "ideas", "tasks/active", "tasks/done"):
        folder = data_dir / rel
        if not folder.exists():
            continue
        for path in list(folder.glob("*.md")):
            try:
                meta, _ = read_markdown(path)
            except Exception:
                continue
            if meta.get("sample") is True:
                dest = archive_root / rel / path.name
                dest.parent.mkdir(parents=True, exist_ok=True)
                shutil.move(str(path), str(dest))
                moved += 1

    if moved > 0:
        git_commit(data_dir, f"Archive {moved} sample items -> archive/{ts}/")
    return {"timestamp": ts, "moved": moved}


def seed_sample_data(data_dir: Path) -> dict[str, int]:
    """Seed realistic sample data (tagged sample: true) covering every Leadmark feature."""
    ensure_workspace(data_dir)
    created = 0
    base_today = date.today()

    def _rel(days_offset: int) -> str:
        return (base_today + timedelta(days=days_offset)).isoformat()

    def _write_if_missing(rel: str, meta: dict[str, Any], body: str) -> None:
        nonlocal created
        target = data_dir / rel
        if not target.exists():
            write_markdown(target, {**meta, "sample": True}, body)
            created += 1

    # Direct reports (one recent, one overdue >14 days to showcase Needs Attention)
    _write_if_missing(
        "people/rahul-sharma.md",
        {"name": "Rahul Sharma", "role": "Senior Software Engineer", "type": "direct_report", "last_met": _rel(-4), "status": "active"},
        f"""## Review & Growth Summary
- [{_rel(-7)}] [IMPACT] Led zero-downtime migration of billing webhooks ahead of schedule (Ref: T-009).
- [{_rel(-4)}] [COACHING] Share architecture trade-offs earlier in weekly syncs.
- [{_rel(-4)}] [CONCERN] QA environment flakiness is slowing down batch retry sign-off.

## Parking Lot (Next 1-on-1)
- Discuss Q1 ownership of Kafka consumer migration
- Review staging flakiness root-cause notes

---

## 1-on-1 Log

### {_rel(-4)}
* **Working On & Approach:** Batch job retry logic; cleanly separated idempotency checks.
* **Inputs / Coaching Given:** [COACHING] Share design trade-offs earlier in team syncs.
* **Feedback Requested:** Asked for feedback on PR review tone and clarity.
* **Concerns Raised:** [CONCERN] Flaky QA environment delaying verification.
* **Action Items:**
  * Follow up with QA lead on staging stability (Ref: T-017)""",
    )

    _write_if_missing(
        "people/priya-nair.md",
        {"name": "Priya Nair", "role": "Software Engineer II", "type": "direct_report", "last_met": _rel(-19), "status": "active"},
        f"""## Review & Growth Summary
- [{_rel(-19)}] [IMPACT] Reduced dashboard p95 query latency from 1.4s to 280ms.
- [{_rel(-19)}] [COACHING] Practice pushing back on mid-sprint scope creep using data.

## Parking Lot (Next 1-on-1)
- Align on API contract doc with Product Lead

---

## 1-on-1 Log

### {_rel(-19)}
* **Working On & Approach:** Analytics query optimization and caching layer.
* **Inputs / Coaching Given:** [IMPACT] Cut p95 latency by 80%.
* **Feedback Requested:** Asked if sprint estimates are realistic.
* **Concerns Raised:** [CONCERN] Mobile team changing payload fields without notice.
* **Action Items:**
  * Set up API contract freeze sync (Ref: T-016)""",
    )

    # Stakeholder / Lead (active expectations, [DECISION] tag, parking lot)
    _write_if_missing(
        "leads/vikram-mehta.md",
        {"name": "Vikram Mehta", "role": "Director of Engineering", "type": "lead", "last_met": _rel(-2), "status": "active"},
        f"""## Active Expectations & Commitments
- [ ] Deliver Q1 Reliability & Tech Debt Proposal (Target: {_rel(5)})
- [x] Zero-downtime billing webhook cutover (Target: {_rel(-7)})

## Parking Lot (Next Sync)
- Escalate QA environment flakiness impacting sprint velocity

---

## Sync Log

### {_rel(-2)}
* **Expectations / Inputs Received:** Wants tighter focus on reliability SLOs in Q1.
* **Content Covered:** Walked through batch retry refactor and sprint health.
* **Decisions Made:** [DECISION] Defer legacy v1 API deprecation to Q2.
* **Action Items:**
  * Reply to Q1 timeline email (Ref: T-012)""",
    )

    # Recurring team meeting (1 linked action item + 1 unlinked action item for 1-click Create Task)
    _write_if_missing(
        "meetings/weekly-team-sync.md",
        {"title": "Weekly Team Sync", "cadence": "Every Tuesday · 11:00 AM", "last_met": _rel(-3)},
        f"""## Parking Lot (Next Meeting)
- Finalize holiday on-call rotation
- Confirm nightly integration test alerts channel

---

## Meeting Log

### {_rel(-3)}
* **Key Updates:** Batch retry logic entering QA; reporting p95 latency dropped to 280ms.
* **Blockers / Concerns:** [CONCERN] CI build times crossed 24 minutes.
* **Decisions:** [DECISION] Split slow integration tests into nightly pipeline.
* **Action Items:**
  * T-014: Optimize retry logic for batch jobs @rahul-sharma
  * Audit staging flakiness metrics and share top 3 causes @rahul-sharma""",
    )

    # Innovation Ideas (ready to Promote to Task and Credit in Review)
    _write_if_missing(
        "ideas/IDEA-001-auto-quarantine-flaky-tests.md",
        {
            "id": "IDEA-001",
            "title": "Auto-quarantine flaky integration tests in CI",
            "proposed_by": "priya-nair",
            "status": "exploring",
            "category": "automation",
            "impact": "high",
            "source": "meetings/weekly-team-sync.md",
            "linked_task_id": None,
            "credited": False,
            "created": _rel(-6),
            "updated": _rel(-2),
        },
        f"""## Problem / Opportunity
Flaky integration tests fail ~18% of PR builds and waste ~30 minutes per re-run.

## Proposed Solution
Auto-quarantine tests failing twice on identical commits and post a weekly report.

## Notes & Updates
- {_rel(-2)}: Status -> `exploring`""",
    )

    _write_if_missing(
        "ideas/IDEA-002-pr-risk-checklist-bot.md",
        {
            "id": "IDEA-002",
            "title": "Lightweight PR risk checklist for billing services",
            "proposed_by": "rahul-sharma",
            "status": "proposed",
            "category": "process",
            "impact": "medium",
            "source": "people/rahul-sharma.md",
            "linked_task_id": None,
            "credited": False,
            "created": _rel(-3),
            "updated": _rel(-3),
        },
        f"""## Problem / Opportunity
Recent hotfixes missed rollback notes on database migrations touching billing tables.

## Proposed Solution
Add a 4-line PR template checklist for migrations, retries, and observability alerts.

## Notes & Updates
- {_rel(-3)}: Proposed during 1-on-1 with Rahul Sharma.""",
    )

    # Q1: Overdue Email Reply (My Day)
    _write_if_missing(
        "tasks/active/T-012-reply-to-vikram-q1-timeline.md",
        {
            "id": "T-012",
            "title": "Reply to Vikram on Q1 reliability timeline & headcount",
            "assignee": "me",
            "status": "todo",
            "urgent": True,
            "important": True,
            "my_day": True,
            "type": "email_reply",
            "rank": 1,
            "due_date": _rel(-2),
            "jira_id": None,
            "source": "leads/vikram-mehta.md",
            "created": _rel(-5),
            "updated": _rel(-2),
            "completed": None,
        },
        f"""## Details & Notes
Confirm we can hit 99.95% SLO target in Q1 if legacy migration moves to Q2.

## Completion Feedback
<!-- Filled when marking status: done -->

## Update History
- {_rel(-2)}: Flagged as Email Reply and pinned to My Day.
- {_rel(-5)}: Created from Vikram Mehta sync.""",
    )

    # Q1: Active Dev Work with Jira link & progress comments (My Day)
    _write_if_missing(
        "tasks/active/T-014-optimize-retry-logic.md",
        {
            "id": "T-014",
            "title": "Optimize retry logic for batch jobs",
            "assignee": "rahul-sharma",
            "status": "in_progress",
            "urgent": True,
            "important": True,
            "my_day": True,
            "type": "dev_work",
            "rank": 2,
            "due_date": _rel(3),
            "jira_id": "PLAT-412",
            "source": "people/rahul-sharma.md",
            "created": _rel(-9),
            "updated": _rel(-1),
            "completed": None,
        },
        f"""## Details & Notes
Handle partial batch failures with exponential backoff and dead-letter queue logging.

## Completion Feedback
<!-- Filled when marking status: done -->

## Update History
- {_rel(-1)}: Backoff unit tests green; staging soak test running overnight.
- {_rel(-4)}: Status -> in_progress | Idempotency checks merged.
- {_rel(-9)}: Created and assigned to rahul-sharma.""",
    )

    # Q2: Strategic / Schedule tasks (2 items to try drag-and-drop rank reorder)
    _write_if_missing(
        "tasks/active/T-015-draft-q1-reliability-proposal.md",
        {
            "id": "T-015",
            "title": "Draft Q1 reliability & SLO proposal",
            "assignee": "me",
            "status": "todo",
            "urgent": False,
            "important": True,
            "my_day": True,
            "type": "management",
            "rank": 1,
            "due_date": _rel(5),
            "jira_id": "ENG-108",
            "source": "leads/vikram-mehta.md",
            "created": _rel(-3),
            "updated": _rel(-2),
            "completed": None,
        },
        f"""## Details & Notes
Outline Q1 uptime targets, alert fatigue cleanup, and nightly integration test split.

## Completion Feedback
<!-- Filled when marking status: done -->

## Update History
- {_rel(-2)}: Linked to Vikram's Q1 expectation target.
- {_rel(-3)}: Created as Q2 priority.""",
    )

    _write_if_missing(
        "tasks/active/T-016-api-contract-freeze-sync.md",
        {
            "id": "T-016",
            "title": "Schedule API contract freeze sync with Mobile team",
            "assignee": "priya-nair",
            "status": "waiting_on",
            "urgent": False,
            "important": True,
            "my_day": False,
            "type": "management",
            "rank": 2,
            "due_date": _rel(4),
            "jira_id": None,
            "source": "people/priya-nair.md",
            "created": _rel(-6),
            "updated": _rel(-2),
            "completed": None,
        },
        f"""## Details & Notes
Agree on versioning and deprecation window before Mobile changes payload fields.

## Completion Feedback
<!-- Filled when marking status: done -->

## Update History
- {_rel(-2)}: Status -> waiting_on | Waiting for Mobile lead to pick a slot.
- {_rel(-6)}: Created from Priya Nair 1-on-1.""",
    )

    # Q3: Delegate / On Hold (showcases On Hold filter & progress comment)
    _write_if_missing(
        "tasks/active/T-017-follow-up-qa-staging-stability.md",
        {
            "id": "T-017",
            "title": "Follow up with QA lead on staging environment stability",
            "assignee": "rahul-sharma",
            "status": "on_hold",
            "urgent": True,
            "important": False,
            "my_day": False,
            "type": "dev_work",
            "rank": 1,
            "due_date": _rel(2),
            "jira_id": "INFRA-219",
            "source": "people/rahul-sharma.md",
            "created": _rel(-4),
            "updated": _rel(-1),
            "completed": None,
        },
        f"""## Details & Notes
Staging cluster restarts intermittently during peak integration runs.

## Completion Feedback
<!-- Filled when marking status: done -->

## Update History
- {_rel(-1)}: [ON HOLD] Blocked on infra ticket INFRA-219 for runner memory bump.
- {_rel(-4)}: Created from Rahul Sharma 1-on-1.""",
    )

    _write_if_missing(
        "tasks/active/T-018-confirm-holiday-oncall-swap.md",
        {
            "id": "T-018",
            "title": "Confirm holiday on-call swap email",
            "assignee": "me",
            "status": "todo",
            "urgent": True,
            "important": False,
            "my_day": False,
            "type": "email_reply",
            "rank": 2,
            "due_date": _rel(6),
            "jira_id": None,
            "source": "meetings/weekly-team-sync.md",
            "created": _rel(-3),
            "updated": _rel(-3),
            "completed": None,
        },
        f"""## Details & Notes
Reply once primary/secondary coverage dates are finalized.

## Completion Feedback
<!-- Filled when marking status: done -->

## Update History
- {_rel(-3)}: Created from Weekly Team Sync.""",
    )

    # Q4: Low-priority active task
    _write_if_missing(
        "tasks/active/T-019-clean-up-stale-feature-flags.md",
        {
            "id": "T-019",
            "title": "Audit and remove stale feature flags from Q3",
            "assignee": "me",
            "status": "todo",
            "urgent": False,
            "important": False,
            "my_day": False,
            "type": "dev_work",
            "rank": 1,
            "due_date": None,
            "jira_id": None,
            "source": "manual",
            "created": _rel(-10),
            "updated": _rel(-10),
            "completed": None,
        },
        f"""## Details & Notes
Good Friday cleanup candidate once Q1 planning wraps up.

## Completion Feedback
<!-- Filled when marking status: done -->

## Update History
- {_rel(-10)}: Created as Q4 maintenance task.""",
    )

    # Hidden Backlog task (status: backlog — intentionally off the Matrix)
    _write_if_missing(
        "tasks/active/T-020-evaluate-opentelemetry-tracing.md",
        {
            "id": "T-020",
            "title": "Evaluate OpenTelemetry tracing for async workers",
            "assignee": "me",
            "status": "backlog",
            "urgent": False,
            "important": True,
            "my_day": False,
            "type": "dev_work",
            "due_date": None,
            "jira_id": None,
            "source": "manual",
            "created": _rel(-12),
            "updated": _rel(-12),
            "completed": None,
        },
        f"""## Details & Notes
Keep parked in Backlog until Q2 observability budget is approved.

## Completion Feedback
<!-- Filled when marking status: done -->

## Update History
- {_rel(-12)}: Parked in hidden Backlog (not shown on Matrix).""",
    )

    # Completed task (showcases Done filter & Completion Feedback in reviews)
    _write_if_missing(
        "tasks/done/T-009-zero-downtime-billing-webhooks.md",
        {
            "id": "T-009",
            "title": "Zero-downtime billing webhook migration",
            "assignee": "rahul-sharma",
            "status": "done",
            "urgent": True,
            "important": True,
            "my_day": False,
            "type": "dev_work",
            "due_date": _rel(-7),
            "jira_id": "PLAT-389",
            "source": "people/rahul-sharma.md",
            "created": _rel(-21),
            "updated": _rel(-7),
            "completed": _rel(-7),
        },
        f"""## Details & Notes
Dual-write webhook delivery with shadow verification before cutover.

## Completion Feedback
Shipped ahead of schedule with zero dropped events and clear rollback runbook.

## Update History
- {_rel(-7)}: Completed and promoted to Rahul Sharma's Review & Growth Summary.
- {_rel(-21)}: Created and assigned to rahul-sharma.""",
    )

    if created > 0:
        git_commit(data_dir, f"Seed {created} sample files for learning")
    return {"created": created}


# ============================================================================
# GLOBAL SEARCH
# ============================================================================

def global_search(data_dir: Path, query: str, limit: int = 20) -> list[dict[str, str]]:
    ensure_workspace(data_dir)
    q = query.strip().lower()
    if not q:
        return []
    results: list[dict[str, str]] = []

    for t in list_tasks(data_dir):
        hay = f"{t['id']} {t['jiraId']} {t['title']} {t['assignee']} {t['details']} {t['status']} {' '.join(t['history'])}".lower()
        if q in hay:
            jira_tag = f" [{t['jiraId']}]" if t["jiraId"] else ""
            results.append(
                {
                    "kind": "Task",
                    "id": t["id"],
                    "title": f"{t['id']}{jira_tag} · {t['title']}",
                    "subtitle": f"@{t['assignee']} · {t['status'].replace('_', ' ')}",
                }
            )

    for i in list_ideas(data_dir):
        hay = f"{i['id']} {i['title']} {i['problem']} {i['solution']} {i['proposedBy']} {i['category']}".lower()
        if q in hay:
            results.append(
                {
                    "kind": "Idea",
                    "id": i["id"],
                    "title": f"{i['id']} · {i['title']}",
                    "subtitle": f"{i['status']} · {i['category']}",
                }
            )

    for p in list_people(data_dir):
        hay = " ".join(
            [
                p["name"],
                p["role"],
                *p["summary"]["impact"],
                *p["summary"]["coaching"],
                *p["summary"]["concerns"],
                *p["parkingLot"],
                *[f"{l['workingOn']} {l['coaching']} {l['concerns']}" for l in p["logs"]],
            ]
        ).lower()
        if q in hay:
            results.append(
                {"kind": "Person", "id": p["slug"], "title": p["name"], "subtitle": f"{p['role']} · Last: {p['lastMet']}"}
            )

    for l in list_leads(data_dir):
        hay = " ".join(
            [l["name"], l["role"], *[e["text"] for e in l["expectations"]], *l["parkingLot"], *[x["inputs"] + " " + x["decisions"] for x in l["logs"]]]
        ).lower()
        if q in hay:
            results.append(
                {"kind": "Lead", "id": l["slug"], "title": l["name"], "subtitle": f"{l['role']} · Last: {l['lastMet']}"}
            )

    for m in list_meetings(data_dir):
        hay = " ".join([m["title"], m["cadence"], *m["parkingLot"], *[x["updates"] + " " + x["decisions"] for x in m["logs"]]]).lower()
        if q in hay:
            results.append(
                {"kind": "Meeting", "id": m["slug"], "title": m["title"], "subtitle": f"{m['cadence']} · Last: {m['lastMet']}"}
            )

    return results[:limit]


# ============================================================================
# BACKLINKS (LINKED REFERENCES) & TAG QUERY
# ============================================================================

_TAG_LINE_RE = re.compile(r"\[(CONCERN|DECISION|IMPACT|COACHING)\]", re.IGNORECASE)


def get_backlinks(data_dir: Path, kind: str, slug: str) -> list[dict[str, str]]:
    """Return tasks, ideas, people, leads, and meetings referencing this entity."""
    ensure_workspace(data_dir)
    norm_kind = kind.strip().lower()
    if norm_kind not in ("people", "leads", "meetings"):
        raise ValueError(f"Unsupported backlink kind '{kind}'")

    norm_slug = slug.strip().lower()
    source_ref = f"{norm_kind}/{norm_slug}.md"
    mention_re = re.compile(rf"@{re.escape(norm_slug)}\b", re.IGNORECASE)
    results: list[dict[str, str]] = []
    seen: set[tuple[str, str]] = set()

    def _add(item_kind: str, item_id: str, title: str, subtitle: str) -> None:
        key = (item_kind, item_id)
        if key not in seen:
            seen.add(key)
            results.append({"kind": item_kind, "id": item_id, "title": title, "subtitle": subtitle})

    for t in list_tasks(data_dir):
        blob = f"{t['source']} {t['details']} {' '.join(t['history'])}".lower()
        matches_assignee = norm_kind == "people" and t["assignee"].lower() == norm_slug
        matches_source = source_ref in blob or f"{norm_kind}/{norm_slug}" in blob
        matches_mention = bool(mention_re.search(blob))
        if matches_assignee or matches_source or matches_mention:
            _add(
                "Task",
                t["id"],
                f"{t['id']} · {t['title']}",
                f"{t['status'].replace('_', ' ')} · @{t['assignee']}",
            )

    for i in list_ideas(data_dir):
        blob = f"{i['source']} {i['problem']} {i['solution']}".lower()
        matches_proposer = norm_kind == "people" and i["proposedBy"].lower() == norm_slug
        matches_source = source_ref in blob or f"{norm_kind}/{norm_slug}" in blob
        matches_mention = bool(mention_re.search(blob))
        if matches_proposer or matches_source or matches_mention:
            _add("Idea", i["id"], f"{i['id']} · {i['title']}", f"{i['status']} · {i['category']}")

    for p in list_people(data_dir):
        if norm_kind == "people" and p["slug"].lower() == norm_slug:
            continue
        blob = " ".join(
            [
                *p["summary"]["impact"],
                *p["summary"]["coaching"],
                *p["summary"]["concerns"],
                *p["parkingLot"],
                *[f"{l['workingOn']} {l['coaching']} {l['concerns']} {' '.join(l['actionItems'])}" for l in p["logs"]],
            ]
        )
        if source_ref in blob.lower() or mention_re.search(blob):
            _add("Person", p["slug"], p["name"], f"{p['role']} · Last: {p['lastMet']}")

    for l in list_leads(data_dir):
        if norm_kind == "leads" and l["slug"].lower() == norm_slug:
            continue
        blob = " ".join(
            [
                *[e["text"] for e in l["expectations"]],
                *l["parkingLot"],
                *[f"{x['inputs']} {x['covered']} {x['decisions']} {' '.join(x['actionItems'])}" for x in l["logs"]],
            ]
        )
        if source_ref in blob.lower() or mention_re.search(blob):
            _add("Lead", l["slug"], l["name"], f"{l['role']} · Last: {l['lastMet']}")

    for m in list_meetings(data_dir):
        if norm_kind == "meetings" and m["slug"].lower() == norm_slug:
            continue
        owner_match = any(
            norm_kind == "people" and a.get("owner", "").lower() == norm_slug
            for log in m["logs"]
            for a in log.get("actionItems", [])
        )
        blob = " ".join(
            [
                *m["parkingLot"],
                *[f"{x['updates']} {x['concerns']} {x['decisions']} {' '.join(a.get('text', '') for a in x['actionItems'])}" for x in m["logs"]],
            ]
        )
        if owner_match or source_ref in blob.lower() or mention_re.search(blob):
            _add("Meeting", m["slug"], m["title"], f"{m['cadence']} · Last: {m['lastMet']}")

    return results


def query_tags(data_dir: Path, tag: str | None = None, limit: int = 100) -> list[dict[str, str]]:
    """Return all lines containing [CONCERN], [DECISION], [IMPACT], or [COACHING]."""
    ensure_workspace(data_dir)
    wanted = tag.strip().upper().strip("[]") if tag else ""
    results: list[dict[str, str]] = []

    def _scan_text(item_kind: str, item_id: str, item_title: str, item_date: str, text: str) -> None:
        for raw_line in text.splitlines():
            line = raw_line.strip().lstrip("-*").strip()
            if not line:
                continue
            for m in _TAG_LINE_RE.finditer(line):
                found_tag = m.group(1).upper()
                if wanted and found_tag != wanted:
                    continue
                results.append(
                    {
                        "tag": found_tag,
                        "kind": item_kind,
                        "id": item_id,
                        "title": item_title,
                        "date": item_date,
                        "line": line[:220],
                    }
                )
                break

    for p in list_people(data_dir):
        for bucket in ("impact", "coaching", "concerns"):
            for bullet in p["summary"][bucket]:
                date_m = re.match(r"^\[(\d{4}-\d{2}-\d{2})\]", bullet)
                _scan_text("Person", p["slug"], p["name"], date_m.group(1) if date_m else p["lastMet"], bullet)
        for log in p["logs"]:
            blob = "\n".join([log["workingOn"], log["coaching"], log["feedbackRequested"], log["concerns"]])
            _scan_text("Person", p["slug"], p["name"], log["date"], blob)

    for l in list_leads(data_dir):
        for log in l["logs"]:
            blob = "\n".join([log["inputs"], log["covered"], log["decisions"]])
            _scan_text("Lead", l["slug"], l["name"], log["date"], blob)

    for m in list_meetings(data_dir):
        for log in m["logs"]:
            blob = "\n".join([log["updates"], log["concerns"], log["decisions"]])
            _scan_text("Meeting", m["slug"], m["title"], log["date"], blob)

    for t in list_tasks(data_dir):
        _scan_text("Task", t["id"], f"{t['id']} · {t['title']}", t["updated"] or t["created"], "\n".join([t["details"], *t["history"]]))

    # Deduplicate identical (tag, kind, id, line) entries
    deduped: list[dict[str, str]] = []
    seen: set[tuple[str, str, str, str]] = set()
    for r in results:
        key = (r["tag"], r["kind"], r["id"], r["line"])
        if key not in seen:
            seen.add(key)
            deduped.append(r)

    deduped.sort(key=lambda r: r["date"], reverse=True)
    return deduped[:limit]
