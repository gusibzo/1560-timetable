"""Show the local KMA current temperature and the time of the reading."""
from pathlib import Path
import re
import runpy
import sys

root = Path(sys.argv[1] if len(sys.argv) > 1 else '_site')
base = Path(__file__).with_name('build_rev212.py')
old = sys.argv[:]
try:
    sys.argv = [str(base), str(root)]
    runpy.run_path(str(base), run_name='__main__')
finally:
    sys.argv = old

for name in ['index.html', 'cctv.html', 'alarm.html', 'timer-records.html']:
    page = root / name
    html = page.read_text(encoding='utf-8').replace('Rev.212', 'Rev.213').replace('sw.js?v=212', 'sw.js?v=213')
    html = re.sub(r'(channel=\d+&amp;v=)212', r'\g<1>213', html)
    html = html.replace("url.searchParams.set('v', '212');", "url.searchParams.set('v', '213');")
    if name == 'index.html':
        tile = 'id="outdoorTempValue">--°C</strong></span></a>'
        if html.count(tile) != 1:
            raise RuntimeError('Expected one weather tile')
        html = html.replace(tile, tile.replace('</a>', '<small id="outdoorTempSource"></small></a>'))
    page.write_text(html, encoding='utf-8')

sw = root / 'sw.js'
code = sw.read_text(encoding='utf-8').replace('1560-timetable-rev212-v2', '1560-timetable-rev213-v1')
sw.write_text(code.replace('REVISION="212"', 'REVISION="213"'), encoding='utf-8')
