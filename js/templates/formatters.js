/* 模板类别：代码 / 数据格式化 */
(function (global) {
  'use strict';

  var SL = global.SL;
  var C = 'formatters';

  SL.templates.defineCategory({
    id: C,
    title: '代码 / 数据格式化',
    desc: 'JSON 缩进 / 压缩 / 键排序，以及 JavaScript、CSS、HTML、Markdown 格式化',
    icon: 'align',
    defaultOpen: false
  });

  function defineKey(object, key, value) {
    Object.defineProperty(object, String(key), {
      value: value,
      enumerable: true,
      writable: true,
      configurable: true
    });
  }

  function sortKeysDeep(value) {
    if (Array.isArray(value)) return value.map(sortKeysDeep);
    if (value && typeof value === 'object') {
      var out = Object.create(null);
      Object.keys(value).sort(function (a, b) {
        return a < b ? -1 : a > b ? 1 : 0;
      }).forEach(function (key) {
        defineKey(out, key, sortKeysDeep(value[key]));
      });
      return out;
    }
    return value;
  }

  function requireText(text) {
    if (String(text == null ? '' : text).trim() === '') throw new Error('原始数据为空，没有可格式化的内容');
  }

  SL.Formatters = {
    sortKeysDeep: sortKeysDeep
  };

  function add(id, label, hint, run) {
    SL.templates.add(C, { id: id, label: label, hint: hint, run: run });
  }

  add('json-format-4', 'JSON 格式化（缩进 4）', '一行 JSON → indent = 4', function (ctx) {
    requireText(ctx.text);
    var value = SL.parseJson(ctx.text);
    return { text: SL.toJsonText(value, 4), message: 'JSON 格式化完成（缩进 4）' };
  });

  add('json-format-2', 'JSON 格式化（缩进 2）', '一行 JSON → indent = 2', function (ctx) {
    requireText(ctx.text);
    var value = SL.parseJson(ctx.text);
    return { text: SL.toJsonText(value, 2), message: 'JSON 格式化完成（缩进 2）' };
  });

  add('json-minify', 'JSON 压缩为一行', '移除多余空白与换行', function (ctx) {
    requireText(ctx.text);
    var value = SL.parseJson(ctx.text);
    return { text: JSON.stringify(value), message: 'JSON 已压缩为一行（字符串内部的空白保持不变）' };
  });

  add('json-sort-keys', 'JSON 键排序（缩进 4）', '按键名递归升序排列', function (ctx) {
    requireText(ctx.text);
    var value = SL.parseJson(ctx.text);
    return { text: SL.toJsonText(sortKeysDeep(value), 4), message: 'JSON 键已递归排序（数组元素顺序保持不变）' };
  });

  add('js-format', 'JavaScript 格式化', 'Prettier · 2 空格 · 首次点击按需加载', async function (ctx) {
    requireText(ctx.text);
    var result = await SL.formatWithPrettier(ctx.text, 'babel');
    return { text: result.trimEnd(), message: 'JavaScript 格式化完成（Prettier）' };
  });

  add('css-format', 'CSS 格式化', 'Prettier · 2 空格 · 首次点击按需加载', async function (ctx) {
    requireText(ctx.text);
    var result = await SL.formatWithPrettier(ctx.text, 'css');
    return { text: result.trimEnd(), message: 'CSS 格式化完成（Prettier）' };
  });

  add('html-format', 'HTML 格式化', 'Prettier · 2 空格 · 首次点击按需加载', async function (ctx) {
    requireText(ctx.text);
    var result = await SL.formatWithPrettier(ctx.text, 'html');
    return { text: result.trimEnd(), message: 'HTML 格式化完成（Prettier）' };
  });

  add('markdown-format', 'Markdown 格式化', 'Prettier · 首次点击按需加载', async function (ctx) {
    requireText(ctx.text);
    var result = await SL.formatWithPrettier(ctx.text, 'markdown');
    return { text: result.trimEnd(), message: 'Markdown 格式化完成（Prettier）' };
  });
})(typeof window !== 'undefined' ? window : globalThis);
