/* KMA observations only. Position stays in this browser. */
(() => {
  function weatherCondition(code, isDay) {
    const sun = '<g stroke="#c87900" stroke-width="2.5" stroke-linecap="round"><path d="M24 3v5m0 32v5M3 24h5m32 0h5M9 9l4 4m22 22 4 4M9 39l4-4m22-22 4-4"/><circle cx="24" cy="24" r="11" fill="#ffe45c"/></g>';
    const moon = '<path d="M33 5a19 19 0 1 0 10 28A18 18 0 0 1 33 5Z" fill="#fff3a3" stroke="#a07720" stroke-width="2"/>';
    const cloud = '<path d="M12 35h25a8 8 0 0 0 0-16 12 12 0 0 0-23-3A10 10 0 0 0 12 35Z" fill="#fff" stroke="#5687ae" stroke-width="2.5"/>';
    let art, label;
    if (!Number.isInteger(code)) return {svg:'', label:''};
    if (code === 0 || code === 1 || code === 2) {
      if (isDay !== 0 && isDay !== 1) return {svg:'', label:''};
      art = isDay ? sun : moon;
      label = code === 0 ? '맑음' : code === 1 ? '대체로 맑음' : '구름 조금';
      if (!isDay) label += ' · 밤';
      if (code === 2) art = '<g transform="translate(-3 -5) scale(.85)">' + art + '</g>' + cloud;
    } else if (code === 3) { art = cloud; label = '흐림';
    } else if ([45,48].includes(code)) {
      art = cloud + '<path d="M6 40h36M11 45h28" stroke="#6689a7" stroke-width="3" stroke-linecap="round"/>'; label = '안개';
    } else if ([51,53,55,56,57,61,63,65,66,67,80,81,82].includes(code)) {
      art = cloud + '<path d="m15 39-3 6m14-6-3 6m14-6-3 6" stroke="#1261d2" stroke-width="3" stroke-linecap="round"/>'; label = '비';
    } else if ([71,73,75,77,85,86].includes(code)) {
      art = cloud + '<g fill="#205fad"><circle cx="13" cy="42" r="2.5"/><circle cx="25" cy="44" r="2.5"/><circle cx="37" cy="41" r="2.5"/></g>'; label = '눈';
    } else if ([95,96,97,99].includes(code)) {
      art = cloud + '<path d="m25 32-9 9h8l-3 7 13-12h-9l3-4Z" fill="#ffcd19" stroke="#9d6500" stroke-width="1"/>'; label = '뇌우';
    } else return {svg:'', label:''};
    return {svg:'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" focusable="false">' + art + '</svg>', label};
  }
  const button = document.getElementById('outdoorTempBtn');
  const value = document.getElementById('outdoorTempValue');
  const source = document.getElementById('outdoorTempSource');
  const icon = document.getElementById('outdoorWeatherIcon');
  const liveUrl = 'https://timetable-kma-feed.gusibzo.chatgpt.site/api/kma';
  const publishedUrl = './weather/kma.json';
  const storageKey = '1560-kma-observations-v1';
  const pollInterval = 5 * 60000;
  const MAX_AGE = 45 * 60 * 1000;
  let busy = false, retryTimer = null, failures = 0, problem = '';
  let refreshAfterResume = false, lastFetch = 0, displayExpiresAt = 0;
  let embedded = null, saved = null;
  try { embedded = JSON.parse(document.getElementById('kmaInitialSnapshot')?.textContent || 'null'); } catch (_) {}
  function fresh(time, maxAge = MAX_AGE) {
    const age = Date.now() - time;
    return Number.isFinite(time) && age >= -5 * 60 * 1000 && age <= maxAge;
  }
  // Cache public observations only. GPS coordinates never enter storage.
  try {
    saved = JSON.parse(localStorage.getItem(storageKey) || 'null');
  } catch (_) {}
  function distance(a, b) {
    const rad = Math.PI / 180;
    const x = (a.longitude - b.longitude) * Math.cos((a.latitude + b.latitude) * rad / 2);
    return Math.hypot(x, a.latitude - b.latitude) * 111;
  }
  function validPoint(point) {
    return Number.isFinite(point?.latitude) && Math.abs(point.latitude) <= 90
      && Number.isFinite(point.longitude) && Math.abs(point.longitude) <= 180;
  }
  function nearest(records, coords, maxAge, maxKm) {
    return records.filter(row => validPoint(row) && fresh(row.observedAt, maxAge))
      .map(row => ({...row, km:distance(coords, row)})).filter(row => row.km <= maxKm)
      .sort((a,b) => a.km - b.km)[0];
  }
  // KMA's 5 km Lambert grid. Match the containing cell, including on a
  // boundary between two cells. GPS is used only on the phone.
  function localReading(data, coords) {
    if (coords.accuracy > 1000 || !Array.isArray(data.cells)) return null;
    const rad = Math.PI / 180;
    const tangent = lat => Math.tan(Math.PI / 4 + lat * rad / 2);
    const n = Math.log(Math.cos(30*rad) / Math.cos(60*rad)) / Math.log(tangent(60) / tangent(30));
    const scale = 6371.00877 / 5 * tangent(30) ** n * Math.cos(30*rad) / n;
    const radius = scale / tangent(coords.latitude) ** n;
    const angle = (coords.longitude - 126) * rad * n;
    const x = Math.round(43 + radius * Math.sin(angle));
    const y = Math.round(136 + scale / tangent(38) ** n - radius * Math.cos(angle));
    return data.cells.find(row => row && row.x === x && row.y === y
      && fresh(row.observedAt,30*60000) && validTemperature(row));
  }
  function validTemperature(row) {
    return Number.isFinite(row?.temperature) && Math.abs(row.temperature) <= 60;
  }
  function readingAt(data, coords) {
    const local = localReading(data, coords);
    if (local) return {row:local, source:'동네'};
    const station = nearest(data.stations.filter(validTemperature),coords,MAX_AGE,30);
    return station ? {row:station, source:'관측소'} : null;
  }
  function isDay(coords) {
    // Solar elevation, including the usual sunrise/sunset refraction allowance.
    const now = new Date(), rad = Math.PI / 180;
    const day = (Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate()) - Date.UTC(now.getUTCFullYear(),0,0)) / 86400000;
    const hour = now.getUTCHours() + now.getUTCMinutes() / 60;
    const g = 2 * Math.PI / 365 * (day - 1 + (hour - 12) / 24);
    const eq = 229.18 * (.000075 + .001868*Math.cos(g) - .032077*Math.sin(g) - .014615*Math.cos(2*g) - .040849*Math.sin(2*g));
    const dec = .006918 - .399912*Math.cos(g) + .070257*Math.sin(g) - .006758*Math.cos(2*g) + .000907*Math.sin(2*g) - .002697*Math.cos(3*g) + .00148*Math.sin(3*g);
    const angle = (((hour*60 + 4*coords.longitude + eq) % 1440) / 4 - 180) * rad;
    return Math.sin(coords.latitude*rad)*Math.sin(dec) + Math.cos(coords.latitude*rad)*Math.cos(dec)*Math.cos(angle) > Math.sin(-.833*rad) ? 1 : 0;
  }
  function conditionFor(description, coords) {
    let code;
    if (/뇌|천둥|번개/.test(description)) code = 95;
    else if (/눈|진눈깨비/.test(description)) code = 73;
    else if (/비|소나기|이슬비/.test(description)) code = 61;
    else if (/안개|박무|연무/.test(description)) code = 45;
    else if (/흐림/.test(description)) code = 3;
    else if (/구름많음/.test(description)) code = 2;
    else if (/구름조금/.test(description)) code = 1;
    else if (/맑음/.test(description)) code = 0;
    return weatherCondition(code, isDay(coords));
  }
  function state(text, detail, condition, caption = '') {
    if (source) source.textContent = caption;
    value.textContent = text;
    icon.innerHTML = condition?.svg || '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" focusable="false"><path d="M18 29V10a6 6 0 0 1 12 0v19a10 10 0 1 1-12 0Z" fill="#fff" stroke="#286290" stroke-width="3"/><path d="M24 15v19" stroke="#e54848" stroke-width="5" stroke-linecap="round"/><circle cx="24" cy="37" r="5" fill="#e54848"/></svg>';
    icon.hidden = false;
    const action = problem ? ' · 눌러서 원인 확인 및 다시 시도' : ' · 기상청 날씨누리 열기, 새 창';
    button.title = detail + action;
    button.setAttribute('aria-label', detail + action);
    button.setAttribute('aria-haspopup', problem ? 'dialog' : 'false');
  }
  function usablePosition(position) {
    const coords = position.coords;
    return validPoint(coords) && Number.isFinite(coords.accuracy) && coords.accuracy >= 0 && coords.accuracy <= 5000
      && fresh(position.timestamp,60000);
  }
  function locate(options) {
    return new Promise((resolve,reject) => {
      if (!navigator.geolocation) return reject({code:0});
      navigator.geolocation.getCurrentPosition(resolve,reject,
        options);
    });
  }
  async function quickPosition() {
    let coarse;
    try {
      const position = await locate({enableHighAccuracy:false,maximumAge:60000,timeout:2500});
      if (usablePosition(position)) {
        if (position.coords.accuracy <= 1000) return position;
        coarse = position;
      }
    } catch (error) { if (error.code === 1 || error.code === 0) throw error; }
    try {
      const position = await locate({enableHighAccuracy:true,maximumAge:30000,timeout:5000});
      if (usablePosition(position) && (!coarse || position.coords.accuracy < coarse.coords.accuracy)) return position;
    } catch (error) { if (!coarse || error.code === 1) throw error; }
    if (coarse && usablePosition(coarse)) return coarse;
    throw {code:'position'};
  }
  function isSnapshot(data) {
    return data?.schema === 1 && data.source === '기상청 날씨누리'
      && Array.isArray(data.stations) && Array.isArray(data.conditions);
  }
  function validSnapshot(data) {
    return isSnapshot(data) && fresh(data.fetchedAt);
  }
  async function readSnapshot(url, timeoutMs) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(url, {signal:controller.signal, cache:'no-store', credentials:'omit'});
      if (response.ok) return await response.json();
    } catch (_) {
      // A network, timeout or JSON error affects only this source.
    } finally { clearTimeout(timer); }
    return null;
  }
  function bestReading(snapshots, coords) {
    const matches = [];
    for (const data of snapshots) {
      if (!validSnapshot(data)) continue;
      const reading = readingAt(data,coords);
      if (reading) matches.push({...reading,data});
    }
    // Prefer this cell, then the nearest station. For the same place use the
    // newest observation, even when the older response arrives last.
    return matches.sort((a,b) => Number(b.source === '동네') - Number(a.source === '동네')
      || (a.row.km ?? 0) - (b.row.km ?? 0) || b.row.observedAt - a.row.observedAt
      || b.data.fetchedAt - a.data.fetchedAt)[0];
  }
  function showReading(reading, coords) {
    const {row, data} = reading;
    const sky = nearest(data.conditions,coords,90*60000,70);
    const condition = sky ? conditionFor(sky.description,coords) : null;
    const time = new Intl.DateTimeFormat('ko-KR',{hour:'2-digit',minute:'2-digit',hour12:false,timeZone:'Asia/Seoul'}).format(new Date(row.observedAt));
    const text = row.temperature.toFixed(1) + '°C';
    const origin = reading.source === '동네' ? '기상청 날씨누리 현재 위치 동네 기온' :
      '기상청 ' + row.name + ' 관측소 기온 (현재 위치에서 약 ' + row.km.toFixed(1) + 'km)';
    const detail = origin + ' ' + text + ' · ' + time + ' 기준'
      + (sky && condition?.label ? ' · 날씨 그림: ' + sky.name + ' ' + sky.description : '');
    const dialog = document.getElementById('weatherProblem');
    if (dialog?.open) dialog.close();
    problem = '';
    displayExpiresAt = Math.min(data.fetchedAt + MAX_AGE, row.observedAt + (reading.source === '동네' ? 30*60000 : MAX_AGE));
    button.dataset.weatherState = 'ready';
    state(text,detail,condition,reading.source + ' ' + time);
    if (saved !== data) {
      saved = data;
      try { localStorage.setItem(storageKey,JSON.stringify(data)); } catch (_) {}
    }
  }
  function retryLater() {
    const delays = [15000, 30000, 60000, 120000];
    const delay = delays[Math.min(failures++,delays.length - 1)];
    retryTimer = setTimeout(() => { retryTimer = null; load(true); }, delay);
  }
  async function load(forceRefresh = false) {
    if (busy || document.hidden) return;
    busy = true;
    if (retryTimer) { clearTimeout(retryTimer); retryTimer = null; }
    try {
      if (Date.now() > displayExpiresAt) state('--°C','현재 위치의 기온을 확인하고 있어요',null,'확인 중');
      const snapshots = [embedded, saved];
      const cold = !snapshots.some(validSnapshot);
      // A phone reopening an old page starts both independent reads alongside
      // GPS. Either source can paint without waiting for the slower one.
      const positionRequest = quickPosition();
      const live = cold ? readSnapshot(liveUrl,18000) : null;
      const published = cold ? readSnapshot(publishedUrl,7000) : null;
      const position = await positionRequest;
      const coords = position.coords;
      const initial = bestReading(snapshots,coords);
      if (initial) {
        showReading(initial,coords);
        if (forceRefresh !== true && Date.now() - lastFetch < pollInterval) return;
      } else {
        displayExpiresAt = 0;
        state('--°C','현재 위치의 최신 관측자료를 확인하고 있어요',null,'확인 중');
      }
      async function receive(request) {
        const data = await request;
        if (!isSnapshot(data)) return false;
        snapshots.push(data);
        if (!validSnapshot(data) || !readingAt(data,coords)) return false;
        if (!document.hidden && fresh(position.timestamp,60000)) {
          showReading(bestReading(snapshots,coords),coords);
        }
        return true;
      }
      const liveResult = receive(live || readSnapshot(liveUrl,18000));
      let updated;
      if (!initial) {
        const results = await Promise.all([liveResult, receive(published || readSnapshot(publishedUrl,7000))]);
        updated = results.some(Boolean);
      } else {
        updated = await liveResult || await receive(readSnapshot(publishedUrl,7000));
      }
      if (document.hidden) return;
      if (!fresh(position.timestamp,60000)) { refreshAfterResume = true; return; }
      const current = bestReading(snapshots,coords);
      if (!current) {
        const reason = snapshots.some(validSnapshot) ? 'nearby' : snapshots.some(isSnapshot) ? 'stale' : 'network';
        throw {code:reason};
      }
      showReading(current,coords);
      if (updated) {
        lastFetch = Date.now();
        failures = 0;
      } else {
        retryLater();
      }
    } catch (error) {
      displayExpiresAt = 0;
      const denied = error.code === 1;
      const locationFailed = error.code === 'position' || [0,2,3].includes(error.code);
      button.dataset.weatherState = denied ? 'permission' : 'unavailable';
      if (denied) {
        problem = '이 사이트의 위치 권한을 허용한 뒤 다시 확인해 주세요.';
      } else if (locationFailed) {
        problem = '현재 위치를 확인하지 못했어요. 휴대폰의 위치를 켠 뒤 다시 확인해 주세요.';
      } else if (error.code === 'stale') {
        problem = '받아 둔 기온 자료가 오래되어 새 자료의 자동 갱신을 기다리고 있어요.';
      } else if (error.code === 'nearby') {
        problem = '현재 위치 주변의 최신 기온이 아직 없어요. 잠시 후 자동으로 다시 확인해요.';
      } else {
        problem = '기온 자료에 연결하지 못했어요. 연결이 돌아오면 자동으로 다시 확인해요.';
      }
      const explanation = document.getElementById('weatherProblemText');
      if (explanation) explanation.textContent = problem;
      state('--°C',problem,null,denied || locationFailed ? '위치 확인' : '갱신 대기');
      if (!denied) retryLater();
    } finally {
      busy = false;
      if (refreshAfterResume) {
        refreshAfterResume = false;
        load(true);
      }
    }
  }
  button.addEventListener('click', event => {
    if (!problem || event.button > 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const dialog = document.getElementById('weatherProblem');
    const text = document.getElementById('weatherProblemText');
    if (text) text.textContent = problem;
    if (dialog && !dialog.open) dialog.showModal();
  });
  document.getElementById('weatherTryAgain')?.addEventListener('click', () => {
    document.getElementById('weatherProblem')?.close();
    failures = 0; load(true);
  });
  document.getElementById('weatherProblemClose')?.addEventListener('click', () => document.getElementById('weatherProblem')?.close());
  load();
  setInterval(() => load(true),pollInterval);
  function resume() {
    if (document.hidden) return;
    if (busy) refreshAfterResume = true;
    else load(true);
  }
  document.addEventListener('visibilitychange',resume);
  window.addEventListener('pageshow',event => { if (event?.persisted) resume(); else load(); });
  window.addEventListener('online',resume);
})();
