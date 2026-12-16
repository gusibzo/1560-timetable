"""Add the Kyung Hee gate ETA to the timetable, independent of the GPS timer."""
from pathlib import Path
import re
import runpy
import sys

root = Path(sys.argv[1] if len(sys.argv) > 1 else "_site")
tools = Path(__file__).parent
runpy.run_path(str(tools / "build_rev219.py"), run_name="__main__")


def once(source, before, after):
    if source.count(before) != 1:
        raise RuntimeError("Unexpected Rev.219 layout at " + before)
    return source.replace(before, after, 1)


for name in ("index.html", "cctv.html", "alarm.html", "timer-records.html"):
    path = root / name
    html = path.read_text(encoding="utf-8")
    if "sw.js?v=219" not in html:
        raise RuntimeError("Expected Rev.219 worker in " + name)
    html = html.replace("Rev.219", "Rev.220").replace("sw.js?v=219", "sw.js?v=220")
    html = re.sub(r"(channel=\d+&amp;v=)219", r"\g<1>220", html)
    html = html.replace("url.searchParams.set('v', '219');", "url.searchParams.set('v', '220');")
    if name == "index.html":
        panel = (tools / "rev220_arrival.html").read_text(encoding="utf-8")
        model = (tools / "rev220_arrival.js").read_text(encoding="utf-8")
        # Keep the whole widget, including timetable-only estimates, available offline.
        bar, dialog = panel.split("<!-- dialog -->")
        boundary = '<script id="trip-records-core">'
        html = once(html, boundary, bar + boundary)
        routes = '<div class="rev110-bus-routes">'
        shortcut = ('<button type="button" id="khu-menu" aria-haspopup="dialog" '
                    'aria-controls="khu-dialog">경희대 도착 예상 · 차량 지정</button>')
        html = once(html, routes, shortcut + "\n    " + routes)
        dialog = once(dialog, "/* arrival model */", model)
        html = once(html, "</body>", dialog + "\n</body>")
    path.write_text(html, encoding="utf-8")

worker = root / "sw.js"
code = worker.read_text(encoding="utf-8")
code = once(code, "1560-timetable-rev219-v1", "1560-timetable-rev220-v1")
code = once(code, 'REVISION="219"', 'REVISION="220"')
origin = "if(url.origin!==self.location.origin)return;"
code = once(code, origin, origin + '''
  // A route publication may include positions. Never serve them from the app cache.
  if (url.pathname.startsWith(new URL("./route-video-data/", self.registration.scope).pathname)) {
    event.respondWith(fetch(request, {cache: "no-store"}));
    return;
  }''')
worker.write_text(code, encoding="utf-8")
