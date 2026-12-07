/* PDF 텍스트 추출 (지연 로드). pdf.js 를 이 파일과 같이 불러옵니다. */
(function () {
  'use strict';
  var NV = (window.NV = window.NV || {});

  var pdfReady = null;
  function ensurePdfJs() {
    if (window.pdfjsLib && window.pdfjsLib.getDocument) return Promise.resolve();
    if (pdfReady) return pdfReady;
    var base = 'js/vendor/pdfjs/';
    pdfReady = NV.loadScript(base + 'pdf.min.js').then(function () {
      if (!window.pdfjsLib) throw new Error('pdf.js 를 불러오지 못했어요.');
      pdfjsLib.GlobalWorkerOptions.workerSrc = base + 'pdf.worker.min.js';
    });
    return pdfReady;
  }

  function normalizeHeader(t) { return String(t || '').replace(/\s+/g, '').replace(/\d+/g, '#'); }
  function isPageNum(t) {
    t = String(t || '').trim();
    return /^\s*[-–.]?\s*\d{1,4}\s*[-–.]?\s*$/.test(t)
      || /^\s*\d+\s*\/\s*\d+\s*$/.test(t)
      || /^\s*(page|페이지|쪽)\s*\.?\s*\d+(\s*\/\s*\d+)?\s*$/i.test(t)
      || /^\s*-\s*\d+\s*-\s*$/.test(t);
  }

  function itemsToLines(items, viewport) {
    var rows = [];
    (items || []).forEach(function (it) {
      if (!it || it.str == null || (it.str === '')) return;
      var tr = it.transform || [1, 0, 0, 1, 0, 0];
      var x = tr[4], y = tr[5];
      var h = it.height || Math.abs(tr[3]) || 10;
      var line = null, i;
      for (i = 0; i < rows.length; i++) {
        if (Math.abs(rows[i].y - y) < Math.min(h, rows[i].h) * 0.55) { line = rows[i]; break; }
      }
      if (!line) { line = { y: y, h: h, items: [] }; rows.push(line); }
      line.items.push({ x: x, str: it.str, w: it.width || 0 });
    });
    rows.sort(function (a, b) { return b.y - a.y; });
    return rows.map(function (r) {
      r.items.sort(function (a, b) { return a.x - b.x; });
      var s = '', prev = null;
      r.items.forEach(function (it) {
        if (prev && it.x > prev.x + prev.w + 1.5) s += ' ';
        s += it.str;
        prev = it;
      });
      return { y: r.y, text: s.replace(/[ \t]+/g, ' ').trim() };
    }).filter(function (l) { return l.text; });
  }

  function dropRepeats(pages) {
    if (pages.length < 2) {
      pages.forEach(function (p) { p.lines = p.lines.filter(function (l) { return !isPageNum(l.text); }); });
      return pages;
    }
    var top = {}, bot = {}, n = pages.length;
    pages.forEach(function (p) {
      var h = p.height || 800, ls = p.lines;
      ls.slice(0, 2).forEach(function (l) {
        if (l.y > h * 0.80) { var k = normalizeHeader(l.text); top[k] = (top[k] || 0) + 1; }
      });
      ls.slice(-2).forEach(function (l) {
        if (l.y < h * 0.20) { var k = normalizeHeader(l.text); bot[k] = (bot[k] || 0) + 1; }
      });
    });
    var drop = {};
    function mark(map) {
      Object.keys(map).forEach(function (k) { if (map[k] >= Math.max(2, Math.ceil(n * 0.5))) drop[k] = 1; });
    }
    mark(top); mark(bot);
    pages.forEach(function (p) {
      p.lines = p.lines.filter(function (l) {
        return !isPageNum(l.text) && !drop[normalizeHeader(l.text)];
      });
    });
    return pages;
  }

  function joinLines(lines) {
    var paras = [], cur = '';
    lines.forEach(function (l) {
      var t = (l.text || l).trim();
      if (!t) { if (cur) { paras.push(cur); cur = ''; } return; }
      if (!cur) { cur = t; return; }
      if (/[.!?…。！？」』”")\]]$/.test(cur) || /^["“「『(]/.test(t) || (/^「/.test(t))) {
        paras.push(cur); cur = t;
      } else if (/[가-힣]$/.test(cur) && /^[가-힣“「『]/.test(t)) {
        cur += t;
      } else {
        cur += ' ' + t;
      }
    });
    if (cur) paras.push(cur);
    return paras.join('\n');
  }

  NV._pdfToText = function (buf) {
    return ensurePdfJs().then(function () {
      var data = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
      return pdfjsLib.getDocument({ data: data, useSystemFonts: true, isEvalSupported: false, disableAutoFetch: true }).promise;
    }).then(function (doc) {
      var i = 1, pages = [], n = doc.numPages;
      function next() {
        if (i > n) return Promise.resolve(pages);
        return doc.getPage(i).then(function (page) {
          return page.getTextContent().then(function (tc) {
            var vp = page.getViewport({ scale: 1 });
            pages.push({ lines: itemsToLines(tc.items, vp), height: vp.height });
            i++;
            return next();
          });
        });
      }
      return next().then(function () {
        try { doc.destroy(); } catch (e) {}
        var has = pages.some(function (p) {
          return p.lines.some(function (l) { return /[가-힣A-Za-z]/.test(l.text); });
        });
        if (!has) throw NV.FormatError('scanned-pdf');
        dropRepeats(pages);
        return pages.map(function (p) { return joinLines(p.lines); }).filter(Boolean).join('\n\n').trim();
      });
    });
  };
})();
