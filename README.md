# ماشین‌حساب حجم و بیت‌ریت ویدیو — Meroviee Video Bitrate & Size Calculator

ابزار رایگان و کاملاً کلاینت‌ساید برای تخمین **حجم خروجی رندر** بر اساس مدت، بیت‌ریت ویدیو و صدا، نمایش **بیت‌ریت پیشنهادی یوتیوب** و محاسبه معکوس بیت‌ریت از روی حجم هدف. بدون آپلود فایل، بدون ثبت‌نام و بدون وابستگی خارجی.

A free, 100% client-side **video bitrate & file size calculator**: estimate render/upload size, see YouTube's recommended upload bitrate for a resolution and FPS, and reverse-calculate the video bitrate needed to hit a target file size. No uploads, no sign-up, no dependencies.

**Live demo:** https://meroviee.ir/video-bitrate-size-calculator/

---

## ✨ امکانات / Features

| فارسی | English |
| --- | --- |
| محاسبه زنده حجم ویدیو، حجم صدا و حجم کل (MB/GB) | Live video, audio and total size output (MB/GB) |
| ورود مدت به دو حالت `HH:MM:SS` یا «دقیقه + ثانیه» | Duration input as `HH:MM:SS` or minutes + seconds |
| رزولوشن‌های آماده 240p تا 8K + رزولوشن سفارشی | Preset resolutions 240p → 8K + custom width × height |
| FPS از 23.976 تا 120 + سفارشی | FPS presets 23.976 → 120 + custom |
| بیت‌ریت ویدیو با واحد Kbps/Mbps و پریست سریع | Video bitrate in Kbps/Mbps with quick presets |
| بیت‌ریت صدا (96 تا 320 kbps)، سفارشی و حالت بدون صدا | Audio bitrate (96–320 kbps), custom and mute option |
| پیشنهاد بیت‌ریت یوتیوب برای SDR/HDR + دکمه «اعمال» | YouTube SDR/HDR bitrate recommendation + one-click apply |
| ماشین‌حساب معکوس: از حجم هدف به بیت‌ریت لازم | Reverse calculator: from target size to required bitrate |
| Overhead کانتینر (0٪، 1٪، 2٪ یا سفارشی) | Container overhead (0%, 1%, 2% or custom) |
| تخمین زمان آپلود بر اساس سرعت اینترنت | Upload time estimate from connection speed |
| کپی نتیجه، کپی لینک اشتراک (query params)، ریست | Copy result, copy share link (query params), reset |
| پشتیبانی از اعداد فارسی/عربی در ورودی‌ها | Persian/Arabic digit input support |
| راست‌به‌چپ کامل، ریسپانسیو، دسترس‌پذیر | Full RTL, responsive, accessible (labels, aria-live, focus states) |

### Query parameters

The tool reads and restores its state from the URL, e.g.:

```text
?dur=600&res=1920x1080&fps=30&vbr=8&abr=192&unit=mbps
```

Optional parameters: `ovh` (overhead %), `hdr=1`, `target`, `tunit`, `upload`.

---

## 🧮 فرمول محاسبه / Formula

Units used: **1 MB = 1024 KB = 1024 × 1024 bytes** (binary file units), bitrate in kbps, duration in seconds.

```text
bytes = (kbps × 1000 ÷ 8) × seconds
MB    = bytes ÷ (1024 × 1024)
GB    = MB ÷ 1024
```

- **Total size** = video bytes + audio bytes, multiplied by `1 + overhead% / 100`
- **Reverse calculator:**

```text
targetBytes      = targetMB × 1024 × 1024
totalKbpsNeeded  = (targetBytes × 8 ÷ seconds) ÷ 1000
videoKbpsNeeded  = (totalKbpsNeeded ÷ (1 + overhead% / 100)) − audioKbps
```

- **Upload time:**

```text
uploadSeconds = (sizeMB × 1024 × 1024 × 8) ÷ (internetMbps × 1000000)
```

> **Default example:** 10 minutes (600 s), 8 Mbps video + 192 kbps audio → 572.2 MB video + 13.7 MB audio = **585.9 MB** (~0.57 GB).

> **FPS note:** file size depends on bitrate and duration, not on FPS directly. FPS only selects the 30 fps or 60 fps row in YouTube's recommendation (23.976 / 24 / 25 / 29.97 → 30 fps row; > 30 → 60 fps row).

---

## 🚀 اجرا / Getting started

No build step, no install.

```bash
# Option 1: just open the file
open index.html

# Option 2: local static server
python3 -m http.server 8080
# then visit http://localhost:8080
```

Deploy to **GitHub Pages** by enabling Pages for this folder/branch — `index.html` is the entry point.

---

## 🛠 Tech stack

- **HTML5** — semantic, RTL-first markup
- **CSS3** — custom properties, grid/flexbox, responsive breakpoints, `prefers-reduced-motion`
- **Vanilla JavaScript** — no framework, no jQuery, no build tools, no network requests
- **JSON-LD** — FAQPage structured data
- **Fonts** — `RaviFaNum` (Meroviee site) with fallbacks: `Vazirmatn`, `IRANSans`, `Tahoma`, `sans-serif`

### Project structure

```text
video-size-bitrate-calculator/
├── index.html          # Standalone page (SEO/OG tags, JSON-LD)
├── styles.css          # Scoped styles (.vbits-*)
├── script.js           # Calculation core + DOM wiring
├── assets/             # Placeholder for screenshots / OG image
├── README.md
└── LICENSE
```

The pure calculation core is also UMD-style exported (`MerovieeVideoBitrate`) and can be `require()`d in Node for tests.

---

## 📸 Screenshot

![Video bitrate & size calculator screenshot](assets/screenshot.png)

> Placeholder: add `assets/screenshot.png` (e.g. 1440×900) after the first release.

---

## 🔗 Meroviee tools & related pages

- [ماشین‌حساب حجم و بیت‌ریت ویدیو](https://meroviee.ir/video-bitrate-size-calculator/) — live page
- [تبدیل فریم به تایم‌کد](https://meroviee.ir/frames-to-timecode-calculator/) — frame ↔ timecode ↔ seconds
- [پیش‌نمایش و بررسی تامنیل یوتیوب](https://meroviee.ir/thumbnail-preview/) — YouTube thumbnail safe-zone tester
- [شیفت و تبدیل زیرنویس SRT/VTT](https://meroviee.ir/subtitle-sync-converter/) — subtitle sync & conversion
- Products: [پک مستر ادیت](https://meroviee.ir/product/master-edit) · [پک مستر یوتیوب](https://meroviee.ir/product/master-youtube)

The WordPress-ready version (scoped `mv-vbits-*` classes, separate `tool.html` / `tool.css` / `tool.js` / `faq-schema.jsonld` / single-file `embed.html`) lives in the `site/` folder of the parent project.

---

## 📄 License

[MIT](LICENSE) © 2026 Meroviee
