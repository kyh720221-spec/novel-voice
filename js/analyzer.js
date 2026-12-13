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
    return { lines: lines, characters: charactersOf(lines), genders: detectGenders(text, lines) };
  }


  /* ---------- 인물 성별 추정 ---------- */
  // 이름(호칭) 자체가 성별을 알려 주는 경우
  var MALE_NAME = /^(남자|사내|소년|노인|할아버지|할아버님|아버지|아빠|아버님|형|오빠|아저씨|남편|왕자|장로|대협|도령|공자|총각|청년|어르신|영감|노부|아들|삼촌|고모부|외삼촌|임금|황제|국왕|나리|대감|선비|검객|협객|무사|장군|도사|스님|중년|수호|사부|사형|형제)$/;
  var FEMALE_NAME = /^(여자|여인|소녀|할머니|할머님|어머니|엄마|어머님|누나|언니|아줌마|아주머니|아가씨|아내|공주|낭자|여주|여주인공|소저|부인|마님|사모님|따님|딸|누님|황후|왕비|여왕|선녀|무녀|처녀|아씨|며느리|고모|이모|여협|마녀|소저|낭자님|소녀님)$/;
  // 지문 속 성별 단서 낱말 (앞뒤 경계는 따로 확인)
  var MALE_CUE = ['남자', '사내', '소년', '노인', '할아버지', '아버지', '아빠', '아버님', '아저씨', '남편', '왕자', '장로', '대협', '도령', '공자', '총각', '청년', '어르신', '영감', '아들', '사부'];
  var FEMALE_CUE = ['여자', '여인', '소녀', '할머니', '어머니', '엄마', '어머님', '아줌마', '아주머니', '아가씨', '아내', '공주', '낭자', '여주', '소저', '부인', '마님', '사모님', '딸', '누님', '여왕', '왕비', '선녀', '처녀'];
  var CUE_TAIL = '(?=이|가|은|는|을|를|의|도|와|과|처럼|에게|께서|였|이었|다|로|[,.!?"”」』\\s]|$)';
  var MALE_CUE_RE = new RegExp('(?:^|[^가-힣])(' + MALE_CUE.join('|') + ')' + CUE_TAIL, 'g');
  var FEMALE_CUE_RE = new RegExp('(?:^|[^가-힣])(' + FEMALE_CUE.join('|') + ')' + CUE_TAIL, 'g');
  var MALE_PRO = /(?:^|[^가-힣])그(?:가|는|를|의|에게|도|만|와|는요)(?![가-힣])/;
  var FEMALE_PRO = /(?:^|[^가-힣])그녀(?:가|는|를|의|에게|도|만|와)?(?![가-힣])/;

  function escRe(x) { return x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  function nameRe(name) {
    return new RegExp('(?:^|[^가-힣])' + escRe(name) + '(?:이(?![가-힣])|가|은|는|을|를|의|도|와|과|에게|한테|께서|씨|님|야|아)?(?![가-힣])', 'g');
  }
  function countRe(str, re) { var n = 0; re.lastIndex = 0; while (re.exec(str)) { n++; if (re.lastIndex === 0) break; } return n; }
  function stripQuotes(str) { return str.replace(/“[^“”]*”|"[^"\n]*"|「[^「」]*」|『[^『』]*』/g, ' '); }

  function detectGenders(text, lines) {
    var names = charactersOf(lines), out = {};
    var score = {};
    names.forEach(function (n) { score[n] = { m: 0, f: 0 }; });
    var pars = String(text || '').replace(/\r\n?/g, '\n').split('\n').map(function (p) { return p.trim(); }).filter(Boolean);
    // 지문(따옴표 밖)만 모은 문장들, 문단 순서 유지
    var sents = [];
    pars.forEach(function (par) {
      var narr = stripQuotes(par);
      sentences(narr).forEach(function (sn) { if (sn.trim()) sents.push(sn); });
      sents.push('|');
    });
    names.forEach(function (name) {
      var sc = score[name];
      if (MALE_NAME.test(name)) { sc.m += 6; return; }
      if (FEMALE_NAME.test(name)) { sc.f += 6; return; }
      var nre = nameRe(name);
      var lastSubj = null; // 앞 문장에서 주어였던 인물
      sents.forEach(function (sn) {
        if (sn === '|') { lastSubj = null; return; }
        nre.lastIndex = 0;
        var hits = []; var mm;
        while ((mm = nre.exec(sn))) hits.push(mm.index + mm[0].indexOf(name));
        if (hits.length) {
          // 1) 이름 바로 앞의 꾸밈말: "소년 도현", "소녀 하윤"
          hits.forEach(function (pos) {
            var pre = sn.slice(Math.max(0, pos - 8), pos);
            var pm = pre.match(/(?:^|[^가-힣])([가-힣]{2,4})\s+$/);
            if (pm) {
              if (MALE_NAME.test(pm[1]) || MALE_CUE.indexOf(pm[1]) >= 0) sc.m += 3;
              else if (FEMALE_NAME.test(pm[1]) || FEMALE_CUE.indexOf(pm[1]) >= 0) sc.f += 3;
            }
          });
          // 2) 이름 뒤 "~라는/~인 소녀", "~은 남자였다", 또는 이름 근처의 성별 단서
          var first = hits[0];
          var post = sn.slice(first + name.length, first + name.length + 40);
          var rel = post.match(/^\s*(?:이|가|은|는)?\s*(?:라는|이란|인|이라는|였던|이었던|같은)\s*([가-힣]{2,4})/);
          var isSub = post.match(/^\s*(?:이|가|은|는|도)?\s*(?:한\s*)?([가-힣]{2,4}?)(?:였|이었|다|이다|이지|였다)/);
          [rel && rel[1], isSub && isSub[1]].forEach(function (w) {
            if (!w) return;
            if (MALE_NAME.test(w)) sc.m += 3; else if (FEMALE_NAME.test(w)) sc.f += 3;
          });
          // 3) 같은 문장에 다른 인물이 없을 때만: 문장 주어가 이 인물이면 성별 낱말·대명사를 이 인물 것으로 봄
          var subj = findSubject(sn);
          var others = names.filter(function (o) { return o !== name && nameRe(o).test(sn); });
          if (subj && subj.name === name && !others.length) {
            var rest = sn;
            sc.m += countRe(rest, new RegExp(MALE_CUE_RE.source, 'g')) * 1.5;
            sc.f += countRe(rest, new RegExp(FEMALE_CUE_RE.source, 'g')) * 1.5;
            if (MALE_PRO.test(rest)) sc.m += 1;
            if (FEMALE_PRO.test(rest)) sc.f += 1;
          }
          lastSubj = subj && subj.name ? subj.name : (hits.length ? name : lastSubj);
          return;
        }
        // 4) 이름이 없는 문장: "그는/그녀는" → 앞 문장의 주어
        var subj2 = findSubject(sn);
        if (subj2 && subj2.pronoun && lastSubj === name) {
          if (MALE_PRO.test(sn)) sc.m += 2;
          if (FEMALE_PRO.test(sn)) sc.f += 2;
        } else if (subj2 && subj2.name) {
          lastSubj = subj2.name;
        } else if (!subj2) {
          // 주어 없는 문장도 앞 주어를 이어 봄 (그대로 유지)
        }
      });
    });
    names.forEach(function (n) {
      var sc = score[n];
      out[n] = sc.m > sc.f && sc.m >= 1.5 ? 'm' : sc.f > sc.m && sc.f >= 1.5 ? 'f' : '';
    });
    return out;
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
  NV.detectGenders = detectGenders;
  NV._sentences = sentences;
})();
