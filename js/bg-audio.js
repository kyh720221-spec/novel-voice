/* 백그라운드 재생 보조: 무음 <audio> 반복 재생으로 모바일 미디어 세션을 잡고,
 * 잠금 화면·알림창 조작(Media Session)을 연결합니다. 실제 소리는 나지 않습니다. */
(function () {
  'use strict';
  var NV = (window.NV = window.NV || {});
  var el = null, url = null, wanted = false, lastError = '', attempts = 0;

  // 1초짜리 8kHz 모노 16비트 PCM "완전 무음" WAV 를 직접 만듭니다.
  function silentWavBlob() {
    var rate = 8000, samples = rate, dataLen = samples * 2;
    var buf = new ArrayBuffer(44 + dataLen), v = new DataView(buf);
    function str(off, s) { for (var i = 0; i < s.length; i++) v.setUint8(off + i, s.charCodeAt(i)); }
    str(0, 'RIFF'); v.setUint32(4, 36 + dataLen, true); str(8, 'WAVE');
    str(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
    str(36, 'data'); v.setUint32(40, dataLen, true);
    // 샘플은 모두 0(무음) — ArrayBuffer 는 0으로 초기화됨
    return new Blob([buf], { type: 'audio/wav' });
  }

  function ensure() {
    if (el) return el;
    try {
      el = document.createElement('audio');
      el.id = 'bgKeepAlive';
      el.loop = true;
      el.preload = 'auto';
      el.setAttribute('playsinline', '');
      el.setAttribute('webkit-playsinline', '');
      el.muted = false;          // muted 면 모바일에서 오디오 세션을 잡지 못함
      el.volume = 0.01;          // 내용 자체가 무음이라 소리는 나지 않음
      el.setAttribute('aria-hidden', 'true');
      el.style.cssText = 'position:absolute;width:1px;height:1px;opacity:0;pointer-events:none;left:-9999px';
      try { url = URL.createObjectURL(silentWavBlob()); el.src = url; }
      catch (e) { el.src = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAgD4AAAB9AAACABAAZGF0YQAAAAA='; }
      el.addEventListener('pause', function () {
        // 시스템이 무음 재생을 멈췄다면(다른 앱 등) 우리가 계속 원하면 다시 시도
        if (wanted && attempts < 3) { attempts++; setTimeout(function () { if (wanted) tryPlay(); }, 400); }
      });
      el.addEventListener('playing', function () { attempts = 0; });
      document.body.appendChild(el);
    } catch (e) { el = null; }
    return el;
  }

  function tryPlay() {
    var a = ensure();
    if (!a) return;
    try {
      var p = a.play();
      if (p && p.catch) p.catch(function (err) { lastError = (err && err.name) || 'play-failed'; });
    } catch (err) { lastError = (err && err.name) || 'play-failed'; }
  }

  // 반드시 사용자 동작(버튼 누름) 안에서 동기로 호출해야 모바일에서 허용됩니다.
  function start() { wanted = true; attempts = 0; tryPlay(); }
  function stop() {
    wanted = false;
    if (!el) return;
    try { el.pause(); el.currentTime = 0; } catch (e) {}
  }
  function isPlaying() { return !!(el && !el.paused); }

  /* ---------- Media Session ---------- */
  var ms = navigator.mediaSession || null;
  function setMeta(m) {
    if (!ms || typeof window.MediaMetadata !== 'function') return;
    try {
      ms.metadata = new MediaMetadata({
        title: m.title || '소설 낭독',
        artist: m.artist || '',
        album: '소설 낭독',
        artwork: [
          { src: new URL('icons/icon-192.png', location.href).href, sizes: '192x192', type: 'image/png' },
          { src: new URL('icons/icon-512.png', location.href).href, sizes: '512x512', type: 'image/png' }
        ]
      });
    } catch (e) {}
  }
  function setState(s) { if (ms) { try { ms.playbackState = s; } catch (e) {} } }
  function clearMeta() {
    if (!ms) return;
    try { ms.metadata = null; } catch (e) {}
    setState('none');
  }
  function setHandlers(h) {
    if (!ms || !ms.setActionHandler) return;
    ['play', 'pause', 'stop', 'previoustrack', 'nexttrack', 'seekbackward', 'seekforward'].forEach(function (a) {
      try { ms.setActionHandler(a, h[a] ? function (d) { try { h[a](d); } catch (e) {} } : null); } catch (e) {}
    });
  }

  NV.bg = {
    start: start, stop: stop, isPlaying: isPlaying, element: function () { return el; },
    lastError: function () { return lastError; }, wanted: function () { return wanted; },
    setMeta: setMeta, setState: setState, clearMeta: clearMeta, setHandlers: setHandlers,
    supported: !!ms
  };
})();
