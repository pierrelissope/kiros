"""Classify a pinned executable check and its declared case inventory."""

import json

from .paths import contained, digest, wire_json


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
    if "black_box" in oracle:
        load_probes(root, oracle)


def verify_sources(checkout, oracle):
    """The controller hashes the declared assertion sources outside the child process."""
    for name, expected in oracle["sources"].items():
        if digest(contained(checkout, name).read_bytes()) != expected:
            raise ValueError(f"Protected check source differs: {name}")


def load_probes(checkout, oracle):
    """Read the exact approved bytes once. Subject output is data for these assertions."""
    path = oracle["black_box"]
    if path not in oracle["sources"]:
        raise ValueError("The black-box assertions require a pinned source.")
    raw = contained(checkout, path).read_bytes()
    if digest(raw) != oracle["sources"][path]:
        raise ValueError("The black-box assertions differ from their enrolled digest.")
    probes = wire_json(raw)
    if not isinstance(probes, dict) or set(probes) != set(oracle["cases"]):
        raise ValueError(
            "The black-box assertions must cover exactly the enrolled cases."
        )
    regression = oracle.get("regression", {}).get("case_id")
    for cid, probe in probes.items():
        required = {"args", "expect"} | (
            {"original_failure"} if cid == regression else set()
        )
        if not isinstance(probe, dict) or set(probe) != required:
            raise ValueError("Invalid black-box case declaration: " + cid)
        args = probe["args"]
        if not isinstance(args, list) or not all(isinstance(arg, str) for arg in args):
            raise ValueError("Black-box case arguments must be strings.")
        for field in required - {"args"}:
            match = probe[field]
            if not isinstance(match, dict) or not (
                (set(match) == {"stdout"} and isinstance(match["stdout"], str))
                or (
                    set(match) == {"json_fields"}
                    and isinstance(match["json_fields"], dict)
                    and match["json_fields"]
                )
            ):
                raise ValueError("Expected a text or JSON-field assertion: " + cid)
    return probes


def matches_output(match, text):
    if "stdout" in match:
        return text == match["stdout"]
    try:
        actual = wire_json(text.encode())
    except ValueError:
        return False
    return isinstance(actual, dict) and all(
        key in actual
        and json.dumps(actual[key], sort_keys=True) == json.dumps(value, sort_keys=True)
        for key, value in match["json_fields"].items()
    )


def black_box_sample(checkout, oracle, observe):
    probes = load_probes(checkout, oracle)
    cases = []
    for cid, probe in probes.items():
        process, output = observe(probe["args"])
        if process == "unavailable":
            return sample(oracle, process, output)
        passed = process == "pass" and matches_output(probe["expect"], output)
        case = {
            "id": cid,
            "status": "pass" if passed else "fail",
            "output": output[:512],
        }
        if (
            process == "pass"
            and not passed
            and "original_failure" in probe
            and matches_output(probe["original_failure"], output)
        ):
            case["failure_id"] = oracle["regression"]["failure_id"]
        cases.append(case)
    verdict = "pass" if all(case["status"] == "pass" for case in cases) else "fail"
    return sample(
        oracle,
        verdict,
        json.dumps({"format": "kiros.cases.v1", "ready": True, "cases": cases}),
    )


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
