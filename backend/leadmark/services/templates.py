"""Canonical AGENT.md & prompt templates seeded into every user's data_dir."""

from __future__ import annotations

AGENT_MD_CONTENT = """# Leadmark Work Hub — AI Agent Operating Manual (`AGENT.md`)

> **Purpose:** Strict file schemas, naming rules, safety invariants, and headless skill playbooks so any AI agent can safely create, edit, query, and archive data directly in Markdown — without breaking the UI or losing history.

---

## 1. Directory Layout

```text
<data-dir>/                     # Local Git repository root (configured in leadmark.properties)
├── people/                     # Direct reports (1 rolling .md file per person)
│   └── rahul-sharma.md
├── leads/                      # Stakeholders & leads (1 rolling .md file per lead)
│   └── priya-nair.md
├── meetings/                   # Recurring team meetings (1 rolling .md file per series)
│   └── weekly-team-sync.md
├── ideas/                      # Innovation ideas (1 .md file per proposal)
│   └── IDEA-001-auto-quarantine-flaky-tests.md
├── tasks/
│   ├── active/                 # Open / in_progress / waiting_on / on_hold tasks
│   │   └── T-014-optimize-retry-logic.md
│   └── done/                   # Completed tasks auto-moved here with feedback preserved
│       └── T-009-q2-release-notes.md
├── archive/                    # Timestamped cleanup snapshots (never hard-delete!)
│   └── 2026-12-19-133000/
├── prompts/                    # Reusable AI prompt templates
│   └── midyear-review.md
├── .rituals.json               # Daily / weekly ritual state
├── .gitattributes              # LF normalization (* text=auto eol=lf)
└── AGENT.md                    # This manual
```

---

## 2. Non-Negotiable Safety Rules (NEVER Break These)

1. **Preserve YAML Integrity:** Never drop, rename, or corrupt existing YAML frontmatter keys. Keep UTF-8 encoding and **LF (`\\n`)** line endings. Always update `updated: YYYY-MM-DD` (tasks/ideas) or `last_met: YYYY-MM-DD` (people/leads/meetings).
2. **Naming & Date Rules:**
   - Lowercase kebab-case filenames: `firstname-lastname.md`, `weekly-team-sync.md`, `T-014-short-slug.md`, `IDEA-001-short-slug.md`.
   - Always ISO-8601 dates: `YYYY-MM-DD`.
3. **Newest-First Ordering:** In all rolling logs (`## 1-on-1 Log`, `## Sync Log`, `## Meeting Log`, `## Update History`, `## Notes & Updates`), always insert new dated entries at the **top** of the section, immediately below the heading.
4. **Sequential IDs:**
   - **Tasks (`T-XXX`):** Scan **both** `tasks/active/` and `tasks/done/` (and avoid colliding with existing IDs), increment by 1, zero-pad to 3 digits (`T-022`).
   - **Ideas (`IDEA-XXX`):** Scan `ideas/`, increment by 1, zero-pad to 3 digits (`IDEA-005`).
5. **Eisenhower Mapping (no caps on Q1):**
   - **Q1 (Do Now):** `urgent: true`, `important: true`
   - **Q2 (Schedule):** `urgent: false`, `important: true`
   - **Q3 (Delegate):** `urgent: true`, `important: false`
   - **Q4 (Backlog):** `urgent: false`, `important: false` *(low-priority active tasks still visible on the Matrix)*
   - **Hidden Backlog (`status: backlog`):** Tasks you want to keep in `tasks/active/` without showing them on the Matrix or `Today` until activated.
6. **Auto-Promotion Standard:** Whenever a line in `people/<slug>.md` contains `[IMPACT]`, `[COACHING]`, or `[CONCERN]`, ensure a concise dated 1-line bullet exists in `## Review & Growth Summary` (without duplicating identical lines).
7. **Mandatory Audit Trail:** Every task edit, status change, or progress comment MUST prepend a dated bullet to `## Update History` (e.g., `- 2026-12-19: [ON HOLD] Blocked on QA infra ticket #412`).
8. **Zero Hard Deletes:** When cleaning up sample data or retiring records, **move** files to `archive/<YYYY-MM-DD-HHMMSS>/` preserving relative paths. Never permanently delete user notes.
9. **Local Git Commit After Every Write:**
   ```bash
   git add -A
   git commit -m "<Verb> <Target>: <concise summary>"
   ```
   *(Examples: `Log 1-on-1: rahul-sharma (2026-12-19)`, `Create T-022: reply to director`, `Comment T-014: put on hold`, `Promote IDEA-002 -> T-023`.)*

---

## 3. Canonical File Schemas

### 3.1 Task (`tasks/active/T-XXX-<slug>.md` or `tasks/done/T-XXX-<slug>.md`)
```markdown
---
id: T-014
title: Optimize retry logic for batch jobs
assignee: rahul-sharma       # "me" or person slug from people/
status: in_progress          # todo | in_progress | waiting_on | on_hold | backlog | done
urgent: true                 # true | false
important: true              # true | false
my_day: false                # true | false
type: dev_work               # dev_work | email_reply | management | personal
rank: 1                      # optional int (1 = top within quadrant; omit if unranked)
due_date: 2026-12-20         # YYYY-MM-DD or null
jira_id: PLAT-412            # optional string or null
source: people/rahul-sharma.md
created: 2026-12-10
updated: 2026-12-19
completed: null              # YYYY-MM-DD when status is done
---

## Details & Notes
Handle partial batch failures with exponential backoff and dead-letter queue logging.

## Completion Feedback
<!-- Filled when marking status: done -->

## Update History
- 2026-12-19: [ON HOLD] Waiting on QA infra team to fix staging timeouts.
- 2026-12-15: Status -> `in_progress` | Idempotency checks merged.
- 2026-12-10: Created and assigned to `rahul-sharma`.
```

### 3.2 Direct Report (`people/<firstname-lastname>.md`)
```markdown
---
name: Rahul Sharma
role: Senior Software Engineer
type: direct_report
last_met: 2026-12-15
status: active
---

## Review & Growth Summary
- [2026-12-18] [IMPACT] Optimized batch retry logic ahead of schedule (Ref: T-014).
- [2026-12-15] [COACHING] Share architecture trade-offs earlier in weekly syncs.
- [2026-12-15] [CONCERN] QA environment flakiness is slowing down sign-off.

## Parking Lot (Next 1-on-1)
- Discuss Q1 ownership of Kafka consumer migration.

---

## 1-on-1 Log

### 2026-12-15
* **Working On & Approach:** Batch job retry logic; cleanly separated idempotency checks.
* **Inputs / Coaching Given:** [COACHING] Share design trade-offs earlier in team syncs.
* **Feedback Requested:** Asked for feedback on PR review tone and clarity.
* **Concerns Raised:** [CONCERN] Flaky QA environment delaying verification.
* **Action Items:**
  * Follow up with QA lead on staging stability (Ref: T-015)
```

### 3.3 Stakeholder / Lead (`leads/<firstname-lastname>.md`)
```markdown
---
name: Vikram Mehta
role: Director of Engineering
type: lead
last_met: 2026-12-17
status: active
---

## Active Expectations & Commitments
- [ ] Deliver Q1 Reliability & Tech Debt Proposal (Target: 2026-12-23)
- [x] Zero-downtime billing webhook cutover (Target: 2026-12-12)

## Parking Lot (Next Sync)
- Escalate QA environment flakiness impacting sprint velocity.

---

## Sync Log

### 2026-12-17
* **Expectations / Inputs Received:** Wants tighter focus on reliability SLOs in Q1.
* **Content Covered:** Walked through batch retry refactor and sprint health.
* **Decisions Made:** [DECISION] Defer legacy v1 API deprecation to Q2.
* **Action Items:**
  * Reply to Vikram's Q1 timeline email by EOD (Ref: T-012)
```

### 3.4 Team Meeting (`meetings/<kebab-slug>.md`)
```markdown
---
title: Weekly Team Sync
cadence: Every Tuesday · 11:00 AM
last_met: 2026-12-16
---

## Parking Lot (Next Meeting)
- Finalize holiday on-call rotation.

---

## Meeting Log

### 2026-12-16
* **Key Updates:** Batch retry logic entering QA; reporting p95 latency at 280ms.
* **Blockers / Concerns:** [CONCERN] CI build times crossed 24 minutes.
* **Decisions:** [DECISION] Split slow integration tests into nightly pipeline.
* **Action Items:**
  * T-014: Optimize retry logic for batch jobs @rahul-sharma
```

### 3.5 Innovation Idea (`ideas/IDEA-XXX-<slug>.md`)
```markdown
---
id: IDEA-001
title: Auto-quarantine flaky integration tests in CI
proposed_by: amit-verma      # person slug, "me", or free text
status: exploring            # proposed | exploring | accepted | implemented | parked | archived
category: automation         # automation | product | process | architecture | tooling | other
impact: high                 # low | medium | high
source: meetings/weekly-team-sync.md
linked_task_id: null
credited: false
created: 2026-12-16
updated: 2026-12-18
---

## Problem / Opportunity
Flaky integration tests fail ~18% of PR builds and waste ~30 minutes per re-run.

## Proposed Solution
Detect tests failing twice on identical commits, auto-move to a quarantine tag, and post a weekly report.

## Notes & Updates
- 2026-12-18: Status -> `exploring`
```

---

## 4. Standard AI Agent Skill Playbooks

### Skill 1: `log_1on1` (Direct Report or Lead)
1. Locate `people/<slug>.md` or `leads/<slug>.md` (create from schema if new).
2. Insert a new `### YYYY-MM-DD` block at the top of the log section (or edit the existing block if prepping/updating that date).
3. Update `last_met` to the newest log date.
4. For direct reports: auto-promote unique `[IMPACT]`, `[COACHING]`, and `[CONCERN]` lines to `## Review & Growth Summary`.
5. For leads: update `## Active Expectations & Commitments` if new commitments or target dates were agreed.
6. For any action items, optionally execute `create_task` with `source` pointing back to this file and reference `T-XXX`.
7. Commit all changes to Git.

### Skill 2: `create_task`
1. Compute the next `T-XXX` ID across `tasks/active/` and `tasks/done/`.
2. Infer `urgent`, `important`, `type`, `assignee` (default `me`), and optional `jira_id` / `due_date`. Default to Q2 (`urgent: false, important: true`) if ambiguous.
3. Write `tasks/active/T-XXX-<slug>.md` with an initial `## Update History` entry.
4. Commit to Git.

### Skill 3: `update_comment_or_complete_task`
1. Locate the task file in `tasks/active/` (or `tasks/done/`).
2. Update requested YAML fields (`status`, `urgent`, `important`, `assignee`, `my_day`, `due_date`, `jira_id`, `updated`).
3. Prepend a dated bullet to `## Update History` describing the change or progress comment (e.g., `[ON HOLD] Blocked on infra ticket #412`).
4. **If marking `status: done`:**
   - Set `completed: YYYY-MM-DD` and `my_day: false`.
   - Write `## Completion Feedback`.
   - Move the file from `tasks/active/` to `tasks/done/`.
   - If `assignee != "me"` and feedback is provided (and requested), append `[YYYY-MM-DD] [IMPACT] (T-XXX) <feedback>` to `people/<assignee>.md` under `## Review & Growth Summary`.
5. Commit to Git.

### Skill 4: `capture_or_promote_idea`
1. Compute next `IDEA-XXX` ID across `ideas/`.
2. Write `ideas/IDEA-XXX-<slug>.md` with `status: proposed`.
3. **If promoting to a task:** Execute `create_task` with `source: ideas/IDEA-XXX-<slug>.md`, set `linked_task_id: T-XXX`, and update status to `accepted` if it was `proposed`.
4. **If crediting the proposer:** Add `- [YYYY-MM-DD] [IMPACT] Proposed innovation idea "<title>" (Ref: IDEA-XXX).` to `people/<proposed_by>.md` under `## Review & Growth Summary`, and set `credited: true`.
5. Commit to Git.

### Skill 5: `log_team_meeting`
1. Locate `meetings/<slug>.md` (create from schema if new).
2. Insert or update `### YYYY-MM-DD` at the top of `## Meeting Log` and update `last_met`.
3. Format linked action items as `T-XXX: <text> @<owner-slug>`. Leave unlinked action items as `<text> @<owner-slug>` so the UI's one-click **+ Create Task** button can spawn and link `T-XXX` cleanly (idempotently).
4. Commit to Git.

### Skill 6: `query_tags_and_backlinks`
1. **Tags:** Scan `people/`, `leads/`, `meetings/`, and `tasks/` for `[CONCERN]`, `[DECISION]`, `[IMPACT]`, or `[COACHING]` lines (mirrors `GET /api/tags` and `⌘K` tag pills).
2. **Backlinks (*Mentioned In*):** To find everything linked to a person, lead, or meeting `<kind>/<slug>`, search for `source: <kind>/<slug>.md`, `@<slug>`, matching `assignee` / `proposed_by`, and meeting action item owners (mirrors `GET /api/backlinks/<kind>/<slug>`).

### Skill 7: `daily_triage_or_weekly_reset`
1. Scan `tasks/active/` grouped by Eisenhower quadrant (`Q1`–`Q4`), `my_day: true`, `on_hold`, `waiting_on`, and `type: email_reply`.
2. Scan `people/` and flag anyone with `last_met` older than 14 days.
3. Scan `ideas/` for newly `proposed` items worth reviewing.
4. Present a concise, scannable summary.

### Skill 8: `generate_review_summary`
1. Read `people/<slug>.md` (`## Review & Growth Summary` and `## 1-on-1 Log`).
2. Scan `tasks/done/` where `assignee == <slug>` for delivered work and `## Completion Feedback`.
3. Scan `ideas/` where `proposed_by == <slug>` for innovation contributions.
4. Synthesize an evidence-backed review grouped into **Key Impact & Deliverables**, **Strengths & Approach**, and **Coaching & Growth Areas**, citing dates and IDs (`T-XXX`, `IDEA-XXX`).

### Skill 9: `archive_cleanup` (Zero Delete)
1. Never permanently delete files.
2. Create `archive/<YYYY-MM-DD-HHMMSS>/`.
3. Move target files (e.g., files with `sample: true`) preserving their relative folder structure (`tasks/active/`, `people/`, `leads/`, `meetings/`, `ideas/`).
4. Commit to Git (`Archive cleanup -> archive/<timestamp>/`).

---

## 5. Repository Engineering & Maintenance Standards (For AI Contributors)

When developing new features, fixing bugs, or cutting releases on the Leadmark repository itself:

1. **Validate Every Feature with Demo Mode (`leadmark --demo`):**
   - Demo mode runs in an isolated sandbox (`~/.leadmark/demo/`, overrideable via `LEADMARK_DEMO_DIR`) and **never** touches the user's real workspace or `leadmark.properties`.
   - Whenever you add a new user-facing feature, **update `seed_sample_data()`** in `backend/leadmark/services/store.py` so the feature is immediately visible in `leadmark --demo`.
   - Always use **relative dates** (`_rel(days_offset)`) in sample data so overdue alerts, meeting recency, and timelines stay realistic over time.
   - Verify UI flows and Reset Demo (`POST /api/demo/reset`) against the demo sandbox — never test destructive flows against real user data.
2. **Keep Schemas & Docs in Sync:**
   - Any schema or skill change must update **both** root `AGENT.md` and `AGENT_MD_CONTENT` in `backend/leadmark/services/templates.py`.
   - Keep `LICENSE` and `backend/LICENSE` byte-identical (enforced by CI).
   - Keep `README.md` and `CHANGELOG.md` updated for user-facing changes.
3. **Frontend & Packaging Rules (`npm` only):**
   - Always use `npm` (never `pnpm`).
   - Before committing UI changes: run `npx oxlint src` (0 warnings, 0 errors), `npm run build`, and `python scripts/bundle_assets.py`.
   - Commit the rebuilt `frontend/dist/` so source-clone users can run without Node.js.
4. **Backend & Cross-Platform Rules (Python 3.13+, macOS & Windows):**
   - Use `pathlib.Path`, atomic writes (`file_io.atomic_write`), UTF-8 LF line endings, and batched/manual local Git commits.
   - Add/update tests in `backend/tests/test_store_and_api.py` and run `python -m pytest -v` inside `backend/`.
5. **Security & Dependencies:**
   - Before releases, run `npm audit` (in `frontend/`) and `pip-audit` against Leadmark's dependency tree (`backend/pyproject.toml`). Resolve known CVEs before tagging.
6. **Branching & PyPI Release Discipline:**
   - Open a PR to `main` (CI runs backend tests, frontend build, and wheel smoke tests).
   - Merges to `main` do **not** publish to PyPI.
   - To release: bump `leadmark.__version__` in `backend/leadmark/__init__.py`, update `CHANGELOG.md`, merge to `main`, run **Publish Python distributions** manually for TestPyPI, then push the matching `vX.Y.Z` tag to publish to PyPI via Trusted Publishing (OIDC).
"""

MIDYEAR_REVIEW_PROMPT = """You are helping me draft an evidence-backed performance review for a direct report.
Use ONLY the facts, dates, Task IDs (T-XXX), and Idea IDs (IDEA-XXX) provided in the source Markdown below.

Structure your response into:
1. **Key Impact & Deliverables** (cite specific outcomes, dates, and IDs)
2. **Strengths & Working Approach**
3. **Coaching & Growth Areas** (constructive, actionable)
4. **Concerns / Risks to Note** (if any)

Keep the tone fair, objective, and specific.
"""
