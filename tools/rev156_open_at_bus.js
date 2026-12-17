/* Keep a row's top divider flush with the lower edge of the sticky header. */
(() => {
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  const header = document.querySelector('.sticky-head');
  const wrap = document.querySelector('main.wrap');
  const rows = document.querySelector('#rows');
  if (!header || !wrap) return;
  const headings = rows?.parentElement?.tHead;

  let generation = 0, timer, touching = false, scrolling = false, pinned = null;
  const cancel = () => { generation++; };
  for (const name of ['pointerdown', 'touchstart', 'wheel', 'keydown']) {
    window.addEventListener(name, cancel, {passive:true});
  }

  // The real column headings stick below the compact bar. Use the same
  // measured edge for opening, taps, snapping, and restoring the full view.
  function headerEdge(style) {
    const edge = (parseFloat(style.top) || 0) + header.getBoundingClientRect().height;
    if (!expanded || !headings) return edge;
    const offset = edge + 'px';
    if (headings.style.top !== offset) headings.style.top = offset;
    return edge + headings.getBoundingClientRect().height;
  }

  function rule() {
    if (document.hidden || touching || document.body?.style.overflow === 'hidden' ||
        document.querySelector('dialog[open]') || window.visualViewport?.scale > 1) return null;
    const style = getComputedStyle(header);
    if (style.position === 'static') return null; // Custom arrival settings are open.
    const edge = headerEdge(style);
    return edge < window.innerHeight - 44 ? edge : null;
  }

  function align(row, edge) {
    if (!row || edge == null) return;
    const top = Math.max(0, window.scrollY + row.getBoundingClientRect().top - edge);
    // Subtract the existing spacer without collapsing it under the user's finger.
    let space = document.getElementById('rev156-open-space');
    if (!space) {
      space = document.createElement('div');
      space.id = 'rev156-open-space';
      space.setAttribute('aria-hidden', 'true');
      space.style.pointerEvents = 'none';
      wrap.appendChild(space);
    }
    const scroller = document.scrollingElement || document.documentElement;
    const height = scroller.scrollHeight - (parseFloat(space.style.height) || 0);
    const needed = Math.max(0, Math.ceil(top + window.innerHeight - height)) + 'px';
    if (space.style.height !== needed) space.style.height = needed;
    pinned = row;
    // The browser rounds scroll positions to physical pixels.
    if (Math.abs(top - window.scrollY) > 0.6) {
      window.scrollTo({top, left:window.scrollX, behavior:'instant'});
    }
  }

  const focusButton = document.getElementById('schedule-focus');
  let expanded = false, originalIndex = -1, originalDay;

  function showDuty(row, edge) {
    if (expanded && row && edge != null) {
      // Include earlier buses when the current duty is close to the end.
      const bottom = rows.lastElementChild.getBoundingClientRect().bottom;
      const available = window.innerHeight - edge;
      while (row.previousElementSibling &&
             bottom - row.previousElementSibling.getBoundingClientRect().top <= available) {
        row = row.previousElementSibling;
      }
    }
    align(row, edge);
  }

  if (focusButton && rows) {
    focusButton.addEventListener('click', () => {
      cancel();
      clearTimeout(timer);
      scrolling = false;
      pinned = null;
      const before = headerEdge(getComputedStyle(header));
      const list = Array.from(rows.children);
      const first = list.findIndex(row => row.getBoundingClientRect().bottom > before + 1);
      const day = document.body?.dataset.day;
      const previous = day === originalDay ? list[originalIndex] : null;
      const rect = previous?.getBoundingClientRect();
      const visible = rect && rect.bottom > before && rect.top < window.innerHeight;
      expanded = header.classList.toggle('schedule-focus');
      focusButton.setAttribute('aria-pressed', String(expanded));
      focusButton.querySelector('span').textContent = expanded ? '원래 화면' : '시간표 크게';
      if (expanded) {
        originalIndex = first;
        originalDay = day;
      }
      // The minute refresh replaces all tr nodes. Resolve the index against the current table.
      const index = !expanded && visible ? originalIndex : Math.max(0, first);
      const current = generation;
      const position = () => {
        if (current === generation) showDuty(rows.children[index], rule());
      };
      position();
      requestAnimationFrame(position);
    });
  }

  function onOpen() {
    if (document.hidden) return;
    const current = ++generation;
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (current !== generation || document.hidden) return;
      if (typeof rev23SyncCounter === 'function') rev23SyncCounter();
      const marker = document.querySelector('.grid tbody td.next > .time, .grid tbody .next-ext');
      showDuty(marker?.closest('tr'), rule());
    }));
  }
  window.addEventListener('pageshow', onOpen);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) return onOpen();
    // Switching apps can interrupt a swipe before the touchend is dispatched.
    touching = scrolling = false;
    clearTimeout(timer);
    cancel();
  });
  if (document.readyState === 'complete') onOpen();
  if (!rows) return;

  function settle() {
    clearTimeout(timer);
    if (!scrolling || touching) return;
    scrolling = false;
    const edge = rule();
    if (edge == null || !rows.children.length) return;
    const first = rows.firstElementChild.getBoundingClientRect();
    const last = rows.lastElementChild.getBoundingClientRect();
    // Leave the day tabs, column headings and everything below the table accessible.
    if (edge < first.top - 12 || edge > last.top + last.height / 2) return;
    let closest, distance = Infinity;
    for (const row of rows.children) {
      const delta = Math.abs(row.getBoundingClientRect().top - edge);
      if (delta < distance) { closest = row; distance = delta; }
    }
    align(closest, edge);
  }

  function schedule() {
    clearTimeout(timer);
    if (scrolling && !touching) timer = setTimeout(settle, 180);
  }
  window.addEventListener('scroll', () => {
    pinned = null;
    scrolling = true;
    schedule();
  }, {passive:true});
  document.addEventListener('scrollend', settle);
  window.addEventListener('touchstart', () => { touching = true; }, {passive:true});
  for (const name of ['touchend','touchcancel']) {
    window.addEventListener(name, event => {
      touching = event.touches.length > 0;
      schedule();
    }, {passive:true});
  }

  // A duty selection should bring that row to the rule without changing any trip.
  rows.addEventListener('click', event => {
    const button = event.target.closest('.rev63-row-btn');
    if (!button) return;
    const current = generation;
    requestAnimationFrame(() => {
      if (current === generation && button.isConnected && button.getAttribute('aria-pressed') === 'true') {
        showDuty(button.closest('tr'), rule());
      }
    });
  }, true);

  // A long station name, a reservation or a new bus icon may change the heights.
  if (typeof ResizeObserver === 'function') {
    const observer = new ResizeObserver(() => {
      if (expanded) headerEdge(getComputedStyle(header));
      if (pinned?.isConnected && !scrolling) align(pinned, rule());
    });
    observer.observe(header);
    observer.observe(rows);
    if (headings) observer.observe(headings);
  }
})();
