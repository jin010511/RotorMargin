#!/usr/bin/env python3
"""Package the submission ZIP from the repository files.

    python3 tools/make_zip.py [output.zip]

The archive carries the built page, its sources, the tests, the screenshot tools and
the screenshots, so a judge can rebuild and re-check everything from one download.
"""
DEFAULT_NAME = "rotormargin-submission.zip"

PATHS = [
    "README.md",
    "LICENSE",
    "REVIEW.md",
    "SUBMISSION.md",
    "index.html",
    "styles.css",
    "build.py",
    "src/app.js",
    "src/model.js",
    "tests/test_rotormargin.py",
    "tools/shots.py",
    "tools/shot_phone_verdict.py",
    "screens/01-freestyle-verdict.png",
    "screens/02-camera-drone.png",
    "screens/03-no-hover.png",
    "screens/04-calibration.png",
    "screens/05-endurance-12in.png",
    "screens/06-phone.png",
    "screens/07-levers.png",
    "screens/08-band-curve.png",
    "screens/thumbnail-3x2.png",
    "dist/index.html",
]


def main(out_name: str = DEFAULT_NAME) -> int:
    import sys
    import zipfile
    from pathlib import Path

    root = Path(__file__).resolve().parents[1]
    target = root / out_name
    with zipfile.ZipFile(target, "w", zipfile.ZIP_DEFLATED) as z:
        for rel in PATHS:
            path = root / rel
            if not path.exists():
                print("missing: %s" % rel, file=sys.stderr)
                return 1
            z.write(path, rel)
    print("wrote %s — %.2f MB, %d files" % (out_name, target.stat().st_size / 1e6, len(PATHS)))
    return 0


if __name__ == "__main__":
    import sys

    raise SystemExit(main(sys.argv[1] if len(sys.argv) > 1 else DEFAULT_NAME))
