/* 소설 낭독 – 메인 앱 */
(function () {
  'use strict';
  var NV = window.NV;
  var NARRATOR = NV.NARRATOR, UNKNOWN = NV.UNKNOWN, EMOTIONS = NV.EMOTIONS;
  var LS_KEY = 'novelvoice.v1';
  var IS_ANDROID = /Android/i.test(navigator.userAgent);
  var IS_IOS = /iP(hone|ad|od)/.test(navigator.userAgent);
  var engine = NV.engines.current;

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
  var PALETTE = [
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
  var VOICE_KO = {
    SunHi: '선히', InJoon: '인준', Hyunsu: '현수', BongJin: '봉진', GookMin: '국민', Heami: '해미', JiMin: '지민',
    SeoHyeon: '서현', SoonBok: '순복', YuJin: '유진', Yuna: '유나', Seoyeon: '서연', Sora: '소라', Jimin: '지민', Minsu: '민수', Narae: '나래'
  };
  // 음성 이름/식별자에 들어 있는 목소리 이름 → 성별 (Microsoft Edge·Windows, Apple, Android/Google)
  var VOICE_GENDER = {
    injoon: 'm', hyunsu: 'm', bongjin: 'm', gookmin: 'm', minsu: 'm',
    sunhi: 'f', heami: 'f', jimin: 'f', seohyeon: 'f', soonbok: 'f', yujin: 'f', yuna: 'f', sora: 'f', narae: 'f', seoyeon: 'f'
  };
  var ANDROID_MALE_RE = /ko[-_]kr[-_]x[-_](kod|koe)(?![a-z])/i;
  var ANDROID_FEMALE_RE = /ko[-_]kr[-_]x[-_](ism|koc|kob)(?![a-z])/i;
  var FEMALE_RE = /female|여성|여자/i;
  var MALE_RE = /(^|[^a-z])male|남성|남자/i;
  var SKIP_FILE = /(?:^|\/)(?:__MACOSX|\.DS_Store|Thumbs\.db|desktop\.ini)(?:\/|$)/i;

  var state = { version: 2, series: [], currentSeriesId: null, currentEpisodeId: null, settings: defaultSettings() };
  var saveTimer = null;
  var bulkTargetId = null;

  function defaultSettings() {
    return { speed: 1, linePause: 350, sentencePause: 150, ellipsisPause: 500, bgKeep: true, emotions: clone(DEFAULT_EMO) };
  }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function uid(p) { return (p || 'id') + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function defaultEmotions() { return clone(DEFAULT_EMO); }

  function newEpisode(title) {
    return { id: uid('e'), title: title || '1화', text: '', lines: [], pos: 0, edited: false, created: Date.now(), updated: Date.now() };
  }
  function newSeries(title, opts) {
    opts = opts || {};
    var ep = opts.episode || newEpisode(opts.episodeTitle || '1화');
    return {
      id: uid('s'),
      title: title || '새 시리즈',
      kind: opts.kind || 'series',
      episodes: [ep],
      cast: {},
      emotions: defaultEmotions(),
      continueNext: true,
      lastEpisodeId: ep.id,
      lastPos: 0,
      finished: false,
      created: Date.now(),
      updated: Date.now()
    };
  }
  function workToSeries(w, emo) {
    var title = (w && w.title) || '제목 없음';
    var ep = {
      id: w.id || uid('e'),
      title: /화$/.test(title) ? title : '1화',
      text: w.text || '',
      lines: w.lines || [],
      pos: w.pos || 0,
      edited: !!w.edited,
      created: w.created || Date.now(),
      updated: w.updated || Date.now()
    };
    var s = {
      id: uid('s'),
      title: title,
      kind: 'oneshot',
      episodes: [ep],
      cast: w.cast || {},
      emotions: clone(emo || defaultEmotions()),
      continueNext: true,
      lastEpisodeId: ep.id,
      lastPos: ep.pos || 0,
      finished: false,
      created: w.created || Date.now(),
      updated: w.updated || Date.now()
    };
    if (!s.cast[NARRATOR]) ensureCast(s, NARRATOR);
    return s;
  }
  function mergeSettings(src) {
    var d = defaultSettings();
    state.settings = Object.assign(d, src || {});
    state.settings.emotions = Object.assign(clone(DEFAULT_EMO), (src && src.emotions) || {});
  }
  function migrateV1(s) {
    mergeSettings(s.settings);
    var emo = state.settings.emotions;
    state.series = (s.works || []).map(function (w) { return workToSeries(w, emo); });
    state.currentSeriesId = null;
    state.currentEpisodeId = null;
    state.series.forEach(function (ser) {
      ser.episodes.forEach(function (ep) {
        if (s.currentId && ep.id === s.currentId) {
          state.currentSeriesId = ser.id;
          state.currentEpisodeId = ep.id;
        }
      });
    });
  }
  function load() {
    try {
      var raw = localStorage.getItem(LS_KEY);
      if (raw) {
        var s = JSON.parse(raw);
        if (s && (s.version >= 2) && Array.isArray(s.series)) {
          state.version = 2;
          state.series = s.series;
          state.currentSeriesId = s.currentSeriesId;
          state.currentEpisodeId = s.currentEpisodeId;
          mergeSettings(s.settings);
        } else if (s && Array.isArray(s.works)) {
          migrateV1(s);
          state.version = 2;
        }
      }
    } catch (e) { console.warn('불러오기 실패', e); }
    ensureCurrent();
  }
  function ensureCurrent() {
    if (!state.series.length) {
      var s = newSeries('새 작품', { kind: 'oneshot' });
      state.series.push(s);
      state.currentSeriesId = s.id;
      state.currentEpisodeId = s.episodes[0].id;
    }
    if (!series()) {
      state.currentSeriesId = state.series[0].id;
      state.currentEpisodeId = state.series[0].episodes[0].id;
    }
    if (!work()) {
      var s2 = series();
      state.currentEpisodeId = s2.episodes[0].id;
    }
    var cur = series();
    if (cur && !cur.emotions) cur.emotions = defaultEmotions();
    if (cur && !cur.cast) cur.cast = {};
  }
  function save() { clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 250); }
  function textFromLines(lines) {
    return (lines || []).map(function (l) { return l.k === 'd' ? '"' + l.text + '"' : l.text; }).join('\n');
  }
  function epChars(e) {
    if (e.text) return e.text.length;
    return (e.lines || []).reduce(function (a, l) { return a + l.text.length; }, 0);
  }
  function saveNow() {
    state.version = 2;
    try { localStorage.setItem(LS_KEY, JSON.stringify(state)); return; }
    catch (e) { /* 저장 공간 부족: 아래에서 원문 사본을 줄여 다시 시도 */ }
    var dropped = 0;
    state.series.forEach(function (sr) {
      sr.episodes.forEach(function (ep) {
        if (ep.text && ep.lines && ep.lines.length && !ep.edited && ep !== work()) { ep.text = ''; dropped++; }
      });
    });
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(state));
      if (dropped) toast('저장 공간을 아끼려고 다른 회차의 원문 사본 ' + dropped + '개를 정리했어요. (대본은 그대로예요)');
    } catch (e2) { toast('저장 공간이 부족해요. 서재에서 내보내기(JSON) 후 안 보는 작품을 삭제해 주세요.'); }
  }
  window.addEventListener('pagehide', saveNow);

  function series() { return state.series.filter(function (s) { return s.id === state.currentSeriesId; })[0]; }
  function work() {
    var s = series();
    if (!s) return null;
    return s.episodes.filter(function (e) { return e.id === state.currentEpisodeId; })[0] || s.episodes[0];
  }
  function episodeIndex() {
    var s = series(), e = work();
    return s && e ? s.episodes.indexOf(e) : -1;
  }
  function touch() {
    var e = work(), s = series(), now = Date.now();
    if (e) e.updated = now;
    if (s) s.updated = now;
    save();
  }
  function remember() {
    var s = series(), e = work();
    if (!s || !e) return;
    e.pos = player.idx;
    s.lastEpisodeId = e.id;
    s.lastPos = player.idx;
    s.finished = false;
    touch();
  }

  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function fmt2(v) { return Number(v).toFixed(2); }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function yieldUI() { return new Promise(function (r) { setTimeout(r, 0); }); }
  var toastTimer;
  function toast(msg) {
    var t = $('toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2800);
  }

  /* ---------- 배역 (시리즈 공유) ---------- */
  function castNames(s) { return Object.keys(s.cast || {}).sort(function (a, b) { return (s.cast[a].order || 0) - (s.cast[b].order || 0); }); }
  function newCastEntry(s, name) {
    var idx = Object.keys(s.cast).length;
    var n = name === NARRATOR ? 0 : name === UNKNOWN ? 2 : Math.max(1, idx);
    var pal = name === NARRATOR ? { pitch: 1.0, rate: 1.0 } : PALETTE[n % PALETTE.length];
    return { order: idx, voiceURI: '', pitch: pal.pitch, rate: pal.rate, volume: 0.9, preset: '', gender: '', genderUser: false, tuned: false };
  }
  function ensureCast(s, name) {
    if (!s.cast) s.cast = {};
    if (!s.cast[name]) s.cast[name] = newCastEntry(s, name);
    return s.cast[name];
  }
  function mergeCast(s, lines, genders) {
    if (!s.cast) s.cast = {};
    ensureCast(s, NARRATOR);
    (lines || []).forEach(function (l) { if (l.speaker) ensureCast(s, l.speaker); });
    if (genders) {
      Object.keys(genders).forEach(function (n) {
        var c = s.cast[n];
        if (c && !c.genderUser && !c.gender && genders[n]) c.gender = genders[n];
      });
    }
    applyGenderDefaults(s);
  }
  // 예전 저장본: gender 칸이 없으면 회차 원문을 다시 분석해 채움
  function backfillGenders(st) {
    (st.series || []).forEach(function (s) {
      if (!s.cast) return;
      var need = Object.keys(s.cast).some(function (n) { return s.cast[n] && s.cast[n].gender === undefined; });
      if (!need) return;
      Object.keys(s.cast).forEach(function (n) { if (s.cast[n].gender === undefined) { s.cast[n].gender = ''; s.cast[n].genderUser = false; } });
      (s.episodes || []).forEach(function (ep) {
        var text = ep.text;
        if (!text && ep.lines) text = ep.lines.map(function (l) { return l.k === 'd' ? '"' + l.text + '"' : l.text; }).join('\n');
        if (!text) return;
        var g = {};
        try { g = NV.analyze(text).genders || {}; } catch (e) {}
        Object.keys(g).forEach(function (n) { var c = s.cast[n]; if (c && !c.genderUser && !c.gender && g[n]) c.gender = g[n]; });
      });
    });
  }
  function colorOf(name) {
    var s = series(); var o = s && s.cast[name] ? s.cast[name].order : 0;
    return COLORS[o % COLORS.length];
  }
  function countLines(s, name) {
    var n = 0;
    (s.episodes || []).forEach(function (ep) {
      (ep.lines || []).forEach(function (l) { if (l.speaker === name) n++; });
    });
    return n;
  }
  function renameSpeaker(s, from, to) {
    s.episodes.forEach(function (ep) {
      (ep.lines || []).forEach(function (l) { if (l.speaker === from) l.speaker = to; });
    });
  }

  /* ---------- 음성 ---------- */
  var voices = [];
  function refreshVoices() {
    voices = engine.getVoices();
    state.series.forEach(applyGenderDefaults);
    renderCastIfVisible(); fillEpSelects();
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
    var g = genderLabel(genderOf(v));
    if (g) tags.push(g === '남성' ? '♂남성' : '♀여성');
    if (isNatural(v)) tags.push('✨자연음');
    if (v.localService === false) tags.push('온라인');
    return label + (tags.length ? ' · ' + tags.join(' ') : '') + ' [' + (v.lang || '?') + ']';
  }
  function genderOf(v) {
    if (!v) return '';
    var id = (v.name || '') + ' ' + (v.voiceURI || '');
    if (ANDROID_MALE_RE.test(id)) return 'm';
    if (ANDROID_FEMALE_RE.test(id)) return 'f';
    var words = id.toLowerCase().split(/[^a-z]+/);
    for (var i = 0; i < words.length; i++) if (VOICE_GENDER[words[i]]) return VOICE_GENDER[words[i]];
    var ko = (v.name || '');
    var keys = Object.keys(VOICE_KO);
    for (var j = 0; j < keys.length; j++) {
      if (ko.indexOf(VOICE_KO[keys[j]]) >= 0 && VOICE_GENDER[keys[j].toLowerCase()]) return VOICE_GENDER[keys[j].toLowerCase()];
    }
    if (FEMALE_RE.test(id)) return 'f';
    if (MALE_RE.test(id)) return 'm';
    return '';
  }
  function genderLabel(g) { return g === 'm' ? '남성' : g === 'f' ? '여성' : ''; }

  /* ---------- 성별에 맞춘 목소리 ---------- */
  var NATURAL_OFFSETS = [1.0, 0.97, 1.03, 0.96, 1.04];
  var FALLBACK_PITCH = { m: 0.72, f: 1.25 };
  function poolOf(g) { return koVoices().filter(function (v) { return genderOf(v) === g; }); }
  function isAutoCast(c) { return !!c && !c.voiceURI && !c.preset && !c.tuned; }
  // 같은 성별 인물들 사이에서 몇 번째인지 (서로 다른 목소리를 돌아가며 쓰기 위해)
  function genderIndex(s, name) {
    var c = s.cast[name]; if (!c || !c.gender) return 0;
    var same = castNames(s).filter(function (n) { return n !== NARRATOR && s.cast[n].gender === c.gender; });
    var i = same.indexOf(name);
    return i < 0 ? 0 : i;
  }
  function genderPlan(s, name) {
    // {voice, pitch, fallback} : 이 인물의 성별로 자동 배정할 목소리와 높낮이
    var c = s.cast[name];
    if (!c || !c.gender || name === NARRATOR) return null;
    var k = genderIndex(s, name);
    var pool = poolOf(c.gender);
    if (pool.length) return { voice: pool[k % pool.length], pitch: NATURAL_OFFSETS[k % NATURAL_OFFSETS.length], rate: c.gender === 'm' && /노인|할아버/.test(name) ? 0.9 : 1, fallback: false };
    var ko = koVoices();
    var list = ko.length ? ko : voices;
    if (!list.length) return { voice: null, pitch: FALLBACK_PITCH[c.gender], rate: 1, fallback: true };
    // 같은 성별 진짜 목소리가 없으면: 성별 미상 음성을 먼저, 없으면 반대 성별 음성을 높낮이로 보정
    var unk = ko.filter(function (v) { return !genderOf(v); });
    var use = unk.length ? unk : list;
    return { voice: use[k % use.length], pitch: FALLBACK_PITCH[c.gender], rate: c.gender === 'm' ? 0.95 : 1, fallback: true };
  }
  // 아직 손대지 않은 자동 배역에 성별 기본 높낮이를 저장 (화면의 슬라이더와 실제 소리가 같도록)
  function applyGenderDefaults(s) {
    if (!s || !s.cast || !voices.length) return;
    castNames(s).forEach(function (n) {
      var c = s.cast[n];
      if (!isAutoCast(c) || !c.gender || n === NARRATOR) return;
      var pl = genderPlan(s, n);
      if (pl) { c.pitch = pl.pitch; c.rate = pl.rate; }
    });
  }
  function resolveVoice(name) {
    var s = series(); var c = s && s.cast[name];
    if (c && c.voiceURI) {
      var v = voices.filter(function (x) { return x.voiceURI === c.voiceURI; })[0];
      if (v) return v;
    }
    if (c && c.gender && s && name !== NARRATOR) {
      var pl = genderPlan(s, name);
      if (pl && pl.voice) return pl.voice;
    }
    var list = koVoices();
    if (!list.length) list = voices;
    if (!list.length) return null;
    var idx = c ? c.order : 0;
    // 성별을 모르는 인물은 성별이 번갈아 들리도록: 미상 → 그대로 순서
    return list[idx % list.length];
  }
  function paramsFor(name, emotion, speedMul) {
    var s = series(); var c = (s && s.cast[name]) || { pitch: 1, rate: 1, volume: 0.9 };
    var emoMap = (s && s.emotions) || state.settings.emotions || DEFAULT_EMO;
    var e = emoMap[emotion] || DEFAULT_EMO['기본'];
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
    ['input', 'script', 'cast', 'emotion', 'library', 'help'].forEach(function (t) { var el = $('tab-' + t); if (el) el.hidden = t !== name; });
    Array.prototype.forEach.call(document.querySelectorAll('#nav button'), function (b) { b.classList.toggle('on', b.dataset.tab === name); });
    if (name === 'script') renderScript();
    if (name === 'cast') renderCast();
    if (name === 'emotion') renderEmotion();
    if (name === 'library') renderLibrary();
    if (name === 'input') renderInput();
    window.scrollTo(0, 0);
    if (name === 'script') setTimeout(function () { scrollToActive(true); }, 30);
  }

  function renderInput() {
    var w = work(), s = series();
    $('titleInput').value = w ? w.title : '';
    $('textInput').value = w ? (w.text || textFromLines(w.lines)) : '';
    var line = $('inputSeriesLine');
    if (line) line.innerHTML = s ? '시리즈: <b>' + esc(s.title) + '</b>' : '';
    updateCount();
    updateTop();
  }
  function updateCount() { $('charCount').textContent = ($('textInput').value.length || 0).toLocaleString('ko-KR') + '자'; }
  function updateTop() {
    var s = series(), w = work();
    var t = '';
    if (s && w) t = s.title + (w.title ? ' · ' + w.title : '');
    else if (s) t = s.title;
    $('workTitleTop').textContent = t || '캐릭터별 목소리';
    fillEpSelects();
    var c = $('chkContinue');
    if (c && s) c.checked = s.continueNext !== false;
  }
  function fillEpSelects() {
    var s = series(); if (!s) return;
    var html = s.episodes.map(function (e, i) {
      return '<option value="' + esc(e.id) + '"' + (e.id === state.currentEpisodeId ? ' selected' : '') + '>' + esc((i + 1) + '. ' + (e.title || '회차')) + '</option>';
    }).join('');
    ['epSelect', 'pEpSelect'].forEach(function (id) { var el = $(id); if (el) el.innerHTML = html || ''; });
  }

  function runAnalyze(goScript) {
    var w = work(), s = series();
    var text = $('textInput').value;
    if (!text.trim()) { toast('본문을 먼저 입력해 주세요.'); return; }
    if (w.lines.length && w.edited && !confirm('이미 고친 대본이 있어요. 다시 분석하면 줄별 수정 내용이 사라져요. 계속할까요?')) return;
    stopAll();
    w.title = $('titleInput').value.trim() || w.title || '제목 없음';
    w.text = text;
    var res = NV.analyze(text);
    w.lines = res.lines; w.pos = 0; w.edited = false;
    mergeCast(s, w.lines, res.genders);
    player.idx = 0;
    remember(); touch(); updateTop();
    var nd = w.lines.filter(function (l) { return l.k === 'd'; }).length;
    toast('분석 완료: 대사 ' + nd + '줄, 인물 ' + res.characters.length + '명');
    if (goScript !== false) showTab('script');
  }

  /* ---------- 대본 ---------- */
  function lineHTML(l, i, names) {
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
    var w = work(), s = series();
    var has = w && w.lines.length > 0;
    $('scriptEmpty').hidden = has; $('scriptWrap').hidden = !has;
    $('player').hidden = !has; document.body.classList.toggle('noplayer', !has);
    fillEpSelects();
    if (!has) { updatePlayerUI(); return; }
    var names = castNames(s);
    var nd = w.lines.filter(function (l) { return l.k === 'd'; }).length;
    var unk = s.cast[UNKNOWN] ? 1 : 0;
    $('scriptInfo').textContent = w.lines.length + '줄 · 대사 ' + nd + ' · 인물 ' + Math.max(0, names.length - 1 - unk);
    $('scriptList').innerHTML = w.lines.map(function (l, i) { return lineHTML(l, i, names); }).join('');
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
    var i = +lineEl.dataset.i, w = work(), s = series(), l = w.lines[i];
    if (e.target.classList.contains('sp')) {
      var v = e.target.value;
      if (v === '__new') {
        var nm = (prompt('새 인물 이름을 입력하세요') || '').trim();
        if (!nm || nm === NARRATOR) { e.target.value = l.speaker; return; }
        ensureCast(s, nm); v = nm;
      }
      l.speaker = v; ensureCast(s, v);
      w.edited = true; touch(); renderScript();
    } else if (e.target.classList.contains('em')) {
      l.emotion = e.target.value; w.edited = true; touch();
    }
  }

  /* ---------- 재생 ---------- */
  var player = { idx: 0, state: 'stopped', token: 0, restart: false };
  var inSpeech = false, speechEnds = 0;
  var wakeLock = null;
  function lineParams(l) { return paramsFor(l.speaker, l.k === 'n' ? '기본' : l.emotion); }
  /* ---------- 백그라운드 재생 ---------- */
  function bgOn() { return state.settings.bgKeep !== false && !!NV.bg; }
  function bgStart() { if (bgOn()) { try { NV.bg.start(); } catch (e) {} } }
  function bgStop() { if (NV.bg) { try { NV.bg.stop(); } catch (e) {} } }
  function bgSync() {
    if (!NV.bg) return;
    if (!bgOn() || player.state === 'stopped') {
      bgStop();
      if (player.state === 'stopped' || !bgOn()) NV.bg.clearMeta();
      if (!bgOn() && player.state === 'paused') NV.bg.setState('none');
      return;
    }
    var w = work(), s = series();
    var l = w && w.lines[Math.min(player.idx, Math.max(0, (w.lines.length || 1) - 1))];
    NV.bg.setMeta({
      title: (s ? s.title : '소설 낭독') + ' · ' + (w ? w.title : ''),
      artist: l ? l.speaker + (l.k === 'd' && l.emotion ? ' (' + l.emotion + ')' : '') : ''
    });
    NV.bg.setState(player.state === 'playing' ? 'playing' : 'paused');
    if (player.state === 'playing' && !NV.bg.isPlaying()) bgStart();
  }
  function setupMediaSession() {
    if (!NV.bg) return;
    NV.bg.setHandlers({
      play: function () { if (player.state === 'stopped') { bgStart(); playFrom(player.idx); } else if (player.state === 'paused') { bgStart(); resume(); } },
      pause: function () { pause(); },
      stop: function () { stopAll(); },
      previoustrack: function () { step(-1); },
      nexttrack: function () { step(1); },
      seekbackward: function () { step(-1); },
      seekforward: function () { step(1); }
    });
  }

  function playFrom(i) {
    var w = work(); if (!w || !w.lines.length) return;
    bgStart();
    i = Math.max(0, Math.min(w.lines.length - 1, i));
    if (!engine.available) { toast('이 브라우저는 음성 읽기를 지원하지 않아요. Chrome/Edge/Safari를 써 보세요.'); return; }
    if (player.state === 'stopped') startRun(i);
    else {
      player.token++; engine.stop(); player.idx = i; player.state = 'playing'; markActive(i, true); updatePlayerUI();
      var tok0 = player.token;
      setTimeout(function () { if (tok0 === player.token) startRun(i); }, 70);
    }
  }
  function startRun(i, keepToken) {
    if (!keepToken) player.token++;
    player.idx = i; player.state = 'playing'; player.restart = false;
    requestWake(); updatePlayerUI();
    runLoop(player.token);
  }
  async function announceEpisode(ep, tok) {
    var s = series();
    var title = ep.title || '다음 화';
    var box = $('announce'), kick = $('announceKicker'), ttl = $('announceTitle');
    if (kick) kick.textContent = (s && s.title ? s.title + ' · ' : '') + '다음 화';
    if (ttl) ttl.textContent = title;
    if (box) { box.hidden = false; box.classList.add('show'); }
    toast('다음 화: ' + title);
    try { await engine.speak(title, paramsFor(NARRATOR, '기본', state.settings.speed)); } catch (e) {}
    if (tok !== player.token) { if (box) { box.classList.remove('show'); box.hidden = true; } return; }
    await sleep(350);
    if (box) { box.classList.remove('show'); box.hidden = true; }
  }
  function switchEpisode(eid, pos, opts) {
    opts = opts || {};
    var s = series(); if (!s) return;
    if (!opts.silent) { player.token++; engine.stop(); player.state = 'stopped'; player.restart = false; }
    state.currentEpisodeId = eid;
    var e = work();
    player.idx = pos == null ? (e.pos || 0) : pos;
    if (e) e.pos = player.idx;
    s.lastEpisodeId = eid;
    s.lastPos = player.idx;
    s.finished = false;
    updateTop();
    if (currentTab === 'script') renderScript();
    else if (currentTab === 'input') renderInput();
    else fillEpSelects();
    save();
  }
  async function runLoop(tok) {
    var errs = 0;
    while (tok === player.token) {
      var w = work();
      if (!w) return;
      if (player.idx >= w.lines.length) {
        w.pos = 0;
        var s = series();
        var idx = episodeIndex();
        var next = s && s.episodes[idx + 1];
        if (s && s.continueNext !== false && next && next.lines && next.lines.length) {
          await announceEpisode(next, tok);
          if (tok !== player.token) return;
          switchEpisode(next.id, 0, { silent: true });
          player.idx = 0;
          errs = 0;
          continue;
        }
        player.state = 'stopped';
        player.idx = 0;
        if (s) {
          if (next) { s.lastEpisodeId = next.id; s.lastPos = 0; s.finished = false; }
          else { s.finished = true; s.lastPos = 0; }
        }
        releaseWake(); markActive(0, false); updatePlayerUI(); save();
        toast(next ? ((w.title || '이 화') + '를 다 읽었어요.') : '끝까지 읽었어요.');
        return;
      }
      var i = player.idx, l = w.lines[i];
      markActive(i, true); updatePlayerUI(); remember();
      var chunks = NV.chunkText(l.text, state.settings);
      var pr = lineParams(l);
      for (var c = 0; c < chunks.length; c++) {
        if (tok !== player.token) return;
        inSpeech = true;
        try { await engine.speak(chunks[c].text, pr); errs = 0; }
        catch (err) {
          errs++;
          if (errs >= 4) { toast('음성 재생에 실패했어요. 기기의 음성 설정을 확인해 주세요.'); inSpeech = false; stopAll(); return; }
        }
        inSpeech = false; speechEnds++;
        if (tok !== player.token) return;
        await sleep(Math.max(0, chunks[c].pause / Math.max(0.5, state.settings.speed)));
      }
      if (tok !== player.token) return;
      await sleep(state.settings.linePause / Math.max(0.5, state.settings.speed));
      if (tok !== player.token) return;
      player.idx = i + 1;
    }
  }
  function pause() {
    if (player.state !== 'playing') return;
    if (IS_ANDROID) { player.token++; engine.stop(); player.restart = true; }
    else engine.pause();
    player.state = 'paused'; releaseWake(); bgStop(); updatePlayerUI();
  }
  function resume() {
    if (player.state !== 'paused') return;
    bgStart();
    if (player.restart) { startRun(player.idx); return; }
    engine.resume(); player.state = 'playing'; requestWake(); updatePlayerUI();
  }
  function stopAll() {
    player.token++; engine.stop();
    player.state = 'stopped'; player.restart = false; releaseWake(); bgStop();
    var box = $('announce'); if (box) { box.classList.remove('show'); box.hidden = true; }
    updatePlayerUI();
  }
  function toggle() {
    if (player.state === 'stopped') playFrom(player.idx);
    else if (player.state === 'playing') pause();
    else resume();
  }
  function step(d) {
    var w = work(), s = series(); if (!w || !w.lines.length) return;
    var i = player.idx + d;
    if (i < 0) {
      var idx = episodeIndex();
      if (s && idx > 0) {
        var prev = s.episodes[idx - 1];
        var pos = Math.max(0, (prev.lines.length || 1) - 1);
        if (player.state === 'stopped') { switchEpisode(prev.id, pos); markActive(pos, true); updatePlayerUI(); }
        else { switchEpisode(prev.id, pos, { silent: true }); playFrom(pos); }
      }
      return;
    }
    if (i >= w.lines.length) {
      var idx2 = episodeIndex();
      if (s && idx2 < s.episodes.length - 1 && s.episodes[idx2 + 1].lines.length) {
        var next = s.episodes[idx2 + 1];
        if (player.state === 'stopped') { switchEpisode(next.id, 0); markActive(0, true); updatePlayerUI(); }
        else { switchEpisode(next.id, 0, { silent: true }); playFrom(0); }
      }
      return;
    }
    if (player.state === 'stopped') { player.idx = i; remember(); markActive(i, true); updatePlayerUI(); }
    else playFrom(i);
  }
  function updatePlayerUI() {
    bgSync();
    var w = work(), s = series();
    $('pPlay').textContent = player.state === 'playing' ? '⏸' : '▶';
    $('pPlay').setAttribute('aria-label', player.state === 'playing' ? '일시정지' : '재생');
    var l = w && w.lines[player.idx];
    var label = player.state === 'playing' ? '재생 중' : player.state === 'paused' ? '일시정지' : '정지';
    var head = (s && w) ? (s.title + ' · ' + w.title + ' · ') : '';
    $('nowText').textContent = l ? label + ' · ' + head + (player.idx + 1) + '/' + w.lines.length + ' · ' + l.speaker + (l.k === 'd' ? ' (' + l.emotion + ')' : '') + ' · ' + l.text : (w ? '대본이 없어요' : '대본이 없어요');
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
  // 화면이 가려져도(백그라운드) 재생은 멈추지 않습니다. 돌아올 때만 화면 켜짐 유지와 무음 재생을 다시 확인합니다.
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState !== 'visible') { saveNow(); return; }
    if (player.state === 'playing') {
      requestWake();
      if (bgOn() && NV.bg && !NV.bg.isPlaying()) bgStart();
      // 백그라운드에서 브라우저가 음성을 몰래 멈춘 경우(안드로이드 등) 이어서 읽도록 다시 시작
      var tokV = player.token, endsV = speechEnds;
      setTimeout(function () {
        if (player.state !== 'playing' || document.visibilityState !== 'visible' || tokV !== player.token) return;
        // 돌아왔는데도 말하던 음성이 멈춰 있고 그 사이 끝난 말도 없으면 → 브라우저가 끊어 버린 것
        if (inSpeech && speechEnds === endsV && engine.isSpeaking && !engine.isSpeaking() && !(engine.isPaused && engine.isPaused())) {
          playFrom(player.idx);
        }
      }, 1500);
    }
  });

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
    var groups = [['m', '한국어 남성 음성'], ['f', '한국어 여성 음성'], ['', '한국어 음성 (성별 미상)']];
    groups.forEach(function (gp) {
      var vs = ko.filter(function (v) { return genderOf(v) === gp[0]; });
      if (vs.length) h += '<optgroup label="' + gp[1] + '">' + vs.map(function (v) { return opt(v, sel); }).join('') + '</optgroup>';
    });
    if (other.length) h += '<optgroup label="기타 언어 음성">' + other.map(function (v) { return opt(v, sel); }).join('') + '</optgroup>';
    return h;
  }
  function opt(v, sel) { return '<option value="' + esc(v.voiceURI) + '"' + (v.voiceURI === sel ? ' selected' : '') + '>' + esc(friendly(v)) + '</option>'; }
  function slider(key, label, min, max, step, val) {
    return '<div class="slider"><label>' + label + '</label><input type="range" data-k="' + key + '" min="' + min + '" max="' + max + '" step="' + step + '" value="' + val + '"><output>' + fmt2(val) + '</output></div>';
  }
  function renderCastIfVisible() { if (currentTab === 'cast') renderCast(); }
  function renderCast() {
    var s = series();
    var note = $('voiceNote');
    var ko = koVoices();
    if (!engine.available) { note.hidden = false; note.textContent = '이 브라우저는 음성 읽기를 지원하지 않아요. Chrome, Edge, Safari 최신 버전에서 열어 주세요.'; }
    else if (!voices.length) { note.hidden = false; note.textContent = '음성 목록을 불러오는 중이에요. 잠시 후에도 비어 있다면 기기의 텍스트 음성 변환(TTS) 설정을 확인해 주세요.'; }
    else if (!ko.length) { note.hidden = false; note.textContent = '이 기기에서 한국어 음성을 찾지 못했어요. 기기 설정에서 한국어 음성을 설치하거나 Microsoft Edge로 열어 보세요. (설명서 참고)'; }
    else {
      var miss = [];
      if (!poolOf('m').length) miss.push('m');
      if (!poolOf('f').length) miss.push('f');
      if (miss.length) {
        var who = miss.length === 2 ? '남성과 여성' : miss[0] === 'm' ? '남성' : '여성';
        var how = miss.length === 2 ? '높낮이만 바꿔서' : miss[0] === 'm' ? '여성 목소리의 높낮이만 낮춰' : '남성 목소리의 높낮이만 높여';
        note.hidden = false;
        note.innerHTML = '지금 브라우저에는 한국어 <b>' + who + ' 음성</b>이 없어서 ' + how + ' 읽고 있어요. ' +
          'PC에서는 <b>Microsoft Edge</b>로 열면 인준·현수(남성)와 선히·서현(여성) 무료 자연음으로 남녀가 확실히 구분돼요!' +
          '<div style="margin-top:8px"><button type="button" class="btn secondary small" id="btnCopyAppUrl">📋 앱 주소 복사 (Edge에서 열기)</button></div>';
      } else note.hidden = true;
    }
    var names = castNames(s);
    $('castList').innerHTML = names.map(function (n) {
      var c = s.cast[n], cnt = countLines(s, n), fixed = n === NARRATOR || n === UNKNOWN;
      var emoOpts = EMOTIONS.map(function (e) { return '<option>' + e + '</option>'; }).join('');
      return '<div class="card cast" data-n="' + esc(n) + '" style="--c:' + colorOf(n) + '">' +
        '<div class="head"><input type="text" class="nm" value="' + esc(n) + '"' + (fixed ? ' readonly' : '') + ' aria-label="이름"><span class="cnt">시리즈 ' + cnt + '줄</span></div>' +
        (n === NARRATOR ? '' : '<div class="grow"><span class="glbl">성별</span><div class="seg" role="group" aria-label="성별">' +
          '<button type="button" class="segb m' + (c.gender === 'm' ? ' on' : '') + '" data-gender="m" aria-pressed="' + (c.gender === 'm') + '">♂ 남성</button>' +
          '<button type="button" class="segb f' + (c.gender === 'f' ? ' on' : '') + '" data-gender="f" aria-pressed="' + (c.gender === 'f') + '">♀ 여성</button>' +
          '</div>' + (c.gender ? (c.genderUser ? '' : '<span class="gauto">자동 추정</span>') : '<span class="gauto">모름 · 골라 주세요</span>') + '</div>') +
        '<label class="lbl">목소리</label><select class="vo">' + voiceOptions(c.voiceURI, n) + '</select>' +
        slider('pitch', '높낮이', 0.3, 2, 0.05, c.pitch) + slider('rate', '속도', 0.5, 2, 0.05, c.rate) + slider('volume', '음량', 0.1, 1, 0.05, c.volume) +
        '<div class="presets"><span class="glbl">말투</span>' + ['아이', '노인'].map(function (p) { return '<button type="button" class="chip' + (c.preset === p ? ' on' : '') + '" data-preset="' + p + '">' + p + '</button>'; }).join('') + '</div>' +
        '<div class="actions"><button type="button" class="btn primary small b-prev">🔊 미리듣기</button><select class="pe" aria-label="미리듣기 감정">' + emoOpts + '</select>' +
        (!fixed && cnt === 0 ? '<button type="button" class="btn danger small b-rm">삭제</button>' : '') + '</div></div>';
    }).join('');
  }
  function onCastInput(e) {
    var card = e.target.closest('.cast'); if (!card) return;
    var s = series(), n = card.dataset.n, c = s.cast[n];
    if (e.target.type === 'range') {
      var k = e.target.dataset.k; c[k] = parseFloat(e.target.value); c.preset = ''; c.tuned = true;
      e.target.nextElementSibling.textContent = fmt2(c[k]); touch();
    }
  }
  function onCastChange(e) {
    var card = e.target.closest('.cast'); if (!card) return;
    var s = series(), n = card.dataset.n, c = s.cast[n];
    if (e.target.classList.contains('vo')) { c.voiceURI = e.target.value; c.tuned = !!c.voiceURI ? c.tuned : c.tuned; touch(); }
    else if (e.target.classList.contains('nm') && !e.target.readOnly) {
      var nn = e.target.value.trim();
      if (!nn || nn === n || nn === NARRATOR) { e.target.value = n; return; }
      if (s.cast[nn]) { if (!confirm('"' + nn + '" 인물과 합칠까요? 모든 회차에 적용돼요.')) { e.target.value = n; return; } delete s.cast[n]; }
      else { s.cast[nn] = c; delete s.cast[n]; }
      renameSpeaker(s, n, nn);
      touch(); renderCast(); if (currentTab === 'script') renderScript();
    }
  }
  function setCastGender(s, n, g) {
    var c = s.cast[n];
    c.gender = g; c.genderUser = true; c.voiceURI = ''; c.preset = ''; c.tuned = false;
    applyGenderDefaults(s);
    var pl = genderPlan(s, n);
    if (pl) { c.pitch = pl.pitch; c.rate = pl.rate; }
    touch(); renderCast();
    var who = g === 'm' ? '남성' : '여성';
    if (pl && pl.fallback && voices.length) toast('이 브라우저에는 한국어 ' + who + ' 음성이 없어서 높낮이를 ' + (g === 'm' ? '낮춰' : '높여') + ' 맞췄어요. Edge에서는 진짜 ' + who + ' 목소리로 들을 수 있어요.');
    else toast(n + ' → ' + who + ' 목소리로 바꿨어요.');
    preview('안녕하세요, 저는 ' + n + '입니다.', n, '기본');
  }

  function copyAppUrl() {
    var url = location.origin + location.pathname;
    var done = function (ok) { toast(ok ? '앱 주소를 복사했어요. Edge 주소창에 붙여 넣고 열어 보세요.' : '복사하지 못했어요. 주소창의 주소를 길게 눌러 복사해 주세요.'); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(function () { done(true); }, function () { done(false); });
    else done(false);
  }

  function onCastClick(e) {
    var card = e.target.closest('.cast'); if (!card) return;
    var s = series(), n = card.dataset.n, c = s.cast[n];
    var gBtn = e.target.closest('[data-gender]');
    if (gBtn) {
      setCastGender(s, n, gBtn.dataset.gender);
      return;
    }
    var pBtn = e.target.closest('[data-preset]');
    if (pBtn) {
      var p = PRESETS[pBtn.dataset.preset];
      c.rate = p.rate; c.preset = pBtn.dataset.preset; c.voiceURI = '';
      if (pBtn.dataset.preset === '노인' && !c.gender) { c.gender = 'm'; }
      applyGenderDefaults(s);
      var pl = c.gender ? genderPlan(s, n) : null;
      var base = pl && !pl.fallback ? pl.pitch : 1;
      c.pitch = pBtn.dataset.preset === '아이' ? Math.min(1.7, base * 1.45) : Math.max(0.5, base * 0.78);
      if (pBtn.dataset.preset === '노인' && pl && pl.fallback) c.pitch = 0.62;
      touch(); renderCast();
      preview(n === NARRATOR ? '안녕하세요, 저는 나레이터입니다.' : '안녕하세요, 저는 ' + n + '입니다.', n, '기본');
      return;
    }
    if (e.target.closest('.b-prev')) {
      var emo = card.querySelector('.pe').value;
      var txt = emo !== '기본' ? EMO_SAMPLE[emo] : n === NARRATOR ? '옛날 옛적에, 바다가 보이는 작은 마을에 등대가 하나 서 있었습니다.' : '안녕하세요, 저는 ' + n + '입니다. 오늘 날씨가 정말 좋네요.';
      preview(txt, n, emo); return;
    }
    if (e.target.closest('.b-rm')) { delete s.cast[n]; touch(); renderCast(); }
  }

  function renderEmotion() {
    var s = series();
    if (!s.emotions) s.emotions = defaultEmotions();
    $('emoList').innerHTML = EMOTIONS.map(function (e) {
      var v = s.emotions[e] || DEFAULT_EMO[e];
      return '<div class="emo" data-e="' + e + '"><div class="eh"><b>' + e + '</b><button type="button" class="btn secondary small b-eprev">🔊 들어보기</button></div>' +
        slider('pitch', '높낮이 ×', 0.5, 1.6, 0.02, v.pitch) + slider('rate', '속도 ×', 0.5, 1.6, 0.02, v.rate) + slider('volume', '음량 ×', 0.2, 1.4, 0.02, v.volume) + '</div>';
    }).join('');
    [['paLine', 'linePause'], ['paSen', 'sentencePause'], ['paEll', 'ellipsisPause']].forEach(function (p) {
      $(p[0]).value = state.settings[p[1]]; $(p[0] + 'V').textContent = state.settings[p[1]] + 'ms';
    });
  }
  function onEmoInput(e) {
    var row = e.target.closest('.emo'); if (!row || e.target.type !== 'range') return;
    var s = series(); if (!s.emotions) s.emotions = defaultEmotions();
    var v = s.emotions[row.dataset.e], k = e.target.dataset.k;
    v[k] = parseFloat(e.target.value); e.target.nextElementSibling.textContent = fmt2(v[k]); touch();
  }
  function onEmoClick(e) {
    var row = e.target.closest('.emo'); if (!row) return;
    if (e.target.closest('.b-eprev')) {
      var emo = row.dataset.e, s = series();
      var who = s.cast[NARRATOR] ? NARRATOR : (castNames(s)[0] || NARRATOR);
      preview(EMO_SAMPLE[emo], who, emo);
    }
  }

  /* ---------- 파일/폴더/ZIP ---------- */
  function naturalCompare(a, b) {
    return String(a).localeCompare(String(b), 'ko', { numeric: true, sensitivity: 'base' });
  }
  function basename(path) { return String(path || '').split(/[/\\]/).pop(); }
  function shouldSkipPath(name) { return SKIP_FILE.test(name) || /(?:^|\/)\._/.test(name); }
  function titleFromFilename(path) {
    var base = basename(path).replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim();
    var m = base.match(/(?:제\s*)?(\d+)\s*화/);
    if (m) {
      var rest = base.replace(/(?:제\s*)?\d+\s*화/, '').replace(/^[\s\-_.]+|[\s\-_.]+$/g, '');
      return rest ? m[1] + '화 ' + rest : m[1] + '화';
    }
    var nums = base.match(/\d+/);
    if (nums) {
      var n = String(parseInt(nums[0], 10));
      var rest2 = base.replace(nums[0], '').replace(/^[\s\-_.]+|[\s\-_.]+$/g, '');
      return rest2 ? n + '화 ' + rest2 : n + '화';
    }
    return base || '새 회차';
  }
  function folderSupported() {
    var inp = document.createElement('input');
    return ('webkitdirectory' in inp) && !IS_IOS;
  }
  function showProg(on, title) {
    var el = $('importProg');
    if (!el) return;
    el.hidden = !on;
    if (title) $('importTtl').textContent = title;
    if (!on) { $('importBar').style.width = '0%'; $('importMsg').textContent = ''; }
  }
  function setProg(i, n, msg) {
    var bar = $('importBar'), m = $('importMsg');
    if (bar) bar.style.width = (n ? Math.round(i / n * 100) : 0) + '%';
    if (m) m.textContent = (msg ? msg + ' · ' : '') + i + ' / ' + n;
  }
  function formatErrorToast(e) {
    if (e && e.name === 'FormatError') return e.message || NV.formatMessage(e.code);
    if (e && e.code && NV.formatMessage(e.code)) return NV.formatMessage(e.code);
    return '파일을 읽지 못했어요. ' + ((e && e.message) ? e.message : '');
  }

  async function addEpisodesFromItems(s, items, opts) {
    opts = opts || {};
    items = (items || []).slice().sort(function (a, b) { return naturalCompare(basename(a.name), basename(b.name)); });
    if (!items.length) { toast('넣을 수 있는 파일이 없어요.'); return 0; }
    showProg(true, opts.progTitle || '회차를 넣는 중…');
    var added = 0, failed = [];
    if (opts.replaceEmpty && s.episodes.length === 1 && !s.episodes[0].text && !s.episodes[0].lines.length) s.episodes = [];
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      setProg(i + 1, items.length, basename(it.name));
      try {
        var text = (it.text != null) ? it.text : await NV.formats.read(it.name, it.buf);
        if (text == null) { failed.push(basename(it.name) + ' (형식)'); continue; }
        text = String(text).replace(/^\uFEFF/, '');
        if (!text.trim()) { failed.push(basename(it.name) + ' (글자 없음)'); continue; }
        var ep = newEpisode(titleFromFilename(it.name));
        ep.text = text;
        var res = NV.analyze(text);
        ep.lines = res.lines; ep.pos = 0;
        mergeCast(s, ep.lines, res.genders);
        s.episodes.push(ep);
        added++;
      } catch (err) {
        failed.push(basename(it.name) + ' (' + (err && err.code === 'scanned-pdf' ? '그림 PDF' : '읽기 실패') + ')');
        if (err && err.code === 'scanned-pdf') { /* keep going */ }
      }
      await yieldUI();
    }
    showProg(false);
    if (s.episodes.length && !s.cast[NARRATOR]) ensureCast(s, NARRATOR);
    s.kind = s.episodes.length > 1 ? 'series' : (s.kind || 'series');
    if (!s.episodes.some(function (x) { return x.id === s.lastEpisodeId; })) { s.lastEpisodeId = s.episodes[0] && s.episodes[0].id; s.lastPos = 0; }
    s.updated = Date.now();
    var msg = added + '화를 넣었어요.';
    if (opts.skipped) msg += ' 지원하지 않는 파일 ' + opts.skipped + '개는 건너뛰었어요.';
    if (failed.length) msg += ' 못 읽은 파일: ' + failed.slice(0, 4).join(', ') + (failed.length > 4 ? ' 외 ' + (failed.length - 4) + '개' : '') + '.';
    toast(msg);
    return added;
  }

  async function collectFromFileList(fileList) {
    var files = [].slice.call(fileList || []);
    var items = [], skipped = 0, notes = [];
    for (var i = 0; i < files.length; i++) {
      var f = files[i];
      var path = f.webkitRelativePath || f.name;
      if (shouldSkipPath(path) || f.size === 0 && /\/$/.test(path)) continue;
      if (!NV.formats.hasName(path)) { if (f.name) skipped++; continue; }
      try {
        var buf = await f.arrayBuffer();
        items.push({ name: path, buf: buf });
      } catch (e) { notes.push(f.name); }
      if (i % 3 === 0) await yieldUI();
    }
    return { items: items, skipped: skipped, notes: notes };
  }

  function seriesTitleFromFolderFiles(files) {
    var f = files && files[0];
    var p = f && (f.webkitRelativePath || '');
    if (p && p.indexOf('/') >= 0) return p.split('/')[0];
    return '새 시리즈';
  }
  function seriesTitleFromZip(zipName, entries) {
    var names = entries.map(function (e) { return e.name; }).filter(function (n) { return !shouldSkipPath(n); });
    var tops = {};
    names.forEach(function (n) {
      var p = n.replace(/^\/+/, '').split('/');
      if (p.length > 1) tops[p[0]] = 1;
    });
    var keys = Object.keys(tops);
    if (keys.length === 1) return keys[0];
    return (zipName || '새 시리즈').replace(/\.zip$/i, '') || '새 시리즈';
  }

  async function importFolderOrFilesAsNewSeries(title, items, extraSkip) {
    if (!items.length) { toast('넣을 수 있는 파일이 없어요.' + (extraSkip ? ' 지원하지 않는 파일 ' + extraSkip + '개는 건너뛰었어요.' : '')); return; }
    stopAll();
    var s = newSeries(title || '새 시리즈', { kind: 'series' });
    s.episodes = [];
    var n = await addEpisodesFromItems(s, items, { skipped: extraSkip, replaceEmpty: true, progTitle: '시리즈를 만드는 중…' });
    if (!s.episodes.length) { toast('회차를 만들지 못했어요.'); return; }
    s.lastEpisodeId = s.episodes[0].id; s.lastPos = 0; s.finished = false;
    state.series.push(s);
    state.currentSeriesId = s.id;
    state.currentEpisodeId = s.episodes[0].id;
    player.idx = 0;
    saveNow(); updateTop();
    showTab(s.episodes[0].lines.length ? 'script' : 'input');
    return n;
  }

  async function onFolderPicked(fileList) {
    var files = [].slice.call(fileList || []);
    if (!files.length) return;
    showProg(true, '폴더를 읽는 중…');
    var title = seriesTitleFromFolderFiles(files);
    var col = await collectFromFileList(files);
    showProg(false);
    await importFolderOrFilesAsNewSeries(title, col.items, col.skipped);
  }

  async function onZipPicked(file) {
    if (!file) return;
    showProg(true, '압축 파일을 푸는 중…');
    setProg(0, 1, file.name);
    try {
      var buf = await file.arrayBuffer();
      var entries = NV.readZip(buf);
      var title = seriesTitleFromZip(file.name, entries);
      var items = [], skipped = 0;
      for (var i = 0; i < entries.length; i++) {
        var e = entries[i];
        if (!e || e.dir || !e.data) { if (e && e.skip) skipped++; continue; }
        if (shouldSkipPath(e.name)) continue;
        if (!NV.formats.hasName(e.name)) { skipped++; continue; }
        items.push({ name: e.name, buf: e.data.buffer.slice(e.data.byteOffset, e.data.byteOffset + e.data.byteLength) });
      }
      showProg(false);
      await importFolderOrFilesAsNewSeries(title, items, skipped);
    } catch (err) {
      showProg(false);
      toast(formatErrorToast(err) || 'ZIP 파일을 열지 못했어요.');
    }
  }

  async function onBulkPicked(fileList) {
    var s = state.series.filter(function (x) { return x.id === bulkTargetId; })[0] || series();
    if (!s) return;
    showProg(true, '파일을 읽는 중…');
    var col = await collectFromFileList(fileList);
    var n = await addEpisodesFromItems(s, col.items, { skipped: col.skipped, progTitle: '회차를 넣는 중…' });
    if (n && s.id === state.currentSeriesId && !work().lines.length && s.episodes[0]) {
      state.currentEpisodeId = s.episodes[s.episodes.length - n].id;
      player.idx = 0;
    }
    saveNow(); renderLibrary(); updateTop();
  }

  async function onSingleFile(file) {
    if (!file) return;
    if (!NV.formats.hasName(file.name)) { toast('이 파일 형식은 아직 읽지 않아요. TXT, MD, PDF, DOCX, HWPX, HWP, EPUB, HTML, RTF를 넣어 주세요.'); return; }
    try {
      showProg(true, '파일을 읽는 중…');
      setProg(1, 1, file.name);
      var buf = await file.arrayBuffer();
      var text = await NV.formats.read(file.name, buf);
      showProg(false);
      if (text == null) { toast('이 파일 형식은 아직 읽지 않아요.'); return; }
      text = String(text).replace(/^\uFEFF/, '');
      if (!text.trim()) { toast('파일에서 글자를 찾지 못했어요.'); return; }
      $('textInput').value = text;
      var titleEl = $('titleInput');
      if (!titleEl.value.trim() || /^(새 작품|1화)$/.test(titleEl.value)) titleEl.value = titleFromFilename(file.name);
      var w = work();
      w.text = text; w.title = titleEl.value;
      updateCount(); updateTop(); save();
      toast('글자를 꺼냈어요. ‘분석하고 대본 만들기’를 눌러 주세요.');
    } catch (err) {
      showProg(false);
      toast(formatErrorToast(err));
    }
  }

  /* ---------- 서재 ---------- */
  function whenStr(ts) {
    var d = new Date(ts || Date.now());
    return d.getFullYear() + '.' + (d.getMonth() + 1) + '.' + d.getDate();
  }
  function seriesProgress(s) {
    var tot = 0, lines = 0;
    s.episodes.forEach(function (e) { tot++; lines += (e.lines || []).length; });
    return tot + '화' + (lines ? ' · ' + lines + '줄' : '');
  }
  function canResume(s) {
    if (!s || s.finished) return false;
    var ep = s.episodes.filter(function (e) { return e.id === s.lastEpisodeId; })[0] || s.episodes[0];
    if (!ep || !ep.lines.length) return false;
    if (s.lastPos > 0) return true;
    return s.lastEpisodeId && s.lastEpisodeId !== s.episodes[0].id;
  }
  var expanded = {};
  function renderLibrary() {
    $('libList').innerHTML = state.series.map(function (s, si) {
      var isCur = s.id === state.currentSeriesId;
      var badge = (s.episodes.length <= 1 && s.kind === 'oneshot') ? '<span class="badge">단편</span>' : '<span class="badge">시리즈</span>';
      var resume = canResume(s);
      var last = s.episodes.filter(function (e) { return e.id === s.lastEpisodeId; })[0];
      var sub = seriesProgress(s) + ' · ' + whenStr(s.updated) + (resume && last ? ' · 마지막: ' + last.title + (s.lastPos ? ' ' + (s.lastPos + 1) + '줄' : '') : '');
      var open = expanded[s.id] !== undefined ? expanded[s.id] : isCur;
      var eps = !open ? '' : s.episodes.map(function (e, ei) {
        var cur = isCur && e.id === state.currentEpisodeId;
        return '<div class="ep' + (cur ? ' cur' : '') + '" data-eid="' + e.id + '">' +
          '<div class="move"><button type="button" class="b-eup" ' + (ei === 0 ? 'disabled' : '') + ' aria-label="위로">▲</button>' +
          '<button type="button" class="b-edn" ' + (ei === s.episodes.length - 1 ? 'disabled' : '') + ' aria-label="아래로">▼</button></div>' +
          '<div class="t"><b>' + esc(e.title || (ei + 1) + '화') + '</b><span class="muted">' + (e.lines.length || 0) + '줄 · ' + (e.text.length || 0).toLocaleString('ko-KR') + '자</span></div>' +
          '<div class="acts"><button type="button" class="btn primary small b-eopen">열기</button>' +
          '<button type="button" class="btn secondary small b-eren">이름</button>' +
          '<button type="button" class="btn danger small b-edel">삭제</button></div></div>';
      }).join('');
      return '<div class="card series' + (isCur ? ' cur' : '') + '" data-sid="' + s.id + '">' +
        '<div class="sh"><div class="move"><button type="button" class="b-sup" ' + (si === 0 ? 'disabled' : '') + ' aria-label="시리즈 위로">▲</button>' +
        '<button type="button" class="b-sdn" ' + (si === state.series.length - 1 ? 'disabled' : '') + ' aria-label="시리즈 아래로">▼</button></div>' +
        '<div class="t"><b>' + esc(s.title) + badge + '</b><span class="muted">' + sub + '</span></div></div>' +
        '<div class="acts">' +
        (resume ? '<button type="button" class="btn primary small b-resume">이어 듣기</button>' : '') +
        '<button type="button" class="btn secondary small b-open">열기</button>' +
        '<button type="button" class="btn secondary small b-ren">이름 바꾸기</button>' +
        '<button type="button" class="btn secondary small b-add">＋ 회차 추가</button>' +
        '<button type="button" class="btn secondary small b-bulk">📂 회차 여러 개 추가</button>' +
        '<button type="button" class="btn secondary small b-tog">' + (open ? '회차 접기 ▴' : '회차 ' + s.episodes.length + '개 보기 ▾') + '</button>' +
        '<button type="button" class="btn secondary small b-one">⬇️</button>' +
        '<button type="button" class="btn danger small b-del">삭제</button></div>' +
        '<div class="eps">' + eps + '</div></div>';
    }).join('') || '<p class="hint">아직 작품이 없어요. ‘＋ 새 시리즈’나 ‘📁 폴더 통째로 넣기’로 시작해 보세요.</p>';
  }

  function openSeries(sid, eid, pos, play) {
    stopAll();
    state.currentSeriesId = sid;
    var s = series();
    if (!s) return;
    state.currentEpisodeId = eid || s.lastEpisodeId || s.episodes[0].id;
    var e = work();
    player.idx = pos == null ? (typeof s.lastPos === 'number' && e && e.id === s.lastEpisodeId ? s.lastPos : (e.pos || 0)) : pos;
    if (e) e.pos = player.idx;
    save(); updateTop();
    if (play) {
      if (e && e.lines.length) { showTab('script'); playFrom(player.idx); }
      else showTab('input');
    } else {
      showTab(e && e.lines.length ? 'script' : 'input');
    }
  }
  function resumeSeries(s) {
    var eid = s.lastEpisodeId || s.episodes[0].id;
    var ep = s.episodes.filter(function (e) { return e.id === eid; })[0] || s.episodes[0];
    var pos = s.finished ? 0 : (s.lastPos || 0);
    if (s.finished) { eid = s.episodes[0].id; pos = 0; }
    openSeries(s.id, eid, pos, true);
  }
  function moveItem(arr, i, d) {
    var j = i + d;
    if (j < 0 || j >= arr.length) return;
    var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
  }
  function download(name, obj) {
    var blob = new Blob([JSON.stringify(obj, null, 1)], { type: 'application/json' });
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  function exportPayload(seriesList) {
    return { app: 'novel-voice', version: 2, series: seriesList, settings: state.settings };
  }
  function exportAll() { download('소설낭독-백업.json', exportPayload(state.series)); }
  function importFile(file) {
    var fr = new FileReader();
    fr.onload = function () {
      try {
        var d = JSON.parse(fr.result);
        if (!d || d.app !== 'novel-voice') throw new Error('형식 오류');
        var incoming = [];
        if (d.version >= 2 && Array.isArray(d.series)) incoming = d.series;
        else if (Array.isArray(d.works)) incoming = d.works.map(function (w) { return workToSeries(w, (d.settings && d.settings.emotions) || defaultEmotions()); });
        else throw new Error('형식 오류');
        var ids = {};
        state.series.forEach(function (s) {
          ids[s.id] = 1;
          (s.episodes || []).forEach(function (e) { ids[e.id] = 1; });
        });
        var n = 0;
        incoming.forEach(function (s) {
          if (!s || !Array.isArray(s.episodes)) return;
          if (ids[s.id]) s.id = uid('s');
          s.episodes.forEach(function (e) { if (ids[e.id]) e.id = uid('e'); });
          s.cast = s.cast || {}; s.emotions = Object.assign(defaultEmotions(), s.emotions || {});
          s.continueNext = s.continueNext !== false;
          s.updated = s.updated || Date.now();
          state.series.push(s); n++;
        });
        if (d.settings && confirm('백업의 속도·쉼 설정도 적용할까요? (감정 말투는 각 시리즈에 들어 있어요)')) {
          mergeSettings(d.settings);
        }
        saveNow(); renderLibrary(); toast('시리즈 ' + n + '개를 가져왔어요.');
      } catch (err) { toast('가져오기에 실패했어요. 이 앱에서 내보낸 JSON 파일인지 확인해 주세요.'); }
    };
    fr.readAsText(file);
  }

  function loadSample() {
    stopAll();
    var w = work(), s = series();
    var empty = w && !w.text.trim() && !w.lines.length && (s.episodes.length === 1);
    var targetS = empty ? s : newSeries(NV.SAMPLE_TITLE, { kind: 'oneshot', episodeTitle: '1화' });
    if (targetS !== s) { state.series.push(targetS); }
    state.currentSeriesId = targetS.id;
    var ep = targetS.episodes[0];
    targetS.title = NV.SAMPLE_TITLE;
    ep.title = '1화';
    ep.text = NV.SAMPLE_TEXT;
    var res = NV.analyze(ep.text);
    ep.lines = res.lines; ep.pos = 0; ep.edited = false;
    targetS.cast = {};
    mergeCast(targetS, ep.lines, res.genders);
    state.currentEpisodeId = ep.id;
    player.idx = 0; touch(); updateTop();
    toast('샘플 장면을 불러왔어요. ▶ 를 눌러 들어 보세요.');
    showTab('script');
  }

  function onLibClick(e) {
    var epEl = e.target.closest('.ep');
    var card = e.target.closest('.series'); if (!card) return;
    var sid = card.dataset.sid;
    var s = state.series.filter(function (x) { return x.id === sid; })[0];
    if (!s) return;
    if (e.target.closest('.b-sup')) { moveItem(state.series, state.series.indexOf(s), -1); saveNow(); renderLibrary(); return; }
    if (e.target.closest('.b-sdn')) { moveItem(state.series, state.series.indexOf(s), 1); saveNow(); renderLibrary(); return; }
    if (e.target.closest('.b-resume')) { resumeSeries(s); return; }
    if (e.target.closest('.b-open') && !epEl) { openSeries(s.id, s.episodes[0].id, 0, false); return; }
    if (e.target.closest('.b-ren') && !epEl) {
      var nt = (prompt('시리즈 이름', s.title) || '').trim();
      if (nt) { s.title = nt; s.updated = Date.now(); saveNow(); renderLibrary(); updateTop(); }
      return;
    }
    if (e.target.closest('.b-add') && !epEl) {
      var title = (prompt('새 회차 제목', (s.episodes.length + 1) + '화') || '').trim();
      if (!title) return;
      var ep = newEpisode(title);
      s.episodes.push(ep); s.kind = 'series'; s.updated = Date.now();
      saveNow(); openSeries(s.id, ep.id, 0, false); showTab('input');
      return;
    }
    if (e.target.closest('.b-bulk') && !epEl) {
      bulkTargetId = s.id;
      $('bulkInput').value = '';
      $('bulkInput').click();
      return;
    }
    if (e.target.closest('.b-tog') && !epEl) {
      var cur0 = expanded[s.id] !== undefined ? expanded[s.id] : (s.id === state.currentSeriesId);
      expanded[s.id] = !cur0; renderLibrary(); return;
    }
    if (e.target.closest('.b-one') && !epEl) {
      download((s.title || '시리즈') + '.json', exportPayload([s]));
      return;
    }
    if (e.target.closest('.b-del') && !epEl) {
      if (!confirm('"' + s.title + '" 시리즈와 모든 회차를 삭제할까요? 되돌릴 수 없어요.')) return;
      if (s.id === state.currentSeriesId) stopAll();
      state.series = state.series.filter(function (x) { return x.id !== s.id; });
      if (!state.series.length) {
        var ns = newSeries('새 작품', { kind: 'oneshot' });
        state.series.push(ns);
      }
      if (s.id === state.currentSeriesId) {
        state.currentSeriesId = state.series[0].id;
        state.currentEpisodeId = state.series[0].episodes[0].id;
        player.idx = 0;
      }
      saveNow(); renderLibrary(); updateTop();
      return;
    }
    if (!epEl) return;
    var eid = epEl.dataset.eid;
    var ep = s.episodes.filter(function (x) { return x.id === eid; })[0];
    if (!ep) return;
    var ei = s.episodes.indexOf(ep);
    if (e.target.closest('.b-eup')) { moveItem(s.episodes, ei, -1); s.updated = Date.now(); saveNow(); renderLibrary(); return; }
    if (e.target.closest('.b-edn')) { moveItem(s.episodes, ei, 1); s.updated = Date.now(); saveNow(); renderLibrary(); return; }
    if (e.target.closest('.b-eopen')) { openSeries(s.id, ep.id, ep.pos || 0, false); return; }
    if (e.target.closest('.b-eren')) {
      var et = (prompt('회차 제목', ep.title) || '').trim();
      if (et) { ep.title = et; s.updated = Date.now(); saveNow(); renderLibrary(); updateTop(); }
      return;
    }
    if (e.target.closest('.b-edel')) {
      if (s.episodes.length === 1) { toast('마지막 회차는 지울 수 없어요. 시리즈를 삭제해 주세요.'); return; }
      if (!confirm('"' + ep.title + '" 회차를 삭제할까요?')) return;
      if (ep.id === state.currentEpisodeId) stopAll();
      s.episodes = s.episodes.filter(function (x) { return x.id !== eid; });
      if (ep.id === state.currentEpisodeId) {
        state.currentEpisodeId = s.episodes[Math.max(0, ei - 1)].id;
        player.idx = 0;
      }
      s.updated = Date.now(); saveNow(); renderLibrary(); updateTop();
    }
  }

  /* ---------- 이벤트 ---------- */
  function onEpSelect(id) {
    var el = $(id); if (!el) return;
    el.addEventListener('change', function () {
      var eid = el.value;
      if (!eid || eid === state.currentEpisodeId) return;
      var playing = player.state !== 'stopped';
      switchEpisode(eid, 0, { silent: !playing });
      var e = work();
      if (playing && e.lines.length) playFrom(0);
      else if (currentTab === 'script') renderScript();
      else if (!e.lines.length) showTab('input');
    });
  }

  function bind() {
    document.addEventListener('click', function (e) {
      var g = e.target.closest('[data-goto]'); if (g) showTab(g.dataset.goto);
    });
    Array.prototype.forEach.call(document.querySelectorAll('#nav button'), function (b) {
      b.addEventListener('click', function () { showTab(b.dataset.tab); });
    });
    $('btnHelp').addEventListener('click', function () { showTab('help'); });
    $('textInput').addEventListener('input', function () { var w = work(); if (w) w.text = this.value; updateCount(); save(); });
    $('titleInput').addEventListener('input', function () { var w = work(); if (w) w.title = this.value; updateTop(); save(); });
    $('btnAnalyze').addEventListener('click', function () { runAnalyze(true); });
    $('btnSample').addEventListener('click', loadSample);
    $('btnSample2').addEventListener('click', loadSample);
    $('fileInput').addEventListener('change', function () { if (this.files[0]) onSingleFile(this.files[0]); this.value = ''; });
    $('scriptList').addEventListener('click', onScriptClick);
    $('scriptList').addEventListener('change', onScriptChange);
    $('castList').addEventListener('input', onCastInput);
    $('castList').addEventListener('change', onCastChange);
    $('castList').addEventListener('click', onCastClick);
    $('voiceNote').addEventListener('click', function (e) { if (e.target.closest('#btnCopyAppUrl')) copyAppUrl(); });
    $('emoList').addEventListener('input', onEmoInput);
    $('emoList').addEventListener('click', onEmoClick);
    $('btnEmoReset').addEventListener('click', function () {
      var s = series(); s.emotions = defaultEmotions(); touch(); renderEmotion(); toast('이 시리즈의 감정 설정을 초기화했어요.');
    });
    [['paLine', 'linePause'], ['paSen', 'sentencePause'], ['paEll', 'ellipsisPause']].forEach(function (p) {
      $(p[0]).addEventListener('input', function () { state.settings[p[1]] = +this.value; $(p[0] + 'V').textContent = this.value + 'ms'; save(); });
    });
    $('pPlay').addEventListener('click', toggle);
    $('pStop').addEventListener('click', function () { stopAll(); });
    $('pPrev').addEventListener('click', function () { step(-1); });
    $('pNext').addEventListener('click', function () { step(1); });
    $('pSpeed').addEventListener('change', function () { state.settings.speed = +this.value; save(); toast('속도 ' + this.value + '× (다음 줄부터 적용)'); });
    if ($('chkBg')) {
      $('chkBg').checked = state.settings.bgKeep !== false;
      $('chkBg').addEventListener('change', function () {
        state.settings.bgKeep = this.checked; saveNow();
        if (this.checked) { if (player.state === 'playing') bgStart(); toast('백그라운드 재생 유지를 켰어요.'); }
        else { bgStop(); toast('백그라운드 재생 유지를 껐어요.'); }
        bgSync();
      });
    }
    setupMediaSession();
    $('chkContinue').addEventListener('change', function () {
      var s = series(); if (s) { s.continueNext = this.checked; touch(); }
    });
    onEpSelect('epSelect');
    onEpSelect('pEpSelect');
    $('btnNewSeries').addEventListener('click', function () {
      var title = (prompt('시리즈 이름', '새 시리즈') || '').trim();
      if (!title) return;
      stopAll();
      var s = newSeries(title, { kind: 'series' });
      state.series.push(s);
      state.currentSeriesId = s.id;
      state.currentEpisodeId = s.episodes[0].id;
      player.idx = 0; saveNow(); showTab('input');
    });
    $('btnNewWork').addEventListener('click', function () {
      stopAll();
      var s = newSeries('새 작품', { kind: 'oneshot' });
      state.series.push(s);
      state.currentSeriesId = s.id;
      state.currentEpisodeId = s.episodes[0].id;
      player.idx = 0; saveNow(); showTab('input');
    });
    $('btnExport').addEventListener('click', exportAll);
    $('importInput').addEventListener('change', function () { if (this.files[0]) importFile(this.files[0]); this.value = ''; });
    $('folderInput').addEventListener('change', function () { if (this.files && this.files.length) onFolderPicked(this.files); this.value = ''; });
    $('zipInput').addEventListener('change', function () { if (this.files[0]) onZipPicked(this.files[0]); this.value = ''; });
    $('bulkInput').addEventListener('change', function () { if (this.files && this.files.length) onBulkPicked(this.files); this.value = ''; });
    $('libList').addEventListener('click', onLibClick);
  }

  function applyAccepts() {
    var a = NV.formats.acceptAttr();
    ['fileInput', 'bulkInput'].forEach(function (id) { var el = $(id); if (el) el.setAttribute('accept', a); });
  }
  function setupFolderButton() {
    var ok = folderSupported();
    var lbl = $('lblFolder'), hint = $('folderUnsupported');
    if (lbl) lbl.hidden = !ok;
    if (hint) hint.hidden = ok;
  }

  function init() {
    load();
    backfillGenders(state);
    bind();
    applyAccepts();
    setupFolderButton();
    $('pSpeed').value = String(state.settings.speed);
    if (![].slice.call($('pSpeed').options).some(function (o) { return o.value === String(state.settings.speed); })) $('pSpeed').value = '1';
    var s = series(), w = work();
    if (s && w && w.id === s.lastEpisodeId && typeof s.lastPos === 'number') player.idx = s.lastPos;
    else player.idx = (w && w.pos) || 0;
    refreshVoices();
    engine.onVoicesChanged(refreshVoices);
    updateTop();
    showTab(w && w.lines.length ? 'script' : 'input');
    if ('serviceWorker' in navigator && location.protocol !== 'file:') {
      navigator.serviceWorker.register('sw.js').catch(function (e) { console.warn('SW 등록 실패', e); });
    }
    window.NV.appApi = { importSeries: importFolderOrFilesAsNewSeries, showProg: showProg, setProg: setProg, toast: toast, showTab: showTab };
    window.NV.debug = { state: state, player: player, engine: engine, series: series, work: work, openSeries: openSeries, migrateV1: migrateV1 };
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
