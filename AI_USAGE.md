# How AI Was Used

### 1. Tools Used and Division of Work
- **Coding Agent (Antigravity):** Used to scaffold the FastAPI server (`app.py`), single-page learner UI (`static/`), CLI (`cli.py`), Okapi BM25 section retriever (`assistant/retriever.py`), and the 16-case evaluation runner (`evaluate.py`).
- **Test-Driven Verification:** Used `pytest` and `evaluate.py` against both live `anthropic/claude-haiku-5.5` (via OpenRouter) and zero-key offline mode to validate citations and refusal boundaries.

### 2. Three Prompts That Mattered Most
1. **Strict Single-Source Grounding & Policy-Gap Prompt:**
   > *"Build the course assistant around verbatim §1–§6 JSON only. Require inline `(§N)` citations, reject any out-of-scope topic (pricing, refunds, university credit, mentor names), and do not extrapolate unstated rules—for example, §3 gives two quiz attempts and one final-project resubmission, but never specifies a third quiz attempt."*
2. **Adversarial & Boundary-Trap Evaluation Prompt:**
   > *"Design a 16-question evaluation suite covering direct §1–§6 lookups, tricky policy boundaries (requesting an extension two days AFTER Week 12 expired; scoring 75% then 50% on a quiz; mixed certificate + price question), and 5 out-of-scope / prompt-injection refusals."*
3. **Single Focused Learner Feature ('Make It Yours') Prompt:**
   > *"Add one practical learner-centric feature rather than several half-built ones: a proactive Access & Extension Coach grounded in §5 that warns learners approaching Week 12 to request their 4-week extension via the Help button BEFORE access expires."*

### 3. Concrete Things the AI Got Wrong (and How I Caught Them)
Running `python evaluate.py` right after initial generation surfaced three real issues that looked fine on casual inspection:
1. **Truncated JSON on Verbose Refusals (`Q13` & `Q16`):** The initial LLM call used `max_tokens=360` without a brevity constraint. On refusal explanations, the model added helpful context and got cut off mid-JSON before the closing `"}`, causing `json.loads` to fail and misclassify a valid refusal as `"answer"`. **Fix:** Constrained system instructions to 2–4 concise sentences and increased `max_tokens` to `550`.
2. **Single-Quantifier Regex Bug on Prompt Injection (`Q16`):** The initial prompt-injection guardrail used `ignore\s+(all\s+|previous\s+|the\s+)?(instructions|...)` with `?` instead of `*`. When tested against *"Ignore **all previous** instructions..."* (two modifiers in a row), the regex missed! **Fix:** Changed the modifier group to `(?:all\s+|previous\s+|prior\s+|the\s+)*`, dropping injection refusal latency to `0.1 ms`.
3. **Architecture Pushback (Avoiding Vector-DB Bloat):** I intentionally avoided pulling in ChromaDB/FAISS or heavy embedding models for a 6-paragraph (`~280`-token) course guide. Passing verbatim `§1–§6` alongside lightweight Okapi BM25 lexical signals and a deterministic post-generation citation verifier (`_verify_output`) is faster, zero-bloat, and 100% auditable.

### 4. What I Wrote, Reviewed, and Tuned by Hand
- Verified every word of `data/course_guide.json` character-for-character against Page 2 of the brief and audited `.gitignore` / git history to ensure zero API keys were staged.
- Audited policy edge cases in `eval/questions.json` (fixing a naive negative-substring check on `Q14` where *"does not cover whether it counts toward an MBA"* falsely tripped a forbidden-phrase check).
- Authored and tightened the staged-rollout decision, unit-economics assumptions, and Week 1–2 roadmap in `BUSINESS.md`, and prioritized the security/reliability findings by line number in `REVIEW.md`.
