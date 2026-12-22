/* أدوات مشتركة */
(function () {
  'use strict';

  var API = 'https://worldcup26.ir';

  var cache = { leagues: null, teams: null };

  function getJSON(url, timeoutMs) {
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, timeoutMs || 12000) : null;
    return fetch(url, { signal: ctrl ? ctrl.signal : undefined, headers: { 'Accept': 'application/json' } })
      .then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      })
      .then(function (d) { if (timer) clearTimeout(timer); return d; })
      .catch(function (e) { if (timer) clearTimeout(timer); throw e; });
  }

  function loadData(name) {
    if (cache[name]) return Promise.resolve(cache[name]);
    return getJSON('data/' + name + '.json', 15000).then(function (d) {
      cache[name] = d;
      return d;
    });
  }

  function arName(map, key, fallback) {
    if (!map || !key) return fallback || '';
    var v = map[key];
    return v || fallback || key;
  }

  /* أسماء الأندية: نترجم ما نعرفه، ونبقي الاسم الأصلي كاحتياط */
  function teamName(name) {
    var n = String(name || '').trim();
    if (!n) return '—';
    var map = cache.teams || {};
    if (map[n]) return map[n];
    var m = n.match(/^(.*?)\s+U(\d{2})$/);
    if (m && map[m[1]]) return map[m[1]] + ' تحت ' + m[2];
    return n;
  }

  function leagueName(slug) {
    var list = cache.leagues || [];
    for (var i = 0; i < list.length; i++) if (list[i].slug === slug) return list[i].ar;
    return slug;
  }

  function leagueInfo(slug) {
    var list = cache.leagues || [];
    for (var i = 0; i < list.length; i++) if (list[i].slug === slug) return list[i];
    return { slug: slug, ar: slug, en: slug, prio: 99 };
  }

  /* ---------- الوقت والتاريخ (بتوقيت الزائر) ---------- */
  function makeFmt(opts) {
    try { return new Intl.DateTimeFormat('ar-u-nu-latn', opts); } catch (e) {}
    try { return new Intl.DateTimeFormat('ar', opts); } catch (e) {}
    return null;
  }
  function safeFmt(fmt, d, fallback) {
    if (!fmt) return fallback || d.toLocaleString();
    try { return fmt.format(d); } catch (e) { return fallback || d.toLocaleString(); }
  }
  var timeFmt = makeFmt({ hour: '2-digit', minute: '2-digit', hour12: false });
  var dayFmt = makeFmt({ weekday: 'long', day: 'numeric', month: 'long' });
  var shortDayFmt = makeFmt({ day: 'numeric', month: 'long' });
  var weekdayFmt = makeFmt({ weekday: 'long' });

  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function dayKey(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function fmtTime(iso) { return safeFmt(timeFmt, new Date(iso), ''); }
  function fmtDay(d) { return safeFmt(dayFmt, d, ''); }
  function fmtShortDay(d) { return safeFmt(shortDayFmt, d, ''); }
  function fmtWeekday(d) { return safeFmt(weekdayFmt, d, ''); }

  function dayOffset(key) {
    var now = new Date();
    var today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    var parts = key.split('-');
    var d = new Date(+parts[0], +parts[1] - 1, +parts[2]);
    return Math.round((d - today) / 86400000);
  }

  function dayLabel(key) {
    var off = dayOffset(key);
    if (off === 0) return 'اليوم';
    if (off === 1) return 'غداً';
    if (off === -1) return 'أمس';
    var parts = key.split('-');
    return fmtWeekday(new Date(+parts[0], +parts[1] - 1, +parts[2]));
  }

  function dayDate(key) {
    var parts = key.split('-');
    return fmtShortDay(new Date(+parts[0], +parts[1] - 1, +parts[2]));
  }

  /* ---------- حالة المباراة ---------- */
  var LIVE_STATES = { 'in': 1, 'live': 1 };
  var HALF = { 'STATUS_HALFTIME': 1, 'STATUS_END_PERIOD': 1 };

  function statusOf(comp) {
    var st = (comp && comp.status) || {};
    var type = st.type || {};
    var state = type.state || 'pre';
    var short = type.shortDetail || type.detail || '';
    var label = '';
    var minute = '';
    if (LIVE_STATES[state]) {
      if (HALF[type.name]) label = 'استراحة';
      else if (/^HALF/i.test(short)) label = 'استراحة';
      else label = 'مباشر';
      minute = st.displayClock || '';
      if (!minute && typeof st.clock === 'number') minute = Math.floor(st.clock / 60) + "'";
    } else if (state === 'post') {
      if (/POSTPON/i.test(type.name)) label = 'مؤجلة';
      else if (/CANCEL/i.test(type.name)) label = 'ملغاة';
      else if (/ABANDON/i.test(type.name)) label = 'متوقفة';
      else label = 'انتهت';
    } else {
      if (/POSTPON/i.test(type.name)) label = 'مؤجلة';
      else if (/CANCEL/i.test(type.name)) label = 'ملغاة';
      else if (/DELAY/i.test(type.name)) label = 'متأخرة';
      else label = 'لم تبدأ';
    }
    return { state: state, type: type, short: short, label: label, minute: minute, live: !!LIVE_STATES[state] };
  }

  /* لا تُعد المباراة جارية إلا إذا بدأت حديثاً، حتى لا تُعرض مباريات قديمة عالقة في حالة "مباشر" */
  function statusForComp(comp, dateIso) {
    var st = statusOf(comp);
    if (st.live && dateIso) {
      var age = (Date.now() - new Date(dateIso).getTime()) / 3600000;
      if (!(age >= -0.5 && age <= 5)) {
        st.live = false;
        st.stale = true;
        st.label = 'متوقفة';
        st.minute = '';
      }
    }
    return st;
  }

  function statusFor(ev) {
    var c = ((ev.competitions || [])[0]) || {};
    return statusForComp(c, c.startDate || c.date || ev.date);
  }

  function isLive(ev) {
    return statusFor(ev).live;
  }

  function competitors(ev) {
    var c = (ev.competitions || [])[0] || {};
    var list = c.competitors || [];
    var home = null, away = null;
    for (var i = 0; i < list.length; i++) {
      if (list[i].homeAway === 'home') home = list[i];
      else if (list[i].homeAway === 'away') away = list[i];
    }
    if (!home && list[0]) home = list[0];
    if (!away && list[1]) away = list[1];
    return { home: home, away: away, comp: c };
  }

  function eventDate(ev) {
    var c = (ev.competitions || [])[0] || {};
    return new Date(c.startDate || c.date || ev.date);
  }

  /* ---------- تخزين مؤقت ---------- */
  function storeGet(key) {
    try {
      var raw = localStorage.getItem(key);
      if (!raw) return null;
      return JSON.parse(raw);
    } catch (e) { return null; }
  }
  function storeSet(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* ممتلئ أو محظور */ }
  }

  /* ---------- بناء العناصر ---------- */
  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    if (attrs) {
      for (var k in attrs) {
        if (!Object.prototype.hasOwnProperty.call(attrs, k)) continue;
        var v = attrs[k];
        if (v === null || v === undefined || v === false) continue;
        if (k === 'text') node.textContent = v;
        else if (k === 'html') node.innerHTML = v;
        else if (k === 'class') node.className = v;
        else node.setAttribute(k, v === true ? '' : v);
      }
    }
    (children || []).forEach(function (c) {
      if (c === null || c === undefined) return;
      node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    });
    return node;
  }

  function logoFor(team) {
    var src = (team && (team.logo || (team.team && team.team.logo))) || '';
    if (!src) return el('span', { class: 'logo ph' });
    var img = el('img', { class: 'logo', src: src, alt: '', loading: 'lazy', decoding: 'async' });
    img.addEventListener('error', function () {
      var ph = el('span', { class: 'logo ph' });
      if (img.parentNode) img.parentNode.replaceChild(ph, img);
    });
    return img;
  }

  function param(name) {
    return new URLSearchParams(location.search).get(name) || '';
  }

  window.Kora = {
    API: API,
    getJSON: getJSON,
    loadData: loadData,
    arName: arName,
    teamName: teamName,
    leagueName: leagueName,
    leagueInfo: leagueInfo,
    fmtTime: fmtTime,
    fmtDay: fmtDay,
    dayKey: dayKey,
    dayLabel: dayLabel,
    dayDate: dayDate,
    fmtWeekday: fmtWeekday,
    dayOffset: dayOffset,
    statusOf: statusOf,
    statusFor: statusFor,
    statusForComp: statusForComp,
    isLive: isLive,
    competitors: competitors,
    eventDate: eventDate,
    storeGet: storeGet,
    storeSet: storeSet,
    el: el,
    logoFor: logoFor,
    param: param,
    data: cache
  };
})();
