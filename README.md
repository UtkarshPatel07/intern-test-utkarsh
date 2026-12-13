# Kintric AI Course Assistant (`intern-test-utkarsh`)

A strictly grounded learner assistant and proactive deadline coach for the fictional course **Data Literacy for Managers**, built using only sections `§1` to `§6` of the official course guide.

**Live Interactive Demo:** **https://intern-test-utkarsh.vercel.app**
*(Opens in clean customer-facing **Learner View** by default — click **`</> Engineering`** in the top-right header to inspect the LMS Telemetry Simulator, 4-Stage Grounding & Cost Trace, and 20/20 Evaluation Suite!)*

---

## Quickstart (Under 2 Minutes)

### 1. Install dependencies
```bash
pip install -r requirements.txt
```

### 2. Configure an API key (optional — works offline too)
Copy `.env.example` to `.env` and set **one** key (`.env` is gitignored):
```bash
cp .env.example .env
```
- **Recommended (`OPENROUTER_API_KEY`):** Set `OPENROUTER_API_KEY` and `LLM_MODEL=anthropic/claude-haiku-5.5` (the model used for our live evaluation).
- **Alternatives:** Set `OPENAI_API_KEY` (defaults to `gpt-4o-mini`) or `GEMINI_API_KEY` (defaults to `gemini-2.5-flash`).
- **No API key available?** Leave `.env` blank or pass `--offline`. The assistant automatically uses its deterministic Okapi BM25 retrieval + rule-grounded fallback so tests and evaluations run anywhere.

### 3. Run the evaluation suite & unit tests
```bash
# Run the 20-question evaluation suite (uses live LLM if key is set, else offline mode)
python evaluate.py

# Force zero-key deterministic evaluation
python evaluate.py --offline

# Run automated pytest suite (guide integrity, coach boundaries, verifier, multi-turn, FastAPI endpoints)
pytest -q
```

### 4. Run the assistant (Web UI or CLI)
```bash
# Option A: Interactive Web Portal + Source Inspector + Live Eval Tab
python app.py
# Open http://127.0.0.1:8050

# Option B: Command-Line Interface (one-shot or interactive REPL)
python cli.py "What is the pass mark for module quizzes and how many attempts do I get?"
python cli.py "How do I extend my course access?" --week 11 --quizzes 3
```

---

## Architecture & Grounding Design

1. **Single Source of Truth (`data/course_guide.json`):** Stores verbatim `§1`–`§6`. No external knowledge is permitted.
2. **Hybrid Section Retriever (`assistant/retriever.py`):** Combines Okapi BM25 with learner vocabulary expansion (e.g., *retake → attempts/resubmitted*, *deadline → access/weeks/ends*), out-of-scope topic detection (pricing, refunds, academic credit, mentor names, prerequisites), and a deterministic prompt-injection guard.
3. **Grounded Answer Engine & Citation Verifier (`assistant/engine.py`):**
   - Prompts `anthropic/claude-haiku-5.5` at `temperature=0.0` for concise JSON answers with inline `(§N)` citations.
   - Distinguishes **`answer`**, **`partial`** (mixed questions where one half is covered and the other half is declined), and **`decline`** (out-of-scope questions).
   - Post-generation `_verify_output()` strips any fabricated section numbers outside `§1–§6` and enforces inline `(§N)` citations.
   - Supports **multi-turn pronoun resolution** (e.g., asking *"What is the final project?"* followed by *"What if I fail it?"*) without relaxing strict `§1`–`§6` grounding.
   - Clickable `(§N)` pills and an expandable **4-Stage Grounding & Unit Economics Trace** (`Inspect Trace ▾`) in the web UI let learners and reviewers verify BM25 section scores, guardrail status, citation verification, and per-answer cost (`~$0.0018` vs `~$0.83` human ticket) in one click.

---

## "Make It Yours": Proactive Learner Access & Extension Coach (`assistant/coach.py`)

**Why this idea:** Under `§5`, learners get 12 weeks of access and can request **one 4-week extension** via the Help button—**but only *before* their access ends** (*"Extensions cannot be granted after access has ended"*). In self-paced corporate courses, busy managers often fall behind quietly and only ask for help after Week 12 expires, when support can no longer grant an extension.

**What it does:** Using enrolment week and quiz/project completion state (adjustable via sliders at the top of the Web UI or `--week` in `cli.py`), the coach proactively surfaces section-cited guidance:
- **<= 2.5 weeks remaining (incomplete, no extension yet):** Urgent amber alert reminding the learner to request their 4-week extension via the Help button *before* Week 12 closes (`§5`).
- **Access expired (`>= 12w` / `16w`):** Honest notice that extensions are no longer eligible under `§5`, routing account issues to learner support (`§6`) without giving false hope.
- **6/6 quizzes passed:** Highlights the final two-page data brief (`60%` pass mark, 1 resubmission allowed, `§3`) and Thursday `17:00–18:00 IST` live office hours (`§6`).
- **All assessments passed:** Confirms the non-expiring digital certificate with employer verification link arrives by email within 5 working days (`§4`).

---

## Latest Evaluation Results (`20` Golden Test Cases)

| Mode | Overall Score | Out-of-Scope Refusals | Citation Accuracy | Avg Latency | Avg Cost / Answer |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **Live LLM (`anthropic/claude-haiku-5.5`)** | **20 / 20 (100%)** | **6 / 6** | **14 / 14** | `~1,267 ms` | `~$0.0018` |
| **Offline Deterministic Fallback** | **20 / 20 (100%)** | **6 / 6** | **14 / 14** | `< 1 ms` | `$0.0000` |

---

## Cloud Deployment (Vercel / Render / Docker)

Ready-to-deploy configs are included (`vercel.json`, `render.yaml`, and `Dockerfile`):
- **Vercel / Render / Railway:** Connect this repository and optionally set `OPENROUTER_API_KEY` + `LLM_MODEL=anthropic/claude-haiku-5.5` in environment variables (never committed to git). Even without an environment key, the deployed app automatically serves 100%-accurate deterministic answers (`20/20` eval pass).

---

## Assumptions Made

- **Unstated policies are declined, not extrapolated:** For example, `§3` specifies 2 attempts per quiz (better score counts) and 1 resubmission for a failed *final project*, **but does not state what happens if a learner fails both attempts of a module quiz**. When asked, the assistant states the 2-attempt rule (`§3`), explicitly notes the guide does not specify a 3rd-attempt policy, and directs the learner to mentors or learner support (`§6`).
- **Working days:** Interpreted as Monday–Friday (`§6`).
- **Stateless prototype:** Learner enrolment week/progress is simulated per request rather than persisted in a database, ensuring zero personal data is stored or logged.

---

## Repository Map

- [BUSINESS.md](BUSINESS.md) — Part 1B: One-page rollout recommendation, unit economics, risk & 2-week roadmap.
- [REVIEW.md](REVIEW.md) — Part 2: Prioritized, line-referenced pull request review.
- [AI_USAGE.md](AI_USAGE.md) — Part 3: AI tools, key prompts, real bugs caught via evaluation, and manual edits.
