/* 搜索 / 替换控制器：类似 VS Code 的查找体验，仅作用于 2 号“原始数据”文本框 */
(function (global) {
  'use strict';

  var SL = global.SL = global.SL || {};
  var MAX_MATCHES = 20000;
  var MAX_HIGHLIGHT_TEXT = 1500000;

  function advanceAfterEmpty(text, index, regex) {
    if (index >= text.length) return null;
    var cp = text.codePointAt(index);
    regex.lastIndex = index + (cp > 0xffff ? 2 : 1);
    return regex.lastIndex;
  }

  function expandReplacement(match, template, fullText) {
    var matched = match[0];
    var start = match.index;
    var end = start + matched.length;
    var groupCount = match.length - 1;
    return String(template).replace(/\$(\$|&|`|'|<([^>]*)>|\d{1,2})/g, function (token, spec, name) {
      if (spec === '$') return '$';
      if (spec === '&') return matched;
      if (spec === '`') return fullText.slice(0, start);
      if (spec === "'") return fullText.slice(end);
      if (spec.charAt(0) === '<') {
        if (!match.groups) return token;
        var named = match.groups[name];
        return named === undefined ? '' : named;
      }
      var first = Number(spec);
      if (spec.length === 2) {
        if (first >= 1 && first <= groupCount) return match[first] === undefined ? '' : match[first];
        var one = Number(spec.charAt(0));
        if (one >= 1 && one <= groupCount) {
          return (match[one] === undefined ? '' : match[one]) + spec.charAt(1);
        }
        return token;
      }
      return first >= 1 && first <= groupCount ? (match[first] === undefined ? '' : match[first]) : token;
    });
  }

  SL.expandReplacement = expandReplacement;

  SL.SearchController = class SearchController {
    constructor(options) {
      this.textarea = options.textarea;
      this.highlightLayer = options.highlightLayer;
      this.searchInput = options.searchInput;
      this.replaceInput = options.replaceInput;
      this.caseToggle = options.caseToggle;
      this.regexToggle = options.regexToggle;
      this.prevBtn = options.prevBtn;
      this.nextBtn = options.nextBtn;
      this.replaceOneBtn = options.replaceOneBtn;
      this.replaceAllBtn = options.replaceAllBtn;
      this.countEl = options.countEl;
      this.messageEl = options.messageEl;
      this.onApplyText = options.onApplyText;
      this.toast = options.toast || SL.toast;

      this.caseSensitive = false;
      this.regexMode = false;
      this.matches = [];
      this.currentIndex = -1;
      this.marks = [];
      this.currentMark = null;
      this.error = null;
      this.truncated = false;
      this.highlightSkipped = false;
      this.lastQuery = '';
      this._boundInput = this.handleSourceInput.bind(this);
      this._boundScroll = this.syncScroll.bind(this);
      this._boundGeometry = this.syncGeometry.bind(this);

      this.bindEvents();
      this.installGeometryObservers();
      this.syncGeometry();
    }

    bindEvents() {
      var self = this;
      this.searchInput.addEventListener('input', function () {
        self.refresh({ reveal: true });
      });
      this.searchInput.addEventListener('keydown', function (event) {
        if (event.key === 'Enter') {
          event.preventDefault();
          self.navigate(event.shiftKey ? -1 : 1);
        } else if (event.key === 'Escape' && self.searchInput.value !== '') {
          event.preventDefault();
          self.searchInput.value = '';
          self.refresh({ reveal: true });
        }
      });
      this.replaceInput.addEventListener('keydown', function (event) {
        if (event.key === 'Enter' && !event.isComposing) {
          event.preventDefault();
          if (event.ctrlKey || event.metaKey) self.replaceAll();
          else self.replaceOne();
        }
      });
      this.caseToggle.addEventListener('click', function () {
        self.caseSensitive = !self.caseSensitive;
        self.caseToggle.setAttribute('aria-pressed', String(self.caseSensitive));
        self.refresh({ reveal: true });
      });
      this.regexToggle.addEventListener('click', function () {
        self.regexMode = !self.regexMode;
        self.regexToggle.setAttribute('aria-pressed', String(self.regexMode));
        self.refresh({ reveal: true });
      });
      this.prevBtn.addEventListener('click', function () { self.navigate(-1); });
      this.nextBtn.addEventListener('click', function () { self.navigate(1); });
      this.replaceOneBtn.addEventListener('click', function () { self.replaceOne(); });
      this.replaceAllBtn.addEventListener('click', function () { self.replaceAll(); });
      this.textarea.addEventListener('input', this._boundInput);
      this.textarea.addEventListener('scroll', this._boundScroll, { passive: true });
    }

    installGeometryObservers() {
      var self = this;
      if (typeof ResizeObserver !== 'undefined') {
        this.resizeObserver = new ResizeObserver(function () { self.syncGeometry(); });
        this.resizeObserver.observe(this.textarea);
      }
      window.addEventListener('resize', this._boundGeometry);
      if (document.fonts && document.fonts.ready && typeof document.fonts.ready.then === 'function') {
        document.fonts.ready.then(function () { self.syncGeometry(); });
      }
    }

    handleSourceInput() {
      if (this.compositionActive) return;
      this.refresh({ anchor: this.textarea.selectionEnd, reveal: true });
    }

    /** 供外部程序化修改原始文本（互换、撤销/重做、粘贴等）后调用。 */
    sourceChanged(options) {
      var opts = options || {};
      var anchor = typeof opts.anchor === 'number' ? opts.anchor : this.textarea.selectionEnd;
      this.refresh({ anchor: anchor, reveal: opts.reveal !== false });
    }

    buildRegex(globalFlag) {
      var pattern = this.regexMode ? this.searchInput.value : SL.escapeRegExp(this.searchInput.value);
      var flags = (globalFlag === false ? '' : 'g') + (this.caseSensitive ? '' : 'i') + 'm' + 'u';
      return new RegExp(pattern, flags);
    }

    collectMatches(regex, text) {
      var matches = [];
      var truncated = false;
      var match;
      regex.lastIndex = 0;
      while (true) {
        if (matches.length >= MAX_MATCHES) {
          if (regex.exec(text)) truncated = true;
          break;
        }
        match = regex.exec(text);
        if (!match) break;
        var start = match.index;
        var end = start + match[0].length;
        matches.push({ start: start, end: end });
        if (match[0].length === 0) {
          if (advanceAfterEmpty(text, start, regex) === null) break;
        }
      }
      return { matches: matches, truncated: truncated };
    }

    /**
     * 重新计算匹配并刷新高亮。
     * options.anchor 给出时，当前项取“起点不早于 anchor 的第一项”，否则从第 1 项开始。
     */
    refresh(options) {
      var opts = options || {};
      var text = this.textarea.value;
      var query = this.searchInput.value;
      var previousCount = this.matches.length;
      this.error = null;
      this.truncated = false;
      this.highlightSkipped = false;
      this.matches = [];
      this.currentIndex = -1;
      this.marks = [];
      this.currentMark = null;

      if (query !== '') {
        try {
          var regex = this.buildRegex(true);
          var result = this.collectMatches(regex, text);
          this.matches = result.matches;
          this.truncated = result.truncated;
          if (this.matches.length) {
            if (typeof opts.anchor === 'number') {
              var anchor = opts.anchor;
              var found = -1;
              for (var i = 0; i < this.matches.length; i++) {
                if (this.matches[i].start >= anchor) { found = i; break; }
              }
              this.currentIndex = found >= 0 ? found : 0;
            } else {
              this.currentIndex = 0;
            }
          }
        } catch (error) {
          this.error = error;
        }
      } else {
        this.currentIndex = -1;
      }
      this.lastQuery = query;
      this.lastCount = previousCount;
      this.renderHighlights();
      this.updateUI();
      if (opts.reveal !== false) this.revealCurrent();
      this.syncScroll();
      return this.state();
    }

    state() {
      return {
        matches: this.matches,
        currentIndex: this.currentIndex,
        total: this.matches.length,
        truncated: this.truncated,
        error: this.error,
        query: this.lastQuery
      };
    }

    renderHighlights() {
      var layer = this.highlightLayer;
      var text = this.textarea.value;
      layer.textContent = '';
      if (!this.matches.length) {
        this.marks = [];
        this.currentMark = null;
        return;
      }
      if (text.length > MAX_HIGHLIGHT_TEXT) {
        this.highlightSkipped = true;
        this.marks = [];
        this.currentMark = null;
        return;
      }

      var fragment = document.createDocumentFragment();
      var cursor = 0;
      for (var i = 0; i < this.matches.length; i++) {
        var match = this.matches[i];
        if (match.start > cursor) fragment.appendChild(document.createTextNode(text.slice(cursor, match.start)));
        var mark = document.createElement('mark');
        mark.className = 'search-mark';
        if (match.start === match.end) mark.classList.add('is-empty');
        if (i === this.currentIndex) mark.classList.add('is-current');
        mark.textContent = text.slice(match.start, match.end) || '\u200b';
        mark.dataset.matchIndex = String(i);
        fragment.appendChild(mark);
        cursor = match.end;
      }
      if (cursor < text.length) fragment.appendChild(document.createTextNode(text.slice(cursor)));
      var lastMatch = this.matches[this.matches.length - 1];
      if (text.endsWith('\n') && !(lastMatch && lastMatch.end === text.length)) {
        fragment.appendChild(document.createTextNode('\n\u200b'));
      }
      layer.appendChild(fragment);
      this.marks = Array.prototype.slice.call(layer.querySelectorAll('.search-mark'));
      this.currentMark = this.currentIndex >= 0 ? this.marks[this.currentIndex] || null : null;
    }

    updateCurrentMark(previousIndex) {
      if (previousIndex >= 0 && this.marks[previousIndex]) this.marks[previousIndex].classList.remove('is-current');
      this.currentMark = this.currentIndex >= 0 ? this.marks[this.currentIndex] || null : null;
      if (this.currentMark) this.currentMark.classList.add('is-current');
      this.syncScroll();
    }

    updateUI() {
      var hasMatches = this.matches.length > 0;
      var busy = !!this.error;
      this.prevBtn.disabled = !hasMatches;
      this.nextBtn.disabled = !hasMatches;
      this.replaceOneBtn.disabled = !hasMatches || busy;
      this.replaceAllBtn.disabled = !hasMatches || busy;
      this.countEl.classList.toggle('is-zero', !hasMatches);
      this.countEl.classList.toggle('is-error', busy);
      this.countEl.title = '';
      this.messageEl.classList.remove('is-error', 'is-success');

      if (this.error) {
        this.countEl.textContent = '正则错误';
        this.messageEl.classList.add('is-error');
        this.messageEl.textContent = '正则表达式无效：' + (this.error.message || String(this.error));
        return;
      }
      if (this.searchInput.value === '') {
        this.countEl.textContent = '第 0 / 0 项';
        this.messageEl.textContent = '输入关键词开始搜索；按 Enter 跳到下一项，Shift + Enter 跳到上一项。';
        return;
      }
      if (!hasMatches) {
        this.countEl.textContent = '第 0 / 0 项';
        this.messageEl.textContent = this.regexMode ? '没有匹配项（当前为正则模式，区分大小写：' + (this.caseSensitive ? '开' : '关') + '）。' : '没有匹配项。';
        return;
      }

      var totalLabel = this.truncated ? this.matches.length + '+' : String(this.matches.length);
      this.countEl.textContent = '第 ' + (this.currentIndex + 1) + ' / ' + totalLabel + ' 项';
      this.countEl.title = this.truncated ? '匹配项超过 ' + MAX_MATCHES + ' 个，仅列出前 ' + MAX_MATCHES + ' 个' : '';
      var match = this.matches[this.currentIndex];
      var caret = SL.getCaretInfo(this.textarea.value, match.start);
      var detail = '当前位于第 ' + caret.line + ' 行第 ' + caret.column + ' 列。';
      if (this.truncated) {
        detail = '匹配项超过 ' + MAX_MATCHES + ' 个，仅列出前 ' + MAX_MATCHES + ' 个，请缩短关键词；' + detail;
      } else {
        detail = '共找到 ' + SL.num(this.matches.length) + ' 个匹配项；' + detail;
      }
      if (this.highlightSkipped) {
        detail = '文本超过 150 万字符，已暂停高亮以保持流畅；' + detail;
      }
      this.messageEl.textContent = detail + ' Enter 下一项 · Shift + Enter 上一项。';
    }

    navigate(delta) {
      if (!this.matches.length) return;
      var count = this.matches.length;
      var previous = this.currentIndex;
      var nextIndex = (this.currentIndex + delta) % count;
      if (nextIndex < 0) nextIndex += count;
      this.currentIndex = nextIndex;
      this.updateCurrentMark(previous);
      this.updateUI();
      this.revealCurrent();
    }

    revealCurrent() {
      if (this.currentIndex < 0 || !this.textarea) return;
      var ta = this.textarea;
      try {
        var computed = window.getComputedStyle(ta);
        var lineHeight = parseFloat(computed.lineHeight);
        if (!isFinite(lineHeight) || lineHeight <= 0) lineHeight = 21;
        var mark = this.marks[this.currentIndex];
        if (mark) {
          var markRect = mark.getBoundingClientRect();
          var layerRect = this.highlightLayer.getBoundingClientRect();
          var top = markRect.top - layerRect.top + this.highlightLayer.scrollTop;
          var bottom = markRect.bottom - layerRect.top + this.highlightLayer.scrollTop;
          var viewTop = ta.scrollTop;
          var viewBottom = viewTop + ta.clientHeight;
          if (top < viewTop + 4) {
            ta.scrollTop = Math.max(0, top - lineHeight * 0.75);
          } else if (bottom > viewBottom - 4) {
            ta.scrollTop = Math.max(0, bottom - ta.clientHeight + lineHeight * 1.2);
          }
        } else {
          var info = SL.getCaretInfo(ta.value, this.matches[this.currentIndex].start);
          var approxTop = (info.line - 1) * lineHeight;
          if (approxTop < ta.scrollTop) ta.scrollTop = Math.max(0, approxTop - lineHeight);
          else if (approxTop + lineHeight > ta.scrollTop + ta.clientHeight) {
            ta.scrollTop = Math.max(0, approxTop - ta.clientHeight + lineHeight * 2.2);
          }
        }
        this.syncScroll();
      } catch (error) {
        // 布局尚未完成时忽略滚动定位，不影响搜索功能。
      }
    }

    syncScroll() {
      if (!this.highlightLayer || !this.textarea) return;
      this.highlightLayer.scrollTop = this.textarea.scrollTop;
      this.highlightLayer.scrollLeft = this.textarea.scrollLeft;
    }

    syncGeometry() {
      if (!this.highlightLayer || !this.textarea) return;
      var ta = this.textarea;
      var layer = this.highlightLayer;
      layer.style.left = ta.clientLeft + 'px';
      layer.style.top = ta.clientTop + 'px';
      layer.style.width = ta.clientWidth + 'px';
      layer.style.height = ta.clientHeight + 'px';
      this.syncScroll();
    }

    replacementForCurrent(text, current) {
      if (!this.regexMode) return this.replaceInput.value;
      var regex = this.buildRegex(true);
      regex.lastIndex = current.start;
      var match = regex.exec(text);
      if (!match || match.index !== current.start || match[0].length !== current.end - current.start) {
        throw new Error('当前匹配项已变化，正在重新搜索，请重试');
      }
      return expandReplacement(match, this.replaceInput.value, text);
    }

    replaceOne() {
      if (!this.matches.length || this.currentIndex < 0) return;
      var text = this.textarea.value;
      var current = this.matches[this.currentIndex];
      var replacement;
      try {
        replacement = this.replacementForCurrent(text, current);
      } catch (error) {
        this.toast(error.message || String(error), 'error');
        this.refresh({ anchor: current.start, reveal: true });
        return;
      }
      var newText = text.slice(0, current.start) + replacement + text.slice(current.end);
      var caret = current.start + replacement.length;
      this.onApplyText(newText, { caret: caret, source: 'replace-one' });
      this.refresh({ anchor: caret, reveal: true });
      this.toast('已替换当前匹配项', 'success', { duration: 1800 });
    }

    replaceAll() {
      if (!this.matches.length) return;
      var text = this.textarea.value;
      var regex;
      try {
        regex = this.buildRegex(true);
      } catch (error) {
        this.toast('正则表达式无效：' + (error.message || String(error)), 'error');
        this.refresh({ reveal: true });
        return;
      }
      var replacement = this.replaceInput.value;
      var count = 0;
      var newText;
      if (this.regexMode) {
        var counterRegex = this.buildRegex(true);
        var m;
        while ((m = counterRegex.exec(text)) !== null) {
          count++;
          if (m[0].length === 0) {
            if (advanceAfterEmpty(text, m.index, counterRegex) === null) break;
          }
        }
        newText = text.replace(regex, replacement);
      } else {
        newText = text.replace(regex, function () {
          count++;
          return replacement;
        });
      }
      if (count === 0) {
        this.refresh({ reveal: true });
        this.toast('没有可替换的匹配项', 'info');
        return;
      }
      this.onApplyText(newText, { caret: 0, source: 'replace-all' });
      this.refresh({ anchor: 0, reveal: true });
      this.toast('已全部替换 ' + SL.num(count) + ' 处', 'success');
    }
  };

  SL.SearchController.MAX_MATCHES = MAX_MATCHES;
})(typeof window !== 'undefined' ? window : globalThis);
