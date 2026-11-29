"""Publish background arrival recording and restore the GPS arrival time."""
from pathlib import Path
import re
import runpy
import sys

root = Path(sys.argv[1] if len(sys.argv) > 1 else '_site')
base = Path(__file__).with_name('build_rev211.py')
old = sys.argv[:]
try:
    sys.argv = [str(base), str(root)]
    runpy.run_path(str(base), run_name='__main__')
finally:
    sys.argv = old

for name in ['index.html', 'cctv.html', 'alarm.html', 'timer-records.html']:
    page = root / name
    html = page.read_text(encoding='utf-8').replace('Rev.211', 'Rev.212').replace('sw.js?v=211', 'sw.js?v=212')
    html = re.sub(r'(channel=\d+&amp;v=)211', r'\g<1>212', html)
    html = html.replace("url.searchParams.set('v', '211');", "url.searchParams.set('v', '212');")
    page.write_text(html, encoding='utf-8')

sw = root / 'sw.js'
code = sw.read_text(encoding='utf-8').replace('1560-timetable-rev211-v1', '1560-timetable-rev212-v1')
sw.write_text(code.replace('REVISION="211"', 'REVISION="212"'), encoding='utf-8')
