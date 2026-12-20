"""End-to-end tests for Markdown/YAML storage, Git audit trail, and FastAPI routes."""

from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from app.main import app
from app.services import store
from app.services.file_io import atomic_write
from app.services.git_service import get_git_log


def test_atomic_write_normalizes_crlf_to_lf(tmp_path: Path) -> None:
    target = tmp_path / "sample.md"
    atomic_write(target, "line1\r\nline2\r\nline3")
    raw = target.read_bytes()
    assert b"\r" not in raw
    assert raw == b"line1\nline2\nline3"


def test_full_markdown_workflow_and_git_trail(tmp_path: Path) -> None:
    data_dir = tmp_path / "Work Hub With Spaces"
    store.ensure_workspace(data_dir)
    assert (data_dir / "AGENT.md").exists()
    assert (data_dir / "prompts" / "midyear-review.md").exists()

    # Person + 1-on-1 auto-promotion (no duplicate bullets on edit)
    person = store.create_person(data_dir, "Rahul Sharma", "Senior Engineer")
    assert person["slug"] == "rahul-sharma"

    person = store.save_person_log(
        data_dir,
        "rahul-sharma",
        None,
        {
            "date": "2026-12-19",
            "workingOn": "Batch retry refactor",
            "coaching": "[IMPACT] Shipped zero-downtime cutover\n[COACHING] Share trade-offs earlier",
            "feedbackRequested": "PR tone feedback",
            "concerns": "[CONCERN] Flaky QA env",
            "actionItems": ["Follow up with QA lead"],
        },
    )
    assert len(person["summary"]["impact"]) == 1
    assert len(person["summary"]["coaching"]) == 1
    assert len(person["summary"]["concerns"]) == 1

    # Editing same log should NOT duplicate promoted bullets
    person = store.save_person_log(
        data_dir,
        "rahul-sharma",
        0,
        {
            "date": "2026-12-19",
            "workingOn": "Batch retry refactor (updated)",
            "coaching": "[IMPACT] Shipped zero-downtime cutover\n[COACHING] Share trade-offs earlier",
            "feedbackRequested": "PR tone feedback",
            "concerns": "[CONCERN] Flaky QA env",
            "actionItems": ["Follow up with QA lead"],
        },
    )
    assert len(person["summary"]["impact"]) == 1

    # Task create + Jira ID + comment + put on hold + complete + review promotion
    task = store.create_task(
        data_dir,
        {
            "title": "Fix flaky retries",
            "assignee": "rahul-sharma",
            "urgent": True,
            "important": True,
            "myDay": True,
            "type": "dev_work",
            "jiraId": "plat-412",
        },
    )
    assert task["id"] == "T-001"
    assert task["jiraId"] == "PLAT-412"

    task = store.add_task_comment(data_dir, "T-001", "Blocked on QA infra", "on_hold")
    assert task["status"] == "on_hold"
    assert any("ON HOLD" in h and "Blocked on QA infra" in h for h in task["history"])

    done = store.complete_task(data_dir, "T-001", "Clean idempotent fix", copy_to_review=True)
    assert done["status"] == "done"
    assert not (data_dir / "tasks" / "active" / "T-001-fix-flaky-retries.md").exists()
    assert (data_dir / "tasks" / "done" / "T-001-fix-flaky-retries.md").exists()

    refreshed_person = store.list_people(data_dir)[0]
    assert any("T-001" in b and "Clean idempotent fix" in b for b in refreshed_person["summary"]["impact"])

    # Idea create + promote + credit
    idea = store.create_idea(
        data_dir,
        {
            "title": "Auto-quarantine flaky tests",
            "proposedBy": "rahul-sharma",
            "category": "automation",
            "impact": "high",
            "problem": "Too many retries",
            "solution": "Quarantine automatically",
        },
    )
    assert idea["id"] == "IDEA-001"
    idea, linked_task = store.promote_idea_to_task(data_dir, "IDEA-001")
    assert idea["linkedTaskId"] == linked_task["id"]
    idea = store.credit_idea_proposer(data_dir, "IDEA-001")
    assert idea["credited"] is True

    # Global search finds Jira ID & idea
    assert any(r["id"] == "T-001" for r in store.global_search(data_dir, "PLAT-412"))
    assert any(r["id"] == "IDEA-001" for r in store.global_search(data_dir, "quarantine"))

    # Sample seed & timestamped archive cleanup (zero delete)
    seeded = store.seed_sample_data(data_dir)
    assert seeded["created"] > 0
    cleanup = store.cleanup_sample_to_archive(data_dir)
    assert cleanup["moved"] == seeded["created"]
    archive_dir = data_dir / "archive" / cleanup["timestamp"]
    assert archive_dir.exists()
    assert sum(1 for _ in archive_dir.rglob("*.md")) == seeded["created"]

    # Local Git stays instant (dirty, not committing per edit) until manual/scheduled commit
    from app.services.git_service import get_pending_count, git_commit

    assert get_pending_count(data_dir) >= 1
    assert git_commit(data_dir, "Batch backup", force=True) is True
    assert get_pending_count(data_dir) == 0
    commits = get_git_log(data_dir)
    assert len(commits) == 1


def test_api_bootstrap_and_crud(tmp_path: Path, monkeypatch) -> None:
    monkeypatch.setenv("DRISHTI_DATA_DIR", str(tmp_path / "api-data"))
    client = TestClient(app)

    res = client.get("/api/health")
    assert res.status_code == 200
    assert res.json()["ok"] is True

    boot = client.get("/api/bootstrap")
    assert boot.status_code == 200
    assert boot.json()["tasks"] == []

    seed = client.post("/api/settings/seed")
    assert seed.status_code == 200
    assert seed.json()["created"] > 0

    found = client.get("/api/search", params={"q": "PLAT-412"})
    assert found.status_code == 200
    assert any(item["kind"] == "Task" for item in found.json())

    cleanup = client.post("/api/settings/cleanup")
    assert cleanup.status_code == 200
    assert cleanup.json()["moved"] > 0


def test_every_api_endpoint_round_trip(tmp_path: Path, monkeypatch) -> None:
    monkeypatch.setenv("DRISHTI_DATA_DIR", str(tmp_path / "full-api-data"))
    client = TestClient(app)

    # People CRUD + log + edit + parking lot + summary + AI bundle
    p = client.post("/api/people", json={"name": "Priya Nair", "role": "SWE II"}).json()
    assert p["slug"] == "priya-nair"
    p = client.post(
        f"/api/people/{p['slug']}/logs",
        json={
            "index": None,
            "entry": {
                "date": "2026-12-19",
                "workingOn": "API v2",
                "coaching": "[IMPACT] Cut latency by 75%\n[COACHING] Share design early",
                "feedbackRequested": "Estimate calibration",
                "concerns": "[CONCERN] Mobile payload churn",
                "actionItems": ["Freeze contract"],
            },
        },
    ).json()
    assert len(p["logs"]) == 1
    assert len(p["summary"]["impact"]) == 1
    p = client.put(f"/api/people/{p['slug']}/parking-lot", json={"items": ["Q1 goals"]}).json()
    assert p["parkingLot"] == ["Q1 goals"]
    p = client.post(f"/api/people/{p['slug']}/summary", json={"bucket": "impact", "text": "Great code reviews"}).json()
    assert len(p["summary"]["impact"]) == 2
    p = client.delete(f"/api/people/{p['slug']}/summary/impact/0").json()
    assert len(p["summary"]["impact"]) == 1

    # Tasks CRUD + Jira + comment + on_hold + complete + review promotion
    t = client.post(
        "/api/tasks",
        json={
            "title": "Finalize OpenAPI contract",
            "assignee": "priya-nair",
            "urgent": True,
            "important": True,
            "myDay": True,
            "type": "dev_work",
            "jiraId": "PLAT-900",
            "details": "Lock v2 schema",
        },
    ).json()
    assert t["id"] == "T-001"
    t = client.patch(f"/api/tasks/{t['id']}", json={"myDay": False, "note": "Unpinned"}).json()
    assert t["myDay"] is False
    t = client.post(f"/api/tasks/{t['id']}/comments", json={"comment": "Waiting on mobile", "status": "on_hold"}).json()
    assert t["status"] == "on_hold"
    t = client.post(
        f"/api/tasks/{t['id']}/complete",
        json={"feedback": "Contract locked cleanly", "copyToReview": True},
    ).json()
    assert t["status"] == "done"

    # Ideas CRUD + edit + promote + credit
    i = client.post(
        "/api/ideas",
        json={
            "title": "Schema diff bot",
            "proposedBy": "priya-nair",
            "category": "tooling",
            "impact": "high",
            "problem": "Breaking payload changes",
            "solution": "Run CI diff",
        },
    ).json()
    i = client.patch(f"/api/ideas/{i['id']}", json={"title": "PR Schema diff bot", "status": "exploring"}).json()
    assert i["title"] == "PR Schema diff bot"
    assert i["status"] == "exploring"
    promoted = client.post(f"/api/ideas/{i['id']}/promote").json()
    assert promoted["idea"]["linkedTaskId"] == promoted["task"]["id"]
    credited = client.post(f"/api/ideas/{i['id']}/credit").json()
    assert credited["credited"] is True

    # AI bundle includes person, completed task, and idea
    bundle = client.get(f"/api/people/{p['slug']}/ai-bundle").json()["bundle"]
    assert "Contract locked cleanly" in bundle
    assert "PR Schema diff bot" in bundle

    # Leads CRUD + log + expectations + parking lot
    lead = client.post("/api/leads", json={"name": "Vikram Mehta", "role": "Director"}).json()
    lead = client.put(
        f"/api/leads/{lead['slug']}/expectations",
        json={"expectations": [{"id": "E-1", "text": "Q1 plan", "target": "2026-12-30", "status": "todo"}]},
    ).json()
    assert len(lead["expectations"]) == 1
    lead = client.put(f"/api/leads/{lead['slug']}/parking-lot", json={"items": ["Headcount"]}).json()
    assert lead["parkingLot"] == ["Headcount"]
    lead = client.post(
        f"/api/leads/{lead['slug']}/logs",
        json={
            "index": None,
            "entry": {
                "date": "2026-12-19",
                "inputs": "Focus on reliability",
                "covered": "Sprint progress",
                "decisions": "[DECISION] Defer legacy API",
                "actionItems": ["Send timeline email"],
            },
        },
    ).json()
    assert len(lead["logs"]) == 1

    # Meetings CRUD + log + parking lot
    mtg = client.post("/api/meetings", json={"title": "Weekly Sync", "cadence": "Tue 11 AM"}).json()
    mtg = client.put(f"/api/meetings/{mtg['slug']}/parking-lot", json={"items": ["Holiday rotation"]}).json()
    assert mtg["parkingLot"] == ["Holiday rotation"]
    mtg = client.post(
        f"/api/meetings/{mtg['slug']}/logs",
        json={
            "index": None,
            "entry": {
                "date": "2026-12-19",
                "updates": "On track",
                "concerns": "CI slow",
                "decisions": "Split tests",
                "actionItems": [{"taskId": "T-001", "text": "Lock schema", "owner": "priya-nair"}],
            },
        },
    ).json()
    assert len(mtg["logs"]) == 1
    assert mtg["logs"][0]["actionItems"][0]["taskId"] == "T-001"

    # Rituals round-trip
    rituals = client.get("/api/rituals").json()
    rituals[0]["completed"] = True
    saved_rituals = client.put("/api/rituals", json={"rituals": rituals}).json()
    assert saved_rituals[0]["completed"] is True

    # Reload via bootstrap verifies every persisted file parses with 0 errors
    boot = client.get("/api/bootstrap").json()
    assert boot["parseErrors"] == []
    assert len(boot["people"]) == 1
    assert len(boot["leads"]) == 1
    assert len(boot["meetings"]) == 1
    assert len(boot["ideas"]) == 1
    assert len(boot["tasks"]) == 2
    assert boot["settings"]["gitPendingChanges"] >= 1

    # Manual Git commit endpoint flushes all pending changes into one commit
    res = client.post("/api/git/commit", json={"message": "Test batch commit"})
    assert res.status_code == 200
    assert res.json()["committed"] is True
    assert res.json()["pendingChanges"] == 0
    assert len(res.json()["gitLog"]) == 1

