# Business Note — Should We Put This in Front of Learners?

**Recommendation:** **Yes, as a guarded beta alongside the existing Help button—not as a standalone replacement for learner support yet.** Below are the five criteria driving that call.

### 1. Who is it for?
- **Learners:** Working managers studying evenings and weekends outside Monday–Friday mentor hours (`§6`). When they hit an urgent question at 22:00 on a Saturday (*"If I retry this quiz and score lower, do I lose my 70% pass?"*), waiting up to 2 working days breaks study momentum.
- **B2B customers & Kintric ops:** HR/L&D buyers judge us on completion rates and learner trust, while our support team spends repetitive hours answering identical deadline, quiz, and certificate FAQs. Deflecting routine policy lookups lets mentors focus on high-value project feedback (`§3`).

### 2. Is it good enough?
Our prototype scored **16/16 (100%)** on our initial test suite, including 5 out-of-scope/adversarial refusals and boundary traps. **That is necessary, not sufficient, for full production.** Before general release, evaluation on **150+ real historical learner tickets** should demonstrate:
- **0% false-promise rate** on irreversible rules (deadlines/extensions `§5`, pass marks `§3`, certificate eligibility `§4`).
- **>= 95% refusal recall** on out-of-scope topics (pricing, refunds, academic credit, unstated policies).
- **>= 98% section citation accuracy.**

**Which mistake matters most?** A **confident wrong answer on deadlines or extensions (`§5`)**—for example, telling a learner they can request a 4-week extension *after* Week 12 expires. An over-cautious refusal costs one support ticket; a false policy promise costs learner completion and B2B client trust.

### 3. What does it cost?
- **AI assistant (measured):** Across our 16-case live evaluation on `anthropic/claude-haiku-5.5`, one answer averaged **~1.37 s** and **\$0.0016** (~₹0.14) for ~700 input and ~110 output tokens. Even adding 30% overhead for logging and retries, 1,000 learner answers cost **~\$2.10**.
- **Human support (assumed):** Assuming a support specialist costs **\$10/hour** fully loaded (~₹850/hr) and spends **5 minutes** reading, checking policy, and replying to a routine ticket, one human answer costs **~\$0.83** (~₹71).
- **Comparison:** Roughly **500x cheaper per routine answer** and instant 24/7, provided accuracy holds—because a single escalated dispute from a hallucinated promise easily wipes out 2,000 cheap AI answers.

### 4. What happens when it is wrong?
- **How we find out:** (a) Every answer renders clickable `(§N)` pills highlighting the verbatim course guide right beside the chat so learners spot mismatches immediately; (b) a one-click **"Report issue → Help (`§6`)"** button logs flagged answers; (c) weekly QA sampling of 50 conversations—prioritizing conversations where a learner clicked the Help button within 10 minutes of an AI answer (implicit failure signal).
- **What we do:** Honor learner-favorable remediation if our assistant misstated a deadline, add the failing prompt as a permanent regression test in `eval/questions.json`, patch the prompt/guardrail or clarify ambiguous guide wording (e.g., `§3` does not currently state what happens if a learner fails *both* quiz attempts), and keep a one-flag kill switch to fall back to static FAQ search.

### 5. What next? (First two weeks)
1. **Week 1 — Test against real support history & close guide gaps:** Pull 200 anonymized historical Help/forum questions, label expected answers with mentor leads, and resolve policy ambiguities uncovered in the course guide itself before scaling traffic.
2. **Week 2 — Read-only LMS enrolment integration:** Wire our proactive **Access & Extension Coach** (`assistant/coach.py`) to real learner enrolment timestamps so learners with <= 2 weeks remaining and incomplete modules get nudged *before* their Week 12 extension window closes (`§5`).
