// Some older timetable revisions still load this link adapter.
for (const link of document.querySelectorAll("[data-route-video]")) {
  const route = link.dataset.routeVideo === "A" ? "A" : "B";
  link.href = "https://bus1560-route-recorder.gusibzo.chatgpt.site/record/" + route + "?start=1";
}
