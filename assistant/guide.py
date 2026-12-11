"""Loads and validates the verbatim course guide (§1 to §6)."""

from dataclasses import dataclass
import json
from pathlib import Path
from typing import Dict, List

DEFAULT_GUIDE_PATH = Path(__file__).resolve().parent.parent / "data" / "course_guide.json"


@dataclass(frozen=True)
class Section:
    id: str
    number: int
    title: str
    text: str


class CourseGuide:
    """Single source of truth for the Data Literacy for Managers course guide."""

    def __init__(self, path: Path = DEFAULT_GUIDE_PATH) -> None:
        raw = json.loads(path.read_text(encoding="utf-8"))
        self.course_title: str = raw["course_title"]
        self.sections: List[Section] = [
            Section(
                id=item["id"],
                number=int(item["number"]),
                title=item["title"],
                text=item["text"],
            )
            for item in raw["sections"]
        ]
        self._by_id: Dict[str, Section] = {s.id: s for s in self.sections}
        if set(self._by_id.keys()) != {"§1", "§2", "§3", "§4", "§5", "§6"}:
            raise ValueError("Course guide must contain exact sections §1 through §6.")

    def get(self, section_id: str) -> Section:
        return self._by_id[section_id]

    @property
    def valid_ids(self) -> set[str]:
        return set(self._by_id.keys())

    def format_for_prompt(self) -> str:
        lines = [f"COURSE: {self.course_title}"]
        for sec in self.sections:
            lines.append(f"{sec.id} {sec.title}: {sec.text}")
        return "\n\n".join(lines)
