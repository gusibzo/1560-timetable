"""Publish synchronized trip arrivals and refresh the offline timetable."""
from pathlib import Path
import re
import runpy
import sys

root = Path(sys.argv[1] if len(sys.argv) > 1 else '_site')
base = Path(__file__).with_name('build_rev214.py')
old = sys.argv[:]
try:
    sys.argv = [str(base), str(root)]
    runpy.run_path(str(base), run_name='__main__')
finally:
    sys.argv = old

for name in ['index.html', 'cctv.html', 'alarm.html', 'timer-records.html']:
    page = root / name
    html = page.read_text(encoding='utf-8').replace('Rev.214', 'Rev.215').replace('sw.js?v=214', 'sw.js?v=215')
    html = re.sub(r'(channel=\d+&amp;v=)214', r'\g<1>215', html)
    html = html.replace("url.searchParams.set('v', '214');", "url.searchParams.set('v', '215');")
    page.write_text(html, encoding='utf-8')

sw = root / 'sw.js'
code = sw.read_text(encoding='utf-8').replace('1560-timetable-rev214-v1', '1560-timetable-rev215-v1')
sw.write_text(code.replace('REVISION="214"', 'REVISION="215"'), encoding='utf-8')
