/* 模板类别：快速搜索 / 替换 */
(function (global) {
  'use strict';

  var SL = global.SL;
  var C = 'quick';

  SL.templates.defineCategory({
    id: C,
    title: '快速搜索/替换',
    desc: 'AI 绘图提示词分隔符清理、种子号与数字 ID 筛选',
    icon: 'zap',
    defaultOpen: true
  });

  function add(id, label, hint, run) {
    SL.templates.add(C, { id: id, label: label, hint: hint, run: run });
  }

  add('ai-commas-to-lines', 'AI 提示词：逗号 → 换行', '\\, 和 , 都变为换行', function (ctx) {
    if (ctx.text.trim() === '') throw new Error('原始数据为空，没有可转换的提示词');
    var parts = ctx.text.replace(/\\,|,/g, '\n').split('\n').map(function (s) { return s.trim(); }).filter(Boolean);
    if (!parts.length) throw new Error('没有可拆分的提示词片段');
    return { text: parts.join('\n'), message: '已拆分为 ' + parts.length + ' 行 AI 提示词' };
  });

  add('ai-lines-to-commas', 'AI 提示词：换行 → 逗号', '字面 \\n 与真实换行 → ", "', function (ctx) {
    if (ctx.text.trim() === '') throw new Error('原始数据为空，没有可合并的提示词');
    var parts = ctx.text.replace(/\\n/g, '\n').split(/\r?\n/).map(function (s) { return s.trim(); }).filter(Boolean);
    if (!parts.length) throw new Error('没有可合并的提示词片段');
    return { text: parts.join(', '), message: '已合并 ' + parts.length + ' 条提示词为一行' };
  });

  add('extract-seed', '筛选种子号 Seed', 'Seed / 种子 后面的数字', function (ctx) {
    var text = ctx.text;
    if (text.trim() === '') throw new Error('原始数据为空，没有可筛选的种子号');
    var regex = /(?:\bseed|种子号?)\s*[_-]?\s*(?:(?:number|id|值)\s*)?[:=：]?\s*(\d+)/gi;
    var matches = [];
    var match;
    while ((match = regex.exec(text)) !== null) matches.push(match[1]);
    if (!matches.length) throw new Error('未找到种子号：请确认包含类似 “Seed: 1234567890” 或 “种子：123456” 的字段');
    return { text: matches.join('\n'), message: '筛选到 ' + matches.length + ' 个种子号（按出现顺序，每行一个）' };
  });

  add('extract-numeric-id', '筛选数字 ID', '连续 4 位及以上数字', function (ctx) {
    var text = ctx.text;
    if (text.trim() === '') throw new Error('原始数据为空，没有可筛选的数字 ID');
    var matches = text.match(/\d{4,}/g) || [];
    if (!matches.length) throw new Error('未找到数字 ID：没有连续 4 位及以上的数字');
    return { text: matches.join('\n'), message: '筛选到 ' + matches.length + ' 个数字 ID（按出现顺序，每行一个）' };
  });
})(typeof window !== 'undefined' ? window : globalThis);
