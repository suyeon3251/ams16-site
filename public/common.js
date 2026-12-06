/* 공통 도우미: 모든 화면에서 사용합니다. 화면에 넣는 문자는 textContent 로만 넣어 안전하게 처리합니다. */
window.AMS = (function () {
  function el(tag, text, cls) {
    var e = document.createElement(tag);
    if (text != null) e.textContent = text;
    if (cls) e.className = cls;
    return e;
  }
  function won(n) { return Number(n).toLocaleString('ko-KR') + '원'; }
  function getConfig() {
    return fetch('/api/config').then(function (r) { return r.json(); });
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
  return { el: el, won: won, getConfig: getConfig, rows: rows };
})();
