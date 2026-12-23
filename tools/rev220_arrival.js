// Use the app's Korean date, holiday calendar and current seasonal timetable.
// A timetable row is a duty number. GBIS identifies a vehicle by route and plate.
const KhuArrival = (() => {
  'use strict';
  const minute = 60000;
  const validRoute = route => route === 'A' || route === 'B';
  const validPlate = value => typeof value === 'string' && /^\d{4}$/.test(value);
  const fresh = (at, now) => Number.isFinite(at) && now - at <= 3 * minute && at <= now + minute;
  const dayKey = date => date.getDay() === 0 || calendarInfo(date).holidays.length
    ? 'sunday' : date.getDay() === 6 ? 'saturday' : 'weekday';

  function clock(at, now) {
    const d = new TimetableDate(at);
    const tomorrow = dateKey(d) > dateKey(new TimetableDate(now));
    return (tomorrow ? '내일 ' : '') + fmt(d.getHours() * 60 + d.getMinutes());
  }

  function remaining(at, now) {
    const minutes = Math.ceil((at - now) / minute);
    if (minutes <= 0) return '도착 확인 중';
    return '약 ' + (minutes >= 60 ? Math.floor(minutes / 60) + '시간 ' : '') +
      (minutes % 60 ? minutes % 60 + '분 ' : '') + '후';
  }

  function scheduled(no, now) {
    // Last trips arrive after midnight. The +강남역 time belongs to the return leg.
    for (const offset of [-1, 0]) {
      const day = new TimetableDate(now);
      day.setDate(day.getDate() + offset);
      const key = dayKey(day);
      const row = DATA[key].rows.find(r => r.no === no);
      if (!row) continue;
      const times = row.t;
      for (let i = 0; i < times.length; i++) {
        if (!times[i]) continue;
        const start = day.setHours(...times[i].split(':').map(Number), 0, 0);
        // Combine the weekday trip guide and the first two / last run exceptions.
        const short = key !== 'weekday' || (i === 0 && no <= 2) || i === 1 || !times.slice(i + 1).some(Boolean);
        const eta = start + (short ? 150 : 160) * minute;
        if (eta > now) return {start, eta, trip: i + 1, previous: offset === -1};
      }
    }
    return null;
  }

  // The feed never reported the final stop for the observed vehicles: it dropped
  // them at the stop before the gate. Remember only what this open page has seen.
  const seen = new Map();
  const arrivalWindow = 10 * minute;

  // Time already spent at one stop counts against the remaining estimate.
  function firstSeen(route, bus, at, beforeGate) {
    const id = route + bus.vehicle, old = seen.get(id);
    if (old && !old.arrivedAt && old.seq === bus.seq && at >= old.at && at - old.last <= 10 * minute) {
      old.last = at;
      return old.at;
    }
    if (old && at < old.last) return at; // An older published snapshot is not a new position.
    seen.set(id, {vehicle: bus.vehicle, seq: bus.seq, at, last: at, beforeGate, arrivedAt: 0});
    return at;
  }

  function arrivals(route, at, matches) {
    const result = new Map();
    for (const [id, item] of seen) {
      if (id[0] !== route) continue;
      if (matches.has(item.vehicle)) { item.arrivedAt = 0; continue; }
      // A long gap says nothing about when the vehicle reached the gate.
      if (!item.arrivedAt && item.beforeGate && at > item.last && at - item.last <= 3 * minute) item.arrivedAt = at;
      if (item.arrivedAt && at >= item.arrivedAt && at - item.arrivedAt <= arrivalWindow) result.set(item.vehicle, item.arrivedAt);
    }
    return result;
  }

  // The position feed has no official ETA. Interpolate the timetable's two
  // published legs separately. Wider-spaced expressway points and Seoul
  // segments receive double weight relative to local stop intervals.
  function profile(route, stops) {
    if (!validRoute(route) || !Array.isArray(stops) ||
        !stops.every((s, i) => s && Number.isInteger(s.seq) && Number.isInteger(s.id) &&
          typeof s.name === 'string' && (!i || stops[i - 1].seq < s.seq))) return null;
    const index = id => stops.findIndex(s => s.id === id);
    const start = index(203000125); // 경희대학교, outbound
    const enter = index(277103364); // 수원신갈TG, outbound
    const mark = index(route === 'A' ? 121000945 : 121001343); // 신논현역 / 매헌시민의숲
    const turn = stops.findIndex(s => s.turn === true);
    const leave = index(277103365); // 수원신갈TG, return
    const gate = index(228000723);  // 경희대정문 29038
    if (!(0 <= start && start < enter && enter < mark && mark < turn && turn < leave && leave < gate) ||
        stops.filter(s => s.turn === true).length !== 1) return null;
    const weight = i => i + Math.max(0, Math.min(i, leave) - enter);
    const anchor = route === 'A' ? 70 : 65;
    const bySeq = new Map(stops.map((s, i) => [s.seq, i]));
    return (bus, at, total) => {
      const i = bySeq.get(bus.seq);
      if (i === undefined || i > gate || (bus.stationId != null && bus.stationId !== stops[i].id)) return null;
      const base = {vehicle: bus.vehicle, seq: bus.seq, stop: stops[i].name};
      if (i < start) return {...base, state: '출발 전'};
      if (i === gate) {
        firstSeen(route, bus, at, true);
        return {...base, state: '정문 부근'};
      }
      const minutesLeft = i => Math.max(1, Math.round(i < mark
        ? total - anchor * (weight(i) - weight(start)) / (weight(mark) - weight(start))
        : (total - anchor) * (weight(gate) - weight(i)) / (weight(gate) - weight(mark))));
      const since = firstSeen(route, bus, at, i === gate - 1);
      // A bus waiting at the origin has not started. Elsewhere it cannot be
      // closer than its next stop, however long it has been standing still.
      const eta = i === start ? at + minutesLeft(i) * minute
        : Math.max(since + minutesLeft(i) * minute, at + minutesLeft(i + 1) * minute);
      return {...base, state: i < turn ? '강남 경유' : '경희대 방면', eta};
    };
  }

  function positions(route, file, live, now) {
    if (file?.route !== route) return null;
    const locate = profile(route, file.stops);
    if (!locate) return null;
    const sources = [
      {data: live?.route === route ? live : null, published: false},
      {data: file.observation, published: true}
    ].map(s => ({...s, at: Date.parse(s.data?.at)}))
      .filter(s => Array.isArray(s.data?.buses) && fresh(s.at, now))
      .sort((a,b) => b.at - a.at);
    if (!sources.length) return null;
    const {data, at, published} = sources[0];
    const serviceDate = new TimetableDate(at);
    if (serviceDate.getHours() < 4) serviceDate.setDate(serviceDate.getDate() - 1);
    const total = dayKey(serviceDate) === 'weekday' ? 160 : 150;
    const matches = new Map();
    for (const bus of data.buses) {
      if (!validPlate(bus?.vehicle)) continue;
      // A duplicated suffix or a changed stop ID must never select another bus.
      const unique = !matches.has(bus.vehicle) && (published || Number.isInteger(bus.stationId));
      matches.set(bus.vehicle, unique ? locate(bus, at, total) : null);
    }
    const list = [...matches.values()].filter(Boolean).sort((a, b) => b.seq - a.seq);
    return {route, at, list, matches, published, arrivals: arrivals(route, at, matches)};
  }
  return {validRoute, validPlate, fresh, clock, remaining, scheduled, positions};
})();
