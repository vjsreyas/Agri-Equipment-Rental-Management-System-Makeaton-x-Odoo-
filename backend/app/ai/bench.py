"""`make stt-bench`: audio in ./bench/ -> each STT adapter -> extractor -> accuracy vs expected JSON.

Layout: bench/<name>.(ogg|wav|mp3|m4a|opus) + bench/<name>.json with the expected fields, e.g.
  {"village": "Rampur", "area_value": 12, "area_unit": "bigha", "crop": "soybean", "service": "seed_drill"}
Fake mode runs only the fake adapter (audio files may hold plain-text transcripts). Live mode runs every provider that has a key.
"""
import asyncio
import json
import sys
import time
from datetime import date
from pathlib import Path

from app import ai
from app.ai.base import Catalogue, parse_extraction
from app.core.config import settings
from app.core.enums import LandUnit, ServiceCode

FIELDS = ("village", "area_value", "area_unit", "crop", "service")
KEYS = {"sarvam": "sarvam_api_key", "whisper": "openai_api_key", "gemini": "gemini_api_key"}
MIME = {".ogg": "audio/ogg", ".opus": "audio/ogg", ".wav": "audio/wav", ".mp3": "audio/mpeg", ".m4a": "audio/mp4"}


def same(a, b) -> bool:
    if a is None or b is None:
        return a is None and b is None
    try:
        return float(a) == float(b)
    except (TypeError, ValueError):
        return str(a).strip().lower() == str(b).strip().lower()


async def run(folder: Path) -> int:
    clips = sorted(p for p in folder.iterdir() if p.suffix.lower() in MIME and p.with_suffix(".json").exists())
    if not clips:
        print(f"No audio+json pairs in {folder}. See bench/README.md.")
        return 1
    providers = ["fake"] if settings.ai_mode != "live" else [n for n in ai.STT_NAMES if getattr(settings, KEYS[n])]
    cat = Catalogue(today=date.today(), services=[s.value for s in ServiceCode], units=[u.value for u in LandUnit],
                    villages=[v for p in clips for v in [json.loads(p.with_suffix(".json").read_text()).get("village")] if v])
    extractor = ai.get_extractor()
    print(f"mode={settings.ai_mode} clips={len(clips)} providers={providers}\n")
    print(f"{'provider':<10}{'clip':<24}{'ok':>4}/{len(FIELDS)}  {'secs':>5}  misses")
    totals: dict[str, list[int]] = {}
    for prov in providers:
        stt = ai.get_stt(None if prov == "fake" else prov)
        for clip in clips:
            expected = json.loads(clip.with_suffix(".json").read_text())
            t0 = time.perf_counter()
            try:
                text = await stt.transcribe(clip.read_bytes(), MIME[clip.suffix.lower()])
                ex = parse_extraction(await extractor.extract_raw(text, cat))
            except Exception as e:  # noqa: BLE001
                print(f"{prov:<10}{clip.name:<24} ERROR {e}")
                totals.setdefault(prov, []).extend([0] * len(FIELDS))
                continue
            got = {f: (getattr(ex, f).value if ex else None) for f in FIELDS}
            hits = [same(got[f], expected.get(f)) for f in FIELDS]
            totals.setdefault(prov, []).extend(int(h) for h in hits)
            miss = ", ".join(f"{f}={got[f]!r}!={expected.get(f)!r}" for f, h in zip(FIELDS, hits) if not h)
            print(f"{prov:<10}{clip.name:<24}{sum(hits):>4}/{len(FIELDS)}  {time.perf_counter() - t0:>5.1f}  {miss}")
    print("\nExtracted-JSON accuracy:")
    for prov, v in totals.items():
        print(f"  {prov:<10}{100 * sum(v) / len(v):5.1f}%  ({sum(v)}/{len(v)} fields)")
    return 0


if __name__ == "__main__":
    sys.exit(asyncio.run(run(Path(sys.argv[1] if len(sys.argv) > 1 else "/bench"))))
