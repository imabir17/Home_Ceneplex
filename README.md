# Home Cineplex

An Apple TV+ inspired personal streaming cinema for the movies and TV shows stored on your own hard drives. Runs silently on your PC, plays MKV / MP4 / AVI / HEVC / 5.1 surround files smoothly in any browser, and streams over Home Wi-Fi (with QR code pairing) or anywhere via an encrypted PIN-protected Cloudflare link.

## Features
- **Apple TV+ Cinema Experience:** Full-bleed widescreen spotlights, unobstructed gallery poster cards, atmospheric collection rooms, and full-page Movie & Series product screens (zero popup modals).
- **Universal Local Playback:** 3-tier FFmpeg engine — instant HTTP `206` Direct Play, zero-CPU Lossless H.264 Remux for MKV/5.1 files, and Live HD Transcoding for HEVC/AVI codecs, with live audio track switching, embedded & `.srt`/`.vtt`/`.ass` subtitles, subtitle sync offset, playback speed, and Picture-in-Picture.
- **Automatic Artwork, Cast Portraits & Trailers:** Zero-setup metadata lookup (IMDb, Wikipedia & TVMaze) plus optional TMDB integration for 4K studio backdrops, circular cast & director portraits, character names, ratings, and inline YouTube trailers.
- **All-Device Responsive Design:** macOS Sequoia split-view Settings on desktop, native iOS Master–Detail Settings & bottom tab bar on mobile phones, and D-pad keyboard/TV spatial navigation.
- **Silent Windows Background Service:** Auto-starts invisibly at Windows sign-in with zero terminal windows.

---

## Quick Setup on Any Windows PC

1. **Clone or download this repository:**
   ```bash
   git clone https://github.com/imabir17/Home_Ceneplex.git
   cd Home_Ceneplex
   ```
   *(Or click **Code → Download ZIP** on GitHub and extract the folder anywhere, e.g. `C:\HomeCineplex`.)*

2. **Double-click `Setup.bat`:**
   - Installs **Node.js (LTS)** automatically via `winget` if missing *(if it installs Node.js for the first time, close the window and double-click `Setup.bat` once more)*.
   - Installs dependencies (including static `ffmpeg` and `ffprobe` binaries).
   - Enables silent start with Windows.
   - Launches **Home Cineplex** at <http://localhost:3400>.

3. **Connect your movie drives:**
   - Open **Settings → Library**, click **Choose Folder in Windows…** (or pick a drive in the visual browser), and let the initial scan finish.

4. **Restore watch history on a new PC *(optional)*:**
   - On your old PC: **Settings → Backup & Storage → Export Backup**.
   - On your new PC (after scanning your drives): **Settings → Backup & Storage → Import…** (matches titles by filename & size, even if drive letters changed).

### Watch on Phones, Tablets & Smart TVs
- Run `Allow Wi-Fi Firewall Access.bat` once (approve the Windows prompt).
- Open **Settings → Devices & Remote** on your PC and scan the **Home Wi-Fi QR Code** with your phone camera, or open the displayed `http://192.168.x.x:3400` link on your Smart TV.
- Optional: click **Turn On Remote Link** in **Devices & Remote** to watch outside your home via an encrypted, PIN-protected Cloudflare HTTPS link.

### Everyday Shortcuts & Scripts
| Action | How |
| --- | --- |
| Open desktop app window | Double-click `Start Home Cineplex.bat` or visit <http://localhost:3400> |
| Stop server & disable auto-start | `Disable Auto-Start & Stop Server.bat` |
| Re-enable silent auto-start | `Enable Auto-Start.bat` (or toggle in **Settings → Devices & Remote**) |
| View server logs | `data\server.log` |

## Quick Setup on macOS

1. **Clone and install dependencies:**
   ```bash
   git clone https://github.com/imabir17/Home_Ceneplex.git
   cd Home_Ceneplex
   npm install
   npm start
   ```
2. **Open Home Cineplex** at <http://localhost:3400>.
3. **Connect your movie folders:** Open **Settings → Library** and pick folders via the native **Finder** dialog or browse `~/Movies` and external drives under `/Volumes`.
4. **Optional auto-start at login:** Toggle auto-start in **Settings → Devices & Remote**, or run `node src/autostart.js enable` (creates a macOS LaunchAgent).

## Manual Development Start
```bash
npm install
npm start
```
