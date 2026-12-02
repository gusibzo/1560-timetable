"""Publish compact arrival/location controls and refresh the offline timetable."""
from pathlib import Path
import re
import runpy
import sys

root = Path(sys.argv[1] if len(sys.argv) > 1 else '_site')
base = Path(__file__).with_name('build_rev216.py')
old = sys.argv[:]
try:
    sys.argv = [str(base), str(root)]
    runpy.run_path(str(base), run_name='__main__')
finally:
    sys.argv = old

for name in ['index.html', 'cctv.html', 'alarm.html', 'timer-records.html']:
    page = root / name
    html = page.read_text(encoding='utf-8')
    if 'sw.js?v=216' not in html:
        raise RuntimeError('Expected the Rev.216 service-worker registration: ' + name)
    html = html.replace('Rev.216', 'Rev.217').replace('sw.js?v=216', 'sw.js?v=217')
    html = re.sub(r'(channel=\d+&amp;v=)216', r'\g<1>217', html)
    html = html.replace("url.searchParams.set('v', '216');", "url.searchParams.set('v', '217');")
    page.write_text(html, encoding='utf-8')

sw = root / 'sw.js'
code = sw.read_text(encoding='utf-8')
if code.count('1560-timetable-rev216-v1') != 1 or code.count('REVISION="216"') != 1:
    raise RuntimeError('Expected the Rev.216 offline cache and service-worker revision')
code = code.replace('1560-timetable-rev216-v1', '1560-timetable-rev217-v1')
sw.write_text(code.replace('REVISION="216"', 'REVISION="217"'), encoding='utf-8')
