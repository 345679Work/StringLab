/* StringLab 公共工具：不依赖任何构建步骤，直接挂载到 window.SL */
(function (global) {
  'use strict';

  var SL = global.SL = global.SL || {};

  /* ------------------------------------------------------------------------
   * 基础工具
   * ---------------------------------------------------------------------- */

  SL.$ = function (selector, root) {
    return (root || document).querySelector(selector);
  };

  SL.$$ = function (selector, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(selector));
  };

  SL.escapeHtml = function (value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  };

  SL.escapeRegExp = function (value) {
    return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  };

  SL.icon = function (name) {
    var safe = String(name || '').replace(/[^a-z0-9-]/gi, '');
    return '<svg class="icon" aria-hidden="true"><use href="#i-' + safe + '"></use></svg>';
  };

  SL.num = function (value) {
    var n = Number(value) || 0;
    try {
      return n.toLocaleString('zh-CN');
    } catch (error) {
      return String(n);
    }
  };

  /** 按 Unicode 字符（code point）计数，避免 emoji 被算成两个字符。 */
  SL.countChars = function (text) {
    var str = String(text == null ? '' : text);
    var count = 0;
    for (var i = 0; i < str.length; i++) {
      var code = str.charCodeAt(i);
      if (code >= 0xD800 && code <= 0xDBFF && i + 1 < str.length) {
        var next = str.charCodeAt(i + 1);
        if (next >= 0xDC00 && next <= 0xDFFF) i++;
      }
      count++;
    }
    return count;
  };

  SL.countLines = function (text) {
    var str = String(text == null ? '' : text);
    if (str === '') return 0;
    return str.split(/\r\n|\r|\n/).length;
  };

  SL.getCaretInfo = function (text, position) {
    var str = String(text == null ? '' : text);
    var pos = Math.max(0, Math.min(Number(position) || 0, str.length));
    var before = str.slice(0, pos);
    var row = 1;
    var lastBreak = -1;
    for (var i = 0; i < before.length; i++) {
      if (before.charCodeAt(i) === 10) {
        row++;
        lastBreak = i;
      }
    }
    return { line: row, column: SL.countChars(before.slice(lastBreak + 1)) + 1 };
  };

  SL.hexToRgb = function (hex) {
    var value = String(hex || '').trim().replace(/^#/, '');
    if (value.length === 3) {
      value = value.split('').map(function (ch) { return ch + ch; }).join('');
    }
    if (!/^[0-9a-f]{6}$/i.test(value)) return null;
    return {
      r: parseInt(value.slice(0, 2), 16),
      g: parseInt(value.slice(2, 4), 16),
      b: parseInt(value.slice(4, 6), 16)
    };
  };

  SL.rgba = function (hex, alpha) {
    var rgb = SL.hexToRgb(hex);
    if (!rgb) return hex;
    return 'rgba(' + rgb.r + ', ' + rgb.g + ', ' + rgb.b + ', ' + alpha + ')';
  };

  SL.relativeLuminance = function (hex) {
    var rgb = SL.hexToRgb(hex);
    if (!rgb) return 0;
    var channels = [rgb.r, rgb.g, rgb.b].map(function (v) {
      var c = v / 255;
      return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
  };

  SL.debounce = function (fn, wait) {
    var timer = null;
    return function () {
      var context = this;
      var args = arguments;
      clearTimeout(timer);
      timer = setTimeout(function () { fn.apply(context, args); }, wait);
    };
  };

  /* ------------------------------------------------------------------------
   * 编码转换
   * ---------------------------------------------------------------------- */

  SL.bytesToBase64 = function (bytes) {
    var binary = '';
    var chunk = 0x8000;
    for (var i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
  };

  SL.encodeBase64Utf8 = function (text) {
    var bytes = new TextEncoder().encode(String(text == null ? '' : text));
    return SL.bytesToBase64(bytes);
  };

  SL.base64ToBytes = function (base64) {
    var cleaned = String(base64 == null ? '' : base64)
      .replace(/\s+/g, '')
      .replace(/-/g, '+')
      .replace(/_/g, '/');
    if (cleaned.length % 4 === 1) throw new Error('Base64 数据长度不合法');
    cleaned += '='.repeat((4 - (cleaned.length % 4)) % 4);
    var binary;
    try {
      binary = atob(cleaned);
    } catch (error) {
      throw new Error('Base64 数据格式不正确');
    }
    var bytes = new Uint8Array(binary.length);
    for (var i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  };

  SL.decodeBase64Utf8 = function (base64) {
    var bytes = SL.base64ToBytes(base64);
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch (error) {
      throw new Error('Base64 解码失败：原始数据不是有效的 UTF-8 文本');
    }
  };

  SL.encodeBase64Url = function (text) {
    return SL.encodeBase64Utf8(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  };

  SL.decodeBase64Url = function (text) {
    return SL.decodeBase64Utf8(text);
  };

  SL.encodeUtf8Hex = function (text) {
    var bytes = new TextEncoder().encode(String(text == null ? '' : text));
    var out = '';
    for (var i = 0; i < bytes.length; i++) out += bytes[i].toString(16).padStart(2, '0');
    return out;
  };

  SL.decodeUtf8Hex = function (hex) {
    var cleaned = String(hex == null ? '' : hex)
      .replace(/\\x/gi, '')
      .replace(/0x/gi, '')
      .replace(/[\s,;:_-]+/g, '');
    if (cleaned === '') return '';
    if (!/^[0-9a-f]+$/i.test(cleaned) || cleaned.length % 2 !== 0) {
      throw new Error('十六进制数据无效：只允许 0-9、a-f，且位数必须为偶数');
    }
    var bytes = new Uint8Array(cleaned.length / 2);
    for (var i = 0; i < bytes.length; i++) bytes[i] = parseInt(cleaned.slice(i * 2, i * 2 + 2), 16);
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch (error) {
      throw new Error('十六进制解码失败：字节序列不是有效的 UTF-8 文本');
    }
  };

  SL.encodeUnicodeEscapes = function (text) {
    var str = String(text == null ? '' : text);
    var out = '';
    for (var i = 0; i < str.length; i++) {
      var code = str.charCodeAt(i);
      var ch = str[i];
      if (ch === '\\') {
        out += '\\\\';
      } else if (ch === '\n' || ch === '\r' || ch === '\t') {
        out += ch;
      } else if (code >= 0x20 && code <= 0x7e) {
        out += ch;
      } else {
        out += '\\u' + code.toString(16).padStart(4, '0');
      }
    }
    return out;
  };

  SL.decodeUnicodeEscapes = function (text) {
    var str = String(text == null ? '' : text);
    var out = '';
    for (var i = 0; i < str.length; i++) {
      var ch = str[i];
      if (ch !== '\\') {
        out += ch;
        continue;
      }
      if (str[i + 1] === '\\') {
        out += '\\';
        i++;
        continue;
      }
      var braced = /^\\u\{([0-9a-fA-F]{1,6})\}/.exec(str.slice(i));
      if (braced) {
        var cp = parseInt(braced[1], 16);
        if (cp > 0x10FFFF) throw new Error('Unicode 转义解码失败：码点超出 U+10FFFF');
        out += String.fromCodePoint(cp);
        i += braced[0].length - 1;
        continue;
      }
      var fixed = /^\\u([0-9a-fA-F]{4})/.exec(str.slice(i));
      if (fixed) {
        out += String.fromCharCode(parseInt(fixed[1], 16));
        i += 5;
        continue;
      }
      out += ch;
    }
    return out;
  };

  var NAMED_ENTITIES = {
    amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0',
    copy: '\u00a9', reg: '\u00ae', trade: '\u2122', hellip: '\u2026',
    mdash: '\u2014', ndash: '\u2013', laquo: '\u00ab', raquo: '\u00bb',
    ldquo: '\u201c', rdquo: '\u201d', lsquo: '\u2018', rsquo: '\u2019',
    middot: '\u00b7', bull: '\u2022', times: '\u00d7', divide: '\u00f7',
    yen: '\u00a5', euro: '\u20ac', pound: '\u00a3', deg: '\u00b0',
    plusmn: '\u00b1', frac12: '\u00bd', sup2: '\u00b2', sup3: '\u00b3',
    micro: '\u00b5', para: '\u00b6', sect: '\u00a7',
    larr: '\u2190', rarr: '\u2192', uarr: '\u2191', darr: '\u2193', harr: '\u2194',
    ne: '\u2260', le: '\u2264', ge: '\u2265', infin: '\u221e', radic: '\u221a', asymp: '\u2248'
  };

  SL.encodeHtmlEntities = function (text) {
    var map = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
    var out = '';
    for (var i = 0; i < text.length; i++) {
      var code = text.codePointAt(i);
      var ch = String.fromCodePoint(code);
      if (code > 0xffff) i++;
      if (map[ch]) {
        out += map[ch];
      } else if (ch === '\n' || ch === '\r' || ch === '\t') {
        out += ch;
      } else if (code >= 0x20 && code <= 0x7e) {
        out += ch;
      } else {
        out += '&#x' + code.toString(16) + ';';
      }
    }
    return out;
  };

  SL.decodeHtmlEntities = function (text) {
    var str = String(text == null ? '' : text);
    // 浏览器里借助游离的 textarea 解码全部命名实体；textarea 为 RCDATA，不会执行标签或脚本。
    if (typeof document !== 'undefined' && document.createElement) {
      var guard = str.replace(/<\/textarea/gi, '&lt;/textarea');
      if (/&[a-z#0-9]/i.test(guard)) {
        try {
          var ta = document.createElement('textarea');
          ta.innerHTML = guard;
          return ta.value;
        } catch (error) {
          // 回退到内置实体表
        }
      }
    }
    return str.replace(/&(?:#x([0-9a-f]+)|#(\d+)|([a-z][a-z0-9]+));/gi, function (token, hex, dec, name) {
      if (hex) {
        var cpHex = parseInt(hex, 16);
        return cpHex <= 0x10FFFF && !(cpHex >= 0xD800 && cpHex <= 0xDFFF) ? String.fromCodePoint(cpHex) : token;
      }
      if (dec) {
        var cpDec = parseInt(dec, 10);
        return cpDec <= 0x10FFFF && !(cpDec >= 0xD800 && cpDec <= 0xDFFF) ? String.fromCodePoint(cpDec) : token;
      }
      var mapped = NAMED_ENTITIES[String(name).toLowerCase()];
      return mapped !== undefined ? mapped : token;
    });
  };

  /* ------------------------------------------------------------------------
   * JSON、分词与数据运算
   * ---------------------------------------------------------------------- */

  SL.parseJson = function (text) {
    var source = String(text == null ? '' : text).replace(/^\uFEFF/, '').trim();
    if (source === '') throw new Error('JSON 内容为空，无法解析');
    try {
      return JSON.parse(source);
    } catch (error) {
      throw new Error('JSON 解析失败：' + (error && error.message ? error.message : String(error)));
    }
  };

  SL.toJsonText = function (value, indent) {
    return JSON.stringify(value, null, indent === undefined ? 4 : indent);
  };

  /**
   * 按所选分隔字符（任一字符、连续出现视作一个）切分文本，去除首尾空白并忽略空项。
   * @param {string} text
   * @param {string[]} delimiters 单字符或字符串数组
   */
  SL.tokenizeText = function (text, delimiters) {
    var source = String(text == null ? '' : text).replace(/\r\n?/g, '\n');
    if (source === '') return [];
    var unique = [];
    (delimiters || []).forEach(function (d) {
      if (d !== undefined && d !== null && String(d) !== '' && unique.indexOf(String(d)) === -1) unique.push(String(d));
    });
    if (!unique.length) return [];
    var pattern = new RegExp('(?:' + unique.map(SL.escapeRegExp).join('|') + ')+');
    return source.split(pattern).map(function (part) { return part.trim(); }).filter(function (part) { return part !== ''; });
  };

  SL.uniquePreserve = function (items) {
    var seen = new Set();
    var out = [];
    (items || []).forEach(function (item) {
      if (!seen.has(item)) {
        seen.add(item);
        out.push(item);
      }
    });
    return out;
  };

  SL.NUMERIC_TOKEN = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;

  function parseDecimalToken(raw) {
    var token = String(raw).trim();
    if (!SL.NUMERIC_TOKEN.test(token)) return null;
    var match = /^([+-]?)(?:(\d+)(?:\.(\d*))?|\.(\d+))(?:[eE]([+-]?\d+))?$/.exec(token);
    if (!match) return null;
    var intPart = match[2] !== undefined ? match[2] : '0';
    var fracPart = match[3] !== undefined ? match[3] : (match[4] || '');
    var exponent = Number(match[5] || '0');
    if (!Number.isSafeInteger(exponent) || Math.abs(exponent) > 999) return { unsupported: true };
    var digits = BigInt(intPart + fracPart);
    if (match[1] === '-') digits = -digits;
    return { digits: digits, scale: fracPart.length - exponent };
  }

  function decimalToString(digits, scale) {
    var negative = digits < 0n;
    var abs = negative ? -digits : digits;
    if (abs === 0n) return '0';
    var body;
    if (scale <= 0) {
      body = abs.toString() + '0'.repeat(-scale);
    } else {
      var padded = abs.toString().padStart(scale + 1, '0');
      var intPart = padded.slice(0, padded.length - scale);
      var fracPart = padded.slice(padded.length - scale).replace(/0+$/, '');
      body = intPart + (fracPart ? '.' + fracPart : '');
    }
    return (negative ? '-' : '') + body;
  }

  /** 精确十进制求和（BigInt 定点运算，避免 0.1 + 0.2 的浮点误差）。 */
  SL.sumTokens = function (tokens) {
    var parts = [];
    var ignored = 0;
    (tokens || []).forEach(function (token) {
      var parsed = parseDecimalToken(token);
      if (!parsed || parsed.unsupported) {
        ignored++;
        return;
      }
      parts.push(parsed);
    });
    if (!parts.length) return { value: null, count: 0, ignored: ignored };
    var maxScale = parts[0].scale;
    var minScale = parts[0].scale;
    parts.forEach(function (part) {
      if (part.scale > maxScale) maxScale = part.scale;
      if (part.scale < minScale) minScale = part.scale;
    });
    if (maxScale - minScale > 2000) throw new Error('数值的指数跨度太大，无法精确求和');
    var sum = 0n;
    parts.forEach(function (part) {
      var shift = maxScale - part.scale;
      sum += part.digits * (10n ** BigInt(shift));
    });
    return { value: decimalToString(sum, maxScale), count: parts.length, ignored: ignored };
  };

  var collator = null;
  try {
    collator = new Intl.Collator('zh-Hans-CN', { numeric: true, sensitivity: 'variant' });
  } catch (error) {
    collator = null;
  }

  SL.naturalCompare = function (a, b) {
    var sa = String(a);
    var sb = String(b);
    var numericA = SL.NUMERIC_TOKEN.test(sa.trim());
    var numericB = SL.NUMERIC_TOKEN.test(sb.trim());
    if (numericA && numericB) {
      var na = Number(sa);
      var nb = Number(sb);
      if (na < nb) return -1;
      if (na > nb) return 1;
    }
    if (collator) return collator.compare(sa, sb);
    return sa < sb ? -1 : sa > sb ? 1 : 0;
  };

  SL.sortTokens = function (tokens, direction) {
    var dir = direction === 'desc' ? -1 : 1;
    return (tokens || []).slice().sort(function (a, b) {
      return SL.naturalCompare(a, b) * dir;
    });
  };

  /* ------------------------------------------------------------------------
   * OpenCC 与 Prettier（均按需加载 / 缓存）
   * ---------------------------------------------------------------------- */

  var openccCache = new Map();

  SL.openccConvert = function (from, to, text) {
    if (!global.OpenCC || typeof global.OpenCC.Converter !== 'function') {
      throw new Error('OpenCC 词典尚未加载，请检查 vendor/opencc.js');
    }
    var key = from + '>' + to;
    var converter = openccCache.get(key);
    if (!converter) {
      converter = global.OpenCC.Converter({ from: from, to: to });
      openccCache.set(key, converter);
    }
    return converter(String(text == null ? '' : text));
  };

  var scriptPromises = {};
  var prettierPromise = null;

  SL.loadScriptOnce = function (src) {
    if (scriptPromises[src]) return scriptPromises[src];
    scriptPromises[src] = new Promise(function (resolve, reject) {
      var script = document.createElement('script');
      script.src = src;
      script.async = true;
      script.dataset.slLazy = src;
      script.onload = function () { resolve(); };
      script.onerror = function () {
        delete scriptPromises[src];
        reject(new Error('依赖脚本加载失败：' + src));
      };
      document.head.appendChild(script);
    });
    return scriptPromises[src];
  };

  SL.ensurePrettier = function () {
    if (!prettierPromise) {
      prettierPromise = (async function () {
        await SL.loadScriptOnce('vendor/prettier/standalone.js');
        await Promise.all(['babel', 'estree', 'postcss', 'html', 'markdown'].map(function (name) {
          return SL.loadScriptOnce('vendor/prettier/' + name + '.js');
        }));
        if (!global.prettier) throw new Error('Prettier 格式化引擎未能初始化');
        return global.prettier;
      })().catch(function (error) {
        prettierPromise = null;
        throw error;
      });
    }
    return prettierPromise;
  };

  SL.formatWithPrettier = async function (code, parser, options) {
    var prettier = await SL.ensurePrettier();
    var plugins = global.prettierPlugins ? Object.keys(global.prettierPlugins).map(function (key) {
      return global.prettierPlugins[key];
    }) : [];
    try {
      return await prettier.format(String(code == null ? '' : code), Object.assign({
        parser: parser,
        plugins: plugins,
        tabWidth: 2,
        useTabs: false,
        printWidth: 100
      }, options || {}));
    } catch (error) {
      var message = (error && error.message ? error.message : String(error)).split('\n').filter(Boolean).slice(0, 3).join(' · ');
      throw new Error('代码格式化失败：' + message);
    }
  };

  /* ------------------------------------------------------------------------
   * 模板注册表
   * ---------------------------------------------------------------------- */

  var templateCategories = [];
  var templateMap = new Map();

  SL.templates = {
    defineCategory: function (definition) {
      if (!definition || !definition.id || !definition.title) throw new Error('模板类别需要 id 与 title');
      if (templateCategories.some(function (cat) { return cat.id === definition.id; })) {
        throw new Error('模板类别重复：' + definition.id);
      }
      var category = {
        id: definition.id,
        title: definition.title,
        desc: definition.desc || '',
        icon: definition.icon || 'code',
        defaultOpen: !!definition.defaultOpen,
        items: []
      };
      templateCategories.push(category);
      return category;
    },
    add: function (categoryId, definition) {
      var category = templateCategories.filter(function (cat) { return cat.id === categoryId; })[0];
      if (!category) throw new Error('未定义的模板类别：' + categoryId);
      if (!definition || !definition.id || !definition.label || typeof definition.run !== 'function') {
        throw new Error('模板项 ' + categoryId + ' 需要 id、label 与 run()');
      }
      var key = categoryId + '/' + definition.id;
      if (templateMap.has(key)) throw new Error('模板重复：' + key);
      var entry = Object.assign({}, definition, { key: key, categoryId: categoryId });
      category.items.push(entry);
      templateMap.set(key, entry);
      return entry;
    },
    get: function (key) {
      return templateMap.get(key) || null;
    },
    categories: function () {
      return templateCategories;
    },
    count: function () {
      return templateMap.size;
    }
  };

  /* ------------------------------------------------------------------------
   * 历史记录（三个文本框共享）
   * ---------------------------------------------------------------------- */

  function cloneState(state) {
    return {
      helper: String(state && state.helper != null ? state.helper : ''),
      original: String(state && state.original != null ? state.original : ''),
      processed: String(state && state.processed != null ? state.processed : '')
    };
  }

  function sameState(a, b) {
    return !!a && !!b && a.helper === b.helper && a.original === b.original && a.processed === b.processed;
  }

  SL.History = class History {
    constructor(limit) {
      this.limit = limit || 120;
      this.undoStack = [];
      this.redoStack = [];
      this.current = cloneState({});
      this.listeners = [];
    }

    onChange(listener) {
      this.listeners.push(listener);
    }

    emit() {
      this.listeners.forEach(function (listener) { listener(this); }, this);
    }

    reset(state) {
      this.undoStack = [];
      this.redoStack = [];
      this.current = cloneState(state);
      this.emit();
    }

    /** 提交新状态；若与当前状态相同则忽略。返回是否产生了新记录。 */
    commit(state) {
      var next = cloneState(state);
      if (sameState(next, this.current)) return false;
      this.undoStack.push(this.current);
      if (this.undoStack.length > this.limit) this.undoStack.shift();
      this.current = next;
      this.redoStack = [];
      this.emit();
      return true;
    }

    canUndo() { return this.undoStack.length > 0; }
    canRedo() { return this.redoStack.length > 0; }

    undo() {
      if (!this.undoStack.length) return null;
      this.redoStack.push(this.current);
      this.current = this.undoStack.pop();
      this.emit();
      return cloneState(this.current);
    }

    redo() {
      if (!this.redoStack.length) return null;
      this.undoStack.push(this.current);
      this.current = this.redoStack.pop();
      this.emit();
      return cloneState(this.current);
    }
  };

  /* ------------------------------------------------------------------------
   * 剪贴板与通知
   * ---------------------------------------------------------------------- */

  SL.copyText = async function (text) {
    var value = String(text == null ? '' : text);
    if (global.navigator && global.navigator.clipboard && typeof global.navigator.clipboard.writeText === 'function') {
      try {
        await global.navigator.clipboard.writeText(value);
        return true;
      } catch (error) {
        // 无权限或非安全上下文时尝试兼容回退
      }
    }
    if (typeof document === 'undefined') return false;
    var helper = document.createElement('textarea');
    helper.value = value;
    helper.setAttribute('readonly', 'readonly');
    helper.style.position = 'fixed';
    helper.style.top = '-9999px';
    helper.style.opacity = '0';
    document.body.appendChild(helper);
    helper.focus();
    helper.select();
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (error) { ok = false; }
    helper.remove();
    return ok;
  };

  SL.readClipboardText = async function () {
    if (!global.navigator || !global.navigator.clipboard || typeof global.navigator.clipboard.readText !== 'function') {
      throw new Error('当前浏览器不支持读取剪贴板，请直接在文本框中按 Ctrl + V 粘贴');
    }
    try {
      return await global.navigator.clipboard.readText();
    } catch (error) {
      throw new Error('浏览器未授权读取剪贴板，请直接在文本框中按 Ctrl + V 粘贴');
    }
  };

  var TOAST_META = {
    info: { icon: 'info', label: '提示' },
    success: { icon: 'check', label: '完成' },
    warning: { icon: 'alert', label: '注意' },
    error: { icon: 'x-circle', label: '错误' }
  };

  SL.toast = function (message, type, options) {
    if (typeof document === 'undefined') return null;
    var region = document.getElementById('toastRegion');
    if (!region) return null;
    var kind = TOAST_META[type] ? type : 'info';
    var meta = TOAST_META[kind];
    var opts = options || {};
    var toast = document.createElement('div');
    toast.className = 'toast toast-' + kind;
    if (kind === 'error' || kind === 'warning') toast.setAttribute('role', 'alert');
    var iconMarkup = SL.icon(meta.icon).replace('class="icon"', 'class="icon toast-icon"');
    toast.innerHTML = iconMarkup + '<div class="toast-text"></div><button type="button" class="toast-close" aria-label="关闭通知">' + SL.icon('close') + '</button>';
    toast.querySelector('.toast-text').textContent = String(message == null ? '' : message);

    while (region.children.length >= 4) region.firstElementChild.remove();

    var timer = null;
    function dismiss() {
      if (!toast.isConnected) return;
      clearTimeout(timer);
      toast.classList.add('is-leaving');
      setTimeout(function () { toast.remove(); }, 210);
    }
    function arm() {
      clearTimeout(timer);
      timer = setTimeout(dismiss, opts.duration || (kind === 'error' ? 5600 : kind === 'warning' ? 4800 : 3600));
    }
    toast.querySelector('.toast-close').addEventListener('click', dismiss);
    toast.addEventListener('mouseenter', function () { clearTimeout(timer); });
    toast.addEventListener('mouseleave', arm);
    region.appendChild(toast);
    arm();
    return toast;
  };
})(typeof window !== 'undefined' ? window : globalThis);
