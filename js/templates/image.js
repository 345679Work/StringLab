/* 模板类别：图片处理（生成 / 识别二维码与条形码、图片与 Base64 双向转换） */
(function (global) {
  'use strict';

  var SL = global.SL;
  var C = 'image';

  SL.templates.defineCategory({
    id: C,
    title: '图片处理',
    desc: '字符串生成二维码 / Code 128 条形码、识别二维码 / 条形码、图片与 Base64 双向转换',
    icon: 'image',
    defaultOpen: false
  });

  function requireImage(ctx) {
    if (!ctx.image || !ctx.image.dataUrl) {
      throw new Error('图片区还没有图片：请先点击第 6 层的“选择图片”，或把图片拖入 / 按 Ctrl + V 粘贴');
    }
    return ctx.image;
  }

  function add(id, label, hint, run) {
    SL.templates.add(C, { id: id, label: label, hint: hint, run: run });
  }

  add('text-to-qrcode', '字符串 → 二维码', '读取 2 号框 · UTF-8 · M 级纠错 · 自动选版本', function (ctx) {
    var generated = SL.Images.generateQr(ctx.text);
    ctx.images.useGeneratedImage(generated);
    return { image: true, message: generated.notice };
  });

  add('text-to-barcode', '字符串 → 条形码（Code 128）', '仅 ASCII 可见字符 · 最多 120 字符 · 自动去除首尾空白', function (ctx) {
    var generated = SL.Images.generateBarcode(ctx.text);
    ctx.images.useGeneratedImage(generated);
    return { image: true, message: generated.notice };
  });

  add('image-decode', '识别二维码 / 条形码', 'QR · Data Matrix · Aztec · PDF417 · Code 128 · EAN …', async function (ctx) {
    var image = requireImage(ctx);
    var result = await SL.Images.decodeBarcode(image.dataUrl);
    return {
      text: result.text,
      message: '识别成功：' + result.formatLabel + '（' + result.engine + '），结果已写入 3 号“处理后数据”'
    };
  });

  add('image-to-base64', '图片 → Base64', 'Data URL（含 data:image/…;base64, 前缀）', function (ctx) {
    var image = requireImage(ctx);
    return {
      text: image.dataUrl,
      message: '图片已转为 Base64 Data URL（' + image.name + '，' + image.dataUrl.length + ' 字符）'
    };
  });

  add('base64-to-image', 'Base64 → 图片', '读取 2 号框，空时读取 3 号框；替换当前图片', async function (ctx) {
    var source = ctx.text.trim() || ctx.processed.trim();
    if (!source) {
      throw new Error('没有 Base64 源：请在 2 号文本框（或 3 号框）放入图片 Base64 数据');
    }
    await ctx.images.loadFromBase64Text(source);
    return { image: true, message: 'Base64 已还原为图片并替换图片区中的当前图片' };
  });
})(typeof window !== 'undefined' ? window : globalThis);
