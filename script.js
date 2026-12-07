var IMG = '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-9 9"/></svg>';
var FILETYPES = { pdf: 'application/pdf', csv: 'text/csv', txt: 'text/plain', md: 'text/markdown', json: 'application/json' };
var LABELS = { home: '홈', hospital: '원내공지', dept: '과별공지', refs: '참고자료' };

var MENUS = [
  ['file', '파일(F)', [['새로 만들기', 'new'], ['등록', 'save'], ['취소하고 나가기', 'cancel']]],
  ['edit', '편집(E)', [['실행 취소', 'undo'], ['다시 실행', 'redo'], ['잘라내기', 'cut'], ['복사', 'copy'], ['붙여넣기', 'paste'], ['모두 선택', 'selall']]],
  ['view', '보기(U)', [['글자 100%', 'z100'], ['글자 125%', 'z125'], ['글자 150%', 'z150']]],
  ['ins', '입력(I)', [['표 넣기', 'tbl'], ['그림 넣기', 'image'], ['구분선', 'hr'], ['오늘 날짜', 'date']]],
  ['fmt', '모양(J)', [['굵게', 'bold'], ['기울임', 'italic'], ['밑줄', 'underline'], ['왼쪽 정렬', 'left'], ['가운데 정렬', 'center'], ['오른쪽 정렬', 'right'], ['글자 작게', 's2'], ['글자 보통', 's3'], ['글자 크게', 's5'], ['글자 아주 크게', 's6'], ['글머리 목록', 'ul'], ['번호 목록', 'ol']]],
  ['tool', '도구(K)', [['설문 넣기/빼기', 'survey'], ['주요공지 표시 켜기/끄기', 'pin'], ['글자 수 보기', 'count']]],
  ['tbl', '표(Q)', [['표 넣기', 'tbl'], ['아래에 줄 추가', 'row+'], ['줄 삭제', 'row-'], ['오른쪽에 칸 추가', 'col+'], ['칸 삭제', 'col-']]],
  ['help', '도움말(H)', [['사용 방법', 'help']]]
];
var TOOLS = [['new', '새로', '새로 만들기'], ['save', '등록', '등록'], '|', ['undo', '↶', '실행 취소'], ['redo', '↷', '다시 실행'], ['cut', '✂', '잘라내기'], ['copy', '복사', '복사'], ['paste', '붙여넣기', '붙여넣기'], '|',
  ['bold', 'B', '굵게'], ['italic', 'I', '기울임'], ['underline', 'U', '밑줄'], ['left', '좌', '왼쪽 정렬'], ['center', '중', '가운데 정렬'], ['right', '우', '오른쪽 정렬'], '|', ['tbl', '표', '표 넣기'], ['image', '그림', '그림 넣기']];

var STORE = { notices: [], images: [], docs: [] };
var STATUS = { notices: 'loading', images: 'loading', docs: 'loading' };
var ANS = { mine: {}, all: [] };
var ME = { editor: false, canWrite: false };
var state = { hospital: { tab: 'all', q: '' }, dept: { tab: 'all', q: '' }, refs: { tab: 'img', q: '' } };
var db = null, assetsApi = null, INIT = false, saving = false, uidc = 0, SAVED = null, clearArmed = false;
var route = 'home', lastList = 'hospital', curId = '', writeKind = '';

var view = document.getElementById('view');
var toastEl = document.getElementById('toast');
var modal = document.getElementById('modal');
var modalBox = document.getElementById('modalBox');
var toastTimer = 0;

function el(id) { return document.getElementById(id); }
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}
function blob(id) { return typeof id === 'string' && /^[0-9a-f]{32}$/.test(id) ? '/_blob/' + id : ''; }
function fmt(ts) {
  var d = new Date(ts || 0);
  return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
}
function size(n) { return n >= 1048576 ? (n / 1048576).toFixed(1) + 'MB' : Math.max(1, Math.round(n / 1024)) + 'KB'; }
function newId(p) { return p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
function byNew(a, b) { return (b.ts || 0) - (a.ts || 0); }
function find(list, id) { for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i]; return null; }
function val(id) { var e = el(id); return e ? e.value.trim() : ''; }
function savedName() { try { return localStorage.getItem('maple-alim-name') || ''; } catch (e) { return ''; } }
function rememberName(n) { try { localStorage.setItem('maple-alim-name', n); } catch (e) {} }
function toast(msg) {
  toastEl.textContent = msg; toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function () { toastEl.hidden = true; }, 2600);
}
function errMsg(e) {
  var c = e && e.code;
  if (c === 'unsupported_type') return '지원하지 않는 파일 형식입니다.';
  if (c === 'too_large') return '파일이 너무 큽니다. (최대 20MB)';
  if (c === 'quota_exceeded' || c === 'quota_or_state') return '저장 공간이 가득 찼습니다.';
  if (c === 'invalid_argument' || c === 'not_granted') return '저장 권한이 없습니다.';
  return '저장하지 못했습니다. 잠시 후 다시 시도해 주세요.';
}
function use(name) {
  try {
    if (window.claude && window.claude.use) return window.claude.use(name).then(function (x) { return x || null; }, function () { return null; });
  } catch (e) {}
  return Promise.resolve(null);
}

/* ---------- safe rich text: everything from the database is rebuilt through this whitelist ---------- */
var OK = { P: 1, DIV: 1, BR: 1, B: 1, STRONG: 1, I: 1, EM: 1, U: 1, UL: 1, OL: 1, LI: 1, TABLE: 1, THEAD: 1, TBODY: 1, TR: 1, TD: 1, TH: 1, HR: 1, H1: 1, H2: 1, H3: 1, SPAN: 1, BLOCKQUOTE: 1 };
function walk(src, dst) {
  Array.prototype.forEach.call(src.childNodes, function (n) {
    if (n.nodeType === 3) { dst.appendChild(document.createTextNode(n.nodeValue)); return; }
    if (n.nodeType !== 1) return;
    var t = n.tagName;
    if (t === 'SCRIPT' || t === 'STYLE') return;
    if (t === 'FONT') {
      var sp = document.createElement('span'), sz = n.getAttribute('size');
      if (/^[1-7]$/.test(sz || '')) sp.className = 'fs' + sz;
      walk(n, sp); dst.appendChild(sp); return;
    }
    if (t === 'IMG') {
      var s = n.getAttribute('src') || '';
      if (/^\/_blob\/[0-9a-f]{32}$/.test(s)) { var im = document.createElement('img'); im.setAttribute('src', s); im.setAttribute('alt', ''); dst.appendChild(im); }
      return;
    }
    if (!OK[t]) { walk(n, dst); return; }
    var e = document.createElement(t.toLowerCase());
    var al = (n.style && n.style.textAlign) || n.getAttribute('align') || '';
    var cl = n.getAttribute('class') || '';
    if (/^(left|center|right|justify)$/.test(al)) e.className = 'al-' + al;
    else if (/^al-(left|center|right|justify)$/.test(cl) || /^fs[1-7]$/.test(cl)) e.className = cl;
    walk(n, e); dst.appendChild(e);
  });
}
function cleanHtml(html) {
  var doc = new DOMParser().parseFromString('<body>' + String(html || '') + '</body>', 'text/html');
  var out = document.createElement('div');
  walk(doc.body, out);
  return out.innerHTML;
}

/* ---------- list / home views ---------- */
function emptyMsg(key, what) {
  var s = STATUS[key];
  if (s === 'nodb') return '데이터베이스에 연결할 수 없습니다.<br>로그인한 뒤 다시 열어 주세요.';
  if (s === 'error') return '데이터를 불러오지 못했습니다.';
  if (s === 'loading') return '불러오는 중…';
  if (s === 'slow') return '응답이 늦어지고 있습니다. 잠시만 기다려 주세요.';
  return '등록된 ' + what + '이(가) 없습니다.' + (ME.canWrite ? '<br>"글쓰기"로 첫 ' + what + '을(를) 올려 보세요.' : '');
}
function noticeRow(n) {
  return '<tr><td><a class="lnk" href="#notice-' + esc(n.id) + '">' + (n.survey ? '<span class="badge">설문</span>' : '') + esc(n.title) + '</a>' +
    (n.text ? '<span class="prev">' + esc(n.text) + '</span>' : '') + '</td><td class="who">' + esc(n.author) + '</td><td class="num">' + fmt(n.ts) + '</td></tr>';
}
function listHead() { return '<thead><tr><th>제목</th><th>작성자</th><th>작성일</th></tr></thead>'; }

function homeView() {
  var pins = STORE.notices.filter(function (n) { return n.pinned; }).sort(byNew).slice(0, 8);
  var body = pins.length ? pins.map(noticeRow).join('') :
    '<tr><td colspan="3" class="empty">' + (STATUS.notices === 'ready' ? '주요공지가 없습니다.' : emptyMsg('notices', '공지')) + '</td></tr>';
  return '<h2>바로가기</h2><div class="tiles">' +
    '<a class="tile" href="#hospital"><span class="disc"><svg viewBox="0 0 24 24"><path d="M3 10v4h3l7 4V6L6 10H3z"/><path d="M16 9a4 4 0 010 6"/></svg></span><b>원내<br>공지</b></a>' +
    '<a class="tile" href="#refs"><span class="disc"><svg viewBox="0 0 24 24"><path d="M8 3h8l4 4v12a2 2 0 01-2 2H8a2 2 0 01-2-2V5a2 2 0 012-2z"/><path d="M9 12h7M9 16h7M9 8h3"/></svg></span><b>참고<br>자료</b></a>' +
    '</div><h2 class="sec">주요공지</h2><div class="tw"><table class="tl">' + listHead() + '<tbody>' + body + '</tbody></table></div>';
}

function searchBox(ph) {
  return '<label class="search"><input id="q" type="search" placeholder="' + ph + '" autocomplete="off" aria-label="검색"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg></label>';
}
function seg(a, b) {
  return '<div class="seg" role="tablist"><button type="button" role="tab" data-tab="' + a[0] + '">' + a[1] + '</button><button type="button" role="tab" data-tab="' + b[0] + '">' + b[1] + '</button></div>';
}
function wbtn(label) { return ME.canWrite ? '<button class="pri" type="button" data-write>' + label + '</button>' : ''; }

function noticeShell() {
  return '<div class="toolbar">' + seg(['all', '전체'], ['survey', '설문']) + searchBox('제목, 내용, 작성자 검색') + wbtn('글쓰기') + '</div>' +
    '<div class="tw"><table class="tl">' + listHead() + '<tbody id="list"></tbody></table></div>';
}
function noticeList(key) {
  var st = state[key], q = st.q.trim().toLowerCase(), box = el('list');
  if (!box) return;
  var all = STORE.notices.filter(function (n) { return (n.kind || 'hospital') === key; });
  var items = all.filter(function (n) {
    if (st.tab === 'survey' && !n.survey) return false;
    return !q || ((n.title || '') + (n.text || '') + (n.author || '')).toLowerCase().indexOf(q) > -1;
  }).sort(byNew);
  box.innerHTML = items.length ? items.map(noticeRow).join('') :
    '<tr><td colspan="3" class="empty">' + (all.length && STATUS.notices === 'ready' ? '조건에 맞는 공지가 없습니다.' : emptyMsg('notices', '공지')) + '</td></tr>';
}

function refsShell() { return '<div class="toolbar">' + seg(['img', '이미지'], ['doc', '문서']) + searchBox('제목, 작성자, 파일명 검색') + wbtn('올리기') + '</div><div id="list"></div>'; }
function refsList() {
  var st = state.refs, q = st.q.trim().toLowerCase(), box = el('list'), html;
  if (!box) return;
  if (st.tab === 'img') {
    var im = STORE.images.filter(function (x) { return !q || ((x.title || '') + (x.author || '')).toLowerCase().indexOf(q) > -1; }).sort(byNew);
    html = im.length ? '<div class="gal">' + im.map(function (x) {
      var u = blob(x.aid);
      return '<button class="imgcard" type="button" data-img="' + esc(x.id) + '"><span class="t">' + esc(x.title) + '</span>' +
        '<span class="ph">' + (u ? '<img src="' + u + '" alt="' + esc(x.title) + '" loading="lazy">' : IMG) + '</span>' +
        '<span class="s"><span>' + esc(x.author) + '</span><span>' + fmt(x.ts) + '</span></span></button>';
    }).join('') + '</div>' : '<div class="empty">' + (STORE.images.length && STATUS.images === 'ready' ? '조건에 맞는 이미지가 없습니다.' : emptyMsg('images', '이미지')) + '</div>';
  } else {
    var dc = STORE.docs.filter(function (x) {
      return !q || ((x.title || '') + (x.author || '') + (x.files || []).map(function (f) { return f.n; }).join('')).toLowerCase().indexOf(q) > -1;
    }).sort(byNew);
    html = dc.length ? '<div class="tw"><table class="tl"><thead><tr><th>제목</th><th>파일</th><th>작성자</th><th>작성일</th><th></th></tr></thead><tbody>' + dc.map(function (x) {
      return '<tr><td class="lnk" style="font-weight:700">' + esc(x.title) + '</td><td>' + (x.files || []).map(function (f) {
        var u = blob(f.id);
        return '<span class="fl">' + (u ? '<a href="' + u + '" target="_blank" rel="noopener">' + esc(f.n) + '</a>' : esc(f.n)) + ' <span class="note">' + size(f.s || 0) + '</span></span>';
      }).join('') + '</td><td class="who">' + esc(x.author) + '</td><td class="num">' + fmt(x.ts) + '</td><td>' +
        (ME.editor ? '<button class="del" type="button" data-del="doc:' + esc(x.id) + '">삭제</button>' : '') + '</td></tr>';
    }).join('') + '</tbody></table></div>' : '<div class="empty">' + (STORE.docs.length && STATUS.docs === 'ready' ? '조건에 맞는 문서가 없습니다.' : emptyMsg('docs', '문서')) + '</div>';
  }
  box.innerHTML = html;
}
function syncTabs(key) {
  var cur = state[key].tab;
  Array.prototype.forEach.call(view.querySelectorAll('[data-tab]'), function (b) { b.setAttribute('aria-selected', String(b.getAttribute('data-tab') === cur)); });
}

/* ---------- notice detail + survey ---------- */
function fld(id, label, inner, cls) { return '<div class="fld ' + (cls || '') + '"><label for="' + id + '">' + label + '</label>' + inner + '</div>'; }

function surveyBox(n) {
  var s = n.survey, mine = ANS.mine[n.id], lock = !!mine || !ME.canWrite;
  var h = '<form class="box survey" id="sv"><span class="q">' + esc(s.q) + '</span>' +
    (s.o || []).map(function (o, i) {
      return '<label class="opt" for="sv-' + i + '"><input type="radio" id="sv-' + i + '" name="sv" value="' + i + '"' + (mine === o ? ' checked' : '') + (lock ? ' disabled' : '') + '><span>' + esc(o) + '</span></label>';
    }).join('') +
    fld('sv-name', '이름 (필수)', '<input id="sv-name" type="text" maxlength="30" autocomplete="off" placeholder="응답하시는 분의 이름"' + (lock ? ' disabled' : '') + ' value="' + esc(savedName()) + '">') +
    '<span class="note">이름은 설문 결과를 확인하는 담당자에게 표시됩니다.</span>' +
    '<div class="formact"><button class="pri" type="submit"' + (lock ? ' disabled' : '') + '>' + (mine ? '응답 완료' : '제출하기') + '</button></div>';
  if (!ME.canWrite && !mine) h += '<span class="note">이 화면에서는 응답할 권한이 없습니다.</span>';
  if (ME.editor) {
    var got = ANS.all.filter(function (a) { return a.nid === n.id; });
    h += '<div class="res"><h4>응답 결과 · ' + got.length + '명</h4>' + (s.o || []).map(function (o) {
      var mem = got.filter(function (a) { return a.choice === o; }), c = mem.length;
      var p = got.length ? Math.round(c * 100 / got.length) : 0;
      return '<div class="rbar"><div class="l"><span>' + esc(o) + '</span><span>' + c + '명 (' + p + '%)</span></div><div class="tr"><i style="width:' + p + '%"></i></div>' +
        (c ? '<span class="note">' + mem.map(function (a) { return esc(a.name || '이름 없음'); }).join(', ') + '</span>' : '') + '</div>';
    }).join('') + '</div>';
  }
  return h + '</form>';
}
function renderDetail() {
  var n = find(STORE.notices, curId), back = '<a class="back" href="#' + lastList + '">‹ 목록으로</a>';
  if (!n) {
    view.innerHTML = '<div class="detail">' + back + '<div class="empty">' + (STATUS.notices === 'ready' ? '삭제되었거나 찾을 수 없는 공지입니다.' : emptyMsg('notices', '공지')) + '</div></div>';
    return;
  }
  var body = n.html ? cleanHtml(n.html) : '<p>' + esc(n.text || '') + '</p>';
  view.innerHTML = '<div class="detail">' + back + '<h2 class="title">' + esc(n.title) + '</h2>' +
    '<div class="meta">' + (n.survey ? '<span class="badge">설문</span>' : '') + '<span>작성자 <b>' + esc(n.author) + '</b></span><span>' + fmt(n.ts) + '</span></div>' +
    '<hr class="rule"><div class="rich">' + body + '</div>' + (n.survey ? surveyBox(n) : '') +
    (ME.editor ? '<p style="text-align:right"><button class="del" type="button" data-del="notice:' + esc(n.id) + '">이 공지 삭제</button></p>' : '') + '</div>';
  var f = el('sv');
  if (f) f.onsubmit = function (e) {
    e.preventDefault();
    var c = f.querySelector('input[type="radio"]:checked');
    if (!c) { toast('항목을 선택해 주세요.'); return; }
    var nm = el('sv-name').value.trim();
    if (!nm) { toast('이름을 입력해 주세요.'); el('sv-name').focus(); return; }
    answer(n, n.survey.o[+c.value], nm);
  };
}
function loadMine() { try { ANS.mine = JSON.parse(localStorage.getItem('maple-alim-answers') || '{}') || {}; } catch (e) { ANS.mine = {}; } }
function saveMine() { try { localStorage.setItem('maple-alim-answers', JSON.stringify(ANS.mine)); } catch (e) {} }
function answer(n, choice, name) {
  if (!db || saving) return;
  saving = true;
  db.doc('answers/' + newId('a')).set({ nid: n.id, choice: choice, name: name, ts: Date.now() }).then(function () {
    rememberName(name); ANS.mine[n.id] = choice; saveMine(); saving = false; renderDetail(); toast('설문 응답이 접수되었습니다.');
  }, function (e) { saving = false; toast(errMsg(e)); });
}

/* ---------- writing: word-processor window ---------- */
function trow() {
  var i = ++uidc;
  return '<div class="trow"><input id="so' + i + '" class="so" type="text" placeholder="선택지" aria-label="선택지" maxlength="60"><button type="button" class="x" aria-label="선택지 삭제">×</button></div>';
}
function composeNotice(kind) {
  var menus = MENUS.map(function (m) {
    var items = m[2].filter(function (it) { return it[1] !== 'image' || assetsApi; });
    return '<div class="mwrap"><button type="button" class="mi" data-menu="' + m[0] + '" aria-haspopup="true" aria-expanded="false">' + m[1] + '</button>' +
      '<div class="dd" id="dd-' + m[0] + '" hidden>' + items.map(function (it) { return '<button type="button" data-cmd="' + it[1] + '">' + it[0] + '</button>'; }).join('') + '</div></div>';
  }).join('');
  var tools = TOOLS.filter(function (t) { return t === '|' || t[0] !== 'image' || assetsApi; }).map(function (t) {
    return t === '|' ? '<span class="sp"></span>' : '<button type="button" data-cmd="' + t[0] + '" title="' + t[2] + '" aria-label="' + t[2] + '">' + t[1] + '</button>';
  }).join('');
  return '<form class="comp" id="cf" novalidate><div><a class="back" href="#' + lastList + '">‹ 취소</a><h2>' + (kind === 'hospital' ? '원내공지' : '과별공지') + ' 쓰기</h2></div>' +
    '<div class="frow">' + fld('f-title', '제목 (필수)', '<input id="f-title" type="text" maxlength="100" autocomplete="off">', 'grow') +
    fld('f-author', '작성자 이름 (필수)', '<input id="f-author" type="text" maxlength="40" autocomplete="off" placeholder="예: 총무팀 홍길동" value="' + esc(savedName()) + '">', 'nm') +
    '<label class="chk" for="f-pin"><input id="f-pin" type="checkbox">홈의 주요공지에 표시</label></div>' +
    '<div class="hwp" id="hwp"><div class="menubar" role="menubar">' + menus + '</div><div class="tbar">' + tools + '</div>' +
    '<div class="paper" id="ed" contenteditable="true" role="textbox" aria-multiline="true" aria-label="내용" spellcheck="false"></div>' +
    '<div class="status"><span>1쪽</span><span>1단</span><span id="st-line">1줄</span><span id="st-col">1칸</span><span>[본문]</span><span>1/ 1 구역</span><span>삽입</span><span id="st-len">0자</span></div></div>' +
    '<input type="file" id="f-embed" accept="image/png,image/jpeg,image/gif,image/webp" hidden>' +
    '<fieldset class="fs" id="fs-survey" hidden><legend>설문</legend>' + fld('f-q', '질문', '<input id="f-q" type="text" maxlength="120" autocomplete="off">') +
    '<div id="opt-rows">' + trow() + trow() + '</div><button type="button" class="addrow" data-add="opt">+ 선택지 추가</button></fieldset>' +
    '<div class="formact"><button class="pri" type="submit" id="goBtn">등록</button><a class="ghost" href="#' + lastList + '" style="text-decoration:none">취소</a></div></form>';
}
function composeImage() {
  return '<form class="comp" id="cf" novalidate><div><a class="back" href="#refs">‹ 취소</a><h2>이미지 올리기</h2></div>' +
    '<div class="frow">' + fld('f-title', '제목 (필수)', '<input id="f-title" type="text" maxlength="100" autocomplete="off">', 'grow') +
    fld('f-author', '작성자 이름 (필수)', '<input id="f-author" type="text" maxlength="40" autocomplete="off" value="' + esc(savedName()) + '">', 'nm') + '</div>' +
    fld('f-img', '이미지 (PNG, JPG, GIF, WebP · 20MB 이하)', '<input id="f-img" type="file" accept="image/png,image/jpeg,image/gif,image/webp"><img class="preview" id="pv" alt="" hidden>') +
    '<div class="formact"><button class="pri" type="submit" id="goBtn">등록</button></div></form>';
}
function composeDoc() {
  return '<form class="comp" id="cf" novalidate><div><a class="back" href="#refs">‹ 취소</a><h2>문서 올리기</h2></div>' +
    '<div class="frow">' + fld('f-title', '제목 (필수)', '<input id="f-title" type="text" maxlength="100" autocomplete="off">', 'grow') +
    fld('f-author', '작성자 이름 (필수)', '<input id="f-author" type="text" maxlength="40" autocomplete="off" value="' + esc(savedName()) + '">', 'nm') + '</div>' +
    fld('f-docs', '파일 (PDF, CSV, TXT, MD, JSON · 파일당 20MB 이하)', '<input id="f-docs" type="file" multiple accept=".pdf,.csv,.txt,.md,.json">') +
    '<div class="formact"><button class="pri" type="submit" id="goBtn">등록</button></div></form>';
}

function edEl() { return el('ed'); }
function inEd(node) { var e = edEl(); return !!(e && node && e.contains(node)); }
function focusEd() {
  var e = edEl(); if (!e) return;
  if (document.activeElement !== e) {
    e.focus();
    if (SAVED) { var s = getSelection(); s.removeAllRanges(); s.addRange(SAVED); }
  }
}
function exec(c, v) { focusEd(); document.execCommand(c, false, v == null ? null : v); updateStatus(); }
function updateStatus() {
  var e = edEl(); if (!e) return;
  var s = getSelection(), line = 1, col = 1;
  if (s.anchorNode && inEd(s.anchorNode)) {
    var b = s.anchorNode.nodeType === 1 ? s.anchorNode : s.anchorNode.parentNode;
    while (b && b.parentNode !== e) b = b.parentNode;
    if (b) line = Array.prototype.indexOf.call(e.childNodes, b) + 1;
    col = s.anchorOffset + 1;
  }
  el('st-line').textContent = Math.max(1, line) + '줄';
  el('st-col').textContent = col + '칸';
  el('st-len').textContent = e.innerText.replace(/\s/g, '').length + '자';
}
function curCell() {
  var s = getSelection(); if (!s.anchorNode) return null;
  var n = s.anchorNode.nodeType === 1 ? s.anchorNode : s.anchorNode.parentNode;
  var c = n && n.closest ? n.closest('td,th') : null;
  return c && inEd(c) ? c : null;
}
function tableOp(op) {
  var c = curCell();
  if (!c) { toast('표 안에 커서를 놓고 선택해 주세요.'); return; }
  var tr = c.parentNode, tb = tr.closest('table'), idx = c.cellIndex, rows = Array.prototype.slice.call(tb.rows);
  if (op === 'row+') {
    var nr = document.createElement('tr');
    Array.prototype.forEach.call(tr.cells, function (x) { var d = document.createElement(x.tagName.toLowerCase()); d.innerHTML = '<br>'; nr.appendChild(d); });
    tr.parentNode.insertBefore(nr, tr.nextSibling);
  } else if (op === 'row-') {
    if (rows.length > 1) tr.parentNode.removeChild(tr); else toast('마지막 줄은 지울 수 없습니다.');
  } else if (op === 'col+') {
    rows.forEach(function (r) { var d = document.createElement(r.cells[0] && r.cells[0].tagName === 'TH' ? 'th' : 'td'); d.innerHTML = '<br>'; r.insertBefore(d, r.cells[idx] ? r.cells[idx].nextSibling : null); });
  } else if (op === 'col-') {
    if (tr.cells.length > 1) rows.forEach(function (r) { if (r.cells[idx]) r.removeChild(r.cells[idx]); }); else toast('마지막 칸은 지울 수 없습니다.');
  }
  updateStatus();
}
function insertImageFile(file) {
  if (!file || !assetsApi) return;
  toast('그림을 올리는 중입니다…');
  assetsApi.upload(file).then(function (r) { exec('insertImage', '/_blob/' + r.id); toast('그림을 넣었습니다.'); }, function (e) { toast(errMsg(e)); });
}
function showHelp() {
  modalBox.innerHTML = '<h3>글쓰기 사용 방법</h3><ul><li>제목과 작성자 이름은 꼭 입력해야 등록됩니다.</li><li>맨 위 메뉴와 아래 도구 줄에서 굵게, 정렬, 표, 그림을 쓸 수 있습니다.</li><li>표 안에 커서를 놓고 [표] 메뉴에서 줄과 칸을 더하거나 지웁니다.</li><li>[도구] 메뉴의 "설문 넣기/빼기"로 공지에 설문을 붙입니다.</li><li>붙여넣기는 키보드 Ctrl+V(맥은 ⌘+V)를 사용해 주세요. 글자 모양은 빼고 글자만 붙습니다.</li></ul><div class="formact"><button class="ghost" type="button" data-close>닫기</button></div>';
  modal.hidden = false;
}
function cmd(c) {
  if (c !== 'new') clearArmed = false;
  switch (c) {
    case 'new':
      if (!edEl().innerText.trim() && !edEl().querySelector('img,table')) return;
      if (!clearArmed) { clearArmed = true; toast('한 번 더 선택하면 내용이 모두 지워집니다.'); setTimeout(function () { clearArmed = false; }, 4000); return; }
      clearArmed = false; edEl().innerHTML = ''; updateStatus(); toast('내용을 비웠습니다.'); return;
    case 'save': el('cf').requestSubmit(); return;
    case 'cancel': location.hash = lastList; return;
    case 'undo': exec('undo'); return;
    case 'redo': exec('redo'); return;
    case 'cut': exec('cut'); return;
    case 'copy': exec('copy'); return;
    case 'paste': toast('붙여넣기는 키보드 Ctrl+V(맥은 ⌘+V)를 사용해 주세요.'); return;
    case 'selall': focusEd(); document.execCommand('selectAll'); return;
    case 'z100': edEl().style.fontSize = '1em'; return;
    case 'z125': edEl().style.fontSize = '1.25em'; return;
    case 'z150': edEl().style.fontSize = '1.5em'; return;
    case 'tbl': exec('insertHTML', '<table><tbody>' + '<tr><td><br></td><td><br></td><td><br></td></tr>'.repeat(3) + '</tbody></table><p><br></p>'); return;
    case 'image': focusEd(); el('f-embed').click(); return;
    case 'hr': exec('insertHorizontalRule'); return;
    case 'date': exec('insertText', fmt(Date.now())); return;
    case 'bold': exec('bold'); return;
    case 'italic': exec('italic'); return;
    case 'underline': exec('underline'); return;
    case 'left': exec('justifyLeft'); return;
    case 'center': exec('justifyCenter'); return;
    case 'right': exec('justifyRight'); return;
    case 's2': exec('fontSize', '2'); return;
    case 's3': exec('fontSize', '3'); return;
    case 's5': exec('fontSize', '5'); return;
    case 's6': exec('fontSize', '6'); return;
    case 'ul': exec('insertUnorderedList'); return;
    case 'ol': exec('insertOrderedList'); return;
    case 'survey': var fs = el('fs-survey'); fs.hidden = !fs.hidden; if (!fs.hidden) el('f-q').focus(); return;
    case 'pin': el('f-pin').checked = !el('f-pin').checked; toast(el('f-pin').checked ? '주요공지로 표시합니다.' : '주요공지 표시를 껐습니다.'); return;
    case 'count': toast('공백을 뺀 글자 수: ' + edEl().innerText.replace(/\s/g, '').length + '자'); return;
    case 'row+': case 'row-': case 'col+': case 'col-': tableOp(c); return;
    case 'help': showHelp(); return;
  }
}
function closeMenus() {
  Array.prototype.forEach.call(document.querySelectorAll('.dd'), function (d) { d.hidden = true; });
  Array.prototype.forEach.call(document.querySelectorAll('.mi'), function (m) { m.setAttribute('aria-expanded', 'false'); });
}

function done(target, msg) { saving = false; location.hash = target; toast(msg); }
function fail(btn, e) { saving = false; btn.disabled = false; toast(errMsg(e)); }

function submitNotice(kind, btn) {
  var title = val('f-title'), author = val('f-author'), e = edEl();
  if (!title) { toast('제목을 입력해 주세요.'); el('f-title').focus(); return; }
  if (!author) { toast('작성자 이름을 입력해 주세요.'); el('f-author').focus(); return; }
  var text = e.innerText.replace(/\s+/g, ' ').trim();
  if (!text && !e.querySelector('img,table')) { toast('내용을 입력해 주세요.'); e.focus(); return; }
  var html = cleanHtml(e.innerHTML);
  if (html.length > 200000) { toast('내용이 너무 깁니다. 줄여서 다시 등록해 주세요.'); return; }
  var o = { kind: kind, title: title, author: author, html: html, text: text.slice(0, 600), ts: Date.now(), pinned: el('f-pin').checked };
  if (!el('fs-survey').hidden) {
    var q = val('f-q'), opts = [];
    Array.prototype.forEach.call(document.querySelectorAll('#opt-rows .so'), function (i) { var t = i.value.trim(); if (t && opts.indexOf(t) < 0) opts.push(t); });
    if (!q || opts.length < 2) { toast('설문 질문과 서로 다른 선택지를 두 개 이상 입력해 주세요.'); return; }
    o.survey = { q: q, o: opts };
  }
  if (saving || !db) return;
  saving = true; btn.disabled = true; rememberName(author);
  db.doc('notices/' + newId('n')).set(o).then(function () { done(lastList, '공지를 등록했습니다.'); }, function (er) { fail(btn, er); });
}
function submitImage(btn) {
  var title = val('f-title'), author = val('f-author'), file = el('f-img').files[0];
  if (!title) { toast('제목을 입력해 주세요.'); return; }
  if (!author) { toast('작성자 이름을 입력해 주세요.'); el('f-author').focus(); return; }
  if (!file) { toast('이미지 파일을 선택해 주세요.'); return; }
  if (saving || !db || !assetsApi) return;
  saving = true; btn.disabled = true; rememberName(author);
  assetsApi.upload(file).then(function (r) { return db.doc('images/' + newId('i')).set({ title: title, author: author, ts: Date.now(), aid: r.id }); })
    .then(function () { done('refs', '이미지를 등록했습니다.'); }, function (e) { fail(btn, e); });
}
function submitDoc(btn) {
  var title = val('f-title'), author = val('f-author'), list = Array.prototype.slice.call(el('f-docs').files);
  if (!title) { toast('제목을 입력해 주세요.'); return; }
  if (!author) { toast('작성자 이름을 입력해 주세요.'); el('f-author').focus(); return; }
  if (!list.length) { toast('파일을 선택해 주세요.'); return; }
  for (var i = 0; i < list.length; i++) {
    if (!FILETYPES[list[i].name.split('.').pop().toLowerCase()]) { toast('지원하지 않는 형식입니다: ' + list[i].name); return; }
  }
  if (saving || !db || !assetsApi) return;
  saving = true; btn.disabled = true; rememberName(author);
  var files = [];
  list.reduce(function (p, f) {
    return p.then(function () { return assetsApi.upload(f, { type: FILETYPES[f.name.split('.').pop().toLowerCase()] }).then(function (r) { files.push({ n: f.name, s: r.sizeBytes, id: r.id }); }); });
  }, Promise.resolve()).then(function () { return db.doc('docs/' + newId('f')).set({ title: title, author: author, ts: Date.now(), files: files }); })
    .then(function () { done('refs', '문서를 등록했습니다.'); }, function (e) { fail(btn, e); });
}

/* ---------- delete / image viewer ---------- */
function removeAsset(id) { if (assetsApi && id) assetsApi.delete(id).then(null, function () {}); }
function doDelete(spec) {
  var p = spec.split(':'), kind = p[0], id = p[1], ref, extra = function () {};
  if (kind === 'notice') {
    var n = find(STORE.notices, id); ref = db.doc('notices/' + id);
    extra = function () { var m, re = /\/_blob\/([0-9a-f]{32})/g, h = n ? (n.html || '') : ''; while ((m = re.exec(h))) removeAsset(m[1]); };
  } else if (kind === 'image') {
    var im = find(STORE.images, id); ref = db.doc('images/' + id);
    extra = function () { if (im) removeAsset(im.aid); };
  } else {
    var d = find(STORE.docs, id); ref = db.doc('docs/' + id);
    extra = function () { if (d) (d.files || []).forEach(function (f) { removeAsset(f.id); }); };
  }
  ref.delete().then(function () {
    extra(); modal.hidden = true; toast('삭제했습니다.');
    if (kind === 'notice') location.hash = lastList;
  }, function (e) { toast(errMsg(e)); });
}
function showImage(x) {
  var u = blob(x.aid);
  modalBox.innerHTML = '<h3>' + esc(x.title) + '</h3><div class="meta">' + esc(x.author) + ' · ' + fmt(x.ts) + '</div>' +
    (u ? '<img src="' + u + '" alt="' + esc(x.title) + '">' : '<span class="ph">' + IMG + '</span>') +
    '<div class="formact">' + (ME.editor ? '<button class="del" type="button" data-del="image:' + esc(x.id) + '">삭제</button>' : '') + '<button class="ghost" type="button" data-close>닫기</button></div>';
  modal.hidden = false;
}

/* ---------- render / refresh ---------- */
function setSide(cur) {
  Array.prototype.forEach.call(document.querySelectorAll('.side a'), function (a) {
    if (a.getAttribute('data-r') === cur) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  el('writeBtn').hidden = !(ME.canWrite && db);
}
function writeTarget() { return route === 'dept' ? 'dept' : route === 'refs' ? (state.refs.tab === 'img' ? 'image' : 'doc') : 'hospital'; }

function render() {
  modal.hidden = true; closeMenus();
  var h = (location.hash || '#home').slice(1);
  if (h.indexOf('notice-') === 0) {
    route = 'detail'; curId = h.slice(7);
    el('crumb').textContent = '› 공지보기'; setSide('');
    renderDetail(); window.scrollTo(0, 0); return;
  }
  if (h.indexOf('write-') === 0) {
    route = 'write'; writeKind = h.slice(6);
    el('crumb').textContent = '› 글쓰기'; setSide('');
    if (!INIT) view.innerHTML = '<div class="empty">불러오는 중…</div>';
    else if (!ME.canWrite || !db) view.innerHTML = '<a class="back" href="#' + lastList + '">‹ 목록으로</a><div class="empty">이 화면에서는 글을 올릴 수 없습니다.</div>';
    else if (writeKind === 'hospital' || writeKind === 'dept') { view.innerHTML = composeNotice(writeKind); edEl().focus(); updateStatus(); }
    else if (writeKind === 'image' && assetsApi) view.innerHTML = composeImage();
    else if (writeKind === 'doc' && assetsApi) view.innerHTML = composeDoc();
    else view.innerHTML = '<a class="back" href="#refs">‹ 목록으로</a><div class="empty">파일을 올릴 수 있는 권한이 없습니다.</div>';
    window.scrollTo(0, 0); return;
  }
  route = LABELS[h] ? h : 'home';
  lastList = route === 'home' ? 'hospital' : route;
  if (route === 'home') lastList = 'home';
  el('crumb').textContent = route === 'home' ? '' : '› ' + LABELS[route];
  setSide(route);
  if (route === 'home') view.innerHTML = homeView();
  else if (route === 'refs') { view.innerHTML = refsShell(); refsList(); syncTabs('refs'); }
  else { view.innerHTML = noticeShell(); noticeList(route); syncTabs(route); }
  var q = el('q'); if (q) q.value = state[route].q || '';
  window.scrollTo(0, 0);
}
function refresh() {
  if (route === 'home') view.innerHTML = homeView();
  else if (route === 'hospital' || route === 'dept') noticeList(route);
  else if (route === 'refs') refsList();
  else if (route === 'detail') {
    var f = el('sv');
    if (f && (f.querySelector('input[type="radio"]:checked:not(:disabled)') || document.activeElement === el('sv-name'))) return;
    renderDetail();
  }
}

/* ---------- events ---------- */
var armed = null;
function onDel(t) {
  var spec = t.getAttribute('data-del');
  if (armed === t) { armed = null; doDelete(spec); return; }
  if (armed) armed.textContent = armed.getAttribute('data-label');
  armed = t; t.setAttribute('data-label', t.textContent); t.textContent = '한 번 더 누르면 삭제';
  setTimeout(function () { if (armed === t) { t.textContent = t.getAttribute('data-label'); armed = null; } }, 4000);
}
function onClick(e) {
  var t;
  if ((t = e.target.closest('[data-close]'))) { modal.hidden = true; return; }
  if ((t = e.target.closest('[data-del]'))) { onDel(t); return; }
  if ((t = e.target.closest('[data-img]'))) { var x = find(STORE.images, t.getAttribute('data-img')); if (x) showImage(x); return; }
  if ((t = e.target.closest('[data-tab]'))) {
    state[route].tab = t.getAttribute('data-tab'); syncTabs(route);
    if (route === 'refs') refsList(); else noticeList(route);
    return;
  }
  if (e.target.closest('[data-write]')) { location.hash = 'write-' + writeTarget(); return; }
  if ((t = e.target.closest('[data-menu]'))) {
    var d = el('dd-' + t.getAttribute('data-menu')), open = d.hidden;
    closeMenus(); d.hidden = !open; t.setAttribute('aria-expanded', String(open));
    return;
  }
  if ((t = e.target.closest('[data-cmd]'))) { closeMenus(); cmd(t.getAttribute('data-cmd')); return; }
  if ((t = e.target.closest('[data-add]'))) {
    var wrap = el('opt-rows');
    if (wrap.children.length >= 8) { toast('선택지는 8개까지 추가할 수 있습니다.'); return; }
    wrap.insertAdjacentHTML('beforeend', trow()); wrap.lastChild.querySelector('input').focus();
    return;
  }
  if ((t = e.target.closest('.x'))) {
    var row = t.closest('.trow');
    if (row.parentNode.children.length > 2) row.remove();
    return;
  }
  closeMenus();
}
view.addEventListener('click', onClick);
modal.addEventListener('click', function (e) { if (e.target === modal) modal.hidden = true; else onClick(e); });
el('writeBtn').onclick = function () { location.hash = 'write-' + writeTarget(); };
document.addEventListener('click', function (e) { if (!e.target.closest('.mwrap')) closeMenus(); });
document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { modal.hidden = true; closeMenus(); } });
view.addEventListener('mousedown', function (e) { if (e.target.closest('.hwp button')) e.preventDefault(); });
document.addEventListener('selectionchange', function () {
  var s = getSelection();
  if (route === 'write' && s.rangeCount && inEd(s.anchorNode)) { SAVED = s.getRangeAt(0).cloneRange(); updateStatus(); }
});
view.addEventListener('input', function (e) {
  if (e.target.id === 'q') {
    state[route].q = e.target.value;
    if (route === 'refs') refsList(); else noticeList(route);
  } else if (e.target.id === 'ed') updateStatus();
});
view.addEventListener('paste', function (e) {
  if (!e.target.closest || !e.target.closest('#ed')) return;
  e.preventDefault();
  var t = (e.clipboardData || window.clipboardData).getData('text/plain');
  if (t) document.execCommand('insertText', false, t);
});
view.addEventListener('change', function (e) {
  var t = e.target;
  if (t.id === 'f-embed') { insertImageFile(t.files[0]); t.value = ''; }
  else if (t.id === 'f-img') {
    var pv = el('pv'), f = t.files[0];
    if (f && pv) { pv.src = URL.createObjectURL(f); pv.hidden = false; } else if (pv) pv.hidden = true;
  }
});
view.addEventListener('submit', function (e) {
  if (e.target.id !== 'cf') return;
  e.preventDefault();
  var btn = el('goBtn');
  if (writeKind === 'hospital' || writeKind === 'dept') submitNotice(writeKind, btn);
  else if (writeKind === 'image') submitImage(btn);
  else submitDoc(btn);
});
window.addEventListener('hashchange', render);

/* ---------- data ---------- */
function sub(coll, key) {
  var timer = setTimeout(function () { if (STATUS[key] === 'loading') { STATUS[key] = 'slow'; refresh(); } }, 10000);
  db.collection(coll).onSnapshot(function (s) {
    clearTimeout(timer);
    STORE[key] = s.docs.map(function (d) { var o = d.data() || {}; o.id = d.id; return o; });
    STATUS[key] = 'ready'; refresh();
  }, function () { clearTimeout(timer); STATUS[key] = 'error'; refresh(); });
}

render();
Promise.all([use('user'), use('db'), use('assets')]).then(function (r) {
  var u = r[0]; db = r[1]; assetsApi = r[2];
  if (!u) return;
  return u.canEdit().then(function (v) { ME.editor = !!v; }).then(function () { return u.can('data.write'); }).then(function (c) { ME.canWrite = c !== false; });
}).then(function () {
  INIT = true;
  if (!db) ME.canWrite = false;
  if (db) {
    loadMine();
    sub('notices', 'notices'); sub('images', 'images'); sub('docs', 'docs');
    if (ME.editor) db.collection('answers').onSnapshot(function (s) { ANS.all = s.docs.map(function (d) { return d.data() || {}; }); refresh(); }, function () {});
  } else { STATUS.notices = STATUS.images = STATUS.docs = 'nodb'; }
  render();
});
