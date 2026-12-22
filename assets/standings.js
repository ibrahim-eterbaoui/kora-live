/* صفحة الترتيب */
(function () {
  'use strict';

  var K = window.Kora;
  var content = document.getElementById('content');
  var select = document.getElementById('leagueSelect');
  var updatedEl = document.getElementById('updated');
  var refreshBtn = document.getElementById('refresh');

  var league = K.param('league') || 'eng.1';
  var cache = {};

  var NOTE_AR = {
    'Champions League': 'دوري أبطال أوروبا',
    'Champions League Qualifying': 'ملحق دوري الأبطال',
    'Europa League': 'الدوري الأوروبي',
    'Europa League Qualifying': 'ملحق الدوري الأوروبي',
    'Conference League': 'دوري المؤتمر',
    'Conference League Qualifying': 'ملحق دوري المؤتمر',
    'Conference League qualifying': 'ملحق دوري المؤتمر',
    'Champions League qualifying': 'ملحق دوري الأبطال',
    'Europa League qualifying': 'ملحق الدوري الأوروبي',
    'Relegation playoffs': 'ملحق الهبوط',
    'Promotion playoffs': 'ملحق الصعود',
    'Copa Libertadores qualifying': 'ملحق كأس ليبرتادوريس',
    'Relegation': 'الهبوط',
    'Relegation Playoffs': 'ملحق الهبوط',
    'Promotion': 'الصعود',
    'Promotion Playoffs': 'ملحق الصعود',
    'Playoffs': 'الملحق',
    'Championship Round': 'دور البطولة',
    'Relegation Round': 'دور الهبوط',
    'Copa Libertadores': 'كأس ليبرتادوريس',
    'Copa Sudamericana': 'كأس سودأمريكانا',
    'AFC Champions League': 'دوري أبطال آسيا',
    'CONCACAF Champions League': 'دوري أبطال الكونكاكاف',
    'World Cup': 'كأس العالم'
  };

  function statOf(entry, name) {
    var stats = entry.stats || [];
    for (var i = 0; i < stats.length; i++) if (stats[i].name === name) return stats[i].displayValue;
    return '';
  }

  function noteOf(entry) {
    var n = entry.note || {};
    if (!n.description) return null;
    return { color: n.color || '#17c964', text: NOTE_AR[n.description] || n.description };
  }

  function renderTable(group, notes) {
    var entries = (group.standings && group.standings.entries) || [];
    var wrap = K.el('div', { class: 'league' });
    if (group.name && group.name !== group.abbreviation) {
      wrap.appendChild(K.el('div', { class: 'league-head' }, [
        K.el('span', { class: 'league-badge', text: '⚽' }),
        K.el('div', { class: 'league-name', text: group.name })
      ]));
    }
    var table = K.el('table', { class: 'standings' });
    table.appendChild(K.el('thead', {}, [
      K.el('tr', {}, [
        K.el('th', { class: 'rank', text: '#' }),
        K.el('th', { class: 'team', text: 'الفريق' }),
        K.el('th', { text: 'لعب' }),
        K.el('th', { text: 'ف' }),
        K.el('th', { text: 'ت' }),
        K.el('th', { text: 'خ' }),
        K.el('th', { class: 'gf', text: 'له' }),
        K.el('th', { class: 'ga', text: 'عليه' }),
        K.el('th', { text: 'الفارق' }),
        K.el('th', { text: 'نقاط' })
      ])
    ]));
    var tbody = K.el('tbody');
    entries.forEach(function (e) {
      var note = noteOf(e);
      if (note) notes[note.text] = note.color;
      var name = K.teamName(e.team ? (e.team.displayName || e.team.name) : '');
      var diff = statOf(e, 'pointDifferential');
      tbody.appendChild(K.el('tr', {}, [
        K.el('td', { class: 'rank' }, [
          note ? K.el('span', { class: 'zone', style: 'background:' + note.color }) : null,
          K.el('b', { text: String(e.rank || statOf(e, 'rank') || '') })
        ]),
        K.el('td', { class: 'team' }, [
          K.el('div', { class: 'inner' }, [
            e.team && e.team.logo ? K.el('img', { src: e.team.logo, alt: '', loading: 'lazy' }) : null,
            K.el('span', { dir: 'auto', title: name, text: name })
          ])
        ]),
        K.el('td', { text: statOf(e, 'gamesPlayed') }),
        K.el('td', { text: statOf(e, 'wins') }),
        K.el('td', { text: statOf(e, 'ties') }),
        K.el('td', { text: statOf(e, 'losses') }),
        K.el('td', { class: 'gf', text: statOf(e, 'pointsFor') }),
        K.el('td', { class: 'ga', text: statOf(e, 'pointsAgainst') }),
        K.el('td', { class: 'diff' }, [
          K.el('span', { dir: 'ltr', style: 'unicode-bidi:isolate;display:inline-block', text: diff !== '' && +diff > 0 ? '+' + diff : diff })
        ]),
        K.el('td', { class: 'pts', text: statOf(e, 'points') })
      ]));
    });
    table.appendChild(tbody);
    wrap.appendChild(K.el('div', { class: 'table-wrap' }, [table]));
    return wrap;
  }

  function render(data) {
    content.innerHTML = '';
    var groups = data.children || [];
    if (!groups.length) {
      content.appendChild(K.el('div', { class: 'empty' }, [
        K.el('h3', { text: 'ما كايناش ترتيب' }),
        K.el('p', { text: 'هاد المنافسة ما عندهاش جدول ترتيب متوفر دابا.' })
      ]));
      return;
    }
    var notes = {};
    groups.forEach(function (g) { content.appendChild(renderTable(g, notes)); });
    var keys = Object.keys(notes);
    if (keys.length) {
      var legend = K.el('div', { class: 'legend' });
      keys.forEach(function (text) {
        legend.appendChild(K.el('span', {}, [K.el('i', { style: 'background:' + notes[text] }), document.createTextNode(text)]));
      });
      content.appendChild(legend);
    }
    updatedEl.textContent = 'آخر تحديث ' + K.fmtTime(new Date().toISOString());
  }

  function load(force) {
    if (!force && cache[league]) { render(cache[league]); return Promise.resolve(); }
    content.innerHTML = '<div class="skeleton"></div>';
    var url = K.API + '/get/soccer/' + encodeURIComponent(league) + '/standings';
    return K.getJSON(url, 15000).then(function (d) {
      cache[league] = d;
      render(d);
    }).catch(function () {
      content.innerHTML = '';
      content.appendChild(K.el('div', { class: 'empty' }, [
        K.el('h3', { text: 'ما قدرناش نجيبو الترتيب' }),
        K.el('p', { text: 'يمكن هاد المنافسة ما عندهاش ترتيب محفوظ، ولا كاين مشكل في الشبكة.' })
      ]));
    });
  }

  function fillSelect(leagues) {
    select.innerHTML = '';
    leagues.forEach(function (lg) {
      select.appendChild(K.el('option', { value: lg.slug, text: lg.ar, selected: lg.slug === league }));
    });
    select.addEventListener('change', function () {
      league = select.value;
      var url = new URL(location.href);
      url.searchParams.set('league', league);
      history.replaceState(null, '', url.toString());
      load(false);
    });
  }

  if (refreshBtn) refreshBtn.addEventListener('click', function () {
    refreshBtn.classList.add('spin');
    load(true).then(function () { refreshBtn.classList.remove('spin'); });
  });

  K.loadData('leagues').then(function (leagues) {
    fillSelect(leagues || []);
    return K.loadData('teams');
  }).then(function () { return load(false); });
})();
