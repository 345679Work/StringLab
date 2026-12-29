#!/usr/bin/env node
/*
 * StringLab 文档截图生成器（开发工具，不参与页面运行）
 *
 * 用法（在 tools 目录）：
 *   npm install
 *   npm run shots
 *   npm run shots -- --only desktop-dark,palette-open
 *   npm run shots -- --out .capture-test
 *
 * 默认使用系统已安装的 Chrome（Playwright channel=chrome），通过 --hide-scrollbars
 * 等固定参数生成 docs/ 下的 12 张预览图。每个场景使用独立浏览器上下文与本地 HTTP
 * 服务，因此颜色风格、本地偏好和示例内容都不会互相污染。
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const TOOL_DIR = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(TOOL_DIR, '..');
const DEFAULT_OUT = path.join(PROJECT_ROOT, 'docs');
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
  '.woff2': 'font/woff2'
};

const SAMPLE_ORIGINAL = ['header', 'alpha one', 'alpha two', 'same line', 'old value', 'keep'].join('\n');
const SAMPLE_PROCESSED = ['header', 'alpha one', 'alpha two', 'same line', 'new value', 'keep'].join('\n');
const DIFF_HELPER = ['header', 'alpha one', 'alpha two', 'same line', 'aaa', 'old value', '', 'keep'].join('\n');
const DIFF_ORIGINAL = ['header', 'alpha two', 'same line', 'BBB', 'new value', 'extra', 'keep'].join('\n');

function usage() {
  return [
    'StringLab 文档截图工具',
    '',
    '用法：',
    '  npm run shots',
    '  npm run shots -- --only desktop-dark,palette-open',
    '  npm run shots -- --out .capture-test',
    '  node capture-docs.mjs --list',
    '',
    '选项：',
    '  --only <a,b>    只生成指定场景（逗号分隔，场景名见 --list）',
    '  --out <dir>     输出目录；默认是仓库的 docs/',
    '  --list          列出全部场景后退出',
    '  --headed        显示浏览器窗口（调试用，截图仍会保存）',
    '  --help          显示本帮助',
    '',
    '环境变量：',
    '  CHROME_PATH     指定 Chrome / Chromium 可执行文件',
    '  CHROME_CHANNEL  指定 Playwright channel（默认 chrome；例如 msedge）',
    '',
    '首次使用前在 tools/ 目录执行一次 npm install；运行时页面本身不需要 Node。'
  ].join('\n');
}

function parseArgs(argv) {
  const parsed = { only: null, out: null, list: false, headed: false, help: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') parsed.help = true;
    else if (arg === '--list') parsed.list = true;
    else if (arg === '--headed') parsed.headed = true;
    else if (arg === '--only' || arg.startsWith('--only=')) {
      const value = arg === '--only' ? argv[++i] : arg.slice('--only='.length);
      if (!value) throw new Error('--only 需要逗号分隔的场景名');
      parsed.only = value.split(',').map((name) => name.trim()).filter(Boolean);
    } else if (arg === '--out' || arg.startsWith('--out=')) {
      const value = arg === '--out' ? argv[++i] : arg.slice('--out='.length);
      if (!value) throw new Error('--out 需要输出目录');
      parsed.out = value;
    } else {
      throw new Error('未知参数：' + arg + '\n使用 --help 查看用法');
    }
  }
  return parsed;
}

function startServer(rootDir) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      let urlPath;
      try {
        urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
      } catch (error) {
        res.writeHead(400);
        res.end('bad request');
        return;
      }
      const relative = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
      const filePath = path.resolve(rootDir, relative);
      if (filePath !== rootDir && !filePath.startsWith(rootDir + path.sep)) {
        res.writeHead(403);
        res.end('forbidden');
        return;
      }
      fs.readFile(filePath, (error, data) => {
        if (error) {
          res.writeHead(404);
          res.end('not found');
          return;
        }
        res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream' });
        res.end(data);
      });
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      resolve({ server, url: `http://127.0.0.1:${server.address().port}/` });
    });
  });
}

async function launchBrowser(options) {
  const launchOptions = {
    headless: !options.headed,
    args: ['--hide-scrollbars', '--force-color-profile=srgb', '--disable-gpu']
  };
  if (process.env.CHROME_PATH) launchOptions.executablePath = process.env.CHROME_PATH;
  else launchOptions.channel = process.env.CHROME_CHANNEL || 'chrome';
  try {
    return await chromium.launch(launchOptions);
  } catch (error) {
    throw new Error(
      '无法启动浏览器：' + (error && error.message ? error.message : String(error)) +
      '\n请确认已安装 Chrome，或用 CHROME_PATH / CHROME_CHANNEL 指定可用的 Chrome / Edge。'
    );
  }
}

async function removeToasts(page) {
  await page.evaluate(() => {
    document.querySelectorAll('#toastRegion .toast').forEach((toast) => toast.remove());
  });
}

async function resetTemplateScroll(page) {
  await page.evaluate(() => {
    const scroller = document.getElementById('templateCategories');
    if (scroller) scroller.scrollTop = 0;
  });
}

async function openPalette(page) {
  if (await page.evaluate(() => document.getElementById('palettePanel').hidden)) {
    await page.locator('#paletteToggle').click();
    await page.waitForSelector('#palettePanel:not([hidden])');
    await page.waitForTimeout(120);
  }
}

async function closePalette(page) {
  if (!(await page.evaluate(() => document.getElementById('palettePanel').hidden))) {
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => document.getElementById('palettePanel').hidden);
  }
}

async function populateQuick(page) {
  const encoding = page.locator('.tpl-cat[data-category="encoding"]');
  if (await encoding.getAttribute('data-open') !== 'true') {
    await encoding.locator('.tpl-cat-head').click();
    await page.waitForTimeout(150);
  }
  await page.locator('#originalText').fill('hello world');
  await page.locator('.tpl-cat .tpl-btn[data-template="encoding/url-encode"]').click();
  await page.waitForFunction(() => document.getElementById('processedText').value === 'hello%20world');
  await page.locator('.tpl-cat .tpl-fav-btn[data-template="encoding/url-encode"]').click();
  await page.waitForFunction(() => document.querySelectorAll('.tpl-quick-group[data-quick="favorites"] .tpl-quick-items .tpl-btn').length === 1);
  await page.waitForTimeout(100);
  await page.locator('#originalText').fill('abc');
  await page.locator('.tpl-cat .tpl-btn[data-template="encoding/base64-encode"]').click();
  await page.waitForFunction(() => document.getElementById('processedText').value === 'YWJj');
  await page.locator('.tpl-cat .tpl-fav-btn[data-template="encoding/base64-encode"]').click();
  await page.waitForFunction(() => document.querySelectorAll('.tpl-quick-group[data-quick="favorites"] .tpl-quick-items .tpl-btn').length === 2);
  await page.waitForTimeout(160);
  await removeToasts(page);
}

async function chooseStyle(page, tone, styleId) {
  await openPalette(page);
  await page.locator(`.style-btn[data-tone="${tone}"][data-style="${styleId}"]`).click();
  await page.waitForFunction(
    ({ tone, styleId }) => document.documentElement.dataset[tone === 'light' ? 'lightStyle' : 'darkStyle'] === styleId,
    { tone, styleId }
  );
  await page.waitForTimeout(200);
  await closePalette(page);
  await removeToasts(page);
}

async function toggleDesaturate(page) {
  await openPalette(page);
  await page.locator('#desaturateToggle').click();
  await page.waitForFunction(() => document.getElementById('desaturateToggle').getAttribute('aria-checked') === 'true');
  await page.waitForTimeout(300);
  await closePalette(page);
  await removeToasts(page);
}

async function fillSample(page, options) {
  const opts = options || {};
  if (opts.helper !== undefined) {
    if (!(await page.evaluate(() => document.getElementById('textGrid').classList.contains('helper-expanded')))) {
      await page.locator('#helperExpandBtn').click();
      await page.waitForFunction(() => document.getElementById('textGrid').classList.contains('helper-expanded'));
      await page.waitForTimeout(400);
    }
    await page.locator('#helperText').fill(opts.helper);
  }
  if (opts.original !== undefined) await page.locator('#originalText').fill(opts.original);
  if (opts.processed !== undefined) await page.locator('#processedText').fill(opts.processed);
  if (opts.query) {
    await page.locator('#searchInput').fill(opts.query);
    await page.waitForTimeout(300);
  }
  await resetTemplateScroll(page);
  await removeToasts(page);
}

async function savePageShot(page, outDir, name, options) {
  const file = path.join(outDir, name + '.png');
  await page.screenshot({ path: file, ...(options || {}) });
  return file;
}

async function saveElementShot(page, outDir, selector, name) {
  const file = path.join(outDir, name + '.png');
  await page.locator(selector).screenshot({ path: file });
  return file;
}

const SCENES = [
  {
    name: 'desktop-dark', description: '默认黑夜主题总览（含快捷模板与搜索示例）',
    async run(page, ctx) {
      await populateQuick(page);
      await fillSample(page, { original: SAMPLE_ORIGINAL, processed: SAMPLE_PROCESSED, query: 'alpha' });
      await page.waitForTimeout(150);
      await ctx.shot('desktop-dark');
    }
  },
  {
    name: 'desktop-light', description: '默认浅色主题总览（暖纸）', colorScheme: 'light',
    async run(page, ctx) {
      await populateQuick(page);
      await fillSample(page, { original: SAMPLE_ORIGINAL, processed: SAMPLE_PROCESSED, query: 'alpha' });
      await page.waitForTimeout(150);
      await ctx.shot('desktop-light');
    }
  },
  {
    name: 'palette-open', description: '配色与风格浮层（含 8 套风格与去色开关）',
    async run(page, ctx) {
      await populateQuick(page);
      await fillSample(page, { original: SAMPLE_ORIGINAL, processed: SAMPLE_PROCESSED, query: 'alpha' });
      await openPalette(page);
      await page.waitForTimeout(250);
      await ctx.shot('palette-open');
    }
  },
  {
    name: 'style-light-mist', description: '浅色示例：雾蓝', colorScheme: 'light',
    async run(page, ctx) {
      await chooseStyle(page, 'light', 'mist');
      await populateQuick(page);
      await fillSample(page, { original: SAMPLE_ORIGINAL, processed: SAMPLE_PROCESSED, query: 'alpha' });
      await page.waitForTimeout(150);
      await ctx.shot('style-light-mist');
    }
  },
  {
    name: 'style-dark-nebula', description: '深色示例：极光紫',
    async run(page, ctx) {
      await chooseStyle(page, 'dark', 'nebula');
      await populateQuick(page);
      await fillSample(page, { original: SAMPLE_ORIGINAL, processed: SAMPLE_PROCESSED, query: 'alpha' });
      await page.waitForTimeout(150);
      await ctx.shot('style-dark-nebula');
    }
  },
  {
    name: 'desaturated-light', description: '浅色暖纸 + 大面积去色（0 饱和度）', colorScheme: 'light',
    async run(page, ctx) {
      await toggleDesaturate(page);
      await populateQuick(page);
      await fillSample(page, { original: SAMPLE_ORIGINAL, processed: SAMPLE_PROCESSED, query: 'alpha' });
      await page.waitForTimeout(350);
      await ctx.shot('desaturated-light');
    }
  },
  {
    name: 'help-tooltip', description: '模板面板 ? 帮助悬浮提示（含快捷区说明）',
    async run(page, ctx) {
      await populateQuick(page);
      await fillSample(page, { original: SAMPLE_ORIGINAL, processed: SAMPLE_PROCESSED, query: 'alpha' });
      await page.locator('#templatesPanel .help-btn').hover();
      await page.waitForFunction(() => !document.getElementById('helpTooltip').hidden);
      await page.waitForTimeout(200);
      await ctx.shot('help-tooltip');
    }
  },
  {
    name: 'workspace-three-columns', description: '辅助框展开后的三框水平工作区',
    async run(page, ctx) {
      await populateQuick(page);
      await fillSample(page, { helper: DIFF_HELPER, original: DIFF_ORIGINAL, processed: DIFF_ORIGINAL, query: 'alpha' });
      await ctx.shot('workspace-three-columns');
    }
  },
  {
    name: 'left-collapsed', description: '左模板栏收起后的中栏宽度',
    async run(page, ctx) {
      await populateQuick(page);
      await fillSample(page, { original: SAMPLE_ORIGINAL, processed: SAMPLE_PROCESSED, query: 'alpha' });
      await page.locator('#collapseTemplatesBtn').click();
      await page.waitForFunction(() => document.getElementById('workbench').classList.contains('left-collapsed'));
      await page.waitForTimeout(450);
      await ctx.shot('left-collapsed');
    }
  },
  {
    name: 'image-area', description: '图片区与生成的二维码',
    async run(page, ctx) {
      await fillSample(page, { original: 'https://345679work.github.io/StringLab/' });
      await page.locator('#textToQrBtn').click();
      await page.waitForFunction(() => document.getElementById('imageName').textContent.trim() !== '尚未载入', null, { timeout: 8000 });
      await page.waitForTimeout(300);
      await removeToasts(page);
      await ctx.shotElement('#imageLayer', 'image-area');
    }
  },
  {
    name: 'diff-dialog', description: '差异对比弹窗示例',
    async run(page, ctx) {
      await populateQuick(page);
      await fillSample(page, { helper: DIFF_HELPER, original: DIFF_ORIGINAL, processed: DIFF_ORIGINAL });
      await page.locator('#diffBtn').click();
      await page.waitForFunction(() => document.getElementById('diffDialog').open);
      await page.waitForTimeout(300);
      await ctx.shot('diff-dialog');
    }
  },
  {
    name: 'mobile', description: '390×844 手机全页视图', viewport: { width: 390, height: 844 }, fullPage: true,
    async run(page, ctx) {
      await populateQuick(page);
      await fillSample(page, { original: SAMPLE_ORIGINAL, processed: SAMPLE_PROCESSED, query: 'alpha' });
      await page.evaluate(() => {
        window.scrollTo(0, 0);
        const wrap = document.querySelector('.workspace-panel .text-grid-wrap');
        if (wrap) wrap.scrollLeft = 0;
      });
      await page.waitForTimeout(250);
      await ctx.shot('mobile', { fullPage: true });
    }
  }
];

function findScene(name, selected) {
  const scene = selected.find((item) => item.name === name);
  if (scene) return scene;
  throw new Error('未知场景：' + name + '\n可用场景：' + SCENES.map((item) => item.name).join(', '));
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    console.log(usage());
    return;
  }
  if (options.list) {
    console.log('可用场景：\n');
    SCENES.forEach((scene) => console.log('  ' + scene.name.padEnd(26) + scene.description));
    return;
  }

  let selected;
  if (options.only) {
    const names = options.only.map((name) => name.trim()).filter(Boolean);
    if (!names.length) throw new Error('--only 需要至少一个场景名');
    selected = names.map((name) => findScene(name, SCENES));
  } else {
    selected = SCENES.slice();
  }

  const outDir = options.out ? path.resolve(process.cwd(), options.out) : DEFAULT_OUT;
  fs.mkdirSync(outDir, { recursive: true });

  const { server, url } = await startServer(PROJECT_ROOT);
  let browser = null;
  let failed = 0;
  try {
    browser = await launchBrowser(options);
    console.log('StringLab 文档截图：' + selected.length + ' 个场景 → ' + outDir);
    for (const scene of selected) {
      const viewport = scene.viewport || { width: 1440, height: 1000 };
      const context = await browser.newContext({
        viewport,
        colorScheme: scene.colorScheme || 'dark',
        deviceScaleFactor: 1
      });
      const page = await context.newPage();
      const problems = [];
      page.on('console', (message) => { if (message.type() === 'error') problems.push('console.error: ' + message.text()); });
      page.on('pageerror', (error) => problems.push('pageerror: ' + error.message));
      page.on('requestfailed', (request) => problems.push('requestfailed: ' + request.url()));
      try {
        await page.goto(url, { waitUntil: 'load' });
        await page.waitForFunction(() => document.documentElement.dataset.ready === 'true', null, { timeout: 25000 });
        await page.waitForSelector('#templateCategories .tpl-btn');
        await page.waitForTimeout(450);
        const ctx = {
          outDir,
          shot: (name, shotOptions) => savePageShot(page, outDir, name, shotOptions),
          shotElement: (selector, name) => saveElementShot(page, outDir, selector, name)
        };
        await scene.run(page, ctx);
        if (problems.length) throw new Error('浏览器错误：\n  ' + problems.join('\n  '));
        const savedPath = path.relative(process.cwd(), path.join(outDir, scene.name + '.png')) || scene.name + '.png';
        console.log('  saved  ' + savedPath);
      } catch (error) {
        failed++;
        console.error('  FAIL   ' + scene.name + ': ' + (error && error.message ? error.message : String(error)));
      } finally {
        await context.close().catch(() => {});
      }
    }
    console.log(failed ? '完成，但有 ' + failed + ' 个场景失败。' : '全部完成。');
    if (failed) process.exitCode = 1;
  } finally {
    if (browser) await browser.close().catch(() => {});
    await new Promise((resolve) => server.close(resolve));
  }
}

main().catch((error) => {
  console.error(error && error.message ? error.message : String(error));
  process.exitCode = 1;
});
