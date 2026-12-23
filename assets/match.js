/* صفحة المباراة: الأحداث والإحصائيات والتشكيل */
(function () {
  'use strict';

  var K = window.Kora;
  var league = K.param('league');
  var eventId = K.param('id');
  var root = document.getElementById('match');
  var refreshBtn = document.getElementById('refresh');

  var state = { data: null, tab: 'events', loadedAt: 0, error: '', verify: null };

  var STAT_LABELS = {
    possessionPct: 'الاستحواذ',
    totalShots: 'التسديدات',
    shotsOnTarget: 'على المرمى',
    wonCorners: 'الركنيات',
    foulsCommitted: 'الأخطاء',
    goalAssists: 'التمريرات الحاسمة',
    shotAssists: 'تمريرات التسديد',
    totalGoals: 'الأهداف'
  };
  var STAT_ORDER = ['possessionPct', 'totalGoals', 'totalShots', 'shotsOnTarget', 'wonCorners', 'foulsCommitted', 'goalAssists'];

  function eventInfo(ev) {
    var t = (ev.type && ev.type.text) || '';
    if (/goal/i.test(t)) {
      if (/own/i.test(t)) return { cls: 'goal', label: 'هدف عكسي' };
      if (/penalty/i.test(t)) return { cls: 'goal', label: 'هدف من ركلة جزاء' };
      if (/free-?kick/i.test(t)) return { cls: 'goal', label: 'هدف من ركلة حرة' };
      if (/header/i.test(t)) return { cls: 'goal', label: 'هدف بالرأس' };
      return { cls: 'goal', label: 'هدف' };
    }
    if (/second yellow/i.test(t)) return { cls: 'red', label: 'بطاقة صفراء ثانية' };
    if (/red card/i.test(t)) return { cls: 'red', label: 'بطاقة حمراء' };
    if (/yellow card/i.test(t)) return { cls: 'yellow', label: 'بطاقة صفراء' };
    if (/penalty/i.test(t)) return { cls: 'sub', label: 'ركلة جزاء' };
    if (/substitution/i.test(t)) return { cls: 'sub', label: 'تبديل' };
    return { cls: '', label: t || 'حدث' };
  }

  function headerComp(d) {
    var h = (d && d.header) || {};
    return (h.competitions && h.competitions[0]) || {};
  }

  function sides(comp) {
    var list = comp.competitors || [];
    var home = null, away = null;
    list.forEach(function (c) {
      if (c.homeAway === 'home') home = c;
      if (c.homeAway === 'away') away = c;
    });
    return { home: home || list[0], away: away || list[1] };
  }

  function nameOf(c) {
    return K.teamName(c && c.team ? (c.team.displayName || c.team.name) : '');
  }

  /* ---------------- الرسم ---------------- */
  function renderScore(d) {
    var comp = headerComp(d);
    var st = K.statusForComp(comp, (state.verify && state.verify.__date) || comp.startDate || comp.date);
    var s = sides(comp);
    var leagueAr = (d.header && d.header.league && d.header.league.slug) ? K.leagueName(d.header.league.slug) : K.leagueName(league);
    /* الموعد المؤكد من المصدر الثاني إن وُجد */
    var date = new Date((state.verify && state.verify.__date) || comp.startDate || comp.date);
    var venue = (comp.venue && comp.venue.fullName) || '';

    var scoreTxt = st.state === 'pre' ? K.fmtTime(date) : ((s.home && s.home.score) || '0') + ' - ' + ((s.away && s.away.score) || '0');

    var stateNode;
    if (st.live) {
      stateNode = K.el('div', { class: 'state live' }, [K.el('i', { class: 'live-dot' }), document.createTextNode((st.minute ? st.minute + ' · ' : '') + st.label)]);
    } else {
      stateNode = K.el('div', { class: 'state', text: st.label });
    }

    var card = K.el('div', { class: 'score-card' }, [
      K.el('div', { class: 'score-top' }, [
        K.el('a', { href: 'standings.html?league=' + encodeURIComponent(league), text: leagueAr }),
        document.createTextNode(' · ' + K.fmtDay(date) + ' · ' + K.fmtTime(date) + (venue ? ' · ' + venue : ''))
      ]),
      K.el('div', { class: 'score-main' }, [
        K.el('div', { class: 'score-side' }, [K.logoFor(s.home), K.el('div', { class: 'nm', dir: 'auto', text: nameOf(s.home) })]),
        K.el('div', { class: 'score-mid' }, [K.el('div', { class: 'big', text: scoreTxt }), stateNode]),
        K.el('div', { class: 'score-side' }, [K.logoFor(s.away), K.el('div', { class: 'nm', dir: 'auto', text: nameOf(s.away) })])
      ])
    ]);
    if (st.state === 'pre' && state.verify && state.verify.__prov) {
      card.appendChild(K.el('div', { class: 'prov-note', text: 'الموعد مؤقت: لم يؤكده المصدر بعد، وقد يتغير حسب قرار البث أو تأجيل المباراة.' }));
    }
    return card;
  }

  function renderEvents(d) {
    var comp = headerComp(d);
    var s = sides(comp);
    var homeId = s.home && s.home.team ? String(s.home.team.id) : '';
    var awayId = s.away && s.away.team ? String(s.away.team.id) : '';
    var events = (d.keyEvents || []).slice().sort(function (a, b) {
      return ((a.clock && a.clock.value) || 0) - ((b.clock && b.clock.value) || 0);
    });

    var panel = K.el('div', { class: 'panel' });
    if (!events.length) {
      panel.appendChild(K.el('div', { class: 'empty', style: 'border:0;background:transparent' }, [
        K.el('h3', { text: 'لا توجد أحداث مسجلة' }),
        K.el('p', { text: 'لا يوفّر مزوّد البيانات أحداثاً مفصّلة لهذه المباراة (أهداف، بطاقات).' })
      ]));
      return panel;
    }

    var ul = K.el('ul', { class: 'timeline' });
    var hs = 0, as = 0;
    events.forEach(function (ev) {
      var info = eventInfo(ev);
      var isGoal = info.cls === 'goal';
      var teamId = ev.team && ev.team.id ? String(ev.team.id) : '';
      var teamName = teamId === homeId ? nameOf(s.home) : (teamId === awayId ? nameOf(s.away) : '');
      if (isGoal && !/own/i.test((ev.type && ev.type.text) || '')) {
        if (teamId === homeId) hs++;
        else if (teamId === awayId) as++;
      }
      var players = (ev.athletesInvolved || []).map(function (a) { return a.displayName || a.shortName || ''; }).filter(Boolean);
      var scoreTag = isGoal ? (hs + ' - ' + as) : '';

      ul.appendChild(K.el('li', { class: 'ev' }, [
        K.el('div', { class: 'min', text: (ev.clock && ev.clock.displayValue) || '' }),
        K.el('div', { class: 'body' }, [
          K.el('div', { class: 't' }, [
            K.el('span', { class: 'chip ' + info.cls, text: info.label }),
            teamName ? K.el('span', { class: 'chip', dir: 'auto', text: teamName }) : null,
            scoreTag ? K.el('span', { class: 'chip', text: scoreTag }) : null
          ]),
          players.length ? K.el('div', { class: 'p', dir: 'auto', text: players.join(' · ') }) : null
        ])
      ]));
    });
    panel.appendChild(ul);
    return panel;
  }

  function statValue(team, name) {
    var stats = (team && team.statistics) || [];
    for (var i = 0; i < stats.length; i++) if (stats[i].name === name) return stats[i].displayValue;
    return null;
  }

  function renderStats(d) {
    var teams = (d.boxscore && d.boxscore.teams) || [];
    var panel = K.el('div', { class: 'panel' });
    if (teams.length < 2) {
      panel.appendChild(K.el('div', { class: 'empty', style: 'border:0;background:transparent' }, [
        K.el('h3', { text: 'لا توجد إحصائيات' }),
        K.el('p', { text: 'لا يوفّر مزوّد البيانات إحصائيات لهذه المباراة.' })
      ]));
      return panel;
    }
    var home = teams[0], away = teams[1];
    var box = K.el('div', { class: 'stats' });
    STAT_ORDER.forEach(function (name) {
      var hv = statValue(home, name), av = statValue(away, name);
      if (hv === null && av === null) return;
      hv = hv === null ? '0' : hv; av = av === null ? '0' : av;
      var hn = parseFloat(hv) || 0, an = parseFloat(av) || 0;
      var total = hn + an;
      var hp = total > 0 ? (hn / total) * 100 : 50;
      var suffix = name === 'possessionPct' ? '%' : '';
      box.appendChild(K.el('div', { class: 'stat-row' }, [
        K.el('div', { class: 'stat-head' }, [
          K.el('span', { text: hv + suffix }),
          K.el('span', { class: 'lbl', text: STAT_LABELS[name] || name }),
          K.el('span', { text: av + suffix })
        ]),
        K.el('div', { class: 'stat-bar' }, [
          K.el('i', { class: 'h', style: 'width:' + hp.toFixed(1) + '%' }),
          K.el('i', { class: 'a', style: 'width:' + (100 - hp).toFixed(1) + '%' })
        ])
      ]));
    });
    panel.appendChild(box);
    return panel;
  }

  function renderLineups(d) {
    var rosters = d.rosters || [];
    var panel = K.el('div', { class: 'panel' });
    if (!rosters.length) {
      panel.appendChild(K.el('div', { class: 'empty', style: 'border:0;background:transparent' }, [
        K.el('h3', { text: 'لا توجد تشكيلة' }),
        K.el('p', { text: 'لم ينشر مزوّد البيانات تشكيلة هذه المباراة.' })
      ]));
      return panel;
    }
    var wrap = K.el('div', { class: 'lineup' });
    rosters.forEach(function (team) {
      var nm = K.teamName(team.team ? (team.team.displayName || team.team.name) : '');
      wrap.appendChild(K.el('h4', { text: nm + (team.formation ? ' — ' + team.formation : '') }));
      var ul = K.el('ul');
      (team.roster || []).slice().sort(function (a, b) {
        if (!!b.starter - !!a.starter) return !!b.starter - !!a.starter;
        return (parseInt(a.jersey, 10) || 0) - (parseInt(b.jersey, 10) || 0);
      }).forEach(function (p) {
        ul.appendChild(K.el('li', {}, [
          K.el('span', { class: 'num', text: p.jersey || '' }),
          K.el('span', { dir: 'auto', text: (p.athlete && (p.athlete.displayName || p.athlete.shortName)) || '' })
        ]));
      });
      wrap.appendChild(ul);
    });
    panel.appendChild(wrap);
    return panel;
  }

  function render() {
    var d = state.data;
    root.innerHTML = '';
    if (!d) {
      root.appendChild(K.el('div', { class: 'empty' }, [
        K.el('h3', { text: state.error ? 'تعذّر جلب المباراة' : 'جارٍ جلب المباراة…' }),
        K.el('p', { text: state.error || 'يرجى الانتظار قليلاً.' })
      ]));
      return;
    }
    root.appendChild(renderScore(d));

    var seg = K.el('div', { class: 'seg', role: 'tablist' });
    [['events', 'الأحداث'], ['stats', 'الإحصائيات'], ['lineups', 'التشكيل']].forEach(function (t) {
      var b = K.el('button', { type: 'button', role: 'tab', 'data-tab': t[0], 'aria-selected': state.tab === t[0] ? 'true' : 'false', text: t[1] });
      b.addEventListener('click', function () { state.tab = t[0]; render(); });
      seg.appendChild(b);
    });
    root.appendChild(seg);

    if (state.tab === 'events') root.appendChild(renderEvents(d));
    else if (state.tab === 'stats') root.appendChild(renderStats(d));
    else root.appendChild(renderLineups(d));

    var comp = headerComp(d);
    var lg = d.header && d.header.league ? d.header.league.slug : league;
    var s = sides(comp);
    document.title = nameOf(s.home) + ' × ' + nameOf(s.away) + ' — كورة لايف';
    void lg;
  }

  function load() {
    if (!league || !eventId) {
      state.error = 'الرابط غير مكتمل. ارجع إلى الصفحة الرئيسية واختر مباراة.';
      render();
      return Promise.resolve();
    }
    var url = K.API + '/get/soccer/' + encodeURIComponent(league) + '/events/' + encodeURIComponent(eventId);
    return K.getJSON(url, 15000).then(function (d) {
      state.data = d;
      state.loadedAt = Date.now();
      state.error = '';
      var c = headerComp(d);
      state.verify = { id: c.id || eventId, uid: c.uid || '', competitions: [c] };
      render();
      /* تحقق من الموعد مع المصدر الثاني (أيام حول التاريخ المعلن) */
      return K.verifyEvents([state.verify], { span: 1 }).then(render, function () {});
    }).catch(function () {
      if (!state.data) { state.error = 'قد تكون المباراة غير متوفرة أو الشبكة ضعيفة.'; render(); }
    });
  }

  if (refreshBtn) refreshBtn.addEventListener('click', function () {
    refreshBtn.classList.add('spin');
    load().then(function () { refreshBtn.classList.remove('spin'); });
  });

  function isLiveNow() {
    var comp = headerComp(state.data);
    return K.statusForComp(comp, comp.startDate || comp.date).live;
  }

  setInterval(function () {
    if (document.hidden) return;
    if (!state.data || isLiveNow()) load();
  }, 30000);

  K.loadData('leagues').then(function () { return K.loadData('teams'); }).then(load, load);
})();
