"""Publish the resilient KMA weather tile and refresh its offline cache."""
from pathlib import Path
import re
import runpy
import sys

root = Path(sys.argv[1] if len(sys.argv) > 1 else '_site')
base = Path(__file__).with_name('build_rev213.py')
old = sys.argv[:]
try:
    sys.argv = [str(base), str(root)]
    runpy.run_path(str(base), run_name='__main__')
finally:
    sys.argv = old

for name in ['index.html', 'cctv.html', 'alarm.html', 'timer-records.html']:
    page = root / name
    html = page.read_text(encoding='utf-8').replace('Rev.213', 'Rev.214').replace('sw.js?v=213', 'sw.js?v=214')
    html = re.sub(r'(channel=\d+&amp;v=)213', r'\g<1>214', html)
    html = html.replace("url.searchParams.set('v', '213');", "url.searchParams.set('v', '214');")
    page.write_text(html, encoding='utf-8')

sw = root / 'sw.js'
code = sw.read_text(encoding='utf-8').replace('1560-timetable-rev213-v1', '1560-timetable-rev214-v1')
sw.write_text(code.replace('REVISION="213"', 'REVISION="214"'), encoding='utf-8')
