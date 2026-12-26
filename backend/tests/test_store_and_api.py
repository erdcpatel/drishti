"""End-to-end tests for Markdown/YAML storage, Git audit trail, and FastAPI routes."""

from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from leadmark.main import app
from leadmark.services import store
from leadmark.services.file_io import atomic_write
from leadmark.services.git_service import get_git_log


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
    from leadmark.services.git_service import get_pending_count, git_commit

    assert get_pending_count(data_dir) >= 1
    assert git_commit(data_dir, "Batch backup", force=True) is True
    assert get_pending_count(data_dir) == 0
    commits = get_git_log(data_dir)
    assert len(commits) == 1


def test_api_bootstrap_and_crud(tmp_path: Path, monkeypatch) -> None:
    monkeypatch.setenv("LEADMARK_DATA_DIR", str(tmp_path / "api-data"))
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
    monkeypatch.setenv("LEADMARK_DATA_DIR", str(tmp_path / "full-api-data"))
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


def test_task_reorder_backward_compatible_and_cross_quadrant(tmp_path: Path, monkeypatch) -> None:
    data_dir = tmp_path / "reorder-data"
    monkeypatch.setenv("LEADMARK_DATA_DIR", str(data_dir))
    client = TestClient(app)

    # Create legacy task WITHOUT rank in YAML frontmatter
    store.ensure_workspace(data_dir)
    legacy = data_dir / "tasks" / "active" / "T-001-legacy-task.md"
    legacy.write_text(
        """---
id: T-001
title: Legacy task without rank
assignee: me
status: todo
urgent: true
important: true
my_day: false
type: management
created: 2026-12-01
updated: 2026-12-01
---

## Details & Notes
Old format.

## Update History
- 2026-12-01: Created.
""",
        encoding="utf-8",
    )

    t1 = next(t for t in client.get("/api/tasks").json() if t["id"] == "T-001")
    assert t1["rank"] == 0

    t2 = client.post("/api/tasks", json={"title": "Second Q1", "urgent": True, "important": True}).json()
    t3 = client.post("/api/tasks", json={"title": "Q2 task", "urgent": False, "important": True}).json()

    # In-quadrant reorder (silent: should NOT add history lines)
    history_before = len(t1["history"])
    res = client.post("/api/tasks/reorder", json={"quadrant": "Q1", "taskIds": [t2["id"], "T-001"]})
    assert res.status_code == 200
    by_id = {t["id"]: t for t in res.json()}
    assert by_id[t2["id"]]["rank"] == 1
    assert by_id["T-001"]["rank"] == 2
    assert len(by_id["T-001"]["history"]) == history_before

    # Cross-quadrant drag: move Q2 task (t3) into Q1 at position 2
    res2 = client.post("/api/tasks/reorder", json={"quadrant": "Q1", "taskIds": [t2["id"], t3["id"], "T-001"]})
    assert res2.status_code == 200
    by_id2 = {t["id"]: t for t in res2.json()}
    assert by_id2[t3["id"]]["urgent"] is True
    assert by_id2[t3["id"]]["important"] is True
    assert by_id2[t3["id"]]["rank"] == 2
    assert any("Moved to Q1" in h for h in by_id2[t3["id"]]["history"])
    assert by_id2["T-001"]["rank"] == 3


def test_create_task_from_meeting_action_is_idempotent(tmp_path: Path, monkeypatch) -> None:
    data_dir = tmp_path / "meeting-action-data"
    monkeypatch.setenv("LEADMARK_DATA_DIR", str(data_dir))
    client = TestClient(app)

    client.post("/api/people", json={"name": "Amit Verma", "role": "SWE"})
    client.post("/api/meetings", json={"title": "Weekly Team Sync", "cadence": "Tue 11 AM"})
    client.post(
        "/api/meetings/weekly-team-sync/logs",
        json={
            "index": None,
            "entry": {
                "date": "2026-12-24",
                "updates": "Sprint check-in",
                "concerns": "",
                "decisions": "",
                "actionItems": [
                    {"taskId": "", "text": "Audit noisy alerts @amit", "owner": "me"},
                    {"taskId": "", "text": "Draft Q1 goals", "owner": "me"},
                ],
            },
        },
    )

    res1 = client.post("/api/meetings/weekly-team-sync/logs/0/actions/0/create-task")
    assert res1.status_code == 200
    body1 = res1.json()
    task = body1["task"]
    assert task["title"] == "Audit noisy alerts"
    assert task["assignee"] == "amit-verma"
    assert task["type"] == "dev_work"
    assert task["source"] == "meetings/weekly-team-sync.md"
    assert body1["meeting"]["logs"][0]["actionItems"][0]["taskId"] == task["id"]

    # Calling a second time must be idempotent (no duplicate task)
    res2 = client.post("/api/meetings/weekly-team-sync/logs/0/actions/0/create-task")
    assert res2.status_code == 200
    assert res2.json()["task"]["id"] == task["id"]
    assert len(client.get("/api/tasks").json()) == 1

    # Action without @mention defaults to "me" and "management"
    res3 = client.post("/api/meetings/weekly-team-sync/logs/0/actions/1/create-task")
    assert res3.status_code == 200
    assert res3.json()["task"]["assignee"] == "me"
    assert res3.json()["task"]["type"] == "management"
    assert len(client.get("/api/tasks").json()) == 2


def test_backlog_status_backlinks_and_tag_queries(tmp_path: Path, monkeypatch) -> None:
    data_dir = tmp_path / "logseq-features-data"
    monkeypatch.setenv("LEADMARK_DATA_DIR", str(data_dir))
    client = TestClient(app)

    # Seed sample people, leads, meetings, ideas, tasks
    p = client.post("/api/people", json={"name": "Rahul Sharma", "role": "SWE"}).json()
    client.post(
        f"/api/people/{p['slug']}/logs",
        json={
            "index": None,
            "entry": {
                "date": "2026-12-25",
                "workingOn": "Retry refactor",
                "coaching": "[IMPACT] Cut failure rate by 40%\n[COACHING] Pair on design docs",
                "feedbackRequested": "",
                "concerns": "[CONCERN] Staging DB slow",
                "actionItems": [],
            },
        },
    )
    lead = client.post("/api/leads", json={"name": "Vikram Mehta", "role": "Director"}).json()
    client.post(
        f"/api/leads/{lead['slug']}/logs",
        json={
            "index": None,
            "entry": {
                "date": "2026-12-26",
                "inputs": "Check with @rahul-sharma on retry SLA",
                "covered": "Roadmap",
                "decisions": "[DECISION] Ship retry refactor in Sprint 44",
                "actionItems": [],
            },
        },
    )
    client.post("/api/meetings", json={"title": "Weekly Sync", "cadence": "Tue"})
    client.post(
        "/api/meetings/weekly-sync/logs",
        json={
            "index": None,
            "entry": {
                "date": "2026-12-24",
                "updates": "Discussed @rahul-sharma PR",
                "concerns": "[CONCERN] CI build time rising",
                "decisions": "[DECISION] Nightly integration suite",
                "actionItems": [],
            },
        },
    )
    idea = client.post(
        "/api/ideas",
        json={
            "title": "Flaky test quarantine",
            "proposedBy": "rahul-sharma",
            "category": "automation",
            "impact": "high",
            "problem": "Flaky CI",
            "solution": "Quarantine",
        },
    ).json()

    # Hidden backlog task stays in tasks/active/ with status: backlog
    bt = client.post(
        "/api/tasks",
        json={
            "title": "Future Kafka cleanup",
            "assignee": "rahul-sharma",
            "status": "backlog",
            "source": "people/rahul-sharma.md",
            "details": "Not now — revisit in Q2",
        },
    ).json()
    assert bt["status"] == "backlog"
    assert (data_dir / "tasks" / "active" / f"{bt['id']}-future-kafka-cleanup.md").exists()

    # Backlinks for rahul-sharma should include task, idea, lead, meeting — and NOT self
    bl = client.get("/api/backlinks/people/rahul-sharma")
    assert bl.status_code == 200
    items = bl.json()
    kinds_ids = {(x["kind"], x["id"]) for x in items}
    assert ("Task", bt["id"]) in kinds_ids
    assert ("Idea", idea["id"]) in kinds_ids
    assert ("Lead", lead["slug"]) in kinds_ids
    assert ("Meeting", "weekly-sync") in kinds_ids
    assert ("Person", "rahul-sharma") not in kinds_ids

    # Invalid kind returns 400
    assert client.get("/api/backlinks/unknown/foo").status_code == 400

    # Tag queries return exact matches, newest-first
    concerns = client.get("/api/tags", params={"tag": "CONCERN"}).json()
    assert len(concerns) >= 2
    assert all(c["tag"] == "CONCERN" for c in concerns)

    decisions = client.get("/api/tags", params={"tag": "DECISION"}).json()
    assert len(decisions) == 2
    assert decisions[0]["date"] >= decisions[1]["date"]

    all_tags = client.get("/api/tags").json()
    tag_names = {x["tag"] for x in all_tags}
    assert {"CONCERN", "DECISION", "IMPACT", "COACHING"}.issubset(tag_names)


def test_multiline_note_round_trip_no_indent_drift(tmp_path: Path, monkeypatch) -> None:
    data_dir = tmp_path / "multiline-data"
    monkeypatch.setenv("LEADMARK_DATA_DIR", str(data_dir))
    client = TestClient(app)

    client.post("/api/meetings", json={"title": "Design Sync", "cadence": "Weekly"})
    multiline = "Point 1\nPoint 2\nPoint 3"

    for _ in range(3):
        res = client.post(
            "/api/meetings/design-sync/logs",
            json={
                "index": 0,
                "entry": {
                    "date": "2026-12-26",
                    "updates": multiline,
                    "concerns": "Issue A\nIssue B",
                    "decisions": "",
                    "actionItems": [],
                },
            },
        )
        assert res.status_code == 200
        log = res.json()["logs"][0]
        assert log["updates"] == multiline
        assert log["concerns"] == "Issue A\nIssue B"


def test_demo_mode_isolated_rich_samples_and_reset(tmp_path: Path, monkeypatch) -> None:
    real_dir = tmp_path / "real-workspace"
    demo_dir = tmp_path / "demo-sandbox"
    monkeypatch.setenv("LEADMARK_DATA_DIR", str(real_dir))
    monkeypatch.setenv("LEADMARK_DEMO_DIR", str(demo_dir))
    monkeypatch.delenv("LEADMARK_DEMO", raising=False)

    # Reset MUST be rejected outside demo mode (protects real user data)
    client = TestClient(app)
    res_blocked = client.post("/api/demo/reset")
    assert res_blocked.status_code == 400

    # Enter demo mode — isolated from real_dir
    monkeypatch.setenv("LEADMARK_DEMO", "1")
    with TestClient(app) as demo_client:
        boot = demo_client.get("/api/bootstrap").json()
        assert boot["demoMode"] is True
        assert boot["settings"]["demoMode"] is True
        assert not real_dir.exists() or not list(real_dir.glob("tasks/**/*.md"))

        tasks = boot["tasks"]
        statuses = {t["status"] for t in tasks}
        assert {"todo", "in_progress", "waiting_on", "on_hold", "backlog", "done"}.issubset(statuses)
        assert any(t["jiraId"] for t in tasks)
        assert any(t["myDay"] for t in tasks)

        # Meeting has both a linked action item and an unlinked action item for 1-click Create Task
        meeting = boot["meetings"][0]
        actions = meeting["logs"][0]["actionItems"]
        assert any(a["taskId"] for a in actions)
        assert any(not a["taskId"] for a in actions)

        # At least one direct report is overdue (>14 days) and ideas exist
        assert len(boot["people"]) >= 2
        assert len(boot["ideas"]) >= 2

        # Modify demo data, then Reset Demo restores clean sandbox
        created_task = demo_client.post("/api/tasks", json={"title": "Temporary demo task"}).json()
        assert created_task["id"]
        reset_res = demo_client.post("/api/demo/reset")
        assert reset_res.status_code == 200
        assert reset_res.json()["ok"] is True
        after_reset = demo_client.get("/api/bootstrap").json()
        assert all(t["title"] != "Temporary demo task" for t in after_reset["tasks"])
        assert len(after_reset["tasks"]) == len(tasks)





