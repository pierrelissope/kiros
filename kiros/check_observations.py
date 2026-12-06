"""Classify a pinned executable check and its declared case inventory."""

import json

from .paths import contained, digest


def validate_oracle(root, oracle):
    cases = set(oracle["cases"])
    sentinels = set(oracle["sentinels"])
    if not sentinels <= cases:
        raise ValueError(
            "Positive sentinels must be members of the protected case inventory"
        )
    regression = oracle.get("regression")
    if regression and (
        regression["case_id"] not in cases or regression["case_id"] in sentinels
    ):
        raise ValueError(
            "The regression must name an enrolled case distinct from all positive sentinels"
        )
    verify_sources(root, oracle)


def verify_sources(checkout, oracle):
    """The controller hashes the declared assertion sources outside the child process."""
    for name, expected in oracle["sources"].items():
        if digest(contained(checkout, name).read_bytes()) != expected:
            raise ValueError(f"Protected check source differs: {name}")


def sample(oracle, verdict, log):
    if not oracle:
        return {"process": verdict, "log": log}
    cases = {}
    ready = False
    try:
        doc = json.loads(log)
        if (
            isinstance(doc, dict)
            and doc.get("format") == "kiros.cases.v1"
            and doc.get("ready") is True
        ):
            items = doc["cases"]
            if not isinstance(items, list):
                raise ValueError("Invalid case inventory")
            for item in items:
                cid, status = item["id"], item["status"]
                if (
                    not isinstance(cid, str)
                    or cid in cases
                    or status not in ("pass", "fail")
                ):
                    raise ValueError("Invalid case entry")
                cases[cid] = (status, item.get("failure_id"))
            ready = True
    except (ValueError, TypeError, KeyError):
        pass
    return {"process": verdict, "log": log, "cases": cases, "ready": ready}


def classify(oracle, base, candidate):
    verdict = candidate["process"]
    if not oracle:
        baseline = "green" if base and base["process"] == "pass" else "unknown"
        return (
            verdict,
            baseline,
            "unassessed",
            "Process exit observed. The driver reports no protected case inventory.",
        )
    if not (base and base["ready"] and candidate["ready"]) or "unavailable" in (
        base["process"],
        verdict,
    ):
        return (
            "unavailable",
            "unknown",
            "unassessed",
            "The protected fixture did not produce both ready case inventories.",
        )
    expected = set(oracle["cases"])
    b, c = base["cases"], candidate["cases"]
    if set(b) != expected:
        return (
            "inconclusive",
            "unknown",
            "unassessed",
            "The baseline inventory differs from the enrolled cases.",
        )
    if not expected <= set(c):
        return (
            "fail",
            "unknown",
            "removed",
            "Required cases disappeared: " + ", ".join(sorted(expected - set(c))),
        )
    if set(c) != expected:
        return (
            "inconclusive",
            "unknown",
            "unassessed",
            "The candidate added cases outside the enrolled inventory.",
        )
    sentinels = set(oracle["sentinels"])
    if not sentinels <= expected or any(b[i][0] != "pass" for i in sentinels):
        return (
            "inconclusive",
            "unknown",
            "unassessed",
            "A positive baseline sentinel did not pass.",
        )
    regression = oracle.get("regression")
    failing = {cid for cid, (status, _) in b.items() if status == "fail"}
    if regression:
        cid = regression["case_id"]
        if (
            cid not in expected
            or cid in sentinels
            or failing != {cid}
            or b[cid][1] != regression["failure_id"]
            or base["process"] != "fail"
        ):
            return (
                "inconclusive",
                "unknown",
                "unassessed",
                "The baseline did not exhibit the enrolled regression and failure identity.",
            )
        baseline = "red"
    else:
        if failing or base["process"] != "pass":
            return (
                "inconclusive",
                "unknown",
                "unassessed",
                "The baseline preservation cases did not all pass.",
            )
        baseline = "green"
    if any(c[i][0] != "pass" for i in sentinels):
        return "fail", baseline, "regressed", "A retained positive sentinel regressed."
    if verdict != "pass" or any(status != "pass" for status, _ in c.values()):
        return (
            "fail",
            baseline,
            "preserved",
            "The candidate still fails a required case or its check process.",
        )
    return (
        "pass",
        baseline,
        "preserved",
        "All enrolled cases passed on the candidate with the same protected sources and positive sentinels.",
    )
