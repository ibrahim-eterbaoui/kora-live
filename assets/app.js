/* الصفحة الرئيسية: مباريات اليوم والمباشر والقادمة */
(function () {
  'use strict';

  var K = window.Kora;
  var WINDOW_BACK = 3;   /* أيام للخلف لجلب النتائج */
  var WINDOW_FWD = 9;    /* أيام للأمام للمباريات القادمة */

  var state = {
    tab: 'today',
    events: {},      /* slug -> [events] */
    fetchedAt: {},   /* slug -> ms */
    leagues: [],
    updatedAt: 0,
    ready: false,
    verified: false,    /* تم التحقق من المواعيد قبل أول رسم */
    verifyNote: false   /* تعذّر التحقق من المواعيد مع المصدر الثاني */
  };

  var content = document.getElementById('content');
  var tabsEl = document.getElementById('tabs');
  var updatedEl = document.getElementById('updated');
  var titleEl = document.getElementById('viewTitle');
  var refreshBtn = document.getElementById('refresh');

  function dstr(d) { return K.dayKey(d).replace(/-/g, ''); }

  function hasLive(slug) {
    var list = state.events[slug] || [];
    for (var i = 0; i < list.length; i++) if (K.isLive(list[i])) return true;
    return false;
  }

  function ttlFor(slug) { return hasLive(slug) ? 20000 : 180000; }

  function loadOne(slug, force) {
    var t = state.fetchedAt[slug] || 0;
    if (!force && Date.now() - t < ttlFor(slug)) return Promise.resolve();
    var now = new Date();
    var from = new Date(now.getFullYear(), now.getMonth(), now.getDate() - WINDOW_BACK);
    var to = new Date(now.getFullYear(), now.getMonth(), now.getDate() + WINDOW_FWD);
    var url = K.API + '/get/soccer/' + encodeURIComponent(slug) + '/fixtures?from=' + dstr(from) + '&to=' + dstr(to) + '&limit=200';
    return K.getJSON(url, 15000).then(function (d) {
      var list = (d && d.events) || [];
      /* نحافظ على المواعيد التي أكّدها المصدر الثاني: التحديث الدوري للمباريات
         الجارية يعيد بيانات المزوّد المبدئية، وبدون هذا يعود اللقاء إلى يومه
         وتوقيته المبدئيين فتتغيّر قائمة اليوم من جديد */
      var known = {};
      (state.events[slug] || []).forEach(function (e) {
        if (e && e.__date) known[e.id] = { d: e.__date, p: e.__prov };
      });
      for (var i = 0; i < list.length; i++) {
        var k = known[list[i].id];
        if (k) { list[i].__date = k.d; list[i].__prov = k.p; }
      }
      state.events[slug] = list;
      state.fetchedAt[slug] = Date.now();
    }).catch(function () {
      /* نحتفظ بالنسخة القديمة عند فشل الشبكة */
    });
  }

  function pool(items, limit, worker) {
    var i = 0;
    function next() {
      if (i >= items.length) return Promise.resolve();
      var item = items[i++];
      return worker(item).then(next, next);
    }
    var runners = [];
    for (var k = 0; k < Math.min(limit, items.length); k++) runners.push(next());
    return Promise.all(runners);
  }

  var renderTimer = null;
  function scheduleRender() {
    if (renderTimer) return;
    renderTimer = setTimeout(function () {
      renderTimer = null;
      render();
    }, 120);
  }

  /* ---------------- جمع البيانات ---------------- */
  function allEvents() {
    var out = [];
    state.leagues.forEach(function (lg) {
      var list = state.events[lg.slug] || [];
      for (var i = 0; i < list.length; i++) {
        out.push({ ev: list[i], slug: lg.slug, lg: lg });
      }
    });
    return out;
  }

  function offsetOf(item) {
    return K.dayOffset(K.dayKey(K.eventDate(item.ev)));
  }

  function statusOfItem(item) {
    return K.statusFor(item.ev);
  }

  /* مباريات لم تبدأ بعد: نتحقق من مواعيدها مع مصدر ثانٍ */
  function preEvents() {
    return allEvents().filter(function (it) { return statusOfItem(it).state === 'pre'; })
      .map(function (it) { return it.ev; });
  }

  /* ---------------- الرسم ---------------- */
  function matchRow(item, opts) {
    var ev = item.ev;
    var c = K.competitors(ev);
    var st = K.statusForComp(c.comp, c.comp.startDate || c.comp.date || ev.date);
    var d = K.eventDate(ev);
    var home = c.home, away = c.away;
    var homeName = K.teamName(home && home.team ? (home.team.displayName || home.team.name) : '');
    var awayName = K.teamName(away && away.team ? (away.team.displayName || away.team.name) : '');
    var hs = home && home.score !== undefined && home.score !== null && home.score !== '' ? String(home.score) : '';
    var as = away && away.score !== undefined && away.score !== null && away.score !== '' ? String(away.score) : '';

    var timeTop, timeSub = '';
    if (st.live) {
      timeTop = st.minute || st.label;
      timeSub = st.minute && st.minute !== st.label ? st.label : 'مباشر';
    } else if (st.state === 'post') {
      timeTop = st.label;
      timeSub = '';
    } else {
      timeTop = K.fmtTime(d);
      timeSub = st.label === 'لم تبدأ' ? (opts && opts.daySub ? opts.daySub : '') : st.label;
    }

    var showScore = st.live || st.state === 'post' || st.stale;
    var cellKids = [
      K.el('span', { class: 'st' }, [
        st.live ? K.el('i', { class: 'live-dot' }) : null,
        document.createTextNode(timeTop || '—')
      ]),
      timeSub ? K.el('span', { text: timeSub }) : null
    ];
    /* الموعد لم يؤكده المصدر الثاني بعد */
    if (!st.live && st.state === 'pre' && ev.__prov) {
      cellKids.push(K.el('span', {
        class: 'prov',
        title: 'الموعد مؤقت: لم يؤكده المصدر بعد وقد يتغير',
        text: 'مؤقت'
      }));
    }
    var timeCell = K.el('div', { class: 'match-time' }, cellKids);

    function teamRow(team, name, score, isLoser) {
      return K.el('div', { class: 'team' + (isLoser ? ' loser' : '') }, [
        K.logoFor(team),
        K.el('span', { class: 'nm', dir: 'auto', title: name, text: name }),
        K.el('span', { class: 'sc', text: showScore ? (score !== '' ? score : '0') : '' })
      ]);
    }

    var homeWinner = home && home.winner === true;
    var awayWinner = away && away.winner === true;
    var finished = st.state === 'post';

    var row = K.el('a', {
      class: 'match' + (st.live ? ' is-live' : ''),
      href: 'match.html?league=' + encodeURIComponent(item.slug) + '&id=' + encodeURIComponent(ev.id)
    }, [
      K.el('div', { class: 'match-inner' }, [
        K.el('div', { class: 'teams' }, [
          teamRow(home, homeName, hs, finished && awayWinner && !homeWinner),
          teamRow(away, awayName, as, finished && homeWinner && !awayWinner)
        ]),
        timeCell
      ])
    ]);
    return row;
  }

  function leagueGroup(slug, items, opts) {
    var lg = K.leagueInfo(slug);
    var head = K.el('div', { class: 'league-head' }, [
      K.el('span', { class: 'league-badge', text: '⚽' }),
      K.el('div', { class: 'league-name' }, [
        K.el('a', { href: 'standings.html?league=' + encodeURIComponent(slug), title: lg.en || '', text: lg.ar || slug })
      ]),
      K.el('span', { class: 'league-count', text: items.length + ' مباراة' })
    ]);
    var box = K.el('div', { class: 'league' }, [head]);
    items.forEach(function (item) { box.appendChild(matchRow(item, opts)); });
    return box;
  }

  function byLeague(items) {
    var map = {}, order = [];
    items.forEach(function (item) {
      if (!map[item.slug]) { map[item.slug] = []; order.push(item.slug); }
      map[item.slug].push(item);
    });
    order.sort(function (a, b) { return K.leagueInfo(a).prio - K.leagueInfo(b).prio; });
    return order.map(function (slug) {
      var list = map[slug].slice().sort(function (x, y) { return K.eventDate(x.ev) - K.eventDate(y.ev); });
      return { slug: slug, items: list };
    });
  }

  function byDayThenLeague(items, opts) {
    var map = {}, order = [];
    items.forEach(function (item) {
      var key = K.dayKey(K.eventDate(item.ev));
      if (!map[key]) { map[key] = []; order.push(key); }
      map[key].push(item);
    });
    order.sort();
    if (opts && opts.dayOrder === 'desc') order.reverse();
    var frag = document.createDocumentFragment();
    order.forEach(function (key) {
      frag.appendChild(K.el('div', { class: 'day-head' }, [
        K.el('span', { class: 'day-label', text: K.dayLabel(key) }),
        K.el('span', { class: 'day-date', text: K.dayDate(key) })
      ]));
      byLeague(map[key]).forEach(function (g) { frag.appendChild(leagueGroup(g.slug, g.items)); });
    });
    return frag;
  }

  function emptyBox(title, text, actionLabel, actionTab) {
    var box = K.el('div', { class: 'empty' }, [
      K.el('div', { class: 'big', text: '⚽' }),
      K.el('h3', { text: title }),
      K.el('p', { text: text })
    ]);
    if (actionLabel) {
      var btn = K.el('button', { class: 'icon-btn', type: 'button', style: 'margin-top:14px' , text: actionLabel });
      btn.addEventListener('click', function () { setTab(actionTab); });
      box.appendChild(btn);
    }
    return box;
  }

  function nextUpcoming(count) {
    var items = allEvents().filter(function (it) {
      var st = statusOfItem(it);
      return st.state === 'pre' && offsetOf(it) >= 0;
    }).sort(function (a, b) { return K.eventDate(a.ev) - K.eventDate(b.ev); });
    items = items.slice(0, count || 6);
    if (!items.length) return null;
    var wrap = K.el('div', {}, [
      K.el('div', { class: 'section-title', text: 'أقرب المباريات القادمة' })
    ]);
    var frag = byDayThenLeague(items);
    wrap.appendChild(frag);
    return wrap;
  }

  function render() {
    /* لا نرسم قبل اكتمال التحقق من المواعيد: المواعيد المبدئية من المزوّد قد
       تكون ليوم آخر، فرسمها ثم تصحيحها يجعل القائمة تتغيّر أمام الزائر */
    if (!state.verified) return;
    var all = allEvents();
    var live = all.filter(function (it) { return statusOfItem(it).live; });
    var today = all.filter(function (it) { return offsetOf(it) === 0; });
    var upcoming = all.filter(function (it) { return offsetOf(it) >= 1; });
    var results = all.filter(function (it) {
      var st = statusOfItem(it);
      var off = offsetOf(it);
      if (off > 0 || off < -WINDOW_BACK) return false;
      return st.state === 'post' || st.stale === true;
    });

    setCount('live', live.length, true);
    setCount('today', today.length, false);

    var frag = document.createDocumentFragment();
    var tab = state.tab;

    if (state.verifyNote) {
      frag.appendChild(K.el('div', { class: 'prov-note', text: 'تعذّر التحقق من مواعيد المباريات القادمة الآن. المواعيد معروضة كما وردت من مزوّد البيانات وقد تتغير.' }));
    }

    if (tab === 'live') {
      titleEl.textContent = 'مباشر الآن';
      if (live.length) {
        byLeague(live).forEach(function (g) { frag.appendChild(leagueGroup(g.slug, g.items)); });
      } else {
        frag.appendChild(emptyBox(
          'لا توجد مباريات مباشرة الآن',
          'لا توجد مباريات تُلعب الآن. اطّلع على المباريات القادمة أو نتائج اليوم.',
          'المباريات القادمة', 'upcoming'
        ));
        var nx = nextUpcoming(6);
        if (nx) frag.appendChild(nx);
      }
    } else if (tab === 'today') {
      titleEl.textContent = 'مباريات اليوم';
      if (today.length) {
        byLeague(today).forEach(function (g) { frag.appendChild(leagueGroup(g.slug, g.items)); });
        var soon = upcoming.slice().sort(function (a, b) { return K.eventDate(a.ev) - K.eventDate(b.ev); }).slice(0, 14);
        if (soon.length) {
          frag.appendChild(K.el('div', { class: 'section-title', text: 'المباريات القادمة' }));
          frag.appendChild(byDayThenLeague(soon));
        }
      } else {
        frag.appendChild(emptyBox(
          'لا توجد مباريات اليوم',
          'لا توجد أي مباراة مبرمجة اليوم ' + K.fmtDay(new Date()) + '. هذه أقرب المباريات.',
          'كل المباريات القادمة', 'upcoming'
        ));
        var nx2 = nextUpcoming(8);
        if (nx2) frag.appendChild(nx2);
      }
    } else if (tab === 'upcoming') {
      titleEl.textContent = 'المباريات القادمة';
      if (upcoming.length) frag.appendChild(byDayThenLeague(upcoming));
      else frag.appendChild(emptyBox('لا توجد مباريات قادمة', 'لم نجد مباريات مبرمجة في الأيام العشرة المقبلة.', 'مباريات اليوم', 'today'));
    } else {
      titleEl.textContent = 'النتائج';
      if (results.length) {
        frag.appendChild(byDayThenLeague(results, { dayOrder: 'desc' }));
      } else frag.appendChild(emptyBox('لا توجد نتائج حديثة', 'لم نجد نتائج في الأيام الأخيرة.', 'المباريات القادمة', 'upcoming'));
    }

    content.innerHTML = '';
    content.appendChild(frag);
    updatedEl.textContent = state.updatedAt ? 'آخر تحديث ' + K.fmtTime(new Date(state.updatedAt).toISOString()) : '';
  }

  function setCount(name, n, live) {
    var node = tabsEl.querySelector('[data-count="' + name + '"]');
    if (!node) return;
    node.textContent = n ? String(n) : '';
    node.className = 'count' + (live && n ? ' live' : '');
  }

  function setTab(tab) {
    state.tab = tab;
    Array.prototype.forEach.call(tabsEl.querySelectorAll('.tab'), function (b) {
      b.setAttribute('aria-selected', b.getAttribute('data-tab') === tab ? 'true' : 'false');
    });
    try { localStorage.setItem('kora:tab', tab); } catch (e) {}
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  tabsEl.addEventListener('click', function (e) {
    var btn = e.target.closest ? e.target.closest('.tab') : null;
    if (btn) setTab(btn.getAttribute('data-tab'));
  });

  /* ---------------- التحديث التلقائي ---------------- */
  function refreshLive() {
    var slugs = state.leagues.map(function (l) { return l.slug; }).filter(hasLive);
    if (!slugs.length) return;
    pool(slugs, 4, function (slug) {
      return loadOne(slug, true).then(function () {
        state.updatedAt = Date.now();
        scheduleRender();
      });
    });
  }

  function refreshAll(force) {
    if (refreshBtn) refreshBtn.classList.add('spin');
    /* نبدأ التحقق من الأيام القريبة بالتوازي مع تحميل الدوريات */
    var warm = state.verified ? Promise.resolve() : K.verifyEvents([], { window: 2 })
      .catch(function () { return null; });
    return Promise.all([
      pool(state.leagues, 6, function (lg) {
        return loadOne(lg.slug, force).then(function () {
          state.updatedAt = Date.now();
          state.ready = true;
          scheduleRender();
        });
      }),
      warm
    ]).then(function () {
      if (refreshBtn) refreshBtn.classList.remove('spin');
      return K.verifyEvents(preEvents(), { span: 1 }).then(function (r) {
        state.verifyNote = !!(r && r.unavailable);
      }, function () { state.verifyNote = false; });
    }).then(function () {
      state.verified = true;
      state.updatedAt = Date.now();
      render();
    });
  }

  if (refreshBtn) refreshBtn.addEventListener('click', function () { refreshAll(true); });

  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && state.ready) refreshLive();
  });

  setInterval(function () { if (state.ready) refreshLive(); }, 30000);
  setInterval(function () { if (state.ready && !document.hidden) refreshAll(false); }, 300000);

  /* ---------------- البداية ---------------- */
  Promise.all([K.loadData('leagues'), K.loadData('teams')]).then(function (res) {
    state.leagues = res[0] || [];
    var saved = null;
    try { saved = localStorage.getItem('kora:tab'); } catch (e) {}
    state.tab = saved || 'today';
    Array.prototype.forEach.call(tabsEl.querySelectorAll('.tab'), function (b) {
      b.setAttribute('aria-selected', b.getAttribute('data-tab') === state.tab ? 'true' : 'false');
    });
    return refreshAll(false);
  }).catch(function () {
    content.innerHTML = '';
    content.appendChild(emptyBox('تعذّر جلب البيانات', 'تحقق من اتصالك بالإنترنت ثم أعد المحاولة.'));
  });
})();
