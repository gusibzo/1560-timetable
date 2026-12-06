import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";

const root = new URL("../", import.meta.url);
const read = name => readFileSync(new URL(name, root), "utf8");
const origin = "https://bus1560-route-recorder.gusibzo.chatgpt.site";
const bridge = read("route-video.js");
const fallback = read("route-video.html");
assert.doesNotMatch(fallback, /<canvas|MediaRecorder|captureStream|<button/);
for (const route of ["A", "B"]) {
  const target = origin + "/record/" + route;
  assert.ok(fallback.includes('href="' + target + '?start=1"'));
  for (const auto of [false, true]) {
    const href = "https://gusibzo.github.io/1560-timetable/route-video.html?" +
      (auto ? "start=1&" : "") + "unused=data#record-" + route;
    let destination;
    runInNewContext(bridge, {URL, location: {href, replace(url) { destination = url; }}});
    assert.equal(destination, target + (auto ? "?start=1" : ""));
  }
  const link = {dataset: {routeVideo: route}};
  runInNewContext(read("route-video-link.js"), {document: {querySelectorAll() { return [link]; }}});
  assert.equal(link.href, target + "?start=1");
}
console.log("Both public entries forward to protected recording, including old bookmarks.");
