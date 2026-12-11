# Pull Request Review

Thanks for putting this together—separating the learner/course enrolment lookups from the notification helper makes the module easy to follow. Before we merge this to main, there are two critical security blockers and a few reliability improvements we should tackle. I have ordered them from highest to lowest priority below.

---

### 1. [Blocker · Security] Remove hardcoded live API key (Line 3, Line 30)
- **What & Why:** Line 3 commits a live bearer credential (`KEY`) directly into source control. Anyone with repository read access—or access to git history later—can extract it and send unauthorized emails through our provider account.
- **Suggested change:** Load the key from an environment variable (e.g., `os.environ["MAIL_API_KEY"]`, failing fast at startup if unset), list `.env` in `.gitignore`, and rotate this exposed key immediately even if we rewrite the branch.

### 2. [Blocker · Security] Fix SQL injection in enrolment queries (Line 8, Line 19)
- **What & Why:** Building SQL strings with `+ d["learner"] +` (Line 8) and `+ d["course"] +` (Line 19) allows SQL injection. A crafted input such as `' OR '1'='1` could expose every learner's enrolment data or corrupt the database.
- **Suggested change:** Use `sqlite3` parameterized placeholders (`?`) and pass values as a tuple—for example, matching `WHERE learner_id = ? AND status = ?` with `(d["learner"], "active")`.

### 3. [High · Reliability] Stop swallowing notification failures and add an HTTP timeout (Lines 27–33)
- **What & Why:** Three subtle production failure modes sit inside `notify`:
  1. **Bare `except: pass` (Lines 32–33)** catches *everything* (including `KeyboardInterrupt` / `SystemExit` and network errors) and hides failed deliveries completely, so nobody knows when learners miss critical emails.
  2. **No `timeout` on `requests.post` (Lines 29–31)** means a stalled mail provider can hang our worker indefinitely.
  3. **Unchecked HTTP status codes**—`requests.post` does not raise on `401`, `429`, or `500` responses unless we check `response.raise_for_status()`.
- **Suggested change:** Pass an explicit timeout (e.g., `timeout=5`), call `response.raise_for_status()`, catch `requests.RequestException` specifically, log the failure with context (without logging raw PII/secrets), and either return a boolean/status or raise for retry queuing.

### 4. [Medium · Resource Safety & Schema Fragility] Close SQLite connections and avoid positional `SELECT *` (Lines 6–14, Lines 17–25)
- **What & Why:**
  1. Connections opened on Lines 6 and 17 are never closed, which can leak file handles and trigger SQLite lock contention under concurrent calls.
  2. Using `SELECT *` alongside magic tuple indices `r[1]`, `r[2]`, and `r[3]` (Lines 12–13, 23–24) will silently return wrong fields if a future migration adds or reorders a column.
  3. Fetching every historical enrolment row into Python (`fetchall()`, Lines 9 and 20) just to filter `r[3] == "active"` in a Python loop wastes I/O as the table grows.
- **Suggested change:** Wrap connections in `contextlib.closing(sqlite3.connect(db_path))` (or a context manager), filter `AND status = 'active'` directly in SQL, and select explicit column names (`SELECT course_id, status ...` with `conn.row_factory = sqlite3.Row`).

### 5. [Low · Maintainability & Testability] Deduplicate `get` / `get2`, clarify names, and validate inputs (Lines 5–25)
- **What & Why:** `get(d)` (Line 5) and `get2(d)` (Line 16) share ~90% identical logic, have opaque function/argument names, hardcode `"app.db"`, and raise raw `KeyError`s if `"learner"` or `"course"` is missing from `d`.
- **Suggested change:** Rename them clearly (e.g., `get_active_courses_for_learner(learner_id: str)` and `get_active_learners_for_course(course_id: str)`), share a small internal query helper, and accept `db_path` / mail endpoint via configuration so unit tests can run against a temporary SQLite fixture and mocked HTTP client.
