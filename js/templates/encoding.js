/* 模板类别：编码转换 */
(function (global) {
  'use strict';

  var SL = global.SL;
  var C = 'encoding';

  SL.templates.defineCategory({
    id: C,
    title: '编码转换',
    desc: 'URL · Base64 · 十六进制 · Unicode · HTML 实体',
    icon: 'code',
    defaultOpen: true
  });

  function add(id, label, hint, run) {
    SL.templates.add(C, { id: id, label: label, hint: hint, run: run });
  }

  add('url-encode', 'URL 编码', 'encodeURIComponent', function (ctx) {
    var text = ctx.text;
    try {
      return { text: encodeURIComponent(text), message: 'URL 编码完成' };
    } catch (error) {
      throw new Error('URL 编码失败：文本包含无法编码的孤立代理字符');
    }
  });

  add('url-decode', 'URL 解码', 'decodeURIComponent', function (ctx) {
    try {
      return { text: decodeURIComponent(ctx.text), message: 'URL 解码完成' };
    } catch (error) {
      throw new Error('URL 解码失败：包含无效的百分号编码');
    }
  });

  add('base64-encode', 'Base64 编码', 'UTF-8 字节 → Base64', function (ctx) {
    return { text: SL.encodeBase64Utf8(ctx.text), message: 'Base64 编码完成（UTF-8）' };
  });

  add('base64-decode', 'Base64 解码', 'Base64 → UTF-8 文本', function (ctx) {
    return { text: SL.decodeBase64Utf8(ctx.text), message: 'Base64 解码完成（UTF-8）' };
  });

  add('base64url-encode', 'Base64URL 编码', 'URL 安全 · 省略 =', function (ctx) {
    return { text: SL.encodeBase64Url(ctx.text), message: 'Base64URL 编码完成' };
  });

  add('base64url-decode', 'Base64URL 解码', '还原为 UTF-8 文本', function (ctx) {
    return { text: SL.decodeBase64Url(ctx.text), message: 'Base64URL 解码完成' };
  });

  add('hex-encode', 'UTF-8 编码（Hex）', 'UTF-8 字节 → 连续十六进制', function (ctx) {
    return { text: SL.encodeUtf8Hex(ctx.text), message: 'UTF-8 十六进制编码完成' };
  });

  add('hex-decode', 'UTF-8 解码（Hex）', '连续十六进制 → UTF-8 文本', function (ctx) {
    return { text: SL.decodeUtf8Hex(ctx.text), message: 'UTF-8 十六进制解码完成' };
  });

  add('unicode-encode', 'Unicode 转义', '非 ASCII → \\uXXXX', function (ctx) {
    return { text: SL.encodeUnicodeEscapes(ctx.text), message: 'Unicode 转义完成（反斜杠自身也会转义）' };
  });

  add('unicode-decode', 'Unicode 还原', '\\uXXXX / \\u{…} → 字符', function (ctx) {
    return { text: SL.decodeUnicodeEscapes(ctx.text), message: 'Unicode 转义还原完成' };
  });

  add('html-encode', 'HTML 实体编码', '特殊字符与中文 → 实体', function (ctx) {
    return { text: SL.encodeHtmlEntities(ctx.text), message: 'HTML 实体编码完成' };
  });

  add('html-decode', 'HTML 实体解码', '命名实体 / 数字实体 → 字符', function (ctx) {
    return { text: SL.decodeHtmlEntities(ctx.text), message: 'HTML 实体解码完成' };
  });
})(typeof window !== 'undefined' ? window : globalThis);
