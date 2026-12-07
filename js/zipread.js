/* ZIP 풀기 (오프라인). fflate.inflateSync 를 쓰고, 파일 이름은 UTF-8 또는 CP949/EUC-KR 로 해석합니다. */
(function () {
  'use strict';
  var NV = (window.NV = window.NV || {});

  function u16(v, o) { return v[o] | (v[o + 1] << 8); }
  function u32(v, o) { return (v[o] | (v[o + 1] << 8) | (v[o + 2] << 16) | (v[o + 3] << 24)) >>> 0; }

  function findEOCD(u8) {
    var min = Math.max(0, u8.length - 22 - 65535);
    for (var i = u8.length - 22; i >= min; i--) if (u32(u8, i) === 0x06054b50) return i;
    return -1;
  }

  function decodeName(bytes, utf8flag) {
    if (utf8flag) {
      try { return new TextDecoder('utf-8').decode(bytes); } catch (e) {}
    }
    try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
    catch (e1) {
      try { return new TextDecoder('euc-kr').decode(bytes); }
      catch (e2) {
        try { return new TextDecoder('windows-949').decode(bytes); }
        catch (e3) { return new TextDecoder('utf-8').decode(bytes); }
      }
    }
  }

  function inflateRaw(src) {
    if (typeof fflate === 'undefined' || !fflate.inflateSync) throw new Error('zip-inflate-없음');
    return fflate.inflateSync(src);
  }

  /* arrayBuffer → [{name, data:Uint8Array, dir:boolean}] */
  NV.readZip = function (arrayBuffer) {
    var u8 = arrayBuffer instanceof Uint8Array ? arrayBuffer : new Uint8Array(arrayBuffer);
    var eocd = findEOCD(u8);
    if (eocd < 0) throw new Error('zip-형식');
    var n = u16(u8, eocd + 8);
    var cdOff = u32(u8, eocd + 16);
    var cdSize = u32(u8, eocd + 12);
    if (n === 0xffff || cdOff === 0xffffffff) throw new Error('zip64-미지원');
    var out = [], p = cdOff, end = cdOff + cdSize;
    for (var i = 0; i < n && p + 46 <= u8.length; i++) {
      if (u32(u8, p) !== 0x02014b50) throw new Error('zip-목록');
      var flag = u16(u8, p + 8);
      var method = u16(u8, p + 10);
      var comp = u32(u8, p + 20);
      var fnlen = u16(u8, p + 28);
      var exlen = u16(u8, p + 30);
      var clen = u16(u8, p + 32);
      var local = u32(u8, p + 42);
      var nameBytes = u8.subarray(p + 46, p + 46 + fnlen);
      var name = decodeName(nameBytes, !!(flag & 0x800));
      p += 46 + fnlen + exlen + clen;
      if (p > end + 4) break;
      var isDir = /[/\\]$/.test(name);
      if (isDir) { out.push({ name: name.replace(/\\/g, '/'), data: null, dir: true }); continue; }
      if (u32(u8, local) !== 0x04034b50) throw new Error('zip-항목');
      var lfn = u16(u8, local + 26), lex = u16(u8, local + 28);
      var data = u8.subarray(local + 30 + lfn + lex, local + 30 + lfn + lex + comp);
      var raw;
      if (method === 0) raw = data;
      else if (method === 8) raw = inflateRaw(data);
      else { out.push({ name: name.replace(/\\/g, '/'), data: null, dir: false, skip: 'compression' }); continue; }
      out.push({ name: name.replace(/\\/g, '/'), data: raw, dir: false });
    }
    return out;
  };
})();
