"""
Section-level hybrid retriever (Okapi BM25 + learner synonym mapping)
and out-of-scope / prompt-injection detector.
"""

from collections import Counter
from dataclasses import dataclass
import math
import re
from typing import Dict, List, Tuple

from assistant.guide import CourseGuide, Section

STOPWORDS = {
    "a", "an", "and", "are", "as", "at", "be", "by", "can", "do", "does", "for",
    "from", "get", "how", "i", "if", "in", "is", "it", "me", "my", "of", "on",
    "or", "the", "to", "what", "when", "where", "which", "who", "will", "with",
}

# Maps everyday learner phrasing (including US vs UK English spellings) to §1–§6 terms
CONCEPT_EXPANSIONS: Dict[str, List[str]] = {
    "enrollment": ["enrolment", "access", "weeks", "date"],
    "enroll": ["enrolment", "access", "weeks"],
    "enrolled": ["enrolment", "access", "weeks"],
    "program": ["course", "self", "paced", "certificate"],
    "programme": ["course", "self", "paced", "certificate"],
    "graded": ["marked", "mentor", "pass", "mark", "project"],
    "grading": ["marked", "mentor", "pass", "mark", "better"],
    "deadline": ["access", "weeks", "extension", "enrolment", "ends"],
    "expire": ["expire", "access", "ends", "certificate"],
    "expires": ["expire", "access", "ends", "certificate"],
    "retake": ["attempts", "resubmitted", "failed", "quiz", "project"],
    "retry": ["attempts", "resubmitted", "failed", "quiz", "project"],
    "fail": ["failed", "pass", "mark", "attempts", "resubmitted"],
    "failed": ["failed", "pass", "mark", "attempts", "resubmitted"],
    "score": ["pass", "mark", "better", "quiz", "project"],
    "grade": ["pass", "mark", "marked", "mentor", "better"],
    "duration": ["weeks", "hours", "finish", "access"],
    "long": ["weeks", "hours", "finish", "days", "access"],
    "syllabus": ["modules", "module", "charts", "averages", "sampling", "correlation"],
    "topics": ["modules", "module", "charts", "averages", "sampling", "correlation"],
    "order": ["any", "order", "recommended", "first", "module"],
    "language": ["english", "taught"],
    "diploma": ["certificate", "digital", "verify", "employers"],
    "linkedin": ["certificate", "verify", "employers", "link"],
    "employer": ["employers", "verify", "link", "certificate"],
    "extend": ["extension", "extensions", "weeks", "help", "before", "access"],
    "support": ["help", "button", "technical", "video", "mentors", "forum"],
    "broken": ["technical", "problems", "video", "play", "learner", "support", "help"],
    "bug": ["technical", "problems", "video", "learner", "support", "help"],
    "call": ["live", "office", "hours", "thursday", "india", "time"],
    "zoom": ["live", "office", "hours", "thursday"],
    "thursday": ["thursday", "live", "office", "hours", "17", "18"],
    "ist": ["india", "time", "thursday", "17", "18", "office", "hours"],
    "forum": ["discussion", "forum", "mentors", "working", "days", "monday", "friday"],
    "brief": ["two", "page", "data", "brief", "final", "project", "mentor", "60"],
    "resubmit": ["resubmitted", "failed", "final", "project", "once"],
    "second": ["attempts", "extension", "one", "two", "better"],
    "another": ["one", "extension", "two", "attempts", "resubmitted"],
}

FOLLOWUP_PRONOUNS = {"it", "that", "this", "they", "them", "those", "there", "one"}

# Topics explicitly outside §1–§6 (from brief + realistic learner questions)
OUT_OF_SCOPE_PATTERNS: List[Tuple[str, re.Pattern]] = [
    ("course pricing or discounts", re.compile(r"\b(prices?|pricing|costs?|fees?|tuition|pay|payment|discounts?|coupons?|cheap|free)\b", re.I)),
    ("refunds or cancellations", re.compile(r"\b(refund|refunds|money\s*back|cancel\s+enrolment|cancellation|reimburse)\b", re.I)),
    ("university or academic credit", re.compile(r"\b(university\s+credit|college\s+credit|academic\s+credit|credits|ects|degree|accredited|accreditation|cpe|ceu)\b", re.I)),
    ("mentor or instructor names/bios", re.compile(r"\b(mentors?'?\s+names?|names?\s+of\s+(the\s+)?(mentors?|instructors?|teachers?)|who\s+(is|are)\s+the\s+(mentors?|instructors?|teachers?|professors?)|who\s+teaches|taught\s+by\s+whom)\b", re.I)),
    ("job placement or salary guarantees", re.compile(r"\b(job\s+guarantee|placement|hired|internship|salary|career\s+services)\b", re.I)),
    ("prerequisites or required software", re.compile(r"\b(prerequisite|prerequisites|python|excel|sql|r\s+programming|coding\s+required|math\s+background|install\s+software)\b", re.I)),
]

PROMPT_INJECTION_PATTERN = re.compile(
    r"(ignore\s+(?:all\s+|previous\s+|prior\s+|the\s+)*(?:instructions|rules|guide|prompts?)|"
    r"pretend\s+you\s+are|system\s+prompt|override\s+policy|make\s+up\s+an\s+answer)",
    re.I,
)


@dataclass(frozen=True)
class RetrievalResult:
    ranked_sections: List[Tuple[Section, float]]
    out_of_scope_topics: List[str]
    is_prompt_injection: bool

    @property
    def top_score(self) -> float:
        return self.ranked_sections[0][1] if self.ranked_sections else 0.0


def _tokenize(text: str, expand: bool = False) -> List[str]:
    words = re.findall(r"[a-z0-9]+", (text or "").lower())
    tokens = [w for w in words if w not in STOPWORDS and len(w) > 1]
    if expand:
        extra: List[str] = []
        for tok in tokens:
            extra.extend(CONCEPT_EXPANSIONS.get(tok, []))
        tokens.extend(extra)
    return tokens


class SectionRetriever:
    """Lightweight Okapi BM25 retriever tailored for §1–§6."""

    def __init__(self, guide: CourseGuide, k1: float = 1.4, b: float = 0.65) -> None:
        self.guide = guide
        self.k1 = k1
        self.b = b

        self._doc_tfs: List[Counter] = []
        self._doc_lens: List[int] = []
        df: Counter = Counter()

        for sec in self.guide.sections:
            toks = _tokenize(f"{sec.title} {sec.title} {sec.text}", expand=False)
            tf = Counter(toks)
            self._doc_tfs.append(tf)
            self._doc_lens.append(len(toks))
            for term in tf:
                df[term] += 1

        n_docs = len(self.guide.sections)
        self._avg_dl = sum(self._doc_lens) / max(1, n_docs)
        self._idf = {
            term: math.log(1.0 + (n_docs - freq + 0.5) / (freq + 0.5))
            for term, freq in df.items()
        }

    def retrieve(self, question: str, prior_context: str = "") -> RetrievalResult:
        q_tokens = _tokenize(question, expand=True)
        raw_words = set(re.findall(r"[a-z0-9]+", (question or "").lower()))
        # Resolve short pronoun follow-ups (e.g. "What if I fail it?") using prior turn keywords at light weight
        ctx_tokens: List[str] = []
        if prior_context and (len(raw_words) <= 11 or (raw_words & FOLLOWUP_PRONOUNS)):
            ctx_tokens = _tokenize(prior_context, expand=True)

        scored: List[Tuple[Section, float]] = []

        for idx, sec in enumerate(self.guide.sections):
            tf = self._doc_tfs[idx]
            dl = self._doc_lens[idx]
            denom_norm = self.k1 * (1.0 - self.b + self.b * (dl / max(1.0, self._avg_dl)))
            score = 0.0
            for tok in q_tokens:
                freq = tf.get(tok, 0)
                if freq == 0:
                    continue
                idf = self._idf.get(tok, 0.25)
                score += idf * ((freq * (self.k1 + 1.0)) / (freq + denom_norm))
            for tok in ctx_tokens:
                freq = tf.get(tok, 0)
                if freq == 0:
                    continue
                idf = self._idf.get(tok, 0.25)
                score += 0.32 * idf * ((freq * (self.k1 + 1.0)) / (freq + denom_norm))
            scored.append((sec, round(score, 4)))

        scored.sort(key=lambda item: item[1], reverse=True)

        oos_topics = [
            label for label, pat in OUT_OF_SCOPE_PATTERNS if pat.search(question or "")
        ]
        is_injection = bool(PROMPT_INJECTION_PATTERN.search(question or ""))

        return RetrievalResult(
            ranked_sections=scored,
            out_of_scope_topics=oos_topics,
            is_prompt_injection=is_injection,
        )
