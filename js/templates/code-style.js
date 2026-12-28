/* 模板类别：代码风格转换 */
(function (global) {
  'use strict';

  var SL = global.SL;
  var C = 'code-style';

  SL.templates.defineCategory({
    id: C,
    title: '代码风格转换',
    desc: '驼峰 / 下划线 / 短横线命名、Tab 与空格、左花括号位置',
    icon: 'wand',
    defaultOpen: false
  });

  function camelWordToSnake(word) {
    return word
      .replace(/([A-Z]+)([A-Z][a-z0-9])/g, '$1_$2')
      .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
      .toLowerCase();
  }

  function transformCamelTokens(text, separator) {
    return String(text == null ? '' : text).replace(/[A-Za-z][A-Za-z0-9]*(?:[_-][A-Za-z0-9]+)*/g, function (token) {
      return token.split(/[_-]+/).filter(Boolean).map(function (word) {
        return camelWordToSnake(word).replace(/_/g, separator);
      }).join(separator);
    });
  }

  function camelToSnake(text) {
    return transformCamelTokens(text, '_');
  }

  function camelToKebab(text) {
    return transformCamelTokens(text, '-');
  }

  function snakeToCamel(text) {
    return String(text == null ? '' : text).replace(/[A-Za-z0-9]+(?:[_-][A-Za-z0-9]+)*/g, function (token) {
      var parts = token.split(/[_-]+/).filter(Boolean);
      return parts.map(function (part, index) {
        var lower = part.toLowerCase();
        if (index === 0) return lower;
        return lower.charAt(0).toUpperCase() + lower.slice(1);
      }).join('');
    });
  }

  function snakeToPascal(text) {
    return String(text == null ? '' : text).replace(/[A-Za-z0-9]+(?:[_-][A-Za-z0-9]+)*/g, function (token) {
      return token.split(/[_-]+/).filter(Boolean).map(function (part) {
        var lower = part.toLowerCase();
        return lower.charAt(0).toUpperCase() + lower.slice(1);
      }).join('');
    });
  }

  function tabsToSpaces(text) {
    return String(text == null ? '' : text).replace(/\t/g, '    ');
  }

  function spacesToTabs(text) {
    return String(text == null ? '' : text).replace(/ {4}/g, '\t');
  }

  /**
   * 扫描出字符串、注释、模板字面量之外的 “{” 位置。
   * 对 JavaScript 常见正则字面量做了保守判断，避免把量词 {2} 当作代码块花括号。
   */
  function markCodeBraces(text) {
    var braces = new Set();
    var mode = 'code';
    var quote = '';
    var regexClass = false;
    var i = 0;
    var n = text.length;

    function regexCanStart(index) {
      var j = index - 1;
      while (j >= 0 && /\s/.test(text.charAt(j))) j--;
      if (j < 0) return true;
      var prev = text.charAt(j);
      if ('([{,;:!?&|+-*%^~<>=/'.indexOf(prev) !== -1) return true;
      if (/[A-Za-z0-9_$]/.test(prev)) {
        var k = j;
        while (k >= 0 && /[A-Za-z0-9_$]/.test(text.charAt(k))) k--;
        var word = text.slice(k + 1, j + 1);
        return ['return', 'case', 'throw', 'typeof', 'void', 'delete', 'in', 'of', 'instanceof', 'new', 'yield', 'await', 'else', 'do'].indexOf(word) !== -1;
      }
      return false;
    }

    while (i < n) {
      var ch = text.charAt(i);
      var next = text.charAt(i + 1);

      if (mode === 'code') {
        if (ch === "'" || ch === '"' || ch === '`') {
          mode = 'string';
          quote = ch;
          i++;
          continue;
        }
        if (ch === '/' && next === '/') {
          mode = 'line-comment';
          i += 2;
          continue;
        }
        if (ch === '/' && next === '*') {
          mode = 'block-comment';
          i += 2;
          continue;
        }
        if (ch === '/' && regexCanStart(i)) {
          mode = 'regex';
          regexClass = false;
          i++;
          continue;
        }
        if (ch === '{') braces.add(i);
        i++;
        continue;
      }

      if (mode === 'line-comment') {
        if (ch === '\n') mode = 'code';
        i++;
        continue;
      }

      if (mode === 'block-comment') {
        if (ch === '*' && next === '/') {
          mode = 'code';
          i += 2;
        } else {
          i++;
        }
        continue;
      }

      if (mode === 'regex') {
        if (ch === '\\') {
          i += 2;
          continue;
        }
        if (ch === '[') regexClass = true;
        else if (ch === ']') regexClass = false;
        else if (ch === '/' && !regexClass) {
          mode = 'code';
          i++;
          while (i < n && /[a-z]/i.test(text.charAt(i))) i++;
          continue;
        }
        if (ch === '\n') mode = 'code';
        i++;
        continue;
      }

      // string / template literal
      if (ch === '\\') {
        i += 2;
        continue;
      }
      if (ch === quote) mode = 'code';
      i++;
    }
    return braces;
  }

  /** K&R / 其他风格 → Allman：把有代码前缀的左花括号移到下一行。 */
  function bracesToNewLine(text) {
    var source = String(text == null ? '' : text).replace(/\r\n?/g, '\n');
    var braces = markCodeBraces(source);
    var lines = source.split('\n');
    var output = [];
    var offset = 0;
    lines.forEach(function (line) {
      var indent = (/^[ \t]*/.exec(line) || [''])[0];
      var current = '';
      for (var col = 0; col < line.length; col++) {
        var ch = line.charAt(col);
        if (ch === '{' && braces.has(offset + col) && current.trim() !== '') {
          output.push(current.replace(/[ \t]+$/, ''));
          current = indent + '{';
        } else {
          current += ch;
        }
      }
      output.push(current);
      offset += line.length + 1;
    });
    return output.join('\n');
  }

  /** Allman → K&R：若某行仅由缩进 + 左花括号（可带行尾 // 注释）组成，则并入上一行行尾。 */
  function bracesToLineEnd(text) {
    var source = String(text == null ? '' : text).replace(/\r\n?/g, '\n');
    var braces = markCodeBraces(source);
    var lines = source.split('\n');
    var output = [];
    var offset = 0;
    lines.forEach(function (line) {
      var match = /^([ \t]*)\{([\s\S]*)$/.exec(line);
      var canJoin = !!match &&
        braces.has(offset + match[1].length) &&
        output.length > 0 &&
        output[output.length - 1].trim() !== '' &&
        output[output.length - 1].indexOf('//') === -1 &&
        !output[output.length - 1].trimEnd().endsWith('\\') &&
        !output[output.length - 1].trimEnd().endsWith('{');
      if (canJoin) {
        output[output.length - 1] = output[output.length - 1].replace(/[ \t]+$/, '') + ' ' + line.trim();
      } else {
        output.push(line);
      }
      offset += line.length + 1;
    });
    return output.join('\n');
  }

  SL.CodeStyle = {
    camelToSnake: camelToSnake,
    camelToKebab: camelToKebab,
    snakeToCamel: snakeToCamel,
    snakeToPascal: snakeToPascal,
    tabsToSpaces: tabsToSpaces,
    spacesToTabs: spacesToTabs,
    bracesToNewLine: bracesToNewLine,
    bracesToLineEnd: bracesToLineEnd
  };

  function add(id, label, hint, transform, message) {
    SL.templates.add(C, {
      id: id,
      label: label,
      hint: hint,
      run: function (ctx) {
        return { text: transform(ctx.text), message: message };
      }
    });
  }

  add('camel-to-snake', '驼峰 → 下划线', 'userName / HTTPServer → user_name / http_server', camelToSnake, '已转换为下划线命名（snake_case）');
  add('snake-to-camel', '下划线 → 小驼峰', 'user_name → userName', snakeToCamel, '已转换为小驼峰命名（camelCase）');
  add('snake-to-pascal', '下划线 → 大驼峰', 'user_name → UserName', snakeToPascal, '已转换为大驼峰命名（PascalCase）');
  add('camel-to-kebab', '驼峰 → 短横线', 'userName → user-name', camelToKebab, '已转换为短横线命名（kebab-case）');
  add('tabs-to-spaces', 'Tab → 4 个空格', '每个制表符替换为 4 个空格', tabsToSpaces, '已把 Tab 替换为 4 个空格');
  add('spaces-to-tabs', '4 个空格 → Tab', '每 4 个连续空格替换为 1 个 Tab', spacesToTabs, '已把每 4 个连续空格替换为 Tab');
  add('braces-newline', '左花括号另起一行', 'K&R → Allman · 保护字符串 / 注释', bracesToNewLine, '已把行尾左花括号移到下一行（保护字符串与注释）');
  add('braces-same-line', '左花括号移到行尾', 'Allman → K&R', bracesToLineEnd, '已把独立成行的左花括号移到上一行行尾');
})(typeof window !== 'undefined' ? window : globalThis);
