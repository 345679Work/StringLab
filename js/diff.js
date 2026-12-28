/* 差异算法：Myers 最短编辑脚本 + 行级对齐 + 字符级行内差异 + 差异表渲染 */
(function (global) {
  'use strict';

  var SL = global.SL = global.SL || {};

  function fallbackOps(a, b, equals) {
    var n = a.length;
    var m = b.length;
    var minLen = Math.min(n, m);
    var prefix = 0;
    while (prefix < minLen && equals(a[prefix], b[prefix])) prefix++;
    var suffix = 0;
    while (suffix < minLen - prefix && equals(a[n - 1 - suffix], b[m - 1 - suffix])) suffix++;
    var ops = [];
    var i;
    for (i = 0; i < prefix; i++) ops.push({ op: 'equal', aIndex: i, bIndex: i });
    for (i = prefix; i < n - suffix; i++) ops.push({ op: 'delete', aIndex: i });
    for (i = prefix; i < m - suffix; i++) ops.push({ op: 'insert', bIndex: i });
    for (i = 0; i < suffix; i++) ops.push({ op: 'equal', aIndex: n - suffix + i, bIndex: m - suffix + i });
    return ops;
  }

  /**
   * Myers O(ND) 差分。若超过 maxD 或内存预算则返回 null，由调用方退回前缀/后缀对齐。
   */
  function myersOps(a, b, equals, maxD) {
    var n = a.length;
    var m = b.length;
    if (n === 0) {
      var onlyInserts = [];
      for (var j = 0; j < m; j++) onlyInserts.push({ op: 'insert', bIndex: j });
      return onlyInserts;
    }
    if (m === 0) {
      var onlyDeletes = [];
      for (var i = 0; i < n; i++) onlyDeletes.push({ op: 'delete', aIndex: i });
      return onlyDeletes;
    }

    var max = n + m;
    // 预算按 Int32 元素个数估算，避免完全不同的长文本占用过多内存。
    var budgetInts = 10000000;
    var memoryLimit = Math.floor(budgetInts / (2 * max));
    var limit = Math.min(max, maxD || max, Math.max(1, memoryLimit));
    var offset = max;
    var v = new Int32Array(2 * max + 2);
    var trace = [];
    var found = -1;
    var d;
    var k;
    var x;
    var y;

    outer:
    for (d = 0; d <= limit; d++) {
      trace.push(v.slice());
      for (k = -d; k <= d; k += 2) {
        if (k === -d || (k !== d && v[offset + k - 1] < v[offset + k + 1])) {
          x = v[offset + k + 1];
        } else {
          x = v[offset + k - 1] + 1;
        }
        y = x - k;
        while (x < n && y < m && equals(a[x], b[y])) {
          x++;
          y++;
        }
        v[offset + k] = x;
        if (x >= n && y >= m) {
          found = d;
          break outer;
        }
      }
    }

    if (found < 0) return null;

    var ops = [];
    x = n;
    y = m;
    for (d = found; d > 0; d--) {
      var prevV = trace[d];
      k = x - y;
      var prevK;
      if (k === -d || (k !== d && prevV[offset + k - 1] < prevV[offset + k + 1])) {
        prevK = k + 1;
      } else {
        prevK = k - 1;
      }
      var prevX = prevV[offset + prevK];
      var prevY = prevX - prevK;
      while (x > prevX && y > prevY) {
        ops.push({ op: 'equal', aIndex: x - 1, bIndex: y - 1 });
        x--;
        y--;
      }
      if (x === prevX) {
        ops.push({ op: 'insert', bIndex: y - 1 });
        y--;
      } else {
        ops.push({ op: 'delete', aIndex: x - 1 });
        x--;
      }
    }
    while (x > 0 && y > 0) {
      ops.push({ op: 'equal', aIndex: x - 1, bIndex: y - 1 });
      x--;
      y--;
    }
    while (x > 0) {
      ops.push({ op: 'delete', aIndex: x - 1 });
      x--;
    }
    while (y > 0) {
      ops.push({ op: 'insert', bIndex: y - 1 });
      y--;
    }
    ops.reverse();
    return ops;
  }

  function diffSequences(a, b, equals, maxD) {
    var ops = myersOps(a, b, equals, maxD);
    return ops || fallbackOps(a, b, equals);
  }

  function pushSegment(list, type, text) {
    if (!text) return;
    var last = list[list.length - 1];
    if (last && last.type === type) {
      last.text += text;
    } else {
      list.push({ type: type, text: text });
    }
  }

  /**
   * 字符级行内差异。
   * 返回 { leftSegs, rightSegs, hasCommon }：
   *   leftSegs/rightSegs 的 type 为 same / del / add；
   *   hasCommon=false 表示整行完全不同（此时界面只做整行高亮，不再叠加字符级高亮）。
   */
  function diffInline(leftText, rightText) {
    var a = Array.from(String(leftText));
    var b = Array.from(String(rightText));
    var equals = function (x, y) { return x === y; };
    var ops = diffSequences(a, b, equals, 800);
    var leftSegs = [];
    var rightSegs = [];
    var hasCommon = false;
    ops.forEach(function (op) {
      if (op.op === 'equal') {
        var ch = a[op.aIndex];
        pushSegment(leftSegs, 'same', ch);
        pushSegment(rightSegs, 'same', ch);
        if (ch !== '') hasCommon = true;
      } else if (op.op === 'delete') {
        pushSegment(leftSegs, 'del', a[op.aIndex]);
      } else {
        pushSegment(rightSegs, 'add', b[op.bIndex]);
      }
    });
    return { leftSegs: leftSegs, rightSegs: rightSegs, hasCommon: hasCommon };
  }

  function splitLines(text) {
    var normalized = String(text == null ? '' : text).replace(/\r\n?/g, '\n');
    if (normalized === '') return [];
    return normalized.split('\n');
  }

  /**
   * 行级差异：先按行做 Myers 对齐，再将相邻的删除/新增行一一配对为“修改行”。
   * stats: { equal, modified, removed, added }
   */
  function diffLines(leftText, rightText) {
    var leftLines = splitLines(leftText);
    var rightLines = splitLines(rightText);
    var ops = diffSequences(leftLines, rightLines, function (x, y) { return x === y; }, 2000);
    var rows = [];
    var stats = { equal: 0, modified: 0, removed: 0, added: 0 };
    var leftNo = 0;
    var rightNo = 0;
    var index = 0;

    while (index < ops.length) {
      var op = ops[index];
      if (op.op === 'equal') {
        leftNo++;
        rightNo++;
        stats.equal++;
        rows.push({
          type: 'equal',
          left: { no: leftNo, text: leftLines[op.aIndex], mark: '' },
          right: { no: rightNo, text: rightLines[op.bIndex], mark: '' }
        });
        index++;
        continue;
      }

      var deletes = [];
      var inserts = [];
      while (index < ops.length && ops[index].op !== 'equal') {
        if (ops[index].op === 'delete') deletes.push(ops[index].aIndex);
        else inserts.push(ops[index].bIndex);
        index++;
      }

      var pairCount = Math.min(deletes.length, inserts.length);
      var p;
      for (p = 0; p < pairCount; p++) {
        var leftTextLine = leftLines[deletes[p]];
        var rightTextLine = rightLines[inserts[p]];
        leftNo++;
        rightNo++;
        stats.modified++;
        rows.push({
          type: 'modified',
          left: { no: leftNo, text: leftTextLine, mark: '~' },
          right: { no: rightNo, text: rightTextLine, mark: '~' },
          inline: diffInline(leftTextLine, rightTextLine)
        });
      }
      for (; p < deletes.length; p++) {
        leftNo++;
        stats.removed++;
        rows.push({
          type: 'removed',
          left: { no: leftNo, text: leftLines[deletes[p]], mark: '−' },
          right: null
        });
      }
      var q = pairCount;
      for (; q < inserts.length; q++) {
        rightNo++;
        stats.added++;
        rows.push({
          type: 'added',
          left: null,
          right: { no: rightNo, text: rightLines[inserts[q]], mark: '+' }
        });
      }
    }

    return { rows: rows, stats: stats };
  }

  function createLineNumber(cell, side) {
    var ln = document.createElement('div');
    ln.className = 'diff-ln ' + side;
    if (cell) {
      var mark = document.createElement('span');
      mark.className = 'diff-mark';
      mark.textContent = cell.mark || '';
      var number = document.createElement('span');
      number.textContent = String(cell.no);
      ln.appendChild(mark);
      ln.appendChild(number);
    }
    return ln;
  }

  function fillInline(code, segments) {
    (segments || []).forEach(function (segment) {
      if (segment.type === 'same') {
        code.appendChild(document.createTextNode(segment.text));
      } else {
        var span = document.createElement('span');
        span.className = segment.type === 'del' ? 'seg-del' : 'seg-add';
        span.textContent = segment.text;
        code.appendChild(span);
      }
    });
  }

  function createEmptyState() {
    var wrap = document.createElement('div');
    wrap.className = 'diff-empty-state';
    wrap.innerHTML = SL.icon('check') + '<strong>两侧内容完全一致</strong><p>1 号辅助文本与 2 号原始数据逐行比较后没有发现差异。修改任一侧内容后再次点击“高亮对比差异”即可重新比较。</p>';
    return wrap;
  }

  /**
   * 生成可插入对话框的差异表 DOM。
   * 返回 { element, stats, identical }
   */
  function buildDiffTable(leftText, rightText) {
    var result = diffLines(leftText, rightText);
    var identical = result.stats.modified + result.stats.removed + result.stats.added === 0;
    if (identical) {
      return { element: createEmptyState(), stats: result.stats, identical: true };
    }

    var table = document.createElement('div');
    table.className = 'diff-table';

    var head = document.createElement('div');
    head.className = 'diff-col-head';
    var leftHead = document.createElement('div');
    leftHead.innerHTML = '<span class="col-tag">LEFT</span>1 号 · 辅助文本';
    var rightHead = document.createElement('div');
    rightHead.innerHTML = '<span class="col-tag">RIGHT</span>2 号 · 原始数据';
    head.appendChild(leftHead);
    head.appendChild(rightHead);
    table.appendChild(head);

    result.rows.forEach(function (row) {
      var rowEl = document.createElement('div');
      rowEl.className = 'diff-row type-' + row.type;

      rowEl.appendChild(createLineNumber(row.left, 'left'));
      var leftCode = document.createElement('div');
      leftCode.className = 'diff-code left' + (row.left ? '' : ' empty');
      if (row.left) {
        if (row.type === 'modified' && row.inline && row.inline.hasCommon) {
          fillInline(leftCode, row.inline.leftSegs);
        } else {
          leftCode.textContent = row.left.text;
        }
      }
      rowEl.appendChild(leftCode);

      rowEl.appendChild(createLineNumber(row.right, 'right'));
      var rightCode = document.createElement('div');
      rightCode.className = 'diff-code right' + (row.right ? '' : ' empty');
      if (row.right) {
        if (row.type === 'modified' && row.inline && row.inline.hasCommon) {
          fillInline(rightCode, row.inline.rightSegs);
        } else {
          rightCode.textContent = row.right.text;
        }
      }
      rowEl.appendChild(rightCode);

      table.appendChild(rowEl);
    });

    return { element: table, stats: result.stats, identical: false };
  }

  SL.diffSequences = diffSequences;
  SL.diffInline = diffInline;
  SL.diffLines = diffLines;
  SL.buildDiffTable = buildDiffTable;
})(typeof window !== 'undefined' ? window : globalThis);
