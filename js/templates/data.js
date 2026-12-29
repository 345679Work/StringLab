/* 模板类别：数据处理（共用第 4 层分隔字符；集合运算使用 1 号辅助文本框） */
(function (global) {
  'use strict';

  var SL = global.SL;
  var C = 'data';

  SL.templates.defineCategory({
    id: C,
    title: '数据处理',
    desc: '求和、去重、排序、集合运算，以及删除空行 / 行尾空格',
    icon: 'database',
    defaultOpen: false
  });

  function tokensOf(ctx, text, which) {
    if (!ctx.delimiters || !ctx.delimiters.length) {
      throw new Error('尚未选择分隔符：请先在第 4 层“分隔字符”中至少勾选一项，再执行数据处理');
    }
    var tokens = SL.tokenizeText(text, ctx.delimiters);
    if (!tokens.length) {
      if (which === 'helper') throw new Error('辅助文本框没有可用数据项：请展开 1 号“辅助文本”并输入数据');
      throw new Error('原始数据为空或没有可用数据项：请检查 2 号文本框与所选分隔符');
    }
    return tokens;
  }

  function add(id, label, hint, run) {
    SL.templates.add(C, { id: id, label: label, hint: hint, run: run });
  }

  add('sum', '求和', '逐项精确相加 · 忽略非数字项', function (ctx) {
    var tokens = tokensOf(ctx, ctx.text, 'original');
    var result = SL.sumTokens(tokens);
    if (result.count === 0) {
      throw new Error('没有可求和的数值：按当前分隔符得到 ' + tokens.length + ' 项，但没有一项是完整数字');
    }
    var message = '共 ' + result.count + ' 个数字参与精确求和';
    if (result.ignored > 0) message += '，已忽略 ' + result.ignored + ' 个非数字项';
    return { text: result.value, message: message };
  });

  add('unique', '去重', '保持首次出现顺序', function (ctx) {
    var tokens = tokensOf(ctx, ctx.text, 'original');
    var result = SL.uniquePreserve(tokens);
    return { text: result.join('\n'), message: '去重完成：' + tokens.length + ' 项 → ' + result.length + ' 项（保留首次出现顺序）' };
  });

  add('sort-asc', '排序：升序', '自然排序（数字按大小，文本按拼音 / 字母）', function (ctx) {
    var tokens = tokensOf(ctx, ctx.text, 'original');
    var result = SL.sortTokens(tokens, 'asc');
    return { text: result.join('\n'), message: '已按自然顺序升序排列 ' + result.length + ' 项' };
  });

  add('sort-desc', '排序：降序', '自然排序（数字按大小，文本按拼音 / 字母）', function (ctx) {
    var tokens = tokensOf(ctx, ctx.text, 'original');
    var result = SL.sortTokens(tokens, 'desc');
    return { text: result.join('\n'), message: '已按自然顺序降序排列 ' + result.length + ' 项' };
  });

  add('intersection', '筛选交集（原始 ∩ 辅助）', '同时出现在原始与辅助中的数据项', function (ctx) {
    var a = tokensOf(ctx, ctx.text, 'original');
    var b = tokensOf(ctx, ctx.helper, 'helper');
    var setB = new Set(b);
    var result = SL.uniquePreserve(a.filter(function (item) { return setB.has(item); }));
    return { text: result.join('\n'), message: result.length ? '交集共 ' + result.length + ' 项（按原始数据顺序）' : '交集为空：原始数据与辅助文本没有相同项' };
  });

  add('union', '筛选举并集（原始 ∪ 辅助）', '合并两侧数据并去重', function (ctx) {
    var a = tokensOf(ctx, ctx.text, 'original');
    var b = ctx.helper.trim() === '' ? [] : (ctx.delimiters && ctx.delimiters.length ? SL.tokenizeText(ctx.helper, ctx.delimiters) : []);
    if ((!ctx.delimiters || !ctx.delimiters.length) && ctx.helper.trim() !== '') {
      throw new Error('尚未选择分隔符：请先在第 4 层“分隔字符”中至少勾选一项，再执行数据处理');
    }
    var result = SL.uniquePreserve(a.concat(b));
    var message = '并集共 ' + result.length + ' 项（原始数据在前，辅助文本在后，已去重）';
    if (!b.length) message = '辅助文本没有可用数据项，并集等于原始数据去重后的 ' + result.length + ' 项';
    return { text: result.join('\n'), message: message };
  });

  add('difference', '筛选差集（原始 − 辅助）', '在原始中但不在辅助中的数据项', function (ctx) {
    var a = tokensOf(ctx, ctx.text, 'original');
    var b = tokensOf(ctx, ctx.helper, 'helper');
    var setB = new Set(b);
    var result = SL.uniquePreserve(a.filter(function (item) { return !setB.has(item); }));
    return { text: result.join('\n'), message: result.length ? '差集共 ' + result.length + ' 项（保留原始中不在辅助里的项）' : '差集为空：原始数据的所有项都出现在辅助文本中' };
  });

  add('remove-empty-lines', '删除空行', '移除空行与只含空格 / 制表符的行', function (ctx) {
    var lines = ctx.text.split(/\r?\n/);
    var kept = lines.filter(function (line) { return line.trim() !== ''; });
    return { text: kept.join('\n'), message: '已删除 ' + (lines.length - kept.length) + ' 个空行（含只含空白的行）' };
  });

  add('trim-line-end-spaces', '删除行收尾空格', '移除每行末尾的空格与制表符，保留空行与换行', function (ctx) {
    var result = ctx.text.replace(/[ \t]+(?=\r?(?:\n|$))/g, '');
    return { text: result, message: '已移除每行末尾的空格与制表符' };
  });
})(typeof window !== 'undefined' ? window : globalThis);
