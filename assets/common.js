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

  /* ---------- الوقت والتاريخ ----------
     الوعد المكتوب في تذييل الصفحة ووصفها: "الأوقات معروضة بتوقيت جهازك".
     لذلك نحدّد منطقة الزائر مرة واحدة ونستعملها في العرض (Intl) وفي تجميع
     المباريات حسب اليوم (dayKey) معاً، حتى لا يقع تاريخ في يوم والوقت المعروض
     في يوم آخر. لو تعذّر الحصول عليها نرجع إلى توقيت الجهاز الافتراضي. */
  var TZ = (function () {
    try { return new Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) { return ''; }
  })();

  function makeFmt(opts) {
    var o = {}, k;
    for (k in opts) if (Object.prototype.hasOwnProperty.call(opts, k)) o[k] = opts[k];
    if (TZ) o.timeZone = TZ;
    try { return new Intl.DateTimeFormat('ar-u-nu-latn', o); } catch (e) {}
    try { return new Intl.DateTimeFormat('ar', o); } catch (e) {}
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
  /* أرقام لاتينية دائماً: مفتاح اليوم يُبنى منها */
  var partsFmt = (function () {
    try {
      return new Intl.DateTimeFormat('en-CA', {
        timeZone: TZ || undefined, year: 'numeric', month: '2-digit', day: '2-digit'
      });
    } catch (e) { return null; }
  })();

  function pad(n) { return n < 10 ? '0' + n : '' + n; }

  /* يوم المباراة في منطقة الزائر نفسها التي نعرض بها الوقت */
  function dayKey(d) {
    if (partsFmt && partsFmt.formatToParts) {
      try {
        var p = {}, i, list = partsFmt.formatToParts(d);
        for (i = 0; i < list.length; i++) p[list[i].type] = list[i].value;
        if (p.year && p.month && p.day) return p.year + '-' + p.month + '-' + p.day;
      } catch (e) { /* نرجع للحساب المحلي */ }
    }
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  function fmtTime(iso) { return safeFmt(timeFmt, new Date(iso), ''); }
  function fmtDay(d) { return safeFmt(dayFmt, d, ''); }
  function fmtShortDay(d) { return safeFmt(shortDayFmt, d, ''); }
  function fmtWeekday(d) { return safeFmt(weekdayFmt, d, ''); }

  /* تاريخ تقويمي لمفتاح يوم: منتصف نهار UTC حتى يُقرأ في أي منطقة كما هو */
  function dateOfKey(key) {
    var parts = key.split('-');
    return new Date(Date.UTC(+parts[0], +parts[1] - 1, +parts[2], 12));
  }
  function keyNumber(key) {
    var parts = key.split('-');
    return Date.UTC(+parts[0], +parts[1] - 1, +parts[2]);
  }

  function dayOffset(key) {
    return Math.round((keyNumber(key) - keyNumber(dayKey(new Date()))) / 86400000);
  }

  function dayLabel(key) {
    var off = dayOffset(key);
    if (off === 0) return 'اليوم';
    if (off === 1) return 'غداً';
    if (off === -1) return 'أمس';
    return fmtWeekday(dateOfKey(key));
  }

  function dayDate(key) {
    return fmtShortDay(dateOfKey(key));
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
    /* نستعمل الموعد المؤكد إن وُجد، حتى لا تُعتبر مباراة مؤجلة "متوقفة" */
    return statusForComp(c, ev.__date || c.startDate || c.date || ev.date);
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
    /* __date: الموعد الذي أكده المصدر الثاني للتحقق */
    return new Date(ev.__date || c.startDate || c.date || ev.date);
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

  /* ---------- التحقق من مواعيد المباريات القادمة بمصدر ثانٍ ----------
     مصدر البيانات الأساسي قد يحفظ مواعيد مبدئية للجولات القادمة (كل مباريات
     الجولة في نفس التوقيت) ولا يحدّثها بعد أن يعلن المنظم التوقيت النهائي.
     نتحقق هنا من تقويم ESPN (نفس مزوّد البيانات الأصلي) ونستعمل تاريخه عند
     وجود المباراة، ونعلّم المباريات التي لم يؤكدها بـ"الموعد مؤقت". */
  var VERIFY_API = 'https://site.api.espn.com/apis/site/v2/sports/soccer/all/scoreboard?dates=';
  var VERIFY_TTL = 45 * 60 * 1000;   /* صلاحية كاش التحقق */
  var VERIFY_DAYS = 9;               /* أيام التحقق القادمة */

  function leagueIdOf(ev) {
    var m = String((ev && ev.uid) || '').match(/l:(\d+)/);
    if (m) return m[1];
    var c = (ev && ev.competitions && ev.competitions[0]) || {};
    m = String(c.uid || '').match(/l:(\d+)/);
    return m ? m[1] : '';
  }

  /* مفتاح اليوم بصيغة YYYYMMDD في منطقة الزائر، نفس منطقة التجميع */
  function ymd(d) { return dayKey(d).replace(/-/g, ''); }
  /* إضافة أيام إلى مفتاح يوم بحساب تقويمي صرف، بلا تأثير التوقيت الصيفي */
  function addDayKey(key, n) {
    var p = key.split('-');
    var d = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2]) + n * 86400000);
    return d.getUTCFullYear() + pad(d.getUTCMonth() + 1) + pad(d.getUTCDate());
  }

  /* جلب تقويم يوم واحد من المصدر الثاني، مخزَّن في المتصفح.
     ملاحظة: تقويم ESPN يقسّم الأيام بتوقيت الساحل الشرقي الأمريكي، لا بتوقيت
     الزائر، لذلك قد يقع لقاء الساعة ٠٠:٣٠ UTC في يوم ESPN السابق. نغطي ذلك
     بسؤال يوم إضافي قبل كل يوم مطلوب (انظر verifyEvents). */
  function espnDay(key) {
    var cacheKey = 'kora:espn:' + key;
    var rec = storeGet(cacheKey);
    if (rec && rec.t && rec.e && Date.now() - rec.t < VERIFY_TTL) return Promise.resolve(rec.e);
    return getJSON(VERIFY_API + key, 15000).then(function (d) {
      var map = {};
      var list = (d && d.events) || [];
      for (var i = 0; i < list.length; i++) {
        var e = list[i];
        var c = (e.competitions || [])[0] || {};
        var date = c.date || c.startDate || e.date;
        if (e.id && date) map[e.id] = { d: date, l: leagueIdOf(e) };
      }
      storeSet(cacheKey, { t: Date.now(), e: map });
      return map;
    }).catch(function () {
      /* فشل الطلب: نستعمل آخر نسخة معروفة بدل إظهار المواعيد المبدئية */
      if (rec && rec.e) return rec.e;
      return null;
    });
  }

  function isPre(ev) {
    var c = (ev.competitions || [])[0] || {};
    return statusOf(c).state === 'pre';
  }

  /* events: مصفوفة أحداث بصيغة المزوّد. opts.span: أيام حول تاريخ كل مباراة،
     opts.window: التحقق من الأيام القادمة كلها بدل تواريخ المباريات فقط. */
  function verifyEvents(events, opts) {
    opts = opts || {};
    var keys = {};
    var list = events || [];
    if (opts.window) {
      var todayKey = dayKey(new Date());
      /* يوم للخلف لتغطية تقسيم ESPN بتوقيت الساحل الشرقي */
      for (var i = -1; i <= (opts.window || VERIFY_DAYS); i++) keys[addDayKey(todayKey, i)] = 1;
    } else {
      var span = opts.span || 0;
      for (var j = 0; j < list.length; j++) {
        if (!isPre(list[j])) continue;
        var d0 = dayKey(eventDate(list[j]));
        for (var k = -span; k <= span; k++) keys[addDayKey(d0, k)] = 1;
      }
    }
    var all = Object.keys(keys);
    if (!all.length) return Promise.resolve({ corrected: 0, flagged: 0 });

    var done = {};
    /* بالتوازي: الطلبات المتسلسلة كانت تجعل التصحيح يتأخر ثوانيَ بعد أول رسم */
    var chain = Promise.all(all.map(function (key) {
      return espnDay(key).then(function (m) { done[key] = m; }, function () { done[key] = null; });
    }));

    return chain.then(function () {
      var index = {}, covered = {}, got = 0;
      Object.keys(done).forEach(function (key) {
        var m = done[key];
        if (!m) return;
        got++;
        Object.keys(m).forEach(function (id) {
          index[id] = m[id];
          if (m[id].l) covered[m[id].l] = 1;
        });
      });

      /* عدّ المباريات في كل (منافسة، يوم) وبأي توقيت: جولة كل مبارياتها في
         نفس الدقيقة تماماً مؤشر على موعد مبدئي لم يُحدَّث */
      var slots = {};
      for (var i = 0; i < list.length; i++) {
        if (!isPre(list[i])) continue;
        var k = leagueIdOf(list[i]) + '|' + ymd(eventDate(list[i])) + '|' + eventDate(list[i]).toISOString();
        slots[k] = (slots[k] || 0) + 1;
      }

      var corrected = 0, flagged = 0;
      for (var j = 0; j < list.length; j++) {
        var ev = list[j];
        if (!isPre(ev)) continue;
        var hit = index[ev.id];
        if (hit) {
          var before = eventDate(ev).getTime();
          ev.__date = hit.d;
          ev.__prov = false;
          if (new Date(hit.d).getTime() !== before) corrected++;
          continue;
        }
        var lg = leagueIdOf(ev);
        var slotKey = lg + '|' + ymd(eventDate(ev)) + '|' + eventDate(ev).toISOString();
        var sameSlot = slots[slotKey] >= 3;   /* كل الجولة في نفس الدقيقة */
        if (covered[lg] || sameSlot) {
          ev.__prov = true;
          flagged++;
        }
      }
      return { corrected: corrected, flagged: flagged, unavailable: got === 0 };
    });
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
    verifyEvents: verifyEvents,
    storeGet: storeGet,
    storeSet: storeSet,
    el: el,
    logoFor: logoFor,
    param: param,
    data: cache
  };
})();
