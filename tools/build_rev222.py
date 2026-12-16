"""Add a reversible large timetable view to the existing sticky header."""
from pathlib import Path
import re
import runpy
import sys

root = Path(sys.argv[1] if len(sys.argv) > 1 else "_site")
runpy.run_path(str(Path(__file__).with_name("build_rev221.py")), run_name="__main__")

for name in ("index.html", "cctv.html", "alarm.html", "timer-records.html"):
    page = root / name
    html = page.read_text(encoding="utf-8")
    if "sw.js?v=221" not in html:
        raise RuntimeError("Missing Rev.221 service worker in " + name)
    if name == "index.html":
        fragment = Path(__file__).with_name("rev222_focus.html").read_text(encoding="utf-8")
        style, button = fragment.split("<!-- control -->")
        badge = '<b>Rev.221 · APP</b><br>'
        if html.count(badge) != 1 or html.count("</body>") != 1:
            raise RuntimeError("Expected one revision badge and one page body")
        html = html.replace(badge, button.strip()).replace("</body>", style + "</body>")
    html = html.replace("Rev.221", "Rev.222").replace("sw.js?v=221", "sw.js?v=222")
    html = re.sub(r"(channel=\d+&amp;v=)221", r"\g<1>222", html)
    html = html.replace("url.searchParams.set('v', '221');", "url.searchParams.set('v', '222');")
    page.write_text(html, encoding="utf-8")

worker = root / "sw.js"
code = worker.read_text(encoding="utf-8")
if 'REVISION="221"' not in code or "1560-timetable-rev221-v1" not in code:
    raise RuntimeError("Missing Rev.221 offline cache")
code = code.replace("1560-timetable-rev221-v1", "1560-timetable-rev222-v1")
worker.write_text(code.replace('REVISION="221"', 'REVISION="222"'), encoding="utf-8")
