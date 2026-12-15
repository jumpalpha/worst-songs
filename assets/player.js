/* Song-to-song playback for Worst Song Ever pages (works with video.js for songs with a full music video).
   Keeps ONE <audio> element and swaps songs in place, so the next song can start with sound
   (phone browsers block sound on a freshly loaded page). Falls back to normal links if anything fails. */
(function () {
  var ORDER = window.WSE_ORDER || [], PATH = window.WSE_PATH || "";
  var player = document.getElementById("player");
  if (!player || !ORDER.length || !window.fetch || !window.DOMParser) return;

  var store = {
    get: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: function (k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  };
  var COUNT = 6, timer = null, busy = false;

  function cur() { return +document.body.dataset.slug; }
  function idx(n) { for (var i = 0; i < ORDER.length; i++) if (ORDER[i][0] === n) return i; return -1; }
  function autoOn() { return store.get("wse-auto") !== "off"; }
  function shuffleOn() { return store.get("wse-shuffle") === "on"; }
  // Shuffle: random pick, skipping the songs heard most recently so repeats stay rare.
  var recent = [];
  function remember(n) { recent = recent.filter(function (x) { return x !== n; }); recent.push(n); if (recent.length > Math.floor(ORDER.length / 2)) recent.shift(); }
  function randomSong(n) {
    var pool = ORDER.filter(function (s) { return s[0] !== n && recent.indexOf(s[0]) < 0; });
    if (!pool.length) pool = ORDER.filter(function (s) { return s[0] !== n; });
    return pool.length ? pool[Math.floor(Math.random() * pool.length)] : ORDER[0];
  }
  var queued = null;
  function after(n) {
    if (!shuffleOn()) return ORDER[(idx(n) + 1) % ORDER.length];
    if (!queued || queued[0] === n) queued = randomSong(n);
    return queued;
  }

  // Remember the auto-play choice; keep every checkbox in sync after swaps.
  document.addEventListener("change", function (ev) {
    if (ev.target.matches && ev.target.matches("[data-auto]")) {
      store.set("wse-auto", ev.target.checked ? "on" : "off");
      if (!ev.target.checked) cancelUpNext();
    }
    if (ev.target.matches && ev.target.matches("[data-shuffle]")) {
      store.set("wse-shuffle", ev.target.checked ? "on" : "off");
      queued = null; cancelUpNext(); syncAuto();
    }
  });
  function syncAuto() {
    document.querySelectorAll("[data-auto]").forEach(function (c) { c.checked = autoOn(); });
    document.querySelectorAll("[data-shuffle]").forEach(function (c) { c.checked = shuffleOn(); });
    // With shuffle on, the next arrow jumps to a random song.
    var nx = document.querySelectorAll(".songnav .sn")[1];
    if (nx) {
      if (!nx.dataset.seq) nx.dataset.seq = nx.dataset.go + "|" + nx.innerHTML;
      var seq = nx.dataset.seq.split("|");
      if (shuffleOn()) { var r = after(cur()); nx.dataset.go = r[0]; nx.href = PATH + "/" + r[0] + "/"; nx.innerHTML = "&#128256; #" + r[0]; nx.setAttribute("aria-label", "Random song, number " + r[0]); }
      else { nx.dataset.go = seq[0]; nx.href = PATH + "/" + seq[0] + "/"; nx.innerHTML = seq.slice(1).join("|"); nx.setAttribute("aria-label", "Next song, number " + seq[0]); }
    }
  }

  function box() { return document.querySelector("[data-upnext]"); }
  function cancelUpNext() { clearInterval(timer); timer = null; var b = box(); if (b) { b.hidden = true; b.innerHTML = ""; } }

  function showUpNext() {
    var nx = after(cur()), b = box();
    if (!b || !nx) return;
    var left = COUNT;
    b.innerHTML = '<span class="ut">Up next: #' + nx[0] + ' ' + esc(nx[1]) + '<small>Starting in <b data-left>' + left + '</b>…</small></span>' +
      '<button type="button" class="go">Play now</button><button type="button" class="stop">Cancel</button>';
    b.hidden = false;
    b.querySelector(".go").onclick = function () { cancelUpNext(); go(nx[0], true); };
    b.querySelector(".stop").onclick = cancelUpNext;
    clearInterval(timer);
    timer = setInterval(function () {
      left -= 1;
      var l = b.querySelector("[data-left]"); if (l) l.textContent = left;
      if (left <= 0) { cancelUpNext(); go(nx[0], true); }
    }, 1000);
  }

  function esc(t) { return String(t).replace(/[&<>"]/g, function (c) { return "&#" + c.charCodeAt(0) + ";"; }); }

  // Load song n into this page. play=true starts it (works because the same audio element was already started by the visitor).
  function go(n, play, fromHistory) {
    if (busy) return;
    busy = true;
    var url = PATH + "/" + n + "/";
    fetch(url, { credentials: "same-origin" }).then(function (r) {
      if (!r.ok) throw new Error(r.status);
      return r.text();
    }).then(function (html) {
      var doc = new DOMParser().parseFromString(html, "text/html");
      var newMain = doc.querySelector("main.wrap"), newPlayer = doc.getElementById("player");
      if (!newMain || !newPlayer) throw new Error("bad page");
      var src = newPlayer.getAttribute("src");
      newPlayer.replaceWith(player);              // keep our (already unlocked) audio element
      document.querySelector("main.wrap").replaceWith(newMain);
      document.title = doc.title;
      document.body.dataset.slug = String(n);
      remember(n); queued = null;
      player.src = src;
      if (!fromHistory) history.pushState({ n: n }, "", url);
      syncAuto();
      if (window.WSE_newSong) window.WSE_newSong();
      var top = player.closest(".hero") || newMain;
      if (top.getBoundingClientRect().top < 0) top.scrollIntoView({ behavior: "smooth", block: "start" });
      // Songs with a full music video play it on YouTube; the rest use the MP3.
      var v = window.WSE_video, vid = !!(v && v.active());
      if (v) v.swapped(play && vid);
      if (play && !vid) player.play().catch(function () {});
    }).catch(function () {
      location.href = url;                        // plain navigation as a fallback
    }).then(function () { busy = false; });
  }

  // Prev/next links: swap in place; keep playing if it was playing.
  document.addEventListener("click", function (ev) {
    var a = ev.target.closest && ev.target.closest("a[data-go]");
    if (!a || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.button) return;
    ev.preventDefault();
    cancelUpNext();
    var v = window.WSE_video;
    go(+a.dataset.go, !player.paused || !!(v && v.playing()));
  });

  player.addEventListener("ended", function () { if (autoOn()) showUpNext(); });
  window.WSE_videoEnded = function () { if (autoOn()) showUpNext(); };
  window.WSE_cancelUpNext = cancelUpNext;
  player.addEventListener("play", cancelUpNext);

  window.addEventListener("popstate", function () {
    var m = location.pathname.match(/\/(\d+)\/?$/);
    if (m && +m[1] !== cur()) { cancelUpNext(); go(+m[1], false, true); }
  });
  history.replaceState({ n: cur() }, "", location.href);

  remember(cur());
  syncAuto();
  // "Play them all" from the home page: turn auto-play on and try to start (a tap on Play works if the browser blocks it).
  if (/[?&]playall=1/.test(location.search)) {
    store.set("wse-auto", "on"); syncAuto();
    history.replaceState({ n: cur() }, "", location.pathname);
    if (window.WSE_video && window.WSE_video.active()) window.WSE_video.attach(true);
    else player.play().catch(function () {});
  }
})();
