/* 모든 화면 공통: 헤더·푸터 삽입, 도우미 함수, 챗봇 불러오기.
   화면에 넣는 문자는 textContent 로만 넣어 안전하게 처리합니다. */
window.AMS = (function () {
  var cfgPromise = null;
  var progPromise = null;

  function el(tag, text, cls) {
    var e = document.createElement(tag);
    if (text != null) e.textContent = text;
    if (cls) e.className = cls;
    return e;
  }
  function won(n) { return Number(n).toLocaleString('ko-KR') + '원'; }
  function getConfig() {
    if (!cfgPromise) cfgPromise = fetch('/api/config').then(function (r) { return r.json(); });
    return cfgPromise;
  }
  function getProgram() {
    if (!progPromise) progPromise = fetch('/data/program.json').then(function (r) { return r.json(); });
    return progPromise;
  }
  function rows(box, list) {
    box.textContent = '';
    list.forEach(function (x) {
      var row = el('div', null, 'row');
      row.appendChild(el('span', x[0]));
      row.appendChild(el('span', x[1]));
      box.appendChild(row);
    });
  }

  var NAV = [
    ['/', '메인'],
    ['/program.html', '프로그램'],
    ['/info.html', '등록안내'],
    ['/register.html', '등록하기', 'cta']
  ];
  function buildHeader() {
    var host = document.getElementById('site-header');
    if (!host) return;
    var path = location.pathname === '/index.html' ? '/' : location.pathname;
    var wrap = el('div', null, 'wrap');
    var logo = el('a', null, 'logo'); logo.href = '/';
    logo.appendChild(el('b', 'AMS 16'));
    logo.appendChild(el('span', 'Aseanian Membrane Society'));
    var nav = el('nav', null, 'nav'); nav.setAttribute('aria-label', '주 메뉴');
    NAV.forEach(function (n) {
      var a = el('a', n[1], n[2] || ''); a.href = n[0];
      if (path === n[0]) a.setAttribute('aria-current', 'page');
      nav.appendChild(a);
    });
    wrap.appendChild(logo); wrap.appendChild(nav);
    host.className = 'site-header';
    host.appendChild(wrap);
  }
  function buildFooter() {
    var host = document.getElementById('site-footer');
    if (!host) return;
    host.className = 'site-footer';
    host.appendChild(el('div', null, 'bar'));
    var wrap = el('div', null, 'wrap');
    wrap.style.paddingTop = '20px';
    var l = el('div');
    l.appendChild(el('div', '제16회 AMS 컨퍼런스 (AMS 16) · 2027.8.17(화) ~ 8.20(금) · 수원컨벤션센터'));
    l.appendChild(el('div', '주최: Aseanian Membrane Society(AMS) · 한국막학회'));
    var r = el('div');
    r.appendChild(document.createTextNode('문의 ams16@ams16.org · '));
    var a = el('a', '관리자'); a.href = '/admin.html';
    r.appendChild(a);
    wrap.appendChild(l); wrap.appendChild(r);
    host.appendChild(wrap);
  }
  function buildNotice() {
    var n = document.getElementById('site-notice');
    if (!n) return;
    n.className = 'notice';
    n.textContent = '테스트용 · 과제용 사이트입니다. 결제는 토스페이먼츠 테스트 환경에서 이루어지며 실제 금액은 청구되지 않습니다.';
  }
  function loadChat() {
    var s = document.createElement('script');
    s.src = '/js/chat.js';
    document.body.appendChild(s);
  }

  document.addEventListener('DOMContentLoaded', function () { buildNotice(); buildHeader(); buildFooter(); loadChat(); });
  return { el: el, won: won, getConfig: getConfig, getProgram: getProgram, rows: rows };
})();
