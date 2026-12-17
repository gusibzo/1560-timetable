"""Publish the high-contrast timetable and update the shared offline cache."""
from pathlib import Path
import re
import runpy
import sys

root = Path(sys.argv[1] if len(sys.argv) > 1 else "_site")
tools = Path(__file__).parent
runpy.run_path(str(tools / "build_rev222.py"), run_name="__main__")


def timetable_only(html):
    # Keep the standalone alarm page, manifest shortcut and saved data intact.
    # Remove the timetable link and its old positioning, polling and styling.
    link = r'<a\b[^>]*\bid="alarmQuick"[^>]*>.*?</a>'
    html, n = re.subn(link, "", html, flags=re.S)
    if n != 1:
        raise RuntimeError("Expected one timetable alarm shortcut")
    for tag, identifiers in (
        ("style", ("rev177-alarm-shortcut", "rev178-alarm-above-bus",
                   "rev179-compact-alarm-icon", "rev180-wide-short-alarm",
                   "rev181-right-edge-alarm", "rev182-floating-alarm")),
        ("script", ("rev177-alarm-shortcut-time", "rev182-floating-alarm")),
    ):
        for name in identifiers:
            pattern = rf'<{tag} id="{name}">.*?</{tag}>'
            html, n = re.subn(pattern, "", html, flags=re.S)
            if n != 1:
                raise RuntimeError(f"Expected one {tag} for {name}")

    # Reapply the saved number before paint when the minute, day or tab changes.
    # Observe only direct row replacements, not per-second changes inside cells.
    old = """setInterval(()=>{rev63EnhanceRowButtons();rev63RefreshCalendarButton();},700);
setTimeout(()=>{rev63EnhanceRowButtons();rev63RefreshCalendarButton();},120);"""
    new = """rev63EnhanceRowButtons();
new MutationObserver(rev63EnhanceRowButtons).observe(rowsEl, {childList:true});
window.addEventListener('storage', event => {
  if (!event.key || event.key === rev63BusKey) rev63EnhanceRowButtons();
});
setInterval(rev63RefreshCalendarButton,700);
setTimeout(rev63RefreshCalendarButton,120);"""
    if html.count(old) != 1:
        raise RuntimeError("Unexpected duty-selection setup")
    return html.replace(old, new)


for name in ("index.html", "cctv.html", "alarm.html", "timer-records.html"):
    path = root / name
    html = path.read_text(encoding="utf-8")
    if "sw.js?v=222" not in html:
        raise RuntimeError("Expected the Rev.222 worker in " + name)
    if name == "index.html":
        if any(html.count(part) != 1 for part in (
            'id="schedule-focus"', 'id="rows"', 'id="alarmQuick"', '</body>'
        )):
            raise RuntimeError("Unexpected timetable structure")
        html = timetable_only(html)
        css = (tools / "rev223_board.css").read_text(encoding="utf-8")
        html = html.replace("</body>", '<style id="timetable-board">\n' + css + '</style>\n</body>')
    html = html.replace("Rev.222", "Rev.223").replace("sw.js?v=222", "sw.js?v=223")
    html = re.sub(r"(channel=\d+&amp;v=)222", r"\g<1>223", html)
    html = html.replace("url.searchParams.set('v', '222');", "url.searchParams.set('v', '223');")
    path.write_text(html, encoding="utf-8")

worker = root / "sw.js"
code = worker.read_text(encoding="utf-8")
if 'REVISION="222"' not in code or "1560-timetable-rev222-v1" not in code:
    raise RuntimeError("Expected the Rev.222 cache")
code = code.replace("1560-timetable-rev222-v1", "1560-timetable-rev223-v1")
worker.write_text(code.replace('REVISION="222"', 'REVISION="223"'), encoding="utf-8")
