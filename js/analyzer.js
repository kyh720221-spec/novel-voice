/* 규칙 기반(오프라인) 소설 분석기: 지문/대사 분리, 화자·감정 추정 */
(function () {
  'use strict';
  var NV = (window.NV = window.NV || {});

  var NARRATOR = '나레이터';
  var UNKNOWN = '알 수 없음';
  var EMOTIONS = ['기본', '기쁨', '슬픔', '분노', '두려움', '속삭임', '흥분', '의문', '망설임'];

  /* ---------- 사전 ---------- */
  // 화자 지문에 자주 나오는 말하기 동사/표현
  var SPEECH_RE = new RegExp(
    '말했|말하|말끝|말을|물었|묻자|묻는|되물|대답|답했|답하|외쳤|외치|소리쳤|소리치|속삭|중얼|웅얼|투덜|읊조|' +
      '내뱉|덧붙|고함|비명|흐느끼|울먹|뇌까|부르짖|항변|따졌|반문|재촉|속닥|소곤|호통|꾸짖|타일렀|웃으며|웃었|' +
      '웃음을|한숨|이었다|이어갔|이어 말|입을 열|입을 뗐|으르렁|쏘아붙|다그쳤|애원|호소|제안했|명령했|선언|읽었|' +
      '불렀|말씀|떠들|수군|쑥덕|우물거|더듬'
  );
  var PRONOUNS = {
    그: 1, 그녀: 1, 그들: 1, 그녀들: 1, 나: 1, 내: 1, 저: 1, 제: 1, 우리: 1, 너: 1, 네: 1, 당신: 1, 자신: 1,
    누군가: 1, 모두: 1, 아무: 1, 이: 1, 저것: 1, 그것: 1, 이것: 1, 무언가: 1, 서로: 1, 다들: 1
  };
  var NOT_SPEAKER = {
    목소리: 1, 입술: 1, 눈: 1, 눈물: 1, 표정: 1, 얼굴: 1, 손: 1, 입: 1, 마음: 1, 가슴: 1, 머리: 1, 분위기: 1,
    소리: 1, 바람: 1, 비: 1, 말: 1, 목: 1, 목청: 1, 숨: 1, 침묵: 1, 어둠: 1, 하늘: 0, 공기: 1, 순간: 1, 목소리의: 1,
    표정이: 1, 대답: 1, 질문: 1, 웃음: 1, 한숨: 1, 사람들: 0, 때: 1, 곳: 1, 것: 1, 뒤: 1, 앞: 1, 안: 1, 밖: 1
  };
  var HONORIFIC = { 씨: 1, 군: 1, 양: 1, 님: 1 };

  // 감정 단서: [정규식, 점수]
  var CUES = {
    속삭임: [[/속삭|소곤|속닥|낮게|조용히|작게|나직|귓속말|숨죽|쉿/, 2.5]],
    슬픔: [
      [/울먹|흐느|눈물|훌쩍|서글|목이 메|울며|울면서|울음|슬프|슬픈|쓸쓸|처연/, 2.5],
      [/흑흑|엉엉|흐흑/, 2]
    ],
    기쁨: [
      [/웃으며|웃었|웃는|웃음|킥킥|활짝|환하게|미소|깔깔|방긋|기쁘|기뻐|행복|하하|호호|히히|싱글/, 2.5]
    ],
    분노: [
      [/화가|화난|분노|으르렁|버럭|짜증|이를 악|노려|격분|역정|꾸짖|윽박|호통|다그|쏘아붙/, 2.5],
      [/감히|닥쳐|꺼져|당장|죽여|죽고|뭐라고|용서|거짓말|이 자식|이놈|이년|빌어먹|젠장|망할/, 2]
    ],
    두려움: [
      [/떨리는|떨며|떨렸|떨었|덜덜|벌벌|두려|겁에|겁먹|공포|움찔|질린|새파랗게|오싹|소름/, 2.5],
      [/살려|무서워|제발/, 1.5]
    ],
    흥분: [
      [/들떠|흥분|환호|신이 나|신나|벅찬|두근|활기|목청껏/, 2.5],
      [/와+[!,\s]|대박|드디어|만세|야호|최고|굉장|엄청|찾았|해냈|성공/, 2]
    ],
    망설임: [[/더듬|머뭇|말끝을 흐|우물쭈물|우물거|주저/, 2.5]]
  };
  // 동점 시 우선순위
  var PRIORITY = ['속삭임', '슬픔', '두려움', '분노', '기쁨', '망설임', '흥분', '의문'];

  /* ---------- 유틸 ---------- */
  function endsWithTerminator(s) {
    return /[.!?…。！？~]["”」』’']*\s*$/.test(s);
  }
  function sentences(str) {
    var m = str.match(/[^.!?…。！？]+(?:[.!?…。！？]+["”」』’']*)?|[.!?…。！？]+/g);
    return m ? m.map(function (x) { return x.trim(); }).filter(Boolean) : [];
  }
  function normalizeStem(s) {
    if (/(님|씨)$/.test(s) && s.length >= 3) s = s.slice(0, -1);
    if (/이$/.test(s) && s.length >= 3) s = s.slice(0, -1);
    return s;
  }
  function isValidName(s) {
    return !!s && s.length >= 2 && s.length <= 6 && /^[가-힣]+$/.test(s) && !PRONOUNS[s] && !NOT_SPEAKER[s];
  }
  // 어절 중 첫 번째 '주어' 후보를 찾는다. {name, pronoun}
  function findSubject(tag) {
    if (!tag) return null;
    var words = tag.split(/[\s,，·…\.!?"”“「」『』‘’']+/).filter(Boolean);
    for (var i = 0; i < words.length; i++) {
      var m = words[i].match(/^([가-힣]{1,7}?)(께서|이|가|은|는|도)$/);
      if (!m) continue;
      var stem = m[1];
      if (HONORIFIC[stem] && i > 0 && /^[가-힣]{2,4}$/.test(words[i - 1])) {
        return { name: words[i - 1] };
      }
      if (stem.length < 2) {
        if (PRONOUNS[stem]) return { pronoun: true };
        continue;
      }
      if (PRONOUNS[stem]) return { pronoun: true };
      stem = normalizeStem(stem);
      if (PRONOUNS[stem]) return { pronoun: true };
      if (!isValidName(stem)) continue;
      return { name: stem };
    }
    return null;
  }
  // "철수: " 형태의 이름표
  function findLabel(before) {
    var m = before && before.match(/(?:^|[\s.!?…])([가-힣]{2,6})\s*[:：]\s*$/);
    if (m && isValidName(m[1])) return m[1];
    return null;
  }
  // 따옴표 바로 앞에 이름만 있는 경우 (철수 "안녕")
  function lastBareName(before, known) {
    if (!before) return null;
    var m = before.match(/([가-힣]{2,6})\s*$/);
    if (m && known[m[1]]) return m[1];
    return null;
  }

  /* ---------- 문단 → 조각 ---------- */
  function splitQuotes(par) {
    var segs = [];
    var re = /“[^“”]{1,1500}”|"[^"\n]{1,600}"|「[^「」]{1,1500}」|『[^『』]{1,1500}』|‘[^‘’]{1,600}’|'[^'\n]{1,300}'/g;
    var last = 0, m;
    while ((m = re.exec(par))) {
      var s = m[0];
      if (s.charAt(0) === "'") {
        var prev = par.charAt(m.index - 1);
        var next = par.charAt(m.index + s.length);
        if ((prev && /[가-힣A-Za-z0-9]/.test(prev)) || (next && /[가-힣A-Za-z0-9]/.test(next))) {
          re.lastIndex = m.index + 1;
          continue;
        }
      }
      if (m.index > last) segs.push({ k: 't', text: par.slice(last, m.index) });
      var inner = s.slice(1, -1).trim();
      if (inner) segs.push({ k: 'q', text: inner, thought: s.charAt(0) === "'" || s.charAt(0) === '‘' });
      last = m.index + s.length;
    }
    if (last < par.length) segs.push({ k: 't', text: par.slice(last) });
    return segs;
  }

  /* ---------- 감정 ---------- */
  function guessEmotion(inner, tag) {
    var all = (tag || '') + ' ' + inner;
    var sc = {};
    EMOTIONS.forEach(function (e) { sc[e] = 0; });
    Object.keys(CUES).forEach(function (emo) {
      CUES[emo].forEach(function (c) { if (c[0].test(all)) sc[emo] += c[1]; });
    });
    if (/소리쳤|소리치|외쳤|외치|고함|부르짖/.test(tag || '')) { sc['분노'] += 2.5; sc['흥분'] += 1.5; }
    var ex = (inner.match(/!/g) || []).length;
    if (ex) { sc['흥분'] += 1 + (ex > 1 ? 0.5 : 0); sc['분노'] += 0.5; }
    if (/\?/.test(inner)) sc['의문'] += 1.5;
    if (/…|\.{3}/.test(inner)) {
      sc['망설임'] += 1;
      if (/^(…|\.{3})/.test(inner) || /(…|\.{3})["”]?$/.test(inner)) sc['망설임'] += 0.5;
    }
    if (/^(아|어|음|그|저|에)[,.…]\s?/.test(inner)) sc['망설임'] += 1;
    var best = '기본', bv = 0.99;
    PRIORITY.forEach(function (e) { if (sc[e] > bv) { bv = sc[e]; best = e; } });
    return best;
  }

  /* ---------- 메인 분석 ---------- */
  function analyze(text) {
    text = String(text || '').replace(/\r\n?/g, '\n');
    var pars = text.split('\n').map(function (p) { return p.trim(); }).filter(Boolean);

    // 1) 조각 구성
    var items = []; // {k:'n'|'d', text, para, ctx}
    pars.forEach(function (par, pi) {
      var segs = splitQuotes(par);
      segs.forEach(function (sg, si) {
        if (sg.k === 't') {
          var t = sg.text.replace(/^[\s,，]+|[\s]+$/g, '');
          if (!t || /^[.,，·…\s]+$/.test(t)) return;
          items.push({ k: 'n', text: t, para: pi });
        } else {
          var prevT = segs[si - 1] && segs[si - 1].k === 't' ? segs[si - 1].text : '';
          var nextT = segs[si + 1] && segs[si + 1].k === 't' ? segs[si + 1].text : '';
          var ps = sentences(prevT);
          var beforeSame = prevT && !endsWithTerminator(prevT);
          var before = ps.length ? ps[ps.length - 1] : '';
          var ns = sentences(nextT);
          var after = ns.length ? ns[0] : '';
          var prevRaw = prevT;
          items.push({
            k: 'd', text: sg.text, para: pi, thought: sg.thought,
            before: before, beforeSame: !!beforeSame, after: after, prevRaw: prevRaw
          });
        }
      });
    });

    // 2) 1차: 이름 수집 (말하기 동사가 있는 지문의 주어 + 이름표)
    var known = {};
    var order = [];
    function addKnown(n) {
      if (!known[n]) { known[n] = 0; order.push(n); }
      known[n]++;
    }
    items.forEach(function (it) {
      if (it.k !== 'd') return;
      var lab = findLabel(it.prevRaw);
      if (lab) addKnown(lab);
      [it.after, it.before].forEach(function (tag) {
        if (tag && SPEECH_RE.test(tag)) {
          var s = findSubject(tag);
          if (s && s.name) addKnown(s.name);
        }
      });
    });

    // 3) 2차: 화자 배정
    var seq = [];            // 해석된 대사 화자 기록
    var lastDialogPara = -99;
    var lastSpeaker = null;
    items.forEach(function (it) {
      if (it.k !== 'd') return;
      var cand = null, strong = false;
      var lab = findLabel(it.prevRaw);
      if (lab) { cand = lab; strong = true; }
      if (!cand && it.after) {
        var s1 = findSubject(it.after);
        if (s1 && s1.name && (SPEECH_RE.test(it.after) || known[s1.name])) { cand = s1.name; strong = SPEECH_RE.test(it.after); }
      }
      if (!cand && it.before) {
        var s2 = findSubject(it.before);
        if (s2 && s2.name && (SPEECH_RE.test(it.before) || known[s2.name])) { cand = s2.name; }
      }
      if (!cand && it.beforeSame) {
        var bn = lastBareName(it.before.replace(/["”“]+$/, ''), known);
        if (bn) cand = bn;
      }
      if (!cand) {
        // 보조 규칙: 같은 문단이면 같은 화자, 아니면 번갈아 말하기
        if (lastSpeaker && lastSpeaker !== UNKNOWN && it.para === lastDialogPara) {
          cand = lastSpeaker;
        } else if (lastSpeaker && lastSpeaker !== UNKNOWN && it.para - lastDialogPara <= 2) {
          for (var i = seq.length - 1; i >= 0; i--) {
            if (seq[i] !== lastSpeaker && seq[i] !== UNKNOWN) { cand = seq[i]; break; }
          }
        }
      }
      it.speaker = cand || UNKNOWN;
      seq.push(it.speaker);
      lastSpeaker = it.speaker;
      lastDialogPara = it.para;
      var tag = [(it.beforeSame || it.prevRaw) ? it.before : '', it.after].join(' ');
      it.emotion = guessEmotion(it.text, tag);
    });

    // 4) 줄 만들기 (긴 지문은 문장 단위로 쪼갬)
    var lines = [];
    items.forEach(function (it) {
      if (it.k === 'd') {
        lines.push({ k: 'd', text: it.text, speaker: it.speaker, emotion: it.emotion });
      } else {
        splitNarration(it.text).forEach(function (t) {
          lines.push({ k: 'n', text: t, speaker: NARRATOR, emotion: '기본' });
        });
      }
    });
    return { lines: lines, characters: charactersOf(lines) };
  }

  function splitNarration(t) {
    if (t.length <= 150) return [t];
    var ss = sentences(t), out = [], cur = '';
    ss.forEach(function (s) {
      if (cur && (cur + ' ' + s).length > 140) { out.push(cur); cur = s; }
      else cur = cur ? cur + ' ' + s : s;
    });
    if (cur) out.push(cur);
    return out;
  }

  function charactersOf(lines) {
    var seen = {}, out = [];
    lines.forEach(function (l) {
      if (l.speaker !== NARRATOR && l.speaker !== UNKNOWN && !seen[l.speaker]) { seen[l.speaker] = 1; out.push(l.speaker); }
    });
    return out;
  }

  NV.NARRATOR = NARRATOR;
  NV.UNKNOWN = UNKNOWN;
  NV.EMOTIONS = EMOTIONS;
  NV.analyze = analyze;
  NV.guessEmotion = guessEmotion;
  NV.charactersOf = charactersOf;
  NV._sentences = sentences;
})();
