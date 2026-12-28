/* 模板类别：文字转换（繁简 / 日文汉字、假名罗马音、平片假名、全半角） */
(function (global) {
  'use strict';

  var SL = global.SL;
  var C = 'text';

  SL.templates.defineCategory({
    id: C,
    title: '文字转换',
    desc: '繁简与日文汉字转换、平假名 / 片假名转罗马音、全半角切换',
    icon: 'languages',
    defaultOpen: false
  });

  /* ------------------------------------------------------------------------
   * 假名 → 罗马音（赫本式；长音符号 ー 按前一个元音连写）
   * ---------------------------------------------------------------------- */

  var ROMAJI_BASE = {
    'あ': 'a', 'い': 'i', 'う': 'u', 'え': 'e', 'お': 'o',
    'か': 'ka', 'き': 'ki', 'く': 'ku', 'け': 'ke', 'こ': 'ko',
    'さ': 'sa', 'し': 'shi', 'す': 'su', 'せ': 'se', 'そ': 'so',
    'た': 'ta', 'ち': 'chi', 'つ': 'tsu', 'て': 'te', 'と': 'to',
    'な': 'na', 'に': 'ni', 'ぬ': 'nu', 'ね': 'ne', 'の': 'no',
    'は': 'ha', 'ひ': 'hi', 'ふ': 'fu', 'へ': 'he', 'ほ': 'ho',
    'ま': 'ma', 'み': 'mi', 'む': 'mu', 'め': 'me', 'も': 'mo',
    'や': 'ya', 'ゆ': 'yu', 'よ': 'yo',
    'ら': 'ra', 'り': 'ri', 'る': 'ru', 'れ': 're', 'ろ': 'ro',
    'わ': 'wa', 'ゐ': 'wi', 'ゑ': 'we', 'を': 'o', 'ん': 'n',
    'が': 'ga', 'ぎ': 'gi', 'ぐ': 'gu', 'げ': 'ge', 'ご': 'go',
    'ざ': 'za', 'じ': 'ji', 'ず': 'zu', 'ぜ': 'ze', 'ぞ': 'zo',
    'だ': 'da', 'ぢ': 'ji', 'づ': 'zu', 'で': 'de', 'ど': 'do',
    'ば': 'ba', 'び': 'bi', 'ぶ': 'bu', 'べ': 'be', 'ぼ': 'bo',
    'ぱ': 'pa', 'ぴ': 'pi', 'ぷ': 'pu', 'ぺ': 'pe', 'ぽ': 'po',
    'ゔ': 'vu',
    'ぁ': 'a', 'ぃ': 'i', 'ぅ': 'u', 'ぇ': 'e', 'ぉ': 'o',
    'ゎ': 'wa', 'ゕ': 'ka', 'ゖ': 'ke', 'ゃ': 'ya', 'ゅ': 'yu', 'ょ': 'yo', 'ゟ': 'yori'
  };

  var ROMAJI_COMBOS = {
    'きゃ': 'kya', 'きゅ': 'kyu', 'きょ': 'kyo',
    'しゃ': 'sha', 'しゅ': 'shu', 'しょ': 'sho',
    'ちゃ': 'cha', 'ちゅ': 'chu', 'ちょ': 'cho',
    'にゃ': 'nya', 'にゅ': 'nyu', 'にょ': 'nyo',
    'ひゃ': 'hya', 'ひゅ': 'hyu', 'ひょ': 'hyo',
    'みゃ': 'mya', 'みゅ': 'myu', 'みょ': 'myo',
    'りゃ': 'rya', 'りゅ': 'ryu', 'りょ': 'ryo',
    'ぎゃ': 'gya', 'ぎゅ': 'gyu', 'ぎょ': 'gyo',
    'じゃ': 'ja', 'じゅ': 'ju', 'じょ': 'jo',
    'びゃ': 'bya', 'びゅ': 'byu', 'びょ': 'byo',
    'ぴゃ': 'pya', 'ぴゅ': 'pyu', 'ぴょ': 'pyo',
    'ぢゃ': 'ja', 'ぢゅ': 'ju', 'ぢょ': 'jo',
    'いぇ': 'ye',
    'うぃ': 'wi', 'うぇ': 'we', 'うぉ': 'wo',
    'ゔぁ': 'va', 'ゔぃ': 'vi', 'ゔぇ': 've', 'ゔぉ': 'vo',
    'ゔゃ': 'vya', 'ゔゅ': 'vyu', 'ゔょ': 'vyo',
    'ふぁ': 'fa', 'ふぃ': 'fi', 'ふぇ': 'fe', 'ふぉ': 'fo', 'ふゅ': 'fyu',
    'てぃ': 'ti', 'てゅ': 'tyu', 'でぃ': 'di', 'でゅ': 'dyu',
    'とぅ': 'tu', 'どぅ': 'du',
    'つぁ': 'tsa', 'つぃ': 'tsi', 'つぇ': 'tse', 'つぉ': 'tso',
    'くぁ': 'kwa', 'くぃ': 'kwi', 'くぇ': 'kwe', 'くぉ': 'kwo',
    'ぐぁ': 'gwa', 'ぐぃ': 'gwi', 'ぐぇ': 'gwe', 'ぐぉ': 'gwo',
    'すぃ': 'si', 'ずぃ': 'zi',
    'しぇ': 'she', 'じぇ': 'je', 'ちぇ': 'che',
    'きぇ': 'kye', 'ぎぇ': 'gye'
  };

  function isHiraganaChar(ch) {
    if (!ch) return false;
    var code = ch.charCodeAt(0);
    return (code >= 0x3041 && code <= 0x3096) || code === 0x309F;
  }

  function isKatakanaChar(ch) {
    if (!ch) return false;
    var code = ch.charCodeAt(0);
    return code >= 0x30A1 && code <= 0x30F6;
  }

  function scriptOf(ch) {
    if (isHiraganaChar(ch)) return 'hira';
    if (isKatakanaChar(ch)) return 'kata';
    return null;
  }

  function toHiraganaChar(ch) {
    if (!ch) return ch;
    var code = ch.charCodeAt(0);
    if (code >= 0x30A1 && code <= 0x30F6) return String.fromCharCode(code - 0x60);
    return ch;
  }

  function modeAllows(mode, script) {
    return mode === 'both' || mode === script;
  }

  function isSokuonChar(ch) {
    return ch === 'っ' || ch === 'ッ';
  }

  function lastVowel(romaji) {
    var match = /[aeiou](?=[^aeiou]*$)/.exec(romaji);
    return match ? match[0] : null;
  }

  function renderKanaUnit(chars, index, mode) {
    var ch = chars[index];
    var script = scriptOf(ch);
    if (!script || !modeAllows(mode, script)) return null;
    var next = chars[index + 1];
    if (next && scriptOf(next) === script) {
      var comboKey = toHiraganaChar(ch) + toHiraganaChar(next);
      if (Object.prototype.hasOwnProperty.call(ROMAJI_COMBOS, comboKey)) {
        return { romaji: ROMAJI_COMBOS[comboKey], consumed: 2, base: comboKey, script: script };
      }
    }
    var base = toHiraganaChar(ch);
    if (!Object.prototype.hasOwnProperty.call(ROMAJI_BASE, base)) return null;
    return { romaji: ROMAJI_BASE[base], consumed: 1, base: base, script: script };
  }

  /**
   * @param {string} text
   * @param {'hira'|'kata'|'both'} mode 只转换哪种假名
   */
  function kanaToRomaji(text, mode) {
    var chars = Array.from(String(text == null ? '' : text));
    var chosen = mode === 'hira' || mode === 'kata' ? mode : 'both';
    var out = '';
    var lastUnitVowel = null;
    var i = 0;
    while (i < chars.length) {
      var ch = chars[i];
      var chScript = scriptOf(ch);

      if (isSokuonChar(ch) && chScript && modeAllows(chosen, chScript)) {
        var j = i;
        while (j < chars.length && chars[j] === ch) j++;
        var after = renderKanaUnit(chars, j, chosen);
        if (after) {
          var geminate;
          if (after.romaji.indexOf('ch') === 0) geminate = 't';
          else if (/^[bcdfghjklmnpqrstvwxyz]/.test(after.romaji)) geminate = after.romaji.charAt(0);
          else geminate = '';
          out += geminate.repeat(j - i) + after.romaji;
          lastUnitVowel = lastVowel(after.romaji);
          i = j + after.consumed;
          continue;
        }
        out += ch;
        lastUnitVowel = null;
        i++;
        continue;
      }

      if (ch === 'ー' && chosen !== 'hira') {
        if (lastUnitVowel) out += lastUnitVowel;
        else out += ch;
        i++;
        continue;
      }

      var unit = renderKanaUnit(chars, i, chosen);
      if (unit) {
        var roman = unit.romaji;
        if (unit.base === 'ん') {
          var following = renderKanaUnit(chars, i + unit.consumed, chosen);
          if (following && /^[aeiouy]/i.test(following.romaji)) roman += "'";
        }
        out += roman;
        lastUnitVowel = lastVowel(roman);
        i += unit.consumed;
        continue;
      }

      out += ch;
      lastUnitVowel = null;
      i++;
    }
    return out;
  }

  function hiraganaToKatakana(text) {
    var out = '';
    for (var i = 0; i < text.length; i++) {
      var code = text.charCodeAt(i);
      out += code >= 0x3041 && code <= 0x3096 ? String.fromCharCode(code + 0x60) : text[i];
    }
    return out;
  }

  function katakanaToHiragana(text) {
    var out = '';
    for (var i = 0; i < text.length; i++) {
      var code = text.charCodeAt(i);
      out += code >= 0x30A1 && code <= 0x30F6 ? String.fromCharCode(code - 0x60) : text[i];
    }
    return out;
  }

  function fullToHalf(text) {
    var out = '';
    for (var i = 0; i < text.length; i++) {
      var code = text.charCodeAt(i);
      if (code === 0x3000) out += ' ';
      else if (code >= 0xFF01 && code <= 0xFF5E) out += String.fromCharCode(code - 0xFEE0);
      else out += text[i];
    }
    return out;
  }

  function halfToFull(text) {
    var out = '';
    for (var i = 0; i < text.length; i++) {
      var code = text.charCodeAt(i);
      if (text[i] === ' ') out += '\u3000';
      else if (code >= 0x21 && code <= 0x7E) out += String.fromCharCode(code + 0xFEE0);
      else out += text[i];
    }
    return out;
  }

  SL.TextTools = {
    kanaToRomaji: kanaToRomaji,
    hiraganaToKatakana: hiraganaToKatakana,
    katakanaToHiragana: katakanaToHiragana,
    fullToHalf: fullToHalf,
    halfToFull: halfToFull
  };

  function add(id, label, hint, run) {
    SL.templates.add(C, { id: id, label: label, hint: hint, run: run });
  }

  /* 繁简 / 日文汉字：OpenCC 词典本地加载 */
  [
    { id: 'cn-to-tw', label: '简体 → 繁体（台湾）', hint: 'OpenCC · 台湾正体', from: 'cn', to: 'tw', msg: '简体已转换为台湾繁体' },
    { id: 'cn-to-hk', label: '简体 → 繁体（香港）', hint: 'OpenCC · 香港繁体', from: 'cn', to: 'hk', msg: '简体已转换为香港繁体' },
    { id: 'tw-to-cn', label: '繁体（台湾）→ 简体', hint: 'OpenCC · tw → cn', from: 'tw', to: 'cn', msg: '台湾繁体已转换为简体' },
    { id: 'hk-to-cn', label: '繁体（香港）→ 简体', hint: 'OpenCC · hk → cn', from: 'hk', to: 'cn', msg: '香港繁体已转换为简体' },
    { id: 'jp-to-tw', label: '日文新字体 → 繁体', hint: 'OpenCC · jp → t（实验性词典）', from: 'jp', to: 'tw', msg: '日文新字体已转换为繁体（OpenCC 实验性词典）' },
    { id: 'jp-to-cn', label: '日文新字体 → 简体', hint: 'OpenCC · jp → cn', from: 'jp', to: 'cn', msg: '日文新字体已转换为简体' },
    { id: 'tw-to-jp', label: '繁体 → 日文新字体', hint: 'OpenCC · t → jp（实验性词典）', from: 'tw', to: 'jp', msg: '繁体已转换为日文新字体（OpenCC 实验性词典）' }
  ].forEach(function (item) {
    add(item.id, item.label, item.hint, function (ctx) {
      return { text: SL.openccConvert(item.from, item.to, ctx.text), message: item.msg };
    });
  });

  add('kana-romaji-hira', '平假名 → 罗马音', '仅转换平假名 · 长音 ー 保留', function (ctx) {
    return { text: kanaToRomaji(ctx.text, 'hira'), message: '平假名已转写为赫本式罗马音（不处理助词特殊读音）' };
  });

  add('kana-romaji-kata', '片假名 → 罗马音', '仅转换片假名 · 长音 ー 连写元音', function (ctx) {
    return { text: kanaToRomaji(ctx.text, 'kata'), message: '片假名已转写为赫本式罗马音（长音 ー 连写元音）' };
  });

  add('kana-romaji-both', '平 / 片假名 → 罗马音', '混合假名一起转写 · 长音 ー 连写', function (ctx) {
    return { text: kanaToRomaji(ctx.text, 'both'), message: '平假名与片假名已转写为赫本式罗马音（长音 ー 连写元音）' };
  });

  add('kata-to-hira', '片假名 → 平假名', '假名一一对应 · 长音符 ー 不变', function (ctx) {
    return { text: katakanaToHiragana(ctx.text), message: '片假名已转换为平假名' };
  });

  add('hira-to-kata', '平假名 → 片假名', '假名一一对应 · 促音与拗音同样转换', function (ctx) {
    return { text: hiraganaToKatakana(ctx.text), message: '平假名已转换为片假名' };
  });

  add('full-to-half', '全角 → 半角', '全角 ASCII 与全角空格', function (ctx) {
    return { text: fullToHalf(ctx.text), message: '全角 ASCII 与全角空格已转换为半角' };
  });

  add('half-to-full', '半角 → 全角', 'ASCII 可见字符与空格', function (ctx) {
    return { text: halfToFull(ctx.text), message: 'ASCII 可见字符与空格已转换为全角' };
  });
})(typeof window !== 'undefined' ? window : globalThis);
