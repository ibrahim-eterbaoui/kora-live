/* build-blogger.js — يبني سكربتات مدونة Blogger من ملفات هذا المستودع.
   ------------------------------------------------------------------
   تنبيه مهم: موقع كورة لايف منشور في مكانين:
     1) https://kora-live-score.blogspot.com/  (Blogger، وهي الصفحة المسجّلة
        في Search Console والتي يصل إليها زوار البحث)
     2) https://ibrahim-eterbaoui.github.io/kora-live/  (GitHub Pages، نسخة احتياطية)

   GitHub Pages ينشر ملفات assets/ و data/ كما هي. أما Blogger فالصفحة كلها
   ملف قالب واحد تضمّن بداخله محتوى common.js و app.js و match.js و
   standings.js والبيانات، ولا يقرأ شيئاً من GitHub Pages.
   لذلك أي إصلاح في assets/*.js يجب أن يُطبَّق مرتين: مرة برفع الملفات إلى
   GitHub، ومرة بتوليد النسخة المضمّنة بهذا السكربت ولصقها في قالب Blogger.
   بدون ذلك تبقى الصفحتان مختلفتين، والأسوأ أن الصفحة المهمة (Blogger) تبقى
   على الكود القديم.

   خطوات نشر إصلاح على Blogger:
     1. node build-blogger.js
        يكتب blogger/common.txt و blogger/app.txt (الكتلتان بصيغة CDATA)
        ويكتب blogger/splice.js: سكربت يستبدل الكتلتين داخل محرّر القالب.
     2. افتح Blogger ← المظهر (Thème) ← «تعديل HTML» للقالب.
     3. نفّذ محتوى blogger/splice.js في الصفحة (console أو أداة المتصفح)،
        ثم اضغط «حفظ». تأكد أن XML صالح: السكربت يفحصه بـ DOMParser.
     4. افتح الصفحة الحيّة وتأكد أن الإصلاح ظاهر.

   التحويلات التي تُطبَّق هنا (وهي الفرق الوحيد بين النسختين):
     - loadData يقرأ window.KORA_DATA بدل fetch('data/*.json')
     - param يقرأ معاملات الاستعلام من location.hash (#/match?...)
     - app.js: حارس مسار (route guard) + روابط #/match و #/standings
     - كل كتلة تُغلَّف بـ //<![CDATA[ ... //]]>

   الاستعمال: node build-blogger.js [مجلد الخروج، الافتراضي blogger]
*/
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname);
const OUT = path.resolve(ROOT, process.argv[2] || 'blogger');

function read(p) {
  return fs.readFileSync(path.join(ROOT, p), 'utf8');
}
function must(cond, msg) {
  if (!cond) {
    console.error('BUILD FAILED: ' + msg);
    process.exit(1);
  }
}

/* ---------- common.js ---------- */
let common = read('assets/common.js');

const loadDataOld = `  function loadData(name) {
    if (cache[name]) return Promise.resolve(cache[name]);
    return getJSON('data/' + name + '.json', 15000).then(function (d) {
      cache[name] = d;
      return d;
    });
  }`;
const loadDataNew = `  function loadData(name) {
    if (cache[name]) return Promise.resolve(cache[name]);
    /* في Blogger البيانات مضمّنة في الصفحة نفسها (window.KORA_DATA) */
    var d = (window.KORA_DATA || {})[name];
    cache[name] = d || (name === 'leagues' ? [] : {});
    return Promise.resolve(cache[name]);
  }`;
must(common.split(loadDataOld).length === 2, 'loadData block not found exactly once');
common = common.replace(loadDataOld, loadDataNew);

const paramOld = `  function param(name) {
    return new URLSearchParams(location.search).get(name) || '';
  }`;
const paramNew = `  function param(name) {
    /* Blogger: التوجيه بالهاش (#/match?...) فالمعاملات تكون في الهاش */
    var h = location.hash || '';
    var qs = h.indexOf('?') >= 0 ? h.slice(h.indexOf('?')) : location.search;
    return new URLSearchParams(qs).get(name) || '';
  }`;
must(common.split(paramOld).length === 2, 'param block not found exactly once');
common = common.replace(paramOld, paramNew);

/* ---------- app.js ---------- */
let app = read('assets/app.js');

const guardAnchor = `  'use strict';

  var K = window.Kora;`;
must(app.split(guardAnchor).length === 2, 'app.js strict/var K anchor not found exactly once');
app = app.replace(guardAnchor, `  'use strict';
  if (!window.Kora || window.Kora.route !== 'home') return;

  var K = window.Kora;`);

must(app.split("'match.html?league='").length === 2, 'match.html href not found exactly once');
app = app.replace("'match.html?league='", "'#/match?league='");
must(app.split("'standings.html?league='").length === 2, 'standings.html href not found exactly once');
app = app.replace("'standings.html?league='", "'#/standings?league='");

/* ---------- CDATA ---------- */
function cdata(js) {
  must(js.indexOf(']]>') < 0, 'CDATA terminator inside JS');
  return '//<![CDATA[\n' + js.replace(/\s+$/, '') + '\n\n//]]>';
}

const bodies = {
  common: cdata(common),
  app: cdata(app)
};

const markers = {
  common: '/* أدوات مشتركة */',
  app: '/* الصفحة الرئيسية: مباريات اليوم والمباشر والقادمة */'
};

fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'common.txt'), bodies.common);
fs.writeFileSync(path.join(OUT, 'app.txt'), bodies.app);

/* سكربت اللصق: يستبدل جسم كل كتلة داخل محرّر قالب Blogger، ثم يتحقق من XML */
const splice = `(() => {
  var NEW = {
    common: ${JSON.stringify(bodies.common.replace(/\s*\/\/\]\]>\s*$/, ''))},
    app: ${JSON.stringify(bodies.app.replace(/\s*\/\/\]\]>\s*$/, ''))}
  };
  var MARKERS = ${JSON.stringify(markers)};
  var cm = document.querySelector('.CodeMirror') && document.querySelector('.CodeMirror').CodeMirror;
  if (!cm) return { error: 'no CodeMirror editor found' };
  var text = cm.getValue();
  var report = { before: text.length, blocks: {} };
  ['common', 'app'].forEach(function (key) {
    var marker = MARKERS[key];
    var count = text.split(marker).length - 1;
    if (count !== 1) { report.blocks[key] = { error: 'marker count ' + count }; return; }
    var at = text.indexOf(marker);
    var start = text.lastIndexOf('//<![CDATA[', at);
    var end = text.indexOf('//]]>', at);
    if (start < 0 || end < 0) { report.blocks[key] = { error: 'cdata bounds not found' }; return; }
    var bodyStart = start + '//<![CDATA['.length;
    report.blocks[key] = { replacedChars: end - bodyStart, newChars: NEW[key].length };
    text = text.slice(0, bodyStart) + NEW[key] + text.slice(end);
  });
  if (report.blocks.common.error || report.blocks.app.error) return report;
  cm.setValue(text);
  if (cm.save) cm.save();
  var v = cm.getValue();
  var doc = new DOMParser().parseFromString(v, 'application/xml');
  var errs = [].slice.call(doc.getElementsByTagName('parsererror')).map(function (e) {
    return e.textContent.replace(/\\s+/g, ' ').slice(0, 200);
  });
  report.after = v.length;
  report.parseErrors = errs.length;
  report.firstError = errs[0] || null;
  return report;
})()`;

fs.writeFileSync(path.join(OUT, 'splice.js'), splice);

console.log('wrote ' + path.join(OUT, 'common.txt') + ' (' + bodies.common.length + ' chars)');
console.log('wrote ' + path.join(OUT, 'app.txt') + ' (' + bodies.app.length + ' chars)');
console.log('wrote ' + path.join(OUT, 'splice.js'));
