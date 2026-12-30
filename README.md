Video Bitrate & Size Calculator
A free, 100% client-side tool for estimating video render/output size from duration, video bitrate, and audio bitrate. It also shows YouTube's recommended upload bitrate for a selected resolution and FPS, and can reverse-calculate the required video bitrate from a target file size.

No uploads, no sign-up, and no external dependencies.

Live demo: https://meroviee.ir/video-size-bitrate-calculator/

Features
Live calculation of video size, audio size, and total size (MB/GB)
Duration input in HH:MM:SS or minutes + seconds
Preset resolutions from 240p to 8K, plus custom width × height
FPS presets from 23.976 to 120, plus custom FPS
Video bitrate input in Kbps/Mbps with quick presets
Audio bitrate presets (96–320 kbps), custom value, and mute option
YouTube recommended bitrate for SDR/HDR with one-click apply
Reverse calculator: target file size → required video bitrate
Container overhead options (0%, 1%, 2%, or custom)
Upload time estimate based on internet speed
Copy result, copy shareable settings link (query params), and reset
Persian/Arabic digit input support
Full RTL layout, responsive design, and accessible UI (labels, aria-live, focus states)
Query Parameters
The tool reads and restores its state from the URL, for example:

?dur=600&res=1920x1080&fps=30&vbr=8&abr=192&unit=mbps
Optional parameters: ovh (overhead %), hdr=1, target, tunit, upload.

Calculation Formula
Units used: 1 MB = 1024 KB = 1024 × 1024 bytes (binary file units), bitrate in kbps, duration in seconds.

bytes = (kbps × 1000 ÷ 8) × seconds
MB    = bytes ÷ (1024 × 1024)
GB    = MB ÷ 1024
Total size = (video bytes + audio bytes) × 1 + overhead% / 100
Reverse calculator:
targetBytes      = targetMB × 1024 × 1024
totalKbpsNeeded  = (targetBytes × 8 ÷ seconds) ÷ 1000
videoKbpsNeeded  = (totalKbpsNeeded ÷ (1 + overhead% / 100)) − audioKbps
Upload time:
uploadSeconds = (sizeMB × 1024 × 1024 × 8) ÷ (internetMbps × 1000000)
Default example: 10 minutes (600 s), 8 Mbps video + 192 kbps audio → 572.2 MB video + 13.7 MB audio = 585.9 MB (~0.57 GB).

FPS note: File size depends on bitrate and duration, not directly on FPS. FPS is used to select the 30 fps or 60 fps row in YouTube's recommendation (23.976 / 24 / 25 / 29.97 → 30 fps row; > 30 → 60 fps row).

Getting Started
No build step and no installation required.

# Option 1: Open the file directly
open index.html

# Option 2: Run a local static server
python3 -m http.server 8080
# Then visit http://localhost:8080
To deploy on GitHub Pages, enable Pages for this folder/branch. index.html is the entry point.

Tech Stack
HTML5 — semantic, RTL-first markup
CSS3 — custom properties, Grid/Flexbox, responsive breakpoints, prefers-reduced-motion
Vanilla JavaScript — no framework, no jQuery, no build tools, no network requests
JSON-LD — FAQPage structured data
Fonts — RaviFaNum (Meroviee) with fallbacks: Vazirmatn, IRANSans, Tahoma, sans-serif
Project Structure
video-size-bitrate-calculator/
├── index.html          # Standalone page (SEO/OG tags, JSON-LD)
├── styles.css          # Scoped styles (.vbits-*)
├── script.js           # Calculation core + DOM wiring
├── assets/             # Placeholder for screenshots / OG image
├── README.md
└── LICENSE
The pure calculation core is also exported as a UMD-style module (MerovieeVideoBitrate) and can be imported with require() in Node for testing.

Screenshot


Placeholder: add assets/screenshot.png (e.g., 1440×900) after the first release.

Related Meroviee Tools
Video Bitrate & Size Calculator — Live page
Frames to Timecode Calculator — Frame ↔ timecode ↔ seconds
YouTube Thumbnail Preview & Safe-Zone Test — Thumbnail preview and safe-zone check
SRT/VTT Subtitle Sync & Converter — Subtitle shift and format conversion
Products: Master Edit Pack · Master YouTube Pack
The WordPress-ready version (scoped mv-vbits-* classes, separate tool.html / tool.css / tool.js / faq-schema.jsonld, and a single-file embed.html) is available in the site/ folder of the parent project.

License
MIT © 2026 Meroviee