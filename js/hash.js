/* StringLab 哈希摘要工具：MD5、SHA-1、SHA-256、SHA-384、SHA-512
 * 输入统一按 UTF-8 字节计算，输出小写十六进制。全部为本地同步实现，file:// 下也可用。
 */
(function (global) {
  'use strict';

  var SL = global.SL = global.SL || {};
  var encoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;
  var MASK32 = 0xffffffff;
  var MASK64 = (1n << 64n) - 1n;

  function toBytes(text) {
    var value = String(text == null ? '' : text);
    if (encoder) return encoder.encode(value);
    var encoded = unescape(encodeURIComponent(value));
    var bytes = new Uint8Array(encoded.length);
    for (var i = 0; i < encoded.length; i++) bytes[i] = encoded.charCodeAt(i);
    return bytes;
  }

  function bytesToHex(bytes) {
    var out = '';
    for (var i = 0; i < bytes.length; i++) out += bytes[i].toString(16).padStart(2, '0');
    return out;
  }

  function hex32(value) {
    return (value >>> 0).toString(16).padStart(8, '0');
  }

  function hex64(value) {
    return (value & MASK64).toString(16).padStart(16, '0');
  }

  function rotl32(value, shift) {
    return ((value << shift) | (value >>> (32 - shift))) >>> 0;
  }

  function rotr32(value, shift) {
    return ((value >>> shift) | (value << (32 - shift))) >>> 0;
  }

  function rotr64(value, shift) {
    return ((value >> shift) | (value << (64n - shift))) & MASK64;
  }

  /* 大整数平方根 / 立方根，只用于在加载时按 FIPS 定义生成 SHA 常量 */
  function isqrt(value) {
    if (value < 2n) return value;
    var x = 1n << BigInt(Math.ceil(value.toString(2).length / 2));
    while (true) {
      var y = (x + value / x) >> 1n;
      if (y >= x) break;
      x = y;
    }
    while (x * x > value) x -= 1n;
    while ((x + 1n) * (x + 1n) <= value) x += 1n;
    return x;
  }

  function icbrt(value) {
    if (value < 2n) return value;
    var x = 1n << BigInt(Math.ceil(value.toString(2).length / 3));
    while (true) {
      var y = (2n * x + value / (x * x)) / 3n;
      if (y >= x) break;
      x = y;
    }
    while (x * x * x > value) x -= 1n;
    while ((x + 1n) * (x + 1n) * (x + 1n) <= value) x += 1n;
    return x;
  }

  function firstPrimes(count) {
    var primes = [];
    for (var n = 2; primes.length < count; n++) {
      var prime = true;
      for (var i = 0; i < primes.length; i++) {
        var p = primes[i];
        if (p * p > n) break;
        if (n % p === 0) { prime = false; break; }
      }
      if (prime) primes.push(n);
    }
    return primes;
  }

  var PRIMES = firstPrimes(80);
  var SHA256_K = [];
  var SHA256_H = [];
  var SHA512_K = [];
  var SHA512_H = [];
  var SHA384_H = [];
  (function () {
    for (var i = 0; i < 80; i++) {
      var p = BigInt(PRIMES[i]);
      SHA256_K[i] = Number(icbrt(p << 96n) & 0xffffffffn);
      SHA512_K[i] = icbrt(p << 192n) & MASK64;
      if (i < 8) {
        SHA256_H[i] = Number(isqrt(p << 64n) & 0xffffffffn);
        SHA512_H[i] = isqrt(p << 128n) & MASK64;
        SHA384_H[i] = isqrt(BigInt(PRIMES[i + 8]) << 128n) & MASK64;
      }
    }
  })();

  /* ---------------------------------------------------------------- MD5 */

  var MD5_S = [
    7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
    5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
    4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
    6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21
  ];
  var MD5_K = [];
  for (var mk = 0; mk < 64; mk++) {
    MD5_K[mk] = Math.floor(Math.abs(Math.sin(mk + 1)) * 0x100000000) >>> 0;
  }

  function md5Bytes(bytes) {
    var len = bytes.length;
    var padded = new Uint8Array(Math.ceil((len + 9) / 64) * 64);
    padded.set(bytes);
    padded[len] = 0x80;
    var view = new DataView(padded.buffer);
    var lowBits = (len * 8) >>> 0;
    var highBits = Math.floor(len / 0x20000000) >>> 0;
    view.setUint32(padded.length - 8, lowBits, true);
    view.setUint32(padded.length - 4, highBits, true);
    var a0 = 0x67452301;
    var b0 = 0xefcdab89;
    var c0 = 0x98badcfe;
    var d0 = 0x10325476;
    var words = new Uint32Array(16);
    for (var offset = 0; offset < padded.length; offset += 64) {
      for (var i = 0; i < 16; i++) words[i] = view.getUint32(offset + i * 4, true);
      var a = a0, b = b0, c = c0, d = d0;
      for (var r = 0; r < 64; r++) {
        var f, g;
        if (r < 16) { f = (b & c) | (~b & d); g = r; }
        else if (r < 32) { f = (d & b) | (~d & c); g = (5 * r + 1) % 16; }
        else if (r < 48) { f = b ^ c ^ d; g = (3 * r + 5) % 16; }
        else { f = c ^ (b | ~d); g = (7 * r) % 16; }
        var sum = (a + f + MD5_K[r] + words[g]) >>> 0;
        var rotated = ((sum << MD5_S[r]) | (sum >>> (32 - MD5_S[r]))) >>> 0;
        var nextB = (b + rotated) >>> 0;
        a = d;
        d = c;
        c = b;
        b = nextB;
      }
      a0 = (a0 + a) >>> 0;
      b0 = (b0 + b) >>> 0;
      c0 = (c0 + c) >>> 0;
      d0 = (d0 + d) >>> 0;
    }
    var output = new Uint8Array(16);
    var outView = new DataView(output.buffer);
    outView.setUint32(0, a0, true);
    outView.setUint32(4, b0, true);
    outView.setUint32(8, c0, true);
    outView.setUint32(12, d0, true);
    return bytesToHex(output);
  }

  /* -------------------------------------------------------------- SHA-1 */

  function sha1Bytes(bytes) {
    var len = bytes.length;
    var padded = new Uint8Array(Math.ceil((len + 9) / 64) * 64);
    padded.set(bytes);
    padded[len] = 0x80;
    var view = new DataView(padded.buffer);
    var lowBits = (len * 8) >>> 0;
    var highBits = Math.floor(len / 0x20000000) >>> 0;
    view.setUint32(padded.length - 8, highBits, false);
    view.setUint32(padded.length - 4, lowBits, false);
    var h0 = 0x67452301, h1 = 0xefcdab89, h2 = 0x98badcfe, h3 = 0x10325476, h4 = 0xc3d2e1f0;
    var w = new Uint32Array(80);
    for (var offset = 0; offset < padded.length; offset += 64) {
      for (var i = 0; i < 16; i++) w[i] = view.getUint32(offset + i * 4, false);
      for (var j = 16; j < 80; j++) w[j] = rotl32(w[j - 3] ^ w[j - 8] ^ w[j - 14] ^ w[j - 16], 1);
      var a = h0, b = h1, c = h2, d = h3, e = h4;
      for (var r = 0; r < 80; r++) {
        var f, k;
        if (r < 20) { f = (b & c) | (~b & d); k = 0x5a827999; }
        else if (r < 40) { f = b ^ c ^ d; k = 0x6ed9eba1; }
        else if (r < 60) { f = (b & c) | (b & d) | (c & d); k = 0x8f1bbcdc; }
        else { f = b ^ c ^ d; k = 0xca62c1d6; }
        var temp = (rotl32(a, 5) + f + e + k + w[r]) >>> 0;
        e = d;
        d = c;
        c = rotl32(b, 30);
        b = a;
        a = temp;
      }
      h0 = (h0 + a) >>> 0;
      h1 = (h1 + b) >>> 0;
      h2 = (h2 + c) >>> 0;
      h3 = (h3 + d) >>> 0;
      h4 = (h4 + e) >>> 0;
    }
    return [h0, h1, h2, h3, h4].map(hex32).join('');
  }

  /* ------------------------------------------------------------ SHA-256 */

  function sha256Bytes(bytes) {
    var len = bytes.length;
    var padded = new Uint8Array(Math.ceil((len + 9) / 64) * 64);
    padded.set(bytes);
    padded[len] = 0x80;
    var view = new DataView(padded.buffer);
    var lowBits = (len * 8) >>> 0;
    var highBits = Math.floor(len / 0x20000000) >>> 0;
    view.setUint32(padded.length - 8, highBits, false);
    view.setUint32(padded.length - 4, lowBits, false);
    var h = SHA256_H.slice();
    var w = new Uint32Array(64);
    for (var offset = 0; offset < padded.length; offset += 64) {
      for (var i = 0; i < 16; i++) w[i] = view.getUint32(offset + i * 4, false);
      for (var j = 16; j < 64; j++) {
        var s0 = rotr32(w[j - 15], 7) ^ rotr32(w[j - 15], 18) ^ (w[j - 15] >>> 3);
        var s1 = rotr32(w[j - 2], 17) ^ rotr32(w[j - 2], 19) ^ (w[j - 2] >>> 10);
        w[j] = (w[j - 16] + s0 + w[j - 7] + s1) >>> 0;
      }
      var a = h[0], b = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], hh = h[7];
      for (var r = 0; r < 64; r++) {
        var S1 = rotr32(e, 6) ^ rotr32(e, 11) ^ rotr32(e, 25);
        var ch = (e & f) ^ (~e & g);
        var temp1 = (hh + S1 + ch + SHA256_K[r] + w[r]) >>> 0;
        var S0 = rotr32(a, 2) ^ rotr32(a, 13) ^ rotr32(a, 22);
        var maj = (a & b) ^ (a & c) ^ (b & c);
        var temp2 = (S0 + maj) >>> 0;
        hh = g;
        g = f;
        f = e;
        e = (d + temp1) >>> 0;
        d = c;
        c = b;
        b = a;
        a = (temp1 + temp2) >>> 0;
      }
      h[0] = (h[0] + a) >>> 0;
      h[1] = (h[1] + b) >>> 0;
      h[2] = (h[2] + c) >>> 0;
      h[3] = (h[3] + d) >>> 0;
      h[4] = (h[4] + e) >>> 0;
      h[5] = (h[5] + f) >>> 0;
      h[6] = (h[6] + g) >>> 0;
      h[7] = (h[7] + hh) >>> 0;
    }
    return h.map(hex32).join('');
  }

  /* --------------------------------------------------------- SHA-384/512 */

  function sha512Bytes(bytes, sha384) {
    var len = bytes.length;
    var padded = new Uint8Array(Math.ceil((len + 17) / 128) * 128);
    padded.set(bytes);
    padded[len] = 0x80;
    var view = new DataView(padded.buffer);
    var bitLength = BigInt(len) * 8n;
    view.setBigUint64(padded.length - 16, bitLength >> 64n, false);
    view.setBigUint64(padded.length - 8, bitLength & MASK64, false);
    var h = (sha384 ? SHA384_H : SHA512_H).slice();
    var w = new Array(80);
    for (var offset = 0; offset < padded.length; offset += 128) {
      for (var i = 0; i < 16; i++) w[i] = view.getBigUint64(offset + i * 8, false);
      for (var j = 16; j < 80; j++) {
        var s0 = rotr64(w[j - 15], 1n) ^ rotr64(w[j - 15], 8n) ^ (w[j - 15] >> 7n);
        var s1 = rotr64(w[j - 2], 19n) ^ rotr64(w[j - 2], 61n) ^ (w[j - 2] >> 6n);
        w[j] = (w[j - 16] + s0 + w[j - 7] + s1) & MASK64;
      }
      var a = h[0], b = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], hh = h[7];
      for (var r = 0; r < 80; r++) {
        var S1 = rotr64(e, 14n) ^ rotr64(e, 18n) ^ rotr64(e, 41n);
        var ch = (e & f) ^ ((~e & MASK64) & g);
        var temp1 = (hh + S1 + ch + SHA512_K[r] + w[r]) & MASK64;
        var S0 = rotr64(a, 28n) ^ rotr64(a, 34n) ^ rotr64(a, 39n);
        var maj = (a & b) ^ (a & c) ^ (b & c);
        var temp2 = (S0 + maj) & MASK64;
        hh = g;
        g = f;
        f = e;
        e = (d + temp1) & MASK64;
        d = c;
        c = b;
        b = a;
        a = (temp1 + temp2) & MASK64;
      }
      h[0] = (h[0] + a) & MASK64;
      h[1] = (h[1] + b) & MASK64;
      h[2] = (h[2] + c) & MASK64;
      h[3] = (h[3] + d) & MASK64;
      h[4] = (h[4] + e) & MASK64;
      h[5] = (h[5] + f) & MASK64;
      h[6] = (h[6] + g) & MASK64;
      h[7] = (h[7] + hh) & MASK64;
    }
    return h.slice(0, sha384 ? 6 : 8).map(hex64).join('');
  }

  SL.Hash = {
    md5: function (text) { return md5Bytes(toBytes(text)); },
    sha1: function (text) { return sha1Bytes(toBytes(text)); },
    sha256: function (text) { return sha256Bytes(toBytes(text)); },
    sha384: function (text) { return sha512Bytes(toBytes(text), true); },
    sha512: function (text) { return sha512Bytes(toBytes(text), false); }
  };
})(typeof window !== 'undefined' ? window : globalThis);
