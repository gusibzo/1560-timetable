"""Publish map-selected arrival points and refresh the offline timetable."""
from pathlib import Path
import re
import runpy
import sys

root = Path(sys.argv[1] if len(sys.argv) > 1 else '_site')
base = Path(__file__).with_name('build_rev215.py')
old = sys.argv[:]
try:
    sys.argv = [str(base), str(root)]
    runpy.run_path(str(base), run_name='__main__')
finally:
    sys.argv = old

# The existing build chain embeds the timer template and keeps all timetable,
# calendar, weather, alarm, CCTV and recording features in their current order.
index = (root / 'index.html').read_text(encoding='utf-8')
for marker in ['id="tripTimer"', 'id="tripTargetForm"', 'id="tripTargetMap"',
               'id="tripTargetRadius"', 'id="tripTargetRecent"']:
    if index.count(marker) != 1:
        raise RuntimeError('Expected one integrated custom-arrival control: ' + marker)

for name in ['index.html', 'cctv.html', 'alarm.html', 'timer-records.html']:
    page = root / name
    html = page.read_text(encoding='utf-8')
    # The records page has no visible revision label, but every page registers
    # the versioned service worker and must advance to the new cache together.
    if 'sw.js?v=215' not in html:
        raise RuntimeError('Expected the Rev.215 service-worker registration: ' + name)
    html = html.replace('Rev.215', 'Rev.216').replace('sw.js?v=215', 'sw.js?v=216')
    html = re.sub(r'(channel=\d+&amp;v=)215', r'\g<1>216', html)
    html = html.replace("url.searchParams.set('v', '215');", "url.searchParams.set('v', '216');")
    page.write_text(html, encoding='utf-8')

sw = root / 'sw.js'
code = sw.read_text(encoding='utf-8')
if code.count('1560-timetable-rev215-v1') != 1 or code.count('REVISION="215"') != 1:
    raise RuntimeError('Expected the Rev.215 offline cache and service-worker revision')
code = code.replace('1560-timetable-rev215-v1', '1560-timetable-rev216-v1')
sw.write_text(code.replace('REVISION="215"', 'REVISION="216"'), encoding='utf-8')
