// Loads the web version (the build's file names are in index.html's isit-config). Nothing of the game is put on
// window: scripts on the page can't reach into it.
(function () {
  "use strict";
  var loader = document.getElementById("loader"), fill = document.getElementById("fill"), status = document.getElementById("status");
  var files = JSON.parse(document.getElementById("isit-config").textContent);
  // Phones: the web version is made for a PC browser (mouse and keyboard). The Android app plays far better.
  if (/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) {
    document.getElementById("note").innerHTML = "On a phone the <a href=\"../#download\">Android app</a> plays much better. This web version needs a mouse and keyboard.";
  }
  var hidden = false;
  function ready() {
    if (hidden) return;
    hidden = true;
    loader.style.opacity = 0;
    setTimeout(function () { loader.style.display = "none"; }, 450);
  }
  Object.defineProperty(window, "isitReady", { value: ready, writable: false, configurable: false });
  var config = {
    dataUrl: files.dataUrl,
    frameworkUrl: files.frameworkUrl,
    codeUrl: files.codeUrl,
    streamingAssetsUrl: files.streamingAssetsUrl,
    companyName: files.companyName,
    productName: files.productName,
    productVersion: files.productVersion,
    // Saved builds and drafts are kept in the browser.
    autoSyncPersistentDataPath: true,
    // Sharp on most screens, without drawing 4x the pixels on very dense ones.
    devicePixelRatio: Math.min(window.devicePixelRatio || 1, 1.5),
  };
  if (files.memoryUrl) config.memoryUrl = files.memoryUrl;
  if (files.symbolsUrl) config.symbolsUrl = files.symbolsUrl;
  var script = document.createElement("script");
  script.src = files.loaderUrl;
  script.onload = function () {
    createUnityInstance(document.querySelector("#unity-canvas"), config, function (progress) {
      fill.style.width = Math.round(progress * 100) + "%";
      status.textContent = progress < 0.9 ? "LOADING… " + Math.round(progress * 100) + "%" : "STARTING…";
    }).then(function () {
      // (The game says when its first screen is up; this is just in case.)
      setTimeout(ready, 15000);
    }).catch(function (message) {
      status.textContent = "Couldn't start IsIT: " + message;
    });
  };
  script.onerror = function () { status.textContent = "Couldn't load IsIT. Check your connection and reload the page."; };
  document.body.appendChild(script);
  // Keys the browser would use for itself (scrolling) stay with the game.
  window.addEventListener("keydown", function (e) { if (["Space", "ArrowUp", "ArrowDown", "Tab"].indexOf(e.code) >= 0) e.preventDefault(); });
})();
