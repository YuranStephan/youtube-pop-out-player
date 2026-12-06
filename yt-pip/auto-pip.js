// Automatic pop-out when you switch away from a playing YouTube tab (like Google Meet).
// Chrome only does this for pages that register an "enterpictureinpicture"
// media-session handler, so we register one here and hand off to content.js.
// Chrome may ask once whether to allow "Automatic picture-in-picture" for YouTube.

(() => {
  if (!("mediaSession" in navigator)) return;
  try {
    navigator.mediaSession.setActionHandler("enterpictureinpicture", () => {
      document.dispatchEvent(new CustomEvent("ytpip-auto"));
    });
  } catch {
    // Chrome version without automatic PiP: nothing to do.
  }
})();
