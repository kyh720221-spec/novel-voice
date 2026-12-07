/* 소설 낭독 – 메인 앱 */
(function () {
  'use strict';
  var NV = window.NV;
  var NARRATOR = NV.NARRATOR, UNKNOWN = NV.UNKNOWN, EMOTIONS = NV.EMOTIONS;
  var LS_KEY = 'novelvoice.v1';
  var IS_ANDROID = /Android/i.test(navigator.userAgent);
  var engine = NV.engines.current;

  /* ---------- 기본값 ---------- */
  var DEFAULT_EMO = {
    '기본':   { pitch: 1.00, rate: 1.00, volume: 1.00 },
    '기쁨':   { pitch: 1.12, rate: 1.08, volume: 1.05 },
    '슬픔':   { pitch: 0.88, rate: 0.84, volume: 0.80 },
    '분노':   { pitch: 0.94, rate: 1.12, volume: 1.15 },
    '두려움': { pitch: 1.15, rate: 1.15, volume: 0.85 },
    '속삭임': { pitch: 1.00, rate: 0.90, volume: 0.45 },
    '흥분':   { pitch: 1.20, rate: 1.20, volume: 1.10 },
    '의문':   { pitch: 1.10, rate: 1.00, volume: 1.00 },
    '망설임': { pitch: 0.96, rate: 0.78, volume: 0.85 }
  };
  var EMO_SAMPLE = {
    '기본': '오늘은 날씨가 참 좋네요.',
    '기쁨': '와, 정말 기뻐요! 고마워요!',
    '슬픔': '이제… 다시는 볼 수 없겠지요.',
    '분노': '감히 나를 속였단 말이냐!',
    '두려움': '저, 저기 뭔가 있어요…',
    '속삭임': '쉿, 조용히 해. 아무도 모르게.',
    '흥분': '드디어 해냈어! 대박이야!',
    '의문': '정말 그렇게 생각하는 거야?',
    '망설임': '그게… 저… 말하기가 좀…'
  };
  var PALETTE = [ // 인물별 기본 높낮이/속도 (목소리가 하나뿐이어도 구분되게)
    { pitch: 1.00, rate: 1.00 }, { pitch: 1.22, rate: 1.05 }, { pitch: 0.78, rate: 0.95 },
    { pitch: 1.45, rate: 1.10 }, { pitch: 0.62, rate: 0.88 }, { pitch: 1.08, rate: 0.92 },
    { pitch: 0.90, rate: 1.10 }, { pitch: 1.35, rate: 0.95 }
  ];
  var COLORS = ['#64748b', '#e11d48', '#2563eb', '#16a34a', '#d97706', '#9333ea', '#0891b2', '#be185d', '#65a30d', '#ea580c'];
  var PRESETS = {
    '남성': { pitch: 0.80, rate: 0.95, gender: 'm' },
    '여성': { pitch: 1.20, rate: 1.00, gender: 'f' },
    '아이': { pitch: 1.65, rate: 1.10, gender: 'f' },
    '노인': { pitch: 0.72, rate: 0.80, gender: 'm' }
  };
  var VOICE_KO = { SunHi: '선히', InJoon: '인준', Hyunsu: '현수', Heami: '해미', Yuna: '유나', Seoyeon: '서연', Sora: '소라', Jimin: '지민', Minsu: '민수', Narae: '나래' };
  var FEMALE_RE = /sunhi|heami|yuna|seoyeon|sora|jimin|narae|female|여/i;
  var MALE_RE = /injoon|hyunsu|minsu|male|남/i;

  /* ---------- 상태/저장 ---------- */
  var state = { works: [], currentId: null, settings: defaultSettings() };
  var saveTimer = null;
  function defaultSettings() {
    return { speed: 1, linePause: 350, sentencePause: 150, ellipsisPause: 500, emotions: clone(DEFAULT_EMO) };
  }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function uid() { return 'w' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function load() {
    try {
      var raw = localStorage.getItem(LS_KEY);
      if (raw) {
        var s = JSON.parse(raw);
        if (s && Array.isArray(s.works)) {
          state.works = s.works; state.currentId = s.currentId;
          var d = defaultSettings();
          state.settings = Object.assign(d, s.settings || {});
          state.settings.emotions = Object.assign(clone(DEFAULT_EMO), (s.settings && s.settings.emotions) || {});
        }
      }
    } catch (e) { console.warn('불러오기 실패', e); }
    if (!state.works.length) { var w = newWork('새 작품'); state.works.push(w); state.currentId = w.id; }
    if (!work()) state.currentId = state.works[0].id;
  }
  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveNow, 250);
  }
  function saveNow() {
    try { localStorage.setItem(LS_KEY, JSON.stringify(state)); }
    catch (e) { toast('저장 공간이 부족해요. 서재에서 내보내기 후 정리해 주세요.'); }
  }
  window.addEventListener('pagehide', saveNow);
  function newWork(title) {
    return { id: uid(), title: title || '새 작품', text: '', lines: [], cast: {}, pos: 0, created: Date.now(), updated: Date.now() };
  }
  function work() { return state.works.filter(function (w) { return w.id === state.currentId; })[0]; }
  function touch() { var w = work(); if (w) w.updated = Date.now(); save(); }

  /* ---------- 유틸 ---------- */
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function fmt2(v) { return Number(v).toFixed(2); }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  var toastTimer;
  function toast(msg) {
    var t = $('toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2600);
  }

  /* ---------- 배역 ---------- */
  function castNames(w) { return Object.keys(w.cast).sort(function (a, b) { return w.cast[a].order - w.cast[b].order; }); }
  function newCastEntry(w, name) {
    var idx = Object.keys(w.cast).length;
    var n = name === NARRATOR ? 0 : name === UNKNOWN ? 2 : Math.max(1, idx);
    var pal = name === NARRATOR ? { pitch: 1.0, rate: 1.0 } : PALETTE[n % PALETTE.length];
    return { order: idx, voiceURI: '', pitch: pal.pitch, rate: pal.rate, volume: 0.9, preset: '' };
  }
  function ensureCast(w, name) {
    if (!w.cast[name]) w.cast[name] = newCastEntry(w, name);
    return w.cast[name];
  }
  function rebuildCast(w) {
    var old = w.cast || {};
    w.cast = {};
    var names = [NARRATOR];
    var seen = {}; seen[NARRATOR] = 1;
    w.lines.forEach(function (l) { if (!seen[l.speaker]) { seen[l.speaker] = 1; names.push(l.speaker); } });
    names.forEach(function (n) {
      if (old[n]) { w.cast[n] = old[n]; w.cast[n].order = Object.keys(w.cast).length - 1; }
      else ensureCast(w, n);
    });
    Object.keys(old).forEach(function (n) { // 기존에 있던 인물은 줄이 없어도 유지
      if (!w.cast[n]) { w.cast[n] = old[n]; w.cast[n].order = Object.keys(w.cast).length - 1; }
    });
  }
  function colorOf(name) {
    var w = work(); var o = w && w.cast[name] ? w.cast[name].order : 0;
    return COLORS[o % COLORS.length];
  }
  function countLines(w, name) { return w.lines.filter(function (l) { return l.speaker === name; }).length; }

  /* ---------- 음성 ---------- */
  var voices = [];
  function refreshVoices() {
    voices = engine.getVoices();
    renderCastIfVisible();
  }
  function isKo(v) { return /^ko([-_]|$)/i.test(v.lang || '') || /korean|한국/i.test(v.name || ''); }
  function isNatural(v) { return /natural/i.test(v.name || ''); }
  function koVoices() {
    return voices.filter(isKo).sort(function (a, b) { return (isNatural(b) - isNatural(a)) || (a.name < b.name ? -1 : 1); });
  }
  function friendly(v) {
    var n = v.name || v.voiceURI;
    var base = n.replace(/^Microsoft\s+/i, '').replace(/\s*-\s*Korean.*$/i, '').replace(/\s*Online\s*\(Natural\)/i, '').replace(/\s*\(.*?\)\s*$/, '').trim();
    var ko = VOICE_KO[base.split(' ')[0]];
    var label = ko ? ko + ' (' + base + ')' : base;
    if (/^Google/i.test(n)) label = n;
    var tags = [];
    if (isNatural(v)) tags.push('✨자연음');
    if (v.localService === false) tags.push('온라인');
    return label + (tags.length ? ' · ' + tags.join(' ') : '') + ' [' + (v.lang || '?') + ']';
  }
  function genderOf(v) { var n = v.name || ''; return FEMALE_RE.test(n) ? 'f' : MALE_RE.test(n) ? 'm' : ''; }
  function resolveVoice(name) {
    var w = work(); var c = w && w.cast[name];
    if (c && c.voiceURI) {
      var v = voices.filter(function (x) { return x.voiceURI === c.voiceURI; })[0];
      if (v) return v;
    }
    var list = koVoices();
    if (!list.length) list = voices;
    if (!list.length) return null;
    var idx = c ? c.order : 0;
    return list[idx % list.length];
  }
  function paramsFor(name, emotion, speedMul) {
    var w = work(); var c = (w && w.cast[name]) || { pitch: 1, rate: 1, volume: 0.9 };
    var e = state.settings.emotions[emotion] || DEFAULT_EMO['기본'];
    return {
      voice: resolveVoice(name),
      pitch: NV.clamp(c.pitch * e.pitch, 0.1, 2),
      rate: NV.clamp(c.rate * e.rate * (speedMul == null ? state.settings.speed : speedMul), 0.3, 3),
      volume: NV.clamp(c.volume * e.volume, 0.05, 1)
    };
  }

  /* ---------- 탭 ---------- */
  var currentTab = 'input';
  function showTab(name) {
    currentTab = name;
    ['input', 'script', 'cast', 'emotion', 'library', 'help'].forEach(function (t) { $('tab-' + t).hidden = t !== name; });
    Array.prototype.forEach.call(document.querySelectorAll('#nav button'), function (b) { b.classList.toggle('on', b.dataset.tab === name); });
    if (name === 'script') renderScript();
    if (name === 'cast') renderCast();
    if (name === 'emotion') renderEmotion();
    if (name === 'library') renderLibrary();
    if (name === 'input') renderInput();
    window.scrollTo(0, 0);
    if (name === 'script') setTimeout(function () { scrollToActive(true); }, 30);
  }

  /* ---------- 입력 ---------- */
  function renderInput() {
    var w = work();
    $('titleInput').value = w.title;
    $('textInput').value = w.text;
    updateCount();
    updateTop();
  }
  function updateCount() { $('charCount').textContent = $('textInput').value.length.toLocaleString('ko-KR') + '자'; }
  function updateTop() { var w = work(); $('workTitleTop').textContent = w ? w.title : ''; }

  function runAnalyze(goScript) {
    var w = work();
    var text = $('textInput').value;
    if (!text.trim()) { toast('본문을 먼저 입력해 주세요.'); return; }
    if (w.lines.length && w.edited && !confirm('이미 고친 대본이 있어요. 다시 분석하면 줄별 수정 내용이 사라져요. 계속할까요?')) return;
    stopAll();
    w.title = $('titleInput').value.trim() || '제목 없음';
    w.text = text;
    var res = NV.analyze(text);
    w.lines = res.lines; w.pos = 0; w.edited = false;
    rebuildCast(w);
    touch(); updateTop();
    var nd = w.lines.filter(function (l) { return l.k === 'd'; }).length;
    toast('분석 완료: 대사 ' + nd + '줄, 인물 ' + res.characters.length + '명');
    if (goScript !== false) showTab('script');
  }

  function decodeFile(buf) {
    try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); }
    catch (e) {
      try { return new TextDecoder('euc-kr').decode(buf); } catch (e2) { return new TextDecoder('utf-8').decode(buf); }
    }
  }

  /* ---------- 대본 ---------- */
  function lineHTML(l, i, w, names) {
    var opts = names.map(function (n) { return '<option' + (n === l.speaker ? ' selected' : '') + '>' + esc(n) + '</option>'; }).join('');
    if (names.indexOf(l.speaker) < 0) opts += '<option selected>' + esc(l.speaker) + '</option>';
    var eopts = EMOTIONS.map(function (e) { return '<option' + (e === l.emotion ? ' selected' : '') + '>' + e + '</option>'; }).join('');
    return '<div class="line ' + l.k + '" data-i="' + i + '" style="--c:' + colorOf(l.speaker) + '">' +
      '<div class="meta"><select class="sp" aria-label="화자">' + opts + '<option value="__new">＋ 새 인물…</option></select>' +
      '<select class="em" aria-label="감정">' + eopts + '</select>' +
      '<button type="button" class="ib b-play" title="여기부터 재생" aria-label="여기부터 재생">▶</button>' +
      '<button type="button" class="ib b-edit" title="글 고치기" aria-label="글 고치기">✎</button></div>' +
      '<div class="txt">' + esc(l.text) + '</div></div>';
  }
  function renderScript() {
    var w = work();
    var has = w.lines.length > 0;
    $('scriptEmpty').hidden = has; $('scriptWrap').hidden = !has;
    $('player').hidden = !has; document.body.classList.toggle('noplayer', !has);
    if (!has) return;
    var names = castNames(w);
    var nd = w.lines.filter(function (l) { return l.k === 'd'; }).length;
    $('scriptInfo').textContent = w.lines.length + '줄 · 대사 ' + nd + ' · 인물 ' + (names.length - 1 - (w.cast[UNKNOWN] ? 1 : 0));
    $('scriptList').innerHTML = w.lines.map(function (l, i) { return lineHTML(l, i, w, names); }).join('');
    markActive(player.idx, false);
    updatePlayerUI();
  }
  function markActive(i, scroll) {
    var cur = document.querySelector('.line.active');
    if (cur) cur.classList.remove('active');
    var el = document.querySelector('.line[data-i="' + i + '"]');
    if (el) { el.classList.add('active'); if (scroll && $('chkFollow').checked && currentTab === 'script') el.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
  }
  function scrollToActive(force) {
    var el = document.querySelector('.line.active');
    if (el && (force || $('chkFollow').checked)) el.scrollIntoView({ block: 'center' });
  }

  function onScriptClick(e) {
    var lineEl = e.target.closest('.line'); if (!lineEl) return;
    var i = +lineEl.dataset.i, w = work();
    if (e.target.closest('.b-play') || e.target.closest('.txt')) { if (!lineEl.querySelector('textarea')) playFrom(i); return; }
    if (e.target.closest('.b-edit')) { openEditor(lineEl, i); return; }
    if (e.target.closest('.b-save')) {
      var v = lineEl.querySelector('textarea').value.trim();
      if (v) { w.lines[i].text = v; w.edited = true; touch(); }
      renderScript(); return;
    }
    if (e.target.closest('.b-cancel')) { renderScript(); return; }
    if (e.target.closest('.b-del')) {
      if (!confirm('이 줄을 삭제할까요?')) return;
      stopAll(); w.lines.splice(i, 1); w.edited = true; if (player.idx >= w.lines.length) player.idx = 0; touch(); renderScript(); return;
    }
  }
  function openEditor(lineEl, i) {
    var w = work();
    var txt = lineEl.querySelector('.txt');
    txt.outerHTML = '<textarea>' + esc(w.lines[i].text) + '</textarea>' +
      '<div class="edrow"><button type="button" class="btn primary small b-save">저장</button><button type="button" class="btn secondary small b-cancel">취소</button>' +
      '<button type="button" class="btn danger small b-del">줄 삭제</button></div>';
  }
  function onScriptChange(e) {
    var lineEl = e.target.closest('.line'); if (!lineEl) return;
    var i = +lineEl.dataset.i, w = work(), l = w.lines[i];
    if (e.target.classList.contains('sp')) {
      var v = e.target.value;
      if (v === '__new') {
        var nm = (prompt('새 인물 이름을 입력하세요') || '').trim();
        if (!nm || nm === NARRATOR) { e.target.value = l.speaker; return; }
        ensureCast(w, nm); v = nm;
      }
      l.speaker = v; ensureCast(w, v);
      w.edited = true; touch(); renderScript();
    } else if (e.target.classList.contains('em')) {
      l.emotion = e.target.value; w.edited = true; touch();
    }
  }

  /* ---------- 재생 ---------- */
  var player = { idx: 0, state: 'stopped', token: 0, restart: false };
  var wakeLock = null;
  function lineParams(l) {
    return paramsFor(l.speaker, l.k === 'n' ? '기본' : l.emotion);
  }
  function playFrom(i) {
    var w = work(); if (!w.lines.length) return;
    i = Math.max(0, Math.min(w.lines.length - 1, i));
    if (!engine.available) { toast('이 브라우저는 음성 읽기를 지원하지 않아요. Chrome/Edge/Safari를 써 보세요.'); return; }
    if (player.state === 'stopped') {
      startRun(i);   // 사용자 제스처 안에서 동기적으로 첫 발화를 시작합니다 (iOS)
    } else {
      player.token++; engine.stop(); player.idx = i; player.state = 'playing'; markActive(i, true); updatePlayerUI();
      var tok0 = player.token;
      setTimeout(function () { if (tok0 === player.token) startRun(i); }, 70);
    }
  }
  function startRun(i) {
    player.token++;
    player.idx = i; player.state = 'playing'; player.restart = false;
    requestWake(); updatePlayerUI();
    runLoop(player.token);
  }
  async function runLoop(tok) {
    var w = work(), errs = 0;
    while (tok === player.token && player.idx < w.lines.length) {
      var i = player.idx, l = w.lines[i];
      markActive(i, true); updatePlayerUI(); w.pos = i; save();
      var chunks = NV.chunkText(l.text, state.settings);
      var pr = lineParams(l);
      for (var c = 0; c < chunks.length; c++) {
        if (tok !== player.token) return;
        try {
          await engine.speak(chunks[c].text, pr);
          errs = 0;
        } catch (err) {
          errs++;
          if (errs >= 4) { toast('음성 재생에 실패했어요. 기기의 음성 설정을 확인해 주세요.'); stopAll(); return; }
        }
        if (tok !== player.token) return;
        await sleep(Math.max(0, chunks[c].pause / Math.max(0.5, state.settings.speed)));
      }
      if (tok !== player.token) return;
      await sleep(state.settings.linePause / Math.max(0.5, state.settings.speed));
      if (tok !== player.token) return;
      player.idx = i + 1;
    }
    if (tok === player.token) {   // 끝까지 다 읽음
      player.state = 'stopped'; player.idx = 0; w.pos = 0; releaseWake(); markActive(0, false); updatePlayerUI(); save();
      toast('끝까지 읽었어요.');
    }
  }
  function pause() {
    if (player.state !== 'playing') return;
    if (IS_ANDROID) { player.token++; engine.stop(); player.restart = true; }  // 안드로이드는 pause 가 불안정 → 줄 처음부터 다시
    else engine.pause();
    player.state = 'paused'; releaseWake(); updatePlayerUI();
  }
  function resume() {
    if (player.state !== 'paused') return;
    if (player.restart) { startRun(player.idx); return; }
    engine.resume(); player.state = 'playing'; requestWake(); updatePlayerUI();
  }
  function stopAll() {
    player.token++; engine.stop();
    player.state = 'stopped'; player.restart = false; releaseWake(); updatePlayerUI();
  }
  function toggle() {
    if (player.state === 'stopped') playFrom(player.idx);
    else if (player.state === 'playing') pause();
    else resume();
  }
  function step(d) {
    var w = work(); if (!w.lines.length) return;
    var i = Math.max(0, Math.min(w.lines.length - 1, player.idx + d));
    if (player.state === 'stopped') { player.idx = i; w.pos = i; markActive(i, true); updatePlayerUI(); save(); }
    else playFrom(i);
  }
  function updatePlayerUI() {
    var w = work();
    $('pPlay').textContent = player.state === 'playing' ? '⏸' : '▶';
    $('pPlay').setAttribute('aria-label', player.state === 'playing' ? '일시정지' : '재생');
    var l = w && w.lines[player.idx];
    var label = player.state === 'playing' ? '재생 중' : player.state === 'paused' ? '일시정지' : '정지';
    $('nowText').textContent = l ? label + ' · ' + (player.idx + 1) + '/' + w.lines.length + ' · ' + l.speaker + (l.k === 'd' ? ' (' + l.emotion + ')' : '') + ' · ' + l.text : '대본이 없어요';
  }
  async function requestWake() {
    try {
      if ('wakeLock' in navigator && !wakeLock) {
        wakeLock = await navigator.wakeLock.request('screen');
        wakeLock.addEventListener('release', function () { wakeLock = null; });
      }
    } catch (e) { wakeLock = null; }
  }
  function releaseWake() { try { if (wakeLock) wakeLock.release(); } catch (e) {} wakeLock = null; }
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible' && player.state === 'playing') requestWake();
  });

  // 미리듣기 (배역/감정)
  function preview(text, name, emotion) {
    stopAll();
    if (!engine.available) { toast('이 브라우저는 음성 읽기를 지원하지 않아요.'); return; }
    var pr = paramsFor(name, emotion, 1);
    engine.speak(text, pr).catch(function () { toast('미리듣기에 실패했어요. 다른 음성을 골라 보세요.'); });
  }

  /* ---------- 배역 화면 ---------- */
  function voiceOptions(sel, name) {
    var ko = koVoices();
    var auto = resolveVoice(name);
    var other = voices.filter(function (v) { return !isKo(v); });
    var h = '<option value="">자동' + (auto ? ' → ' + esc(friendly(auto).replace(/\s*\[.*\]$/, '')) : '') + '</option>';
    if (ko.length) h += '<optgroup label="한국어 음성">' + ko.map(function (v) { return opt(v, sel); }).join('') + '</optgroup>';
    if (other.length) h += '<optgroup label="기타 언어 음성">' + other.map(function (v) { return opt(v, sel); }).join('') + '</optgroup>';
    return h;
  }
  function opt(v, sel) { return '<option value="' + esc(v.voiceURI) + '"' + (v.voiceURI === sel ? ' selected' : '') + '>' + esc(friendly(v)) + '</option>'; }
  function slider(key, label, min, max, step, val) {
    return '<div class="slider"><label>' + label + '</label><input type="range" data-k="' + key + '" min="' + min + '" max="' + max + '" step="' + step + '" value="' + val + '"><output>' + fmt2(val) + '</output></div>';
  }
  function renderCastIfVisible() { if (currentTab === 'cast') renderCast(); else if (currentTab === 'script') { /* 목소리 정보만 바뀜 */ } }
  function renderCast() {
    var w = work();
    var note = $('voiceNote');
    var ko = koVoices();
    if (!engine.available) { note.hidden = false; note.textContent = '이 브라우저는 음성 읽기를 지원하지 않아요. Chrome, Edge, Safari 최신 버전에서 열어 주세요.'; }
    else if (!voices.length) { note.hidden = false; note.textContent = '음성 목록을 불러오는 중이에요. 잠시 후에도 비어 있다면 기기의 텍스트 음성 변환(TTS) 설정을 확인해 주세요.'; }
    else if (!ko.length) { note.hidden = false; note.textContent = '이 기기에서 한국어 음성을 찾지 못했어요. 기기 설정에서 한국어 음성을 설치하거나 Microsoft Edge로 열어 보세요. (❓ 도움말 참고)'; }
    else note.hidden = true;
    var names = castNames(w);
    $('castList').innerHTML = names.map(function (n) {
      var c = w.cast[n], cnt = countLines(w, n), fixed = n === NARRATOR || n === UNKNOWN;
      var emoOpts = EMOTIONS.map(function (e) { return '<option>' + e + '</option>'; }).join('');
      return '<div class="card cast" data-n="' + esc(n) + '" style="--c:' + colorOf(n) + '">' +
        '<div class="head"><input type="text" class="nm" value="' + esc(n) + '"' + (fixed ? ' readonly' : '') + ' aria-label="이름"><span class="cnt">' + cnt + '줄</span></div>' +
        '<label class="lbl">목소리</label><select class="vo">' + voiceOptions(c.voiceURI, n) + '</select>' +
        slider('pitch', '높낮이', 0.3, 2, 0.05, c.pitch) + slider('rate', '속도', 0.5, 2, 0.05, c.rate) + slider('volume', '음량', 0.1, 1, 0.05, c.volume) +
        '<div class="presets">' + Object.keys(PRESETS).map(function (p) { return '<button type="button" class="chip" data-preset="' + p + '">' + p + '</button>'; }).join('') + '</div>' +
        '<div class="actions"><button type="button" class="btn primary small b-prev">🔊 미리듣기</button><select class="pe" aria-label="미리듣기 감정">' + emoOpts + '</select>' +
        (!fixed && cnt === 0 ? '<button type="button" class="btn danger small b-rm">삭제</button>' : '') + '</div></div>';
    }).join('');
  }
  function onCastInput(e) {
    var card = e.target.closest('.cast'); if (!card) return;
    var w = work(), n = card.dataset.n, c = w.cast[n];
    if (e.target.type === 'range') {
      var k = e.target.dataset.k; c[k] = parseFloat(e.target.value); c.preset = '';
      e.target.nextElementSibling.textContent = fmt2(c[k]); touch();
    }
  }
  function onCastChange(e) {
    var card = e.target.closest('.cast'); if (!card) return;
    var w = work(), n = card.dataset.n, c = w.cast[n];
    if (e.target.classList.contains('vo')) { c.voiceURI = e.target.value; touch(); }
    else if (e.target.classList.contains('nm') && !e.target.readOnly) {
      var nn = e.target.value.trim();
      if (!nn || nn === n || nn === NARRATOR) { e.target.value = n; return; }
      if (w.cast[nn]) { if (!confirm('"' + nn + '" 인물과 합칠까요?')) { e.target.value = n; return; } delete w.cast[n]; }
      else { w.cast[nn] = c; delete w.cast[n]; }
      w.lines.forEach(function (l) { if (l.speaker === n) l.speaker = nn; });
      w.edited = true; touch(); renderCast();
    }
  }
  function onCastClick(e) {
    var card = e.target.closest('.cast'); if (!card) return;
    var w = work(), n = card.dataset.n, c = w.cast[n];
    var pBtn = e.target.closest('[data-preset]');
    if (pBtn) {
      var p = PRESETS[pBtn.dataset.preset];
      c.pitch = p.pitch; c.rate = p.rate; c.preset = pBtn.dataset.preset;
      var pick = koVoices().filter(function (v) { return genderOf(v) === p.gender; })[0];
      if (pick) c.voiceURI = pick.voiceURI;
      touch(); renderCast();
      preview(n === NARRATOR ? '안녕하세요, 저는 나레이터입니다.' : '안녕하세요, 저는 ' + n + '입니다.', n, '기본');
      return;
    }
    if (e.target.closest('.b-prev')) {
      var emo = card.querySelector('.pe').value;
      var txt = emo !== '기본' ? EMO_SAMPLE[emo] : n === NARRATOR ? '옛날 옛적에, 바다가 보이는 작은 마을에 등대가 하나 서 있었습니다.' : '안녕하세요, 저는 ' + n + '입니다. 오늘 날씨가 정말 좋네요.';
      preview(txt, n, emo); return;
    }
    if (e.target.closest('.b-rm')) { delete w.cast[n]; touch(); renderCast(); }
  }

  /* ---------- 감정 화면 ---------- */
  function renderEmotion() {
    var s = state.settings;
    $('emoList').innerHTML = EMOTIONS.map(function (e) {
      var v = s.emotions[e];
      return '<div class="emo" data-e="' + e + '"><div class="eh"><b>' + e + '</b><button type="button" class="btn secondary small b-eprev">🔊 들어보기</button></div>' +
        slider('pitch', '높낮이 ×', 0.5, 1.6, 0.02, v.pitch) + slider('rate', '속도 ×', 0.5, 1.6, 0.02, v.rate) + slider('volume', '음량 ×', 0.2, 1.4, 0.02, v.volume) + '</div>';
    }).join('');
    [['paLine', 'linePause'], ['paSen', 'sentencePause'], ['paEll', 'ellipsisPause']].forEach(function (p) {
      $(p[0]).value = s[p[1]]; $(p[0] + 'V').textContent = s[p[1]] + 'ms';
    });
  }
  function onEmoInput(e) {
    var row = e.target.closest('.emo'); if (!row || e.target.type !== 'range') return;
    var v = state.settings.emotions[row.dataset.e], k = e.target.dataset.k;
    v[k] = parseFloat(e.target.value); e.target.nextElementSibling.textContent = fmt2(v[k]); save();
  }
  function onEmoClick(e) {
    var row = e.target.closest('.emo'); if (!row) return;
    if (e.target.closest('.b-eprev')) {
      var emo = row.dataset.e, w = work();
      var who = w.cast[NARRATOR] ? NARRATOR : castNames(w)[0];
      preview(EMO_SAMPLE[emo], who, emo);
    }
  }

  /* ---------- 서재 ---------- */
  function renderLibrary() {
    var list = state.works.slice().sort(function (a, b) { return b.updated - a.updated; });
    $('libList').innerHTML = list.map(function (w) {
      var d = new Date(w.updated);
      var when = d.getFullYear() + '.' + (d.getMonth() + 1) + '.' + d.getDate();
      return '<div class="card lib' + (w.id === state.currentId ? ' cur' : '') + '" data-id="' + w.id + '"><div class="t"><b>' + esc(w.title) + '</b><span class="muted">' +
        w.lines.length + '줄 · ' + (w.text.length).toLocaleString('ko-KR') + '자 · ' + when + '</span></div>' +
        '<div class="row"><button type="button" class="btn primary small b-open">열기</button><button type="button" class="btn secondary small b-one">⬇️</button><button type="button" class="btn danger small b-del">삭제</button></div></div>';
    }).join('');
  }
  function openWork(id) {
    stopAll(); state.currentId = id; player.idx = work().pos || 0; save();
  }
  function download(name, obj) {
    var blob = new Blob([JSON.stringify(obj, null, 1)], { type: 'application/json' });
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  function exportAll() { download('소설낭독-백업.json', { app: 'novel-voice', version: 1, works: state.works, settings: state.settings }); }
  function importFile(file) {
    var fr = new FileReader();
    fr.onload = function () {
      try {
        var d = JSON.parse(fr.result);
        if (!d || d.app !== 'novel-voice' || !Array.isArray(d.works)) throw new Error('형식 오류');
        var ids = {}; state.works.forEach(function (w) { ids[w.id] = 1; });
        var n = 0;
        d.works.forEach(function (w) {
          if (!w || !Array.isArray(w.lines)) return;
          if (ids[w.id]) w.id = uid();
          w.cast = w.cast || {}; w.text = w.text || ''; w.title = w.title || '가져온 작품'; w.updated = w.updated || Date.now();
          state.works.push(w); n++;
        });
        if (d.settings && confirm('백업의 감정·속도 설정도 적용할까요?')) {
          state.settings = Object.assign(defaultSettings(), d.settings);
          state.settings.emotions = Object.assign(clone(DEFAULT_EMO), d.settings.emotions || {});
        }
        saveNow(); renderLibrary(); toast('작품 ' + n + '개를 가져왔어요.');
      } catch (err) { toast('가져오기에 실패했어요. 이 앱에서 내보낸 JSON 파일인지 확인해 주세요.'); }
    };
    fr.readAsText(file);
  }

  /* ---------- 샘플 ---------- */
  function loadSample() {
    stopAll();
    var w = work();
    var target = w.text.trim() || w.lines.length ? newWork(NV.SAMPLE_TITLE) : w;
    if (target !== w) { state.works.push(target); state.currentId = target.id; }
    target.title = NV.SAMPLE_TITLE; target.text = NV.SAMPLE_TEXT;
    var res = NV.analyze(target.text);
    target.lines = res.lines; target.pos = 0; target.edited = false; target.cast = {};
    rebuildCast(target);
    player.idx = 0; touch(); updateTop();
    toast('샘플 장면을 불러왔어요. ▶ 를 눌러 들어 보세요.');
    showTab('script');
  }

  /* ---------- 이벤트 연결 ---------- */
  function bind() {
    document.addEventListener('click', function (e) {
      var g = e.target.closest('[data-goto]'); if (g) showTab(g.dataset.goto);
    });
    Array.prototype.forEach.call(document.querySelectorAll('#nav button'), function (b) {
      b.addEventListener('click', function () { showTab(b.dataset.tab); });
    });
    $('btnHelp').addEventListener('click', function () { showTab('help'); });
    $('textInput').addEventListener('input', function () { var w = work(); w.text = this.value; updateCount(); save(); });
    $('titleInput').addEventListener('input', function () { var w = work(); w.title = this.value; updateTop(); save(); });
    $('btnAnalyze').addEventListener('click', function () { runAnalyze(true); });
    $('btnSample').addEventListener('click', loadSample);
    $('btnSample2').addEventListener('click', loadSample);
    $('fileInput').addEventListener('change', function () {
      var f = this.files[0]; if (!f) return;
      var fr = new FileReader();
      fr.onload = function () {
        $('textInput').value = decodeFile(fr.result);
        if (!$('titleInput').value.trim() || /^새 작품$/.test($('titleInput').value)) $('titleInput').value = f.name.replace(/\.[^.]+$/, '');
        work().text = $('textInput').value; work().title = $('titleInput').value; updateCount(); updateTop(); save();
        toast('파일을 불러왔어요. ‘분석하고 대본 만들기’를 눌러 주세요.');
      };
      fr.readAsArrayBuffer(f); this.value = '';
    });
    $('scriptList').addEventListener('click', onScriptClick);
    $('scriptList').addEventListener('change', onScriptChange);
    $('castList').addEventListener('input', onCastInput);
    $('castList').addEventListener('change', onCastChange);
    $('castList').addEventListener('click', onCastClick);
    $('emoList').addEventListener('input', onEmoInput);
    $('emoList').addEventListener('click', onEmoClick);
    $('btnEmoReset').addEventListener('click', function () { state.settings.emotions = clone(DEFAULT_EMO); save(); renderEmotion(); toast('감정 설정을 초기화했어요.'); });
    [['paLine', 'linePause'], ['paSen', 'sentencePause'], ['paEll', 'ellipsisPause']].forEach(function (p) {
      $(p[0]).addEventListener('input', function () { state.settings[p[1]] = +this.value; $(p[0] + 'V').textContent = this.value + 'ms'; save(); });
    });
    $('pPlay').addEventListener('click', toggle);
    $('pStop').addEventListener('click', function () { stopAll(); });
    $('pPrev').addEventListener('click', function () { step(-1); });
    $('pNext').addEventListener('click', function () { step(1); });
    $('pSpeed').addEventListener('change', function () { state.settings.speed = +this.value; save(); toast('속도 ' + this.value + '× (다음 줄부터 적용)'); });
    // 서재
    $('btnNewWork').addEventListener('click', function () {
      stopAll(); var w = newWork('새 작품'); state.works.push(w); state.currentId = w.id; player.idx = 0; saveNow(); showTab('input');
    });
    $('btnExport').addEventListener('click', exportAll);
    $('importInput').addEventListener('change', function () { if (this.files[0]) importFile(this.files[0]); this.value = ''; });
    $('libList').addEventListener('click', function (e) {
      var card = e.target.closest('.lib'); if (!card) return; var id = card.dataset.id;
      if (e.target.closest('.b-open')) { openWork(id); showTab(work().lines.length ? 'script' : 'input'); }
      else if (e.target.closest('.b-one')) {
        var w = state.works.filter(function (x) { return x.id === id; })[0];
        download((w.title || '작품') + '.json', { app: 'novel-voice', version: 1, works: [w], settings: state.settings });
      } else if (e.target.closest('.b-del')) {
        var tw = state.works.filter(function (x) { return x.id === id; })[0];
        if (!confirm('"' + tw.title + '" 작품을 삭제할까요? 되돌릴 수 없어요.')) return;
        if (id === state.currentId) stopAll();
        state.works = state.works.filter(function (x) { return x.id !== id; });
        if (!state.works.length) state.works.push(newWork('새 작품'));
        if (id === state.currentId) { state.currentId = state.works[0].id; player.idx = work().pos || 0; }
        saveNow(); renderLibrary(); updateTop();
      }
    });
  }

  /* ---------- 시작 ---------- */
  function init() {
    load();
    bind();
    $('pSpeed').value = String(state.settings.speed);
    if (![].slice.call($('pSpeed').options).some(function (o) { return o.value === String(state.settings.speed); })) $('pSpeed').value = '1';
    player.idx = work().pos || 0;
    refreshVoices();
    engine.onVoicesChanged(refreshVoices);
    updateTop();
    var w = work();
    showTab(w.lines.length ? 'script' : 'input');
    if (!w.lines.length && !w.text) { /* 첫 방문: 샘플 안내 */ }
    if ('serviceWorker' in navigator && location.protocol !== 'file:') {
      navigator.serviceWorker.register('sw.js').catch(function (e) { console.warn('SW 등록 실패', e); });
    }
    window.NV.debug = { state: state, player: player, engine: engine };
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
