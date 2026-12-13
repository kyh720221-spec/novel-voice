/* 음성 엔진 인터페이스 + 무료 Web Speech 엔진 + 문장 분할 유틸
 *
 * 엔진 인터페이스 (유료 AI 음성 엔진을 나중에 같은 모양으로 추가할 수 있게 했습니다)
 *   engine.id / engine.label
 *   engine.available                 → boolean
 *   engine.getVoices()               → [{voiceURI, name, lang, localService, ...}]
 *   engine.speak(text, {voice, pitch, rate, volume}) → Promise<{ended|interrupted|timeout:true}>
 *   engine.stop() / engine.pause() / engine.resume()
 *   engine.onVoicesChanged(cb)
 * 새 엔진은 NV.engines.register(engine) 으로 등록하고 NV.engines.use(id) 로 선택합니다.
 */
(function () {
  'use strict';
  var NV = (window.NV = window.NV || {});

  function WebSpeechEngine() {
    this.id = 'webspeech';
    this.label = '기기 기본 음성 (무료)';
    this.synth = window.speechSynthesis || null;
    this.paused = false;
    this._cur = null;
    this._cbs = [];
    var self = this;
    if (this.synth) {
      var fire = function () { self._cbs.forEach(function (cb) { try { cb(); } catch (e) {} }); };
      if (this.synth.addEventListener) this.synth.addEventListener('voiceschanged', fire);
      else this.synth.onvoiceschanged = fire;
      // 일부 브라우저(안드로이드 Chrome 등)는 처음에 목록이 비어 있으므로 잠시 다시 확인
      var tries = 0;
      var iv = setInterval(function () {
        tries++;
        if ((self.synth.getVoices() || []).length || tries > 12) { clearInterval(iv); fire(); }
      }, 400);
    }
  }
  Object.defineProperty(WebSpeechEngine.prototype, 'available', {
    get: function () { return !!(this.synth && window.SpeechSynthesisUtterance); }
  });
  WebSpeechEngine.prototype.getVoices = function () {
    if (!this.synth) return [];
    try { return Array.prototype.slice.call(this.synth.getVoices() || []); } catch (e) { return []; }
  };
  WebSpeechEngine.prototype.onVoicesChanged = function (cb) { this._cbs.push(cb); };
  WebSpeechEngine.prototype.speak = function (text, o) {
    var self = this;
    o = o || {};
    return new Promise(function (resolve, reject) {
      if (!self.available) { reject(new Error('unsupported')); return; }
      var u = new SpeechSynthesisUtterance(text);
      if (o.voice) { u.voice = o.voice; u.lang = o.voice.lang || 'ko-KR'; } else { u.lang = 'ko-KR'; }
      u.pitch = clamp(o.pitch == null ? 1 : o.pitch, 0, 2);
      u.rate = clamp(o.rate == null ? 1 : o.rate, 0.1, 4);
      u.volume = clamp(o.volume == null ? 1 : o.volume, 0, 1);
      var done = false, timer = null, startedAt = Date.now(), pausedMs = 0, pauseAt = 0, extensions = 0;
      var limit = Math.max(3000, (text.length * 380) / Math.max(u.rate, 0.3) + 4000);
      function arm(ms) {
        clearTimeout(timer);
        timer = setTimeout(check, ms == null ? limit : ms);
      }
      function check() {
        if (done) return;
        if (self.paused) { pauseAt = pauseAt || Date.now(); arm(1000); return; }   // 일시정지 중에는 기다림
        if (pauseAt) { pausedMs += Date.now() - pauseAt; pauseAt = 0; }
        // 백그라운드에서 타이머가 늦춰지거나 일찍 불려도 '실제 흐른 시간'으로 판단
        var elapsed = Date.now() - startedAt - pausedMs;
        if (elapsed < limit) { arm(limit - elapsed); return; }
        var speaking = false;
        try { speaking = !!(self.synth.speaking && !self.synth.paused); } catch (e) {}
        if (speaking && extensions < 6) { extensions++; arm(Math.max(2000, limit / 2)); return; }  // 아직 읽는 중이면 조금 더 기다림
        try { self.synth.cancel(); } catch (e) {}
        finish({ timeout: true });                 // onend 가 오지 않는 브라우저 버그 대비
      }
      function finish(r, err) {
        if (done) return;
        done = true; clearTimeout(timer);
        if (self._cur === u) self._cur = null;
        err ? reject(err) : resolve(r);
      }
      u.onend = function () { finish({ ended: true }); };
      u.onerror = function (e) {
        var code = e && e.error;
        if (code === 'interrupted' || code === 'canceled') finish({ interrupted: true });
        else finish(null, new Error(code || 'speech-error'));
      };
      self._cur = u;   // 가비지 컬렉션으로 onend 가 사라지는 Chrome 버그 방지
      arm();
      try { self.synth.speak(u); } catch (e) { finish(null, e); }
    });
  };
  WebSpeechEngine.prototype.stop = function () {
    if (!this.synth) return;
    try { this.synth.cancel(); if (this.paused) this.synth.resume(); } catch (e) {}
    this.paused = false;
  };
  WebSpeechEngine.prototype.pause = function () { if (this.synth) { this.paused = true; try { this.synth.pause(); } catch (e) {} } };
  // 백그라운드에서 브라우저가 음성을 멈춰 버렸는지 확인할 때 사용
  WebSpeechEngine.prototype.isPaused = function () { return this.paused; };
  WebSpeechEngine.prototype.isSpeaking = function () { try { return !!(this.synth && (this.synth.speaking || this.synth.pending)); } catch (e) { return false; } };
  WebSpeechEngine.prototype.resume = function () { if (this.synth) { this.paused = false; try { this.synth.resume(); } catch (e) {} } };

  /* 개발/테스트용 가짜 엔진 (주소 뒤에 ?mock=1). 실제 소리는 나지 않습니다. */
  function MockEngine() {
    this.id = 'mock'; this.label = '테스트 엔진'; this.available = true; this.log = [];
    this._t = null; this._res = null; this.paused = false;
  }
  MockEngine.prototype.getVoices = function () {
    var femaleOnly = /[?&]mock=femaleonly/.test(location.search || '');
    if (femaleOnly) {
      return [
        { voiceURI: 'mock-ko-google', name: 'Google 한국어', lang: 'ko-KR', localService: false },
        { voiceURI: 'mock-ko-heami', name: 'Microsoft Heami - Korean (Korea)', lang: 'ko-KR', localService: true }
      ];
    }
    return [
      { voiceURI: 'mock-ko-google', name: 'Google 한국어', lang: 'ko-KR', localService: false },
      { voiceURI: 'mock-ko-sunhi', name: 'Microsoft SunHi Online (Natural) - Korean (Korea)', lang: 'ko-KR', localService: false },
      { voiceURI: 'mock-ko-injoon', name: 'Microsoft InJoon Online (Natural) - Korean (Korea)', lang: 'ko-KR', localService: false },
      { voiceURI: 'mock-ko-hyunsu', name: 'Microsoft Hyunsu Online (Natural) - Korean (Korea)', lang: 'ko-KR', localService: false },
      { voiceURI: 'mock-ko-seohyeon', name: 'Microsoft SeoHyeon Online (Natural) - Korean (Korea)', lang: 'ko-KR', localService: false },
      { voiceURI: 'mock-en', name: 'Microsoft Aria Online (Natural) - English (United States)', lang: 'en-US', localService: false }
    ];
  };
  MockEngine.prototype.onVoicesChanged = function () {};
  MockEngine.prototype.speak = function (text, o) {
    var self = this;
    this.log.push({ text: text, voice: o.voice && o.voice.voiceURI, pitch: o.pitch, rate: o.rate, volume: o.volume });
    return new Promise(function (res) {
      self._res = res;
      self._t = setTimeout(function () { self._res = null; res({ ended: true }); }, 60);
    });
  };
  MockEngine.prototype.stop = function () { clearTimeout(this._t); if (this._res) { this._res({ interrupted: true }); this._res = null; } };
  MockEngine.prototype.pause = function () { this.paused = true; };
  MockEngine.prototype.resume = function () { this.paused = false; };

  var registry = {}, current = null;
  NV.engines = {
    register: function (e) { registry[e.id] = e; if (!current) current = e; },
    use: function (id) { if (registry[id]) current = registry[id]; return current; },
    get current() { return current; },
    list: function () { return Object.keys(registry).map(function (k) { return registry[k]; }); }
  };
  var q = (location.search || '');
  if (/[?&]mock=(1|femaleonly)/.test(q)) { NV.engines.register(new MockEngine()); }
  NV.engines.register(new WebSpeechEngine());

  /* ---------- 문장 분할 (Chrome 의 긴 문장 끊김 방지) ---------- */
  function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }

  function chunkText(text, cfg) {
    cfg = cfg || {};
    var ell = cfg.ellipsisPause == null ? 500 : cfg.ellipsisPause;
    var sen = cfg.sentencePause == null ? 150 : cfg.sentencePause;
    var maxLen = cfg.maxLen || 140;
    var parts = [];
    // 문장 단위 (말줄임표는 별도로 쉬어 줌)
    var re = /[^.!?…。！？]+(?:(?:\.{2,}|…+|[.!?。！？]+)["”」』’']*)?|(?:\.{2,}|…+|[.!?。！？]+)/g;
    var m, s;
    while ((m = re.exec(text))) {
      s = m[0].trim();
      if (!s) continue;
      if (/^[.!?…。！？\s"”」』’']+$/.test(s)) {            // 문장부호만 있는 조각은 앞 조각에 붙임
        if (parts.length) { parts[parts.length - 1].text += s; if (/…|\.{2,}/.test(s)) parts[parts.length - 1].pause = ell; }
        continue;
      }
      var pause = /(…|\.{2,})["”」』’']*$/.test(s) ? ell : /[.!?。！？]["”」』’']*$/.test(s) ? sen : 60;
      parts.push({ text: s, pause: pause });
    }
    // 너무 짧은 조각은 다음 조각과 합침 (음성 합성기가 어색해지는 것 방지)
    var merged = [];
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i];
      if (p.text.length < 4 && i < parts.length - 1 && p.pause < ell) { parts[i + 1].text = p.text + ' ' + parts[i + 1].text; continue; }
      merged.push(p);
    }
    // 긴 조각은 쉼표/공백에서 나눔
    var out = [];
    merged.forEach(function (p) {
      if (p.text.length <= maxLen) { out.push(p); return; }
      var rest = p.text;
      while (rest.length > maxLen) {
        var cut = -1, win = rest.slice(0, maxLen);
        var cm = Math.max(win.lastIndexOf(','), win.lastIndexOf('，'), win.lastIndexOf('、'));
        cut = cm > 30 ? cm + 1 : win.lastIndexOf(' ');
        if (cut < 20) cut = maxLen;
        out.push({ text: rest.slice(0, cut).trim(), pause: 80 });
        rest = rest.slice(cut).trim();
      }
      if (rest) out.push({ text: rest, pause: p.pause });
    });
    if (!out.length && text.trim()) out.push({ text: text.trim(), pause: sen });
    return out;
  }
  NV.chunkText = chunkText;
  NV.clamp = clamp;
})();
