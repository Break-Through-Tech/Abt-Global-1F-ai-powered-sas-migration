"""Paths, model settings, and the registry of SAS programs in the pipeline."""

import os
from dataclasses import dataclass, field
from pathlib import Path

from dotenv import load_dotenv

REPO_ROOT = Path(__file__).resolve().parent.parent

# Load secrets (e.g. GOOGLE_API_KEY) from <repo>/.env. Variables already set in the
# environment (such as Codespaces secrets) take precedence over the file.
load_dotenv(REPO_ROOT / ".env")
SAS_PROGRAMS_DIR = REPO_ROOT / "data" / "Project_1" / "SAS Programs"
MACROS_FILE = SAS_PROGRAMS_DIR / "Star_Macros.sas"
SAS_RESULTS_DIR = REPO_ROOT / "data" / "Project_1" / "SAS Output"  # SAS results (.sas7bdat) the Validation agent compares with
INPUT_DATASET = REPO_ROOT / "data" / "Project_1" / "Starrating" / "alldata_2025jul.sas7bdat"  # what SAS read

MIGRATED_DIR = REPO_ROOT / "migrated"  # promoted translations only: passed the comparator (D-051)
RUNS_DIR = REPO_ROOT / "runs"  # every attempt; excluded from Git (D-050)

# Any LangChain `init_chat_model` string works; "google_genai:" uses the Gemini Developer API
# (reads GOOGLE_API_KEY). Model codes: https://ai.google.dev/gemini-api/docs/models
MODEL = os.getenv("SAS_AGENT_MODEL", "google_genai:gemini-3.8-flash")

# Limits of the fix loop (design doc 6.4.7, D-036): corrections per run, and corrections in a row
# that do not improve on the best attempt (the stuck rule).
MAX_CORRECTIONS = 3
MAX_NO_IMPROVEMENT = 2
# Tries per correction when the Correction agent's reply is rejected (e.g. it contains code blocks).
CORRECTION_TRIES = 2

# Tries per correction when the Correction agent's reply is rejected (e.g. it contains code blocks).
CORRECTION_TRIES = 2

@dataclass(frozen=True)
class SasProgram:
    id: str
    sas_file: str
    outputs: list[str] = field(default_factory=list)  # dataset names written to library R

    @property
    def path(self) -> Path:
        return SAS_PROGRAMS_DIR / self.sas_file


PROGRAMS = [
    SasProgram(
        "program0",
        "0 - Data and Measure Standardization_2025Jul.sas",
        ["STD_DATA_2025JUL_ANALYSIS", "MEASURE_AVERAGE_STDDEV_2025JUL", "LESS100_MEASURE"],
    ),
    SasProgram(
        "program1",
        "1 - First stage_Simple Average of Measure Scores_2025Jul.sas",
        ["OUTCOME_MORTALITY", "OUTCOME_SAFETY", "OUTCOME_READMISSION", "PTEXP", "PROCESS"],
    ),
    SasProgram(
        "program2",
        "2 - Second Stage_Weighted Average and Categorize Star_2025Jul.sas",
        ["STAR_2025JUL", "NATIONAL_AVERAGE_2025JUL"],
    ),
]


def get_program(program_id: str) -> SasProgram:
    for p in PROGRAMS:
        if p.id == program_id:
            return p
    raise KeyError(f"Unknown program {program_id!r}; choose from {[p.id for p in PROGRAMS]}")
