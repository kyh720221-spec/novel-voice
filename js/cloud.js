/* 클라우드 폴더 가져오기 (OneDrive, Google Drive). 서버 없이 브라우저에서 직접 OAuth·API를 호출합니다.
 * 새 클라우드(Dropbox 등)를 넣으려면 아래 provider 인터페이스대로 객체를 만들어 NV.cloud.register(p) 하면 됩니다.
 *
 * provider = {
 *   id, label, icon, rootName,
 *   guideHtml,                                  // 클라이언트 ID 만드는 법 (HTML)
 *   idHint,                                     // 입력창 힌트
 *   startAuth(clientId) -> Promise              // 로그인 화면으로 이동(리디렉션)
 *   finishAuth(params, pending) -> Promise<{token, expiresIn}>   // 돌아왔을 때 토큰 얻기
 *   list(token, folderId|null) -> Promise<[{id,name,isFolder,size,...}]>
 *   download(token, entry) -> Promise<{name, buf}>
 *   isSupported(entry) -> boolean               // 읽을 수 있는 파일인가
 * }
 */
(function () {
  'use strict';
  var NV = (window.NV = window.NV || {});
  var LS_KEY = 'novelvoice.cloud.v1';
  var SS_TOK = 'novelvoice.cloud.tok';
  var SS_PEND = 'novelvoice.cloud.pend';
  var providers = {}, order = [];
  var ui = { el: null, pid: null, stacks: {}, busy: false };

  /* ---------- 공통 유틸 ---------- */
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function api() { return NV.appApi || {}; }
  function toast(m) { if (api().toast) api().toast(m); }
  function redirectUri() { return location.origin + location.pathname; }
  function loadCfg() { try { return JSON.parse(localStorage.getItem(LS_KEY) || '{}') || {}; } catch (e) { return {}; } }
  function saveCfg(c) { try { localStorage.setItem(LS_KEY, JSON.stringify(c)); } catch (e) {} }
  function getClientId(pid) { var c = loadCfg(); return (c[pid] && c[pid].clientId) || ''; }
  function setClientId(pid, id) { var c = loadCfg(); c[pid] = c[pid] || {}; c[pid].clientId = id; saveCfg(c); }
  function tokens() { try { return JSON.parse(sessionStorage.getItem(SS_TOK) || '{}') || {}; } catch (e) { return {}; } }
  function getToken(pid) { var t = tokens()[pid]; return t && t.exp > Date.now() + 20000 ? t.token : null; }
  function setToken(pid, token, expiresIn) {
    var t = tokens(); t[pid] = { token: token, exp: Date.now() + (Number(expiresIn) || 3000) * 1000 };
    try { sessionStorage.setItem(SS_TOK, JSON.stringify(t)); } catch (e) {}
  }
  function clearToken(pid) { var t = tokens(); delete t[pid]; try { sessionStorage.setItem(SS_TOK, JSON.stringify(t)); } catch (e) {} }
  function b64url(bytes) {
    var s = ''; for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function rand(nBytes) { var a = new Uint8Array(nBytes); crypto.getRandomValues(a); return b64url(a); }
  async function sha256(str) {
    var d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
    return new Uint8Array(d);
  }
  function fmtSize(n) {
    n = Number(n) || 0;
    if (n < 1024) return n + 'B';
    if (n < 1048576) return Math.round(n / 1024) + 'KB';
    return (n / 1048576).toFixed(1) + 'MB';
  }
  function authError(msg, code) { var e = new Error(msg); e.code = code || 'cloud'; return e; }
  async function checkResp(r) {
    if (r.ok) return r;
    if (r.status === 401) throw authError('연결이 만료됐어요. 다시 연결해 주세요.', 'expired');
    if (r.status === 403) throw authError('이 폴더를 볼 권한이 없어요. 연결 설정(권한)을 확인해 주세요.', 'forbidden');
    if (r.status === 429) throw authError('요청이 너무 많아요. 잠시 뒤에 다시 시도해 주세요.', 'rate');
    throw authError('클라우드에서 응답을 받지 못했어요 (' + r.status + ').', 'http');
  }
  async function getJson(url, token) {
    var r = await checkResp(await fetch(url, { headers: { Authorization: 'Bearer ' + token } }));
    return r.json();
  }

  /* ---------- OneDrive ---------- */
  var GRAPH = 'https://graph.microsoft.com/v1.0';
  var onedrive = {
    id: 'onedrive', label: 'OneDrive', icon: '☁️', rootName: 'OneDrive',
    idHint: '예: 12345678-aaaa-bbbb-cccc-1234567890ab',
    guideHtml:
      '<ol>' +
      '<li><b>portal.azure.com</b>에 내 Microsoft 계정으로 로그인합니다. (무료 계정이면 돼요)</li>' +
      '<li>위쪽 검색창에 <b>앱 등록</b>을 입력해 열고 <b>＋ 새 등록</b>을 누릅니다.</li>' +
      '<li>이름: <b>소설낭독</b> 아무거나. <b>지원되는 계정 유형</b>은 “<b>모든 조직 디렉터리의 계정 및 개인 Microsoft 계정</b>”(개인 OneDrive를 쓰려면 꼭 이것)을 고릅니다.</li>' +
      '<li><b>리디렉션 URI</b>에서 플랫폼을 <b>단일 페이지 애플리케이션(SPA)</b>으로 고르고, 위의 <b>리디렉션 주소</b>를 그대로 붙여 넣은 뒤 <b>등록</b>.</li>' +
      '<li>등록된 앱의 <b>개요</b> 화면에서 <b>애플리케이션(클라이언트) ID</b>를 복사해 위 입력칸에 붙여 넣고 <b>저장</b>.</li>' +
      '<li>(확인) <b>API 사용 권한</b>에 <b>Microsoft Graph → Files.Read, User.Read</b>(위임됨)가 있으면 돼요. 처음 연결할 때 동의 화면이 떠요.</li>' +
      '</ol>',
    isSupported: function (e) { return !e.isFolder && NV.formats.hasName(e.name); },
    startAuth: async function (clientId) {
      var verifier = rand(64);
      var challenge = b64url(await sha256(verifier));
      var state = rand(16);
      sessionStorage.setItem(SS_PEND, JSON.stringify({ provider: 'onedrive', state: state, verifier: verifier, clientId: clientId, ts: Date.now() }));
      var q = new URLSearchParams({
        client_id: clientId, response_type: 'code', redirect_uri: redirectUri(), response_mode: 'query',
        scope: 'Files.Read User.Read', state: state, code_challenge: challenge, code_challenge_method: 'S256'
      });
      location.assign('https://login.microsoftonline.com/common/oauth2/v2.0/authorize?' + q.toString());
    },
    finishAuth: async function (params, pend) {
      var code = params.get('code');
      if (!code) throw authError('로그인 응답에 인증 코드가 없어요.', 'auth');
      var body = new URLSearchParams({
        client_id: pend.clientId, grant_type: 'authorization_code', code: code,
        redirect_uri: redirectUri(), code_verifier: pend.verifier, scope: 'Files.Read User.Read'
      });
      var r = await fetch('https://login.microsoftonline.com/common/oauth2/v2.0/token', {
        method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: body.toString()
      });
      var j = await r.json().catch(function () { return {}; });
      if (!r.ok || !j.access_token) throw authError('로그인 확인에 실패했어요. ' + (j.error_description ? j.error_description.split('\n')[0] : ''), 'auth');
      return { token: j.access_token, expiresIn: j.expires_in };
    },
    list: async function (token, folderId) {
      var url = folderId
        ? GRAPH + '/me/drive/items/' + encodeURIComponent(folderId) + '/children?$top=200'
        : GRAPH + '/me/drive/root/children?$top=200';
      var out = [], guard = 0;
      while (url && guard++ < 200) {
        var j = await getJson(url, token);
        (j.value || []).forEach(function (it) {
          out.push({
            id: it.id, name: it.name, isFolder: !!it.folder, size: it.size || 0,
            dl: it['@microsoft.graph.downloadUrl'] || ''
          });
        });
        url = j['@odata.nextLink'] || '';
      }
      return out;
    },
    download: async function (token, e) {
      if (e.dl) {
        try {
          var r0 = await fetch(e.dl);
          if (r0.ok) return { name: e.name, buf: new Uint8Array(await r0.arrayBuffer()) };
        } catch (err) { /* 아래 대체 경로 */ }
      }
      var r = await checkResp(await fetch(GRAPH + '/me/drive/items/' + encodeURIComponent(e.id) + '/content', { headers: { Authorization: 'Bearer ' + token } }));
      return { name: e.name, buf: new Uint8Array(await r.arrayBuffer()) };
    }
  };

  /* ---------- Google Drive ---------- */
  var GAPI = 'https://www.googleapis.com/drive/v3';
  var GDOC = 'application/vnd.google-apps.document';
  var GFOLDER = 'application/vnd.google-apps.folder';
  var gdrive = {
    id: 'gdrive', label: 'Google Drive', icon: '📁', rootName: '내 드라이브',
    idHint: '예: 1234567890-abcdefg.apps.googleusercontent.com',
    guideHtml:
      '<ol>' +
      '<li><b>console.cloud.google.com</b>에 구글 계정으로 로그인하고 위쪽 프로젝트 선택에서 <b>새 프로젝트</b>를 만듭니다. (무료)</li>' +
      '<li>왼쪽 메뉴 <b>API 및 서비스 → 라이브러리</b>에서 <b>Google Drive API</b>를 찾아 <b>사용</b>을 누릅니다.</li>' +
      '<li><b>OAuth 동의 화면</b>을 열어 사용자 유형 <b>외부</b>로 만들고, 앱 이름만 적어 저장합니다. 게시 상태가 “테스트”이면 <b>테스트 사용자</b>에 <b>내 구글 계정 이메일</b>을 추가하세요.</li>' +
      '<li><b>사용자 인증 정보 → ＋ 사용자 인증 정보 만들기 → OAuth 클라이언트 ID</b>를 누르고 유형을 <b>웹 애플리케이션</b>으로 고릅니다.</li>' +
      '<li><b>승인된 JavaScript 원본</b>에는 <b id="gOrigin"></b> 를, <b>승인된 리디렉션 URI</b>에는 위의 <b>리디렉션 주소</b>를 넣고 <b>만들기</b>.</li>' +
      '<li>나온 <b>클라이언트 ID</b>(…apps.googleusercontent.com)를 복사해 위 입력칸에 붙여 넣고 <b>저장</b>. 범위는 <b>읽기 전용(drive.readonly)</b>만 써요.</li>' +
      '<li>처음 연결할 때 “확인되지 않은 앱” 경고가 뜨면 <b>고급 → (앱 이름)으로 이동</b>을 누르세요. 내가 만든 앱이라 안전해요.</li>' +
      '</ol>',
    isSupported: function (e) { return !e.isFolder && (e.mime === GDOC || NV.formats.hasName(e.name)); },
    startAuth: async function (clientId) {
      var state = rand(16);
      sessionStorage.setItem(SS_PEND, JSON.stringify({ provider: 'gdrive', state: state, clientId: clientId, ts: Date.now() }));
      var q = new URLSearchParams({
        client_id: clientId, redirect_uri: redirectUri(), response_type: 'token',
        scope: 'https://www.googleapis.com/auth/drive.readonly', state: state, include_granted_scopes: 'true'
      });
      location.assign('https://accounts.google.com/o/oauth2/v2/auth?' + q.toString());
    },
    finishAuth: async function (params) {
      var tok = params.get('access_token');
      if (!tok) throw authError('로그인 응답에 접근 토큰이 없어요.', 'auth');
      return { token: tok, expiresIn: params.get('expires_in') };
    },
    list: async function (token, folderId) {
      var q = "'" + (folderId || 'root') + "' in parents and trashed=false";
      var out = [], page = '', guard = 0;
      do {
        var url = GAPI + '/files?q=' + encodeURIComponent(q) + '&fields=' + encodeURIComponent('nextPageToken,files(id,name,mimeType,size)') +
          '&pageSize=200&orderBy=name&supportsAllDrives=true&includeItemsFromAllDrives=true' + (page ? '&pageToken=' + encodeURIComponent(page) : '');
        var j = await getJson(url, token);
        (j.files || []).forEach(function (f) {
          out.push({ id: f.id, name: f.name, isFolder: f.mimeType === GFOLDER, mime: f.mimeType, size: Number(f.size) || 0 });
        });
        page = j.nextPageToken || '';
      } while (page && guard++ < 200);
      return out;
    },
    download: async function (token, e) {
      var url, name = e.name;
      if (e.mime === GDOC) {
        url = GAPI + '/files/' + encodeURIComponent(e.id) + '/export?mimeType=' + encodeURIComponent('text/plain');
        if (!/\.txt$/i.test(name)) name += '.txt';
      } else {
        url = GAPI + '/files/' + encodeURIComponent(e.id) + '?alt=media&supportsAllDrives=true';
      }
      var r = await checkResp(await fetch(url, { headers: { Authorization: 'Bearer ' + token } }));
      return { name: name, buf: new Uint8Array(await r.arrayBuffer()) };
    }
  };

  function register(p) { if (!providers[p.id]) order.push(p.id); providers[p.id] = p; }
  register(onedrive);
  register(gdrive);

  /* ---------- 리디렉션 복귀 처리 ---------- */
  async function handleReturn() {
    var raw = sessionStorage.getItem(SS_PEND);
    if (!raw) return null;
    var pend; try { pend = JSON.parse(raw); } catch (e) { sessionStorage.removeItem(SS_PEND); return null; }
    var q = new URLSearchParams(location.search);
    var h = new URLSearchParams((location.hash || '').replace(/^#/, ''));
    var params = (q.get('state') || q.get('code') || q.get('error')) ? q : (h.get('state') || h.get('access_token') || h.get('error')) ? h : null;
    if (!params) return null;
    if (params.get('state') !== pend.state) return null;   // 우리가 시작한 로그인이 아님
    sessionStorage.removeItem(SS_PEND);
    try { history.replaceState(null, '', redirectUri()); } catch (e) {}
    var p = providers[pend.provider];
    if (!p) return null;
    if (params.get('error')) {
      return { pid: p.id, error: (params.get('error_description') || params.get('error') || '').split('\n')[0] };
    }
    if (Date.now() - (pend.ts || 0) > 15 * 60 * 1000) return { pid: p.id, error: '로그인 시간이 지나 다시 시도가 필요해요.' };
    try {
      var res = await p.finishAuth(params, pend);
      setToken(p.id, res.token, res.expiresIn);
      return { pid: p.id, ok: true };
    } catch (e) { return { pid: p.id, error: e.message || '연결에 실패했어요.' }; }
  }

  /* ---------- 모달 UI ---------- */
  function ensureModal() {
    if (ui.el) return ui.el;
    var el = document.createElement('div');
    el.id = 'cloudModal'; el.className = 'cmodal'; el.hidden = true;
    el.innerHTML =
      '<div class="cbox" role="dialog" aria-modal="true" aria-label="클라우드 폴더 넣기">' +
      '<div class="chead"><b>☁️ 클라우드 폴더 넣기</b><button type="button" class="cx" id="cloudClose" aria-label="닫기">✕</button></div>' +
      '<div class="ctabs" id="cloudTabs"></div>' +
      '<div class="cbody" id="cloudBody"></div>' +
      '</div>';
    document.body.appendChild(el);
    el.addEventListener('click', function (e) {
      if (e.target === el) closeModal();
    });
    $('cloudClose').addEventListener('click', closeModal);
    $('cloudTabs').addEventListener('click', function (e) {
      var b = e.target.closest('[data-p]'); if (!b || ui.busy) return;
      ui.pid = b.dataset.p; render();
    });
    $('cloudBody').addEventListener('click', onBodyClick);
    ui.el = el;
    return el;
  }
  function firstConnected() { for (var i = 0; i < order.length; i++) if (getToken(order[i])) return order[i]; return null; }
  function openModal(pid) {
    ensureModal();
    ui.pid = pid || ui.pid || firstConnected() || order[0];
    ui.el.hidden = false;
    document.body.classList.add('modal-open');
    render();
  }
  function closeModal() {
    if (!ui.el) return;
    ui.el.hidden = true;
    document.body.classList.remove('modal-open');
  }
  function crumbs(pid) {
    var p = providers[pid];
    if (!ui.stacks[pid] || !ui.stacks[pid].length) ui.stacks[pid] = [{ id: null, name: p.rootName }];
    return ui.stacks[pid];
  }

  function setupHTML(p, connected) {
    var cid = getClientId(p.id);
    var inner =
      '<label class="lbl" for="cl-id">클라이언트 ID (한 번만 저장하면 돼요)</label>' +
      '<div class="crow"><input id="cl-id" type="text" inputmode="text" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="' + esc(p.idHint) + '" value="' + esc(cid) + '">' +
      '<button type="button" class="btn secondary small" data-act="saveid">저장</button></div>' +
      '<label class="lbl" for="cl-ru">리디렉션 주소 (아래 등록 화면에 그대로 붙여 넣어요)</label>' +
      '<div class="crow"><input id="cl-ru" type="text" readonly value="' + esc(redirectUri()) + '">' +
      '<button type="button" class="btn secondary small" data-act="copyru">복사</button></div>' +
      '<details class="guide"><summary>📘 클라이언트 ID 만드는 법 (무료, 약 5분)</summary>' + p.guideHtml +
      '<p class="hint">내 파일은 내 기기와 ' + esc(p.label) + ' 사이에서만 오가요. 이 앱에는 서버가 없어서 내 글이 다른 곳으로 가지 않아요.</p></details>';
    if (connected) return '<details class="guide cset"><summary>⚙️ 연결 설정 (클라이언트 ID·리디렉션 주소)</summary>' + inner + '</details>';
    return '<div class="csetup">' + inner +
      '<button type="button" class="btn primary big" data-act="connect">🔗 ' + esc(p.label) + ' 연결하기</button></div>';
  }

  function render() {
    var el = ensureModal();
    var tabs = order.map(function (id) {
      var p = providers[id];
      return '<button type="button" data-p="' + id + '" class="' + (id === ui.pid ? 'on' : '') + '">' + p.icon + ' ' + esc(p.label) + '</button>';
    }).join('');
    $('cloudTabs').innerHTML = tabs;
    var p = providers[ui.pid];
    var tok = getToken(p.id);
    var body = $('cloudBody');
    if (!tok) {
      body.innerHTML = '<p class="hint">' + esc(p.label) + '의 폴더를 통째로 가져오려면 먼저 한 번 연결해야 해요. 아래에 클라이언트 ID를 저장한 뒤 <b>연결하기</b>를 누르면 ' + esc(p.label) + ' 로그인 화면으로 이동했다가 이 앱으로 돌아와요.</p>' + setupHTML(p, false);
      fillOrigin();
      return;
    }
    body.innerHTML = '<div class="cbrowser" id="cBrowser"><p class="hint">불러오는 중…</p></div>' + setupHTML(p, true);
    fillOrigin();
    loadFolder(p);
  }
  function fillOrigin() { var o = document.getElementById('gOrigin'); if (o) o.textContent = location.origin; }

  async function loadFolder(p) {
    var st = crumbs(p.id), cur = st[st.length - 1], tok = getToken(p.id);
    var box = $('cBrowser'); if (!box) return;
    var seq = (ui.seq = (ui.seq || 0) + 1);
    try {
      var list = await p.list(tok, cur.id);
      if (seq !== ui.seq || ui.pid !== p.id || !$('cBrowser')) return;
      list.sort(function (a, b) {
        if (a.isFolder !== b.isFolder) return a.isFolder ? -1 : 1;
        return String(a.name).localeCompare(String(b.name), 'ko', { numeric: true });
      });
      ui.current = { pid: p.id, folder: cur, list: list };
      var folders = list.filter(function (e) { return e.isFolder; }).length;
      var ok = list.filter(function (e) { return p.isSupported(e); }).length;
      var other = list.length - folders - ok;
      var crumbHtml = st.map(function (c, i) {
        return '<button type="button" class="crumb' + (i === st.length - 1 ? ' last' : '') + '" data-act="crumb" data-i="' + i + '">' + esc(c.name) + '</button>';
      }).join('<span class="sep">›</span>');
      var rows = list.map(function (e, i) {
        if (e.isFolder) return '<li><button type="button" class="row folder" data-act="enter" data-i="' + i + '">📁 <span>' + esc(e.name) + '</span><em>›</em></button></li>';
        var sup = p.isSupported(e);
        return '<li class="row file' + (sup ? '' : ' no') + '">' + (sup ? '📄' : '🚫') + ' <span>' + esc(e.name) + '</span><em>' + fmtSize(e.size) + (sup ? '' : ' · 못 읽는 형식') + '</em></li>';
      }).join('') || '<li class="empty">이 폴더는 비어 있어요.</li>';
      box.innerHTML =
        '<nav class="crumbs" aria-label="경로">' + crumbHtml + '</nav>' +
        '<ul class="clist">' + rows + '</ul>' +
        '<p class="hint">이 폴더: 하위 폴더 ' + folders + '개 · 읽을 수 있는 파일 ' + ok + '개' + (other ? ' · 건너뛸 파일 ' + other + '개' : '') + ' (하위 폴더 안의 파일도 함께 가져와요)</p>' +
        '<button type="button" class="btn primary big" data-act="import">📥 이 폴더 통째로 가져오기</button>' +
        '<div class="crow end"><button type="button" class="btn danger small" data-act="disconnect">연결 해제</button></div>';
    } catch (err) {
      if (err && err.code === 'expired') { clearToken(p.id); }
      if (seq === ui.seq && $('cBrowser')) {
        $('cBrowser').innerHTML = '<p class="cerr">' + esc(err.message || '폴더를 불러오지 못했어요.') + '</p>' +
          (err.code === 'expired' ? '<button type="button" class="btn primary" data-act="rerender">다시 연결하기</button>' : '<button type="button" class="btn secondary" data-act="retry">다시 시도</button>');
      }
    }
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return fallbackCopy(text); });
    }
    return Promise.resolve(fallbackCopy(text));
  }
  function fallbackCopy(text) {
    try {
      var t = document.createElement('textarea'); t.value = text; t.setAttribute('readonly', '');
      t.style.position = 'fixed'; t.style.opacity = '0'; document.body.appendChild(t); t.select();
      var ok = document.execCommand('copy'); t.remove(); return ok;
    } catch (e) { return false; }
  }

  async function onBodyClick(e) {
    var b = e.target.closest('[data-act]'); if (!b || ui.busy) return;
    var p = providers[ui.pid], act = b.dataset.act;
    if (act === 'saveid') {
      var v = ($('cl-id').value || '').trim();
      setClientId(p.id, v);
      toast(v ? '클라이언트 ID를 저장했어요.' : '클라이언트 ID를 지웠어요.');
    } else if (act === 'copyru') {
      var ok = await copyText($('cl-ru').value);
      toast(ok ? '리디렉션 주소를 복사했어요.' : '복사하지 못했어요. 주소를 길게 눌러 직접 복사해 주세요.');
    } else if (act === 'connect') {
      var id = ($('cl-id').value || '').trim();
      if (!id) { toast('먼저 클라이언트 ID를 붙여 넣고 저장해 주세요. 아래 “만드는 법”을 열어 보세요.'); return; }
      setClientId(p.id, id);
      if (!(window.crypto && crypto.subtle)) { toast('이 브라우저(또는 주소)에서는 보안 로그인을 쓸 수 없어요. https 주소에서 열어 주세요.'); return; }
      toast(p.label + ' 로그인 화면으로 이동해요…');
      try { await p.startAuth(id); } catch (err) { toast('연결을 시작하지 못했어요. ' + (err.message || '')); }
    } else if (act === 'crumb') {
      var st = crumbs(p.id); st.length = (+b.dataset.i) + 1; ui.stacks[p.id] = st; loadFolder(p);
    } else if (act === 'enter') {
      var ent = ui.current && ui.current.list[+b.dataset.i]; if (!ent) return;
      crumbs(p.id).push({ id: ent.id, name: ent.name }); loadFolder(p);
    } else if (act === 'retry') {
      loadFolder(p);
    } else if (act === 'rerender') {
      render();
    } else if (act === 'disconnect') {
      clearToken(p.id); ui.stacks[p.id] = null; toast(p.label + ' 연결을 해제했어요.'); render();
    } else if (act === 'import') {
      var st2 = crumbs(p.id); var folder = st2[st2.length - 1];
      importFolder(p, folder);
    }
  }

  /* ---------- 폴더 통째로 가져오기 ---------- */
  async function importFolder(p, folder) {
    var A = api();
    if (!A.importSeries) { toast('가져오기 기능을 찾지 못했어요. 새로고침해 주세요.'); return; }
    var tok = getToken(p.id);
    if (!tok) { render(); return; }
    ui.busy = true; closeModal();
    var skipped = 0, files = [], foldersSeen = 0;
    try {
      A.showProg(true, '클라우드 폴더를 훑는 중…');
      var queue = [folder], guard = 0;
      while (queue.length && guard++ < 400) {
        var f = queue.shift(); foldersSeen++;
        A.setProg(foldersSeen, foldersSeen + queue.length, f.name);
        var list = await p.list(tok, f.id);
        list.forEach(function (e) {
          if (e.isFolder) queue.push({ id: e.id, name: e.name });
          else if (p.isSupported(e)) files.push(e);
          else skipped++;
        });
        if (files.length > 2000) break;
      }
      if (!files.length) {
        A.showProg(false);
        toast('이 폴더에서 읽을 수 있는 파일을 찾지 못했어요.' + (skipped ? ' (지원하지 않는 파일 ' + skipped + '개)' : ''));
        return;
      }
      A.showProg(true, '파일을 내려받는 중…');
      var items = new Array(files.length), done = 0, failed = 0, next = 0, fatal = null;
      async function worker() {
        while (next < files.length && !fatal) {
          var i = next++;
          try {
            var got = await p.download(tok, files[i]);
            items[i] = { name: got.name, buf: got.buf };
          } catch (err) {
            if (err && (err.code === 'expired' || err.code === 'forbidden')) fatal = err; else failed++;
          }
          done++; A.setProg(done, files.length, files[i].name);
        }
      }
      var ws = []; for (var w = 0; w < Math.min(4, files.length); w++) ws.push(worker());
      await Promise.all(ws);
      if (fatal) throw fatal;
      A.showProg(false);
      var got2 = items.filter(Boolean);
      var title = folder.name || p.rootName;
      await A.importSeries(title, got2, skipped + failed);
      if (failed) toast(failed + '개 파일은 내려받지 못했어요.');
    } catch (err) {
      A.showProg(false);
      if (err && err.code === 'expired') clearToken(p.id);
      toast((err && err.message) || '클라우드 폴더를 가져오지 못했어요.');
      openModal(p.id);
    } finally {
      ui.busy = false;
    }
  }

  /* ---------- 시작 ---------- */
  async function init() {
    var btn = $('btnCloud');
    if (btn) btn.addEventListener('click', function () { openModal(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && ui.el && !ui.el.hidden) closeModal(); });
    var r = await handleReturn();
    if (r) {
      if (api().showTab) api().showTab('library');
      openModal(r.pid);
      toast(r.ok ? providers[r.pid].label + ' 연결 완료! 가져올 폴더를 골라 주세요.' : '연결에 실패했어요. ' + (r.error || ''));
    }
  }

  NV.cloud = { register: register, providers: providers, open: openModal, close: closeModal, redirectUri: redirectUri };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
