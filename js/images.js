/* 图片工具：二维码 / 条形码识别、Base64 解析、单图管理器（全页同一时间只保留一张图片） */
(function (global) {
  'use strict';

  var SL = global.SL = global.SL || {};
  var MAX_IMAGE_BYTES = 8 * 1024 * 1024;
  var MAX_BASE64_CHARS = 24 * 1024 * 1024;
  var IMAGE_EXT_RE = /\.(png|jpe?g|gif|webp|bmp|svg|avif|ico|tiff?|heic|heif)$/i;

  var MIME_BY_EXT = {
    png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif',
    webp: 'image/webp', bmp: 'image/bmp', svg: 'image/svg+xml', avif: 'image/avif',
    ico: 'image/x-icon', tif: 'image/tiff', tiff: 'image/tiff', heic: 'image/heic', heif: 'image/heif'
  };

  var EXT_BY_MIME = {
    'image/png': '.png', 'image/jpeg': '.jpg', 'image/gif': '.gif', 'image/webp': '.webp',
    'image/bmp': '.bmp', 'image/svg+xml': '.svg', 'image/avif': '.avif', 'image/x-icon': '.ico',
    'image/vnd.microsoft.icon': '.ico', 'image/tiff': '.tiff', 'image/heic': '.heic', 'image/heif': '.heif'
  };

  var FORMAT_LABELS = {
    QR_CODE: 'QR Code', MICRO_QR_CODE: 'Micro QR Code', DATA_MATRIX: 'Data Matrix',
    AZTEC: 'Aztec', PDF_417: 'PDF417', CODE_128: 'Code 128', CODE_39: 'Code 39',
    CODE_93: 'Code 93', CODABAR: 'Codabar', EAN_13: 'EAN-13', EAN_8: 'EAN-8',
    UPC_A: 'UPC-A', UPC_E: 'UPC-E', ITF: 'ITF'
  };

  var ZXING_FORMATS = ['QR_CODE', 'DATA_MATRIX', 'AZTEC', 'PDF_417', 'CODE_128', 'CODE_39', 'CODE_93', 'CODABAR', 'EAN_13', 'EAN_8', 'UPC_A', 'UPC_E', 'ITF'];

  function formatBytes(bytes) {
    var n = Number(bytes) || 0;
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
    return (n / 1024 / 1024).toFixed(2) + ' MB';
  }

  function formatMime(mime) {
    var value = String(mime || '').toLowerCase();
    if (!value) return '—';
    var subtype = value.split('/')[1] || value;
    if (subtype === 'svg+xml') return 'SVG';
    if (subtype === 'jpeg') return 'JPEG';
    if (subtype === 'x-icon' || subtype === 'vnd.microsoft.icon') return 'ICO';
    if (subtype === 'tiff') return 'TIFF';
    return subtype.toUpperCase();
  }

  function extensionForMime(mime) {
    return EXT_BY_MIME[String(mime || '').toLowerCase()] || '';
  }

  function mimeFromDataUrl(dataUrl) {
    var match = /^data:([^;,]+)/i.exec(String(dataUrl || ''));
    return match ? match[1].toLowerCase() : '';
  }

  function isImageFile(file) {
    if (!file) return false;
    if (file.type) return /^image\//i.test(file.type);
    return IMAGE_EXT_RE.test(file.name || '');
  }

  function readFileAsDataUrl(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () { resolve(String(reader.result)); };
      reader.onerror = function () { reject(new Error('读取图片文件失败')); };
      reader.readAsDataURL(file);
    });
  }

  function loadImageElement(dataUrl) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.onload = function () { resolve(img); };
      img.onerror = function () { reject(new Error('图片数据无法解码')); };
      img.src = dataUrl;
    });
  }

  async function measureImage(dataUrl) {
    var img = await loadImageElement(dataUrl);
    return {
      width: img.naturalWidth || img.width || 0,
      height: img.naturalHeight || img.height || 0
    };
  }

  function startsWithBytes(bytes, signature) {
    if (bytes.length < signature.length) return false;
    for (var i = 0; i < signature.length; i++) {
      if (bytes[i] !== signature[i]) return false;
    }
    return true;
  }

  function sniffMime(bytes) {
    var ascii = function (start, end) {
      return Array.prototype.map.call(bytes.subarray(start, end), function (b) { return String.fromCharCode(b); }).join('');
    };
    if (startsWithBytes(bytes, [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A])) return 'image/png';
    if (startsWithBytes(bytes, [0xFF, 0xD8, 0xFF])) return 'image/jpeg';
    if (bytes.length >= 6) {
      var gif = ascii(0, 6);
      if (gif === 'GIF87a' || gif === 'GIF89a') return 'image/gif';
    }
    if (bytes.length >= 12 && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp';
    if (bytes.length >= 2 && bytes[0] === 0x42 && bytes[1] === 0x4D) return 'image/bmp';
    if (startsWithBytes(bytes, [0x00, 0x00, 0x01, 0x00])) return 'image/x-icon';
    if (startsWithBytes(bytes, [0x49, 0x49, 0x2A, 0x00]) || startsWithBytes(bytes, [0x4D, 0x4D, 0x00, 0x2A])) return 'image/tiff';
    if (bytes.length >= 12 && ascii(4, 8) === 'ftyp') {
      var brand = ascii(8, 12);
      if (brand === 'avif' || brand === 'avis') return 'image/avif';
      if (brand === 'heic' || brand === 'heix' || brand === 'hevc' || brand === 'hevx' || brand === 'mif1' || brand === 'msf1') return 'image/heic';
    }
    // SVG 是文本：检查前 4 KB 是否包含 <svg
    var prefixBytes = bytes.subarray(0, Math.min(bytes.length, 4096));
    var prefixText = '';
    for (var i = 0; i < prefixBytes.length; i++) prefixText += String.fromCharCode(prefixBytes[i]);
    if (/<svg[\s>]/i.test(prefixText)) return 'image/svg+xml';
    return '';
  }

  /* ------------------------------------------------------------------------
   * Base64 文本 → 校验后的图片对象
   * ---------------------------------------------------------------------- */

  async function parseBase64Image(input) {
    var raw = String(input == null ? '' : input).trim();
    if (!raw) throw new Error('没有 Base64 图片数据：请在 2 号文本框放入图片 Base64，或先执行“图片 → Base64”');
    var prefixMime = '';
    var payload = raw;
    var dataUrlMatch = /^data:([^,]*),([\s\S]*)$/i.exec(raw);
    if (dataUrlMatch) {
      var meta = dataUrlMatch[1];
      if (!/;base64(?:;|$)/i.test(meta)) {
        throw new Error('仅支持 Base64 形式的 Data URL（data:image/…;base64,…）');
      }
      var semi = meta.indexOf(';');
      prefixMime = (semi >= 0 ? meta.slice(0, semi) : meta).trim().toLowerCase();
      payload = dataUrlMatch[2];
    }
    if (payload.length > MAX_BASE64_CHARS) {
      throw new Error('Base64 数据过长：解码后的图片不能超过 8 MB');
    }
    var bytes;
    try {
      bytes = SL.base64ToBytes(payload);
    } catch (error) {
      throw new Error('Base64 图片解析失败：' + (error.message || String(error)));
    }
    if (!bytes.length) throw new Error('Base64 内容为空，无法还原图片');
    if (bytes.length > MAX_IMAGE_BYTES) {
      throw new Error('解码后的图片超过 8 MB 上限，请使用更小的图片');
    }
    var sniffed = sniffMime(bytes);
    var mime = sniffed || (/^image\//i.test(prefixMime) ? prefixMime : '');
    if (!mime) {
      throw new Error('无法识别图片格式：请提供图片的 Base64，或带 data:image/…;base64, 前缀的 Data URL');
    }
    var dataUrl = 'data:' + mime + ';base64,' + SL.bytesToBase64(bytes);
    var info;
    try {
      info = await measureImage(dataUrl);
    } catch (error) {
      throw new Error('图片数据无法解码：Base64 内容可能已损坏，或该图片格式不受当前浏览器支持');
    }
    return {
      dataUrl: dataUrl,
      mime: mime,
      size: bytes.length,
      width: info.width,
      height: info.height,
      name: 'base64-image' + extensionForMime(mime)
    };
  }

  /* ------------------------------------------------------------------------
   * 二维码 / 条形码识别：jsQR（QR 优先）+ ZXing（多格式、多尺度尝试）
   * ---------------------------------------------------------------------- */

  function attemptSizes(width, height) {
    var list = [];
    var seen = {};
    function add(w, h) {
      w = Math.max(1, Math.round(w));
      h = Math.max(1, Math.round(h));
      var key = w + 'x' + h;
      if (seen[key] || w * h > 16000000) return;
      seen[key] = true;
      list.push({ width: w, height: h });
    }
    var maxSide = Math.max(width, height);
    if (width * height <= 9000000 && maxSide <= 4096) add(width, height);
    if (maxSide > 1800) {
      var bigScale = Math.min(2800 / maxSide, Math.sqrt(9000000 / (width * height)));
      add(width * bigScale, height * bigScale);
    }
    var midScale = Math.min(1, 1600 / maxSide);
    add(width * midScale, height * midScale);
    if (maxSide < 1000) {
      var upScale = Math.min(2, 2000 / maxSide);
      add(width * upScale, height * upScale);
    }
    if (!list.length) {
      var fallbackScale = Math.min(1600 / maxSide, Math.sqrt(9000000 / (width * height)));
      add(width * fallbackScale, height * fallbackScale);
    }
    return list;
  }

  function formatName(formatNumber) {
    if (global.ZXing && global.ZXing.BarcodeFormat) {
      var name = global.ZXing.BarcodeFormat[formatNumber];
      if (name) return name;
    }
    return String(formatNumber);
  }

  function decodeWithZXing(canvas) {
    var Z = global.ZXing;
    if (!Z) return null;
    var hints = new Map();
    hints.set(Z.DecodeHintType.TRY_HARDER, true);
    var formats = [];
    ZXING_FORMATS.forEach(function (name) {
      var value = Z.BarcodeFormat[name];
      if (value !== undefined) formats.push(value);
    });
    if (formats.length) hints.set(Z.DecodeHintType.POSSIBLE_FORMATS, formats);
    var luminance = new Z.HTMLCanvasElementLuminanceSource(canvas);
    var bitmap = new Z.BinaryBitmap(new Z.HybridBinarizer(luminance));
    var reader = new Z.MultiFormatReader();
    reader.setHints(hints);
    try {
      var result = reader.decodeWithState(bitmap);
      var key = formatName(result.getBarcodeFormat());
      return {
        text: result.getText(),
        format: key,
        formatLabel: FORMAT_LABELS[key] || key,
        engine: 'ZXing'
      };
    } finally {
      reader.reset();
    }
  }

  async function decodeBarcode(dataUrl) {
    if (!global.jsQR && !global.ZXing) {
      throw new Error('条码识别库未加载，请检查 vendor/jsQR.js 与 vendor/zxing.min.js');
    }
    var img;
    try {
      img = await loadImageElement(dataUrl);
    } catch (error) {
      throw new Error('图片无法读取，不能识别二维码 / 条形码');
    }
    var width = img.naturalWidth || img.width;
    var height = img.naturalHeight || img.height;
    if (!width || !height) throw new Error('图片尺寸无效，不能识别二维码 / 条形码');

    var sizes = attemptSizes(width, height);
    for (var s = 0; s < sizes.length; s++) {
      var size = sizes[s];
      var canvas = document.createElement('canvas');
      canvas.width = size.width;
      canvas.height = size.height;
      var context = canvas.getContext('2d', { willReadFrequently: true });
      if (!context) continue;
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, size.width, size.height);
      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = 'high';
      context.drawImage(img, 0, 0, size.width, size.height);
      var imageData;
      try {
        imageData = context.getImageData(0, 0, size.width, size.height);
      } catch (error) {
        continue;
      }

      if (global.jsQR) {
        try {
          var qr = global.jsQR(imageData.data, size.width, size.height, { inversionAttempts: 'attemptBoth' });
          if (qr && typeof qr.data === 'string') {
            return { text: qr.data, format: 'QR_CODE', formatLabel: FORMAT_LABELS.QR_CODE, engine: 'jsQR' };
          }
        } catch (error) {
          // 换 ZXing 或下一个尺度继续尝试
        }
      }

      if (global.ZXing) {
        try {
          var zx = decodeWithZXing(canvas);
          if (zx) return zx;
        } catch (error) {
          // 当前尺度未识别到条码
        }
      }
    }
    throw new Error('未识别到二维码或条形码：请确认图片清晰、码完整且对比度足够');
  }

  /* ------------------------------------------------------------------------
   * 字符串 → 二维码 / Code 128 条形码
   * ---------------------------------------------------------------------- */

  function dataUrlByteLength(dataUrl) {
    var comma = String(dataUrl || '').indexOf(',');
    if (comma < 0) return 0;
    var payload = dataUrl.slice(comma + 1);
    var padding = payload.endsWith('==') ? 2 : payload.endsWith('=') ? 1 : 0;
    return Math.max(0, Math.floor(payload.length * 3 / 4) - padding);
  }

  function generatedPng(dataUrl, name, width, height, label, notice) {
    return {
      dataUrl: dataUrl,
      mime: 'image/png',
      type: 'image/png',
      size: dataUrlByteLength(dataUrl),
      width: width,
      height: height,
      name: name,
      label: label,
      notice: notice
    };
  }

  /**
   * 使用 ZXing QRCodeWriter（UTF-8 · M 级纠错 · 自动选择版本）生成二维码 PNG。
   * 返回可直接交给 ImageManager.useGeneratedImage() 的图片对象。
   */
  function generateQr(text) {
    var value = String(text == null ? '' : text);
    if (value.trim() === '') {
      throw new Error('原始数据为空：请先在 2 号文本框输入要生成二维码的字符串');
    }
    var Z = global.ZXing;
    if (!Z || typeof Z.QRCodeWriter !== 'function' || !Z.EncodeHintType) {
      throw new Error('二维码生成组件未加载，请检查 vendor/zxing.min.js');
    }
    var matrix;
    try {
      var hints = new Map();
      hints.set(Z.EncodeHintType.CHARACTER_SET, 'UTF-8');
      hints.set(Z.EncodeHintType.ERROR_CORRECTION, Z.QRCodeDecoderErrorCorrectionLevel.M);
      hints.set(Z.EncodeHintType.MARGIN, 4);
      matrix = new Z.QRCodeWriter().encode(value, Z.BarcodeFormat.QR_CODE, 0, 0, hints);
    } catch (error) {
      var reason = error && error.message ? error.message : String(error);
      if (/data too big|too big|too large/i.test(reason)) {
        throw new Error('内容过长：超出二维码容量上限（M 级纠错约 2,300 个 UTF-8 字节）。请缩短文本，或把内容放到短链接后再生成');
      }
      throw new Error('二维码生成失败：' + reason);
    }

    var size = matrix.getWidth();
    var scale = Math.max(4, Math.min(24, Math.floor(900 / size)));
    var canvas = document.createElement('canvas');
    canvas.width = size * scale;
    canvas.height = size * scale;
    var context = canvas.getContext('2d');
    if (!context) throw new Error('当前浏览器无法创建 Canvas，不能生成二维码图片');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = '#000000';
    for (var row = 0; row < size; row++) {
      var col = 0;
      while (col < size) {
        if (!matrix.get(row, col)) {
          col++;
          continue;
        }
        var start = col;
        while (col < size && matrix.get(row, col)) col++;
        context.fillRect(start * scale, row * scale, (col - start) * scale, scale);
      }
    }

    var dataUrl = canvas.toDataURL('image/png');
    var notice = '已生成二维码（' + canvas.width + ' × ' + canvas.height + '，M 级纠错），并替换图片区当前图片';
    return generatedPng(dataUrl, '二维码.png', canvas.width, canvas.height, '二维码', notice);
  }

  /**
   * 使用 JsBarcode 生成 Code 128 条形码 PNG（仅 ASCII 可见字符，最多 120 字符）。
   */
  function generateBarcode(text) {
    var raw = String(text == null ? '' : text);
    var value = raw.trim();
    if (value === '') {
      throw new Error('原始数据为空：请先在 2 号文本框输入要生成条形码的文本');
    }
    if (!/^[\x20-\x7E]+$/.test(value)) {
      throw new Error('Code 128 条形码仅支持 ASCII 字符（数字、英文字母和常见符号）；中文、Emoji 或全角字符请改用“字符串 → 二维码”');
    }
    if (value.length > 120) {
      throw new Error('内容过长：Code 128 条形码最多支持 120 个 ASCII 字符（当前 ' + value.length + ' 个），请缩短文本或改用二维码');
    }
    if (typeof global.JsBarcode !== 'function') {
      throw new Error('条形码生成组件未加载，请检查 vendor/JsBarcode.all.min.js');
    }

    var canvas = document.createElement('canvas');
    var moduleWidth = value.length > 72 ? 1 : value.length > 32 ? 2 : 3;
    try {
      global.JsBarcode(canvas, value, {
        format: 'CODE128',
        width: moduleWidth,
        height: 110,
        displayValue: true,
        text: value,
        font: 'monospace',
        fontSize: value.length > 40 ? 14 : 20,
        textMargin: 6,
        margin: 16,
        background: '#ffffff',
        lineColor: '#000000',
        valid: function (valid) {
          if (!valid) throw new Error('内容不符合 Code 128 编码规则');
        }
      });
    } catch (error) {
      throw new Error('条形码生成失败：' + (error && error.message ? error.message : String(error)));
    }
    if (!canvas.width || !canvas.height) throw new Error('条形码生成失败：未能创建条形码画布');

    var dataUrl = canvas.toDataURL('image/png');
    var notice = '已生成 Code 128 条形码（' + canvas.width + ' × ' + canvas.height + '），并替换图片区当前图片';
    if (raw !== value) notice += '（编码前已去除首尾空白）';
    return generatedPng(dataUrl, '条形码-Code128.png', canvas.width, canvas.height, '条形码', notice);
  }

  SL.Images = {
    MAX_IMAGE_BYTES: MAX_IMAGE_BYTES,
    formatBytes: formatBytes,
    formatMime: formatMime,
    extensionForMime: extensionForMime,
    mimeFromDataUrl: mimeFromDataUrl,
    sniffMime: sniffMime,
    parseBase64Image: parseBase64Image,
    decodeBarcode: decodeBarcode,
    generateQr: generateQr,
    generateBarcode: generateBarcode,
    measureImage: measureImage,
    isImageFile: isImageFile
  };

  /* ------------------------------------------------------------------------
   * 图片区单图管理
   * ---------------------------------------------------------------------- */

  SL.ImageManager = class ImageManager {
    constructor(elements, options) {
      this.el = elements;
      this.options = options || {};
      this.notify = this.options.toast || SL.toast;
      this.current = null;
      this.loading = false;
      this.dragDepth = 0;
      this.pasteInProgress = false;
      this.bindEvents();
      this.render();
    }

    bindEvents() {
      var self = this;
      var fileInput = this.el.fileInput;
      [this.el.chooseBtn, this.el.replaceBtn].forEach(function (button) {
        if (!button) return;
        button.addEventListener('click', function () { fileInput.click(); });
      });
      fileInput.addEventListener('change', function () {
        var files = Array.prototype.slice.call(fileInput.files || []);
        fileInput.value = '';
        if (!files.length) return;
        var file = files.filter(isImageFile)[0] || files[0];
        self.loadFile(file).then(function (image) {
          if (image) self.notify('已载入图片：' + image.name + '（' + self.describeDimensions(image) + '）', 'success');
        }).catch(function (error) {
          self.notify(error.message || String(error), 'error');
        });
      });

      if (this.el.clearBtn) {
        this.el.clearBtn.addEventListener('click', function () { self.clear(); });
      }
      if (this.el.downloadBtn) {
        this.el.downloadBtn.addEventListener('click', function () { self.downloadCurrent(); });
      }

      var zone = this.el.dropZone;
      zone.addEventListener('dragenter', function (event) {
        if (!self.hasFiles(event.dataTransfer)) return;
        event.preventDefault();
        self.dragDepth++;
        zone.classList.add('is-dragging');
      });
      zone.addEventListener('dragover', function (event) {
        if (!self.hasFiles(event.dataTransfer)) return;
        event.preventDefault();
        if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
        zone.classList.add('is-dragging');
      });
      zone.addEventListener('dragleave', function (event) {
        if (!self.hasFiles(event.dataTransfer)) return;
        self.dragDepth = Math.max(0, self.dragDepth - 1);
        if (self.dragDepth === 0) zone.classList.remove('is-dragging');
      });
      zone.addEventListener('drop', function (event) {
        if (!self.hasFiles(event.dataTransfer)) return;
        event.preventDefault();
        self.dragDepth = 0;
        zone.classList.remove('is-dragging');
        var files = Array.prototype.slice.call(event.dataTransfer.files || []);
        var images = files.filter(isImageFile);
        if (!images.length) {
          self.notify('只能载入图片文件（PNG / JPG / WebP / GIF / BMP / SVG 等）', 'warning');
          return;
        }
        if (images.length > 1) self.notify('一次只能保留一张图片，已载入第一张', 'info');
        self.loadFile(images[0]).then(function (image) {
          if (image) self.notify('已载入图片：' + image.name + '（' + self.describeDimensions(image) + '）', 'success');
        }).catch(function (error) {
          self.notify(error.message || String(error), 'error');
        });
      });

      // 拖到图片区之外时不打开浏览器默认文件预览
      window.addEventListener('dragover', function (event) {
        if (self.hasFiles(event.dataTransfer)) event.preventDefault();
      });
      window.addEventListener('drop', function (event) {
        if (self.hasFiles(event.dataTransfer)) event.preventDefault();
        self.dragDepth = 0;
        zone.classList.remove('is-dragging');
      });

      document.addEventListener('paste', function (event) {
        var clipboard = event.clipboardData;
        if (!clipboard) return;
        var items = Array.prototype.slice.call(clipboard.items || []);
        var imageItem = items.filter(function (item) {
          return item.kind === 'file' && /^image\//i.test(item.type || '');
        })[0];
        if (!imageItem) return;
        var file = imageItem.getAsFile();
        if (!file) return;
        event.preventDefault();
        self.loadFile(file, { fromClipboard: true }).then(function (image) {
          if (image) self.notify('已从剪贴板载入图片：' + image.name, 'success');
        }).catch(function (error) {
          self.notify(error.message || String(error), 'error');
        });
      });
    }

    hasFiles(dataTransfer) {
      if (!dataTransfer) return false;
      var types = dataTransfer.types;
      if (!types) return false;
      return Array.prototype.indexOf.call(types, 'Files') !== -1;
    }

    describeDimensions(image) {
      if (!image) return '';
      return image.width && image.height ? image.width + ' × ' + image.height : '矢量图';
    }

    getImage() {
      return this.current ? Object.assign({}, this.current) : null;
    }

    setCurrent(image) {
      this.current = image;
      this.render();
      if (this.el.liveEl) {
        this.el.liveEl.textContent = image
          ? '图片区当前显示：' + image.name + '，' + this.describeDimensions(image)
          : '图片区已清空';
      }
    }

    async loadFile(file, options) {
      if (this.loading) {
        this.notify('正在载入图片，请稍候…', 'info');
        return null;
      }
      if (!file) throw new Error('没有选择图片文件');
      if (!isImageFile(file)) throw new Error('只能载入图片文件（PNG / JPG / WebP / GIF / BMP / SVG 等）');
      if (file.size === 0) throw new Error('图片文件为空，无法载入');
      if (file.size > MAX_IMAGE_BYTES) throw new Error('图片超过 8 MB 上限，请先压缩或裁剪后再载入');
      var opts = options || {};
      this.loading = true;
      this.updateButtons();
      try {
        var dataUrl = await readFileAsDataUrl(file);
        var info;
        try {
          info = await measureImage(dataUrl);
        } catch (error) {
          throw new Error('图片无法解码，可能已损坏或格式不受当前浏览器支持');
        }
        var ext = ((/\.([a-z0-9]+)$/i.exec(file.name || '') || [])[1] || '').toLowerCase();
        var dataUrlMime = mimeFromDataUrl(dataUrl);
        var mime = (file.type && /^image\//i.test(file.type) ? file.type : '') ||
          MIME_BY_EXT[ext] ||
          (/^image\//i.test(dataUrlMime) ? dataUrlMime : '');
        var name = opts.fromClipboard ? '剪贴板图片' : (file.name || '未命名图片');
        if (opts.fromClipboard && mime && !/\.[a-z0-9]+$/i.test(name)) {
          name += extensionForMime(mime) || (IMAGE_EXT_RE.exec(file.name || '') || [''])[0] || '';
        }
        var image = {
          dataUrl: dataUrl,
          name: name,
          size: file.size,
          type: mime,
          width: info.width,
          height: info.height
        };
        this.setCurrent(image);
        return this.getImage();
      } finally {
        this.loading = false;
        this.updateButtons();
      }
    }

    async loadFromBase64Text(input) {
      if (this.loading) throw new Error('正在载入图片，请稍候…');
      this.loading = true;
      this.updateButtons();
      try {
        var parsed = await parseBase64Image(input);
        var image = {
          dataUrl: parsed.dataUrl,
          name: parsed.name,
          size: parsed.size,
          type: parsed.mime,
          width: parsed.width,
          height: parsed.height
        };
        this.setCurrent(image);
        return this.getImage();
      } finally {
        this.loading = false;
        this.updateButtons();
      }
    }

    /** 把二维码 / 条形码等即时生成的图片设为当前图片（同样遵守单图约束）。 */
    useGeneratedImage(image) {
      if (!image || !image.dataUrl) throw new Error('生成的图片数据无效');
      this.setCurrent({
        dataUrl: image.dataUrl,
        name: image.name || 'generated.png',
        size: image.size || dataUrlByteLength(image.dataUrl),
        type: image.mime || image.type || 'image/png',
        width: image.width || 0,
        height: image.height || 0
      });
      return this.getImage();
    }

    downloadCurrent() {
      var image = this.current;
      if (!image) {
        this.notify('图片区还没有图片可下载', 'warning');
        return false;
      }
      var link = document.createElement('a');
      link.href = image.dataUrl;
      link.download = image.name || 'image.png';
      link.rel = 'noopener';
      link.style.display = 'none';
      document.body.appendChild(link);
      link.click();
      link.remove();
      this.notify('已开始下载：' + image.name, 'success', { duration: 1900 });
      return true;
    }

    clear(silent) {
      if (!this.current) return false;
      this.setCurrent(null);
      if (!silent) this.notify('图片区已清空', 'info');
      return true;
    }

    render() {
      var image = this.current;
      var hasImage = !!image;
      if (this.el.empty) this.el.empty.hidden = hasImage;
      if (this.el.previewWrap) this.el.previewWrap.hidden = !hasImage;
      if (hasImage) {
        this.el.preview.src = image.dataUrl;
        this.el.preview.alt = '图片区预览：' + image.name;
        this.el.nameEl.textContent = image.name;
        this.el.nameEl.title = image.name;
        this.el.dimsEl.textContent = this.describeDimensions(image);
        this.el.typeEl.textContent = formatMime(image.type);
        this.el.typeEl.title = image.type || '';
        this.el.sizeEl.textContent = formatBytes(image.size);
      } else {
        this.el.preview.removeAttribute('src');
        this.el.preview.alt = '图片区预览';
        this.el.nameEl.textContent = '尚未载入';
        this.el.nameEl.removeAttribute('title');
        this.el.dimsEl.textContent = '—';
        this.el.typeEl.textContent = '—';
        this.el.typeEl.removeAttribute('title');
        this.el.sizeEl.textContent = '—';
      }
      this.updateButtons();
    }

    updateButtons() {
      var hasImage = !!this.current;
      var busy = this.loading;
      if (this.el.decodeBtn) this.el.decodeBtn.disabled = !hasImage || busy;
      if (this.el.toBase64Btn) this.el.toBase64Btn.disabled = !hasImage || busy;
      if (this.el.fromBase64Btn) this.el.fromBase64Btn.disabled = busy;
      if (this.el.downloadBtn) this.el.downloadBtn.disabled = !hasImage || busy;
      if (this.el.replaceBtn) this.el.replaceBtn.disabled = !hasImage || busy;
      if (this.el.clearBtn) this.el.clearBtn.disabled = !hasImage || busy;
      if (this.el.chooseBtn) this.el.chooseBtn.disabled = busy;
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
