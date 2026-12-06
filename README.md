# Pop-Out Player for YouTube

**A Chrome extension that pops any YouTube video into a floating, always-on-top window with real controls: ±10 s skip, speed up to 3×, volume, a seek bar and keyboard shortcuts.** Built for podcasts, lectures and long videos you listen to while you work.

<p align="center">
  <img src="docs/demo.gif" alt="The floating player: skip 10 seconds, open the speed menu, pick 1.5×, preview a time on the seek bar and pause" width="560">
</p>

It uses the browser's **Document Picture-in-Picture** API (the same technology Google Meet uses for its floating window), so unlike the standard picture-in-picture you get a full custom player, not just a bare video.

> Works in Chrome, Edge, Brave and other Chromium browsers, version 116 or newer.

## Features

- **Floating always-on-top player** that stays above every other window, even when you switch apps.
- **No reload:** the video element itself moves into the pop-out window, so playback continues exactly where it was.
- **Skip ±10 seconds** with big on-screen buttons or the keyboard.
- **Playback speed** from 0.75× to 3×, remembered between videos.
- **Seek bar** with buffering indicator and a time preview on hover.
- **Volume** slider and mute.
- **Ads:** an "AD" badge appears and a **Skip ad** button clicks YouTube's own skip button when it is available.
- **Auto pop-out** when you switch away from a playing YouTube tab (Chrome may ask once to allow "Automatic picture-in-picture").
- **Remembers the window size** you last used.
- **Back to tab** button, and a "Bring it back" button in the YouTube tab while the video is popped out.
- **Button in YouTube's own player bar**, next to fullscreen.
- **Live streams** supported (shows LIVE).
- **Other sites:** the toolbar button falls back to the browser's standard picture-in-picture for any video on the page.

## Keyboard shortcuts

| Key | Action |
| --- | --- |
| `Alt` + `P` | Open / close the pop-out player (from the YouTube tab) |
| `Space` or `K` | Play / pause |
| `←` or `J` | Back 10 seconds |
| `→` or `L` | Forward 10 seconds |
| `Shift` + `>` / `<` | Faster / slower |
| `↑` / `↓` | Volume up / down |
| `M` | Mute |
| `Esc` | Close the pop-out player |

You can change `Alt` + `P` at `chrome://extensions/shortcuts`.

## Screenshots

| The floating player, with the speed menu | The button added to YouTube's player bar |
| --- | --- |
| ![Floating player with title, ±10 s buttons, seek bar and speed menu](docs/player-speed-menu.png) | ![YouTube's player bar with the pop-out button circled](docs/youtube-button.png) |

**In real use:** the video keeps playing in the corner while you work in another tab or app.

![The pop-out player floating over a GitHub page in another tab](docs/in-use-over-github.png)

## Install

1. Download this repository (**Code → Download ZIP**) and unzip it, or `git clone` it.
2. Open `chrome://extensions` (or `edge://extensions`).
3. Turn on **Developer mode**.
4. Click **Load unpacked** and select the [`extension`](extension) folder.
5. Open a YouTube video and click the extension icon, the new button in the player bar, or press `Alt` + `P`.

## How it works

| File | Role |
| --- | --- |
| [`extension/content.js`](extension/content.js) | Builds the pop-out player, its controls and the in-page button |
| [`extension/background.js`](extension/background.js) | Toolbar button and `Alt` + `P`; falls back to standard PiP outside YouTube |
| [`extension/auto-pip.js`](extension/auto-pip.js) | Registers the media-session handler that enables auto pop-out on tab switch |

Plain JavaScript, Manifest V3, no dependencies and no build step.

## Privacy

Full policy: [PRIVACY.md](PRIVACY.md).

The extension collects nothing and makes no network requests. It stores only your preferred playback speed and window size, locally in the browser (`chrome.storage.local`).

Permissions: `activeTab` and `scripting` (to open the player in the current tab), `storage` (for the two preferences above).

## Contributing

Issues and pull requests are welcome. If YouTube changes its page and something stops working, please open an issue with the browser version and what you saw.

## Author

Made by **Yuran Stefan Magodine** in Mozambique.

- GitHub: [@YuranStephan](https://github.com/YuranStephan)
- LinkedIn: [Yuran Stefan Magodine](https://www.linkedin.com/in/yuranstefan)

If this extension saves you time, a ⭐ on the repository helps other people find it.

## License

[MIT](LICENSE) © 2026 Yuran Stefan Magodine

*Not affiliated with or endorsed by YouTube or Google.*

*Demo footage: [Big Buck Bunny](https://peach.blender.org/) © Blender Foundation, licensed [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/).*
