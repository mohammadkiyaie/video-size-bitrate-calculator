/*!
 * مرووی — ماشین‌حساب حجم و بیت‌ریت ویدیو
 * Vanilla JS، بدون وابستگی خارجی، تمام محاسبات داخل مرورگر.
 * ساختار: هسته محاسباتی خالص (قابل تست) + لایه اتصال DOM.
 */
(function (root, factory) {
  'use strict';
  var api = factory(root, root.document);
  if (typeof module === 'object' && module.exports) { module.exports = api; }
  root.MerovieeVideoBitrate = api;
})(typeof window !== 'undefined' ? window : this, function (win, doc) {
  'use strict';

  /* ======================================================================
   * 1) Constants
   * ==================================================================== */
  var UNITS = { KB: 1024, MB: 1024 * 1024, GB: 1024 * 1024 * 1024 };
  var AUDIO_PRESETS = [96, 128, 160, 192, 256, 320];
  var VIDEO_PRESETS_MBPS = [1, 2.5, 5, 8, 12, 16, 20, 35, 45, 68];
  var UPLOAD_PRESETS = [10, 20, 50, 100, 200];

  var RESOLUTIONS = [
    { key: '426x240', w: 426, h: 240, label: '240p', youtubeRow: null },
    { key: '640x360', w: 640, h: 360, label: '360p', youtubeRow: '360' },
    { key: '854x480', w: 854, h: 480, label: '480p', youtubeRow: '480' },
    { key: '1280x720', w: 1280, h: 720, label: '720p', youtubeRow: '720' },
    { key: '1920x1080', w: 1920, h: 1080, label: '1080p', youtubeRow: '1080' },
    { key: '2560x1440', w: 2560, h: 1440, label: '1440p', youtubeRow: '1440' },
    { key: '3840x2160', w: 3840, h: 2160, label: '2160p (4K)', youtubeRow: '2160' },
    { key: '7680x4320', w: 7680, h: 4320, label: '4320p (8K)', youtubeRow: '4320' }
  ];

  var FPS_PRESETS = ['23.976', '24', '25', '29.97', '30', '48', '50', '59.94', '60', '120'];

  /* YouTube recommended upload bitrates (Mbps, video only). Values are ranges;
   * a single number means YouTube publishes one figure (we treat it as min==max).
   * 30fps row applies to fps <= 30 (incl. 23.976/24/25/29.97), 60fps row to > 30. */
  var YOUTUBE_BITRATES = {
    SDR: {
      '4320': { 30: [80, 160], 60: [120, 240] },
      '2160': { 30: [35, 45], 60: [53, 68] },
      '1440': { 30: [16, 16], 60: [24, 24] },
      '1080': { 30: [8, 8], 60: [12, 12] },
      '720': { 30: [5, 5], 60: [7.5, 7.5] },
      '480': { 30: [2.5, 2.5], 60: null },
      '360': { 30: [1, 1], 60: null }
    },
    HDR: {
      '4320': { 30: [100, 200], 60: [150, 300] },
      '2160': { 30: [44, 56], 60: [66, 85] },
      '1440': { 30: [20, 20], 60: [30, 30] },
      '1080': { 30: [10, 10], 60: [15, 15] },
      '720': { 30: [6.5, 6.5], 60: [9.5, 9.5] },
      '480': { 30: null, 60: null },
      '360': { 30: null, 60: null }
    }
  };

  /* ======================================================================
   * 2) Number helpers (Persian / Arabic digits, separators)
   * ==================================================================== */
  var PERSIAN_RE = /[\u06F0-\u06F9]/;
  var ARABIC_INDIC_RE = /[\u0660-\u0669]/;

  function toLatinDigits(str) {
    return String(str == null ? '' : str)
      .replace(/[\u06F0-\u06F9]/g, function (d) { return String(d.charCodeAt(0) - 0x06F0); })
      .replace(/[\u0660-\u0669]/g, function (d) { return String(d.charCodeAt(0) - 0x0660); })
      .replace(/[\u066B]/g, '.')   // Arabic decimal separator
      .replace(/[\u066C]/g, '')    // Arabic thousands separator
      .replace(/[\u060C]/g, '.')   // Arabic comma used as decimal by some Persian keyboards
      .replace(/\u200C/g, '')      // ZWNJ
      .replace(/\u00A0/g, ' ')     // NBSP
      .trim();
  }

  /** Parse a numeric input; returns NaN for empty/invalid/negative. */
  function num(value) {
    if (typeof value === 'number') return Number.isFinite(value) ? value : NaN;
    var s = toLatinDigits(value).replace(/,/g, '');
    if (s === '') return NaN;
    if (!/^[+-]?(\d+\.?\d*|\.\d+)$/.test(s)) return NaN;
    var n = parseFloat(s);
    return Number.isFinite(n) ? n : NaN;
  }

  /** Parses a "9:30" style minutes:seconds string (Persian digits allowed). */
  function parseMinSec(value) {
    var s = toLatinDigits(value).replace(/\s+/g, '');
    if (s === '') return NaN;
    if (!/^\d+([.:]\d+){0,2}$/.test(s)) return NaN;
    var parts = s.split(/[.:]/).map(function (p) { return parseInt(p, 10); });
    if (parts.length === 1) return parts[0];
    if (parts.length === 2) return parts[0] * 60 + parts[1];
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }

  /** Formats a number for fa-IR display; keeps Latin digits only when asked. */
  function formatNum(value, digits) {
    if (!Number.isFinite(value)) return '—';
    var d = typeof digits === 'number' ? digits : 1;
    try {
      return new Intl.NumberFormat('fa-IR', { maximumFractionDigits: d, minimumFractionDigits: 0 }).format(value);
    } catch (e) {
      return String(Math.round(value * Math.pow(10, d)) / Math.pow(10, d));
    }
  }

  function formatNumberLatin(value, digits) {
    if (!Number.isFinite(value)) return '—';
    var d = typeof digits === 'number' ? digits : 2;
    var f = Math.pow(10, d);
    var rounded = Math.round(value * f) / f;
    return rounded.toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: 0 });
  }

  function pad2(n) { return String(n).padStart(2, '0'); }

  /** Seconds -> HH:MM:SS (Latin digits), used for share params and copy text. */
  function secondsToHMS(seconds) {
    var s = Math.max(0, Math.round(seconds));
    var h = Math.floor(s / 3600);
    var m = Math.floor((s % 3600) / 60);
    var sec = s % 60;
    return pad2(h) + ':' + pad2(m) + ':' + pad2(sec);
  }

  /** Seconds -> human friendly Persian duration, e.g. "۲ ساعت و ۱۵ دقیقه". */
  function formatDuration(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) return '—';
    var s = Math.round(seconds);
    var h = Math.floor(s / 3600);
    var m = Math.floor((s % 3600) / 60);
    var sec = s % 60;
    var parts = [];
    if (h) parts.push(formatNum(h, 0) + ' ساعت');
    if (m) parts.push(formatNum(m, 0) + ' دقیقه');
    if (sec || !parts.length) parts.push(formatNum(sec, 0) + ' ثانیه');
    return parts.join(' و ');
  }

  function formatClock(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) return '—';
    return pad2(Math.floor(seconds / 3600)) + ':' + pad2(Math.floor((seconds % 3600) / 60)) + ':' + pad2(Math.round(seconds) % 60);
  }

  /* ======================================================================
   * 3) Pure calculation core
   * ==================================================================== */
  /**
   * Duration in seconds from multiple user input shapes.
   * mode: 'hms' -> hours/minutes/seconds fields; 'ms' -> minutes + seconds.
   */
  function durationFromInputs(mode, parts) {
    if (mode === 'hms') {
      var h = num(parts.hours || 0), m = num(parts.minutes || 0), s = num(parts.seconds || 0);
      if (Number.isNaN(h) || Number.isNaN(m) || Number.isNaN(s)) return NaN;
      if (h < 0 || m < 0 || s < 0) return NaN;
      // Normalise minutes/seconds > 60 gracefully (e.g. 0:75:30 -> 1:15:30)
      return h * 3600 + m * 60 + s;
    }
    if (mode === 'ms') {
      var mm = num(parts.minutes || 0), ss = num(parts.seconds || 0);
      if (Number.isNaN(mm) || Number.isNaN(ss)) return NaN;
      if (mm < 0 || ss < 0) return NaN;
      return mm * 60 + ss;
    }
    return NaN;
  }

  /**
   * Size estimation.
   * videoKbps / audioKbps in kbit/s, duration in seconds, overheadPct in percent (0..100).
   */
  function calculateSize(options) {
    var videoKbps = num(options.videoKbps);
    var audioKbps = num(options.audioKbps);
    var duration = num(options.durationSeconds);
    var overheadPct = Number.isFinite(num(options.overheadPct)) ? num(options.overheadPct) : 0;
    if (!Number.isFinite(videoKbps) || !Number.isFinite(audioKbps) || !Number.isFinite(duration)) {
      return { ok: false, error: 'invalid' };
    }
    if (duration <= 0) return { ok: false, error: 'duration' };
    if (videoKbps < 0 || audioKbps < 0) return { ok: false, error: 'negative' };
    if (overheadPct < 0 || overheadPct > 100) return { ok: false, error: 'overhead' };

    var videoBytes = (videoKbps * 1000 / 8) * duration;
    var audioBytes = (audioKbps * 1000 / 8) * duration;
    var rawBytes = videoBytes + audioBytes;
    var overheadBytes = rawBytes * (overheadPct / 100);
    var totalBytes = rawBytes + overheadBytes;

    return {
      ok: true,
      durationSeconds: duration,
      videoKbps: videoKbps,
      audioKbps: audioKbps,
      overheadPct: overheadPct,
      totalKbps: videoKbps + audioKbps,
      videoBytes: videoBytes,
      audioBytes: audioBytes,
      overheadBytes: overheadBytes,
      totalBytes: totalBytes,
      videoMB: videoBytes / UNITS.MB,
      audioMB: audioBytes / UNITS.MB,
      overheadMB: overheadBytes / UNITS.MB,
      totalMB: totalBytes / UNITS.MB,
      totalGB: totalBytes / UNITS.GB,
      videoGB: videoBytes / UNITS.GB,
      audioGB: audioBytes / UNITS.GB
    };
  }

  /**
   * Reverse calculator: given target size, find the video bitrate needed.
   * target MB/GB is converted to bytes with binary units (1 MB = 1024*1024 bytes).
   * Audio and container overhead are subtracted from the budget.
   */
  function calculateBitrateForSize(options) {
    var target = num(options.targetSize);
    var targetUnit = options.targetUnit === 'GB' ? 'GB' : 'MB';
    var duration = num(options.durationSeconds);
    var audioKbps = Number.isFinite(num(options.audioKbps)) ? num(options.audioKbps) : 0;
    var overheadPct = Number.isFinite(num(options.overheadPct)) ? num(options.overheadPct) : 0;

    if (Number.isNaN(target) || target <= 0) return { ok: false, error: 'target' };
    if (Number.isNaN(duration) || duration <= 0) return { ok: false, error: 'duration' };
    if (Number.isNaN(audioKbps) || audioKbps < 0) return { ok: false, error: 'audio' };
    if (Number.isNaN(overheadPct) || overheadPct < 0 || overheadPct > 100) return { ok: false, error: 'overhead' };

    var targetBytes = target * (targetUnit === 'GB' ? UNITS.GB : UNITS.MB);
    var targetBits = targetBytes * 8;
    var totalKbpsNeeded = (targetBits / duration) / 1000;
    var overheadFactor = 1 + overheadPct / 100;
    var videoKbpsNeeded = (totalKbpsNeeded / overheadFactor) - audioKbps;

    return {
      ok: true,
      targetSize: target,
      targetUnit: targetUnit,
      targetBytes: targetBytes,
      totalKbpsNeeded: totalKbpsNeeded,
      audioKbps: audioKbps,
      videoKbpsNeeded: videoKbpsNeeded,
      videoMbpsNeeded: videoKbpsNeeded / 1000,
      isNegative: videoKbpsNeeded < 0,
      durationSeconds: duration
    };
  }

  /** Upload time estimate: file size in MB / connection in Mbps. */
  function calculateUploadTime(sizeMB, internetMbps) {
    var mb = num(sizeMB);
    var mbps = num(internetMbps);
    if (Number.isNaN(mb) || mb < 0 || Number.isNaN(mbps) || mbps <= 0) return null;
    var seconds = (mb * 1024 * 1024 * 8) / (mbps * 1000000);
    return { seconds: seconds, sizeMB: mb, mbps: mbps };
  }

  /* ======================================================================
   * 4) YouTube recommendation logic
   * ==================================================================== */
  /** Human-readable bitrate range: "X تا Y" for ranges, "X" for single-value rows. */
  function formatRange(min, max, unitSuffix) {
    var suffix = unitSuffix === undefined ? ' Mbps' : unitSuffix;
    if (min === max) return formatNumberLatin(min, 2) + suffix;
    return formatNumberLatin(min, 2) + ' تا ' + formatNumberLatin(max, 2) + suffix;
  }

  function fpsGroup(fps) {
    var f = num(fps);
    if (Number.isNaN(f) || f <= 0) return null;
    return f > 30 ? 60 : 30;
  }

  /** Find the closest preset row for a custom resolution by nearest height. */
  function resolutionRow(resolution) {
    if (!resolution) return null;
    if (resolution.youtubeRow) return resolution.youtubeRow;
    var h = num(resolution.h);
    if (Number.isNaN(h) || h <= 0) return null;
    var best = null, bestDiff = Infinity;
    RESOLUTIONS.forEach(function (r) {
      if (!r.youtubeRow) return;
      var diff = Math.abs(r.h - h);
      if (diff < bestDiff) { bestDiff = diff; best = r.youtubeRow; }
    });
    return best;
  }

  /**
   * Returns suggestion object for YouTube.
   * range = [min, max] in Mbps video bitrate, or null if YouTube publishes no fixed value.
   */
  function getYouTubeSuggestion(options) {
    var res = options.resolution || null;
    var mode = options.mode === 'HDR' ? 'HDR' : 'SDR';
    var group = fpsGroup(options.fps);
    if (!res || !group) return { ok: false, error: 'input' };

    var row = resolutionRow(res);
    var table = YOUTUBE_BITRATES[mode];
    var rowData = row && table[row] ? table[row] : null;
    if (!rowData) return { ok: false, error: 'row' };

    var range = rowData[group];
    if (!range) {
      return {
        ok: true,
        hasValue: false,
        mode: mode, fpsGroupName: group, row: row,
        label: res.label || (res.w + '×' + res.h),
        note: mode === 'HDR'
          ? 'یوتیوب برای این رزولوشن در حالت HDR عدد رسمی ثابت اعلام نکرده؛ معادل SDR یا کمی بالاتر انتخاب کنید.'
          : 'یوتیوب برای این رزولوشن با این نرخ فریم عدد رسمی ثابت اعلام نکرده است.'
      };
    }
    return {
      ok: true,
      hasValue: true,
      min: range[0], max: range[1],
      mid: (range[0] + range[1]) / 2,
      mode: mode, fpsGroupName: group, row: row,
      label: res.label || (res.w + '×' + res.h),
      audioRange: [128, 320]
    };
  }

  /** Friendly verdict for the reverse calculator against the selected resolution. */
  function judgeBitrateFit(videoKbps, suggestion) {
    if (!Number.isFinite(videoKbps) || videoKbps < 0) return null;
    if (!suggestion || !suggestion.ok) return { level: 'unknown', message: 'رزولوشن یا FPS مشخص نیست؛ مقایسه با بیت‌ریت پیشنهادی یوتیوب ممکن نیست.' };
    if (!suggestion.hasValue) return { level: 'unknown', message: 'برای این رزولوشن در این حالت، یوتیوب عدد رسمی ثابت اعلام نکرده است؛ مقایسه تقریبی است.' };

    var mbps = videoKbps / 1000;
    var min = suggestion.min, max = suggestion.max;
    var lowFloor = min * 0.5;
    var highCeil = max * 2;

    if (mbps < lowFloor) {
      return { level: 'low', message: 'بیت‌ریت به‌دست‌آمده بسیار کمتر از پیشنهاد یوتیوب (' + formatNumberLatin(min, 2) + ' Mbps) است؛ ممکن است کیفیت تصویر افت کند یا یوتیوب آن را دوباره فشرده کند.' };
    }
    if (mbps < min) {
      return { level: 'slightly-low', message: 'کمی کمتر از حداقل پیشنهادی یوتیوب (' + formatNumberLatin(min, 2) + ' Mbps) است؛ برای ویدیوی آرام قابل قبول است اما برای صحنه‌های پرتحرک کافی نیست.' };
    }
    if (mbps > highCeil) {
      return { level: 'high', message: 'خیلی بیشتر از سقف پیشنهادی یوتیوب (' + formatNumberLatin(max, 2) + ' Mbps) است؛ فقط حجم و زمان آپلود را زیاد می‌کند و کیفیت نهایی را بهتر نمی‌کند.' };
    }
    if (mbps > max) {
      return { level: 'slightly-high', message: 'کمی بالاتر از سقف پیشنهادی یوتیوب (' + formatNumberLatin(max, 2) + ' Mbps) است؛ اشکالی ندارد، اما یوتیوب دوباره فشرده‌اش می‌کند.' };
    }
    return { level: 'good', message: 'در محدوده پیشنهادی یوتیوب (' + formatNumberLatin(min, 2) + ' تا ' + formatNumberLatin(max, 2) + ' Mbps) قرار دارد؛ انتخاب منطقی است.' };
  }

  /* ======================================================================
   * 5) Serialization (query params + share/copy text)
   * ==================================================================== */
  function parseQuery(search) {
    var out = {};
    var q = String(search || '').replace(/^\?/, '');
    if (!q) return out;
    q.split('&').forEach(function (pair) {
      if (!pair) return;
      var idx = pair.indexOf('=');
      var k = decodeURIComponent(idx === -1 ? pair : pair.slice(0, idx));
      var v = decodeURIComponent(idx === -1 ? '' : pair.slice(idx + 1));
      out[k] = v;
    });
    return out;
  }

  /** Build query string for current state. Keeps it compact and readable. */
  function buildQueryString(state) {
    var params = [];
    params.push('dur=' + encodeURIComponent(String(state.durationSeconds)));
    params.push('res=' + encodeURIComponent(state.resolutionKey || (state.width + 'x' + state.height)));
    params.push('fps=' + encodeURIComponent(String(state.fps)));
    params.push('vbr=' + encodeURIComponent(String(state.videoMbps)));
    params.push('abr=' + encodeURIComponent(String(state.audioKbps)));
    params.push('unit=' + encodeURIComponent(state.videoUnit || 'mbps'));
    if (state.overheadPct) params.push('ovh=' + encodeURIComponent(String(state.overheadPct)));
    if (state.mode && state.mode !== 'size') params.push('mode=' + encodeURIComponent(state.mode));
    if (state.hdr) params.push('hdr=1');
    return params.join('&');
  }

  /** Build a concise Persian summary suitable for pasting into notes. */
  function buildSummary(state, size, suggestion) {
    var lines = [];
    lines.push('ماشین‌حساب حجم و بیت‌ریت ویدیو — مرووی');
    lines.push('مدت: ' + secondsToHMS(state.durationSeconds) + ' (' + formatDuration(state.durationSeconds) + ')');
    lines.push('رزولوشن: ' + state.resolutionLabel + ' | FPS: ' + state.fps);
    lines.push('بیت‌ریت ویدیو: ' + formatNumberLatin(state.videoKbps / 1000, 3) + ' Mbps' + (state.audioKbps > 0 ? ' | صدا: ' + formatNumberLatin(state.audioKbps, 0) + ' kbps' : ' | بدون صدا'));
    if (state.overheadPct > 0) lines.push('Overhead کانتینر: ' + formatNumberLatin(state.overheadPct, 1) + '٪');
    if (size && size.ok) {
      lines.push('حجم ویدیو: ' + formatNumberLatin(size.videoMB, 1) + ' MB | حجم صدا: ' + formatNumberLatin(size.audioMB, 1) + ' MB');
      lines.push('حجم کل تقریبی: ' + formatNumberLatin(size.totalMB, 1) + ' MB (' + formatNumberLatin(size.totalGB, 2) + ' GB)');
      lines.push('بیت‌ریت کل: ' + formatNumberLatin(size.totalKbps / 1000, 3) + ' Mbps');
    }
    if (suggestion && suggestion.ok && suggestion.hasValue) {
      lines.push('پیشنهاد یوتیوب (' + (suggestion.mode === 'HDR' ? 'HDR' : 'SDR') + ' / ' + suggestion.fpsGroupName + 'fps): ' + formatRange(suggestion.min, suggestion.max) + ' ویدیو + صدای 128-320 kbps');
    }
    lines.push('محاسبه با 1MB = 1024KB');
    return lines.join('\n');
  }

  /* ======================================================================
   * 6) DOM layer (browser only)
   * ==================================================================== */
  if (!doc) return {
    toLatinDigits: toLatinDigits, num: num, parseMinSec: parseMinSec,
    formatNum: formatNum, formatNumberLatin: formatNumberLatin, secondsToHMS: secondsToHMS,
    formatDuration: formatDuration, formatClock: formatClock,
    durationFromInputs: durationFromInputs, calculateSize: calculateSize,
    calculateBitrateForSize: calculateBitrateForSize, calculateUploadTime: calculateUploadTime,
    fpsGroup: fpsGroup, resolutionRow: resolutionRow, getYouTubeSuggestion: getYouTubeSuggestion,
    judgeBitrateFit: judgeBitrateFit, parseQuery: parseQuery, buildQueryString: buildQueryString,
    buildSummary: buildSummary, RESOLUTIONS: RESOLUTIONS, UNITS: UNITS,
    YOUTUBE_BITRATES: YOUTUBE_BITRATES, AUDIO_PRESETS: AUDIO_PRESETS, VIDEO_PRESETS_MBPS: VIDEO_PRESETS_MBPS,
    UPLOAD_PRESETS: UPLOAD_PRESETS, FPS_PRESETS: FPS_PRESETS
  };

  var $ = function (sel, ctx) { return (ctx || doc).querySelector(sel); };
  var $$ = function (sel, ctx) { return Array.prototype.slice.call((ctx || doc).querySelectorAll(sel)); };

  function initTool(rootEl) {
    if (!rootEl) return null;
    var DEFAULTS = {
      durationMode: 'hms', hours: 0, minutes: 10, seconds: 0,
      resolutionKey: '1920x1080', customWidth: '', customHeight: '',
      fpsKey: '30', customFps: '',
      videoMbps: 8, videoUnit: 'mbps',
      audioEnabled: true, audioKbps: 192, customAudio: '',
      targetMode: 'SDR',
      overheadPct: 0,
      customOverhead: '',
      targetSize: 600, targetUnit: 'MB',
      uploadMbps: 50,
      reverseEnabled: false
    };
    var state = Object.assign({}, DEFAULTS);

    /* ---------- element refs ---------- */
    var el = {
      root: rootEl,
      timeModeBtns: $$('[data-vbits="time-mode"]', rootEl),
      hmsWrap: $('[data-vbits="hms-fields"]', rootEl),
      msWrap: $('[data-vbits="ms-fields"]', rootEl),
      hours: $('[data-vbits="hours"]', rootEl),
      minutes: $('[data-vbits="minutes"]', rootEl),
      seconds: $('[data-vbits="seconds"]', rootEl),
      minutes2: $('[data-vbits="minutes2"]', rootEl),
      seconds2: $('[data-vbits="seconds2"]', rootEl),
      resSelect: $('[data-vbits="resolution"]', rootEl),
      customResWrap: $('[data-vbits="custom-res"]', rootEl),
      customW: $('[data-vbits="custom-w"]', rootEl),
      customH: $('[data-vbits="custom-h"]', rootEl),
      fpsSelect: $('[data-vbits="fps"]', rootEl),
      customFpsWrap: $('[data-vbits="custom-fps-wrap"]', rootEl),
      customFps: $('[data-vbits="custom-fps"]', rootEl),
      videoInput: $('[data-vbits="video-bitrate"]', rootEl),
      videoUnit: $('[data-vbits="video-unit"]', rootEl),
      videoPresets: $$('[data-vbits="video-preset"]', rootEl),
      audioEnabled: $('[data-vbits="audio-enabled"]', rootEl),
      audioSelect: $('[data-vbits="audio-bitrate"]', rootEl),
      customAudioWrap: $('[data-vbits="custom-audio-wrap"]', rootEl),
      customAudio: $('[data-vbits="custom-audio"]', rootEl),
      targetMode: $('[data-vbits="target-mode"]', rootEl),
      overheadSelect: $('[data-vbits="overhead"]', rootEl),
      customOverheadWrap: $('[data-vbits="custom-overhead-wrap"]', rootEl),
      customOverhead: $('[data-vbits="custom-overhead"]', rootEl),
      // outputs
      outTotal: $('[data-vbits="out-total"]', rootEl),
      outTotalSub: $('[data-vbits="out-total-sub"]', rootEl),
      outVideo: $('[data-vbits="out-video"]', rootEl),
      outAudio: $('[data-vbits="out-audio"]', rootEl),
      outOverhead: $('[data-vbits="out-overhead"]', rootEl),
      outTotalKbps: $('[data-vbits="out-total-kbps"]', rootEl),
      outFormula: $('[data-vbits="out-formula"]', rootEl),
      errors: $('[data-vbits="errors"]', rootEl),
      // youtube
      ytRange: $('[data-vbits="yt-range"]', rootEl),
      ytMeta: $('[data-vbits="yt-meta"]', rootEl),
      ytApplies: $$('[data-vbits="yt-apply"]', rootEl),
      ytNote: $('[data-vbits="yt-note"]', rootEl),
      // reverse
      reverseTab: $('[data-vbits="tab-reverse"]', rootEl),
      forwardTab: $('[data-vbits="tab-forward"]', rootEl),
      panelForward: $('[data-vbits="panel-forward"]', rootEl),
      panelReverse: $('[data-vbits="panel-reverse"]', rootEl),
      targetSize: $('[data-vbits="target-size"]', rootEl),
      targetUnit: $('[data-vbits="target-unit"]', rootEl),
      reverseOut: $('[data-vbits="reverse-out"]', rootEl),
      reverseValue: $('[data-vbits="reverse-value"]', rootEl),
      reverseSub: $('[data-vbits="reverse-sub"]', rootEl),
      reverseJudge: $('[data-vbits="reverse-judge"]', rootEl),
      // upload
      uploadMbps: $('[data-vbits="upload-speed"]', rootEl),
      uploadPresets: $$('[data-vbits="upload-preset"]', rootEl),
      uploadOut: $('[data-vbits="upload-out"]', rootEl),
      // actions
      copyResult: $('[data-vbits="copy-result"]', rootEl),
      copyLink: $('[data-vbits="copy-link"]', rootEl),
      reset: $('[data-vbits="reset"]', rootEl),
      status: $('[data-vbits="status"]', rootEl),
      toast: $('[data-vbits="toast"]', rootEl),
      ytTableRows: $$('[data-vbits-row]', rootEl)
    };

    var toastTimer = null;
    var lastResult = null;

    function toast(msg) {
      if (!el.toast) return;
      el.toast.textContent = msg;
      el.toast.classList.add('is-visible');
      clearTimeout(toastTimer);
      toastTimer = setTimeout(function () { el.toast.classList.remove('is-visible'); }, 2200);
    }

    function setStatus(msg, kind) {
      if (!el.status) return;
      el.status.textContent = msg || '';
      el.status.className = 'vbits-foot__status' + (kind ? ' is-' + kind : '');
    }

    function markInvalid(input, invalid) {
      if (!input) return;
      input.classList.toggle('is-invalid', !!invalid);
      if (invalid) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid');
    }

    /* ---------- state <-> DOM ---------- */
    function getResolution() {
      if (state.resolutionKey === 'custom') {
        var w = num(state.customWidth), h = num(state.customHeight);
        if (Number.isNaN(w) || Number.isNaN(h) || w <= 0 || h <= 0) return null;
        return { key: 'custom', w: w, h: h, label: 'سفارشی ' + w + '×' + h, youtubeRow: null };
      }
      return RESOLUTIONS.filter(function (r) { return r.key === state.resolutionKey; })[0] || null;
    }

    function getFps() {
      if (state.fpsKey === 'custom') {
        var f = num(state.customFps);
        if (Number.isNaN(f) || f <= 0) return NaN;
        return f;
      }
      return num(state.fpsKey);
    }

    function getDuration() {
      if (state.durationMode === 'hms') {
        return durationFromInputs('hms', { hours: state.hours, minutes: state.minutes, seconds: state.seconds });
      }
      return durationFromInputs('ms', { minutes: state.minutes, seconds: state.seconds });
    }

    function getVideoKbps() {
      var v = num(state.videoMbps);
      if (Number.isNaN(v)) return NaN;
      return state.videoUnit === 'mbps' ? v * 1000 : v;
    }

    function syncFieldsFromState() {
      // time mode
      el.timeModeBtns.forEach(function (b) {
        var on = b.getAttribute('data-mode') === state.durationMode;
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      el.hmsWrap.hidden = state.durationMode !== 'hms';
      el.msWrap.hidden = state.durationMode !== 'ms';
      if (el.hours) el.hours.value = state.hours === 0 ? '0' : String(state.hours);
      if (el.minutes) el.minutes.value = String(state.minutes);
      if (el.seconds) el.seconds.value = String(state.seconds);
      if (el.minutes2) el.minutes2.value = String(state.minutes);
      if (el.seconds2) el.seconds2.value = String(state.seconds);

      // resolution
      el.resSelect.value = state.resolutionKey;
      el.customResWrap.hidden = state.resolutionKey !== 'custom';
      if (el.customW) el.customW.value = state.customWidth;
      if (el.customH) el.customH.value = state.customHeight;

      // fps
      el.fpsSelect.value = state.fpsKey;
      el.customFpsWrap.hidden = state.fpsKey !== 'custom';
      if (el.customFps) el.customFps.value = state.customFps;

      // video bitrate
      if (el.videoInput) el.videoInput.value = String(state.videoMbps);
      if (el.videoUnit) el.videoUnit.value = state.videoUnit;
      el.videoPresets.forEach(function (b) {
        var val = parseFloat(b.getAttribute('data-value'));
        var active = state.videoUnit === 'mbps' && Math.abs(val - num(state.videoMbps)) < 1e-9;
        b.setAttribute('aria-pressed', active ? 'true' : 'false');
      });

      // audio
      if (el.audioEnabled) el.audioEnabled.checked = !!state.audioEnabled;
      if (el.audioSelect) {
        var preset = AUDIO_PRESETS.indexOf(num(state.audioKbps)) !== -1;
        el.audioSelect.value = preset ? String(num(state.audioKbps)) : 'custom';
        el.audioSelect.disabled = !state.audioEnabled;
      }
      if (el.customAudioWrap) {
        el.customAudioWrap.hidden = !(state.audioEnabled && el.audioSelect && el.audioSelect.value === 'custom');
        if (el.customAudio) el.customAudio.value = state.customAudio;
      }

      // target mode (SDR/HDR)
      if (el.targetMode) el.targetMode.value = state.targetMode;

      // overhead
      if (el.overheadSelect) {
        var ovh = num(state.overheadPct);
        var ovhVal = [0, 1, 2].indexOf(ovh) !== -1 ? String(ovh) : 'custom';
        el.overheadSelect.value = ovhVal;
        el.customOverheadWrap.hidden = ovhVal !== 'custom';
        if (el.customOverhead) el.customOverhead.value = state.customOverhead;
      }

      // reverse inputs
      if (el.targetSize) el.targetSize.value = String(state.targetSize);
      if (el.targetUnit) el.targetUnit.value = state.targetUnit;

      // upload
      if (el.uploadMbps) el.uploadMbps.value = String(state.uploadMbps);
      el.uploadPresets.forEach(function (b) {
        var val = parseFloat(b.getAttribute('data-value'));
        b.setAttribute('aria-pressed', Math.abs(val - num(state.uploadMbps)) < 1e-9 ? 'true' : 'false');
      });
    }

    function setTab(tab) {
      var isReverse = tab === 'reverse';
      el.panelForward.hidden = isReverse;
      el.panelReverse.hidden = !isReverse;
      el.forwardTab.setAttribute('aria-selected', isReverse ? 'false' : 'true');
      el.reverseTab.setAttribute('aria-selected', isReverse ? 'true' : 'false');
      el.forwardTab.tabIndex = isReverse ? -1 : 0;
      el.reverseTab.tabIndex = isReverse ? 0 : -1;
    }

    /* ---------- validation + render ---------- */
    var lastErrors = [];

    function validateAndCompute() {
      var errors = [];
      var duration = getDuration();
      if (!Number.isFinite(duration) || duration <= 0) {
        errors.push({ field: 'duration', msg: 'مدت زمان ویدیو باید بزرگ‌تر از صفر باشد. ساعت، دقیقه و ثانیه را بررسی کنید.' });
      }
      var videoKbps = getVideoKbps();
      if (!Number.isFinite(videoKbps) || videoKbps < 0) {
        errors.push({ field: 'video', msg: 'بیت‌ریت ویدیو را به‌صورت عددی و بزرگ‌تر یا مساوی صفر وارد کنید.' });
      }
      var audioKbps = state.audioEnabled ? num(state.audioKbps) : 0;
      if (!Number.isFinite(audioKbps) || audioKbps < 0) {
        errors.push({ field: 'audio', msg: 'بیت‌ریت صدا را عددی و بزرگ‌تر یا مساوی صفر وارد کنید.' });
      }
      var overhead = num(state.overheadPct);
      if (!Number.isFinite(overhead) || overhead < 0 || overhead > 100) {
        errors.push({ field: 'overhead', msg: 'Overhead کانتینر باید عددی بین ۰ تا ۱۰۰ درصد باشد.' });
      }
      var res = getResolution();
      if (!res) errors.push({ field: 'resolution', msg: 'رزولوشن سفارشی را به‌صورت «عرض × ارتفاع» با اعداد مثبت وارد کنید.' });
      var fps = getFps();
      if (!Number.isFinite(fps) || fps <= 0) errors.push({ field: 'fps', msg: 'نرخ فریم (FPS) باید عددی بزرگ‌تر از صفر باشد.' });

      // field-level highlight
      markInvalid(el.videoInput, errors.some(function (e) { return e.field === 'video'; }));
      markInvalid(el.customW, errors.some(function (e) { return e.field === 'resolution'; }));
      markInvalid(el.customH, errors.some(function (e) { return e.field === 'resolution'; }));
      markInvalid(el.customFps, errors.some(function (e) { return e.field === 'fps'; }));
      markInvalid(el.customAudio, errors.some(function (e) { return e.field === 'audio'; }));
      markInvalid(el.customOverhead, errors.some(function (e) { return e.field === 'overhead'; }));
      [el.hours, el.minutes, el.seconds, el.minutes2, el.seconds2].forEach(function (inp) { markInvalid(inp, errors.some(function (e) { return e.field === 'duration'; })); });

      lastErrors = errors;
      if (errors.length) {
        renderErrors(errors);
        renderEmptyOutputs();
        return null;
      }
      el.errors.hidden = true;
      el.errors.innerHTML = '';

      var size = calculateSize({ videoKbps: videoKbps, audioKbps: audioKbps, durationSeconds: duration, overheadPct: overhead });
      var suggestion = res && Number.isFinite(fps) ? getYouTubeSuggestion({ resolution: res, fps: fps, mode: state.targetMode }) : { ok: false };
      var upload = calculateUploadTime(size.totalMB, state.uploadMbps);

      lastResult = { size: size, suggestion: suggestion, duration: duration, res: res, fps: fps, videoKbps: videoKbps, audioKbps: audioKbps, overhead: overhead, upload: upload };
      renderResult();
      return lastResult;
    }

    function renderErrors(errors) {
      el.errors.hidden = false;
      el.errors.className = 'vbits-alert vbits-alert--error';
      el.errors.innerHTML = '';
      var strong = doc.createElement('strong');
      strong.textContent = 'برای محاسبه، این موارد را اصلاح کنید:';
      el.errors.appendChild(strong);
      var ul = doc.createElement('ul');
      errors.forEach(function (e) {
        var li = doc.createElement('li');
        li.textContent = e.msg;
        ul.appendChild(li);
      });
      el.errors.appendChild(ul);
      setStatus('ورودی نامعتبر است؛ نتیجه تا اصلاح مقدار نمایش داده نمی‌شود.', 'error');
    }

    function renderEmptyOutputs() {
      if (el.outTotal) el.outTotal.textContent = '—';
      if (el.outTotalSub) el.outTotalSub.textContent = 'منتظر ورودی معتبر';
      if (el.outVideo) el.outVideo.textContent = '—';
      if (el.outAudio) el.outAudio.textContent = '—';
      if (el.outOverhead) el.outOverhead.textContent = '—';
      if (el.outTotalKbps) el.outTotalKbps.textContent = '—';
      if (el.outFormula) el.outFormula.innerHTML = '<span>پس از وارد کردن مقادیر معتبر، فرمول و نتیجه اینجا نمایش داده می‌شود.</span>';
      if (el.ytRange) el.ytRange.textContent = '—';
      if (el.ytMeta) el.ytMeta.textContent = 'رزولوشن و FPS معتبر وارد کنید.';
      el.ytApplies.forEach(function (b) { b.disabled = true; });
    }

    function renderResult() {
      if (!lastResult) return;
      var r = lastResult, s = r.size, sg = r.suggestion;

      if (!s.ok) { renderEmptyOutputs(); return; }

      // main result
      if (el.outTotal) el.outTotal.textContent = formatNum(s.totalMB, 1) + ' MB';
      if (el.outTotalSub) {
        el.outTotalSub.textContent = s.totalGB >= 0.1
          ? '≈ ' + formatNum(s.totalGB, 2) + ' GB' + (s.overheadPct > 0 ? ' (با ' + formatNum(s.overheadPct, 1) + '٪ Overhead)' : '')
          : '≈ ' + formatNum(s.totalMB, 1) + ' مگابایت' + (s.overheadPct > 0 ? ' (با ' + formatNum(s.overheadPct, 1) + '٪ Overhead)' : '');
      }
      if (el.outVideo) el.outVideo.innerHTML = formatNum(s.videoMB, 1) + ' <span>MB</span>';
      if (el.outAudio) el.outAudio.innerHTML = formatNum(s.audioMB, 1) + ' <span>MB</span>';
      if (el.outOverhead) {
        el.outOverhead.innerHTML = s.overheadPct > 0
          ? formatNum(s.overheadMB, 1) + ' <span>MB (' + formatNum(s.overheadPct, 1) + '٪)</span>'
          : '۰ <span>MB</span>';
      }
      if (el.outTotalKbps) el.outTotalKbps.innerHTML = formatNum(s.totalKbps / 1000, 3) + ' <span>Mbps</span>';

      if (el.outFormula) {
        var factor = 1 + s.overheadPct / 100;
        var rawTotal = s.videoMB + s.audioMB;
        el.outFormula.innerHTML = '' +
          '<span>حجم ویدیو: <code dir="ltr">' + formatNumberLatin(r.videoKbps, 0) + ' kbps × 1000 ÷ 8 × ' + formatNumberLatin(r.duration, 0) + ' s = ' + formatNumberLatin(s.videoMB, 1) + ' MB</code></span>' +
          '<span>حجم صدا: <code dir="ltr">' + formatNumberLatin(r.audioKbps, 0) + ' kbps × 1000 ÷ 8 × ' + formatNumberLatin(r.duration, 0) + ' s = ' + formatNumberLatin(s.audioMB, 1) + ' MB</code></span>' +
          '<span>حجم کل: <code dir="ltr">(' + formatNumberLatin(rawTotal, 1) + ' MB) × ' + formatNumberLatin(factor, 3) + ' = ' + formatNumberLatin(s.totalMB, 1) + ' MB</code></span>' +
          '<span>واحد: <code dir="ltr">MB = bytes ÷ (1024 × 1024) · 1 MB = 1024 KB</code></span>';
      }

      // youtube
      if (el.ytRange) {
        if (sg && sg.ok && sg.hasValue) {
          el.ytRange.innerHTML = 'پیشنهادی یوتیوب: <b>' + formatNum(sg.min, 2) + (sg.min === sg.max ? '' : ' تا ' + formatNum(sg.max, 2)) + ' Mbps</b> (ویدیو) + صدای <b>۱۲۸ تا ۳۲۰ kbps</b>';
          el.ytMeta.textContent = 'بر اساس ' + (sg.mode === 'HDR' ? 'HDR' : 'SDR') + ' · ردیف ' + sg.fpsGroupName + ' fps · رزولوشن ' + (r.res ? r.res.label : '—') + (r.fps ? ' · FPS فعلی: ' + formatNum(r.fps, 3) : '');
          el.ytApplies.forEach(function (b) { b.disabled = false; b.setAttribute('data-mid', String(sg.mid)); });
        } else if (sg && sg.ok && !sg.hasValue) {
          el.ytRange.innerHTML = '<span>' + sg.note + '</span>';
          el.ytMeta.textContent = 'ردیف ' + sg.fpsGroupName + ' fps · ' + (sg.mode === 'HDR' ? 'HDR' : 'SDR') + ' · ' + (r.res ? r.res.label : '—');
          el.ytApplies.forEach(function (b) { b.disabled = true; });
        } else {
          el.ytRange.textContent = '—';
          el.ytMeta.textContent = 'رزولوشن و FPS معتبر وارد کنید.';
          el.ytApplies.forEach(function (b) { b.disabled = true; });
        }
      }

      // highlight active table row
      highlightTableRow(r.res, r.fps, state.targetMode);

      renderUpload();
      renderReverse();
      setStatus('نتیجه با تغییر ورودی‌ها به‌روز می‌شود.', 'ok');
    }

    function highlightTableRow(res, fps, mode) {
      var row = res ? resolutionRow(res) : null;
      var group = fpsGroup(fps);
      el.ytTableRows.forEach(function (tr) {
        var active = tr.getAttribute('data-vbits-row') === row && tr.getAttribute('data-vbits-mode') === (mode === 'HDR' ? 'HDR' : 'SDR') && tr.getAttribute('data-vbits-fps') === String(group);
        tr.classList.toggle('is-active', active);
      });
    }

    function renderUpload() {
      if (!el.uploadOut) return;
      var sizeMB = lastResult && lastResult.size && lastResult.size.ok ? lastResult.size.totalMB : NaN;
      var up = calculateUploadTime(sizeMB, state.uploadMbps);
      if (!up) {
        el.uploadOut.innerHTML = '<span class="vbits-upload-out__value">—</span>';
        return;
      }
      el.uploadOut.innerHTML =
        '<span class="vbits-upload-out__value">' + formatClock(up.seconds) + ' <small>(' + formatDuration(up.seconds) + ')</small></span>' +
        '<p class="vbits-hint">با سرعت ' + formatNum(up.mbps, 1) + ' Mbps و حجم ' + formatNum(up.sizeMB, 1) + ' MB — تخمین تقریبی؛ سرعت واقعی آپلود و پینگ شبکه در آن لحاظ نشده است.</p>';
    }

    function renderReverse() {
      if (!el.reverseOut) return;
      var duration = getDuration();
      var audioKbps = state.audioEnabled ? num(state.audioKbps) : 0;
      var overhead = num(state.overheadPct);
      var target = num(state.targetSize);
      var targetUnit = state.targetUnit;

      // simple validation for reverse-specific fields
      if (Number.isNaN(target) || target <= 0 || !Number.isFinite(duration) || duration <= 0 || Number.isNaN(audioKbps) || audioKbps < 0 || !Number.isFinite(overhead) || overhead < 0 || overhead > 100) {
        el.reverseOut.innerHTML = '<p class="vbits-reverse-out__label">بیت‌ریت ویدیوی لازم</p><p class="vbits-reverse-out__value">—</p><p class="vbits-reverse-out__sub">حجم هدف را به MB یا GB وارد کنید تا بیت‌ریت لازم محاسبه شود.</p>';
        if (el.reverseJudge) { el.reverseJudge.hidden = true; el.reverseJudge.textContent = ''; }
        return;
      }

      var rev = calculateBitrateForSize({ targetSize: target, targetUnit: targetUnit, durationSeconds: duration, audioKbps: audioKbps, overheadPct: overhead });
      if (!rev.ok) {
        el.reverseOut.innerHTML = '<p class="vbits-reverse-out__value">—</p>';
        return;
      }

      if (rev.isNegative) {
        el.reverseValue.textContent = 'امکان‌پذیر نیست';
        el.reverseSub.innerHTML = 'حجم هدف (' + formatNum(target, 1) + ' ' + (targetUnit === 'GB' ? 'گیگابایت' : 'مگابایت') + ') حتی برای صدا و Overhead با مدت فعلی کافی نیست. یا حجم هدف را بیشتر کنید یا مدت را کمتر کنید یا بیت‌ریت صدا را پایین بیاورید.';
        if (el.reverseJudge) { el.reverseJudge.hidden = true; el.reverseJudge.textContent = ''; }
        return;
      }

      var mbps = rev.videoMbpsNeeded;
      var display = mbps >= 1 ? formatNum(mbps, 2) + ' Mbps' : formatNum(rev.videoKbpsNeeded, 0) + ' kbps';
      el.reverseValue.textContent = display;
      el.reverseSub.innerHTML = 'حجم کل موردنیاز: ' + formatNum(rev.totalKbpsNeeded / 1000, 3) + ' Mbps · پس از کسر صدا (' + formatNum(audioKbps, 0) + ' kbps) و Overhead (' + formatNum(overhead, 1) + '٪)';
      if (el.reverseJudge) {
        var res = getResolution();
        var fps = getFps();
        var suggestion = (res && Number.isFinite(fps)) ? getYouTubeSuggestion({ resolution: res, fps: fps, mode: state.targetMode }) : { ok: false };
        var fit = judgeBitrateFit(rev.videoKbpsNeeded, suggestion);
        el.reverseJudge.hidden = false;
        if (fit) {
          var cls = fit.level === 'good' ? 'ok' : (fit.level === 'low' || fit.level === 'slightly-low' ? 'warn' : (fit.level === 'high' || fit.level === 'slightly-high' ? 'warn' : ''));
          el.reverseJudge.className = 'vbits-alert' + (cls ? ' vbits-alert--' + cls : '');
          el.reverseJudge.textContent = fit.message;
        } else {
          el.reverseJudge.className = 'vbits-alert';
          el.reverseJudge.textContent = '';
        }
      }
    }

    function recompute(updateQuery) {
      validateAndCompute();
      if (updateQuery !== false) {
        try {
          var qs = buildQueryString(readStateForShare());
          var base = win.location.protocol === 'file:' ? '' : win.location.pathname;
          if (win.history && win.history.replaceState) {
            win.history.replaceState(null, '', win.location.pathname + '?' + qs + win.location.hash);
          }
        } catch (e) { /* history may be unavailable in sandboxed iframes */ }
      }
    }

    function readStateForShare() {
      var duration = getDuration();
      var videoKbps = getVideoKbps();
      var res = getResolution();
      var fps = getFps();
      return {
        durationSeconds: Number.isFinite(duration) ? duration : 0,
        resolutionKey: state.resolutionKey === 'custom' && res ? res.w + 'x' + res.h : state.resolutionKey,
        resolutionLabel: res ? res.label : '—',
        fps: Number.isFinite(fps) ? fps : 0,
        videoMbps: state.videoUnit === 'mbps' ? num(state.videoMbps) : num(state.videoMbps) / 1000,
        videoKbps: Number.isFinite(videoKbps) ? videoKbps : 0,
        videoUnit: 'mbps',
        audioKbps: state.audioEnabled ? num(state.audioKbps) : 0,
        overheadPct: num(state.overheadPct) || 0,
        mode: 'size',
        hdr: state.targetMode === 'HDR'
      };
    }

    /* ---------- events ---------- */
    el.timeModeBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var mode = btn.getAttribute('data-mode');
        if (mode === state.durationMode) return;
        state.durationMode = mode;
        syncFieldsFromState();
        recompute();
      });
    });

    function bindInput(input, key, opts) {
      if (!input) return;
      input.addEventListener('input', function () {
        var raw = toLatinDigits(input.value);
        if (input.value !== raw && /[\u06F0-\u06F9\u0660-\u0669]/.test(input.value)) {
          // keep caret roughly in place while converting Persian digits to Latin
          var pos = input.selectionStart || raw.length;
          input.value = raw;
          try { input.setSelectionRange(pos, pos); } catch (e) {}
        }
        state[key] = input.value;
        if (opts && opts.onChange) opts.onChange(input.value);
        recompute();
      });
      input.addEventListener('change', function () {
        state[key] = input.value;
        recompute();
      });
    }

    bindInput(el.hours, 'hours');
    bindInput(el.minutes, 'minutes');
    bindInput(el.seconds, 'seconds');
    bindInput(el.minutes2, 'minutes');
    bindInput(el.seconds2, 'seconds');
    bindInput(el.customW, 'customWidth');
    bindInput(el.customH, 'customHeight');
    bindInput(el.customFps, 'customFps');
    bindInput(el.customOverhead, 'customOverhead');
    bindInput(el.customAudio, 'customAudio', {
      onChange: function (v) { state.audioKbps = toLatinDigits(v); if (el.audioSelect) el.audioSelect.value = 'custom'; }
    });

    // keep hms and ms minute/second fields in sync
    if (el.minutes && el.minutes2) {
      el.minutes.addEventListener('input', function () { if (state.durationMode === 'ms' && el.minutes2) el.minutes2.value = el.minutes.value; });
      el.minutes2.addEventListener('input', function () { if (state.durationMode === 'hms' && el.minutes) el.minutes.value = el.minutes2.value; });
    }
    if (el.seconds && el.seconds2) {
      el.seconds.addEventListener('input', function () { if (state.durationMode === 'ms' && el.seconds2) el.seconds2.value = el.seconds.value; });
      el.seconds2.addEventListener('input', function () { if (state.durationMode === 'hms' && el.seconds) el.seconds.value = el.seconds2.value; });
    }

    el.resSelect.addEventListener('change', function () {
      state.resolutionKey = el.resSelect.value;
      el.customResWrap.hidden = state.resolutionKey !== 'custom';
      recompute();
    });
    el.fpsSelect.addEventListener('change', function () {
      state.fpsKey = el.fpsSelect.value;
      el.customFpsWrap.hidden = state.fpsKey !== 'custom';
      recompute();
    });

    // video bitrate with unit conversion
    if (el.videoInput) {
      el.videoInput.addEventListener('input', function () {
        var raw = toLatinDigits(el.videoInput.value);
        if (el.videoInput.value !== raw) el.videoInput.value = raw;
        state.videoMbps = raw;
        el.videoPresets.forEach(function (b) {
          var val = parseFloat(b.getAttribute('data-value'));
          var active = state.videoUnit === 'mbps' && Math.abs(val - num(state.videoMbps)) < 1e-9;
          b.setAttribute('aria-pressed', active ? 'true' : 'false');
        });
        recompute();
      });
    }
    if (el.videoUnit) {
      el.videoUnit.addEventListener('change', function () {
        var oldUnit = state.videoUnit;
        var newUnit = el.videoUnit.value;
        if (oldUnit === newUnit) return;
        var v = num(state.videoMbps);
        if (Number.isFinite(v)) {
          // convert displayed value so the actual bitrate stays the same
          var converted = newUnit === 'mbps' ? v / 1000 : v * 1000;
          state.videoMbps = String(Math.round(converted * 1e6) / 1e6);
        }
        state.videoUnit = newUnit;
        syncFieldsFromState();
        recompute();
      });
    }
    el.videoPresets.forEach(function (b) {
      b.addEventListener('click', function () {
        var val = parseFloat(b.getAttribute('data-value'));
        state.videoUnit = 'mbps';
        state.videoMbps = String(val);
        syncFieldsFromState();
        recompute();
      });
    });

    if (el.audioEnabled) {
      el.audioEnabled.addEventListener('change', function () {
        state.audioEnabled = el.audioEnabled.checked;
        if (el.audioSelect) el.audioSelect.disabled = !state.audioEnabled;
        if (el.customAudioWrap) el.customAudioWrap.hidden = !(state.audioEnabled && el.audioSelect && el.audioSelect.value === 'custom');
        recompute();
      });
    }
    if (el.audioSelect) {
      el.audioSelect.addEventListener('change', function () {
        if (el.audioSelect.value === 'custom') {
          state.customAudio = state.customAudio || '192';
          state.audioKbps = state.customAudio;
          el.customAudioWrap.hidden = false;
          if (el.customAudio) el.customAudio.value = state.customAudio;
          if (el.customAudio) el.customAudio.focus();
        } else {
          state.audioKbps = el.audioSelect.value;
          el.customAudioWrap.hidden = true;
        }
        recompute();
      });
    }

    if (el.targetMode) {
      el.targetMode.addEventListener('change', function () {
        state.targetMode = el.targetMode.value;
        recompute();
      });
    }

    if (el.overheadSelect) {
      el.overheadSelect.addEventListener('change', function () {
        if (el.overheadSelect.value === 'custom') {
          el.customOverheadWrap.hidden = false;
          state.overheadPct = state.customOverhead === '' ? '2' : state.customOverhead;
          if (el.customOverhead) el.customOverhead.value = state.overheadPct;
          if (el.customOverhead) el.customOverhead.focus();
        } else {
          el.customOverheadWrap.hidden = true;
          state.overheadPct = el.overheadSelect.value;
        }
        recompute();
      });
    }
    if (el.customOverhead) {
      el.customOverhead.addEventListener('input', function () {
        var raw = toLatinDigits(el.customOverhead.value);
        if (el.customOverhead.value !== raw) el.customOverhead.value = raw;
        state.customOverhead = raw;
        state.overheadPct = raw;
        recompute();
      });
    }

    if (el.targetSize) {
      el.targetSize.addEventListener('input', function () {
        var raw = toLatinDigits(el.targetSize.value);
        if (el.targetSize.value !== raw) el.targetSize.value = raw;
        state.targetSize = raw;
        recompute();
      });
    }
    if (el.targetUnit) {
      el.targetUnit.addEventListener('change', function () {
        state.targetUnit = el.targetUnit.value;
        recompute();
      });
    }

    if (el.uploadMbps) {
      el.uploadMbps.addEventListener('input', function () {
        var raw = toLatinDigits(el.uploadMbps.value);
        if (el.uploadMbps.value !== raw) el.uploadMbps.value = raw;
        state.uploadMbps = raw;
        el.uploadPresets.forEach(function (b) {
          var val = parseFloat(b.getAttribute('data-value'));
          b.setAttribute('aria-pressed', Math.abs(val - num(state.uploadMbps)) < 1e-9 ? 'true' : 'false');
        });
        renderUpload();
      });
    }
    el.uploadPresets.forEach(function (b) {
      b.addEventListener('click', function () {
        state.uploadMbps = b.getAttribute('data-value');
        if (el.uploadMbps) el.uploadMbps.value = state.uploadMbps;
        el.uploadPresets.forEach(function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
        renderUpload();
      });
    });

    // tabs (click + arrow-key navigation, roving tabindex)
    el.forwardTab.addEventListener('click', function () { setTab('forward'); });
    el.reverseTab.addEventListener('click', function () { setTab('reverse'); });
    [el.forwardTab, el.reverseTab].forEach(function (tab) {
      tab.addEventListener('keydown', function (e) {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' && e.key !== 'Home' && e.key !== 'End') return;
        e.preventDefault();
        var goForward = e.key === 'Home' ? true : (e.key === 'End' ? false : tab === el.reverseTab);
        var next = goForward ? el.forwardTab : el.reverseTab;
        setTab(goForward ? 'forward' : 'reverse');
        next.focus();
      });
    });

    // apply youtube recommendation
    el.ytApplies.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var mid = parseFloat(btn.getAttribute('data-mid'));
        if (!Number.isFinite(mid)) return;
        state.videoUnit = 'mbps';
        state.videoMbps = String(mid);
        syncFieldsFromState();
        recompute();
        toast('بیت‌ریت پیشنهادی یوتیوب اعمال شد: ' + formatNum(mid, 2) + ' Mbps');
      });
    });

    // copy result
    if (el.copyResult) {
      el.copyResult.addEventListener('click', function () {
        if (!lastResult || !lastResult.size || !lastResult.size.ok) {
          toast('برای کپی نتیجه، ابتدا ورودی‌های معتبر وارد کنید.');
          return;
        }
        var share = readStateForShare();
        var text = buildSummary(share, lastResult.size, lastResult.suggestion);
        // rebuild with the actual display state (resolution label, fps, audio)
        copyText(text, 'نتیجه در کلیپ‌بورد کپی شد.', el.copyResult);
      });
    }

    if (el.copyLink) {
      el.copyLink.addEventListener('click', function () {
        var qs = buildQueryString(readStateForShare());
        var base = win.location.protocol === 'file:' ? win.location.href.split('?')[0] : win.location.origin + win.location.pathname;
        copyText(base + '?' + qs, 'لینک تنظیمات در کلیپ‌بورد کپی شد.', null);
      });
    }

    if (el.reset) {
      el.reset.addEventListener('click', function () {
        state = Object.assign({}, DEFAULTS);
        syncFieldsFromState();
        setTab('forward');
        recompute();
        toast('تنظیمات به حالت پیش‌فرض برگشت.');
        try { if (win.history && win.history.replaceState) win.history.replaceState(null, '', win.location.pathname); } catch (e) {}
      });
    }

    function copyText(text, okMessage, btn) {
      var done = function () {
        if (btn) {
          var original = btn.textContent;
          btn.textContent = 'کپی شد ✓';
          toast(okMessage);
          setTimeout(function () { btn.textContent = original; }, 1800);
        } else {
          toast(okMessage);
        }
      };
      if (win.navigator && win.navigator.clipboard && win.navigator.clipboard.writeText) {
        win.navigator.clipboard.writeText(text).then(done).catch(function () { fallbackCopy(text, done); });
      } else {
        fallbackCopy(text, done);
      }
    }

    function fallbackCopy(text, done) {
      var ta = doc.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', 'readonly');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      doc.body.appendChild(ta);
      ta.select();
      try { doc.execCommand('copy'); done(); } catch (e) { toast('کپی خودکار ممکن نشد؛ متن را دستی انتخاب کنید.'); }
      doc.body.removeChild(ta);
    }

    /* ---------- load from query params ---------- */
    function applyQuery(search) {
      var q = parseQuery(search);
      if (!q || !Object.keys(q).length) return false;
      var changed = false;

      if (q.dur !== undefined) {
        var d = num(q.dur);
        if (Number.isFinite(d) && d >= 0) {
          var s = Math.round(d);
          state.durationMode = 'hms';
          state.hours = parseInt(pad2(Math.floor(s / 3600)), 10) || 0;
          state.minutes = Math.floor((s % 3600) / 60);
          state.seconds = s % 60;
          changed = true;
        }
      }
      if (q.res !== undefined) {
        var rv = String(q.res).replace(/\u00D7/g, 'x').toLowerCase();
        var match = RESOLUTIONS.filter(function (r) { return r.key === rv; })[0];
        if (match) {
          state.resolutionKey = match.key;
          changed = true;
        } else {
          var m = /^(\d+)\s*x\s*(\d+)$/.exec(rv);
          if (m) {
            state.resolutionKey = 'custom';
            state.customWidth = m[1];
            state.customHeight = m[2];
            changed = true;
          }
        }
      }
      if (q.fps !== undefined) {
        var f = num(q.fps);
        if (Number.isFinite(f) && f > 0) {
          var fkey = FPS_PRESETS.indexOf(String(q.fps)) !== -1 ? String(q.fps) : null;
          if (fkey) { state.fpsKey = fkey; }
          else { state.fpsKey = 'custom'; state.customFps = String(f); }
          changed = true;
        }
      }
      if (q.vbr !== undefined) {
        var v = num(q.vbr);
        if (Number.isFinite(v) && v >= 0) {
          state.videoMbps = String(v);
          state.videoUnit = (q.unit === 'kbps') ? 'kbps' : 'mbps';
          changed = true;
        }
      }
      if (q.unit !== undefined && (q.unit === 'mbps' || q.unit === 'kbps')) {
        state.videoUnit = q.unit;
        changed = true;
      }
      if (q.abr !== undefined) {
        var a = num(q.abr);
        if (Number.isFinite(a) && a >= 0) {
          if (a === 0) {
            state.audioEnabled = false;
          } else {
            state.audioEnabled = true;
            state.audioKbps = String(a);
            state.customAudio = String(a);
          }
          changed = true;
        }
      }
      if (q.ovh !== undefined) {
        var o = num(q.ovh);
        if (Number.isFinite(o) && o >= 0 && o <= 100) {
          state.overheadPct = String(o);
          state.customOverhead = String(o);
          changed = true;
        }
      }
      if (q.hdr !== undefined && q.hdr !== '0') { state.targetMode = 'HDR'; changed = true; }
      if (q.target !== undefined) {
        var t = num(q.target);
        if (Number.isFinite(t) && t > 0) { state.targetSize = String(t); changed = true; }
      }
      if (q.tunit !== undefined && (q.tunit === 'MB' || q.tunit === 'GB')) { state.targetUnit = q.tunit; changed = true; }
      if (q.upload !== undefined) {
        var u = num(q.upload);
        if (Number.isFinite(u) && u > 0) { state.uploadMbps = String(u); changed = true; }
      }
      if (changed) syncFieldsFromState();
      return changed;
    }

    /* ---------- boot ---------- */
    syncFieldsFromState();
    setTab('forward');
    applyQuery(win.location ? win.location.search : '');
    validateAndCompute();
    // do not rewrite URL on initial load with default state
    return {
      recompute: recompute,
      getState: function () { return Object.assign({}, state); },
      getResult: function () { return lastResult; },
      applyQuery: applyQuery
    };
  }

  // auto-init any .vbits root on DOMContentLoaded
  function boot() {
    $$('.vbits').forEach(function (rootEl) {
      if (rootEl.getAttribute('data-vbits-init') === '1') return;
      rootEl.setAttribute('data-vbits-init', '1');
      var instance = initTool(rootEl);
      rootEl.__mvVbits = instance;
    });
  }
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', boot);
  else boot();

  return {
    initTool: initTool,
    toLatinDigits: toLatinDigits, num: num, parseMinSec: parseMinSec,
    formatNum: formatNum, formatNumberLatin: formatNumberLatin, secondsToHMS: secondsToHMS,
    formatDuration: formatDuration, formatClock: formatClock,
    durationFromInputs: durationFromInputs, calculateSize: calculateSize,
    calculateBitrateForSize: calculateBitrateForSize, calculateUploadTime: calculateUploadTime,
    fpsGroup: fpsGroup, resolutionRow: resolutionRow, getYouTubeSuggestion: getYouTubeSuggestion,
    judgeBitrateFit: judgeBitrateFit, parseQuery: parseQuery, buildQueryString: buildQueryString,
    buildSummary: buildSummary, RESOLUTIONS: RESOLUTIONS, UNITS: UNITS,
    YOUTUBE_BITRATES: YOUTUBE_BITRATES, AUDIO_PRESETS: AUDIO_PRESETS, VIDEO_PRESETS_MBPS: VIDEO_PRESETS_MBPS,
    UPLOAD_PRESETS: UPLOAD_PRESETS, FPS_PRESETS: FPS_PRESETS
  };
});
