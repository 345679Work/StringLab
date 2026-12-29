/* StringLab 界面装配：主题配色、模板面板、分隔符、文本工作区、历史、差异弹窗与图片区 */
(function (global) {
  'use strict';

  var SL = global.SL;
  var STORAGE_KEY = 'stringlab:prefs';
  var HEX_RE = /^#[0-9a-f]{6}$/i;

  var COLOR_KEYS = ['accent', 'match', 'current', 'diffAdd', 'diffDel'];
  var COLOR_STYLES = {
    light: [
      {
        id: 'paper', name: '暖纸', isDefault: true,
        preview: ['#f1ede4', '#fffdf8', '#0f766e', '#182330'],
        colors: { accent: '#0f766e', match: '#eab308', current: '#f97316', diffAdd: '#059669', diffDel: '#ef4444' }
      },
      {
        id: 'mist', name: '雾蓝',
        preview: ['#e8f0f8', '#f7fbff', '#2563eb', '#152840'],
        colors: { accent: '#2563eb', match: '#d97706', current: '#ea580c', diffAdd: '#059669', diffDel: '#dc2626' }
      },
      {
        id: 'mint', name: '薄荷',
        preview: ['#e7f3ec', '#f6fffa', '#0f766e', '#122d21'],
        colors: { accent: '#0f766e', match: '#ca8a04', current: '#ea580c', diffAdd: '#047857', diffDel: '#dc2626' }
      },
      {
        id: 'blush', name: '樱粉',
        preview: ['#f8ebf0', '#fff9fb', '#be185d', '#341b28'],
        colors: { accent: '#be185d', match: '#ca8a04', current: '#ea580c', diffAdd: '#059669', diffDel: '#be123c' }
      }
    ],
    dark: [
      {
        id: 'midnight', name: '蓝黑', isDefault: true,
        preview: ['#070c12', '#0f1823', '#2dd4bf', '#e9f1f8'],
        colors: { accent: '#2dd4bf', match: '#facc15', current: '#fb923c', diffAdd: '#34d399', diffDel: '#fb7185' }
      },
      {
        id: 'graphite', name: '石墨',
        preview: ['#0c0e10', '#171a1d', '#3b82f6', '#eef1f4'],
        colors: { accent: '#3b82f6', match: '#facc15', current: '#fb923c', diffAdd: '#4ade80', diffDel: '#fb7185' }
      },
      {
        id: 'forest', name: '森夜',
        preview: ['#05100c', '#0d1c16', '#4ade80', '#e7f4ed'],
        colors: { accent: '#4ade80', match: '#fde047', current: '#fb923c', diffAdd: '#86efac', diffDel: '#fb7185' }
      },
      {
        id: 'nebula', name: '极光紫',
        preview: ['#090613', '#181027', '#a855f7', '#f0eafa'],
        colors: { accent: '#a855f7', match: '#fde047', current: '#fb923c', diffAdd: '#5eead4', diffDel: '#fb7185' }
      }
    ]
  };

  function colorStyleList(tone) {
    return tone === 'light' ? COLOR_STYLES.light : COLOR_STYLES.dark;
  }

  function getColorStyle(tone, id) {
    var list = colorStyleList(tone);
    return list.filter(function (style) { return style.id === id; })[0] || list[0];
  }

  var DELIMITERS = [
    { id: 'comma', char: ',', label: '逗号', glyph: ',' },
    { id: 'newline', char: '\n', label: '换行', glyph: '\\n' },
    { id: 'slash', char: '/', label: '斜杠', glyph: '/' },
    { id: 'backslash', char: '\\', label: '反斜杠', glyph: '\\' },
    { id: 'pipe', char: '|', label: '竖线', glyph: '|' },
    { id: 'space', char: ' ', label: '空格', glyph: '␠' },
    { id: 'tab', char: '\t', label: '制表符', glyph: '\\t' },
    { id: 'semicolon', char: ';', label: '分号', glyph: ';' },
    { id: 'colon', char: ':', label: '冒号', glyph: ':' },
    { id: 'cncomma', char: '，', label: '中文逗号', glyph: '，' },
    { id: 'dunhao', char: '、', label: '顿号', glyph: '、' }
  ];
  var DEFAULT_DELIMITERS = ['newline', 'comma'];
  var QUICK_IDS = ['frequent', 'favorites', 'recent'];
  var QUICK_META = {
    frequent: { title: '常用模板', icon: 'zap', empty: '暂无使用记录，成功运行模板后会按次数取前 5 个。' },
    favorites: { title: '收藏模板', icon: 'star', empty: '还没有收藏，点击模板右侧的 ☆ 收藏。' },
    recent: { title: '最近使用', icon: 'clock', empty: '最近成功使用的 5 个模板会显示在这里。' }
  };

  var FIELD_LABELS = { helper: '1 号辅助文本', original: '2 号原始数据', processed: '3 号处理后数据' };
  var FIELD_SHORT = { helper: '1 号', original: '2 号', processed: '3 号' };
  var FIELD_ORDER = ['helper', 'original', 'processed'];

  function byId(id) {
    return document.getElementById(id);
  }

  function loadPrefs() {
    try {
      var parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (error) {
      return {};
    }
  }

  function sanitizeColors(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var out = {};
    COLOR_KEYS.forEach(function (key) {
      if (typeof raw[key] === 'string' && HEX_RE.test(raw[key])) out[key] = raw[key].toLowerCase();
    });
    return Object.keys(out).length ? out : null;
  }

  function sanitizeColorOverrides(raw) {
    if (!raw || typeof raw !== 'object') return { light: null, dark: null };
    return { light: sanitizeColors(raw.light), dark: sanitizeColors(raw.dark) };
  }

  var SURFACE_VARIABLES = [
    '--bg', '--bg-soft', '--panel', '--panel-solid', '--panel-2', '--panel-3', '--panel-4',
    '--border', '--border-strong', '--text', '--text-2', '--muted', '--input-bg', '--input-border',
    '--shadow', '--shadow-soft', '--glow-2', '--grid-line', '--code-bg'
  ];

  function clampChannel(value) {
    return Math.max(0, Math.min(255, Math.round(value)));
  }

  function parseCssColorToken(token) {
    var text = String(token).trim();
    if (text.charAt(0) === '#') {
      var hex = text.slice(1);
      if (!/^(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(hex)) return null;
      if (hex.length === 3 || hex.length === 4) {
        hex = hex.split('').map(function (ch) { return ch + ch; }).join('');
      }
      return {
        r: parseInt(hex.slice(0, 2), 16),
        g: parseInt(hex.slice(2, 4), 16),
        b: parseInt(hex.slice(4, 6), 16),
        a: hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1
      };
    }
    var match = /^rgba?\(([^)]+)\)$/i.exec(text);
    if (!match) return null;
    var parts = match[1].replace(/\//g, ' ').split(/[,\s]+/).filter(function (part) { return part !== ''; });
    if (parts.length < 3) return null;
    function channel(part) {
      var value = parseFloat(part);
      if (!isFinite(value)) return NaN;
      return part.charAt(part.length - 1) === '%' ? value * 2.55 : value;
    }
    var r = channel(parts[0]);
    var g = channel(parts[1]);
    var b = channel(parts[2]);
    var a = parts.length > 3 ? parseFloat(parts[3]) : 1;
    if (parts.length > 3 && parts[3].charAt(parts[3].length - 1) === '%') a /= 100;
    if (![r, g, b, a].every(isFinite)) return null;
    return { r: clampChannel(r), g: clampChannel(g), b: clampChannel(b), a: Math.max(0, Math.min(1, a)) };
  }

  function grayscaleLuminance(color) {
    return clampChannel(0.2126 * color.r + 0.7152 * color.g + 0.0722 * color.b);
  }

  function grayscaleToken(token) {
    var color = parseCssColorToken(token);
    if (!color) return token;
    var y = grayscaleLuminance(color);
    if (color.a >= 0.999) return 'rgb(' + y + ', ' + y + ', ' + y + ')';
    return 'rgba(' + y + ', ' + y + ', ' + y + ', ' + Math.round(color.a * 10000) / 10000 + ')';
  }

  function desaturateCssValue(value) {
    return String(value).replace(/#[0-9a-f]{3,8}\b|rgba?\([^)]*\)/gi, grayscaleToken);
  }

  function grayscaleHex(hex) {
    var color = parseCssColorToken(hex);
    if (!color) return hex;
    var y = grayscaleLuminance(color);
    var part = y.toString(16).padStart(2, '0');
    return '#' + part + part + part;
  }

  function ensureArray(value) {
    return Array.isArray(value) ? value.slice() : [];
  }

  function init() {
    var refs = {
      themeSwitch: byId('themeSwitch'),
      colorInputs: SL.$$('#colorStrip input[type="color"]'),
      resetColors: byId('resetColors'),
      desaturateToggle: byId('desaturateToggle'),
      lightStyleOptions: byId('lightStyleOptions'),
      darkStyleOptions: byId('darkStyleOptions'),
      paletteWrap: byId('paletteWrap'),
      paletteToggle: byId('paletteToggle'),
      palettePanel: byId('palettePanel'),
      paletteDots: SL.$$('#paletteWrap .palette-dots i'),
      helpButtons: SL.$$('.help-btn'),
      helpTooltip: byId('helpTooltip'),
      workbench: byId('workbench'),
      templatePanel: byId('templatesPanel'),
      templatesInner: byId('templatesInner'),
      templateContainer: byId('templateCategories'),
      templateQuick: byId('templateQuick'),
      templateList: byId('templateCategoryList'),
      templateCount: byId('templateCount'),
      expandAll: byId('expandAllTemplates'),
      collapseAll: byId('collapseAllTemplates'),
      templateFilter: byId('templateFilter'),
      clearTemplateFilter: byId('clearTemplateFilter'),
      templateFilterInfo: byId('templateFilterInfo'),
      templatesRailInfo: byId('templatesRailInfo'),
      collapseTemplatesBtn: byId('collapseTemplatesBtn'),
      templatesExpandBtn: byId('templatesExpandBtn'),
      delimiterChips: byId('delimiterChips'),
      delimiterSelectionCount: byId('delimiterSelectionCount'),
      splitBtn: byId('splitBtn'),
      textGrid: byId('textGrid'),
      helperExpandBtn: byId('helperExpandBtn'),
      helperCollapseBtn: byId('helperCollapseBtn'),
      helperPanel: byId('helperPanel'),
      originalPanel: SL.$('.text-panel[data-field="original"]'),
      processedPanel: SL.$('.text-panel[data-field="processed"]'),
      searchInput: byId('searchInput'),
      replaceInput: byId('replaceInput'),
      caseToggle: byId('caseToggle'),
      regexToggle: byId('regexToggle'),
      prevMatch: byId('prevMatch'),
      nextMatch: byId('nextMatch'),
      replaceOne: byId('replaceOne'),
      replaceAll: byId('replaceAll'),
      countEl: byId('matchCount'),
      messageEl: byId('findMessage'),
      searchHighlights: byId('searchHighlights'),
      undoBtn: byId('undoBtn'),
      redoBtn: byId('redoBtn'),
      diffBtn: byId('diffBtn'),
      undoLabel: null,
      diffDialog: byId('diffDialog'),
      diffBody: byId('diffBody'),
      diffSummary: byId('diffSummary'),
      diffCloseBtn: byId('diffCloseBtn'),
      diffCloseBtn2: byId('diffCloseBtn2'),
      decodeImageBtn: byId('decodeImageBtn'),
      imageToBase64Btn: byId('imageToBase64Btn'),
      base64ToImageBtn: byId('base64ToImageBtn'),
      textToQrBtn: byId('textToQrBtn'),
      textToBarcodeBtn: byId('textToBarcodeBtn')
    };

    var fields = {
      helper: byId('helperText'),
      original: byId('originalText'),
      processed: byId('processedText')
    };
    var panels = {
      helper: refs.helperPanel,
      original: refs.originalPanel,
      processed: refs.processedPanel
    };

    var saved = loadPrefs();
    var categories = SL.templates.categories();
    var allCategoryIds = categories.map(function (cat) { return cat.id; });
    var knownDelimiterIds = DELIMITERS.map(function (item) { return item.id; });
    var knownTemplateKeys = [];
    categories.forEach(function (cat) {
      cat.items.forEach(function (item) { knownTemplateKeys.push(item.key); });
    });
    var templateOrder = {};
    knownTemplateKeys.forEach(function (key, index) { templateOrder[key] = index; });

    function sanitizeTemplateKeys(value, limit) {
      if (!Array.isArray(value)) return [];
      return value.filter(function (key, index, arr) {
        return typeof key === 'string' && knownTemplateKeys.indexOf(key) !== -1 && arr.indexOf(key) === index;
      }).slice(0, typeof limit === 'number' ? limit : value.length);
    }

    function sanitizeUsageCounts(raw) {
      var out = {};
      if (!raw || typeof raw !== 'object') return out;
      Object.keys(raw).forEach(function (key) {
        if (knownTemplateKeys.indexOf(key) === -1) return;
        var count = Number(raw[key]);
        if (!isFinite(count) || count < 1) return;
        out[key] = Math.floor(count);
      });
      return out;
    }

    var legacyColors = sanitizeColors(saved.colors);
    var storedOverrides = saved.colorOverrides !== undefined
      ? sanitizeColorOverrides(saved.colorOverrides)
      : { light: legacyColors, dark: legacyColors ? Object.assign({}, legacyColors) : null };
    var storedStyles = {
      light: getColorStyle('light', saved.styles && saved.styles.light).id,
      dark: getColorStyle('dark', saved.styles && saved.styles.dark).id
    };

    var state = {
      theme: document.documentElement.dataset.theme === 'light' ? 'light' : 'dark',
      colors: storedOverrides,
      styles: storedStyles,
      desaturate: saved.desaturate === true,
      templatesCollapsed: saved.templatesCollapsed === true,
      selectedDelimiters: Array.isArray(saved.delimiters)
        ? saved.delimiters.filter(function (id, index, arr) { return knownDelimiterIds.indexOf(id) !== -1 && arr.indexOf(id) === index; })
        : DEFAULT_DELIMITERS.slice(),
      openCategories: Array.isArray(saved.openCategories)
        ? saved.openCategories.filter(function (id, index, arr) { return allCategoryIds.indexOf(id) !== -1 && arr.indexOf(id) === index; })
        : categories.filter(function (cat) { return cat.defaultOpen; }).map(function (cat) { return cat.id; }),
      favorites: sanitizeTemplateKeys(saved.favorites),
      usageCounts: sanitizeUsageCounts(saved.usageCounts),
      recentTemplates: sanitizeTemplateKeys(saved.recentTemplates, 5),
      quickOpen: {
        frequent: !(saved.quickOpen && saved.quickOpen.frequent === false),
        favorites: !(saved.quickOpen && saved.quickOpen.favorites === false),
        recent: !(saved.quickOpen && saved.quickOpen.recent === false)
      }
    };
    var palette = {};

    function savePrefs() {
      var data = {
        theme: state.theme,
        templatesCollapsed: state.templatesCollapsed,
        delimiters: state.selectedDelimiters.slice(),
        openCategories: state.openCategories.slice(),
        favorites: state.favorites.slice(),
        usageCounts: Object.assign({}, state.usageCounts),
        recentTemplates: state.recentTemplates.slice(),
        quickOpen: {
          frequent: state.quickOpen.frequent !== false,
          favorites: state.quickOpen.favorites !== false,
          recent: state.quickOpen.recent !== false
        },
        styles: {
          light: state.styles.light,
          dark: state.styles.dark
        },
        colorOverrides: {
          light: state.colors.light ? Object.assign({}, state.colors.light) : null,
          dark: state.colors.dark ? Object.assign({}, state.colors.dark) : null
        },
        desaturate: state.desaturate === true
      };
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
      } catch (error) {
        // 隐私模式或存储已满时忽略持久化失败，界面功能不受影响
      }
    }

    /* ----------------------------------------------------------------------
     * 主题与配色
     * -------------------------------------------------------------------- */

    function currentPalette() {
      return Object.assign({}, getColorStyle(state.theme, state.styles[state.theme]).colors, state.colors[state.theme] || {});
    }

    function applySurfaceDesaturation() {
      var root = document.documentElement;
      SURFACE_VARIABLES.forEach(function (name) { root.style.removeProperty(name); });
      if (!state.desaturate) return;
      var computed = getComputedStyle(root);
      var values = {};
      SURFACE_VARIABLES.forEach(function (name) {
        values[name] = computed.getPropertyValue(name).trim();
      });
      SURFACE_VARIABLES.forEach(function (name) {
        if (values[name]) root.style.setProperty(name, desaturateCssValue(values[name]));
      });
    }

    function applyPalette(syncInputs) {
      palette = currentPalette();
      var root = document.documentElement;
      var dark = state.theme === 'dark';
      var accentRgb = SL.hexToRgb(palette.accent) || { r: 45, g: 212, b: 191 };
      root.style.setProperty('--accent', palette.accent);
      root.style.setProperty('--accent-rgb', accentRgb.r + ', ' + accentRgb.g + ', ' + accentRgb.b);
      root.style.setProperty('--accent-soft', SL.rgba(palette.accent, dark ? 0.12 : 0.09));
      root.style.setProperty('--accent-contrast', SL.relativeLuminance(palette.accent) > 0.42 ? '#041b18' : '#ffffff');
      var glowSource = state.desaturate ? grayscaleHex(palette.accent) : palette.accent;
      root.style.setProperty('--glow-1', SL.rgba(glowSource, dark ? 0.10 : 0.09));
      root.style.setProperty('--hl-match', palette.match);
      root.style.setProperty('--hl-current', palette.current);
      root.style.setProperty('--hl-diff-add', palette.diffAdd);
      root.style.setProperty('--hl-diff-del', palette.diffDel);
      root.style.setProperty('--hl-match-bg', SL.rgba(palette.match, dark ? 0.30 : 0.38));
      root.style.setProperty('--hl-current-bg', SL.rgba(palette.current, dark ? 0.56 : 0.50));
      root.style.setProperty('--hl-diff-add-bg', SL.rgba(palette.diffAdd, dark ? 0.14 : 0.16));
      root.style.setProperty('--hl-diff-del-bg', SL.rgba(palette.diffDel, dark ? 0.13 : 0.15));
      root.style.setProperty('--hl-diff-add-strong', SL.rgba(palette.diffAdd, dark ? 0.46 : 0.44));
      root.style.setProperty('--hl-diff-del-strong', SL.rgba(palette.diffDel, dark ? 0.46 : 0.44));
      if (syncInputs !== false) {
        refs.colorInputs.forEach(function (input) {
          var key = input.dataset.colorKey;
          if (palette[key]) input.value = palette[key];
        });
      }
      refs.paletteDots.forEach(function (dot) {
        var key = dot.dataset.preview;
        if (palette[key]) dot.style.backgroundColor = palette[key];
      });
      applySurfaceDesaturation();
    }

    function syncThemeButtons() {
      SL.$$('#themeSwitch .seg-btn').forEach(function (button) {
        button.setAttribute('aria-pressed', String(button.dataset.themeChoice === state.theme));
      });
    }

    function setTheme(theme, announce) {
      if (theme !== 'light' && theme !== 'dark') return;
      state.theme = theme;
      document.documentElement.dataset.theme = theme;
      syncThemeButtons();
      applyPalette(true);
      savePrefs();
      if (announce) SL.toast('已切换到' + (theme === 'light' ? '白天' : '黑夜') + '模式', 'info', { duration: 1700 });
    }

    refs.themeSwitch.addEventListener('click', function (event) {
      var button = event.target.closest ? event.target.closest('[data-theme-choice]') : null;
      if (!button) return;
      var next = button.dataset.themeChoice;
      if (next !== state.theme) setTheme(next, true);
    });
    refs.colorInputs.forEach(function (input) {
      input.addEventListener('input', function () {
        var key = input.dataset.colorKey;
        var value = String(input.value || '').toLowerCase();
        if (!key || !HEX_RE.test(value)) return;
        state.colors[state.theme] = Object.assign({}, state.colors[state.theme] || {});
        state.colors[state.theme][key] = value;
        applyPalette(false);
        savePrefs();
      });
    });
    refs.resetColors.addEventListener('click', function () {
      state.colors[state.theme] = null;
      applyPalette(true);
      savePrefs();
      var style = getColorStyle(state.theme, state.styles[state.theme]);
      SL.toast('已恢复当前' + (state.theme === 'light' ? '白天' : '黑夜') + '风格“' + style.name + '”的默认配色', 'success', { duration: 1900 });
    });

    function syncDesaturateSwitch() {
      refs.desaturateToggle.setAttribute('aria-checked', String(state.desaturate === true));
      document.documentElement.dataset.desaturate = state.desaturate ? 'true' : 'false';
    }

    refs.desaturateToggle.addEventListener('click', function () {
      state.desaturate = !state.desaturate;
      syncDesaturateSwitch();
      applyPalette(true);
      savePrefs();
    });

    function renderStyleOptions() {
      [['light', refs.lightStyleOptions], ['dark', refs.darkStyleOptions]].forEach(function (pair) {
        var tone = pair[0];
        var container = pair[1];
        if (!container) return;
        container.innerHTML = '';
        colorStyleList(tone).forEach(function (style) {
          var button = document.createElement('button');
          button.type = 'button';
          button.className = 'style-btn';
          button.dataset.tone = tone;
          button.dataset.style = style.id;
          button.title = style.name + (style.isDefault ? '（默认风格）' : '') + ' · 设为' + (tone === 'light' ? '白天' : '黑夜') + '风格（重置该色调手动配色）';
          var swatches = document.createElement('span');
          swatches.className = 'style-swatches';
          swatches.setAttribute('aria-hidden', 'true');
          style.preview.forEach(function (color) {
            var dot = document.createElement('i');
            dot.style.backgroundColor = color;
            swatches.appendChild(dot);
          });
          var name = document.createElement('span');
          name.className = 'style-name';
          name.textContent = style.name;
          button.appendChild(swatches);
          button.appendChild(name);
          container.appendChild(button);
        });
      });
    }

    function syncStyleButtons() {
      SL.$$('.style-btn', refs.palettePanel).forEach(function (button) {
        var tone = button.dataset.tone;
        button.setAttribute('aria-pressed', String(state.styles[tone] === button.dataset.style));
      });
    }

    function selectColorStyle(tone, styleId) {
      if (tone !== 'light' && tone !== 'dark') return;
      var style = getColorStyle(tone, styleId);
      if (style.id !== styleId) return;
      state.styles[tone] = style.id;
      state.colors[tone] = null;
      document.documentElement.dataset[tone === 'light' ? 'lightStyle' : 'darkStyle'] = style.id;
      syncStyleButtons();
      savePrefs();
      if (tone === state.theme) applyPalette(true);
      SL.toast('已将' + (tone === 'light' ? '白天' : '黑夜') + '风格设为“' + style.name + '”' + (tone === state.theme ? '' : '（切换到该模式时生效）'), 'success', { duration: 2100 });
    }

    refs.palettePanel.addEventListener('click', function (event) {
      var button = event.target.closest ? event.target.closest('.style-btn') : null;
      if (!button) return;
      selectColorStyle(button.dataset.tone, button.dataset.style);
    });

    function setPaletteOpen(open) {
      var next = !!open;
      refs.palettePanel.hidden = !next;
      refs.paletteToggle.setAttribute('aria-expanded', String(next));
      refs.paletteWrap.classList.toggle('is-open', next);
    }

    refs.paletteToggle.addEventListener('click', function () {
      setPaletteOpen(refs.palettePanel.hidden);
    });
    document.addEventListener('click', function (event) {
      if (refs.palettePanel.hidden) return;
      if (!refs.paletteWrap.contains(event.target)) setPaletteOpen(false);
    });
    document.addEventListener('keydown', function (event) {
      if (event.key !== 'Escape' || refs.palettePanel.hidden) return;
      setPaletteOpen(false);
      try { refs.paletteToggle.focus({ preventScroll: true }); } catch (error) { /* ignore */ }
    });
    document.documentElement.dataset.lightStyle = state.styles.light;
    document.documentElement.dataset.darkStyle = state.styles.dark;
    renderStyleOptions();
    syncStyleButtons();
    syncThemeButtons();
    syncDesaturateSwitch();
    applyPalette(true);

    /* ----------------------------------------------------------------------
     * 面板帮助提示（标题旁的 ? 图标）
     * -------------------------------------------------------------------- */

    var activeHelpButton = null;

    function isHelpKeyboardFocus(button) {
      try {
        return button === document.activeElement && button.matches(':focus-visible');
      } catch (error) {
        return false;
      }
    }

    function positionHelpTooltip() {
      if (!activeHelpButton || refs.helpTooltip.hidden) return;
      var tip = refs.helpTooltip;
      var rect = activeHelpButton.getBoundingClientRect();
      var gap = 8;
      var margin = 8;
      var viewportWidth = document.documentElement.clientWidth || window.innerWidth;
      var viewportHeight = window.innerHeight;
      tip.style.left = '0px';
      tip.style.top = '0px';
      var width = tip.offsetWidth;
      var height = tip.offsetHeight;
      var left = rect.left;
      if (left + width > viewportWidth - margin) left = viewportWidth - margin - width;
      if (left < margin) left = margin;
      var top = rect.bottom + gap;
      if (top + height > viewportHeight - margin) top = rect.top - gap - height;
      if (top < margin) top = margin;
      tip.style.left = Math.round(left) + 'px';
      tip.style.top = Math.round(top) + 'px';
    }

    function showHelpTooltip(button) {
      if (!button || !button.dataset.help) return;
      if (activeHelpButton && activeHelpButton !== button) {
        activeHelpButton.removeAttribute('aria-describedby');
      }
      activeHelpButton = button;
      button.setAttribute('aria-describedby', 'helpTooltip');
      refs.helpTooltip.textContent = button.dataset.help;
      refs.helpTooltip.hidden = false;
      positionHelpTooltip();
    }

    function hideHelpTooltip(button) {
      if (!activeHelpButton) return;
      if (button && button !== activeHelpButton) return;
      activeHelpButton.removeAttribute('aria-describedby');
      activeHelpButton = null;
      refs.helpTooltip.hidden = true;
      refs.helpTooltip.textContent = '';
    }

    refs.helpButtons.forEach(function (button) {
      button.addEventListener('mouseenter', function () { showHelpTooltip(button); });
      button.addEventListener('mouseleave', function () {
        if (!isHelpKeyboardFocus(button)) hideHelpTooltip(button);
      });
      button.addEventListener('focus', function () { showHelpTooltip(button); });
      button.addEventListener('blur', function () {
        if (!button.matches(':hover')) hideHelpTooltip(button);
      });
      button.addEventListener('click', function () { showHelpTooltip(button); });
    });

    document.addEventListener('click', function (event) {
      if (!activeHelpButton || activeHelpButton.contains(event.target)) return;
      hideHelpTooltip();
    });
    document.addEventListener('keydown', function (event) {
      if (event.key !== 'Escape' || !activeHelpButton) return;
      hideHelpTooltip();
    });
    window.addEventListener('scroll', function () {
      if (activeHelpButton) hideHelpTooltip();
    }, true);
    window.addEventListener('resize', function () {
      if (activeHelpButton) positionHelpTooltip();
    });

    /* ----------------------------------------------------------------------
     * 通用 DOM 与文本框基础
     * -------------------------------------------------------------------- */

    var flashTimers = {};
    var lastTextField = 'original';
    var composingField = null;
    var statFrames = {};

    function captureState() {
      return { helper: fields.helper.value, original: fields.original.value, processed: fields.processed.value };
    }

    function placeCaret(textarea, position) {
      var len = textarea.value.length;
      var pos = Math.max(0, Math.min(typeof position === 'number' ? position : len, len));
      try { textarea.setSelectionRange(pos, pos); } catch (error) { /* 忽略隐藏元素的选区错误 */ }
    }

    function updateStats(field) {
      var textarea = fields[field];
      var info = document.querySelector('.text-info[data-info="' + field + '"]');
      if (!textarea || !info) return;
      var value = textarea.value;
      var start = typeof textarea.selectionStart === 'number' ? textarea.selectionStart : 0;
      var end = typeof textarea.selectionEnd === 'number' ? textarea.selectionEnd : 0;
      var caret = SL.getCaretInfo(value, end);
      var charsEl = info.querySelector('[data-stat="chars"]');
      var linesEl = info.querySelector('[data-stat="lines"]');
      var selectedEl = info.querySelector('[data-stat="selected"]');
      var lineEl = info.querySelector('[data-stat="line"]');
      var colEl = info.querySelector('[data-stat="col"]');
      if (charsEl) charsEl.textContent = SL.num(SL.countChars(value));
      if (linesEl) linesEl.textContent = SL.num(SL.countLines(value));
      if (selectedEl) selectedEl.textContent = SL.num(SL.countChars(value.slice(start, end)));
      if (lineEl) lineEl.textContent = SL.num(caret.line);
      if (colEl) colEl.textContent = SL.num(caret.column);
    }

    function scheduleStats(field) {
      if (statFrames[field]) return;
      statFrames[field] = requestAnimationFrame(function () {
        statFrames[field] = null;
        updateStats(field);
      });
    }

    function flashPanel(field) {
      var panel = panels[field];
      if (!panel) return;
      panel.classList.remove('is-fresh');
      void panel.offsetWidth;
      panel.classList.add('is-fresh');
      clearTimeout(flashTimers[field]);
      flashTimers[field] = setTimeout(function () { panel.classList.remove('is-fresh'); }, 850);
    }

    function writeField(field, text, options) {
      var textarea = fields[field];
      textarea.value = text;
      var caret = options && typeof options.caret === 'number' ? options.caret : text.length;
      placeCaret(textarea, caret);
      updateStats(field);
      scheduleStats(field);
    }

    function applyProcessed(text) {
      writeField('processed', String(text == null ? '' : text));
      flashPanel('processed');
      history.commit(captureState());
    }

    /* ----------------------------------------------------------------------
     * 历史记录与撤销 / 重做
     * -------------------------------------------------------------------- */

    var history = new SL.History(120);

    function updateUndoRedoButtons() {
      refs.undoBtn.disabled = !history.canUndo();
      refs.redoBtn.disabled = !history.canRedo();
    }

    history.onChange(updateUndoRedoButtons);

    var search = null;

    function applySnapshot(snapshot, label) {
      var changed = [];
      FIELD_ORDER.forEach(function (field) {
        var textarea = fields[field];
        if (textarea.value !== snapshot[field]) {
          textarea.value = snapshot[field];
          placeCaret(textarea, textarea.value.length);
          updateStats(field);
          changed.push(field);
        }
      });
      if (changed.indexOf('original') !== -1 && search) {
        search.sourceChanged({ anchor: fields.original.selectionEnd, reveal: true });
      }
      changed.forEach(flashPanel);
      var active = document.activeElement;
      var editableActive = active && (active.tagName === 'TEXTAREA' || active.tagName === 'INPUT' || active.tagName === 'SELECT' || active.isContentEditable);
      if (!editableActive && fields[lastTextField]) {
        try { fields[lastTextField].focus({ preventScroll: true }); } catch (error) { /* ignore */ }
      }
      if (label) SL.toast(label, 'info', { duration: 1300 });
    }

    function doUndo() {
      if (composingField) return;
      if (!history.canUndo()) {
        SL.toast('没有可撤销的操作', 'info', { duration: 1400 });
        return;
      }
      var snapshot = history.undo();
      if (snapshot) applySnapshot(snapshot, '已撤销');
    }

    function doRedo() {
      if (composingField) return;
      if (!history.canRedo()) {
        SL.toast('没有可重做的操作', 'info', { duration: 1400 });
        return;
      }
      var snapshot = history.redo();
      if (snapshot) applySnapshot(snapshot, '已重做');
    }

    refs.undoBtn.addEventListener('click', doUndo);
    refs.redoBtn.addEventListener('click', doRedo);

    FIELD_ORDER.forEach(function (field) {
      var textarea = fields[field];
      textarea.addEventListener('focus', function () {
        lastTextField = field;
        scheduleStats(field);
      });
      textarea.addEventListener('input', function (event) {
        if (composingField === field || event.isComposing) return;
        scheduleStats(field);
        history.commit(captureState());
      });
      textarea.addEventListener('compositionstart', function () {
        composingField = field;
      });
      textarea.addEventListener('compositionend', function () {
        composingField = null;
        updateStats(field);
        history.commit(captureState());
      });
      ['keyup', 'mouseup', 'select', 'click'].forEach(function (eventName) {
        textarea.addEventListener(eventName, function () { scheduleStats(field); });
      });
    });

    document.addEventListener('selectionchange', function () {
      var active = document.activeElement;
      FIELD_ORDER.forEach(function (field) {
        if (active === fields[field]) scheduleStats(field);
      });
    });

    history.reset(captureState());
    FIELD_ORDER.forEach(updateStats);

    /* ----------------------------------------------------------------------
     * 搜索 / 替换控制器
     * -------------------------------------------------------------------- */

    function handleApplyOriginalText(newText, info) {
      fields.original.value = newText;
      placeCaret(fields.original, info && typeof info.caret === 'number' ? info.caret : newText.length);
      updateStats('original');
      history.commit(captureState());
    }

    search = new SL.SearchController({
      textarea: fields.original,
      highlightLayer: refs.searchHighlights,
      searchInput: refs.searchInput,
      replaceInput: refs.replaceInput,
      caseToggle: refs.caseToggle,
      regexToggle: refs.regexToggle,
      prevBtn: refs.prevMatch,
      nextBtn: refs.nextMatch,
      replaceOneBtn: refs.replaceOne,
      replaceAllBtn: refs.replaceAll,
      countEl: refs.countEl,
      messageEl: refs.messageEl,
      onApplyText: handleApplyOriginalText,
      toast: SL.toast
    });
    search.refresh({ reveal: false });

    /* ----------------------------------------------------------------------
     * 分隔字符
     * -------------------------------------------------------------------- */

    function getDelimiters() {
      return DELIMITERS.filter(function (item) { return state.selectedDelimiters.indexOf(item.id) !== -1; });
    }

    function updateDelimiterCount() {
      var count = getDelimiters().length;
      refs.delimiterSelectionCount.textContent = count ? '已选 ' + count + ' 项' : '未选择';
    }

    function renderDelimiters() {
      refs.delimiterChips.innerHTML = '';
      DELIMITERS.forEach(function (item) {
        var chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'delim-chip';
        chip.dataset.delimiter = item.id;
        chip.setAttribute('role', 'checkbox');
        chip.setAttribute('aria-checked', String(state.selectedDelimiters.indexOf(item.id) !== -1));
        chip.title = '分隔字符：' + item.label + '（' + item.glyph + '）';
        chip.innerHTML = '<span class="delim-check">' + SL.icon('check') + '</span>' +
          '<span class="delim-glyph">' + SL.escapeHtml(item.glyph) + '</span>' +
          '<span class="delim-name">' + SL.escapeHtml(item.label) + '</span>';
        refs.delimiterChips.appendChild(chip);
      });
      updateDelimiterCount();
    }

    refs.delimiterChips.addEventListener('click', function (event) {
      var chip = event.target.closest ? event.target.closest('.delim-chip') : null;
      if (!chip) return;
      var id = chip.dataset.delimiter;
      var index = state.selectedDelimiters.indexOf(id);
      if (index >= 0) state.selectedDelimiters.splice(index, 1);
      else state.selectedDelimiters.push(id);
      chip.setAttribute('aria-checked', String(index < 0));
      updateDelimiterCount();
      savePrefs();
    });

    refs.splitBtn.addEventListener('click', function () {
      var selected = getDelimiters();
      if (!selected.length) {
        SL.toast('请先在“分隔字符”中至少勾选一项，再拆分字符串', 'warning');
        return;
      }
      var source = fields.original.value;
      if (source === '') {
        SL.toast('原始数据为空：请先在 2 号文本框输入要拆分的字符串', 'warning');
        return;
      }
      var tokens = SL.tokenizeText(source, selected.map(function (item) { return item.char; }));
      if (!tokens.length) {
        applyProcessed('');
        SL.toast('没有可拆分的片段：原始数据全部由分隔符组成', 'info');
        return;
      }
      applyProcessed(tokens.join('\n'));
      SL.toast('已按所选分隔符拆分为 ' + SL.num(tokens.length) + ' 项，每项一行写入 3 号文本框', 'success');
    });

    renderDelimiters();

    function currentDelimiterChars() {
      return getDelimiters().map(function (item) { return item.char; });
    }

    /* ----------------------------------------------------------------------
     * 操作模板面板
     * -------------------------------------------------------------------- */

    function setCategoryOpenDom(id, open) {
      var section = null;
      SL.$$('.tpl-cat', refs.templateContainer).some(function (item) {
        if (item.dataset.category === id) {
          section = item;
          return true;
        }
        return false;
      });
      if (!section) return;
      section.dataset.open = String(open);
      var head = section.querySelector('.tpl-cat-head');
      if (head) head.setAttribute('aria-expanded', String(open));
    }

    function isFavorite(key) {
      return state.favorites.indexOf(key) !== -1;
    }

    function createTemplateItem(item, options) {
      var opts = options || {};
      var wrapper = document.createElement('div');
      wrapper.className = 'tpl-item' + (opts.compact ? ' tpl-item-compact' : '');
      wrapper.dataset.template = item.key;

      var button = document.createElement('button');
      button.type = 'button';
      button.className = 'tpl-btn';
      button.dataset.template = item.key;
      if (!opts.compact) {
        button.dataset.searchText = [item.label, item.hint || '', item.key, opts.categoryTitle || ''].join(' ').toLowerCase();
      }
      button.title = item.label + (item.hint ? ' — ' + item.hint : '');
      var main = document.createElement('span');
      main.className = 'tpl-btn-main';
      main.textContent = item.label;
      button.appendChild(main);
      if (!opts.compact && item.hint) {
        var hint = document.createElement('span');
        hint.className = 'tpl-btn-hint';
        hint.textContent = item.hint;
        button.appendChild(hint);
      }
      if (opts.compact && opts.count) {
        var count = document.createElement('span');
        count.className = 'tpl-quick-count';
        count.textContent = SL.num(opts.count) + ' 次';
        button.appendChild(count);
      }
      wrapper.appendChild(button);

      var favorite = document.createElement('button');
      favorite.type = 'button';
      favorite.className = 'tpl-fav-btn';
      favorite.dataset.template = item.key;
      favorite.innerHTML = SL.icon('star');
      var favored = isFavorite(item.key);
      favorite.setAttribute('aria-pressed', String(favored));
      favorite.setAttribute('aria-label', (favored ? '取消收藏：' : '收藏：') + item.label);
      favorite.title = favored ? '取消收藏' : '收藏模板';
      wrapper.appendChild(favorite);
      return wrapper;
    }

    function syncFavoriteButtons() {
      SL.$$('.tpl-fav-btn', refs.templateContainer).forEach(function (button) {
        var key = button.dataset.template;
        var item = SL.templates.get(key);
        if (!item) return;
        var favored = isFavorite(key);
        button.setAttribute('aria-pressed', String(favored));
        button.setAttribute('aria-label', (favored ? '取消收藏：' : '收藏：') + item.label);
        button.title = favored ? '取消收藏' : '收藏模板';
      });
    }

    function toggleFavorite(key) {
      var item = SL.templates.get(key);
      if (!item) return;
      var index = state.favorites.indexOf(key);
      if (index >= 0) state.favorites.splice(index, 1);
      else state.favorites.push(key);
      savePrefs();
      syncFavoriteButtons();
      renderQuickTemplates();
    }

    function topFrequentKeys() {
      return Object.keys(state.usageCounts).filter(function (key) {
        return SL.templates.get(key) && state.usageCounts[key] > 0;
      }).sort(function (a, b) {
        var diff = state.usageCounts[b] - state.usageCounts[a];
        if (diff) return diff;
        var recentA = state.recentTemplates.indexOf(a);
        var recentB = state.recentTemplates.indexOf(b);
        if (recentA === -1) recentA = 999;
        if (recentB === -1) recentB = 999;
        if (recentA !== recentB) return recentA - recentB;
        return (templateOrder[a] || 0) - (templateOrder[b] || 0);
      }).slice(0, 5);
    }

    function renderQuickTemplates() {
      if (!refs.templateQuick) return;
      refs.templateQuick.innerHTML = '';
      var groups = {
        frequent: { keys: topFrequentKeys(), badge: '前 5', showCount: true },
        favorites: { keys: state.favorites.slice(), badge: state.favorites.length + ' 项', showCount: false },
        recent: { keys: state.recentTemplates.slice(0, 5), badge: '最近 5 个', showCount: false }
      };
      QUICK_IDS.forEach(function (id) {
        var meta = QUICK_META[id];
        var config = groups[id];
        var open = state.quickOpen[id] !== false;
        var section = document.createElement('section');
        section.className = 'tpl-quick-group';
        section.dataset.quick = id;
        section.dataset.open = String(open);

        var head = document.createElement('button');
        head.type = 'button';
        head.className = 'tpl-quick-head';
        head.setAttribute('aria-expanded', String(open));
        head.setAttribute('aria-controls', 'tpl-quick-body-' + id);
        head.innerHTML =
          '<span class="tpl-quick-caret">' + SL.icon('chevron-right') + '</span>' +
          '<span class="tpl-quick-icon">' + SL.icon(meta.icon) + '</span>' +
          '<span class="tpl-quick-title">' + SL.escapeHtml(meta.title) + '</span>' +
          '<span class="tpl-quick-badge">' + SL.escapeHtml(config.badge) + '</span>';

        var body = document.createElement('div');
        body.className = 'tpl-quick-body';
        body.id = 'tpl-quick-body-' + id;
        if (!config.keys.length) {
          var empty = document.createElement('p');
          empty.className = 'tpl-quick-empty';
          empty.textContent = meta.empty;
          body.appendChild(empty);
        } else {
          var list = document.createElement('div');
          list.className = 'template-items tpl-quick-items';
          config.keys.forEach(function (key) {
            var item = SL.templates.get(key);
            if (!item) return;
            list.appendChild(createTemplateItem(item, {
              compact: true,
              count: config.showCount ? state.usageCounts[key] : 0
            }));
          });
          body.appendChild(list);
        }
        section.appendChild(head);
        section.appendChild(body);
        refs.templateQuick.appendChild(section);
      });
      refs.templateQuick.hidden = refs.templateFilter.value.trim() !== '';
    }

    function renderTemplates() {
      refs.templateList.innerHTML = '';
      categories.forEach(function (category) {
        var isOpen = state.openCategories.indexOf(category.id) !== -1;
        var section = document.createElement('section');
        section.className = 'tpl-cat';
        section.dataset.category = category.id;
        section.dataset.open = String(isOpen);

        var head = document.createElement('button');
        head.type = 'button';
        head.className = 'tpl-cat-head';
        head.setAttribute('aria-expanded', String(isOpen));
        head.setAttribute('aria-controls', 'tpl-body-' + category.id);
        head.innerHTML =
          '<span class="tpl-cat-caret">' + SL.icon('chevron-right') + '</span>' +
          '<span class="tpl-cat-icon">' + SL.icon(category.icon) + '</span>' +
          '<span class="tpl-cat-copy"><span class="tpl-cat-name">' + SL.escapeHtml(category.title) + '</span>' +
          '<span class="tpl-cat-desc">' + SL.escapeHtml(category.desc) + '</span></span>' +
          '<span class="tpl-cat-meta"><span class="tpl-cat-count">' + category.items.length + ' 项</span></span>';

        var body = document.createElement('div');
        body.className = 'tpl-cat-body';
        body.id = 'tpl-body-' + category.id;
        var items = document.createElement('div');
        items.className = 'template-items';
        category.items.forEach(function (item) {
          items.appendChild(createTemplateItem(item, { categoryTitle: category.title }));
        });
        body.appendChild(items);
        section.appendChild(head);
        section.appendChild(body);
        refs.templateList.appendChild(section);
      });
      refs.templateCount.textContent = SL.templates.count() + ' 项';
      refs.templatesRailInfo.textContent = SL.templates.count() + ' 项 · 点击展开';
      renderQuickTemplates();
      if (typeof applyTemplateFilter === 'function') applyTemplateFilter();
    }

    function setCategoryOpen(id, open) {
      var index = state.openCategories.indexOf(id);
      if (open && index === -1) state.openCategories.push(id);
      if (!open && index !== -1) state.openCategories.splice(index, 1);
      setCategoryOpenDom(id, open);
      savePrefs();
    }

    function setAllCategories(open) {
      state.openCategories = open ? allCategoryIds.slice() : [];
      allCategoryIds.forEach(function (id) { setCategoryOpenDom(id, open); });
      savePrefs();
    }

    refs.templateContainer.addEventListener('click', function (event) {
      var target = event.target;
      if (!target || typeof target.closest !== 'function') return;
      var favorite = target.closest('.tpl-fav-btn');
      if (favorite) {
        toggleFavorite(favorite.dataset.template);
        return;
      }
      var quickHead = target.closest('.tpl-quick-head');
      if (quickHead) {
        var quickSection = quickHead.closest('.tpl-quick-group');
        if (!quickSection) return;
        var quickId = quickSection.dataset.quick;
        var nextOpen = state.quickOpen[quickId] === false;
        state.quickOpen[quickId] = nextOpen;
        quickSection.dataset.open = String(nextOpen);
        quickHead.setAttribute('aria-expanded', String(nextOpen));
        savePrefs();
        return;
      }
      var head = target.closest('.tpl-cat-head');
      if (head) {
        if (refs.templateContainer.classList.contains('is-filtering')) return;
        var section = head.closest('.tpl-cat');
        if (!section) return;
        var id = section.dataset.category;
        setCategoryOpen(id, state.openCategories.indexOf(id) === -1);
        return;
      }
      var button = target.closest('.tpl-btn');
      if (button) runTemplate(button.dataset.template, button);
    });

    refs.expandAll.addEventListener('click', function () { setAllCategories(true); });
    refs.collapseAll.addEventListener('click', function () { setAllCategories(false); });

    function applyTemplateFilter() {
      var query = refs.templateFilter.value.trim().toLowerCase();
      var filtering = query !== '';
      var totalMatches = 0;
      refs.templateContainer.classList.toggle('is-filtering', filtering);
      refs.templateQuick.hidden = filtering;
      refs.clearTemplateFilter.hidden = !filtering;
      SL.$$('.tpl-cat', refs.templateContainer).forEach(function (section) {
        var matches = 0;
        SL.$$('.tpl-item', section).forEach(function (item) {
          var button = item.querySelector('.tpl-btn');
          if (!button) return;
          var hit = !filtering || (button.dataset.searchText || '').indexOf(query) !== -1;
          item.hidden = !hit;
          button.hidden = !hit;
          if (hit) matches++;
        });
        section.hidden = filtering && matches === 0;
        section.classList.toggle('has-match', filtering && matches > 0);
        totalMatches += matches;
      });
      if (filtering) {
        refs.templateFilterInfo.hidden = false;
        refs.templateFilterInfo.classList.toggle('is-empty', totalMatches === 0);
        refs.templateFilterInfo.textContent = totalMatches
          ? '筛选到 ' + totalMatches + ' 项模板'
          : '没有匹配的模板，换个关键词试试';
      } else {
        refs.templateFilterInfo.hidden = true;
        refs.templateFilterInfo.classList.remove('is-empty');
        refs.templateFilterInfo.textContent = '';
      }
    }

    refs.templateFilter.addEventListener('input', applyTemplateFilter);
    refs.templateFilter.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && refs.templateFilter.value !== '') {
        event.stopPropagation();
        refs.templateFilter.value = '';
        applyTemplateFilter();
      }
    });
    refs.clearTemplateFilter.addEventListener('click', function () {
      refs.templateFilter.value = '';
      applyTemplateFilter();
      try { refs.templateFilter.focus({ preventScroll: true }); } catch (error) { /* ignore */ }
    });

    function syncTemplatesLayerState() {
      var collapsed = !!state.templatesCollapsed;
      refs.workbench.classList.toggle('left-collapsed', collapsed);
      refs.templatePanel.classList.toggle('is-collapsed', collapsed);
      refs.templatesInner.hidden = collapsed;
      refs.collapseTemplatesBtn.setAttribute('aria-expanded', String(!collapsed));
      refs.templatesExpandBtn.setAttribute('aria-expanded', String(!collapsed));
    }

    function setTemplatesCollapsed(collapsed) {
      state.templatesCollapsed = !!collapsed;
      syncTemplatesLayerState();
      savePrefs();
      requestAnimationFrame(function () {
        if (search) search.syncGeometry();
        if (collapsed) {
          try { refs.templatesExpandBtn.focus({ preventScroll: true }); } catch (error) { /* ignore */ }
        } else {
          try { refs.templateFilter.focus({ preventScroll: true }); } catch (error) { /* ignore */ }
        }
      });
    }

    refs.collapseTemplatesBtn.addEventListener('click', function () { setTemplatesCollapsed(true); });
    refs.templatesExpandBtn.addEventListener('click', function () { setTemplatesCollapsed(false); });
    syncTemplatesLayerState();
    renderTemplates();

    var templateBusy = false;

    function buildContext() {
      return {
        text: fields.original.value,
        original: fields.original.value,
        helper: fields.helper.value,
        processed: fields.processed.value,
        delimiters: currentDelimiterChars(),
        image: imageManager ? imageManager.getImage() : null,
        images: imageManager
      };
    }

    function recordTemplateUse(key) {
      if (!SL.templates.get(key)) return;
      state.usageCounts[key] = (state.usageCounts[key] || 0) + 1;
      state.recentTemplates = [key].concat(state.recentTemplates.filter(function (item) {
        return item !== key;
      })).slice(0, 5);
      savePrefs();
      renderQuickTemplates();
    }

    async function runTemplate(key, button) {
      if (templateBusy) {
        SL.toast('上一个模板还在处理中，请稍候再试', 'info');
        return;
      }
      var template = SL.templates.get(key);
      if (!template) {
        SL.toast('未找到模板：' + key, 'error');
        return;
      }
      templateBusy = true;
      if (button) {
        button.disabled = true;
        button.classList.add('is-busy');
        button.setAttribute('aria-busy', 'true');
      }
      try {
        var result = await template.run(buildContext());
        if (typeof result === 'string') result = { text: result };
        result = result || {};
        recordTemplateUse(key);
        if (typeof result.text === 'string') applyProcessed(result.text);
        if (result.message) SL.toast(result.message, result.type || 'success');
        else if (typeof result.text === 'string') SL.toast('处理完成，结果已写入 3 号文本框', 'success');
      } catch (error) {
        SL.toast(error && error.message ? error.message : String(error), 'error');
      } finally {
        templateBusy = false;
        if (button) {
          button.disabled = false;
          button.classList.remove('is-busy');
          button.removeAttribute('aria-busy');
        }
      }
    }

    /* ----------------------------------------------------------------------
     * 三个文本框的复制、粘贴、互换与折叠
     * -------------------------------------------------------------------- */

    async function handlePanelAction(button) {
      var action = button.dataset.action;
      var field = button.dataset.field;

      if (action === 'copy') {
        if (!field || !fields[field]) return;
        var value = fields[field].value;
        try {
          var ok = await SL.copyText(value);
          if (!ok) throw new Error('浏览器不允许写入剪贴板');
          SL.toast('已复制 ' + FIELD_LABELS[field] + '（' + SL.num(SL.countChars(value)) + ' 个字符）', 'success', { duration: 1900 });
        } catch (error) {
          SL.toast('复制失败：' + (error.message || String(error)), 'error');
        }
        return;
      }

      if (action === 'paste') {
        if (!field || !fields[field]) return;
        try {
          var clip = await SL.readClipboardText();
          writeField(field, clip, { caret: clip.length });
          history.commit(captureState());
          flashPanel(field);
          if (field === 'original') search.sourceChanged({ anchor: clip.length, reveal: true });
          try { fields[field].focus({ preventScroll: true }); } catch (error) { /* ignore */ }
          SL.toast('已用剪贴板文本替换 ' + FIELD_LABELS[field] + (clip === '' ? '（剪贴板为空）' : '（' + SL.num(SL.countChars(clip)) + ' 个字符）'), 'success', { duration: 2200 });
        } catch (error) {
          SL.toast(error.message || '读取剪贴板失败，请直接在文本框中按 Ctrl + V 粘贴', 'warning');
        }
        return;
      }

      if (action === 'swap') {
        var from = button.dataset.from;
        var to = button.dataset.to;
        if (!from || !to || from === to) return;
        var fromValue = fields[from].value;
        var toValue = fields[to].value;
        writeField(from, toValue, { caret: toValue.length });
        writeField(to, fromValue, { caret: fromValue.length });
        history.commit(captureState());
        if (from === 'original' || to === 'original') search.sourceChanged({ anchor: fields.original.selectionEnd, reveal: true });
        flashPanel(from);
        flashPanel(to);
        SL.toast('已交换 ' + FIELD_LABELS[from] + ' 与 ' + FIELD_LABELS[to] + ' 的内容', 'success', { duration: 1900 });
      }
    }

    SL.$$('.panel-actions [data-action]').forEach(function (button) {
      button.addEventListener('click', function () { handlePanelAction(button); });
    });

    function setHelperExpanded(expanded) {
      refs.textGrid.classList.toggle('helper-expanded', expanded);
      refs.textGrid.classList.toggle('helper-collapsed', !expanded);
      refs.helperExpandBtn.setAttribute('aria-expanded', String(expanded));
      refs.helperCollapseBtn.setAttribute('aria-expanded', String(expanded));
      if (!expanded && lastTextField === 'helper') lastTextField = 'original';
      requestAnimationFrame(function () {
        if (search) search.syncGeometry();
        if (expanded) {
          try { fields.helper.focus({ preventScroll: true }); } catch (error) { /* ignore */ }
          scheduleStats('helper');
          if (search) search.sourceChanged({ reveal: false });
        } else {
          try { refs.helperExpandBtn.focus({ preventScroll: true }); } catch (error) { /* ignore */ }
        }
      });
    }

    refs.helperExpandBtn.addEventListener('click', function () { setHelperExpanded(true); });
    refs.helperCollapseBtn.addEventListener('click', function () { setHelperExpanded(false); });

    /* ----------------------------------------------------------------------
     * 差异对比弹窗
     * -------------------------------------------------------------------- */

    function diffStat(label, value, dotClass) {
      return '<span class="diff-stat"><i class="dot ' + dotClass + '"></i>' + label + ' <b>' + SL.num(value) + '</b></span>';
    }

    function openDiffDialog() {
      if (!refs.diffDialog) return;
      var result = SL.buildDiffTable(fields.helper.value, fields.original.value);
      refs.diffBody.innerHTML = '';
      refs.diffBody.appendChild(result.element);
      refs.diffBody.scrollTop = 0;
      var stats = result.stats;
      refs.diffSummary.innerHTML =
        diffStat('仅辅助', stats.removed, 'diff-del') +
        diffStat('仅原始', stats.added, 'diff-add') +
        diffStat('修改行', stats.modified, 'diff-mod') +
        diffStat('相同行', stats.equal, 'diff-same');
      if (typeof refs.diffDialog.showModal === 'function') {
        if (!refs.diffDialog.open) refs.diffDialog.showModal();
      } else {
        refs.diffDialog.setAttribute('open', 'open');
      }
    }

    function closeDiffDialog() {
      if (!refs.diffDialog) return;
      if (typeof refs.diffDialog.close === 'function' && refs.diffDialog.open) refs.diffDialog.close();
      else refs.diffDialog.removeAttribute('open');
    }

    refs.diffBtn.addEventListener('click', openDiffDialog);
    refs.diffCloseBtn.addEventListener('click', closeDiffDialog);
    refs.diffCloseBtn2.addEventListener('click', closeDiffDialog);
    refs.diffDialog.addEventListener('click', function (event) {
      if (event.target === refs.diffDialog) closeDiffDialog();
    });

    /* ----------------------------------------------------------------------
     * 图片区
     * -------------------------------------------------------------------- */

    var imageManager = new SL.ImageManager({
      dropZone: byId('imageDropZone'),
      empty: byId('imageEmpty'),
      preview: byId('imagePreview'),
      previewWrap: byId('imagePreviewWrap'),
      fileInput: byId('imageFileInput'),
      chooseBtn: byId('chooseImageBtn'),
      downloadBtn: byId('downloadImageBtn'),
      replaceBtn: byId('replaceImageBtn'),
      clearBtn: byId('clearImageBtn'),
      decodeBtn: refs.decodeImageBtn,
      toBase64Btn: refs.imageToBase64Btn,
      fromBase64Btn: refs.base64ToImageBtn,
      nameEl: byId('imageName'),
      dimsEl: byId('imageDimensions'),
      typeEl: byId('imageType'),
      sizeEl: byId('imageSize'),
      liveEl: byId('imageLive')
    }, { toast: SL.toast });

    var imageActionBusy = false;

    async function handleDecodeImageClick() {
      if (imageActionBusy) return;
      var image = imageManager.getImage();
      if (!image) {
        SL.toast('图片区还没有图片：请先选择、拖入或按 Ctrl + V 粘贴一张图片', 'warning');
        return;
      }
      imageActionBusy = true;
      var previousHtml = refs.decodeImageBtn.innerHTML;
      refs.decodeImageBtn.disabled = true;
      refs.base64ToImageBtn.disabled = true;
      refs.decodeImageBtn.innerHTML = SL.icon('qr') + '识别中…';
      try {
        var result = await SL.Images.decodeBarcode(image.dataUrl);
        applyProcessed(result.text);
        SL.toast('识别成功：' + result.formatLabel + '（' + result.engine + '），结果已写入 3 号“处理后数据”', 'success');
      } catch (error) {
        SL.toast(error && error.message ? error.message : String(error), 'error');
      } finally {
        imageActionBusy = false;
        refs.decodeImageBtn.innerHTML = previousHtml;
        imageManager.updateButtons();
      }
    }

    function handleImageToBase64Click() {
      if (imageActionBusy) return;
      var image = imageManager.getImage();
      if (!image) {
        SL.toast('图片区还没有图片：请先选择、拖入或按 Ctrl + V 粘贴一张图片', 'warning');
        return;
      }
      applyProcessed(image.dataUrl);
      SL.toast('图片已转换为 Base64 Data URL，并写入 3 号“处理后数据”（' + SL.num(image.dataUrl.length) + ' 个字符）', 'success');
    }

    async function handleBase64ToImageClick() {
      if (imageActionBusy) return;
      var fromOriginal = fields.original.value.trim();
      var fromProcessed = fields.processed.value.trim();
      var source = fromOriginal || fromProcessed;
      if (!source) {
        SL.toast('没有 Base64 源：请先在 2 号文本框（或 3 号框）放入图片 Base64 数据', 'warning');
        try { fields.original.focus({ preventScroll: true }); } catch (error) { /* ignore */ }
        return;
      }
      imageActionBusy = true;
      var previousHtml = refs.base64ToImageBtn.innerHTML;
      refs.base64ToImageBtn.disabled = true;
      refs.decodeImageBtn.disabled = true;
      refs.base64ToImageBtn.innerHTML = SL.icon('image') + '解析中…';
      try {
        await imageManager.loadFromBase64Text(source);
        SL.toast('Base64 已还原为图片并替换当前图片（来源：' + (fromOriginal ? '2 号原始数据' : '3 号处理后数据') + '，' + imageManager.describeDimensions(imageManager.getImage()) + '）', 'success');
      } catch (error) {
        SL.toast(error && error.message ? error.message : String(error), 'error');
      } finally {
        imageActionBusy = false;
        refs.base64ToImageBtn.innerHTML = previousHtml;
        imageManager.updateButtons();
      }
    }

    refs.decodeImageBtn.addEventListener('click', handleDecodeImageClick);
    refs.imageToBase64Btn.addEventListener('click', handleImageToBase64Click);
    refs.base64ToImageBtn.addEventListener('click', handleBase64ToImageClick);

    function handleGenerateFromText(kind) {
      try {
        var generated = kind === 'barcode'
          ? SL.Images.generateBarcode(fields.original.value)
          : SL.Images.generateQr(fields.original.value);
        imageManager.useGeneratedImage(generated);
        SL.toast(generated.notice, 'success');
      } catch (error) {
        SL.toast(error && error.message ? error.message : String(error), 'error');
      }
    }

    refs.textToQrBtn.addEventListener('click', function () { handleGenerateFromText('qrcode'); });
    refs.textToBarcodeBtn.addEventListener('click', function () { handleGenerateFromText('barcode'); });

    /* ----------------------------------------------------------------------
     * 全局快捷键
     * -------------------------------------------------------------------- */

    document.addEventListener('keydown', function (event) {
      if (event.defaultPrevented || event.isComposing) return;
      var mod = event.ctrlKey || event.metaKey;
      var key = String(event.key || '').toLowerCase();
      var target = event.target;

      if (mod && !event.altKey && key === 'f') {
        if (refs.diffDialog.open) return;
        event.preventDefault();
        setPaletteOpen(false);
        refs.searchInput.focus();
        refs.searchInput.select();
        return;
      }

      if (!mod || event.altKey) return;
      if (key !== 'z' && key !== 'y') return;

      var isMain = target === fields.helper || target === fields.original || target === fields.processed;
      var isEditable = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable);
      if (isEditable && !isMain) return;
      if (refs.diffDialog.open || composingField) return;

      if (key === 'y' || (key === 'z' && event.shiftKey)) {
        event.preventDefault();
        doRedo();
      } else if (key === 'z') {
        event.preventDefault();
        doUndo();
      }
    });

    /* 便于调试与自动化验收：只读式暴露核心实例 */
    SL.app = {
      search: search,
      history: history,
      imageManager: imageManager,
      state: state
    };
    document.documentElement.dataset.ready = 'true';
  }

  function boot() {
    try {
      init();
    } catch (error) {
      if (global.console && console.error) console.error('[StringLab] 初始化失败', error);
      if (SL && typeof SL.toast === 'function') {
        SL.toast('页面初始化失败：' + (error && error.message ? error.message : String(error)), 'error', { duration: 8000 });
      }
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(typeof window !== 'undefined' ? window : globalThis);
