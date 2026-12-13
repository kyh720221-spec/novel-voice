# 🎙️ 소설 낭독 – 캐릭터별 목소리

웹소설을 읽어 주는 무료 웹앱이에요. 본문을 넣으면 **대사와 지문을 나누고, 누가 말하는지·어떤 감정인지 자동으로 표시**한 뒤, **인물마다 다른 목소리와 감정에 맞는 억양**으로 읽어 줍니다. **시리즈(여러 회차)로 모아 이어 듣기**도 돼요.

- 🔗 바로 쓰기: <https://kyh720221-spec.github.io/novel-voice/>
- 📖 **사용설명서**: <https://kyh720221-spec.github.io/novel-voice/manual.html> (앱 안의 ‘📖 설명서’ 버튼으로도 열려요)
- 설치·가입·유료 API 없음 · 글은 기기 밖으로 나가지 않아요.
- Android Chrome, iPhone Safari, PC Chrome/Edge 지원. 홈 화면에 추가하면 앱처럼 쓰고, 한 번 열면 오프라인에서도 열려요.

## 주요 기능
- **시리즈·회차**: 서재에서 시리즈를 만들고 회차(1화, 2화…)를 더하고, ▲▼로 순서를 바꾸고, 이름 바꾸기·삭제. 단편(한 편짜리)도 가능. 이전 버전의 작품은 자동으로 단편으로 옮겨져요.
- **배역·감정 말투는 시리즈 공유**: 인물이 모든 회차에서 같은 목소리를 써요. 새 회차의 새 인물은 자동으로 더해져요.
- **이어 듣기**: 한 화가 끝나면 ‘다음 화 제목’을 알려 주고 자동으로 다음 화를 읽어요(‘다음 화 이어 듣기’ 체크, 기본 켜짐). 시리즈별 마지막 회차·줄을 기억해 ‘이어 듣기’ 버튼으로 이어요.
- **한꺼번에 넣기**: ‘📂 회차 여러 개 추가’(파일 여러 개), ‘📁 폴더 통째로 넣기’(하위 폴더 포함, 시리즈 이름=폴더 이름), ‘📦 .zip 파일로 넣기’(폰·아이폰용). 파일 이름 숫자 순서(1, 2, … 10)로 정렬하고 모두 자동 분석해요. 100편 이상도 진행 막대와 함께 처리해요.
- **클라우드 폴더 넣기**: ‘☁️ 클라우드 폴더 넣기’로 OneDrive·Google Drive 폴더를 하위 폴더까지 통째로 시리즈로 가져와요(읽기 전용, 서버 없음). 처음 한 번 내 계정에서 무료 **클라이언트 ID**를 만들어 붙여 넣으면 돼요(설명서 5-2). 구글 문서는 텍스트로 변환해 한 화로 넣어요.
- **여러 파일 형식**: `.txt`(UTF-8/EUC-KR), `.md`, `.pdf`(글자가 있는 것), `.docx`, `.hwpx`, `.hwp`(최선을 다함), `.epub`, `.html/.htm`, `.rtf`. 그림만 있는 PDF는 읽지 못해요(OCR 없음).
- 규칙 기반(오프라인) 화자·감정 추정, 대본 화면에서 줄별 수정, 인물별 목소리·높낮이·속도·음량·프리셋, 감정 9종 배율, 말줄임표 쉼.
- 재생 버튼, 이전/다음 줄, 줄 눌러 시작, 속도 선택, 현재 줄 강조·자동 스크롤.
- 백업: 전체/시리즈별 JSON 내보내기·가져오기(시리즈 포함, 이전 버전 파일도 가져오기).

## 화자·감정은 어떻게 추정하나요? (오프라인 규칙 기반)
- 따옴표(`"…"`, `“…”`, `「…」`, `『…』`, `‘…’`, `'…'`) 안은 대사, 나머지는 지문(나레이터).
- 화자: `철수가 말했다` / `영희는 속삭였다`처럼 **이름+이/가/은/는+말하기 동사**, `철수: "…"` 이름표, 따옴표 바로 앞뒤 이름, 같은 문단의 연속 대사, 둘이 번갈아 말하는 패턴. 못 찾으면 `알 수 없음`.
- 감정: `소리쳤다/외쳤다/!`(분노·흥분), `속삭였다`(속삭임), `울먹이며/눈물`(슬픔), `웃으며/킥킥`(기쁨), `떨리는`(두려움), `?`(의문), `…`(망설임) 등 단서어와 문장부호의 점수 합. 없으면 `기본`.

## 알려진 한계
- 규칙 기반이라 **화자 추정이 틀릴 수 있어요**(지문 없는 대사, ‘그/그녀’ 주어, 셋 이상의 대화). 대본 탭에서 고치면 돼요.
- 목소리 품질·개수·높낮이 적용 여부는 **기기/브라우저마다 달라요**. 가장 자연스러운 무료 한국어 음성은 Microsoft Edge의 `Online (Natural)`(예: SunHi, InJoon)이에요.
- **백그라운드 재생**: 무음 `<audio>` 반복 재생(`js/bg-audio.js`)과 Media Session(잠금 화면·알림창의 재생/일시정지/이전·다음 줄)으로 백그라운드를 돕습니다. 재생 막대의 ‘백그라운드 재생 유지’로 끌 수 있어요(기본 켜짐). 안드로이드 Chrome/Edge/삼성 인터넷에서 가장 잘 되고, iPhone Safari는 화면 잠금 시 음성 읽기가 멈출 수 있어요(애플 제한).
- iPhone Safari는 재생 버튼을 직접 눌러야 하고, 화면이 꺼지면 멈출 수 있어요. 안드로이드는 일시정지 후 다시 재생하면 그 줄을 처음부터 읽어요.
- **폴더 통째로 넣기**는 `webkitdirectory`를 지원하는 PC Chrome/Edge(와 일부 안드로이드)에서만 보이고, 아이폰은 .zip을 쓰세요.
- **HWP**는 BodyText만 읽는 최선형 파서라 일부 문서(암호, 특수 구조)는 실패해요 → HWPX/TXT로 저장. **PDF**는 글자 층이 있어야 하고, 다단·표가 많으면 줄 이음이 어색할 수 있어요.
- 저장은 브라우저 localStorage(약 5MB)라서 수백 화 규모가 되면 가득 찰 수 있어요(부족하면 다른 회차의 원문 사본을 자동 정리하고 알려요). 정기 백업을 권해요.

- **클라우드 폴더 넣기**는 사용자가 직접 만든 OAuth 클라이언트 ID가 필요해요(OneDrive: Azure 앱 등록(SPA)·PKCE, Google: 웹 OAuth 클라이언트·implicit). 리디렉션 주소는 `location.origin + location.pathname`과 정확히 같아야 해요. 접근 토큰은 탭 세션(sessionStorage)에만 두고 새로 고침 토큰은 쓰지 않아서 약 1시간 뒤 다시 연결해야 해요. 구글 앱이 ‘테스트’ 상태면 테스트 사용자만 로그인돼요.

## 개발 메모
- 순수 HTML/CSS/JS, 빌드 과정 없음. 파일: `index.html`, `manual.html`, `styles.css`, `js/`(`analyzer.js` 분석, `engine.js` 음성 엔진·문장 분할, `app.js` 화면·시리즈, `readers.js` 형식 레지스트리, `readers-pdf.js`/`readers-hwp.js` 지연 로드, `zipread.js` ZIP 해제, `sample.js`), `js/vendor/`(fflate, pdf.js — 오프라인 사용을 위해 저장소에 포함), `sw.js`, `manifest.webmanifest`.
- **새 파일 형식 추가**: `js/readers.js` 끝의 `NV.formats.register('확장자', { label, mime, read(buf, name) → 문자열 또는 Promise })` 한 줄이 전부예요(무거우면 `readers-pdf.js`처럼 지연 로드). 폴더·ZIP·여러 파일 가져오기와 파일 선택 창은 이 레지스트리를 자동으로 따라요. 읽을 수 없는 경우 `throw NV.FormatError('코드')`로 한국어 안내를 띄울 수 있어요(`NV.formatMessage`).
- **음성 엔진 인터페이스**: `speak(text,{voice,pitch,rate,volume}) → Promise`, `stop()`, `pause()`, `resume()`, `getVoices()`, `onVoicesChanged(cb)`. 지금은 무료 Web Speech 엔진만 있고, 나중에 `NV.engines.register(엔진)`으로 유료 AI 음성을 같은 모양으로 붙일 수 있어요(유료 엔진은 구현하지 않았어요).
- **데이터 구조(v2)**: `{version:2, series:[{id,title,kind,episodes:[{id,title,text,lines[],pos}],cast,emotions,continueNext,lastEpisodeId,lastPos}], settings}`. v1(`works`)은 읽을 때 자동 변환돼요.
- 정적 파일을 고치면 `sw.js`의 `CACHE_VERSION`을 올려 주세요(현재 `nv-v2`).
- 로컬 실행: `python3 -m http.server` 후 <http://localhost:8000/>. 주소 뒤에 `?mock=1`을 붙이면 소리 없는 테스트 엔진으로 동작해요(개발용).
- 샘플 장면은 이 프로젝트를 위해 새로 쓴 글이에요. 벤더 라이선스는 `js/vendor/NOTICE` 참고.

### 클라우드 제공자 추가하기
`js/cloud.js`의 provider 객체(`id, label, icon, rootName, guideHtml, idHint, startAuth, finishAuth, list, download, isSupported`)를 만들어 `NV.cloud.register(p)`로 등록하면 모달에 탭이 생겨요(Dropbox 등). `list(token, folderId|null)`은 `[{id,name,isFolder,size}]`를 돌려주고, 가져오기·경로 이동·진행 표시는 공통 코드가 처리해요. 앱 쪽 연결점은 `NV.appApi`(`importSeries`, `showProg`, `setProg`, `toast`, `showTab`)예요.
