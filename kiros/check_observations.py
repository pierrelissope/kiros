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
    known = set(oracle.get("known_failures", {}))
    if not known <= cases - sentinels or (
        regression and regression["case_id"] in known
    ):
        raise ValueError(
            "Known failures must name enrolled cases distinct from sentinels and the targeted regression"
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
    enrolled_failures = expected_failures(oracle)
    for cid, probe in probes.items():
        required = {"args", "expect"} | (
            {"original_failure"} if cid in enrolled_failures else set()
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
    enrolled_failures = expected_failures(oracle)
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
            case["failure_id"] = enrolled_failures[cid]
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


def expected_failures(oracle):
    failures = dict(oracle.get("known_failures", {}))
    if regression := oracle.get("regression"):
        failures[regression["case_id"]] = regression["failure_id"]
    return failures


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
    sentinels = set(oracle["sentinels"])
    if not sentinels <= expected or any(b[i][0] != "pass" for i in sentinels):
        return (
            "inconclusive",
            "unknown",
            "unassessed",
            "A positive baseline sentinel did not pass.",
        )
    failing = {cid: failure for cid, (status, failure) in b.items() if status == "fail"}
    expected_red = expected_failures(oracle)
    if failing != expected_red or base["process"] != (
        "fail" if expected_red else "pass"
    ):
        return (
            "inconclusive",
            "unknown",
            "unassessed",
            "The baseline did not exhibit the enrolled failure identities.",
        )
    baseline = "red" if expected_red else "green"
    if any(c[i][0] != "pass" for i in sentinels):
        return "fail", baseline, "regressed", "A retained positive sentinel regressed."
    added = set(c) - expected
    added_red = sorted(cid for cid in added if c[cid][0] == "fail")
    if added_red:
        return "fail", baseline, "added", "New failing cases: " + ", ".join(added_red)
    if added:
        return (
            "inconclusive",
            baseline,
            "added",
            "Passing cases were added outside the enrolled inventory.",
        )
    candidate_red = {
        cid: failure for cid, (status, failure) in c.items() if status == "fail"
    }
    known = oracle.get("known_failures", {})
    regression = oracle.get("regression")
    if regression and regression["case_id"] in candidate_red:
        return (
            "fail",
            baseline,
            "preserved",
            "The candidate still fails the targeted case.",
        )
    unexpected = sorted(
        cid
        for cid, failure in candidate_red.items()
        if cid not in known or known[cid] != failure
    )
    if unexpected:
        return (
            "fail",
            baseline,
            "regressed",
            "New or changed failures: " + ", ".join(unexpected),
        )
    if verdict != ("fail" if candidate_red else "pass"):
        return (
            "fail",
            baseline,
            "preserved",
            "The exit status disagrees with the case observations.",
        )
    if candidate_red:
        return (
            "pass",
            baseline,
            "preserved",
            "The required cases passed and only the enrolled failures remain: "
            + ", ".join(sorted(candidate_red)),
        )
    return (
        "pass",
        baseline,
        "preserved",
        "All enrolled cases passed on the candidate with the same protected sources and positive sentinels.",
    )


def classify_overlay(overlay, baseline, candidate):
    verdict = candidate["process"]
    if baseline["process"] == "unavailable" or verdict == "unavailable":
        return (
            "unavailable",
            "unknown",
            "unassessed",
            "The overlay check could not run.",
        )
    if (
        baseline["process"] != "fail"
        or overlay["failure_marker"] not in baseline["log"]
    ):
        return (
            "inconclusive",
            "unknown",
            "unassessed",
            "The same candidate test did not fail with the configured marker on the baseline.",
        )
    return (
        verdict,
        "red",
        "unassessed",
        "The candidate test failed with the configured marker on the baseline and "
        + (
            "passed on the candidate."
            if verdict == "pass"
            else "still failed on the candidate."
        ),
    )
