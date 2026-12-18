"""Run a folder of labelled photos through the app's own vision adapter and rules (P0.7).

    python trial.py PHOTO_DIR [--limit N] [--kinds house,interior] [--out results.json]

PHOTO_DIR holds the pictures and, one folder up, a manifest.json:
    [{"file": "house_01.jpg", "kind": "house"}, ...]
`kind` is the expected outcome: "house" must be accepted, every other kind must be rejected.
The model comes from the usual AI_VISION_* settings, so this tests exactly what the app runs.
Use test photos only: never send a customer's photo to a hosted free tier.
Run it inside the api container so it sees the same settings:
    docker compose exec -T api python /tmp/trial/trial.py /tmp/trial/photos
"""

from __future__ import annotations

import argparse
import collections
import json
import pathlib
import statistics
import time

from app.ai.providers.base import ProviderError, ProviderUnavailable
from app.ai.providers.factory import get_vision_provider
from app.services.guardrails import evaluate


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("photos", type=pathlib.Path)
    ap.add_argument("--limit", type=int, default=0, help="per kind")
    ap.add_argument("--kinds", default="")
    ap.add_argument("--files", default="", help="only these files, comma separated")
    ap.add_argument("--out", type=pathlib.Path, default=None)
    ap.add_argument("--delay", type=float, default=0.0, help="seconds to wait between photos")
    ap.add_argument("--retries", type=int, default=0, help="times to wait 40 s and try again when the service is busy")
    args = ap.parse_args()

    manifest = json.loads((args.photos.parent / "manifest.json").read_text(encoding="utf-8"))
    wanted = set(filter(None, args.kinds.split(",")))
    only = list(filter(None, args.files.split(",")))
    seen: collections.Counter = collections.Counter()
    seen_total = 0
    provider = get_vision_provider()
    print(f"model: {provider.name} / {provider.model}\n")

    rows = []
    for item in manifest:
        kind = item["kind"]
        if only and item["file"] not in only:
            continue
        if wanted and kind not in wanted:
            continue
        if args.limit and seen[kind] >= args.limit:
            continue
        seen[kind] += 1
        data = (args.photos / item["file"]).read_bytes()
        started = time.monotonic()
        if args.delay and seen_total:
            time.sleep(args.delay)
        seen_total += 1
        try:
            for attempt in range(args.retries + 1):
                try:
                    result = provider.check_image(data)
                    break
                except ProviderUnavailable:
                    if attempt == args.retries:
                        raise
                    time.sleep(40)  # a rate limit: wait and try again
        except ProviderError as exc:
            row = {"file": item["file"], "kind": kind, "error": f"{exc.code}: {exc}"}
            print(f"{item['file']:<16} {kind:<10} ERROR {exc.code} {exc}")
            rows.append(row)
            continue
        verdict = evaluate(result.check)
        correct = (not verdict.rejections) if kind == "house" else bool(verdict.rejections)
        row = {
            "file": item["file"],
            "kind": kind,
            "ok": correct,
            "status": verdict.status,
            "rejections": verdict.rejections,
            "warnings": verdict.warnings,
            "building_type": result.check.building_type,
            "confidence": result.check.confidence,
            "seconds": round(time.monotonic() - started, 1),
            "tokens_in": result.input_tokens,
            "tokens_out": result.output_tokens,
        }
        rows.append(row)
        print(
            f"{item['file']:<16} {kind:<10} {'OK ' if correct else 'BAD'} {verdict.status:<24} "
            f"{result.check.building_type:<18} {','.join(verdict.rejections) or '-':<34} "
            f"{row['seconds']:>6}s  {result.input_tokens}/{result.output_tokens} tok"
        )

    scored = [r for r in rows if "ok" in r]
    print("\nper kind (correct / tried):")
    for kind in sorted({r["kind"] for r in rows}):
        k = [r for r in scored if r["kind"] == kind]
        e = [r for r in rows if r["kind"] == kind and "error" in r]
        print(f"  {kind:<11} {sum(r['ok'] for r in k)}/{len(k)}" + (f"  ({len(e)} errors)" if e else ""))
    if scored:
        total = sum(r["ok"] for r in scored)
        times = [r["seconds"] for r in scored]
        print(f"\noverall {total}/{len(scored)}; median {statistics.median(times)}s, max {max(times)}s")
        houses = [r for r in scored if r["kind"] == "house"]
        bad_houses = [r for r in houses if not r["ok"]]
        print(f"good houses turned away: {len(bad_houses)}/{len(houses)}  (the costly mistake)")
        wrong = [r for r in scored if r["kind"] != "house" and not r["ok"]]
        print(f"non-houses let through: {len(wrong)}/{len(scored) - len(houses)}")
    if args.out:
        args.out.write_text(json.dumps(rows, indent=1), encoding="utf-8")


if __name__ == "__main__":
    main()
