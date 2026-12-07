/* 파일 형식 읽기 레지스트리.
 * 확장자마다 바이트를 평범한 본문 문자열로 바꿉니다.
 * 새 형식을 넣으려면 이 파일(또는 지연 로드 파일)에서 NV.formats.register(...) 하면 됩니다.
 */
(function () {
  'use strict';
  var NV = (window.NV = window.NV || {});
  var readers = {};
  var loaded = {};

  function extOf(name) {
    var base = String(name || '').split(/[/\\]/).pop() || '';
    var i = base.lastIndexOf('.');
    return i >= 0 ? base.slice(i + 1).toLowerCase() : '';
  }

  function decodeBytes(buf) {
    var u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    if (u8.length >= 2 && u8[0] === 0xFF && u8[1] === 0xFE) return new TextDecoder('utf-16le').decode(u8);
    if (u8.length >= 2 && u8[0] === 0xFE && u8[1] === 0xFF) return new TextDecoder('utf-16be').decode(u8);
    if (u8.length >= 3 && u8[0] === 0xEF && u8[1] === 0xBB && u8[2] === 0xBF) {
      try { return new TextDecoder('utf-8', { fatal: true }).decode(u8); } catch (e) {}
    }
    try { return new TextDecoder('utf-8', { fatal: true }).decode(u8); }
    catch (e) {
      try { return new TextDecoder('euc-kr').decode(u8); }
      catch (e2) {
        try { return new TextDecoder('windows-949').decode(u8); }
        catch (e3) { return new TextDecoder('utf-8').decode(u8); }
      }
    }
  }

  function FormatError(code, message) {
    var e = new Error(message || NV.formatMessage(code));
    e.code = code;
    e.name = 'FormatError';
    return e;
  }

  var MESSAGES = {
    'scanned-pdf': '이 PDF는 그림만 있고 글자를 찾을 수 없어요. 글자가 선택되는 PDF이거나 TXT·HWPX로 저장해 주세요. (지금은 그림 속 글자를 읽지 않아요.)',
    'hwp-fail': '이 HWP 파일의 본문을 읽지 못했어요. 한글에서 HWPX나 TXT로 저장해 주시면 넣을 수 있어요.',
    'hwp-password': '암호가 걸린 HWP 파일은 열 수 없어요. 암호를 해제한 뒤, 또는 HWPX/TXT로 저장해 주세요.',
    'empty': '파일에서 글자를 찾지 못했어요.',
    'zip-형식': '압축 파일을 열지 못했어요. 파일이 손상되지 않았는지 확인해 주세요.',
    'unsupported': '이 파일 형식은 아직 읽지 않아요.'
  };

  function loadScript(src) {
    if (loaded[src]) return loaded[src];
    loaded[src] = new Promise(function (res, rej) {
      var s = document.createElement('script');
      s.src = src;
      s.async = true;
      s.onload = function () { res(); };
      s.onerror = function () { loaded[src] = null; rej(new Error('스크립트를 불러오지 못했어요: ' + src)); };
      document.head.appendChild(s);
    });
    return loaded[src];
  }

  function xmlParse(str) {
    return new DOMParser().parseFromString(str, 'application/xml');
  }
  function localAll(el, name) {
    if (!el) return [];
    return [].slice.call(el.getElementsByTagNameNS('*', name));
  }
  function zipMap(buf) {
    var list = NV.readZip(buf), map = {}, i;
    for (i = 0; i < list.length; i++) {
      if (list[i].dir) continue;
      map[list[i].name.replace(/^\/+/, '')] = list[i];
    }
    return map;
  }
  function zipFind(map, re) {
    var k, out = [];
    for (k in map) if (Object.prototype.hasOwnProperty.call(map, k) && re.test(k)) out.push(map[k]);
    return out;
  }

  function htmlToText(html) {
    html = String(html || '');
    html = html.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<style[\s\S]*?<\/style>/gi, '');
    html = html.replace(/<!--[\s\S]*?-->/g, '');
    html = html.replace(/<(br|p|div|tr|h[1-6]|li|blockquote|section|article|header|footer)(\s[^>]*)?\/?>/gi, '\n');
    html = html.replace(/<\/(p|div|h[1-6]|tr|li|blockquote|section|article|table)>/gi, '\n');
    html = html.replace(/<[^>]+>/g, '');
    var ta = document.createElement('textarea');
    ta.innerHTML = html;
    var s = ta.value || '';
    return s.replace(/\u00a0/g, ' ').replace(/[ \t]+\n/g, '\n').replace(/[ \t]{2,}/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  }

  function stripMarkdown(s) {
    s = String(s || '').replace(/\r\n?/g, '\n');
    s = s.replace(/```[\s\S]*?```/g, function (b) { return b.replace(/```\w*\n?|\n?```/g, ''); });
    s = s.replace(/^\s{0,3}#{1,6}\s+/gm, '');
    s = s.replace(/^\s{0,3}>\s?/gm, '');
    s = s.replace(/!\[[^\]]*]\([^)]+\)/g, '');
    s = s.replace(/\[([^\]]+)]\([^)]+\)/g, '$1');
    s = s.replace(/[*_]{1,3}([^*_\n]+)[*_]{1,3}/g, '$1');
    s = s.replace(/`([^`]+)`/g, '$1');
    s = s.replace(/^\s{0,3}[-*+]\s+/gm, '');
    s = s.replace(/^\s{0,3}\d+\.\s+/gm, '');
    s = s.replace(/^\s{0,3}[-*]{3,}\s*$/gm, '');
    return s.replace(/\n{3,}/g, '\n\n').trim();
  }

  function rtfToText(buf) {
    var u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    var s = new TextDecoder('latin1').decode(u8);
    var IGN = { fonttbl: 1, colortbl: 1, stylesheet: 1, info: 1, pict: 1, object: 1, header: 1, footer: 1, themedata: 1, colorschememapping: 1, datastore: 1, latentstyles: 1, listtable: 1, listoverridetable: 1, rsidtbl: 1, generator: 1 };
    var out = '', i = 0, n = s.length;
    var stack = [], skip = false, uc = 1, bytes = [];
    function flushBytes() {
      if (!bytes.length) return;
      var t;
      try { t = new TextDecoder('euc-kr').decode(new Uint8Array(bytes)); } catch (e) { t = String.fromCharCode.apply(null, bytes); }
      if (!skip) out += t;
      bytes = [];
    }
    function isLetter(c) { return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z'); }
    while (i < n) {
      var c = s.charAt(i);
      if (c === '{') { flushBytes(); stack.push({ skip: skip, uc: uc }); i++; continue; }
      if (c === '}') { flushBytes(); var top = stack.pop(); if (top) { skip = top.skip; uc = top.uc; } i++; continue; }
      if (c === '\\') {
        var nx = s.charAt(i + 1);
        if (nx === '\\' || nx === '{' || nx === '}') { flushBytes(); if (!skip) out += nx; i += 2; continue; }
        if (nx === "'") {
          var hx = s.substr(i + 2, 2);
          if (/^[0-9a-fA-F]{2}$/.test(hx)) bytes.push(parseInt(hx, 16));
          i += 4; continue;
        }
        if (nx === '*') { skip = true; i += 2; continue; }
        if (nx === '~') { flushBytes(); if (!skip) out += ' '; i += 2; continue; }
        if (nx === '-' || nx === '_') { i += 2; continue; }
        flushBytes();
        i++;
        var word = '';
        while (i < n && isLetter(s.charAt(i))) { word += s.charAt(i); i++; }
        var neg = '', num = '';
        if (s.charAt(i) === '-') { neg = '-'; i++; }
        while (i < n && s.charAt(i) >= '0' && s.charAt(i) <= '9') { num += s.charAt(i); i++; }
        if (s.charAt(i) === ' ') i++;
        if (!word) { continue; }
        if (IGN[word]) { skip = true; continue; }
        if (word === 'uc' && num) { uc = parseInt(num, 10); continue; }
        if (word === 'bin' && num) { i += parseInt(num, 10) || 0; continue; }
        if (word === 'u' && num) {
          var cp = parseInt(neg + num, 10); if (cp < 0) cp += 65536;
          if (!skip) out += String.fromCharCode(cp);
          var k = uc;
          while (k > 0 && i < n) {   /* 대체 문자 건너뜀 */
            if (s.charAt(i) === '\\' && s.charAt(i + 1) === "'") i += 4;
            else if (s.charAt(i) !== '\\' && s.charAt(i) !== '{' && s.charAt(i) !== '}') i++;
            else break;
            k--;
          }
          continue;
        }
        if (!skip && (word === 'par' || word === 'line' || word === 'sect' || word === 'page')) out += '\n';
        else if (!skip && word === 'tab') out += ' ';
        continue;
      }
      if (c === '\r' || c === '\n') { i++; continue; }
      flushBytes();
      if (!skip) out += c;
      i++;
    }
    flushBytes();
    return out.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  function docxToText(buf) {
    var map = zipMap(buf);
    var doc = map['word/document.xml'];
    if (!doc || !doc.data) throw FormatError('empty', 'DOCX 본문(word/document.xml)을 찾지 못했어요.');
    var xml = xmlParse(decodeBytes(doc.data));
    var paras = localAll(xml, 'p');
    var lines = [];
    paras.forEach(function (p) {
      var texts = localAll(p, 't').map(function (t) { return t.textContent || ''; }).join('');
      var hasBr = localAll(p, 'br').length || localAll(p, 'cr').length;
      if (texts || hasBr) lines.push(texts);
      else if (lines.length && lines[lines.length - 1] !== '') lines.push('');
    });
    return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  function hwpxToText(buf) {
    var map = zipMap(buf);
    var sections = zipFind(map, /(?:^|\/)Contents\/section\d+\.xml$/i);
    if (!sections.length) sections = zipFind(map, /(?:^|\/)section\d+\.xml$/i);
    sections.sort(function (a, b) {
      var na = +(a.name.match(/section(\d+)/i) || [0, 0])[1];
      var nb = +(b.name.match(/section(\d+)/i) || [0, 0])[1];
      return na - nb;
    });
    if (!sections.length) throw FormatError('empty', 'HWPX 본문(section XML)을 찾지 못했어요. 한글에서 다시 저장해 주세요.');
    var out = [];
    sections.forEach(function (sec) {
      var xml = xmlParse(decodeBytes(sec.data));
      var ps = localAll(xml, 'p');
      if (ps.length) {
        ps.forEach(function (p) {
          var t = localAll(p, 't').map(function (n) { return n.textContent || ''; }).join('');
          out.push(t);
        });
      } else {
        var t = localAll(xml, 't').map(function (n) { return n.textContent || ''; }).join('');
        if (t) out.push(t);
      }
    });
    return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  function epubToText(buf) {
    var map = zipMap(buf);
    var container = map['META-INF/container.xml'];
    if (!container) throw FormatError('empty', 'EPUB 구성 파일(container.xml)을 찾지 못했어요.');
    var cxml = xmlParse(decodeBytes(container.data));
    var roots = localAll(cxml, 'rootfile');
    var opfPath = (roots[0] && (roots[0].getAttribute('full-path') || roots[0].getAttribute('fullpath'))) || '';
    if (!opfPath || !map[opfPath]) {
      var alt = zipFind(map, /\.opf$/i)[0];
      if (!alt) throw FormatError('empty', 'EPUB 목차(OPF)를 찾지 못했어요.');
      opfPath = alt.name;
    }
    var opf = xmlParse(decodeBytes(map[opfPath].data));
    var base = opfPath.replace(/[^/]+$/, '');
    var byId = {};
    localAll(opf, 'item').forEach(function (it) {
      byId[it.getAttribute('id')] = it.getAttribute('href') || '';
    });
    var spine = localAll(opf, 'itemref');
    var chunks = [];
    function resolve(href) {
      if (!href) return '';
      var p = base + href.replace(/\\/g, '/');
      p = p.replace(/\/?\.\//g, '/').replace(/[^/]+\/\.\.\//g, '');
      return p.replace(/^\/+/, '');
    }
    if (spine.length) {
      spine.forEach(function (ref) {
        var href = byId[ref.getAttribute('idref')];
        var path = resolve(href);
        var f = map[path] || map[decodeURIComponent(path)];
        if (!f || !f.data) return;
        if (!/\.(x?html?|xml)$/i.test(path)) return;
        var t = htmlToText(decodeBytes(f.data));
        if (t) chunks.push(t);
      });
    } else {
      zipFind(map, /\.(x?html?)$/i).forEach(function (f) {
        var t = htmlToText(decodeBytes(f.data));
        if (t) chunks.push(t);
      });
    }
    return chunks.join('\n\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  NV.decodeBytes = decodeBytes;
  NV.fileExt = extOf;
  NV.htmlToText = htmlToText;
  NV.stripMarkdown = stripMarkdown;
  NV.loadScript = loadScript;
  NV.FormatError = FormatError;
  NV.formatMessage = function (code, fallback) { return MESSAGES[code] || fallback || MESSAGES.unsupported; };

  NV.formats = {
    register: function (ext, reader) {
      ext = String(ext || '').replace(/^\./, '').toLowerCase();
      readers[ext] = reader;
    },
    get: function (ext) { return readers[String(ext || '').replace(/^\./, '').toLowerCase()]; },
    list: function () { return Object.keys(readers); },
    hasName: function (name) { return !!readers[extOf(name)]; },
    labels: function () {
      var seen = {}, out = [];
      Object.keys(readers).forEach(function (ext) {
        var l = readers[ext].label || ext.toUpperCase();
        if (!seen[l]) { seen[l] = 1; out.push(l); }
      });
      return out;
    },
    acceptAttr: function () {
      var parts = [];
      Object.keys(readers).forEach(function (ext) {
        parts.push('.' + ext);
        if (readers[ext].mime) parts.push(readers[ext].mime);
      });
      return parts.join(',');
    },
    read: function (name, buf) {
      var r = readers[extOf(name)];
      if (!r) return Promise.resolve(null);
      try {
        return Promise.resolve(r.read(buf, name)).then(function (text) {
          if (text == null) return null;
          return String(text);
        });
      } catch (e) {
        return Promise.reject(e);
      }
    }
  };

  NV.formats.register('txt', { label: 'TXT', mime: 'text/plain', read: function (buf) { return decodeBytes(buf); } });
  NV.formats.register('md', { label: 'Markdown', mime: 'text/markdown', read: function (buf) { return stripMarkdown(decodeBytes(buf)); } });
  NV.formats.register('html', { label: 'HTML', mime: 'text/html', read: function (buf) { return htmlToText(decodeBytes(buf)); } });
  NV.formats.register('htm', { label: 'HTML', mime: 'text/html', read: function (buf) { return htmlToText(decodeBytes(buf)); } });
  NV.formats.register('rtf', { label: 'RTF', mime: 'application/rtf', read: function (buf) { return rtfToText(buf); } });
  NV.formats.register('docx', { label: 'DOCX', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', read: function (buf) { return docxToText(buf); } });
  NV.formats.register('hwpx', { label: 'HWPX', mime: 'application/hwp+zip', read: function (buf) { return hwpxToText(buf); } });
  NV.formats.register('epub', { label: 'EPUB', mime: 'application/epub+zip', read: function (buf) { return epubToText(buf); } });
  NV.formats.register('pdf', {
    label: 'PDF', mime: 'application/pdf',
    read: function (buf) {
      return loadScript('js/readers-pdf.js').then(function () { return NV._pdfToText(buf); });
    }
  });
  NV.formats.register('hwp', {
    label: 'HWP', mime: 'application/x-hwp',
    read: function (buf) {
      return loadScript('js/readers-hwp.js').then(function () { return NV._hwpToText(buf); });
    }
  });
})();
