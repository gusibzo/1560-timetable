"""Publish the inline bus position and flush timetable dividers together."""
from pathlib import Path
import re
import runpy
import sys

root = Path(sys.argv[1] if len(sys.argv) > 1 else "_site")
runpy.run_path(str(Path(__file__).with_name("build_rev220.py")), run_name="__main__")

for name in ("index.html", "cctv.html", "alarm.html", "timer-records.html"):
    page = root / name
    html = page.read_text(encoding="utf-8")
    if "sw.js?v=220" not in html:
        raise RuntimeError("Missing Rev.220 service worker in " + name)
    if name == "index.html":
        for marker in ('id="khu-location"', 'id="khu-stop"', 'id="rev156-open-at-bus"'):
            if html.count(marker) != 1:
                raise RuntimeError("Missing or duplicate timetable element " + marker)
    html = html.replace("Rev.220", "Rev.221").replace("sw.js?v=220", "sw.js?v=221")
    html = re.sub(r"(channel=\d+&amp;v=)220", r"\g<1>221", html)
    html = html.replace("url.searchParams.set('v', '220');", "url.searchParams.set('v', '221');")
    page.write_text(html, encoding="utf-8")

worker = root / "sw.js"
code = worker.read_text(encoding="utf-8")
if 'REVISION="220"' not in code or "1560-timetable-rev220-v1" not in code:
    raise RuntimeError("Missing Rev.220 offline cache")
code = code.replace("1560-timetable-rev220-v1", "1560-timetable-rev221-v1")
worker.write_text(code.replace('REVISION="220"', 'REVISION="221"'), encoding="utf-8")
