/* Standalone adapter. Inside Claude the page gets window.claude.use('sample' | 'dictation') for free.
   On your own site this file provides the same two calls:
   - sample     -> POST /api/claude (your serverless function, API key stays on the server)
   - dictation  -> the browser's built-in speech recognition (Chrome and Edge work best) */
(function () {
  if (window.claude && window.claude.use) return;

  var MAX_IMAGES = 3;

  function tolerantJson(text) {
    var t = String(text || '').trim();
    try { return JSON.parse(t); } catch (e) {}
    var fence = /```(?:json)?\s*([\s\S]*?)```/i.exec(t);
    if (fence) { try { return JSON.parse(fence[1].trim()); } catch (e) {} }
    var a = t.search(/[\[{]/), b = Math.max(t.lastIndexOf('}'), t.lastIndexOf(']'));
    if (a >= 0 && b > a) { try { return JSON.parse(t.slice(a, b + 1)); } catch (e) {} }
    throw new Error('no json');
  }

  function prepImage(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        var max = 1600, w = img.naturalWidth, h = img.naturalHeight;
        var s = Math.min(1, max / Math.max(w, h));
        w = Math.max(1, Math.round(w * s)); h = Math.max(1, Math.round(h * s));
        var c = document.createElement('canvas'); c.width = w; c.height = h;
        c.getContext('2d').drawImage(img, 0, 0, w, h);
        URL.revokeObjectURL(url);
        c.toBlob(function (blob) {
          if (!blob) return reject({ code: 'image_rejected', message: 'encode failed' });
          var fr = new FileReader();
          fr.onload = function () { resolve({ type: 'image/jpeg', data: String(fr.result).split(',')[1] }); };
          fr.onerror = function () { reject({ code: 'image_rejected', message: 'read failed' }); };
          fr.readAsDataURL(blob);
        }, 'image/jpeg', 0.82);
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject({ code: 'image_rejected', message: 'decode failed' }); };
      img.src = url;
    });
  }

  async function call(prompt, opts) {
    opts = opts || {};
    var images = [];
    if (opts.images) {
      var list = Array.isArray(opts.images) ? opts.images : Array.from(opts.images);
      images = await Promise.all(list.slice(0, MAX_IMAGES).map(prepImage));
    }
    var r, d;
    try {
      r = await fetch('/api/claude', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ prompt: String(prompt), images: images }),
        signal: opts.signal
      });
      if (r.ok) d = await r.json();
    } catch (e) {
      if (e && e.name === 'AbortError') throw { code: 'cancelled', message: 'cancelled' };
      throw { code: 'upstream_error', message: 'network' };
    }
    if (!r.ok) {
      var code = r.status === 429 ? 'rate_limited' : r.status === 413 ? 'prompt_too_large' : 'upstream_error';
      throw { code: code, message: 'HTTP ' + r.status };
    }
    if (!d || !d.text) throw { code: 'empty_completion', message: 'empty' };
    return d;
  }

  async function sample(input, opts) {
    var prompt = Array.isArray(input) ? input.map(function (m) { return m.content; }).join('\n\n') : input;
    var d = await call(prompt, opts);
    return { text: d.text, truncated: !!d.truncated, modelTierApplied: 'default' };
  }
  sample.json = async function (input, opts) {
    var prompt = Array.isArray(input) ? input.map(function (m) { return m.content; }).join('\n\n') : input;
    var d = await call(prompt, opts);
    try { return tolerantJson(d.text); } catch (e) { throw { code: 'invalid_json', message: 'bad json', text: d.text }; }
  };
  sample.limits = async function () {
    var lim = { maxPromptBytes: 30000 };
    try {                                   // the server says whether a vision model is configured
      var r = await fetch('/api/claude');
      var d = r.ok ? await r.json() : null;
      if (d && d.vision) lim.images = { maxCount: MAX_IMAGES, maxInputBytes: 20000000, mediaTypes: ['image/jpeg', 'image/png', 'image/webp'] };
    } catch (e) {}
    return lim;
  };

  function makeDictation() {
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return null;
    var rec = null, state = 'idle', lastReason = null;
    var fin = [], par = [], sts = [];
    function emit(list, v) { list.slice().forEach(function (f) { try { f(v); } catch (e) {} }); }
    function setState(s, reason) { state = s; emit(sts, { state: s, reason: reason }); }
    function sub(list, f) { list.push(f); return function () { var i = list.indexOf(f); if (i >= 0) list.splice(i, 1); }; }
    return {
      start: function () {
        return new Promise(function (resolve, reject) {
          if (rec) { resolve(); return; }
          var started = false;
          rec = new SR();
          rec.lang = navigator.language || 'en-IN';
          rec.continuous = true; rec.interimResults = true;
          rec.onstart = function () { started = true; setState('listening'); resolve(); };
          rec.onresult = function (ev) {
            var interim = '';
            for (var i = ev.resultIndex; i < ev.results.length; i++) {
              var r = ev.results[i], t = r[0].transcript;
              if (r.isFinal) emit(fin, { text: (t.charAt(0) === ' ' ? '' : ' ') + t });
              else interim += t;
            }
            emit(par, { text: interim });
          };
          rec.onerror = function (e) {
            lastReason = (e.error === 'not-allowed' || e.error === 'service-not-allowed') ? 'not_granted' : 'upstream_error';
            if (!started) reject({ code: lastReason, message: e.error });
          };
          rec.onend = function () {
            rec = null; emit(par, { text: '' });
            var why = lastReason || 'stopped'; lastReason = null;
            setState('idle', why);
            if (!started) reject({ code: 'stopped', message: 'stopped' });
          };
          setState('starting');
          try { rec.start(); } catch (e) { rec = null; setState('idle', 'upstream_error'); reject({ code: 'upstream_error', message: 'start failed' }); }
        });
      },
      stop: function () {
        return new Promise(function (resolve) {
          if (!rec) { resolve(); return; }
          var prev = rec.onend;
          rec.onend = function () { if (prev) prev.apply(this, arguments); resolve(); };
          try { rec.stop(); } catch (e) { resolve(); }
        });
      },
      active: function () { return state !== 'idle'; },
      onFinal: function (f) { return sub(fin, f); },
      onPartial: function (f) { return sub(par, f); },
      onState: function (f) { return sub(sts, f); }
    };
  }

  var dictation = makeDictation();
  window.claude = {
    use: async function (name) {
      if (name === 'sample') return sample;
      if (name === 'dictation') return dictation;
      return null;
    }
  };
})();
