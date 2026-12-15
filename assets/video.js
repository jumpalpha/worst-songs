/* YouTube-first playback for songs that have a full music video.
   The video is the main player (plays count as YouTube views); the MP3 stays as an "Audio only" fallback.
   The choice is remembered per visitor. The home-screen app defaults to audio, so lock-screen controls keep working.
   player.js calls WSE_video.swapped() after it swaps a new song into the page. */
(function () {
  var store = {
    get: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: function (k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  };
  var yt = null, ready = false, pending = false, el = null, waiting = [];

  function isApp() {
    return (window.matchMedia && matchMedia("(display-mode: standalone)").matches) || navigator.standalone === true;
  }
  function audioMode() { var m = store.get("wse-mode"); return m ? m === "audio" : isApp(); }
  function frame() { return document.getElementById("ytmain"); }
  function active() { return !!frame() && !audioMode(); }
  function audio() { return document.getElementById("player"); }

  function apply() {
    var on = active();
    document.body.classList.toggle("vidmode", on);
    document.querySelectorAll("[data-mode]").forEach(function (b) {
      b.innerHTML = on ? "&#127911; Audio only" : "&#127916; Watch the video";
      b.setAttribute("aria-pressed", on ? "false" : "true");
    });
  }

  function loadApi(cb) {
    if (window.YT && YT.Player) return cb();
    waiting.push(cb);
    if (waiting.length > 1) return;
    var prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = function () {
      if (prev) try { prev(); } catch (e) {}
      var q = waiting; waiting = []; q.forEach(function (f) { f(); });
    };
    var s = document.createElement("script");
    s.src = "https://www.youtube.com/iframe_api";
    s.async = true;
    document.head.appendChild(s);
  }

  function attach(play) {
    var f = frame();
    if (!f || audioMode()) return;
    if (f === el) { if (play) start(); return; }
    el = f; yt = null; ready = false; pending = !!play;
    loadApi(function () {
      if (el !== f) return;                       // song changed while the API loaded
      yt = new YT.Player(f, { events: {
        onReady: function () { ready = true; if (pending) { pending = false; yt.playVideo(); } },
        onStateChange: function (ev) {
          if (ev.data === 1) {                    // playing
            var a = audio(); if (a && !a.paused) a.pause();
            if (window.WSE_cancelUpNext) window.WSE_cancelUpNext();
            if (window.WSE_countPlay) window.WSE_countPlay();
          } else if (ev.data === 0) {             // ended
            if (window.WSE_playDone) window.WSE_playDone();
            if (window.WSE_videoEnded) window.WSE_videoEnded();
          }
        }
      } });
    });
  }

  function start() { if (yt && ready) yt.playVideo(); else pending = true; }
  function pause() { pending = false; try { if (yt && ready) yt.pauseVideo(); } catch (e) {} }
  function playing() { try { return !!(yt && ready && yt.getPlayerState() === 1); } catch (e) { return false; } }

  // Toggle between the video and the plain MP3.
  document.addEventListener("click", function (ev) {
    var b = ev.target.closest && ev.target.closest("[data-mode]");
    if (!b) return;
    var wasPlaying = playing() || (audio() && !audio().paused);
    var toAudio = active();
    store.set("wse-mode", toAudio ? "audio" : "video");
    if (toAudio) { pause(); apply(); if (wasPlaying && audio()) audio().play().catch(function () {}); }
    else { if (audio()) audio().pause(); apply(); attach(wasPlaying); }
  });

  // The MP3 and the video never play over each other.
  document.addEventListener("play", function (ev) { if (ev.target === audio()) pause(); }, true);

  window.WSE_video = {
    active: active, playing: playing, pause: pause,
    attach: attach,
    swapped: function (play) { el = null; yt = null; ready = false; apply(); attach(play); }
  };

  apply();
  attach(false);
})();
