// Saved links and previously installed timetable pages enter the same protected recorder.
(() => {
  const old = new URL(location.href);
  const route = old.hash === "#record-B" ? "B" : "A";
  const recorder = new URL("/record/" + route, "https://bus1560-route-recorder.gusibzo.chatgpt.site");
  if (old.searchParams.get("start") === "1") recorder.searchParams.set("start", "1");
  location.replace(recorder.href);
})();
