/* HWP 5.0 본문 추출 (지연 로드, 최선을 다함). OLE 복합 파일 + BodyText 레코드를 해석합니다. */
(function () {
  'use strict';
  var NV = (window.NV = window.NV || {});

  function u16(v, o) { return v[o] | (v[o + 1] << 8); }
  function u32(v, o) { return (v[o] | (v[o + 1] << 8) | (v[o + 2] << 16) | (v[o + 3] << 24)) >>> 0; }

  function readOLE(u8) {
    var SIG = [0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1];
    var i;
    for (i = 0; i < 8; i++) if (u8[i] !== SIG[i]) throw new Error('ole');
    var secSize = 1 << u16(u8, 0x1E);
    var miniSize = 1 << u16(u8, 0x20);
    var dirStart = u32(u8, 0x30);
    var miniCutoff = u32(u8, 0x38) || 4096;
    var miniFatStart = u32(u8, 0x3C);
    var difatStart = u32(u8, 0x44);
    function getSec(idx) {
      var off = (idx + 1) * secSize;
      if (off + secSize > u8.length) return new Uint8Array(secSize);
      return u8.subarray(off, off + secSize);
    }
    var difat = [];
    for (i = 0; i < 109; i++) difat.push(u32(u8, 0x4C + 4 * i));
    var d = difatStart, guard = 0;
    while (d < 0xFFFFFFFA && guard++ < 1024) {
      var s = getSec(d), nent = secSize / 4;
      for (i = 0; i < nent - 1; i++) difat.push(u32(s, i * 4));
      d = u32(s, (nent - 1) * 4);
    }
    var fat = [];
    for (i = 0; i < difat.length; i++) {
      if (difat[i] >= 0xFFFFFFFA) continue;
      var fs = getSec(difat[i]);
      for (var j = 0; j < secSize / 4; j++) fat.push(u32(fs, j * 4));
    }
    function chain(start) {
      var out = [], s = start, g = 0;
      while (s < 0xFFFFFFFA && g++ < 1e6) { out.push(s); s = fat[s]; if (s === undefined) break; }
      return out;
    }
    function readSectors(start) {
      var c = chain(start), parts = c.map(getSec);
      var len = 0; parts.forEach(function (p) { len += p.length; });
      var o = new Uint8Array(len), off = 0;
      parts.forEach(function (p) { o.set(p, off); off += p.length; });
      return o;
    }
    var dirData = readSectors(dirStart);
    var entries = [];
    for (i = 0; i + 128 <= dirData.length; i += 128) {
      var e = dirData.subarray(i, i + 128);
      var nameLen = u16(e, 0x40);
      var name = '';
      if (nameLen >= 2) name = new TextDecoder('utf-16le').decode(e.subarray(0, Math.min(64, nameLen - 2)));
      if (!name && e[0x42] === 0) break;
      entries.push({
        name: name, type: e[0x42],
        left: u32(e, 0x44), right: u32(e, 0x48), child: u32(e, 0x4C),
        start: u32(e, 0x74), size: u32(e, 0x78)
      });
    }
    var root = null;
    entries.forEach(function (e) { if (e.type === 5) root = e; });
    var miniContainer = (root && root.start < 0xFFFFFFFA && root.size) ? readSectors(root.start) : new Uint8Array(0);
    var miniFat = [];
    if (miniFatStart < 0xFFFFFFFA) {
      var mf = readSectors(miniFatStart);
      for (i = 0; i + 4 <= mf.length; i += 4) miniFat.push(u32(mf, i));
    }
    function readMini(start, size) {
      var out = new Uint8Array(size), off = 0, s = start, g = 0;
      while (s < 0xFFFFFFFA && off < size && g++ < 1e6) {
        var chunk = miniContainer.subarray(s * miniSize, s * miniSize + miniSize);
        var n = Math.min(miniSize, size - off, chunk.length);
        out.set(chunk.subarray(0, n), off); off += n; s = miniFat[s];
      }
      return out.subarray(0, size);
    }
    function readEntry(e) {
      if (!e || e.type !== 2) return null;
      if (e.size < miniCutoff) return readMini(e.start, e.size);
      return readSectors(e.start).subarray(0, e.size);
    }
    var map = {};
    function walk(idx, prefix) {
      if (idx === 0xFFFFFFFF || idx >= entries.length) return;
      var e = entries[idx];
      walk(e.left, prefix);
      var path = prefix ? prefix + '/' + e.name : e.name;
      if (e.type === 2) map[path] = e;
      if (e.type === 1 || e.type === 5) walk(e.child, e.type === 5 ? '' : path);
      walk(e.right, prefix);
    }
    if (root) walk(root.child, '');
    return {
      map: map,
      readPath: function (p) { return map[p] ? readEntry(map[p]) : null; },
      paths: function () { return Object.keys(map); }
    };
  }

  function maybeInflate(u8) {
    if (typeof fflate === 'undefined') return u8;
    var tries = [fflate.decompressSync, fflate.unzlibSync, fflate.inflateSync];
    for (var i = 0; i < tries.length; i++) {
      if (typeof tries[i] !== 'function') continue;
      try { return tries[i](u8); } catch (e) {}
    }
    return u8;
  }

  var HWPTAG_PARA_TEXT = 0x43;

  function extractSection(u8) {
    var paras = [], p = 0;
    while (p + 4 <= u8.length) {
      var h = u32(u8, p); p += 4;
      var tag = h & 0x3FF;
      var size = (h >> 20) & 0xFFF;
      if (size === 0xFFF) {
        if (p + 4 > u8.length) break;
        size = u32(u8, p); p += 4;
      }
      if (p + size > u8.length) break;
      var payload = u8.subarray(p, p + size); p += size;
      if (tag === HWPTAG_PARA_TEXT) paras.push(paraText(payload));
    }
    return paras.filter(function (s) { return s && s.length; }).join('\n');
  }

  function paraText(u8) {
    var out = '', i = 0, n = u8.length;
    while (i + 2 <= n) {
      var ch = u16(u8, i);
      if (ch >= 32) { out += String.fromCharCode(ch); i += 2; continue; }
      if (ch === 10 || ch === 13) { out += '\n'; i += 2; continue; }
      if (ch === 0 || (ch >= 24 && ch <= 31)) { i += 2; continue; }  /* 1 wchar 컨트롤 */
      if (ch === 9) out += ' ';
      i += 16;  /* 인라인/확장 컨트롤은 8 wchar */
    }
    return out.replace(/\u0000/g, '').trim();
  }

  /* 레코드 파싱이 실패하면 UTF-16LE 한글 조각을 모아 보는 최후의 수단 */
  function scanUtf16(u8) {
    var chunks = [], cur = '', i;
    for (i = 0; i + 2 <= u8.length; i += 2) {
      var ch = u16(u8, i);
      var ok = (ch >= 0x20 && ch <= 0x7E) || (ch >= 0xAC00 && ch <= 0xD7A3) || (ch >= 0x3131 && ch <= 0x318E)
        || ch === 0x0A || ch === 0x0D || (ch >= 0x2010 && ch <= 0x2027) || (ch >= 0x3000 && ch <= 0x303F)
        || (ch >= 0xFF01 && ch <= 0xFF5E) || '“”‘’…·—–「」『』'.indexOf(String.fromCharCode(ch)) >= 0;
      if (ok) {
        cur += ch === 0x0D || ch === 0x0A ? '\n' : String.fromCharCode(ch);
      } else if (cur.length >= 2) { chunks.push(cur); cur = ''; }
      else cur = '';
    }
    if (cur.length >= 2) chunks.push(cur);
    return chunks.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  NV._hwpToText = function (buf) {
    try {
      var u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
      var ole;
      try { ole = readOLE(u8); }
      catch (e) { throw NV.FormatError('hwp-fail'); }
      var header = ole.readPath('FileHeader');
      if (!header) throw NV.FormatError('hwp-fail');
      var sig = new TextDecoder('latin1').decode(header.subarray(0, 17));
      if (sig.indexOf('HWP Document File') !== 0) throw NV.FormatError('hwp-fail');
      var flags = header.length >= 40 ? u32(header, 36) : 0;
      if (flags & 2) throw NV.FormatError('hwp-password');
      var compressed = !!(flags & 1);
      var names = ole.paths().filter(function (p) { return /BodyText\/Section\d+$/i.test(p) || /^Section\d+$/i.test(p); });
      names.sort(function (a, b) {
        var na = +(a.match(/(\d+)$/) || [0, 0])[1];
        var nb = +(b.match(/(\d+)$/) || [0, 0])[1];
        return na - nb;
      });
      if (!names.length) throw NV.FormatError('hwp-fail');
      var texts = [];
      names.forEach(function (p) {
        var raw = ole.readPath(p);
        if (!raw || !raw.length) return;
        var data = compressed ? maybeInflate(raw) : raw;
        var t = extractSection(data);
        if (!t) t = scanUtf16(data);
        if (t) texts.push(t);
      });
      var out = texts.join('\n\n').replace(/\n{3,}/g, '\n\n').trim();
      if (!out) throw NV.FormatError('hwp-fail');
      return out;
    } catch (e) {
      if (e && e.name === 'FormatError') throw e;
      throw NV.FormatError('hwp-fail');
    }
  };
})();
