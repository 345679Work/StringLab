/* 模板类别：不同语言字典 / 列表转换
 * 解析 ThinkPHP dump（兼容 Xdebug 风格 array (size=N)、原生 var_dump 风格 array(N) { ... }、
 * Symfony 风格 array:N [ ... ] 与普通 PHP 数组），统一转为 JSON 数据后再输出 Python / JS / PHP / Go 字面量。
 */
(function (global) {
  'use strict';

  var SL = global.SL;
  var C = 'lang';

  SL.templates.defineCategory({
    id: C,
    title: '不同语言字典 / 列表转换',
    desc: 'ThinkPHP dump / 请求响应头 → JSON → Python / JavaScript / PHP / Go',
    icon: 'braces',
    defaultOpen: false
  });

  function dumpError(message) {
    return new Error('ThinkPHP dump 解析失败：' + message);
  }

  function defineKey(object, key, value) {
    Object.defineProperty(object, String(key), {
      value: value,
      enumerable: true,
      writable: true,
      configurable: true
    });
  }

  function parseIntegerText(text) {
    var value = String(text).trim();
    if (!/^[+-]?\d+$/.test(value)) throw dumpError('无法识别的整数 “' + value.slice(0, 30) + '”');
    var big = BigInt(value);
    if (big > 9007199254740991n || big < -9007199254740991n) return big.toString();
    return Number(value);
  }

  function entriesToValue(entries) {
    if (!entries.length) return [];
    var allIndexes = entries.every(function (entry) {
      return typeof entry.key === 'number' && Number.isInteger(entry.key) && entry.key >= 0;
    });
    if (allIndexes) {
      var byKey = new Map();
      entries.forEach(function (entry) { byKey.set(entry.key, entry.value); });
      var keys = Array.from(byKey.keys()).sort(function (a, b) { return a - b; });
      var sequential = keys.every(function (key, index) { return key === index; });
      if (sequential && keys.length === entries.length) {
        return keys.map(function (key) { return byKey.get(key); });
      }
    }
    var object = Object.create(null);
    entries.forEach(function (entry) { defineKey(object, entry.key, entry.value); });
    return object;
  }

  /* ------------------------------------------------------------------------
   * Xdebug / ThinkPHP 3.x 友好输出：array (size=N) + 缩进，无结束括号
   * ---------------------------------------------------------------------- */

  function unescapeXdebugString(raw) {
    return raw.replace(/\\([\\'"])/g, '$1');
  }

  function parseXdebugKey(raw) {
    var key = String(raw).trim();
    if (key.length >= 2 && ((key.charAt(0) === "'" && key.charAt(key.length - 1) === "'") ||
        (key.charAt(0) === '"' && key.charAt(key.length - 1) === '"'))) {
      return unescapeXdebugString(key.slice(1, -1));
    }
    if (/^-?\d+$/.test(key)) return Number(key);
    throw dumpError('无法识别的数组键 “' + key.slice(0, 40) + '”');
  }

  function parseXdebugScalarToken(token) {
    var text = String(token).trim();
    var match;
    if ((match = /^string\s+(['"])([\s\S]*)\1\s*\(length=(\d+)\)\s*$/i.exec(text))) {
      return unescapeXdebugString(match[2]);
    }
    if ((match = /^int(?:eger)?\s+([+-]?\d+)\s*$/i.exec(text))) return parseIntegerText(match[1]);
    if ((match = /^(?:float|double)\s+([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)\s*$/i.exec(text))) {
      return Number(match[1]);
    }
    if ((match = /^bool(?:ean)?\s*\(?\s*(true|false)\s*\)?\s*$/i.exec(text))) return match[1].toLowerCase() === 'true';
    if (/^(?:NULL|null)$/i.test(text)) return null;
    if (/^(?:NAN|INF|-INF)$/i.test(text)) throw dumpError('暂不支持 NAN / INF 数值');
    if (/^array\s*\(\s*size\s*=\s*\d+\s*\)/i.test(text)) throw dumpError('内联数组格式无法在此处解析');
    throw dumpError('无法识别的值 “' + text.slice(0, 50).replace(/\s+/g, ' ') + '”');
  }

  function parseXdebugDump(text) {
    var lines = text.split('\n');
    var cursor = { index: 0 };

    function skipBlank() {
      while (cursor.index < lines.length && lines[cursor.index].trim() === '') cursor.index++;
    }

    function lineInfo(index) {
      var raw = lines[index];
      var match = /^([ \t]*)([\s\S]*)$/.exec(raw);
      return {
        indent: match[1].replace(/\t/g, '    ').length,
        content: match[2],
        raw: raw
      };
    }

    function isCompleteStringToken(value) {
      return /^string\s+(['"])[\s\S]*\1\s*\(length=\d+\)\s*$/i.test(String(value).trim());
    }

    function parseScalarRest(rest) {
      var combined = String(rest).trim();
      if (/^string\s+/i.test(combined)) {
        while (!isCompleteStringToken(combined)) {
          if (cursor.index >= lines.length) throw dumpError('字符串值缺少结尾的 “(length=N)”');
          combined += '\n' + lines[cursor.index];
          cursor.index++;
        }
      }
      return parseXdebugScalarToken(combined);
    }

    function parseScalarAtCursor(info) {
      cursor.index++;
      return parseScalarRest(info.content.trim());
    }

    function parseEntries(headerIndent) {
      var entries = [];
      while (true) {
        skipBlank();
        if (cursor.index >= lines.length) break;
        var info = lineInfo(cursor.index);
        if (info.indent <= headerIndent) break;
        if (info.content.trim() === 'empty') {
          cursor.index++;
          continue;
        }
        var arrow = info.content.indexOf('=>');
        if (arrow < 0) {
          throw dumpError('第 ' + (cursor.index + 1) + ' 行无法识别（预期 “键 => 值”）');
        }
        var key = parseXdebugKey(info.content.slice(0, arrow));
        var rest = info.content.slice(arrow + 2).trim();
        cursor.index++;
        var value;
        if (rest === '') {
          skipBlank();
          if (cursor.index >= lines.length) throw dumpError('键 “' + String(key) + '” 缺少对应的值');
          var nested = lineInfo(cursor.index);
          if (nested.indent <= info.indent) throw dumpError('第 ' + (cursor.index + 1) + ' 行不是键 “' + String(key) + '” 的有效嵌套值');
          var headerMatch = /^array\s*\(\s*size\s*=\s*\d+\s*\)/i.exec(nested.content);
          if (headerMatch) {
            cursor.index++;
            value = entriesToValue(parseEntries(nested.indent));
          } else {
            value = parseScalarAtCursor(nested);
          }
        } else {
          var inlineHeader = /^array\s*\(\s*size\s*=\s*\d+\s*\)\s*(?:empty)?\s*$/i.exec(rest);
          if (inlineHeader) {
            value = entriesToValue(parseEntries(info.indent));
          } else {
            value = parseScalarRest(rest);
          }
        }
        entries.push({ key: key, value: value });
      }
      return entries;
    }

    skipBlank();
    if (cursor.index >= lines.length) throw dumpError('内容为空');
    var first = lineInfo(cursor.index);
    var topHeader = /^array\s*\(\s*size\s*=\s*\d+\s*\)\s*(?:empty)?\s*$/i.exec(first.content);
    if (topHeader) {
      cursor.index++;
      return entriesToValue(parseEntries(first.indent));
    }
    return parseScalarAtCursor(first);
  }

  /* ------------------------------------------------------------------------
   * 通用括号式解析：array(N) { ... }、array:N [ ... ]、array(...) 与普通 PHP 数组
   * ---------------------------------------------------------------------- */

  function locate(text, position) {
    var before = text.slice(0, position);
    var lines = before.split('\n');
    return { line: lines.length, column: lines[lines.length - 1].length + 1 };
  }

  function GeneralDumpParser(text) {
    this.s = text;
    this.pos = 0;
    this.len = text.length;
  }

  GeneralDumpParser.prototype.fail = function (message) {
    var loc = locate(this.s, this.pos);
    throw dumpError(message + '（第 ' + loc.line + ' 行第 ' + loc.column + ' 列附近）');
  };

  GeneralDumpParser.prototype.skipWs = function () {
    while (this.pos < this.len && /\s/.test(this.s.charAt(this.pos))) this.pos++;
  };

  GeneralDumpParser.prototype.matchKeyword = function (word) {
    var slice = this.s.slice(this.pos, this.pos + word.length);
    if (slice.toLowerCase() !== word.toLowerCase()) return false;
    var next = this.s.charAt(this.pos + word.length);
    if (next && /[A-Za-z0-9_]/.test(next)) return false;
    this.pos += word.length;
    return true;
  };

  GeneralDumpParser.prototype.parse = function () {
    this.skipWs();
    var value = this.parseValue();
    this.skipWs();
    while (this.pos < this.len && (this.s.charAt(this.pos) === ';' || this.s.charAt(this.pos) === ',')) this.pos++;
    this.skipWs();
    if (this.pos < this.len) {
      this.fail('末尾存在无法识别的内容 “' + this.s.slice(this.pos, this.pos + 28).replace(/\s+/g, ' ') + '”');
    }
    return value;
  };

  GeneralDumpParser.prototype.parseValue = function () {
    this.skipWs();
    if (this.pos >= this.len) this.fail('缺少值');
    var ch = this.s.charAt(this.pos);
    if (ch === '&') {
      // 原生 var_dump 会给引用值加 “&” 前缀（如 &array(18) { ... }）；JSON 无引用语义，按普通值展开。
      this.pos++;
      this.skipWs();
      if (this.pos >= this.len) this.fail('引用标记 “&” 后缺少值');
      return this.parseValue();
    }
    if (ch === "'" || ch === '"') return this.parseQuotedString();
    if (ch === '[') {
      this.pos++;
      return entriesToValue(this.parseArrayEntries(']'));
    }
    if (ch === '{') {
      this.pos++;
      return entriesToValue(this.parseArrayEntries('}'));
    }
    if (/[+\-.\d]/.test(ch)) return this.parseBareNumber();
    if (this.matchKeyword('array')) return this.parseArrayKeyword();
    if (this.matchKeyword('string')) return this.parseTypedString();
    if (this.matchKeyword('integer') || this.matchKeyword('int')) return this.parseTypedInteger();
    if (this.matchKeyword('double') || this.matchKeyword('float')) return this.parseTypedFloat();
    if (this.matchKeyword('boolean') || this.matchKeyword('bool')) return this.parseTypedBoolean();
    if (this.matchKeyword('null')) return null;
    if (this.matchKeyword('true')) return true;
    if (this.matchKeyword('false')) return false;
    if (this.matchKeyword('object')) this.fail('暂不支持解析对象，请先在 PHP 中转为数组后再 dump');
    this.fail('无法识别的字符 “' + ch + '”');
  };

  GeneralDumpParser.prototype.parseQuotedString = function () {
    var quote = this.s.charAt(this.pos);
    this.pos++;
    var out = '';
    while (this.pos < this.len) {
      var ch = this.s.charAt(this.pos++);
      if (ch === quote) return out;
      if (ch !== '\\') {
        out += ch;
        continue;
      }
      if (this.pos >= this.len) {
        out += '\\';
        break;
      }
      var next = this.s.charAt(this.pos++);
      if (quote === "'") {
        out += (next === '\\' || next === "'") ? next : '\\' + next;
        continue;
      }
      var escapes = { n: '\n', r: '\r', t: '\t', v: '\v', f: '\f', '\\': '\\', '"': '"', "'": "'", '$': '$', '0': '\0' };
      if (Object.prototype.hasOwnProperty.call(escapes, next)) {
        out += escapes[next];
      } else if (next === 'x') {
        var hex = /^[0-9a-fA-F]{1,2}/.exec(this.s.slice(this.pos));
        if (hex) {
          out += String.fromCharCode(parseInt(hex[0], 16));
          this.pos += hex[0].length;
        } else {
          out += '\\x';
        }
      } else if (next === 'u' && this.s.charAt(this.pos) === '{') {
        var braced = /^\{([0-9a-fA-F]{1,6})\}/.exec(this.s.slice(this.pos));
        if (braced) {
          var cp = parseInt(braced[1], 16);
          if (cp > 0x10FFFF) this.fail('Unicode 码点超出范围');
          out += String.fromCodePoint(cp);
          this.pos += braced[0].length;
        } else {
          out += '\\u';
        }
      } else {
        out += '\\' + next;
      }
    }
    this.fail('字符串缺少结束引号');
  };

  GeneralDumpParser.prototype.parseBareNumber = function () {
    var match = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/.exec(this.s.slice(this.pos));
    if (!match) this.fail('数值格式不正确');
    this.pos += match[0].length;
    var value = Number(match[0]);
    if (!isFinite(value)) this.fail('数值超出可表示范围');
    return value;
  };

  GeneralDumpParser.prototype.parseArrayKeyword = function () {
    this.skipWs();
    var rest = this.s.slice(this.pos);
    var symfony = /^:\s*\d+\s*\[/.exec(rest);
    if (symfony) {
      this.pos += symfony[0].length;
      return entriesToValue(this.parseArrayEntries(']'));
    }
    var bracketed = /^\[\s*/.exec(rest);
    if (bracketed) {
      this.pos += bracketed[0].length;
      return entriesToValue(this.parseArrayEntries(']'));
    }
    if (this.s.charAt(this.pos) !== '(') {
      this.fail('array 后应为 “(” 或 “:N [”');
    }
    this.pos++;
    this.skipWs();
    rest = this.s.slice(this.pos);
    var braced = /^(\d+)\s*\)\s*\{/.exec(rest);
    if (braced) {
      this.pos += braced[0].length;
      return entriesToValue(this.parseArrayEntries('}'));
    }
    return entriesToValue(this.parseArrayEntries(')'));
  };

  GeneralDumpParser.prototype.extractKey = function (parsed) {
    if (Array.isArray(parsed) && parsed.length === 1 && (typeof parsed[0] === 'string' || typeof parsed[0] === 'number')) {
      return parsed[0];
    }
    if (typeof parsed === 'string' || typeof parsed === 'number') return parsed;
    this.fail('数组键只能是字符串或数字');
  };

  GeneralDumpParser.prototype.parseArrayEntries = function (close) {
    var entries = [];
    var nextAuto = 0;
    while (true) {
      this.skipWs();
      while (this.pos < this.len && (this.s.charAt(this.pos) === ',' || this.s.charAt(this.pos) === ';')) {
        this.pos++;
        this.skipWs();
      }
      if (this.pos >= this.len) this.fail('数组缺少结束符 “' + close + '”');
      if (this.s.charAt(this.pos) === close) {
        this.pos++;
        break;
      }
      if (this.matchKeyword('empty')) continue;

      var first = this.parseValue();
      this.skipWs();
      if (this.s.slice(this.pos, this.pos + 2) === '=>') {
        this.pos += 2;
        var key = this.extractKey(first);
        this.skipWs();
        var value = this.parseValue();
        entries.push({ key: key, value: value });
        if (typeof key === 'number' && Number.isInteger(key) && key >= nextAuto) nextAuto = key + 1;
      } else {
        entries.push({ key: nextAuto, value: first });
        nextAuto++;
      }
    }
    return entries;
  };

  GeneralDumpParser.prototype.parseTypedString = function () {
    this.skipWs();
    var ch = this.s.charAt(this.pos);
    if (ch === '(') {
      this.pos++;
      this.skipWs();
      var count = /^\d+/.exec(this.s.slice(this.pos));
      if (!count) this.fail('string(...) 中缺少长度数字');
      this.pos += count[0].length;
      this.skipWs();
      if (this.s.charAt(this.pos) !== ')') this.fail('string(...) 缺少右括号');
      this.pos++;
      this.skipWs();
      ch = this.s.charAt(this.pos);
    }
    if (ch !== "'" && ch !== '"') this.fail('string 后缺少字符串字面量');
    var value = this.parseQuotedString();
    this.skipWs();
    var trailingLength = /^\(\s*length\s*=\s*\d+\s*\)/i.exec(this.s.slice(this.pos));
    if (trailingLength) this.pos += trailingLength[0].length;
    return value;
  };

  GeneralDumpParser.prototype.parseTypedInteger = function () {
    this.skipWs();
    if (this.s.charAt(this.pos) === '(') {
      this.pos++;
      this.skipWs();
      var digits = /^[+-]?\d+/.exec(this.s.slice(this.pos));
      if (!digits) this.fail('int(...) 中缺少整数');
      this.pos += digits[0].length;
      this.skipWs();
      if (this.s.charAt(this.pos) !== ')') this.fail('int(...) 缺少右括号');
      this.pos++;
      return parseIntegerText(digits[0]);
    }
    var bare = /^[+-]?\d+/.exec(this.s.slice(this.pos));
    if (!bare) this.fail('int 后缺少整数');
    this.pos += bare[0].length;
    return parseIntegerText(bare[0]);
  };

  GeneralDumpParser.prototype.parseTypedFloat = function () {
    this.skipWs();
    if (this.s.charAt(this.pos) === '(') {
      this.pos++;
      this.skipWs();
      var inner = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/.exec(this.s.slice(this.pos));
      if (!inner) this.fail('float(...) 中缺少数值');
      this.pos += inner[0].length;
      this.skipWs();
      if (this.s.charAt(this.pos) !== ')') this.fail('float(...) 缺少右括号');
      this.pos++;
      var number = Number(inner[0]);
      if (!isFinite(number)) this.fail('浮点数超出可表示范围');
      return number;
    }
    var bare = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/.exec(this.s.slice(this.pos));
    if (!bare) this.fail('float 后缺少数值');
    this.pos += bare[0].length;
    var value = Number(bare[0]);
    if (!isFinite(value)) this.fail('浮点数超出可表示范围');
    return value;
  };

  GeneralDumpParser.prototype.parseTypedBoolean = function () {
    this.skipWs();
    var parenthesized = false;
    if (this.s.charAt(this.pos) === '(') {
      parenthesized = true;
      this.pos++;
      this.skipWs();
    }
    var match = /^(true|false)\b/i.exec(this.s.slice(this.pos));
    if (!match) this.fail('bool 后缺少 true / false');
    this.pos += match[0].length;
    this.skipWs();
    if (parenthesized) {
      if (this.s.charAt(this.pos) !== ')') this.fail('bool(...) 缺少右括号');
      this.pos++;
    }
    return match[1].toLowerCase() === 'true';
  };

  function normalizeDumpInput(input) {
    var text = String(input == null ? '' : input).replace(/^\uFEFF/, '').trim();
    if (!text) throw dumpError('内容为空，请先在 2 号文本框粘贴 ThinkPHP dump 结果');
    if (/<\/?(?:pre|span|div|br|ol|ul|li|code|table|p)\b/i.test(text)) {
      var stripped = '';
      if (typeof DOMParser !== 'undefined') {
        try {
          var doc = new DOMParser().parseFromString(text, 'text/html');
          stripped = (doc.body && doc.body.textContent) || '';
        } catch (error) {
          stripped = '';
        }
      }
      if (!stripped) {
        stripped = text
          .replace(/<br\s*\/?>/gi, '\n')
          .replace(/<\/(?:pre|div|p|li|tr|h[1-6])>/gi, '\n')
          .replace(/<[^>]*>/g, '');
        stripped = SL.decodeHtmlEntities(stripped);
      }
      text = stripped.replace(/\r\n?/g, '\n').trim();
      if (!text) throw dumpError('去除 HTML 标签后内容为空');
    }
    if (!/^(?:array\b|string\b|int\b|integer\b|float\b|double\b|bool\b|boolean\b|null\b|\[|\{)/i.test(text)) {
      var start = text.search(/(?:array|string|int|integer|float|double|bool|boolean|null)\b/i);
      if (start > 0 && start < 200) text = text.slice(start).trim();
    }
    return text;
  }

  function parseThinkPhp(input) {
    var text = normalizeDumpInput(input);
    if (/^array\s*\(\s*size\s*=\s*\d+\s*\)/i.test(text)) return parseXdebugDump(text);
    if (/^string\s+(['"])[\s\S]*\1\s*\(length=\d+\)\s*$/i.test(text)) return parseXdebugScalarToken(text);
    return new GeneralDumpParser(text).parse();
  }

  /* ------------------------------------------------------------------------
   * 各语言字面量序列化
   * ---------------------------------------------------------------------- */

  function assertPrimitive(value, kind) {
    if (value === null) return;
    if (kind === 'number' && !isFinite(value)) throw new Error('无法转换非有限数值（NaN / Infinity）');
  }

  function kindOf(value) {
    if (value === null) return 'null';
    if (Array.isArray(value)) return 'array';
    return typeof value;
  }

  function pyString(value) {
    return JSON.stringify(String(value));
  }

  function pythonValue(value, level) {
    var kind = kindOf(value);
    var pad = '    '.repeat(level);
    var inner = '    '.repeat(level + 1);
    if (kind === 'null') return 'None';
    if (kind === 'boolean') return value ? 'True' : 'False';
    if (kind === 'number') {
      assertPrimitive(value, 'number');
      return String(value);
    }
    if (kind === 'string') return pyString(value);
    if (kind === 'array') {
      if (!value.length) return '[]';
      return '[\n' + value.map(function (item) {
        return inner + pythonValue(item, level + 1);
      }).join(',\n') + '\n' + pad + ']';
    }
    if (kind === 'object') {
      var keys = Object.keys(value);
      if (!keys.length) return '{}';
      return '{\n' + keys.map(function (key) {
        return inner + pyString(key) + ': ' + pythonValue(value[key], level + 1);
      }).join(',\n') + '\n' + pad + '}';
    }
    throw new Error('无法转换为 Python 字面量：包含不支持的值类型');
  }

  function jsString(value) {
    return "'" + String(value)
      .replace(/\\/g, '\\\\')
      .replace(/'/g, "\\'")
      .replace(/\n/g, '\\n')
      .replace(/\r/g, '\\r')
      .replace(/\t/g, '\\t')
      .replace(/\u2028/g, '\\u2028')
      .replace(/\u2029/g, '\\u2029')
      .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, function (ch) {
        return '\\x' + ch.charCodeAt(0).toString(16).padStart(2, '0');
      }) + "'";
  }

  function jsKey(key) {
    return /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(key) ? key : jsString(key);
  }

  function javascriptValue(value, level) {
    var kind = kindOf(value);
    var pad = '  '.repeat(level);
    var inner = '  '.repeat(level + 1);
    if (kind === 'null') return 'null';
    if (kind === 'boolean') return value ? 'true' : 'false';
    if (kind === 'number') {
      assertPrimitive(value, 'number');
      return String(value);
    }
    if (kind === 'string') return jsString(value);
    if (kind === 'array') {
      if (!value.length) return '[]';
      return '[\n' + value.map(function (item) {
        return inner + javascriptValue(item, level + 1);
      }).join(',\n') + '\n' + pad + ']';
    }
    if (kind === 'object') {
      var keys = Object.keys(value);
      if (!keys.length) return '{}';
      return '{\n' + keys.map(function (key) {
        return inner + jsKey(key) + ': ' + javascriptValue(value[key], level + 1);
      }).join(',\n') + '\n' + pad + '}';
    }
    throw new Error('无法转换为 JavaScript 字面量：包含不支持的值类型');
  }

  function phpString(value) {
    return '"' + String(value)
      .replace(/\\/g, '\\\\')
      .replace(/"/g, '\\"')
      .replace(/\$/g, '\\$')
      .replace(/\n/g, '\\n')
      .replace(/\r/g, '\\r')
      .replace(/\t/g, '\\t')
      .replace(/\v/g, '\\v')
      .replace(/\f/g, '\\f')
      .replace(/[\u0000-\u001f\u007f]/g, function (ch) {
        return '\\x' + ch.charCodeAt(0).toString(16).padStart(2, '0');
      }) + '"';
  }

  function phpValue(value, level) {
    var kind = kindOf(value);
    var pad = '    '.repeat(level);
    var inner = '    '.repeat(level + 1);
    if (kind === 'null') return 'null';
    if (kind === 'boolean') return value ? 'true' : 'false';
    if (kind === 'number') {
      assertPrimitive(value, 'number');
      return String(value);
    }
    if (kind === 'string') return phpString(value);
    if (kind === 'array') {
      if (!value.length) return '[]';
      return '[\n' + value.map(function (item) {
        return inner + phpValue(item, level + 1);
      }).join(',\n') + '\n' + pad + ']';
    }
    if (kind === 'object') {
      var keys = Object.keys(value);
      if (!keys.length) return '[]';
      return '[\n' + keys.map(function (key) {
        return inner + phpString(key) + ' => ' + phpValue(value[key], level + 1);
      }).join(',\n') + '\n' + pad + ']';
    }
    throw new Error('无法转换为 PHP 数组：包含不支持的值类型');
  }

  function goString(value) {
    return JSON.stringify(String(value))
      .replace(/\u2028/g, '\\u2028')
      .replace(/\u2029/g, '\\u2029');
  }

  function goValue(value, level) {
    var kind = kindOf(value);
    var pad = '\t'.repeat(level);
    var inner = '\t'.repeat(level + 1);
    if (kind === 'null') return 'nil';
    if (kind === 'boolean') return value ? 'true' : 'false';
    if (kind === 'number') {
      assertPrimitive(value, 'number');
      return String(value);
    }
    if (kind === 'string') return goString(value);
    if (kind === 'array') {
      if (!value.length) return '[]interface{}{}';
      return '[]interface{}{\n' + value.map(function (item) {
        return inner + goValue(item, level + 1) + ',';
      }).join('\n') + '\n' + pad + '}';
    }
    if (kind === 'object') {
      var keys = Object.keys(value);
      if (!keys.length) return 'map[string]interface{}{}';
      return 'map[string]interface{}{\n' + keys.map(function (key) {
        return inner + goString(key) + ': ' + goValue(value[key], level + 1) + ',';
      }).join('\n') + '\n' + pad + '}';
    }
    throw new Error('无法转换为 Go 字面量：包含不支持的值类型');
  }

  /* ------------------------------------------------------------------------
   * 浏览器请求头 / 响应头 → JSON
   * 支持 HTTP/1.x 请求行、响应状态行、仅 Header、HTTP/2 伪 Header、折行与重复 Header。
   * ---------------------------------------------------------------------- */

  function parseHttpHeaders(text) {
    var raw = String(text == null ? '' : text).replace(/^\uFEFF/, '');
    var lines = raw.split(/\r\n|\n|\r/);
    var result = { headers: Object.create(null) };
    var seenContent = false;
    var seenHeader = false;
    var currentName = null;

    function appendHeader(name, value) {
      var existing = result.headers[name];
      if (existing === undefined) result.headers[name] = value;
      else if (Array.isArray(existing)) existing.push(value);
      else result.headers[name] = [existing, value];
    }

    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];
      if (line.trim() === '') continue;
      if (!seenContent) {
        seenContent = true;
        var first = line.trim();
        var responseMatch = /^(HTTP\/\d+(?:\.\d+)?)\s+(\d{3})(?:\s+(.*))?$/.exec(first);
        if (responseMatch) {
          result.httpVersion = responseMatch[1];
          result.statusCode = Number(responseMatch[2]);
          result.statusText = responseMatch[3] || '';
          continue;
        }
        var requestMatch = /^([!#$%&'*+\-.^_`|~0-9A-Za-z]+)\s+(\S+)\s+(HTTP\/\d+(?:\.\d+)?)$/.exec(first);
        if (requestMatch) {
          result.method = requestMatch[1];
          result.url = requestMatch[2];
          result.httpVersion = requestMatch[3];
          continue;
        }
      }
      if (/^[ \t]/.test(line)) {
        if (!currentName) throw new Error('HTTP Header 解析失败：第 ' + (i + 1) + ' 行是续行，但前面没有可续接的 Header');
        var existing = result.headers[currentName];
        var continuation = line.trim();
        if (Array.isArray(existing)) existing[existing.length - 1] += ' ' + continuation;
        else result.headers[currentName] = existing + ' ' + continuation;
        continue;
      }
      var trimmed = line.trim();
      var name;
      var value;
      var pseudo = /^(:[A-Za-z0-9-]+)\s*:\s*([\s\S]*)$/.exec(trimmed);
      if (pseudo) {
        name = pseudo[1];
        value = pseudo[2].trim();
      } else {
        var colon = trimmed.indexOf(':');
        if (colon <= 0) {
          throw new Error('HTTP Header 解析失败：第 ' + (i + 1) + ' 行无法识别为请求行、状态行或 Header “' + trimmed.slice(0, 60) + '”');
        }
        name = trimmed.slice(0, colon).trim();
        if (!/^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/.test(name)) {
          throw new Error('HTTP Header 解析失败：第 ' + (i + 1) + ' 行的 Header 名称无效 “' + name.slice(0, 60) + '”');
        }
        value = trimmed.slice(colon + 1).trim();
      }
      appendHeader(name, value);
      currentName = name;
      seenHeader = true;
    }

    if (!seenContent) throw new Error('请求 / 响应头为空：请粘贴 Chrome DevTools 中复制的请求头或响应头');
    if (!seenHeader) throw new Error('没有识别到任何 Header：请检查粘贴内容是否包含 “Header-Name: value”');
    var ordered = {};
    if (result.method) {
      ordered.method = result.method;
      ordered.url = result.url;
      ordered.httpVersion = result.httpVersion;
    } else if (result.statusCode !== undefined) {
      ordered.httpVersion = result.httpVersion;
      ordered.statusCode = result.statusCode;
      ordered.statusText = result.statusText;
    }
    ordered.headers = result.headers;
    return ordered;
  }

  SL.LangConvert = {
    parseThinkPhp: parseThinkPhp,
    parseHttpHeaders: parseHttpHeaders,
    toPython: function (value) { return pythonValue(value, 0); },
    toJavaScript: function (value) { return javascriptValue(value, 0); },
    toPhp: function (value) { return phpValue(value, 0); },
    toGo: function (value) { return goValue(value, 0); }
  };

  function add(id, label, hint, run) {
    SL.templates.add(C, { id: id, label: label, hint: hint, run: run });
  }

  add('thinkphp-to-json', 'ThinkPHP dump → JSON', '兼容 array (size=N) / var_dump / array:N', function (ctx) {
    var value = SL.LangConvert.parseThinkPhp(ctx.text);
    return { text: SL.toJsonText(value, 4), message: 'ThinkPHP dump 已解析并统一输出为 JSON（缩进 4）' };
  });

  add('headers-to-json', '请求 / 响应头 → JSON', '自动识别请求行 / 状态行 · 重复 Header 存为数组', function (ctx) {
    var parsed = SL.LangConvert.parseHttpHeaders(ctx.text);
    var names = Object.keys(parsed.headers);
    var headerCount = names.reduce(function (sum, name) {
      return sum + (Array.isArray(parsed.headers[name]) ? parsed.headers[name].length : 1);
    }, 0);
    var kind = parsed.method ? '请求头' : (parsed.statusCode !== undefined ? '响应头' : ' Header');
    return { text: SL.toJsonText(parsed, 2), message: '已将浏览器' + kind + '转换为 JSON（' + headerCount + ' 个 Header）' };
  });

  add('json-to-python', 'JSON → Python 字典 / 列表', 'None · True / False · 缩进 4', function (ctx) {
    return { text: SL.LangConvert.toPython(SL.parseJson(ctx.text)), message: '已输出 Python 字典 / 列表字面量' };
  });

  add('json-to-javascript', 'JSON → JavaScript 字面量', '单引号 · 合法键名省略引号', function (ctx) {
    return { text: SL.LangConvert.toJavaScript(SL.parseJson(ctx.text)), message: '已输出 JavaScript 对象 / 数组字面量' };
  });

  add('json-to-php', 'JSON → PHP 数组', '短数组语法 · => 映射', function (ctx) {
    return { text: SL.LangConvert.toPhp(SL.parseJson(ctx.text)), message: '已输出 PHP 数组字面量' };
  });

  add('json-to-go', 'JSON → Go 映射 / 切片', 'map[string]interface{} · []interface{}', function (ctx) {
    return { text: SL.LangConvert.toGo(SL.parseJson(ctx.text)), message: '已输出 Go 映射 / 切片字面量' };
  });
})(typeof window !== 'undefined' ? window : globalThis);
