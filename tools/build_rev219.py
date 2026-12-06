"""Move both web recording entries to the access-controlled recorder."""
import json
from pathlib import Path
import re
import runpy
import sys

root = Path(sys.argv[1] if len(sys.argv) > 1 else "_site")
runpy.run_path(str(Path(__file__).with_name("build_rev218.py")), run_name="__main__")

for name in ["index.html", "cctv.html", "alarm.html", "timer-records.html"]:
    page = root / name
    html = page.read_text(encoding="utf-8")
    if "sw.js?v=218" not in html:
        raise RuntimeError("Missing Rev.218 service worker in " + name)
    html = html.replace("Rev.218", "Rev.219").replace("sw.js?v=218", "sw.js?v=219")
    html = re.sub(r"(channel=\d+&amp;v=)218", r"\g<1>219", html)
    html = html.replace("url.searchParams.set('v', '218');", "url.searchParams.set('v', '219');")
    if name == "index.html":
        for route in "AB":
            old = f'href="./route-video.html?start=1#record-{route}" data-route-video="{route}">●'
            if html.count(old) != 1:
                raise RuntimeError("Missing original recording link for 1560" + route)
            href = f"https://bus1560-route-recorder.gusibzo.chatgpt.site/record/{route}?start=1"
            html = html.replace(old, f'href="{href}" data-route-video="{route}" title="승인 사용자 전용">🔒')
    page.write_text(html, encoding="utf-8")

worker = root / "sw.js"
code = worker.read_text(encoding="utf-8")
core = re.search(r"^const CORE=(\[[^\n]+\]);$", code, re.MULTILINE)
origin_check = "if(url.origin!==self.location.origin)return;"
if not core or code.count(origin_check) != 1 or 'REVISION="218"' not in code:
    raise RuntimeError("Unexpected Rev.218 service worker")
assets = [asset for asset in json.loads(core[1])
          if not asset.startswith(("./route-video", "./vendor/mediabunny-"))]
code = code[:core.start(1)] + json.dumps(assets, separators=(",", ":")) + code[core.end(1):]
code = code.replace("1560-timetable-rev218-v1", "1560-timetable-rev219-v1").replace('REVISION="218"', 'REVISION="219"')
code = code.replace(origin_check, origin_check + '''
  // Never open the former public recorder from the offline cache.
  if (["./route-video.html", "./route-video.js", "./route-video-link.js"].some(
      path => url.pathname === new URL(path, self.registration.scope).pathname)) {
    event.respondWith(fetch(request, {cache: "no-store"}));
    return;
  }''')
worker.write_text(code, encoding="utf-8")
