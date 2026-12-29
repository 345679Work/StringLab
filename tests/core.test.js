/* StringLab 核心逻辑测试：无需浏览器，直接 node tests/core.test.js */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const nodeCrypto = require('node:crypto');

const root = path.join(__dirname, '..');
const sandbox = {
  console,
  TextEncoder,
  TextDecoder,
  atob,
  btoa,
  setTimeout,
  clearTimeout,
  requestAnimationFrame: (fn) => setTimeout(fn, 0),
  Intl
};
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
vm.createContext(sandbox);

function load(relativePath) {
  const full = path.join(root, relativePath);
  vm.runInContext(fs.readFileSync(full, 'utf8'), sandbox, { filename: full });
}

load('vendor/opencc.js');
load('js/common.js');
load('js/hash.js');
load('js/images.js');
load('js/diff.js');
load('js/search.js');
[
  'encoding.js', 'hash.js', 'quick-replace.js', 'lang-convert.js', 'code-style.js',
  'formatters.js', 'text.js', 'data.js'
].forEach((name) => load('js/templates/' + name));

const SL = sandbox.SL;
let passed = 0;
let failed = 0;

async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log('  ok   ' + name);
  } catch (error) {
    failed++;
    console.error('  FAIL ' + name);
    console.error('       ' + (error && error.stack ? error.stack.split('\n').slice(0, 4).join('\n       ') : error));
  }
}

function plain(value) {
  return JSON.parse(JSON.stringify(value));
}

async function runTemplate(key, original, extra) {
  const template = SL.templates.get(key);
  assert.ok(template, '模板不存在：' + key);
  const ctx = Object.assign({
    text: original,
    original: original,
    helper: '',
    processed: '',
    delimiters: [',', '\n']
  }, extra || {});
  return template.run(ctx);
}

(async () => {
  console.log('\n公共工具 / 编码');

  await test('字符计数按 Unicode code point，行数正确', () => {
    assert.equal(SL.countChars('a😀中'), 3);
    assert.equal(SL.countChars(''), 0);
    assert.equal(SL.countLines(''), 0);
    assert.equal(SL.countLines('a\nb'), 2);
    assert.equal(SL.countLines('a\n'), 2);
    assert.deepEqual(plain(SL.getCaretInfo('ab\ncd', 5)), { line: 2, column: 3 });
    assert.deepEqual(plain(SL.getCaretInfo('😀x', 2)), { line: 1, column: 2 });
  });

  await test('Base64 / Base64URL / Hex 的 UTF-8 往返', () => {
    const text = '你好, world! /?&=😀\n第二行';
    const b64 = SL.encodeBase64Utf8(text);
    assert.equal(SL.decodeBase64Utf8(b64), text);
    assert.equal(SL.decodeBase64Utf8(SL.encodeBase64Url(text)), text);
    assert.equal(SL.decodeBase64Url(SL.encodeBase64Url(text)), text);
    assert.equal(SL.encodeBase64Utf8('hello'), 'aGVsbG8=');
    assert.equal(SL.decodeUtf8Hex(SL.encodeUtf8Hex(text)), text);
    assert.equal(SL.encodeUtf8Hex('A中'), '41e4b8ad');
    assert.equal(SL.decodeUtf8Hex('41 e4 b8 ad'), 'A中');
    assert.throws(() => SL.decodeBase64Utf8('%%%'), /Base64/);
    assert.throws(() => SL.decodeUtf8Hex('abc'), /十六进制/);
  });

  await test('Unicode 转义往返（包含字面量反斜杠）', () => {
    const text = '中文 😀 \\u0041 \\n 和真实换行\nA\\B';
    const escaped = SL.encodeUnicodeEscapes(text);
    assert.ok(escaped.includes('\\u4e2d'));
    assert.equal(SL.decodeUnicodeEscapes(escaped), text);
    assert.equal(SL.decodeUnicodeEscapes('\\u{1F600}'), '😀');
    assert.equal(SL.decodeUnicodeEscapes('a\\\\u0041'), 'a\\u0041');
  });

  await test('HTML 实体编解码', () => {
    const text = `<div class="x">A & B '中' 😀</div>`;
    const encoded = SL.encodeHtmlEntities(text);
    assert.ok(encoded.includes('&lt;div'));
    assert.equal(SL.decodeHtmlEntities(encoded), text);
    assert.equal(SL.decodeHtmlEntities('&#x4e2d;&#25991;&amp;&lt;&gt;&quot;&#39;'), '中文&<>\"\'');
    assert.equal(SL.decodeHtmlEntities('&unknown;'), '&unknown;');
  });

  await test('OpenCC 繁简与日文新字体转换', () => {
    assert.equal(SL.openccConvert('cn', 'tw', '汉语'), '漢語');
    assert.equal(SL.openccConvert('tw', 'cn', '漢語'), '汉语');
    assert.equal(SL.openccConvert('jp', 'cn', '漢字変換'), '汉字变换');
    assert.equal(SL.openccConvert('tw', 'jp', '漢字轉換'), '漢字転換');
  });

  console.log('\n分词与数据运算');

  await test('tokenizeText 多分隔符、去空白、忽略空项', () => {
    assert.deepEqual(plain(SL.tokenizeText('a, b\n c,,d', [',', '\n'])), ['a', 'b', 'c', 'd']);
    assert.deepEqual(plain(SL.tokenizeText('a / b \\ c | d', ['/', '\\', '|'])), ['a', 'b', 'c', 'd']);
    assert.deepEqual(plain(SL.tokenizeText('a  b\t\tc', [' ', '\t'])), ['a', 'b', 'c']);
    assert.deepEqual(plain(SL.tokenizeText('  ,,\n ', [',', '\n'])), []);
    assert.deepEqual(plain(SL.tokenizeText('abc', [])), []);
  });

  await test('精确十进制求和与忽略非数字项', () => {
    assert.equal(SL.sumTokens(['0.1', '0.2']).value, '0.3');
    assert.deepEqual(plain(SL.sumTokens(['1', '2.50', '-1e2', 'abc'])), { value: '-96.5', count: 3, ignored: 1 });
    assert.equal(SL.sumTokens(['9007199254740993', '1']).value, '9007199254740994');
    assert.equal(SL.sumTokens(['-0', '0.00']).value, '0');
    assert.equal(SL.sumTokens(['.5', '1.']).value, '1.5');
    assert.equal(SL.sumTokens(['abc']).value, null);
    assert.equal(SL.sumTokens(['abc']).count, 0);
  });

  await test('自然排序（正序 / 倒序）', () => {
    assert.deepEqual(plain(SL.sortTokens(['10', '2', '1', 'a10', 'a2', 'a1'], 'asc')), ['1', '2', '10', 'a1', 'a2', 'a10']);
    assert.deepEqual(plain(SL.sortTokens(['10', '2', '1'], 'desc')), ['10', '2', '1']);
    assert.deepEqual(plain(SL.sortTokens(['-2', '1.5', '0.5'], 'asc')), ['-2', '0.5', '1.5']);
    assert.deepEqual(plain(SL.uniquePreserve(['a', 'b', 'a', 'c', 'b'])), ['a', 'b', 'c']);
  });

  console.log('\nThinkPHP dump 解析与多语言序列化');

  const phpDump = [
    '<pre>用户信息:array(5) {',
    '  ["name"]=>',
    '  string(8) "thinkphp"',
    '  ["enabled"]=>',
    '  bool(true)',
    '  ["score"]=>',
    '  float(98.5)',
    '  ["tags"]=>',
    '  array(2) {',
    '    [0]=>',
    '    string(1) "a"',
    '    [1]=>',
    '    string(1) "b"',
    '  }',
    '  ["meta"]=>',
    '  array(2) {',
    '    ["nil"]=>',
    '    NULL',
    '    ["nested"]=>',
    '    array(1) {',
    '      [2]=>',
    '      int(3)',
    '    }',
    '  }',
    '}</pre>'
  ].join('\n');

  await test('ThinkPHP 5.0 / 原生 var_dump 风格（含 HTML pre 外壳与 [key]=>）', () => {
    const parsed = plain(SL.LangConvert.parseThinkPhp(phpDump));
    assert.deepEqual(parsed, {
      name: 'thinkphp',
      enabled: true,
      score: 98.5,
      tags: ['a', 'b'],
      meta: { nil: null, nested: { '2': 3 } }
    });
  });

  await test('Xdebug / ThinkPHP 3.x 风格 array (size=N)（含嵌套、empty、布尔与多行字符串）', () => {
    const dump = [
      "array (size=5)",
      "  'name' => string 'thinkphp' (length=8)",
      "  'tags' => ",
      "    array (size=2)",
      "      0 => string 'a' (length=1)",
      "      1 => string 'b' (length=1)",
      "  'nothing' => ",
      "    array (size=0)",
      "      empty",
      "  'active' => boolean false",
      "  'ratio' => float 1.25",
      "  'bio' => string 'line1",
      "line2' (length=11)"
    ].join('\n');
    const parsed = plain(SL.LangConvert.parseThinkPhp(dump));
    assert.deepEqual(parsed, {
      name: 'thinkphp',
      tags: ['a', 'b'],
      nothing: [],
      active: false,
      ratio: 1.25,
      bio: 'line1\nline2'
    });
  });

  await test('ThinkPHP dump 引用标记 &：&array 按普通数组展开', async () => {
    const references = [
      'array(2) {',
      '  ["head"] => array(1) {',
      '    [0] => &array(4) {',
      '      ["ID"] => int(122809)',
      '      ["Name"] => string(6) "tester"',
      '      ["tags"] => &array(2) {',
      '        [0] => string(5) "alpha"',
      '        [1] => &array(2) {',
      '          [0] => NULL',
      '          [1] => string(4) "note"',
      '        }',
      '      }',
      '      ["status"] => array(1) {',
      '        [122809] => array(3) {',
      '          [0] => int(0)',
      '          [1] => NULL',
      '          [2] => int(1)',
      '        }',
      '      }',
      '    }',
      '  }',
      '  ["OrganizationName"] => string(12) "Fixture_Org!"',
      '}'
    ].join('\n');
    const parsed = plain(SL.LangConvert.parseThinkPhp(references));
    assert.equal(parsed.head[0].ID, 122809);
    assert.equal(parsed.head[0].Name, 'tester');
    assert.deepEqual(parsed.head[0].tags, ['alpha', [null, 'note']]);
    assert.deepEqual(parsed.head[0].status, { '122809': [0, null, 1] });
    assert.equal(parsed.OrganizationName, 'Fixture_Org!');
    const result = await runTemplate('lang/thinkphp-to-json', references);
    assert.deepEqual(JSON.parse(result.text), parsed);
  });

  await test('Symfony 风格 array:N [ ... ] 与无逗号分隔', () => {
    const dump = [
      'array:3 [',
      '  "name" => "thinkphp"',
      '  "nums" => array:3 [',
      '    0 => 1',
      '    1 => 2.5',
      '    2 => false',
      '  ]',
      '  "empty" => array:0 []',
      ']'
    ].join('\n');
    const parsed = plain(SL.LangConvert.parseThinkPhp(dump));
    assert.deepEqual(parsed, { name: 'thinkphp', nums: [1, 2.5, false], empty: [] });
  });

  await test('普通 PHP 数组语法与单引号转义', () => {
    const dump = "array('a' => array(1, 2.5, true, null), 'b' => 'it\\'s ok', 5 => 'x', 'y')";
    const parsed = plain(SL.LangConvert.parseThinkPhp(dump));
    assert.deepEqual(parsed, { a: [1, 2.5, true, null], b: "it's ok", '5': 'x', '6': 'y' });
  });

  await test('大整数保留为字符串，避免 JSON / JS 精度丢失', () => {
    const parsed = plain(SL.LangConvert.parseThinkPhp('array(1) { [0]=> int(9223372036854775807) }'));
    assert.deepEqual(parsed, ['9223372036854775807']);
  });

  await test('Xdebug 风格标签前缀与 HTML 实体', () => {
    const parsed = plain(SL.LangConvert.parseThinkPhp("<pre>debug:array (size=1)\n  'x' => string '&lt;b&gt;' (length=8)</pre>"));
    // DOM 解析会把 &lt; 还原为 <；剥离后 string 内容应保持原样
    assert.equal(typeof parsed.x, 'string');
  });

  await test('无效 ThinkPHP dump 给出可读错误', () => {
    assert.throws(() => SL.LangConvert.parseThinkPhp(''), /ThinkPHP dump 解析失败/);
    assert.throws(() => SL.LangConvert.parseThinkPhp('array(1) { [0]=> string(3) "abc"'), /ThinkPHP dump 解析失败/);
    assert.throws(() => SL.LangConvert.parseThinkPhp('hello world'), /ThinkPHP dump 解析失败/);
  });

  const sampleValue = {
    name: 'thinkphp',
    enabled: true,
    nil: null,
    count: 3,
    tags: ['a', 'b'],
    'content-type': 'text/plain',
    price: '$9.5',
    note: "it's\nline2"
  };

  await test('Python 字典 / 列表字面量', () => {
    const out = SL.LangConvert.toPython(sampleValue);
    assert.ok(out.includes('"name": "thinkphp"'));
    assert.ok(out.includes('"enabled": True'));
    assert.ok(out.includes('"nil": None'));
    assert.ok(out.includes('"content-type": "text/plain"'));
    assert.ok(out.includes('"tags": [\n        "a",\n        "b"\n    ]'));
    assert.ok(out.includes('"price": "$9.5"'));
  });

  await test('JavaScript 字面量（合法键省略引号、单引号字符串）', () => {
    const out = SL.LangConvert.toJavaScript(sampleValue);
    assert.ok(out.includes('  name: \'thinkphp\''));
    assert.ok(out.includes('  enabled: true'));
    assert.ok(out.includes('  nil: null'));
    assert.ok(out.includes("  'content-type': 'text/plain'"));
    assert.ok(out.includes("  note: 'it\\'s\\nline2'"));
    const evaluated = vm.runInNewContext('(' + out + ')');
    assert.deepEqual(plain(evaluated), sampleValue);
  });

  await test('PHP 数组字面量（=> 映射、变量转义）', () => {
    const out = SL.LangConvert.toPhp(sampleValue);
    assert.ok(out.includes('"name" => "thinkphp"'));
    assert.ok(out.includes('"enabled" => true'));
    assert.ok(out.includes('"nil" => null'));
    assert.ok(out.includes('"tags" => [\n        "a",\n        "b"\n    ]'));
    assert.ok(out.includes('"price" => "\\$9.5"'));
    assert.ok(out.includes('"note" => "it\'s\\nline2"'));
  });

  await test('Go 映射 / 切片字面量（interface{} 与尾逗号）', () => {
    const out = SL.LangConvert.toGo(sampleValue);
    assert.ok(out.startsWith('map[string]interface{}{\n'));
    assert.ok(out.includes('\t"name": "thinkphp",'));
    assert.ok(out.includes('\t"tags": []interface{}{'));
    assert.ok(out.includes('\t\t"a",\n\t\t"b",\n\t},'));
    assert.ok(out.includes('\t"nil": nil,'));
    assert.throws(() => SL.LangConvert.toPython(Infinity), /非有限/);
  });

  console.log('\n代码风格转换');

  await test('驼峰 / 下划线 / 大驼峰 / 短横线命名', () => {
    assert.equal(SL.CodeStyle.camelToSnake('parseHTTPResponse userID version2Update'), 'parse_http_response user_id version2_update');
    assert.equal(SL.CodeStyle.camelToKebab('userName HTTPServer'), 'user-name http-server');
    assert.equal(SL.CodeStyle.snakeToCamel('user_name, user_id'), 'userName, userId');
    assert.equal(SL.CodeStyle.snakeToPascal('user_name user-id'), 'UserName UserId');
    assert.equal(SL.CodeStyle.snakeToCamel('_private_field_'), '_privateField_');
    assert.equal(SL.CodeStyle.camelToSnake('你好 userName！'), '你好 user_name！');
  });

  await test('Tab 与 4 个空格互换', () => {
    assert.equal(SL.CodeStyle.tabsToSpaces('a\tb\t\tc'), 'a    b        c');
    assert.equal(SL.CodeStyle.spacesToTabs('a    b        c'), 'a\tb\t\tc');
  });

  await test('左花括号另起一行并保护字符串、注释与正则量词', () => {
    const input = [
      'function demo() {',
      '  if (x) {',
      '    const s = "a { b }"; // comment {',
      '    const r = /a{2}/;',
      '    return { ok: true };',
      '  } else {',
      '    return "ok";',
      '  }',
      '}'
    ].join('\n');
    const output = SL.CodeStyle.bracesToNewLine(input);
    assert.equal(output, [
      'function demo()',
      '{',
      '  if (x)',
      '  {',
      '    const s = "a { b }"; // comment {',
      '    const r = /a{2}/;',
      '    return',
      '    { ok: true };',
      '  } else',
      '  {',
      '    return "ok";',
      '  }',
      '}'
    ].join('\n'));
    const back = SL.CodeStyle.bracesToLineEnd(output);
    assert.equal(back, input);
  });

  await test('已有行尾注释时不会把花括号并入注释', () => {
    const input = 'if (x) { // note\n  foo();\n}';
    const output = SL.CodeStyle.bracesToNewLine(input);
    assert.ok(output.includes('\n{ // note'));
    const back = SL.CodeStyle.bracesToLineEnd(output);
    assert.equal(back, input);
  });

  console.log('\n文字转换');

  await test('假名转罗马音：促音、拗音、长音、ん 分隔', () => {
    const K = SL.TextTools.kanaToRomaji;
    assert.equal(K('こんにちは', 'hira'), 'konnichiha');
    assert.equal(K('きょう', 'hira'), 'kyou');
    assert.equal(K('がっこう', 'hira'), 'gakkou');
    assert.equal(K('まっちゃ', 'hira'), 'matcha');
    assert.equal(K('しんよう', 'hira'), "shin'you");
    assert.equal(K('コーヒー', 'kata'), 'koohii');
    assert.equal(K('パーティー', 'kata'), 'paatii');
    assert.equal(K('シャンプー', 'kata'), 'shanpuu');
    assert.equal(K('こんにちは コーヒー', 'both'), 'konnichiha koohii');
    assert.equal(K('こんにちは コーヒー', 'hira'), 'konnichiha コーヒー');
    assert.equal(K('こんにちは コーヒー', 'kata'), 'こんにちは koohii');
    assert.equal(K('カタカナ・ひらがな', 'both'), 'katakana・hiragana');
    assert.equal(K('ヴァイオリン', 'kata'), 'vaiorin');
    assert.equal(K('ファイル', 'kata'), 'fairu');
  });

  await test('平假名 / 片假名互换与全半角转换', () => {
    assert.equal(SL.TextTools.katakanaToHiragana('コーヒー・テスト'), 'こーひー・てすと');
    assert.equal(SL.TextTools.hiraganaToKatakana('こんにちは、世界'), 'コンニチハ、世界');
    assert.equal(SL.TextTools.fullToHalf('ＡＢＣ１２３　！？'), 'ABC123 !?');
    assert.equal(SL.TextTools.halfToFull('ABC123 !?'), 'ＡＢＣ１２３　！？');
  });

  console.log('\n模板注册表与模板执行');

  await test('八类模板全部注册，ID 不重复', () => {
    assert.equal(SL.templates.categories().length, 8);
    const ids = SL.templates.categories().map((cat) => cat.id);
    assert.deepEqual(plain(ids), ['encoding', 'hash', 'quick', 'lang', 'code-style', 'formatters', 'text', 'data']);
    assert.equal(SL.templates.count(), 12 + 5 + 4 + 6 + 8 + 8 + 14 + 9);
  });

  await test('编码类模板往返', async () => {
    const text = '你好, world! /?&=😀\n第二行';
    let r = await runTemplate('encoding/url-encode', text);
    r = await runTemplate('encoding/url-decode', r.text);
    assert.equal(r.text, text);
    r = await runTemplate('encoding/base64-encode', text);
    assert.equal((await runTemplate('encoding/base64-decode', r.text)).text, text);
    r = await runTemplate('encoding/base64url-encode', text);
    assert.equal((await runTemplate('encoding/base64url-decode', r.text)).text, text);
    r = await runTemplate('encoding/hex-encode', text);
    assert.equal((await runTemplate('encoding/hex-decode', r.text)).text, text);
    r = await runTemplate('encoding/unicode-encode', text);
    assert.equal((await runTemplate('encoding/unicode-decode', r.text)).text, text);
    r = await runTemplate('encoding/html-encode', text);
    assert.equal((await runTemplate('encoding/html-decode', r.text)).text, text);
    await assert.rejects(() => runTemplate('encoding/url-decode', '%E4%ZZ'), /URL 解码失败/);
  });

  await test('哈希模板：MD5 / SHA-1 / SHA-256 / SHA-384 / SHA-512 与 Node crypto 一致', async () => {
    const samples = ['abc', '你好, 😀 hash\n第二行', '', 'a'.repeat(1000)];
    for (const name of ['md5', 'sha1', 'sha256', 'sha384', 'sha512']) {
      for (const text of samples) {
        const expected = nodeCrypto.createHash(name).update(text, 'utf8').digest('hex');
        assert.equal(SL.Hash[name](text), expected, name + ' 摘要应与 Node crypto 一致');
        assert.equal((await runTemplate('hash/' + name, text)).text, expected, name + ' 模板输出应正确');
      }
    }
  });

  await test('快速搜索 / 替换模板', async () => {
    let r = await runTemplate('quick/ai-commas-to-lines', '1girl\\, solo, smile\\, masterpiece,');
    assert.equal(r.text, '1girl\nsolo\nsmile\nmasterpiece');
    r = await runTemplate('quick/ai-lines-to-commas', '1girl\nsolo\\nsmile, masterpiece\n');
    assert.equal(r.text, '1girl, solo, smile, masterpiece');
    r = await runTemplate('quick/extract-seed', 'A: Seed: 1234567890; B seed=42; seed_id: 555; seed-number 666; 种子： 777; seedNumber 888; fake seedless 999');
    assert.equal(r.text, '1234567890\n42\n555\n666\n777\n888');
    r = await runTemplate('quick/extract-numeric-id', 'id=123456, n=123, code 9876543210 and 123456');
    assert.equal(r.text, '123456\n9876543210\n123456');
    await assert.rejects(() => runTemplate('quick/extract-seed', 'no seed here'), /未找到种子号/);
    await assert.rejects(() => runTemplate('quick/extract-numeric-id', 'abc 12'), /未找到数字 ID/);
  });

  await test('语言转换模板（统一 JSON → 各语言）', async () => {
    const json = '{"name":"thinkphp","ok":true,"list":[1,2]}';
    let r = await runTemplate('lang/json-to-python', json);
    assert.ok(r.text.includes('"name": "thinkphp"'));
    assert.ok(r.text.includes('"ok": True'));
    r = await runTemplate('lang/json-to-javascript', json);
    assert.ok(r.text.includes("name: 'thinkphp'"));
    r = await runTemplate('lang/json-to-php', json);
    assert.ok(r.text.includes('"name" => "thinkphp"'));
    r = await runTemplate('lang/json-to-go', json);
    assert.ok(r.text.includes('map[string]interface{}{'));
    r = await runTemplate('lang/thinkphp-to-json', "array(2) {\n  [\"a\"]=> int(1)\n  [\"b\"]=> array(1) { [0]=> string(1) \"x\" }\n}");
    assert.deepEqual(JSON.parse(r.text), { a: 1, b: ['x'] });
    await assert.rejects(() => runTemplate('lang/json-to-python', '{bad json}'), /JSON 解析失败/);
  });

  await test('浏览器请求 / 响应头 → JSON：请求行、状态行、重复 Header、伪 Header 与折行', async () => {
    const request = [
      'GET /api/member/get_info HTTP/1.1',
      'Accept: */*',
      'Accept-Encoding: gzip, deflate, br, zstd',
      'Accept-Language: zh-CN,zh;q=0.9',
      'Cache-Control: no-cache',
      'Connection: keep-alive',
      'Host: jandan.net',
      'Pragma: no-cache',
      'Referer: https://jandan.net/',
      'Sec-Fetch-Dest: empty',
      'Sec-Fetch-Mode: cors',
      'Sec-Fetch-Site: same-origin',
      'User-Agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36',
      'sec-ch-ua: "Google Chrome";v="159", "Not/A)Brand";v="8", "Chromium";v="159"',
      'sec-ch-ua-mobile: ?0',
      'sec-ch-ua-platform: "Windows"',
      'x-requested-with: XMLHttpRequest'
    ].join('\n');
    const parsed = plain(SL.LangConvert.parseHttpHeaders(request));
    assert.equal(parsed.method, 'GET');
    assert.equal(parsed.url, '/api/member/get_info');
    assert.equal(parsed.httpVersion, 'HTTP/1.1');
    assert.equal(Object.keys(parsed.headers).length, 16);
    assert.equal(parsed.headers.Host, 'jandan.net');
    assert.equal(parsed.headers['sec-ch-ua'], '"Google Chrome";v="159", "Not/A)Brand";v="8", "Chromium";v="159"');
    assert.equal(parsed.headers.Referer, 'https://jandan.net/');
    assert.equal(parsed.headers['x-requested-with'], 'XMLHttpRequest');
    const requestJson = await runTemplate('lang/headers-to-json', request);
    assert.deepEqual(JSON.parse(requestJson.text), parsed);
    assert.match(requestJson.message, /请求头.*16 个 Header/);

    const response = 'HTTP/1.1 200 OK\nContent-Type: text/html; charset=utf-8\nSet-Cookie: a=1; Path=/\nSet-Cookie: b=2; Path=/\nX-Test: one\r\n';
    const parsedResponse = plain(SL.LangConvert.parseHttpHeaders(response));
    assert.equal(parsedResponse.statusCode, 200);
    assert.equal(parsedResponse.statusText, 'OK');
    assert.equal(parsedResponse.headers['Content-Type'], 'text/html; charset=utf-8');
    assert.deepEqual(parsedResponse.headers['Set-Cookie'], ['a=1; Path=/', 'b=2; Path=/']);

    const onlyHeaders = plain(SL.LangConvert.parseHttpHeaders('Host: example.com\nAccept: */*\nEmpty:\n'));
    assert.equal(onlyHeaders.method, undefined);
    assert.equal(onlyHeaders.headers.Host, 'example.com');
    assert.equal(onlyHeaders.headers.Empty, '');

    const h2 = plain(SL.LangConvert.parseHttpHeaders(':authority: example.com\n:method: GET\n:path: /\n:scheme: https\nuser-agent: test\n'));
    assert.equal(h2.headers[':authority'], 'example.com');
    assert.equal(h2.headers[':path'], '/');
    assert.equal(h2.headers['user-agent'], 'test');

    const folded = plain(SL.LangConvert.parseHttpHeaders('HTTP/1.1 200 OK\nX-Long: first\n  second\n\tthird\n'));
    assert.equal(folded.headers['X-Long'], 'first second third');

    assert.throws(() => SL.LangConvert.parseHttpHeaders(''), /为空/);
    assert.throws(() => SL.LangConvert.parseHttpHeaders('GET / HTTP/1.1\nbroken line'), /第 2 行/);
    assert.throws(() => SL.LangConvert.parseHttpHeaders('HTTP/1.1 200 OK'), /没有识别到任何 Header/);
  });

  await test('代码风格 / JSON 格式化模板', async () => {
    assert.equal((await runTemplate('code-style/camel-to-snake', 'userName')).text, 'user_name');
    assert.equal((await runTemplate('code-style/spaces-to-tabs', 'a    b')).text, 'a\tb');
    const json = '{"b":1,"a":{"d":true,"c":[1,2]}}';
    assert.equal((await runTemplate('formatters/json-format-4', json)).text, JSON.stringify(JSON.parse(json), null, 4));
    assert.equal((await runTemplate('formatters/json-format-2', json)).text, JSON.stringify(JSON.parse(json), null, 2));
    assert.equal((await runTemplate('formatters/json-minify', JSON.stringify(JSON.parse(json), null, 4))).text, JSON.stringify(JSON.parse(json)));
    const sorted = (await runTemplate('formatters/json-sort-keys', json)).text;
    assert.deepEqual(Object.keys(JSON.parse(sorted)), ['a', 'b']);
    assert.deepEqual(Object.keys(JSON.parse(sorted).a), ['c', 'd']);
    await assert.rejects(() => runTemplate('formatters/json-format-4', ' '), /原始数据为空/);
  });

  await test('文字转换模板', async () => {
    assert.equal((await runTemplate('text/cn-to-tw', '汉语')).text, '漢語');
    assert.equal((await runTemplate('text/tw-to-cn', '漢語')).text, '汉语');
    assert.equal((await runTemplate('text/jp-to-cn', '漢字変換')).text, '汉字变换');
    assert.equal((await runTemplate('text/kana-romaji-hira', 'こんにちは')).text, 'konnichiha');
    assert.equal((await runTemplate('text/kana-romaji-kata', 'コーヒー')).text, 'koohii');
    assert.equal((await runTemplate('text/kata-to-hira', 'テスト')).text, 'てすと');
    assert.equal((await runTemplate('text/half-to-full', 'ABC abc')).text, 'ＡＢＣ　ａｂｃ');
  });

  await test('数据处理模板与分隔符、辅助框集合运算', async () => {
    assert.equal((await runTemplate('data/sum', '1, 2.5\n-0.5, abc', { delimiters: [',', '\n'] })).text, '3');
    assert.equal((await runTemplate('data/unique', 'a,b,a,c,b', { delimiters: [','] })).text, 'a\nb\nc');
    assert.equal((await runTemplate('data/sort-asc', '10,2,1', { delimiters: [','] })).text, '1\n2\n10');
    assert.equal((await runTemplate('data/sort-desc', '10,2,1', { delimiters: [','] })).text, '10\n2\n1');
    assert.equal((await runTemplate('data/intersection', 'a,b,c,b', { helper: 'b,c,d', delimiters: [','] })).text, 'b\nc');
    assert.equal((await runTemplate('data/union', 'a,b', { helper: 'b,c', delimiters: [','] })).text, 'a\nb\nc');
    assert.equal((await runTemplate('data/difference', 'a,b,c,b', { helper: 'b', delimiters: [','] })).text, 'a\nc');
    await assert.rejects(() => runTemplate('data/sum', '1,2', { delimiters: [] }), /尚未选择分隔符/);
    await assert.rejects(() => runTemplate('data/intersection', 'a,b', { helper: '', delimiters: [','] }), /辅助文本框没有可用数据项/);
    await assert.rejects(() => runTemplate('data/difference', 'abc', { helper: ',', delimiters: [','] }), /辅助文本框没有可用数据项/);
    const emptySum = await runTemplate('data/sum', 'a,b', { delimiters: [','] }).then(() => null, (error) => error);
    assert.match(emptySum.message, /没有可求和的数值/);
  });

  await test('数据处理：删除空行与删除行收尾空格', async () => {
    assert.equal((await runTemplate('data/remove-empty-lines', 'a\n\n  \n\tb \r\nc')).text, 'a\n\tb \nc');
    assert.equal((await runTemplate('data/remove-empty-lines', '\n \n\t\n')).text, '');
    assert.equal((await runTemplate('data/trim-line-end-spaces', 'a  \n  \nb\t\t\nc \r\nd\t\r\n')).text, 'a\n\nb\nc\r\nd\r\n');
    assert.equal((await runTemplate('data/trim-line-end-spaces', 'no trailing spaces')).text, 'no trailing spaces');
  });

  await test('字符串生成二维码 / 条形码的输入校验', async () => {
    assert.throws(() => SL.Images.generateQr(''), /原始数据为空/);
    assert.throws(() => SL.Images.generateQr('  \n '), /原始数据为空/);
    assert.throws(() => SL.Images.generateBarcode('中文'), /仅支持 ASCII/);
    assert.throws(() => SL.Images.generateBarcode('x'.repeat(121)), /内容过长/);
    assert.throws(() => SL.Images.generateBarcode('   '), /原始数据为空/);
  });

  console.log('\n历史记录与替换展开');

  await test('History 提交 / 撤销 / 重做 / 清除 redo / 上限', () => {
    const h = new SL.History(3);
    h.reset({ helper: '', original: 'a', processed: '' });
    assert.equal(h.canUndo(), false);
    assert.equal(h.commit({ helper: '', original: 'a', processed: '' }), false);
    assert.equal(h.commit({ helper: '', original: 'b', processed: '' }), true);
    assert.equal(h.commit({ helper: '', original: 'c', processed: '' }), true);
    assert.equal(h.undo().original, 'b');
    assert.equal(h.undo().original, 'a');
    assert.equal(h.canUndo(), false);
    assert.equal(h.redo().original, 'b');
    assert.equal(h.commit({ helper: 'x', original: 'b', processed: '' }), true);
    assert.equal(h.canRedo(), false);
    h.commit({ helper: 'y', original: 'b', processed: '' });
    h.commit({ helper: 'z', original: 'b', processed: '' });
    assert.equal(h.undoStack.length, 3);
    assert.equal(h.undo().helper, 'y');
    assert.equal(h.undo().helper, 'x');
    assert.equal(h.undo().original, 'b');
    assert.equal(h.canUndo(), false);
  });

  await test('正则替换展开：捕获组、命名组、$$、$&、前后文', () => {
    const text = 'item-42 tail';
    const m = /(\w+)-(\d+)/.exec(text);
    assert.equal(SL.expandReplacement(m, '$2:$1', text), '42:item');
    assert.equal(SL.expandReplacement(m, '$$ $&', text), '$ item-42');
    assert.equal(SL.expandReplacement(m, "$`|$'", text), '| tail');
    assert.equal(SL.expandReplacement(m, '$3-$1', text), '$3-item');
    assert.equal(SL.expandReplacement(m, '$10', text), 'item0');
    const named = /(?<word>\w+)-(?<num>\d+)/.exec(text);
    assert.equal(SL.expandReplacement(named, '$<num>+$<word>', text), '42+item');
    assert.equal(SL.expandReplacement(named, '$<missing>!', text), '!');
    assert.equal(SL.expandReplacement(m, '$<word>', text), '$<word>');
  });

  console.log('\n差异算法');

  function applyOps(ops, a, b) {
    const left = [];
    const right = [];
    ops.forEach((op) => {
      if (op.op === 'equal') {
        assert.equal(a[op.aIndex], b[op.bIndex]);
        left.push(a[op.aIndex]);
        right.push(b[op.bIndex]);
      } else if (op.op === 'delete') {
        left.push(a[op.aIndex]);
      } else {
        right.push(b[op.bIndex]);
      }
    });
    return { left, right };
  }

  await test('Myers 序列差分可还原原序列，并覆盖随机样例', () => {
    const cases = [
      [[], []], [[], ['a']], [['a'], []], [['a', 'b', 'c'], ['a', 'b', 'c']],
      [['a', 'b', 'c'], ['a', 'x', 'c']], [['a', 'b', 'c', 'd'], ['b', 'x', 'd', 'e']],
      [['x', 'a', 'b'], ['a', 'y', 'b', 'z']]
    ];
    const alphabet = ['a', 'b', 'c', 'd', 'e'];
    let seed = 1234567;
    function rnd() { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }
    for (let t = 0; t < 120; t++) {
      const a = Array.from({ length: Math.floor(rnd() * 9) }, () => alphabet[Math.floor(rnd() * alphabet.length)]);
      const b = Array.from({ length: Math.floor(rnd() * 9) }, () => alphabet[Math.floor(rnd() * alphabet.length)]);
      cases.push([a, b]);
    }
    cases.forEach(([a, b]) => {
      const ops = SL.diffSequences(a, b, (x, y) => x === y, 1000);
      const { left, right } = applyOps(ops, a, b);
      assert.deepEqual(left, a);
      assert.deepEqual(right, b);
    });
  });

  await test('diffInline：部分相同时标记具体差异，完全不同时 hasCommon=false', () => {
    const similar = SL.diffInline('line two', 'line 2');
    assert.equal(similar.hasCommon, true);
    assert.equal(similar.leftSegs.map((s) => s.text).join(''), 'line two');
    assert.equal(similar.rightSegs.map((s) => s.text).join(''), 'line 2');
    assert.ok(similar.leftSegs.some((s) => s.type === 'del'));
    assert.ok(similar.rightSegs.some((s) => s.type === 'add'));
    const different = SL.diffInline('abc', 'XYZ');
    assert.equal(different.hasCommon, false);
    assert.equal(different.leftSegs.map((s) => s.text).join(''), 'abc');
    assert.equal(different.rightSegs.map((s) => s.text).join(''), 'XYZ');
    assert.deepEqual(plain(SL.diffInline('相同', '相同')), { leftSegs: [{ type: 'same', text: '相同' }], rightSegs: [{ type: 'same', text: '相同' }], hasCommon: true });
  });

  await test('diffLines：行对齐、修改行配对与统计', () => {
    const left = 'line one\nline two\nline three\nold only\nsame end';
    const right = 'line one\nline 2\nline three\nnew only\nsame end';
    const result = SL.diffLines(left, right);
    assert.deepEqual(plain(result.stats), { equal: 3, modified: 2, removed: 0, added: 0 });
    assert.deepEqual(plain(result.rows.map((row) => row.type)), ['equal', 'modified', 'equal', 'modified', 'equal']);
    assert.equal(result.rows[1].inline.hasCommon, true);
    assert.equal(result.rows[1].left.no, 2);
    assert.equal(result.rows[1].right.no, 2);

    const unbalanced = SL.diffLines('a\nb\nc', 'a\nx');
    assert.deepEqual(plain(unbalanced.stats), { equal: 1, modified: 1, removed: 1, added: 0 });
    assert.deepEqual(plain(unbalanced.rows.map((row) => row.type)), ['equal', 'modified', 'removed']);
    assert.equal(unbalanced.rows[2].left.text, 'c');
    assert.equal(unbalanced.rows[2].right, null);

    const added = SL.diffLines('a', 'a\nb\nc');
    assert.deepEqual(plain(added.stats), { equal: 1, modified: 0, removed: 0, added: 2 });
    assert.deepEqual(plain(added.rows.map((row) => row.type)), ['equal', 'added', 'added']);
    assert.deepEqual(plain(SL.diffLines('', '').stats), { equal: 0, modified: 0, removed: 0, added: 0 });
    assert.deepEqual(plain(SL.diffLines('', 'x\ny').stats), { equal: 0, modified: 0, removed: 0, added: 2 });
  });

  console.log('\n----------------------------------------');
  console.log(`通过 ${passed} 项，失败 ${failed} 项`);
  process.exitCode = failed ? 1 : 0;
})();
