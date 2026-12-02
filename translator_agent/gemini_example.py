"""Opt-in live Gemini example for the translator agent.

Run from the repository root with:
    python -m translator_agent.gemini_example

This makes three Gemini requests and requires GEMINI_API_KEY or GOOGLE_API_KEY.
"""

import ast
from io import StringIO
from pathlib import Path
import sys
import tokenize

_REPO_ROOT = Path(__file__).resolve().parents[1]
if str(_REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(_REPO_ROOT))

from langchain.chat_models import init_chat_model
from sacrebleu.metrics import BLEU

from sas_agent.spec.schema import Spec
from translator_agent import translate

_SPEC_PATH = _REPO_ROOT / "tests" / "fixtures" / "grp_score_spec.json"
_MODEL = "google_genai:gemini-3.8-flash"

# Hand-written reference implementation for the checked grp_score specification.
_REFERENCE_CODE = """\
def grp_score(indsn, varlist):
    result = indsn.copy()
    available = result[varlist].notna()

    for index, column in enumerate(varlist, start=1):
        result[f"C{index}"] = available[column].astype(int)

    result["total_cnt"] = available.sum(axis=1)
    result["measure_wt"] = 1.0 / result["total_cnt"].where(result["total_cnt"] > 0)
    result["score_before_std"] = (
        result[varlist].sum(axis=1, min_count=1) * result["measure_wt"]
    )

    mean = result["score_before_std"].mean()
    std = result["score_before_std"].std(ddof=1)
    result["Mean"] = mean
    result["StdDev"] = std
    if std == 0:
        result["grp_score"] = float("nan")
    else:
        result["grp_score"] = (result["score_before_std"] - mean) / std

    output_columns = [
        "PROVIDER_ID",
        *varlist,
        *[f"C{index}" for index in range(1, len(varlist) + 1)],
        "total_cnt",
        "measure_wt",
        "score_before_std",
        "Mean",
        "StdDev",
        "grp_score",
    ]
    return result.loc[:, output_columns]
"""

_LAYOUT_AND_COMMENT_TOKENS = {
    tokenize.COMMENT,
    tokenize.DEDENT,
    tokenize.ENDMARKER,
    tokenize.INDENT,
    tokenize.NEWLINE,
    tokenize.NL,
}


def _python_tokens(code: str) -> list[str]:
    return [
        item.string
        for item in tokenize.generate_tokens(StringIO(code).readline)
        if item.type not in _LAYOUT_AND_COMMENT_TOKENS
    ]


def calculate_bleu(candidate: str, reference: str) -> float:
    """Return SacreBLEU sentence BLEU-4 over Python lexical tokens (score 0-100)."""
    candidate_tokens = _python_tokens(candidate)
    reference_tokens = _python_tokens(reference)
    if not candidate_tokens or not reference_tokens:
        raise ValueError("BLEU requires non-empty candidate and reference code.")

    metric = BLEU(tokenize="none", smooth_method="exp", effective_order=True)
    result = metric.sentence_score(" ".join(candidate_tokens), [" ".join(reference_tokens)])
    return min(result.score, 100.0)


def run_sample() -> str:
    """Translate the checked grp_score spec, verify its interface, and report BLEU-4."""
    specification = Spec.model_validate_json(_SPEC_PATH.read_text(encoding="utf-8"))
    llm = init_chat_model(_MODEL, timeout=900)
    code = translate(specification, llm=llm)

    tree = ast.parse(code)
    function_names = {
        node.name for node in ast.walk(tree) if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef))
    }
    expected_function = specification.contract.function
    if expected_function not in function_names:
        raise AssertionError(f"Translation did not define {expected_function!r}.")

    bleu = calculate_bleu(code, _REFERENCE_CODE)
    print(code)
    print(f"BLEU-4 (SacreBLEU): {bleu:.2f}/100")
    return code


if __name__ == "__main__":
    run_sample()
