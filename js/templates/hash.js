/* 模板类别：哈希 / 摘要（UTF-8，小写十六进制，本地同步计算） */
(function (global) {
  'use strict';

  var SL = global.SL;
  var C = 'hash';

  SL.templates.defineCategory({
    id: C,
    title: '哈希 / 摘要',
    desc: 'MD5、SHA-1、SHA-256、SHA-384、SHA-512 摘要',
    icon: 'hash',
    defaultOpen: false
  });

  function add(id, label, hint, method, labelForMessage) {
    SL.templates.add(C, {
      id: id,
      label: label,
      hint: hint,
      run: function (ctx) {
        var digest = SL.Hash[method](ctx.text);
        return { text: digest, message: '已计算 ' + labelForMessage + ' 摘要（' + digest.length + ' 位小写十六进制）' };
      }
    });
  }

  add('md5', 'MD5', '128 位 · 32 位十六进制', 'md5', 'MD5');
  add('sha1', 'SHA-1', '160 位 · 40 位十六进制', 'sha1', 'SHA-1');
  add('sha256', 'SHA-256', '256 位 · 64 位十六进制', 'sha256', 'SHA-256');
  add('sha384', 'SHA-384', '384 位 · 96 位十六进制', 'sha384', 'SHA-384');
  add('sha512', 'SHA-512', '512 位 · 128 位十六进制', 'sha512', 'SHA-512');
})(typeof window !== 'undefined' ? window : globalThis);
