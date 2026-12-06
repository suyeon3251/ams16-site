/* AMS 16 안내 챗봇 (모든 화면 오른쪽 아래). 키워드 방식이며, 등록비는 서버 요금표, 프로그램은 program.json 을 그대로 사용합니다. */
(function () {
  var A = window.AMS;
  if (!A) return;
  var cfg = null, prog = null, opened = false;

  var panel, log, fab;

  function say(text, who) {
    log.appendChild(A.el('div', text, 'msg ' + who));
    log.scrollTop = log.scrollHeight;
  }

  function krw(n) { return A.won(n); }
  function feeText() {
    var t = '등록비 (원화)\n';
    Object.keys(cfg.periods).forEach(function (p) {
      t += '■ ' + cfg.periods[p] + ' (' + cfg.periodRange[p] + ')\n';
      Object.keys(cfg.categories).forEach(function (k) { t += '· ' + cfg.categories[k] + ': ' + krw(cfg.fee[p][k]) + '\n'; });
    });
    return t + '■ 갈라디너 티켓: ' + krw(cfg.gala);
  }
  function oneFee(k) {
    return cfg.categories[k] + ': 사전등록 ' + krw(cfg.fee.early[k]) + ' / 정규등록 ' + krw(cfg.fee.regular[k]) + '\n등록하기 메뉴에서 신청하실 수 있습니다.';
  }
  function rowsOf(kind) {
    var out = [];
    prog.days.forEach(function (d) { d.rows.forEach(function (r) { if (r.kind === kind) out.push({ day: d.label, r: r }); }); });
    return out;
  }
  function plenaryText() {
    return rowsOf('plenary').map(function (x) { return x.day + ' ' + x.r.t + '\n' + x.r.title + '\n' + x.r.speaker; }).join('\n\n');
  }
  function findTitle(re) {
    var out = [];
    prog.days.forEach(function (d) { d.rows.forEach(function (r) { if (r.title && re.test(r.title)) out.push(d.label + ' ' + r.t + ' ' + r.title + (r.venue ? ' (Venue: ' + r.venue + ')' : '')); }); });
    return out.join('\n');
  }

  var RULES = [
    { k: ['안녕', 'hello', 'hi '], r: function () { return '안녕하세요. AMS 16 안내 챗봇입니다. 일정, 장소, 등록비, 프로그램, 초록 등을 물어보세요.'; } },
    { k: ['키데이트', 'key date', '주요 일정', '주요일정', '마감', 'deadline'], r: function () { return '주요 일정\n· 초록 접수: 2027년 1월 1일(금) ~ 3월 31일(수)\n· 사전등록: 2026년 12월 1일(화) ~ 2027년 5월 31일(월)\n· 정규등록: 2027년 6월 1일 이후'; } },
    { k: ['초록', '논문', 'abstract'], r: function () { return '초록 접수는 2027년 1월 1일(금)에 시작하여 3월 31일(수)에 마감합니다. 제출은 AMS 16 공식 홈페이지를 통해 이루어집니다.'; } },
    { k: ['갈라', 'gala', '만찬', '디너'], r: function () { return '갈라디너 티켓은 ' + krw(cfg.gala) + '입니다.\n프로그램: ' + findTitle(/Gala/); } },
    { k: ['개회', 'opening'], r: function () { return findTitle(/Opening/); } },
    { k: ['폐회', 'closing'], r: function () { return findTitle(/Closing/); } },
    { k: ['플레너리', 'plenary', '기조', '연사', 'speaker', '강연'], r: plenaryText },
    { k: ['세션', 'session', '룸', '발표장'], r: function () { return 'Day 2~Day 4 동안 Session 1~54가 진행되며, 매 시간대에 6개 룸(' + prog.roomGroup + ': ' + prog.rooms.join(', ') + ')에서 열립니다. 자세한 시간표는 프로그램 메뉴에서 확인해 주세요.'; } },
    { k: ['점심', 'lunch', '식사'], r: function () { return findTitle(/Lunch/) || '점심은 Day 2~Day 4에 제공됩니다. 시간은 프로그램 메뉴를 확인해 주세요.'; } },
    { k: ['프로그램', 'program', '시간표'], r: function () { return '프로그램은 Day 1~Day 4로 구성됩니다.\nDay 1: 사전등록\nDay 2~3: 기조강연, 병렬 세션, 포스터\nDay 3: 갈라 디너\nDay 4: 기조강연, 병렬 세션, 폐회식\n상단 [프로그램] 메뉴에서 전체 시간표를 볼 수 있습니다.'; } },
    { k: ['학생'], r: function () { return oneFee('student'); } },
    { k: ['동반'], r: function () { return oneFee('companion'); } },
    { k: ['1일', '하루', 'one day', 'one-day'], r: function () { return oneFee('oneday'); } },
    { k: ['일반참가', '일반 참가'], r: function () { return oneFee('general'); } },
    { k: ['등록비', '요금', '가격', '비용', 'fee', 'price'], r: feeText },
    { k: ['일정', '날짜', '언제', 'date', 'when'], r: function () { return 'AMS 16은 2027년 8월 17일(화)부터 20일(금)까지 4일간 열립니다.'; } },
    { k: ['장소', '위치', '어디', 'venue', 'where', '교통', '오시는'], r: function () { return '개최 장소는 대한민국 수원의 수원컨벤션센터(Suwon Convention Center)입니다.'; } },
    { k: ['주최', 'host', '누가'], r: function () { return '주최는 Aseanian Membrane Society(AMS)와 한국막학회가 공동으로 맡습니다.'; } },
    { k: ['환불', '취소', 'refund', 'cancel'], r: function () { return '환불·취소 규정은 이 시스템에 등록되어 있지 않습니다. ams16@ams16.org 로 문의해 주세요.'; } },
    { k: ['결제', '카드', 'payment', 'pay'], r: function () { return '등록비는 토스페이먼츠 결제창에서 카드로 결제합니다. 이 사이트는 테스트 환경이라 실제 금액은 청구되지 않습니다.'; } },
    { k: ['등록', '신청', 'register', 'registration', '절차'], r: function () { return '등록 절차\nSTEP 01 온라인 등록 → STEP 02 결제 진행 → STEP 03 등록 완료 이메일 수령 → STEP 04 등록완료\n상단 [등록하기] 메뉴에서 진행하실 수 있습니다.'; } },
    { k: ['문의', '연락', '이메일', 'contact', 'email', 'mail'], r: function () { return '문의는 ams16@ams16.org 로 보내 주세요.'; } }
  ];

  function answer(q) {
    var s = ' ' + q.toLowerCase() + ' ';
    for (var i = 0; i < RULES.length; i++) {
      for (var j = 0; j < RULES[i].k.length; j++) {
        if (s.indexOf(RULES[i].k[j]) !== -1) {
          try { return RULES[i].r() || '해당 내용을 찾지 못했습니다. ams16@ams16.org 로 문의해 주세요.'; } catch (e) { break; }
        }
      }
    }
    return '해당 내용은 답변드리기 어렵습니다. 일정, 장소, 등록비, 프로그램, 초록, 갈라디너 등을 물어보시거나 ams16@ams16.org 로 문의해 주세요.';
  }
  function ask(q) {
    if (!q.trim()) return;
    say(q, 'me');
    setTimeout(function () { say(answer(q), 'bot'); }, 250);
  }

  function build() {
    fab = A.el('button', '안내 챗봇', 'chat-fab');
    fab.type = 'button'; fab.setAttribute('aria-expanded', 'false'); fab.setAttribute('aria-controls', 'chat-panel');

    panel = A.el('div', null, 'chat-panel'); panel.id = 'chat-panel'; panel.hidden = true;
    panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'AMS 16 안내 챗봇');
    var top = A.el('div', null, 'chat-top');
    top.appendChild(A.el('span', 'AMS 16 안내'));
    var close = A.el('button', '×'); close.type = 'button'; close.setAttribute('aria-label', '챗봇 닫기');
    top.appendChild(close);
    log = A.el('div', null, 'log'); log.setAttribute('aria-live', 'polite');
    var chips = A.el('div', null, 'chips');
    ['대회 일정', '개최 장소', '등록비', '주요 일정', '기조강연', '갈라디너', '문의처'].forEach(function (c) {
      var b = A.el('button', c, 'chip'); b.type = 'button';
      b.addEventListener('click', function () { ask(c); });
      chips.appendChild(b);
    });
    var form = A.el('form', null, 'chatform');
    var input = document.createElement('input');
    input.type = 'text'; input.placeholder = '질문을 입력하세요'; input.setAttribute('aria-label', '질문 입력'); input.autocomplete = 'off';
    var send = A.el('button', '보내기', 'btn indigo'); send.type = 'submit';
    form.appendChild(input); form.appendChild(send);
    form.addEventListener('submit', function (ev) { ev.preventDefault(); ask(input.value); input.value = ''; });

    panel.appendChild(top); panel.appendChild(log); panel.appendChild(chips); panel.appendChild(form);
    document.body.appendChild(panel); document.body.appendChild(fab);

    function toggle(open) {
      panel.hidden = !open;
      fab.setAttribute('aria-expanded', String(open));
      if (open && !opened) { opened = true; say('안녕하세요. AMS 16 안내 챗봇입니다. 아래 버튼을 누르거나 직접 질문해 주세요.', 'bot'); }
      if (open) input.focus();
    }
    fab.addEventListener('click', function () { toggle(panel.hidden); });
    close.addEventListener('click', function () { toggle(false); fab.focus(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !panel.hidden) { toggle(false); fab.focus(); } });
  }

  Promise.all([A.getConfig(), A.getProgram()]).then(function (r) { cfg = r[0]; prog = r[1]; build(); }).catch(function () {});
})();
