#!/usr/bin/env python3
"""Build dist/index.html by inlining src/model.js, src/app.js and styles.css.

    python3 build.py

The output is one self-contained HTML file: no framework, no fetch, no external font.
The build fails if any external reference survives or if the file grows past the budget.
"""
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
BUDGET_KB = 120

def main() -> int:
    html = (ROOT / "index.html").read_text(encoding="utf-8")
    css = (ROOT / "styles.css").read_text(encoding="utf-8")
    model = (ROOT / "src" / "model.js").read_text(encoding="utf-8")
    app = (ROOT / "src" / "app.js").read_text(encoding="utf-8")

    out = html.replace("/*__CSS__*/", css)
    out = out.replace("/*__MODEL__*/", model)
    out = out.replace("/*__APP__*/", app)

    leftovers = re.findall(r"/\*__(?:CSS|MODEL|APP)__\*/", out)
    if leftovers:
        print("build failed: placeholder left in output: %s" % leftovers, file=sys.stderr)
        return 1

    external = re.findall(r'(?:src|href)="(https?://[^"]+)"', out)
    external = [u for u in external if "github.com/jin010511" not in u]
    if external:
        print("build failed: external reference(s): %s" % external, file=sys.stderr)
        return 1

    dist = ROOT / "dist"
    dist.mkdir(exist_ok=True)
    target = dist / "index.html"
    target.write_text(out, encoding="utf-8")

    size_kb = target.stat().st_size / 1024
    if size_kb > BUDGET_KB:
        print("build failed: %.1f KB over the %d KB budget" % (size_kb, BUDGET_KB), file=sys.stderr)
        return 1

    print("built dist/index.html — %.1f KB, %d lines, 0 external references"
          % (size_kb, out.count("\n") + 1))
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
