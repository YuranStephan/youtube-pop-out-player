// Pop-Out Player for YouTube
// Opens the video in a floating always-on-top window (Document Picture-in-Picture,
// the same tech Google Meet uses) with custom controls: ±10s, speed, volume,
// a scrubbable progress bar, ad skip, and keyboard shortcuts.

(() => {
  if (globalThis.__ytPipToggle) return;

  const NS = "http://www.w3.org/2000/svg";
  const RATES = [0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3];
  const BTN_ID = "yt-pip-ext-button";

  // ---------- icons (drawn as SVG via DOM APIs; YouTube blocks innerHTML) ----------
  const REW = "M12 5V2L7 6l5 4V7a6 6 0 1 1-6 6H4a8 8 0 1 0 8-8z";
  const TEN = ["text", { x: 12, y: 15.6, "text-anchor": "middle", "font-size": "6.5", "font-weight": "800", "font-family": "system-ui,sans-serif" }, "10"];
  const STROKE = { fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round", "stroke-linejoin": "round" };
  const I = {
    play: [["path", { d: "M8 5.14v13.72a1 1 0 0 0 1.52.85l10.9-6.86a1 1 0 0 0 0-1.7L9.52 4.29A1 1 0 0 0 8 5.14z" }]],
    pause: [["rect", { x: 6, y: 5, width: 4, height: 14, rx: 1.3 }], ["rect", { x: 14, y: 5, width: 4, height: 14, rx: 1.3 }]],
    back10: [["path", { d: REW }], TEN],
    fwd10: [["path", { d: REW, transform: "translate(24 0) scale(-1 1)" }], TEN],
    vol: [["path", { d: "M3 9v6h4l5 5V4L7 9H3z" }], ["path", { d: "M15.5 8.5a5 5 0 0 1 0 7M18 6a8.5 8.5 0 0 1 0 12", ...STROKE }]],
    muted: [["path", { d: "M3 9v6h4l5 5V4L7 9H3z" }], ["path", { d: "M16 9.5l5 5M21 9.5l-5 5", ...STROKE }]],
    backTab: [["path", { d: "M19 19H5V5h7V3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14c1.1 0 2-.9 2-2v-7h-2v7zM14 3v2h3.59l-9.83 9.83 1.41 1.41L19 6.41V10h2V3h-7z" }]],
    close: [["path", { d: "M6.5 6.5l11 11M17.5 6.5l-11 11", ...STROKE, "stroke-width": "2.2" }]],
    pip: [["path", { d: "M19 11h-8v6h8v-6zm4 8V4.98C23 3.88 22.1 3 21 3H3c-1.1 0-2 .88-2 1.98V19c0 1.1.9 2 2 2h18c1.1 0 2-.9 2-2zm-2 .02H3V4.97h18v14.05z" }]],
  };

  function icon(doc, spec) {
    const svg = doc.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    for (const [tag, attrs, text] of spec) {
      const n = doc.createElementNS(NS, tag);
      for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
      if (text) n.textContent = text;
      svg.append(n);
    }
    return svg;
  }

  function h(doc, tag, attrs = {}, ...kids) {
    const el = doc.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === "class") el.className = v;
      else if (k === "text") el.textContent = v;
      else el.setAttribute(k, v);
    }
    for (const kid of kids) if (kid) el.append(kid);
    return el;
  }

  // ---------- state ----------
  const s = { win: null, video: null, home: null, ac: null, placeholder: null, rate: null, size: null };
  try {
    chrome.storage.local.get(["rate", "size"], (v) => {
      if (v && v.rate) s.rate = v.rate;
      if (v && v.size) s.size = v.size;
    });
  } catch {}
  const save = (obj) => { try { chrome.storage.local.set(obj); } catch {} };

  // ---------- YouTube page helpers ----------
  function getVideo() {
    return (
      document.querySelector("#movie_player video.html5-main-video") ||
      document.querySelector("#movie_player video") ||
      [...document.querySelectorAll("video")].find((v) => v.readyState > 0) ||
      null
    );
  }
  const isAd = () => !!document.querySelector("#movie_player.ad-showing");
  function skipAdButton() {
    const b = document.querySelector(".ytp-skip-ad-button, .ytp-ad-skip-button, .ytp-ad-skip-button-modern");
    return b && b.offsetParent !== null ? b : null;
  }
  function meta() {
    const t =
      document.querySelector("ytd-watch-metadata h1 yt-formatted-string, h1.ytd-watch-metadata, #title h1")?.textContent?.trim() ||
      document.title.replace(/^\(\d+\)\s*/, "").replace(/ - YouTube$/, "");
    const c = document.querySelector("ytd-watch-metadata ytd-channel-name a, #owner #channel-name a, ytd-channel-name a")?.textContent?.trim() || "";
    return { title: t || "YouTube", channel: c };
  }
  const pad = (n) => String(n).padStart(2, "0");
  function fmt(t) {
    if (t === Infinity) return "LIVE";
    if (!isFinite(t)) return "0:00";
    t = Math.floor(t);
    const hh = Math.floor(t / 3600), mm = Math.floor((t % 3600) / 60), ss = t % 60;
    return hh ? `${hh}:${pad(mm)}:${pad(ss)}` : `${mm}:${pad(ss)}`;
  }
  const fmtRate = (r) => `${+r.toFixed(2)}×`;

  // ---------- open / close ----------
  async function toggle() {
    if (s.win) { s.win.close(); return; }
    await open();
  }
  globalThis.__ytPipToggle = toggle;

  async function open() {
    const video = getVideo();
    if (!video) return;

    // Older Chrome without Document PiP: fall back to the basic floating video.
    if (!("documentPictureInPicture" in window)) {
      if (document.pictureInPictureElement) return document.exitPictureInPicture();
      video.removeAttribute("disablePictureInPicture");
      return video.requestPictureInPicture();
    }
    if (document.pictureInPictureElement) document.exitPictureInPicture().catch(() => {});

    const ar = video.videoWidth && video.videoHeight ? video.videoWidth / video.videoHeight : 16 / 9;
    const size = s.size || { width: 480, height: Math.round(480 / ar) };
    const win = await documentPictureInPicture.requestWindow({ width: size.width, height: size.height });
    s.win = win;
    s.video = video;
    s.ac = new AbortController();
    build(win, video);
  }

  function restore() {
    const { video, home } = s;
    if (!video) return;
    s.ac.abort();
    const wasPlaying = !video.paused;
    if (home.parent && home.parent.isConnected) {
      home.parent.insertBefore(video, home.next && home.next.parentNode === home.parent ? home.next : null);
    } else {
      (document.querySelector("#movie_player .html5-video-container") || document.body).append(video);
    }
    if (wasPlaying && video.paused) video.play().catch(() => {});
    s.placeholder?.remove();
    s.placeholder = null;
    s.win = s.video = s.home = null;
    window.dispatchEvent(new Event("resize")); // let YouTube re-layout its player
  }

  function backToTab() {
    try { chrome.runtime.sendMessage({ type: "focus-tab" }); } catch {}
    s.win?.close();
  }

  // ---------- the pop-out window ----------
  function build(win, video) {
    const doc = win.document;
    const sig = { signal: s.ac.signal };
    doc.title = "Pop-out player";
    addStyles(win);

    const btn = (cls, spec, title, fn) => {
      const b = h(doc, "button", { class: `btn ${cls}`, title, "aria-label": title }, icon(doc, spec));
      b.addEventListener("click", (e) => { e.stopPropagation(); fn(); wake(); });
      return b;
    };

    // Top: title, channel, back-to-tab, close
    const title = h(doc, "div", { class: "title" });
    const channel = h(doc, "div", { class: "channel" });
    const adBadge = h(doc, "span", { class: "ad", text: "AD" });
    const top = h(doc, "div", { class: "top" },
      h(doc, "div", { class: "meta" }, h(doc, "div", { class: "title-row" }, adBadge, title), channel),
      btn("icon", I.backTab, "Back to YouTube tab", backToTab),
      btn("icon", I.close, "Close (Esc)", () => win.close()));

    // Center: -10, play/pause, +10
    const playIcon = icon(doc, I.play), pauseIcon = icon(doc, I.pause);
    const play = h(doc, "button", { class: "btn play", title: "Play / Pause (Space)", "aria-label": "Play / Pause" }, playIcon, pauseIcon);
    play.addEventListener("click", (e) => { e.stopPropagation(); togglePlay(); });
    const center = h(doc, "div", { class: "center" },
      btn("seek", I.back10, "Back 10 seconds (← or J)", () => seek(-10)),
      play,
      btn("seek", I.fwd10, "Forward 10 seconds (→ or L)", () => seek(10)));

    // Bottom: progress, volume, time, skip-ad, speed
    const buffered = h(doc, "div", { class: "buffered" });
    const played = h(doc, "div", { class: "played" });
    const thumb = h(doc, "div", { class: "thumb" });
    const tip = h(doc, "div", { class: "tip" });
    const track = h(doc, "div", { class: "track" }, buffered, played, thumb);
    const bar = h(doc, "div", { class: "bar" }, track, tip);

    const volOn = icon(doc, I.vol), volOff = icon(doc, I.muted);
    const volBtn = h(doc, "button", { class: "btn icon", title: "Mute (M)", "aria-label": "Mute" }, volOn, volOff);
    volBtn.addEventListener("click", (e) => { e.stopPropagation(); toggleMute(); });
    const slider = h(doc, "input", { type: "range", min: "0", max: "1", step: "0.02", "aria-label": "Volume" });
    slider.addEventListener("input", () => { video.volume = +slider.value; video.muted = +slider.value === 0; });
    slider.addEventListener("click", (e) => e.stopPropagation());
    const vol = h(doc, "div", { class: "vol" }, volBtn, slider);

    const time = h(doc, "span", { class: "time" });
    const skip = h(doc, "button", { class: "skip", text: "Skip ad ›" });
    skip.addEventListener("click", (e) => { e.stopPropagation(); skipAdButton()?.click(); });

    const speedBtn = h(doc, "button", { class: "speed", title: "Playback speed (Shift + > / <)" });
    const menu = h(doc, "div", { class: "menu" }, h(doc, "div", { class: "menu-label", text: "Speed" }));
    const items = RATES.map((r) => {
      const it = h(doc, "button", { class: "item", text: r === 1 ? "Normal" : fmtRate(r) });
      it.addEventListener("click", (e) => { e.stopPropagation(); setRate(r); closeMenu(); });
      menu.append(it);
      return it;
    });
    speedBtn.addEventListener("click", (e) => { e.stopPropagation(); menu.classList.toggle("open"); wake(); });
    const closeMenu = () => menu.classList.remove("open");
    const speedWrap = h(doc, "div", { class: "speed-wrap" }, speedBtn, menu);

    const bottom = h(doc, "div", { class: "bottom" }, bar,
      h(doc, "div", { class: "row" }, vol, time, h(doc, "div", { class: "spacer" }), skip, speedWrap));

    const ui = h(doc, "div", { id: "ui" }, top, center, bottom);
    const toast = h(doc, "div", { class: "toast" });
    const stage = h(doc, "div", { id: "stage" });
    doc.body.append(stage, ui, toast);

    // Move the real video element into the window (keeps playing, no reload).
    s.home = { parent: video.parentNode, next: video.nextSibling };
    const wasPlaying = !video.paused;
    stage.append(video);
    if (wasPlaying && video.paused) video.play().catch(() => {});
    showPlaceholder();

    // ----- actions -----
    function togglePlay() {
      if (video.paused) video.play().catch(() => {}); else video.pause();
    }
    function seek(d) {
      const max = isFinite(video.duration) ? video.duration : Infinity;
      video.currentTime = Math.min(max, Math.max(0, video.currentTime + d));
      flash(d > 0 ? `+${d}s` : `−${-d}s`);
    }
    function setRate(r) {
      s.rate = r;
      video.playbackRate = r;
      save({ rate: r });
      flash(fmtRate(r));
    }
    function stepRate(dir) {
      const cur = video.playbackRate;
      const i = RATES.findIndex((r) => r >= cur - 0.01);
      const next = RATES[Math.min(RATES.length - 1, Math.max(0, (i < 0 ? RATES.length - 1 : i) + dir))];
      setRate(next);
    }
    function toggleMute() {
      if (video.muted || video.volume === 0) { video.muted = false; if (video.volume === 0) video.volume = 0.5; }
      else video.muted = true;
    }
    function changeVol(d) {
      video.muted = false;
      video.volume = Math.min(1, Math.max(0, +(video.volume + d).toFixed(2)));
      flash(`Volume ${Math.round(video.volume * 100)}%`);
    }
    function applyRate() {
      if (s.rate && !isAd() && Math.abs(video.playbackRate - s.rate) > 0.01) video.playbackRate = s.rate;
    }
    let toastT;
    function flash(text) {
      toast.textContent = text;
      toast.classList.add("show");
      win.clearTimeout(toastT);
      toastT = win.setTimeout(() => toast.classList.remove("show"), 650);
    }

    // ----- rendering -----
    let dragging = false;
    function render() {
      const d = video.duration, t = video.currentTime;
      const p = isFinite(d) && d > 0 ? t / d : 0;
      if (!dragging) { played.style.width = `${p * 100}%`; thumb.style.left = `${p * 100}%`; }
      time.textContent = d === Infinity ? "LIVE" : `${fmt(t)} / ${fmt(d)}`;
      let b = 0;
      for (let i = 0; i < video.buffered.length; i++) {
        if (video.buffered.start(i) <= t + 0.5) b = Math.max(b, video.buffered.end(i));
      }
      buffered.style.width = isFinite(d) && d > 0 ? `${Math.min(100, (b / d) * 100)}%` : "0";
    }
    function renderPlay() {
      playIcon.style.display = video.paused ? "" : "none";
      pauseIcon.style.display = video.paused ? "none" : "";
      ui.classList.toggle("paused", video.paused);
      wake();
    }
    function renderVol() {
      const m = video.muted || video.volume === 0;
      volOn.style.display = m ? "none" : "";
      volOff.style.display = m ? "" : "none";
      slider.value = m ? 0 : video.volume;
      slider.style.setProperty("--v", `${(m ? 0 : video.volume) * 100}%`);
    }
    function renderRate() {
      const r = video.playbackRate;
      speedBtn.textContent = fmtRate(r);
      speedBtn.classList.toggle("on", Math.abs(r - 1) > 0.01);
      items.forEach((it, i) => it.classList.toggle("active", Math.abs(RATES[i] - r) < 0.01));
    }
    function renderMeta() {
      const m = meta();
      if (title.textContent !== m.title) { title.textContent = m.title; doc.title = m.title; }
      if (channel.textContent !== m.channel) channel.textContent = m.channel;
      const ad = isAd();
      adBadge.classList.toggle("show", ad);
      skip.classList.toggle("show", ad && !!skipAdButton());
      ui.classList.toggle("ad-on", ad);
    }

    for (const ev of ["timeupdate", "progress", "durationchange", "seeked", "loadedmetadata"]) video.addEventListener(ev, render, sig);
    video.addEventListener("play", renderPlay, sig);
    video.addEventListener("pause", renderPlay, sig);
    video.addEventListener("volumechange", renderVol, sig);
    video.addEventListener("ratechange", renderRate, sig);
    video.addEventListener("loadeddata", applyRate, sig);
    video.addEventListener("playing", applyRate, sig);

    // Timers live on the pop-out window, which stays visible (the tab may be throttled).
    const tick = win.setInterval(renderMeta, 500);
    s.ac.signal.addEventListener("abort", () => win.clearInterval(tick));

    // ----- progress bar scrubbing -----
    const fracAt = (e) => {
      const r = track.getBoundingClientRect();
      return Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    };
    const preview = (f) => { played.style.width = `${f * 100}%`; thumb.style.left = `${f * 100}%`; };
    bar.addEventListener("click", (e) => e.stopPropagation());
    bar.addEventListener("pointerdown", (e) => {
      e.stopPropagation();
      if (!isFinite(video.duration)) return;
      dragging = true;
      bar.classList.add("drag");
      bar.setPointerCapture(e.pointerId);
      preview(fracAt(e));
    });
    bar.addEventListener("pointermove", (e) => {
      const f = fracAt(e);
      tip.style.left = `${f * 100}%`;
      tip.textContent = fmt(f * video.duration);
      if (dragging) preview(f);
    });
    bar.addEventListener("pointerup", (e) => {
      if (!dragging) return;
      dragging = false;
      bar.classList.remove("drag");
      video.currentTime = fracAt(e) * video.duration;
    });

    // ----- auto-hide controls -----
    let idleT;
    function wake() {
      ui.classList.remove("idle");
      win.clearTimeout(idleT);
      idleT = win.setTimeout(() => {
        if (!video.paused && !dragging && !menu.classList.contains("open")) ui.classList.add("idle");
      }, 2500);
    }
    doc.addEventListener("mousemove", wake);
    doc.documentElement.addEventListener("mouseleave", () => {
      if (!video.paused && !menu.classList.contains("open")) ui.classList.add("idle");
    });

    // Click empty space = play/pause; click outside the menu closes it.
    ui.addEventListener("click", (e) => {
      if (menu.classList.contains("open")) { closeMenu(); return; }
      if (e.target.closest("button, input, .bar, .menu")) return;
      togglePlay();
    });

    // ----- keyboard -----
    doc.addEventListener("keydown", (e) => {
      const k = e.key;
      if (k === " " || k === "k" || k === "K") togglePlay();
      else if (k === "ArrowLeft" || k === "j" || k === "J") seek(-10);
      else if (k === "ArrowRight" || k === "l" || k === "L") seek(10);
      else if (k === ">") stepRate(1);
      else if (k === "<") stepRate(-1);
      else if (k === "ArrowUp") changeVol(0.1);
      else if (k === "ArrowDown") changeVol(-0.1);
      else if (k === "m" || k === "M") toggleMute();
      else if (k === "Escape") { if (menu.classList.contains("open")) closeMenu(); else win.close(); }
      else return;
      e.preventDefault();
      wake();
    });

    // ----- remember window size -----
    let sizeT;
    win.addEventListener("resize", () => {
      win.clearTimeout(sizeT);
      sizeT = win.setTimeout(() => {
        s.size = { width: win.innerWidth, height: win.innerHeight };
        save({ size: s.size });
      }, 400);
    });

    win.addEventListener("pagehide", restore, { once: true });

    applyRate();
    render(); renderPlay(); renderVol(); renderRate(); renderMeta();
  }

  // ---------- placeholder shown in the YouTube tab while popped out ----------
  function showPlaceholder() {
    const player = document.querySelector("#movie_player");
    if (!player) return;
    const ph = document.createElement("div");
    ph.id = "yt-pip-ext-placeholder";
    ph.style.cssText =
      "position:absolute;inset:0;z-index:1000;display:flex;flex-direction:column;gap:14px;align-items:center;justify-content:center;" +
      "background:radial-gradient(circle at 50% 35%,#3a0d16 0%,#0d0d0d 65%);color:#fff;font:500 16px system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;cursor:default;";
    const ic = icon(document, I.pip);
    ic.style.cssText = "width:56px;height:56px;fill:#fff;opacity:.9";
    const label = document.createElement("div");
    label.textContent = "Playing in the pop-out window";
    const b = document.createElement("button");
    b.textContent = "Bring it back";
    b.style.cssText =
      "all:unset;cursor:pointer;padding:9px 18px;border-radius:999px;background:#ff2e4d;color:#fff;font:600 14px system-ui,sans-serif;box-shadow:0 6px 20px rgba(255,46,77,.35)";
    b.addEventListener("click", (e) => { e.stopPropagation(); s.win?.close(); });
    ph.addEventListener("click", (e) => e.stopPropagation());
    ph.append(ic, label, b);
    player.append(ph);
    s.placeholder = ph;
  }

  // ---------- styles for the pop-out window ----------
  const CSS = `
:root{color-scheme:dark;--accent:#ff2e4d;--glass:rgba(22,22,26,.72)}
*{box-sizing:border-box;margin:0;padding:0}
html,body{height:100%;background:#000;overflow:hidden;color:#fff;
  font-family:Inter,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;user-select:none;-webkit-font-smoothing:antialiased}
#stage{position:fixed;inset:0;background:#000}
#stage video{position:absolute!important;inset:0!important;left:0!important;top:0!important;width:100%!important;height:100%!important;
  object-fit:contain!important;transform:none!important}
#ui{position:fixed;inset:0;display:flex;flex-direction:column;justify-content:space-between;transition:opacity .3s ease}
#ui.idle{opacity:0;cursor:none}
.top{display:flex;align-items:flex-start;gap:4px;padding:10px 8px 34px 14px;background:linear-gradient(rgba(0,0,0,.78),rgba(0,0,0,0))}
.meta{flex:1;min-width:0;padding-top:4px}
.title-row{display:flex;align-items:center;gap:6px;min-width:0}
.title{font-size:13px;font-weight:650;line-height:1.3;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-shadow:0 1px 3px rgba(0,0,0,.6)}
.channel{font-size:11.5px;color:rgba(255,255,255,.68);margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ad{display:none;flex:none;font-size:9.5px;font-weight:800;letter-spacing:.06em;padding:2px 5px;border-radius:4px;background:#f5c518;color:#111}
.ad.show{display:inline-block}
.btn{appearance:none;border:0;background:transparent;color:#fff;cursor:pointer;display:grid;place-items:center;border-radius:999px;
  transition:transform .15s ease,background .15s ease,opacity .15s}
.btn:hover{background:rgba(255,255,255,.16)}
.btn:active{transform:scale(.9)}
.btn svg{width:100%;height:100%;fill:currentColor;pointer-events:none}
.icon{width:32px;height:32px;padding:6px;flex:none}
.center{display:flex;align-items:center;justify-content:center;gap:clamp(14px,7vw,40px)}
.seek{width:clamp(38px,11vw,54px);height:clamp(38px,11vw,54px);padding:clamp(6px,1.8vw,10px);background:rgba(0,0,0,.38);
  backdrop-filter:blur(10px);border:1px solid rgba(255,255,255,.12)}
.play{width:clamp(50px,16vw,72px);height:clamp(50px,16vw,72px);padding:clamp(11px,3.6vw,18px);background:rgba(255,255,255,.18);
  backdrop-filter:blur(14px);border:1px solid rgba(255,255,255,.22);box-shadow:0 10px 30px rgba(0,0,0,.4)}
.play:hover{background:var(--accent);border-color:transparent}
#ui.ad-on .seek{opacity:.35;pointer-events:none}
.bottom{padding:30px 12px 9px;background:linear-gradient(rgba(0,0,0,0),rgba(0,0,0,.82))}
.bar{position:relative;height:16px;display:flex;align-items:center;cursor:pointer;touch-action:none}
.track{position:relative;width:100%;height:4px;border-radius:4px;background:rgba(255,255,255,.22);transition:height .15s ease}
.bar:hover .track,.bar.drag .track{height:6px}
.buffered,.played{position:absolute;left:0;top:0;bottom:0;border-radius:inherit;width:0}
.buffered{background:rgba(255,255,255,.32)}
.played{background:linear-gradient(90deg,#ff5f6d,var(--accent))}
.thumb{position:absolute;top:50%;left:0;width:13px;height:13px;margin:-6.5px 0 0 -6.5px;border-radius:50%;background:#fff;
  transform:scale(0);transition:transform .15s ease;box-shadow:0 0 0 4px rgba(255,46,77,.35)}
.bar:hover .thumb,.bar.drag .thumb{transform:scale(1)}
.tip{position:absolute;bottom:20px;left:0;transform:translateX(-50%);font-size:11px;font-weight:600;padding:3px 7px;border-radius:6px;
  background:var(--glass);backdrop-filter:blur(8px);opacity:0;pointer-events:none;transition:opacity .15s;font-variant-numeric:tabular-nums}
.bar:hover .tip{opacity:1}
#ui.ad-on .bar{pointer-events:none}
.row{display:flex;align-items:center;gap:6px;margin-top:4px}
.spacer{flex:1}
.time{font-size:12px;font-weight:550;font-variant-numeric:tabular-nums;color:rgba(255,255,255,.9);white-space:nowrap}
.vol{display:flex;align-items:center}
.vol input{-webkit-appearance:none;appearance:none;width:0;opacity:0;height:4px;border-radius:4px;margin:0;cursor:pointer;
  background:linear-gradient(90deg,#fff var(--v,100%),rgba(255,255,255,.25) var(--v,100%));transition:width .2s ease,opacity .2s ease,margin .2s}
.vol:hover input,.vol:focus-within input{width:64px;opacity:1;margin:0 8px 0 2px}
.vol input::-webkit-slider-thumb{-webkit-appearance:none;width:11px;height:11px;border-radius:50%;background:#fff;border:0}
.skip{display:none;appearance:none;cursor:pointer;font:inherit;font-size:12px;font-weight:700;color:#fff;padding:5px 11px;border-radius:999px;
  background:var(--glass);border:1px solid rgba(255,255,255,.3);backdrop-filter:blur(8px)}
.skip.show{display:inline-block}
.skip:hover{background:#fff;color:#111}
.speed-wrap{position:relative}
.speed{appearance:none;cursor:pointer;font:inherit;font-size:12px;font-weight:750;color:#fff;min-width:48px;padding:5px 10px;border-radius:999px;
  background:rgba(255,255,255,.14);border:1px solid rgba(255,255,255,.2);font-variant-numeric:tabular-nums;transition:background .15s}
.speed:hover{background:rgba(255,255,255,.24)}
.speed.on{background:var(--accent);border-color:transparent;box-shadow:0 4px 14px rgba(255,46,77,.4)}
.menu{position:absolute;right:0;bottom:calc(100% + 8px);width:164px;display:grid;grid-template-columns:1fr 1fr;gap:2px;padding:6px;border-radius:12px;background:var(--glass);
  backdrop-filter:blur(16px);border:1px solid rgba(255,255,255,.12);box-shadow:0 12px 32px rgba(0,0,0,.5);
  opacity:0;transform:translateY(6px) scale(.97);transform-origin:bottom right;pointer-events:none;transition:opacity .15s,transform .15s;
  max-height:calc(100vh - 70px);overflow:auto}
.menu.open{opacity:1;transform:none;pointer-events:auto}
.menu-label{grid-column:1/-1;font-size:10.5px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:rgba(255,255,255,.5);padding:4px 8px 6px}
.item{display:block;width:100%;appearance:none;border:0;background:transparent;color:#fff;font:inherit;font-size:13px;text-align:left;
  padding:6px 8px;border-radius:7px;cursor:pointer;font-variant-numeric:tabular-nums}
.item:hover{background:rgba(255,255,255,.12)}
.item.active{color:var(--accent);font-weight:750}
.item.active::after{content:"✓";float:right}
.toast{position:fixed;left:50%;top:calc(50% - clamp(48px,14vw,66px));transform:translate(-50%,-50%) scale(.9);padding:9px 16px;border-radius:999px;background:var(--glass);
  backdrop-filter:blur(12px);font-size:15px;font-weight:750;opacity:0;pointer-events:none;transition:opacity .18s,transform .18s;white-space:nowrap}
.toast.show{opacity:1;transform:translate(-50%,-50%) scale(1)}
@media (max-height:210px){.top{display:none}.center{margin-top:8px}}
@media (max-width:300px){.time{display:none}}
`;

  function addStyles(win) {
    try {
      const sheet = new win.CSSStyleSheet();
      sheet.replaceSync(CSS);
      win.document.adoptedStyleSheets = [sheet];
    } catch {
      const st = win.document.createElement("style");
      st.textContent = CSS;
      win.document.head.append(st);
    }
  }

  // ---------- auto pop-out when switching tabs (event from auto-pip.js) ----------
  document.addEventListener("ytpip-auto", () => {
    const v = getVideo();
    if (!s.win && v && !v.paused) open().catch((err) => console.warn("PiP auto:", err));
  });

  // ---------- button in YouTube's own player bar ----------
  function ensureButton() {
    if (document.getElementById(BTN_ID)) return;
    const controls = document.querySelector("#movie_player .ytp-right-controls");
    if (!controls) return;
    const b = document.createElement("button");
    b.id = BTN_ID;
    b.className = "ytp-button";
    b.title = "Pop out player (Alt+P)";
    b.setAttribute("aria-label", "Pop out player");
    b.style.cssText = "display:inline-flex;align-items:center;justify-content:center;vertical-align:top;";
    const ic = icon(document, I.pip);
    ic.setAttribute("width", "58%");
    ic.setAttribute("height", "58%");
    ic.style.fill = "#fff";
    b.append(ic);
    b.addEventListener("click", (e) => { e.stopPropagation(); toggle().catch((err) => console.warn("PiP:", err)); });
    // Fullscreen may sit inside a nested group (.ytp-right-controls-right), so insert next to it.
    const fs = controls.querySelector(".ytp-fullscreen-button");
    if (fs) fs.parentNode.insertBefore(b, fs); else controls.append(b);
  }
  ensureButton();
  setInterval(ensureButton, 1000);
  document.addEventListener("yt-navigate-finish", ensureButton);
})();
