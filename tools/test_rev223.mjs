import { readFileSync } from 'node:fs';
import { strict as assert } from 'node:assert';
import vm from 'node:vm';

const html = readFileSync((process.argv[2] || '_site') + '/index.html', 'utf8');
assert.doesNotMatch(html, /alarmQuick|alarm-dock|rev182-floating-alarm|rev177-alarm-shortcut-time/);
const css = html.match(/<style id="timetable-board">([\s\S]*?)<\/style>/)?.[1];
assert.match(css, /--duty:\s*#eaff00;/);
assert.match(css, /tr\.rev63-row-selected > td\s*\{\s*--cell: var\(--duty\)/);
assert.match(css, /\.schedule-focus ~ \.board \.grid thead\s*\{\s*position: sticky/);
const bus = css.match(/td\.next > \.time\s*\{([^}]*)\}/)?.[1];
assert.match(bus, /background:\s*#edfa0b url\("\.\/icons\/bus-marker-neon\.png"\)/);
assert.match(bus, /color:\s*#0f293f !important/);

// Exercise the actual timetable selector with a changing set of duty rows.
const from = html.indexOf('const rev63BusKey=');
const end = html.indexOf('setInterval(rev63RefreshCalendarButton,', from);
assert.ok(from > 0 && end > from);
const store = new Map();
const listeners = {};
const rowsEl = {};
let redraw, cells;
function rebuild(count) {
  cells = Array.from({length:count}, (_, i) => ({
    textContent: String(i+1),
    classList: { toggle(name, on) { this[name] = on; } },
    closest() { return this; },
    querySelector() { return this.button; },
    appendChild(button) { this.button = button; }
  }));
  redraw?.();
}
const selected = () => cells.filter(c => c.classList['rev63-row-selected']).map(c => c.button.textContent);
const tap = n => cells[n-1].button.click({preventDefault(){},stopPropagation(){}});
rebuild(13);
vm.runInNewContext(html.slice(from, end), {
  rowsEl,
  window: {addEventListener(name, callback) { listeners[name] = callback; }},
  localStorage: {getItem:key=>store.get(key), setItem:(k,v)=>store.set(k,v), removeItem:k=>store.delete(k)},
  document: {
    querySelectorAll() { return cells; },
    createElement() { return {dataset:{}, setAttribute(k,v){this[k]=v;}, addEventListener(k,v){this[k]=v;}}; }
  },
  MutationObserver:class {
    constructor(fn) { redraw = fn; }
    observe(target,options) { assert.equal(target,rowsEl); assert.equal(options.childList,true); assert.ok(!options.subtree); }
  }
});
tap(12);
assert.deepEqual(selected(), ['12']);
rebuild(13);
assert.deepEqual(selected(), ['12'], 'Minute refresh must retain the selected duty');
rebuild(8);
assert.deepEqual(selected(), [], 'Never substitute a different duty on a shorter schedule');
rebuild(13);
assert.deepEqual(selected(), ['12'], 'Restore the same duty on return');
tap(9);
assert.deepEqual(selected(), ['9']);
assert.equal(cells[8].button['aria-pressed'], 'true');
tap(9);
assert.deepEqual(selected(), []);
store.set('1560-selected-bus-v1','5');
listeners.storage({key:'1560-selected-bus-v1'});
assert.deepEqual(selected(), ['5']);
console.log('Rev223: alarm-free board, sticky headings and persistent fluorescent duty selection passed');
