// Toolbar icon click (or Alt+P) toggles the pop-out player.
// On YouTube it opens the custom player from content.js; on other sites it
// falls back to Chrome's basic floating video.

chrome.action.onClicked.addListener(async (tab) => {
  if (!tab.id || !tab.url || !/^https?:/.test(tab.url)) return;
  try {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: pipAction });
  } catch (err) {
    console.warn("PiP: could not run on this page", err);
  }
});

// "Back to tab" button in the pop-out window.
chrome.runtime.onMessage.addListener((msg, sender) => {
  if (msg?.type === "focus-tab" && sender.tab) {
    chrome.tabs.update(sender.tab.id, { active: true });
    chrome.windows.update(sender.tab.windowId, { focused: true });
  }
});

// Runs inside the page (same isolated world as content.js).
async function pipAction() {
  if (typeof globalThis.__ytPipToggle === "function") return globalThis.__ytPipToggle();

  if (document.pictureInPictureElement) return document.exitPictureInPicture();
  const videos = [...document.querySelectorAll("video")].filter(
    (v) => v.readyState > 0 && v.offsetWidth > 0 && v.offsetHeight > 0
  );
  if (!videos.length) return;
  videos.sort((a, b) => {
    const playing = (v) => (!v.paused && !v.ended ? 1 : 0);
    if (playing(a) !== playing(b)) return playing(b) - playing(a);
    return b.offsetWidth * b.offsetHeight - a.offsetWidth * a.offsetHeight;
  });
  videos[0].removeAttribute("disablePictureInPicture");
  await videos[0].requestPictureInPicture();
}
