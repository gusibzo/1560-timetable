"""Add a saved four-season header label without changing timetable data."""
from pathlib import Path
import re
import runpy
import sys

root = Path(sys.argv[1] if len(sys.argv) > 1 else '_site')
base = Path(__file__).with_name('build_rev217.py')
old = sys.argv[:]
try:
    sys.argv = [str(base), str(root)]
    runpy.run_path(str(base), run_name='__main__')
finally:
    sys.argv = old

index = root / 'index.html'
html = index.read_text(encoding='utf-8')
old_label = '<small id="season-label">여름</small>'
new_label = '''<small class="season-control"><button type="button" id="season-button" aria-haspopup="dialog" aria-controls="season-dialog" aria-expanded="false" aria-label="계절 표시 선택"><span id="season-label">여름</span><span aria-hidden="true">▾</span></button></small>'''
if html.count(old_label) != 1 or html.count('</body>') != 1:
    raise RuntimeError('Expected one header season label and document body')
html = html.replace(old_label, new_label, 1)
picker = Path(__file__).with_name('rev218_season_picker.html').read_text(encoding='utf-8')
html = html.replace('</body>', picker + '\n</body>', 1)
index.write_text(html, encoding='utf-8')

for name in ['index.html', 'cctv.html', 'alarm.html', 'timer-records.html']:
    page = root / name
    html = page.read_text(encoding='utf-8')
    if 'sw.js?v=217' not in html:
        raise RuntimeError('Expected the Rev.217 service-worker registration: ' + name)
    html = html.replace('Rev.217', 'Rev.218').replace('sw.js?v=217', 'sw.js?v=218')
    html = re.sub(r'(channel=\d+&amp;v=)217', r'\g<1>218', html)
    html = html.replace("url.searchParams.set('v', '217');", "url.searchParams.set('v', '218');")
    page.write_text(html, encoding='utf-8')

sw = root / 'sw.js'
code = sw.read_text(encoding='utf-8')
if code.count('1560-timetable-rev217-v1') != 1 or code.count('REVISION="217"') != 1:
    raise RuntimeError('Expected the Rev.217 offline cache and service-worker revision')
code = code.replace('1560-timetable-rev217-v1', '1560-timetable-rev218-v1')
sw.write_text(code.replace('REVISION="217"', 'REVISION="218"'), encoding='utf-8')
