"""Keep the timetable available offline on failed updates and weak signals."""
from pathlib import Path
import re
import runpy
import sys

root = Path(sys.argv[1] if len(sys.argv) > 1 else "_site")
tools = Path(__file__).parent
# The charging-delay controls and arrival estimates live in the shared
# rev189_trip_timer.html and rev220_arrival.* sources.
runpy.run_path(str(tools / "build_rev223.py"), run_name="__main__")


def once(source, before, after):
    if source.count(before) != 1:
        raise RuntimeError("Unexpected Rev.223 worker at " + before)
    return source.replace(before, after, 1)


for name in ("index.html", "cctv.html", "alarm.html", "timer-records.html"):
    path = root / name
    html = path.read_text(encoding="utf-8")
    if "sw.js?v=223" not in html:
        raise RuntimeError("Expected the Rev.223 worker in " + name)
    html = html.replace("Rev.223", "Rev.224").replace("sw.js?v=223", "sw.js?v=224")
    html = re.sub(r"(channel=\d+&amp;v=)223", r"\g<1>224", html)
    html = html.replace("url.searchParams.set('v', '223');", "url.searchParams.set('v', '224');")
    path.write_text(html, encoding="utf-8")

worker = root / "sw.js"
code = worker.read_text(encoding="utf-8")
code = once(code, "1560-timetable-rev223-v1", "1560-timetable-rev224-v1")
code = once(code, 'REVISION="223"', 'REVISION="224"')
code = once(code, "try{await cache.addAll(CORE);}catch(_){/* network may be temporarily unavailable */}", """// Without the timetable itself, fail the update: the previous worker and its
    // complete cache stay in use. A missing sound or icon must not discard them.
    const pages=["./","./index.html"];
    await cache.addAll(pages);
    await Promise.allSettled(CORE.filter(path=>!pages.includes(path)).map(path=>cache.add(path)));""")
code = once(code, """    try{
      // Navigation is always network-first so ?v= updates cannot be trapped by an old page.
      const fresh=await fetch(request,{cache:"no-store"});
      if(fresh&&fresh.ok){
        if(request.mode==="navigate"){
          const transformed=await transformNavigationResponse(fresh);
          const key=new Request(navigationKey);
          cache.put(key,transformed.clone()).catch(()=>{});
          return transformed;
        }
        cache.put(request,fresh.clone()).catch(()=>{});
      }
      return fresh;
    }catch(_){""", """    try{
      if(request.mode==="navigate"){
        // Network-first, but a weak signal or a failing server must not hide a saved page.
        const network=(async()=>{
          const fresh=await fetch(request,{cache:"no-store"});
          if(!fresh.ok)return fresh;
          const transformed=await transformNavigationResponse(fresh);
          cache.put(new Request(navigationKey),transformed.clone()).catch(()=>{});
          return transformed;
        })();
        const saved=await cache.match(navigationKey);
        if(!saved)return await network;
        // A response after the limit still refreshes the page for the next visit.
        event.waitUntil(network.catch(()=>{}));
        const fresh=await Promise.race([network,new Promise(resolve=>setTimeout(resolve,NAVIGATION_LIMIT_MS))]);
        return fresh&&fresh.status<500?fresh:await transformNavigationResponse(saved);
      }
      const fresh=await fetch(request,{cache:"no-store"});
      if(fresh&&fresh.ok)cache.put(request,fresh.clone()).catch(()=>{});
      return fresh;
    }catch(_){""")
code = once(code, 'const REVISION="224";', 'const REVISION="224";\nconst NAVIGATION_LIMIT_MS=4000;')
worker.write_text(code, encoding="utf-8")
