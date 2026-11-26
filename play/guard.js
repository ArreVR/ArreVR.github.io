// IsIT web guard: the first script on the page. Browser extensions and userscripts (Tampermonkey and the like) can
// run code in any page, so this keeps them away from the game:
// - WebAssembly (where the game and its memory live) is locked, so nothing can hook it later, and a hook that was
//   put in before this page ran (a memory-editor extension at document_start) is noticed
// - every <script> put into the page is checked: only the game's own files may run
// - fake keyboard / mouse / touch input (made by a script, not by a person) never reaches the game
// The game asks for what was found (Assets/Plugins/WebGL/IsITWeb.jslib) and leaves online play if anything was.
(function () {
  "use strict";
  var toString = Function.prototype.toString;
  var found = [];
  var started = false; // the game asked once: from then on no new scripts at all (blob: ones are the game's loader)

  function flag(reason) { if (found.indexOf(reason) < 0) found.push(reason); }
  function isNative(f) {
    try { return typeof f === "function" && /\{\s*\[native code\]\s*\}\s*$/.test(toString.call(f)); }
    catch (e) { return false; }
  }

  // 1. Hooks put in before this page ran.
  var W = window.WebAssembly;
  var core = {
    "WebAssembly.instantiate": W && W.instantiate,
    "WebAssembly.instantiateStreaming": W && W.instantiateStreaming,
    "WebAssembly.compile": W && W.compile,
    "WebAssembly.Instance": W && W.Instance,
    "WebAssembly.Memory": W && W.Memory,
    "WebAssembly.Module": W && W.Module,
    "Function.toString": toString,
    "Function.call": Function.prototype.call,
    "Function.apply": Function.prototype.apply,
    "Object.defineProperty": Object.defineProperty,
  };
  var bufferGetter = null;
  try { bufferGetter = Object.getOwnPropertyDescriptor(W.Memory.prototype, "buffer").get; } catch (e) { }
  core["WebAssembly.Memory.buffer"] = bufferGetter;
  for (var name in core) if (core[name] && !isNative(core[name])) flag(name + " was hooked");
  if (!W) flag("no WebAssembly");

  // 2. Lock them, so nothing can hook them from now on.
  function lock(obj, key) {
    try { Object.defineProperty(obj, key, { value: obj[key], writable: false, configurable: false }); } catch (e) { }
  }
  if (W) {
    ["instantiate", "instantiateStreaming", "compile", "compileStreaming", "validate", "Instance", "Memory", "Module", "Table", "Global"]
      .forEach(function (k) { if (k in W) lock(W, k); });
    try { Object.defineProperty(W.Memory.prototype, "buffer", { get: bufferGetter, configurable: false }); } catch (e) { }
    ["grow"].forEach(function (k) { lock(W.Memory.prototype, k); });
    lock(window, "WebAssembly");
  }
  lock(Function.prototype, "toString");

  // 3. Scripts put into the page.
  var guardSrc = document.currentScript ? document.currentScript.src : "";
  function own(src) {
    if (!src) return false;
    try {
      var u = new URL(src, location.href);
      return u.origin === location.origin && u.pathname.indexOf(location.pathname.replace(/[^/]*$/, "")) === 0;
    } catch (e) { return false; }
  }
  function checkScript(el) {
    if (!el || el.tagName !== "SCRIPT") return;
    var type = (el.type || "").toLowerCase();
    if (type && type !== "text/javascript" && type !== "module" && type !== "application/javascript") return; // data, not code
    var src = el.src || "";
    if (src === guardSrc || own(src)) return;
    if (!started && src.indexOf("blob:" + location.origin) === 0) return; // the game's own code, unpacked by its loader
    flag(src ? "a script from " + (src.indexOf("blob:") === 0 || src.indexOf("data:") === 0 ? src.slice(0, 5) : src.split("?")[0]) : "a script put into the page");
  }
  Array.prototype.forEach.call(document.getElementsByTagName("script"), checkScript);
  new MutationObserver(function (list) {
    list.forEach(function (m) {
      Array.prototype.forEach.call(m.addedNodes, function (n) {
        if (n.tagName === "SCRIPT") checkScript(n);
        else if (n.getElementsByTagName) Array.prototype.forEach.call(n.getElementsByTagName("script"), checkScript);
      });
    });
  }).observe(document.documentElement, { childList: true, subtree: true });

  // 4. Input made by a script (auto clickers, aim bots, macros) is dropped and noted.
  ["keydown", "keyup", "keypress", "mousedown", "mouseup", "mousemove", "click", "dblclick", "contextmenu", "wheel",
   "pointerdown", "pointerup", "pointermove", "touchstart", "touchmove", "touchend", "gamepadconnected"].forEach(function (type) {
    window.addEventListener(type, function (e) {
      if (e.isTrusted) return;
      e.stopImmediatePropagation();
      e.preventDefault();
      flag("fake " + type.replace(/down|up|move|start|end|press|connected/, "") + " input");
    }, { capture: true, passive: false });
  });

  // 5. Ids of this computer and browser for bans (the server keeps them hashed): a fingerprint of the device that
  // stays the same when the site's storage is cleared or a private window is used, and a mark kept in several places
  // (if one survives a clean-up, the others come back from it).
  function hash(text, seed) {
    var h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed;
    for (var i = 0; i < text.length; i++) {
      var c = text.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (h2 >>> 0).toString(16).padStart(8, "0") + (h1 >>> 0).toString(16).padStart(8, "0");
  }
  function hash32(text) { return hash(text, 1) + hash(text, 7); }
  var gpu = "";
  try {
    var gl = document.createElement("canvas").getContext("webgl");
    var info = gl && gl.getExtension("WEBGL_debug_renderer_info");
    gpu = gl ? (info ? gl.getParameter(info.UNMASKED_VENDOR_WEBGL) + "|" + gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)) : "";
  } catch (e) { }
  var drawn = "";
  try {
    var cv = document.createElement("canvas"); cv.width = 240; cv.height = 40;
    var cx = cv.getContext("2d");
    cx.textBaseline = "top"; cx.font = "16px Arial"; cx.fillStyle = "#f60"; cx.fillRect(10, 1, 60, 20);
    cx.fillStyle = "#069"; cx.fillText("IsIT ☃ web 1.0", 2, 15); cx.fillStyle = "rgba(102,204,0,0.7)"; cx.fillText("IsIT ☃ web 1.0", 4, 17);
    drawn = cv.toDataURL();
  } catch (e) { }
  var n = navigator, s = screen;
  var device = [gpu, n.hardwareConcurrency, n.deviceMemory, s.width + "x" + s.height + "x" + s.colorDepth, n.platform,
    (Intl.DateTimeFormat().resolvedOptions().timeZone || ""), n.maxTouchPoints].join("|");
  var ids = { machine: "web-" + hash32(device + "|" + drawn), board: "webgpu-" + hash32(gpu + "|" + n.hardwareConcurrency + "|" + s.width + "x" + s.height) };
  var mark = null;
  function cookieMark() { var m = document.cookie.match(/(?:^|; )isit_m=([a-z0-9]{32})/); return m ? m[1] : null; }
  try { mark = localStorage.getItem("isit.m"); } catch (e) { }
  if (!/^[a-z0-9]{32}$/.test(mark || "")) mark = cookieMark();
  var fresh = !mark;
  if (fresh) { var r = new Uint8Array(16); crypto.getRandomValues(r); mark = Array.prototype.map.call(r, function (b) { return ("0" + b.toString(16)).slice(-2); }).join(""); }
  function keepMark(m) {
    mark = m;
    try { localStorage.setItem("isit.m", m); } catch (e) { }
    try { document.cookie = "isit_m=" + m + "; max-age=315360000; path=/; SameSite=Lax; Secure"; } catch (e) { }
    try {
      var open = indexedDB.open("isit-m", 1);
      open.onupgradeneeded = function () { open.result.createObjectStore("m"); };
      open.onsuccess = function () { try { open.result.transaction("m", "readwrite").objectStore("m").put(m, "m"); } catch (e) { } };
    } catch (e) { }
  }
  // IndexedDB can survive when the others were cleared: if it has an older mark, that one wins.
  try {
    var read = indexedDB.open("isit-m", 1);
    read.onupgradeneeded = function () { read.result.createObjectStore("m"); };
    read.onsuccess = function () {
      try {
        var get = read.result.transaction("m", "readonly").objectStore("m").get("m");
        get.onsuccess = function () { keepMark(fresh && /^[a-z0-9]{32}$/.test(get.result || "") ? get.result : mark); };
        get.onerror = function () { keepMark(mark); };
      } catch (e) { keepMark(mark); }
    };
    read.onerror = function () { keepMark(mark); };
  } catch (e) { keepMark(mark); }

  // 6. What the game reads (only through this, once; see IsITWeb.jslib).
  var api = Object.freeze({
    scan: function () {
      started = true;
      for (var name in core) if (core[name] && name.indexOf("WebAssembly.") === 0 && name !== "WebAssembly.Memory.buffer"
        && W[name.slice(12)] !== core[name]) flag(name + " was replaced");
      return found.join("; ");
    },
    ids: function () { return JSON.stringify({ machine: ids.machine, board: ids.board, mark: [mark] }); },
  });
  try { Object.defineProperty(window, "isitGuard", { value: api, writable: false, configurable: false, enumerable: false }); }
  catch (e) { flag("the page guard was blocked"); }
})();
