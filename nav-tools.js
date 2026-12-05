/* nav-tools.js - nút quay lại trang chủ + phóng to / thu nhỏ trang */
(function () {
  if (window.__navTools) return;
  window.__navTools = true;

  var KEY = 'pageZoom', MIN = 0.7, MAX = 2.2, STEP = 0.1;
  var z = parseFloat(localStorage.getItem(KEY)) || 1;
  z = Math.min(MAX, Math.max(MIN, z));

  var css = document.createElement('style');
  css.textContent =
    '#navBack,#zoomBar{position:fixed;z-index:2147483000;font-family:"Segoe UI",Arial,sans-serif;-webkit-user-select:none;user-select:none}' +
    '#navBack{top:12px;left:12px;display:flex;align-items:center;gap:6px;height:46px;padding:0 18px 0 14px;border:0;border-radius:23px;background:#1565C0;color:#fff;font-size:17px;font-weight:700;cursor:pointer;box-shadow:0 4px 14px rgba(0,0,0,.3)}' +
    '#navBack b{font-size:26px;line-height:1;margin-top:-3px}' +
    '#navBack:active{transform:scale(.95)}' +
    '#zoomBar{right:12px;bottom:16px;display:flex;align-items:center;background:#fff;border-radius:26px;box-shadow:0 4px 16px rgba(0,0,0,.3);overflow:hidden}' +
    '#zoomBar button{width:48px;height:48px;border:0;background:#fff;color:#1565C0;font-size:26px;font-weight:700;cursor:pointer;padding:0;border-radius:0;box-shadow:none;transform:none}' +
    '#zoomBar button:hover{background:#E3F2FD;transform:none;box-shadow:none}' +
    '#zoomBar button:active{background:#BBDEFB}' +
    '#zoomVal{min-width:56px;text-align:center;font-size:15px;font-weight:700;color:#37474F;cursor:pointer}' +
    '@media(max-width:600px){#navBack span{display:none}#navBack{padding:0 14px}}' +
    '@media print{#navBack,#zoomBar{display:none}}';
  document.head.appendChild(css);

  var back = document.createElement('button');
  back.id = 'navBack';
  back.type = 'button';
  back.title = 'Quay lại trang chủ';
  back.setAttribute('aria-label', 'Quay lại trang chủ');
  back.innerHTML = '<b>←</b><span>Trang chủ</span>';
  back.onclick = function () { location.href = 'index.html'; };

  var bar = document.createElement('div');
  bar.id = 'zoomBar';
  bar.innerHTML =
    '<button type="button" id="zoomOut" title="Thu nhỏ" aria-label="Thu nhỏ">−</button>' +
    '<div id="zoomVal" title="Về 100%">100%</div>' +
    '<button type="button" id="zoomIn" title="Phóng to" aria-label="Phóng to">+</button>';

  /* gắn ngoài <body> để nút không bị phóng to theo trang */
  document.documentElement.appendChild(back);
  document.documentElement.appendChild(bar);

  var native = 'zoom' in document.body.style;

  function apply() {
    var b = document.body;
    if (native) {
      b.style.zoom = z;
    } else {
      b.style.transformOrigin = '0 0';
      b.style.transform = 'scale(' + z + ')';
      b.style.width = (100 / z) + '%';
    }
    document.getElementById('zoomVal').textContent = Math.round(z * 100) + '%';
    try { localStorage.setItem(KEY, z); } catch (e) {}
  }
  function set(v) {
    z = Math.round(Math.min(MAX, Math.max(MIN, v)) * 10) / 10;
    apply();
  }

  document.getElementById('zoomIn').onclick = function () { set(z + STEP); };
  document.getElementById('zoomOut').onclick = function () { set(z - STEP); };
  document.getElementById('zoomVal').onclick = function () { set(1); };
  apply();
})();
