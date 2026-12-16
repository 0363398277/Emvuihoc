/* Nghe đọc đoạn văn bản được bôi đen (đa ngôn ngữ, có bảng chọn giọng / tốc độ) */
(function(){
  var hasSynth = ('speechSynthesis' in window) && typeof SpeechSynthesisUtterance !== 'undefined';
  var synth = hasSynth ? window.speechSynthesis : {getVoices: function(){ return []; }, cancel: function(){}, speak: function(){}, speaking: false};

  /*PURE_START*/
  var RE_VI = /[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]/i;
  var VI_SYL = /^(ngh|ng|nh|ph|th|tr|ch|gh|kh|gi|qu|b|c|d|g|h|k|l|m|n|p|r|s|t|v|x)?(a|ai|ao|au|ay|e|eo|i|ia|ie|ieu|iu|o|oa|oai|oao|oay|oe|oi|u|ua|uai|uay|ue|ui|uo|uoi|uu|uy|uya|uye|uyu|y|ye|yeu)(ch|ng|nh|c|m|n|p|t)?$/;
  var LATIN = 'A-Za-z\u00C0-\u024F\u1E00-\u1EFF';
  var RE_EDGE = new RegExp('^[^' + LATIN + ']+|[^' + LATIN + ']+$', 'g');
  var RE_LATIN = new RegExp('[' + LATIN + ']');

  function toSet(s){ var o = {}; s.split(' ').forEach(function(w){ if(w) o[w] = 1; }); return o; }
  /* từ chức năng tiếng Anh gần như chắc chắn là tiếng Anh */
  var EN_STRONG = toSet('the this that these those there here what when where who whom why how which whose is are am was were been being you your yours they them their she her hers his him its our ours we us and or but not of for with from by as if then than have has had will would shall should can could may might must does did done doing goes went gone going get gets got just very too also only always never often sometimes usually every each all some any much many more most my it he be at on up out off about after before over into dont doesnt isnt arent wasnt werent cant wont im ive its hes shes thats whats theres lets');
  /* tên riêng Việt Nam viết không dấu */
  var VN_NAMES = toSet('viet vietnam nam hanoi hue saigon sai gon danang da nang');

  function scriptOf(ch){
    var c = ch.charCodeAt(0);
    if(c >= 0x3040 && c <= 0x30ff) return 'kana';
    if(c >= 0xac00 && c <= 0xd7af) return 'ko';
    if((c >= 0x4e00 && c <= 0x9fff) || (c >= 0x3400 && c <= 0x4dbf)) return 'han';
    if(c >= 0x0400 && c <= 0x04ff) return 'ru';
    if(c >= 0x0e00 && c <= 0x0e7f) return 'th';
    if(c >= 0x0600 && c <= 0x06ff) return 'ar';
    if(c >= 0x0900 && c <= 0x097f) return 'hi';
    if(RE_LATIN.test(ch)) return 'latin';
    return '';
  }

  /* nhãn cho một từ Latin: vi / en / es / de / fr / amb (chưa rõ) / '' (số, ký hiệu) */
  function labelWord(w){
    if(/[ñ¿¡]/i.test(w)) return 'es';
    if(/[äöüß]/i.test(w)) return 'de';
    if(/[çœëïîûÿ]/i.test(w)) return 'fr';
    var core = w.replace(RE_EDGE, '');
    if(!core) return '';
    if(RE_VI.test(core)) return 'vi';
    var lc = core.toLowerCase().replace(/[\u2019']/g, '');
    if(VN_NAMES[lc]) return 'amb';
    if(EN_STRONG[lc]) return 'en';
    if(!VI_SYL.test(lc)) return 'en';
    return 'amb';
  }

  function isVN(w){ return !!VN_NAMES[w.replace(RE_EDGE, '').toLowerCase().replace(/[\u2019']/g, '')]; }

  /* cắt thành các cụm nhỏ ở dấu câu / mũi tên / ngoặc để mỗi cụm nhận diện riêng */
  function splitPieces(s){
    var out = [], cur = '';
    for(var i = 0; i < s.length; i++){
      var c = s.charAt(i), nx = s.charAt(i + 1);
      if(c === '(' && cur.trim()){ out.push(cur); cur = ''; }
      cur += c;
      if(c === '\n' || c === '!' || c === '?' || c === '\u2026' || c === '\u2192' || c === '\u21D2' ||
         c === '\u279C' || c === '\u27A1' || c === '|' || c === ')' ||
         ((c === '.' || c === ':' || c === ';') && (nx === '' || /\s/.test(nx)))){
        out.push(cur); cur = '';
      }
    }
    if(cur) out.push(cur);
    return out;
  }

  /* gán ngôn ngữ cho từng từ trong một cụm Latin */
  function labelPiece(piece){
    if(/[ñ¿¡]/i.test(piece)) return [{t: piece, l: 'es'}];
    if(/[äöüß]/i.test(piece)) return [{t: piece, l: 'de'}];
    if(/[çœëïîûÿ]/i.test(piece)) return [{t: piece, l: 'fr'}];
    var toks = piece.split(/(\s+)/), items = [], words = [];
    toks.forEach(function(t){
      if(!t) return;
      if(/^\s+$/.test(t)){ items.push({t: t, l: ''}); return; }
      var it = {t: t, l: labelWord(t)};
      items.push(it);
      if(it.l) words.push(it);
    });
    var known = words.filter(function(w){ return w.l !== 'amb'; });
    if(!known.length){
      /* toàn từ chưa rõ: >= 4 từ thì coi là tiếng Việt không dấu, ít hơn thì coi là tiếng Anh */
      var allVN = words.length && words.every(function(w){ return isVN(w.t); });
      var base = (allVN || words.length >= 4) ? 'vi' : 'en';
      words.forEach(function(w){ w.l = base; });
    } else {
      var prev = '';
      words.forEach(function(w){
        if(w.l === 'amb'){ w.l = prev || '?'; } else { prev = w.l; }
      });
      words.forEach(function(w){ if(w.l === '?') w.l = known[0].l; });
    }
    return items;
  }

  function newRuns(){
    var runs = [], pending = '';
    return {
      runs: runs,
      push: function(lang, t){
        if(!lang){
          if(runs.length) runs[runs.length - 1].text += t; else pending += t;
          return;
        }
        var last = runs[runs.length - 1];
        if(last && last.lang === lang) last.text += t;
        else { runs.push({lang: lang, text: pending + t}); pending = ''; }
      }
    };
  }

  /* mode: 'auto' hoặc mã ngôn ngữ (vi, en, fr, es, de) để ép đọc phần chữ Latin */
  function plan(text, mode){
    if(text.normalize) text = text.normalize('NFC');
    var hasKana = /[\u3040-\u30ff]/.test(text);
    var segs = [], cur = null, pend = '';
    for(var i = 0; i < text.length; i++){
      var ch = text.charAt(i), sc = scriptOf(ch);
      if(!sc){ if(cur) cur.text += ch; else pend += ch; continue; }
      if(cur && cur.sc === sc){ cur.text += ch; }
      else { cur = {sc: sc, text: pend + ch}; pend = ''; segs.push(cur); }
    }
    var R = newRuns();
    segs.forEach(function(sg){
      var fixed = {kana: 'ja-JP', ko: 'ko-KR', ru: 'ru-RU', th: 'th-TH', ar: 'ar-SA', hi: 'hi-IN'};
      if(sg.sc === 'han'){ R.push(hasKana ? 'ja-JP' : 'zh-CN', sg.text); return; }
      if(fixed[sg.sc]){ R.push(fixed[sg.sc], sg.text); return; }
      /* chữ Latin */
      if(mode && mode !== 'auto'){ R.push(LOCALE[mode] || 'en-US', sg.text); return; }
      splitPieces(sg.text).forEach(function(piece){
        labelPiece(piece).forEach(function(it){ R.push(it.l ? LOCALE[it.l] : '', it.t); });
      });
    });
    return R.runs;
  }
  var LOCALE = {vi: 'vi-VN', en: 'en-US', es: 'es-ES', de: 'de-DE', fr: 'fr-FR'};

  /* cắt nhỏ để trình duyệt không bị ngắt giữa chừng */
  function chunks(s){
    var out = [], MAX = 170, marks = '.!?;:,\u3002\uFF01\uFF1F\uFF1B\uFF1A\uFF0C\u3001';
    s = s.replace(/\s+/g, ' ').trim();
    while(s.length > MAX){
      var seg = s.slice(0, MAX), cut = -1;
      for(var i = 0; i < marks.length; i++){ cut = Math.max(cut, seg.lastIndexOf(marks.charAt(i))); }
      if(cut < 20) cut = seg.lastIndexOf(' ');
      if(cut < 20) cut = MAX - 1;
      out.push(s.slice(0, cut + 1).trim());
      s = s.slice(cut + 1).trim();
    }
    if(s) out.push(s);
    return out;
  }

  function buildItems(text, mode){
    var q = [];
    plan(text, mode).forEach(function(r){
      chunks(r.text.replace(/[\u2192\u279C\u27A1\u21D2\u2022\u2026]/g, ', ')).forEach(function(c){
        if(/[A-Za-z0-9\u00C0-\uFFFF]/.test(c)) q.push({lang: r.lang, text: c});
      });
    });
    return q;
  }
  /*PURE_END*/

  /* ================= Cài đặt người dùng ================= */
  var KEY = 'tts-prefs-v1';
  var LANGS = [
    ['vi', 'Tiếng Việt'], ['en', 'English'], ['zh', '中文'], ['ja', '日本語'], ['ko', '한국어'],
    ['fr', 'Français'], ['es', 'Español'], ['de', 'Deutsch'], ['ru', 'Русский'],
    ['th', 'ไทย'], ['ar', 'العربية'], ['hi', 'हिन्दी']
  ];
  var MODES = [
    ['auto', 'Tự động (nhận diện từng cụm)'], ['vi', 'Luôn đọc Tiếng Việt'], ['en', 'Luôn đọc English'],
    ['fr', 'Luôn đọc Français'], ['es', 'Luôn đọc Español'], ['de', 'Luôn đọc Deutsch']
  ];
  var SAMPLES = {
    vi: 'Xin chào, đây là giọng đọc thử Tiếng Việt.',
    en: 'Hello, this is a sample of the English voice.',
    zh: '你好,这是中文语音测试。',
    ja: 'こんにちは、これは日本語の音声テストです。',
    ko: '안녕하세요, 한국어 음성 테스트입니다.',
    fr: 'Bonjour, ceci est un test de la voix française.',
    es: 'Hola, esta es una prueba de la voz en español.',
    de: 'Hallo, das ist ein Test der deutschen Stimme.',
    ru: 'Здравствуйте, это тест русского голоса.',
    th: 'สวัสดีครับ นี่คือการทดสอบเสียงภาษาไทย',
    ar: 'مرحبا، هذا اختبار للصوت العربي',
    hi: 'नमस्ते, यह हिंदी आवाज़ का परीक्षण है'
  };
  var CODE3 = {vie: 'vi', eng: 'en', zho: 'zh', jpn: 'ja', kor: 'ko', fra: 'fr', spa: 'es', deu: 'de', rus: 'ru', tha: 'th', ara: 'ar', hin: 'hi'};

  var prefs = {mode: 'auto', rate: 0.9, pitch: 1, volume: 1, cfg: 'vi', voices: {}};
  function num(v, lo, hi, d){ v = parseFloat(v); return (isNaN(v) || v < lo || v > hi) ? d : v; }
  function loadPrefs(){
    try{
      var p = JSON.parse(localStorage.getItem(KEY) || '{}') || {};
      if(typeof p.mode === 'string') prefs.mode = p.mode;
      if(typeof p.cfg === 'string') prefs.cfg = p.cfg;
      prefs.rate = num(p.rate, 0.3, 2, prefs.rate);
      prefs.pitch = num(p.pitch, 0, 2, prefs.pitch);
      prefs.volume = num(p.volume, 0, 1, prefs.volume);
      if(p.voices && typeof p.voices === 'object') prefs.voices = p.voices;
    }catch(e){}
  }
  function savePrefs(){ try{ localStorage.setItem(KEY, JSON.stringify(prefs)); }catch(e){} }
  loadPrefs();

  /* ================= Danh sách giọng ================= */
  var voices = [];
  function baseOf(code){
    var b = String(code || '').replace('_', '-').toLowerCase().split('-')[0];
    return CODE3[b] || b;
  }
  function voicesFor(base){
    return voices.filter(function(v){ return baseOf(v.lang) === base; }).sort(function(a, b){
      if(a.localService !== b.localService) return a.localService ? -1 : 1;
      return a.name < b.name ? -1 : (a.name > b.name ? 1 : 0);
    });
  }
  function findVoice(lang){
    var base = baseOf(lang), list = voicesFor(base);
    if(!list.length) return null;
    var want = prefs.voices[base];
    if(want){
      for(var i = 0; i < list.length; i++){ if(list[i].voiceURI === want || list[i].name === want) return list[i]; }
    }
    var exact = lang.toLowerCase();
    for(var j = 0; j < list.length; j++){
      if(String(list[j].lang).replace('_', '-').toLowerCase() === exact) return list[j];
    }
    return list[0];
  }
  var panel = null;
  function loadVoices(){
    voices = synth.getVoices() || [];
    if(panel) refreshPanel();
  }
  loadVoices();
  if('onvoiceschanged' in synth) synth.onvoiceschanged = loadVoices;
  setTimeout(loadVoices, 400);
  setTimeout(loadVoices, 1500);

  /* ================= Giao diện ================= */
  var root = document.createElement('div');
  root.setAttribute('data-tts-ui', '1');
  root.setAttribute('contenteditable', 'false');
  var css = document.createElement('style');
  css.setAttribute('data-tts-ui', '1');
  css.textContent =
    '.ttsx-g{position:fixed;display:none;z-index:2147483647;gap:6px;}' +
    '.ttsx-b{width:40px;height:40px;border-radius:50%;border:0;background:#1565c0;color:#fff;font-size:20px;line-height:40px;padding:0;margin:0;cursor:pointer;box-shadow:0 4px 12px rgba(0,0,0,.35);user-select:none;-webkit-user-select:none;font-family:Arial,sans-serif;}' +
    '.ttsx-b.alt{background:#455a64;}' +
    '.ttsx-p{position:fixed;display:none;z-index:2147483647;right:12px;bottom:12px;width:340px;max-width:calc(100vw - 24px);max-height:82vh;overflow:auto;background:#fff;color:#222;border-radius:12px;box-shadow:0 10px 30px rgba(0,0,0,.35);padding:14px;font:14px/1.4 Arial,sans-serif;box-sizing:border-box;}' +
    '.ttsx-p *{box-sizing:border-box;font-family:Arial,sans-serif;}' +
    '.ttsx-h{display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;font-size:15px;}' +
    '.ttsx-p .ttsx-h{position:sticky;top:-14px;background:#fff;margin:-14px -14px 8px;padding:14px 14px 6px;z-index:1;}' +
    '.ttsx-ld{position:relative;color:transparent!important;}' +
    '.ttsx-ld::after,.ttsx-wait::before{content:"";width:18px;height:18px;border:3px solid rgba(128,128,128,.35);border-top-color:#ffb300;border-radius:50%;animation:ttsx-spin .8s linear infinite;box-sizing:border-box;}' +
    '.ttsx-ld::after{position:absolute;left:calc(50% - 9px);top:calc(50% - 9px);}' +
    '.ttsx-wait::before{display:inline-block;vertical-align:middle;margin-right:8px;}' +
    '@keyframes ttsx-spin{to{transform:rotate(360deg);}}' +
    '.ttsx-x{border:0;background:#eceff1;border-radius:6px;width:28px;height:28px;cursor:pointer;font-size:14px;}' +
    '.ttsx-p label{display:block;margin:10px 0 0;font-size:13px;color:#455a64;font-weight:bold;}' +
    '.ttsx-p select{display:block;width:100%;margin-top:4px;padding:7px;border:1px solid #b0bec5;border-radius:6px;font-size:14px;background:#fff;color:#222;}' +
    '.ttsx-p input[type=range]{display:block;width:100%;margin:6px 0 0;}' +
    '.ttsx-n{margin-top:8px;padding:8px;border-radius:6px;background:#fff3e0;color:#7a4300;font-size:12.5px;display:none;}' +
    '.ttsx-r{display:flex;gap:8px;margin-top:14px;}' +
    '.ttsx-r button{flex:1;padding:9px;border:0;border-radius:6px;background:#1565c0;color:#fff;font-size:14px;cursor:pointer;}' +
    '.ttsx-r button.alt{background:#eceff1;color:#222;}' +
    '.ttsx-t{position:fixed;z-index:2147483647;left:50%;bottom:70px;transform:translateX(-50%);max-width:88vw;background:#37474f;color:#fff;padding:10px 14px;border-radius:8px;font:13px/1.4 Arial,sans-serif;box-shadow:0 4px 14px rgba(0,0,0,.4);display:none;}' +
    '.ttsx-b.tr{background:#2e7d32;font-size:19px;}' +
    '.ttsx-p.ttsx-tr{right:auto;left:12px;}' +
    '.ttsx-trsrc{margin:2px 0 0;padding:8px 10px;border-radius:8px;background:#eceff1;color:#455a64;font-size:13px;max-height:80px;overflow:auto;white-space:pre-wrap;word-break:break-word;}' +
    '.ttsx-trout{margin-top:10px;padding:10px;border-radius:8px;background:#e8f5e9;color:#1b5e20;font-size:16px;line-height:1.5;max-height:34vh;overflow:auto;white-space:pre-wrap;word-break:break-word;}' +
    '.ttsx-trout.err{background:#ffebee;color:#b71c1c;font-size:13.5px;}';
  document.head.appendChild(css);

  var group = document.createElement('div');
  group.className = 'ttsx-g';
  var btn = document.createElement('button');
  btn.type = 'button'; btn.className = 'ttsx-b'; btn.textContent = '\uD83D\uDD0A'; btn.title = 'Nghe đọc đoạn đã chọn';
  var gear = document.createElement('button');
  gear.type = 'button'; gear.className = 'ttsx-b alt'; gear.textContent = '\u2699'; gear.title = 'Cài đặt giọng đọc (ngôn ngữ, giọng, tốc độ...)';
  group.appendChild(btn); group.appendChild(gear);

  panel = document.createElement('div');
  panel.className = 'ttsx-p';
  panel.innerHTML =
    '<div class="ttsx-h"><b>\uD83D\uDD0A Cài đặt giọng đọc</b><button type="button" class="ttsx-x" data-a="close">\u2715</button></div>' +
    '<label>Nhận diện ngôn ngữ<select data-k="mode"></select></label>' +
    '<label>Chỉnh giọng cho ngôn ngữ<select data-k="cfg"></select></label>' +
    '<label>Giọng đọc<select data-k="voice"></select></label>' +
    '<div class="ttsx-n" data-k="note"></div>' +
    '<label>Tốc độ: <span data-k="rv"></span><input type="range" data-k="rate" min="0.5" max="1.5" step="0.05"></label>' +
    '<label>Cao độ (chỉ giọng trong máy): <span data-k="pv"></span><input type="range" data-k="pitch" min="0.5" max="1.5" step="0.1"></label>' +
    '<label>Âm lượng: <span data-k="vv"></span><input type="range" data-k="volume" min="0" max="1" step="0.05"></label>' +
    '<div class="ttsx-r"><button type="button" data-a="test">\u25B6 Nghe thử</button><button type="button" class="alt" data-a="reset">Đặt lại</button></div>';

  var toastEl = document.createElement('div');
  toastEl.className = 'ttsx-t';

  root.appendChild(group); root.appendChild(panel); root.appendChild(toastEl);
  document.documentElement.appendChild(root); /* ngoài <body> để không bị phóng to theo trang */

  function $k(k){ return panel.querySelector('[data-k="' + k + '"]'); }
  function opt(sel, value, label, selected){
    var o = document.createElement('option');
    o.value = value; o.textContent = label; if(selected) o.selected = true;
    sel.appendChild(o);
  }

  var VI_HELP = 'Máy chưa có giọng Tiếng Việt nên tool tự dùng giọng online Google (cần Internet). Muốn đọc không cần mạng: mở bằng Microsoft Edge (có giọng "HoaiMy", "NamMinh") hoặc cài giọng Tiếng Việt trong cài đặt giọng nói (Text-to-speech) của hệ điều hành rồi tải lại trang.';

  function refreshPanel(){
    var selMode = $k('mode'), selCfg = $k('cfg'), selVoice = $k('voice');
    selMode.innerHTML = ''; selCfg.innerHTML = ''; selVoice.innerHTML = '';
    MODES.forEach(function(m){ opt(selMode, m[0], m[1], prefs.mode === m[0]); });
    LANGS.forEach(function(l){
      var n = voicesFor(l[0]).length;
      opt(selCfg, l[0], l[1] + ' \u00B7 ' + (n ? n + ' giọng' : 'chưa có giọng'), prefs.cfg === l[0]);
    });
    var list = voicesFor(prefs.cfg), cur = prefs.voices[prefs.cfg] || '';
    opt(selVoice, '', '\u2699\uFE0F Tự chọn (khuyên dùng)', !cur);
    list.forEach(function(v){
      opt(selVoice, v.voiceURI || v.name, '\uD83D\uDDA5\uFE0F ' + v.name + ' (' + v.lang + ')', cur && (cur === v.voiceURI || cur === v.name));
    });
    opt(selVoice, 'online', '\u2601\uFE0F Giọng online Google (cần Internet)', cur === 'online');
    var note = $k('note');
    if(!voices.length){ note.textContent = 'Không thấy giọng nào trong máy nên tool dùng giọng online Google (cần Internet).'; note.style.display = 'block'; }
    else if(!list.length){
      note.textContent = prefs.cfg === 'vi' ? VI_HELP : 'Máy chưa có giọng ' + langName(prefs.cfg) + ' nên tool tự dùng giọng online Google (cần Internet).';
      note.style.display = 'block';
    } else { note.style.display = 'none'; }
    $k('rate').value = prefs.rate; $k('pitch').value = prefs.pitch; $k('volume').value = prefs.volume;
    $k('rv').textContent = prefs.rate.toFixed(2) + '\u00D7';
    $k('pv').textContent = prefs.pitch.toFixed(1);
    $k('vv').textContent = Math.round(prefs.volume * 100) + '%';
  }

  var toastTimer = null, warned = {};
  function toast(msg){
    toastEl.textContent = msg; toastEl.style.display = 'block';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function(){ toastEl.style.display = 'none'; }, 6000);
  }

  /* ================= Phát âm ================= */
  var TL = {vi: 'vi', en: 'en', zh: 'zh-CN', ja: 'ja', ko: 'ko', fr: 'fr', es: 'es', de: 'de', ru: 'ru', th: 'th', ar: 'ar', hi: 'hi'};
  var session = 0, speaking = false, lastText = '', timer = null, held = [], replay = null, panelOpen = false, curAudio = null, loading = false;

  function langName(b){
    for(var i = 0; i < LANGS.length; i++){ if(LANGS[i][0] === b) return LANGS[i][1]; }
    return b;
  }
  function setIcon(){
    btn.textContent = speaking ? '\u23F9' : '\uD83D\uDD0A';
    var wait = speaking && loading;
    btn.title = wait ? 'Đang tải âm thanh… (bấm để hủy)' : (speaking ? 'Dừng đọc' : 'Nghe đọc đoạn đã chọn');
    [btn, root.querySelector('[data-a="trspeak"]'), root.querySelector('[data-a="test"]')].forEach(function(el){
      if(el) el.classList.toggle('ttsx-ld', wait);
    });
  }
  function setLoading(v){ loading = v; setIcon(); }
  function stopNow(){
    session++;
    try{ synth.cancel(); }catch(e){}
    if(curAudio){ try{ curAudio.pause(); }catch(e){} curAudio = null; }
    speaking = false; loading = false; held = []; setIcon();
  }
  /* iOS/Safari: "mở khóa" âm thanh ngay trong lúc bấm nút */
  function unlock(){
    if(!hasSynth) return;
    try{ var u = new SpeechSynthesisUtterance(' '); u.volume = 0; synth.speak(u); }catch(e){}
  }

  /* chọn giọng trong máy hay giọng online cho một ngôn ngữ */
  function engineFor(lang){
    var base = baseOf(lang);
    if(prefs.voices[base] === 'online') return {online: true};
    var v = hasSynth ? findVoice(lang) : null;
    return v ? {voice: v} : {online: true};
  }

  /* giọng online Google (cần Internet).
     Trên GitHub Pages (và mọi web https khác), Google từ chối vì trang gửi kèm Referer,
     nên khi phát ta tạm đặt referrer = no-referrer và thử lần lượt 2 địa chỉ. */
  function playOnline(item, my, done){
    var base = baseOf(item.lang), tl = encodeURIComponent(TL[base] || base), q = encodeURIComponent(item.text);
    var urls = [
      'https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&total=1&idx=0&textlen=' + item.text.length + '&tl=' + tl + '&q=' + q,
      'https://translate.googleapis.com/translate_tts?ie=UTF-8&client=gtx&tl=' + tl + '&q=' + q
    ];
    var k = 0;
    function attempt(){
      var finished = false, a = new Audio(), meta = document.createElement('meta');
      meta.name = 'referrer'; meta.content = 'no-referrer'; meta.setAttribute('data-tts-ui', '1');
      document.head.appendChild(meta);
      function fin(ok){
        if(finished) return; finished = true;
        if(meta.parentNode) meta.parentNode.removeChild(meta);
        if(curAudio === a) curAudio = null;
        if(my !== session) return;
        if(ok){ done(true); return; }
        if(++k < urls.length){ attempt(); return; }
        toast('Không phát được giọng online. Hãy kiểm tra Internet, hoặc mở bằng Microsoft Edge / cài giọng Tiếng Việt trong máy.');
        done(false);
      }
      a.volume = prefs.volume;
      a.playbackRate = Math.min(2, Math.max(0.5, prefs.rate / 0.9));
      a.onplaying = function(){ if(my === session) setLoading(false); };
      a.onwaiting = function(){ if(my === session) setLoading(true); };
      a.onended = function(){ fin(true); };
      a.onerror = function(){ fin(false); };
      curAudio = a;
      a.src = urls[k];
      var pr = a.play();
      if(pr && pr.catch){
        pr.catch(function(err){
          if(my !== session) return;
          if(err && err.name === 'NotAllowedError'){ k = urls.length; toast('Trình duyệt chặn tự phát âm thanh, hãy bấm nút \uD83D\uDD0A thêm lần nữa.'); }
          fin(false);
        });
      }
    }
    attempt();
  }

  /* giọng có trong máy; lỗi hoặc không phát được thì chuyển sang online */
  function playLocal(item, voice, my, done, fail){
    var u = new SpeechSynthesisUtterance(item.text), started = false, finished = false, g1 = null, g2 = null;
    u.voice = voice;
    u.lang = voice.lang ? String(voice.lang).replace('_', '-') : item.lang;
    u.rate = prefs.rate; u.pitch = prefs.pitch; u.volume = prefs.volume;
    function clear(){ clearTimeout(g1); clearTimeout(g2); }
    function fin(){ if(finished) return; finished = true; clear(); if(my === session) done(); }
    function bad(){
      if(finished) return; finished = true; clear();
      if(my === session){ try{ synth.cancel(); }catch(e){} fail(); }
    }
    u.onstart = function(){ started = true; if(my === session) setLoading(false); };
    u.onend = fin;
    u.onerror = function(e){
      if(e && (e.error === 'canceled' || e.error === 'interrupted')) fin(); else bad();
    };
    held.push(u);
    g1 = setTimeout(function(){ if(!started && !synth.speaking) bad(); }, 2500);
    g2 = setTimeout(fin, 8000 + item.text.length * 250 / Math.max(prefs.rate, 0.3));
    synth.speak(u);
  }

  /* đọc lần lượt từng cụm để giọng trong máy và giọng online nối đúng thứ tự */
  function runQueue(items, my){
    var i = 0;
    function next(ok){
      if(my !== session) return;
      if(ok === false || i >= items.length){ speaking = false; loading = false; setIcon(); return; }
      var item = items[i++], eng = engineFor(item.lang);
      setLoading(true);
      if(eng.voice){
        playLocal(item, eng.voice, my, function(){ next(true); }, function(){ playOnline(item, my, next); });
      } else {
        playOnline(item, my, next);
      }
    }
    next(true);
  }

  function playItems(items){
    stopNow();
    if(!items.length) return;
    var my = session;
    speaking = true; loading = true; setIcon();
    unlock();
    items.forEach(function(it){
      var b = baseOf(it.lang);
      if(voices.length && !voicesFor(b).length && prefs.voices[b] !== 'online' && !warned[b]){
        warned[b] = 1;
        toast('Máy chưa có giọng ' + langName(b) + ', đang dùng giọng online (cần Internet).');
      }
    });
    /* đợi một nhịp sau cancel() để Chrome không bỏ qua lệnh đọc */
    setTimeout(function(){ if(my === session) runQueue(items, my); }, 120);
  }

  function speakText(text){
    replay = function(){ speakText(text); };
    playItems(buildItems(text, prefs.mode));
  }
  function speakSample(){
    var lang = prefs.cfg, text = SAMPLES[lang] || SAMPLES.en;
    var locale = {vi: 'vi-VN', en: 'en-US', zh: 'zh-CN', ja: 'ja-JP', ko: 'ko-KR', fr: 'fr-FR', es: 'es-ES', de: 'de-DE', ru: 'ru-RU', th: 'th-TH', ar: 'ar-SA', hi: 'hi-IN'}[lang] || 'en-US';
    replay = speakSample;
    playItems([{lang: locale, text: text}]);
  }

  /* ================= Vị trí nút nổi ================= */
  function place(){
    var s = window.getSelection(), t = '';
    if(s && s.rangeCount && !s.isCollapsed){
      if(root.contains(s.anchorNode)) return;
      t = s.toString().trim();
    }
    if(!t){ if(!speaking && !panelOpen && !trOpen) group.style.display = 'none'; return; }
    lastText = t;
    var range = s.getRangeAt(0), rects = range.getClientRects();
    var r = rects.length ? rects[rects.length - 1] : range.getBoundingClientRect();
    var x = Math.min(Math.max(r.right - 20, 8), window.innerWidth - 144);
    var y = r.bottom + 8;
    if(y > window.innerHeight - 48) y = Math.max(r.top - 48, 8);
    group.style.left = x + 'px';
    group.style.top = y + 'px';
    group.style.display = 'flex';
  }
  function later(){ clearTimeout(timer); timer = setTimeout(place, 120); }

  function openPanel(open){
    panelOpen = open;
    panel.style.display = open ? 'block' : 'none';
    if(open){ closeTr(); toastEl.style.display = 'none'; if(!voices.length) loadVoices(); refreshPanel(); }
    else later();
  }

  /* ================= Sự kiện ================= */
  function press(el, fn){
    el.addEventListener('mousedown', function(e){ e.preventDefault(); });
    el.addEventListener('pointerdown', function(e){ e.preventDefault(); e.stopPropagation(); fn(); });
    el.addEventListener('click', function(e){ e.preventDefault(); });
  }
  press(btn, function(){
    if(speaking){ stopNow(); }
    else if(lastText){ speakText(lastText); }
  });
  press(gear, function(){ openPanel(!panelOpen); });


  /* ================= Dịch đoạn đã chọn ================= */
  var TR_LANGS = [['vi','Tiếng Việt','vi-VN'],['en','Tiếng Anh','en-GB'],['zh-CN','Tiếng Trung','zh-CN'],['ja','Tiếng Nhật','ja-JP'],['ko','Tiếng Hàn','ko-KR'],['th','Tiếng Thái','th-TH'],['fr','Tiếng Pháp','fr-FR'],['de','Tiếng Đức','de-DE'],['es','Tiếng Tây Ban Nha','es-ES'],['ru','Tiếng Nga','ru-RU']];
  var TR_MAX = 1500;
  var trOpen = false, trToken = 0, trSrc = '', trOutText = '', trOutLang = 'vi', trPref = 'vi';
  try{ trPref = localStorage.getItem('ttsxTrTo') || 'vi'; }catch(e){}

  var trBtn = document.createElement('button');
  trBtn.type = 'button'; trBtn.className = 'ttsx-b tr'; trBtn.textContent = '\uD83C\uDF10'; trBtn.title = 'Dịch đoạn đã chọn';
  group.insertBefore(trBtn, gear);

  var trCard = document.createElement('div');
  trCard.className = 'ttsx-p ttsx-tr';
  trCard.innerHTML =
    '<div class="ttsx-h"><b>\uD83C\uDF10 Dịch</b><button type="button" class="ttsx-x" data-a="trclose">\u2715</button></div>' +
    '<div class="ttsx-trsrc" data-k="trsrc"></div>' +
    '<label>Dịch sang<select data-k="trto"></select></label>' +
    '<div class="ttsx-trout" data-k="trout"></div>' +
    '<div class="ttsx-r"><button type="button" data-a="trspeak">\uD83D\uDD0A Nghe bản dịch</button><button type="button" class="alt" data-a="trcopy">\uD83D\uDCCB Chép</button></div>';
  root.appendChild(trCard);
  function $t(k){ return trCard.querySelector('[data-k="' + k + '"]'); }
  var trSel = $t('trto');
  TR_LANGS.forEach(function(l){ opt(trSel, l[0], l[1], l[0] === trPref); });

  function trDetect(t){
    if(/[\u3040-\u30ff]/.test(t)) return 'ja';
    if(/[\uac00-\ud7af]/.test(t)) return 'ko';
    if(/[\u4e00-\u9fff]/.test(t)) return 'zh-CN';
    if(/[\u0e00-\u0e7f]/.test(t)) return 'th';
    if(/[\u0400-\u04ff]/.test(t)) return 'ru';
    if(RE_VI.test(t)) return 'vi';
    return 'en';
  }
  function trLocale(c){ for(var i = 0; i < TR_LANGS.length; i++) if(TR_LANGS[i][0] === c) return TR_LANGS[i][2]; return 'en-US'; }
  function trDecode(s){ var d = document.createElement('textarea'); d.innerHTML = s; return d.value; }

  function viaMyMemory(text, src, dst){
    return fetch('https://api.mymemory.translated.net/get?q=' + encodeURIComponent(text) + '&langpair=' + encodeURIComponent(src + '|' + dst))
      .then(function(r){ return r.json(); })
      .then(function(j){
        if(String(j.responseStatus) !== '200') throw new Error('mymemory ' + j.responseStatus);
        var o = trDecode((j.responseData && j.responseData.translatedText) || '');
        if(!o || /MYMEMORY WARNING/i.test(o)) throw new Error('mymemory quota');
        return o;
      });
  }
  function viaGoogle(text, src, dst){
    return fetch('https://translate.googleapis.com/translate_a/single?client=gtx&sl=' + encodeURIComponent(src) + '&tl=' + encodeURIComponent(dst) + '&dt=t&q=' + encodeURIComponent(text))
      .then(function(r){ if(!r.ok) throw new Error('google ' + r.status); return r.json(); })
      .then(function(j){ return j[0].map(function(x){ return x[0]; }).join(''); });
  }
  function trTranslate(text, src, dst){
    var net = true;
    function tryFn(fn){
      return fn(text, src, dst).catch(function(e){ if(!(e instanceof TypeError)) net = false; throw e; });
    }
    return tryFn(viaMyMemory).catch(function(){
      return tryFn(viaGoogle);
    }).catch(function(){
      throw new Error(net ? 'Không kết nối được dịch vụ dịch: mất mạng, hoặc bị tiện ích chặn quảng cáo / mạng chặn.' : 'Không dịch được: dịch vụ đang từ chối hoặc hết lượt hôm nay. Hãy thử lại sau.');
    });
  }

  function closeTr(){
    if(!trOpen) return;
    trOpen = false; trToken++; trBusy(false);
    trCard.style.display = 'none';
    later();
  }
  function trBusy(v){
    trBtn.classList.toggle('ttsx-ld', v);
    $t('trout').classList.toggle('ttsx-wait', v);
  }
  function showOut(text, isErr){
    var o = $t('trout');
    o.textContent = text; o.className = 'ttsx-trout' + (isErr ? ' err' : '');
    trBusy(false);
  }
  function runTr(){
    if(!trSrc) return;
    var from = trDetect(trSrc), to = trSel.value;
    if(from === to){ to = (from === 'vi') ? 'en' : 'vi'; trSel.value = to; }
    var my = ++trToken;
    trOutText = ''; showOut('Đang dịch…'); trBusy(true);
    trTranslate(trSrc, from, to).then(function(out){
      if(my !== trToken) return;
      trOutText = out; trOutLang = to; showOut(out);
    }).catch(function(e){
      if(my !== trToken) return;
      showOut(e.message, true);
    });
  }
  function openTr(){
    if(!lastText) return;
    if(panelOpen) openPanel(false);
    var t = lastText;
    if(t.length > TR_MAX){ t = t.slice(0, TR_MAX); toast('Đoạn dài quá, chỉ dịch ' + TR_MAX + ' ký tự đầu.'); }
    trSrc = t;
    trSel.value = (trDetect(t) === trPref) ? (trPref === 'vi' ? 'en' : 'vi') : trPref;
    $t('trsrc').textContent = t;
    trOpen = true;
    trCard.style.display = 'block';
    runTr();
  }

  press(trBtn, function(){ openTr(); });
  trCard.addEventListener('click', function(e){
    var a = e.target && e.target.getAttribute ? e.target.getAttribute('data-a') : null;
    if(a === 'trclose') closeTr();
    else if(a === 'trspeak'){
      if(!trOutText) return;
      var txt = trOutText, lg = trOutLang;
      replay = function(){ playItems([{lang: trLocale(lg), text: txt}]); };
      replay();
    } else if(a === 'trcopy'){
      if(!trOutText) return;
      try{ navigator.clipboard.writeText(trOutText).then(function(){ toast('Đã chép bản dịch.'); }, function(){ toast('Không chép được, hãy bôi đen và Ctrl+C.'); }); }
      catch(err){ toast('Không chép được, hãy bôi đen và Ctrl+C.'); }
    }
  });
  trCard.addEventListener('change', function(e){
    if(e.target === trSel){
      trPref = trSel.value;
      try{ localStorage.setItem('ttsxTrTo', trPref); }catch(err){}
      runTr();
    }
  });
  ['mouseup', 'keyup', 'touchend'].forEach(function(n){
    trCard.addEventListener(n, function(e){ e.stopPropagation(); });
  });
  document.addEventListener('keydown', function(e){ if(e.key === 'Escape'){ closeTr(); if(panelOpen) openPanel(false); } });
  document.addEventListener('pointerdown', function(e){ if(panelOpen && !root.contains(e.target)) openPanel(false); });

  var restartTimer = null;
  function changed(restart){
    savePrefs();
    if(restart && speaking && replay){
      clearTimeout(restartTimer);
      restartTimer = setTimeout(function(){ if(replay) replay(); }, 250);
    }
  }
  panel.addEventListener('click', function(e){
    var a = e.target && e.target.getAttribute ? e.target.getAttribute('data-a') : null;
    if(a === 'close') openPanel(false);
    else if(a === 'test') speakSample();
    else if(a === 'reset'){
      prefs.mode = 'auto'; prefs.rate = 0.9; prefs.pitch = 1; prefs.volume = 1; prefs.voices = {};
      refreshPanel(); changed(true);
    }
  });
  panel.addEventListener('input', function(e){
    var k = e.target && e.target.getAttribute ? e.target.getAttribute('data-k') : null;
    if(k === 'rate' || k === 'pitch' || k === 'volume'){
      prefs[k] = parseFloat(e.target.value);
      $k('rv').textContent = prefs.rate.toFixed(2) + '\u00D7';
      $k('pv').textContent = prefs.pitch.toFixed(1);
      $k('vv').textContent = Math.round(prefs.volume * 100) + '%';
      changed(true);
    }
  });
  panel.addEventListener('change', function(e){
    var k = e.target && e.target.getAttribute ? e.target.getAttribute('data-k') : null;
    if(k === 'mode'){ prefs.mode = e.target.value; changed(true); }
    else if(k === 'cfg'){ prefs.cfg = e.target.value; refreshPanel(); changed(false); }
    else if(k === 'voice'){
      if(e.target.value) prefs.voices[prefs.cfg] = e.target.value; else delete prefs.voices[prefs.cfg];
      changed(false);
      speakSample();
    }
  });
  ['mouseup', 'keyup', 'touchend'].forEach(function(n){
    panel.addEventListener(n, function(e){ e.stopPropagation(); });
  });

  document.addEventListener('mouseup', later);
  document.addEventListener('keyup', later);
  document.addEventListener('touchend', later);
  document.addEventListener('selectionchange', later);
  window.addEventListener('scroll', later, true);
  window.addEventListener('resize', later);
  window.addEventListener('beforeunload', function(){ try{ synth.cancel(); }catch(e){} });
})();
