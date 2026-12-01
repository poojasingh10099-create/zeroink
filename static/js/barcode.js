/* Zero-Dependency Code128B 1D Barcode Canvas Renderer */
(function (global) {
  // Code 128 bar/space patterns (codes 0..106)
  const PATTERNS = [
    "212222","222122","222221","121223","121322","131222","122213","122312","132212","221213",
    "221312","231212","112232","122132","122231","113222","123122","123221","223211","221132",
    "221231","213212","223112","312131","311222","321122","321221","312212","322112","322211",
    "212123","212321","232121","111323","131123","131321","112313","132113","132311","211313",
    "231113","231311","112133","112331","132131","113123","113321","133121","313121","211331",
    "231131","213113","213311","213131","311123","311321","331121","312113","312311","332111",
    "314111","221411","431111","111224","111422","121124","121421","141122","141221","112214",
    "112412","122114","122411","142112","142211","241211","221114","413111","241112","134111",
    "111242","121142","121241","114212","124112","124211","411212","421112","421211","212141",
    "214121","412121","111143","111341","131141","114113","114311","411113","411311","113141",
    "114131","311141","411131","211412","211214","211232","2331112"
  ];

  function encodeCode128B(raw) {
    const clean = String(raw || "ZEROINK")
      .replace(/[^\x20-\x7e]/g, "")
      .slice(0, 28) || "ZEROINK";
    const codes = [104]; // Start Code B
    let checksum = 104;
    for (let i = 0; i < clean.length; i++) {
      const val = clean.charCodeAt(i) - 32;
      codes.push(val);
      checksum += val * (i + 1);
    }
    codes.push(checksum % 103);
    codes.push(106); // Stop pattern
    return { codes, text: clean };
  }

  function drawCode128(ctx, text, x, y, w, h, barColor = "#0f172a", bgColor = "#ffffff") {
    const { codes, text: label } = encodeCode128B(text);
    const patternStr = codes.map((c) => PATTERNS[c] || PATTERNS[0]).join("");
    let totalModules = 0;
    for (let i = 0; i < patternStr.length; i++) totalModules += Number(patternStr[i]);

    const quietModules = 10;
    const modW = w / (totalModules + quietModules * 2);
    const barH = Math.max(18, h - 18);

    ctx.save();
    ctx.fillStyle = bgColor;
    ctx.fillRect(x, y, w, h);

    ctx.fillStyle = barColor;
    let curX = x + quietModules * modW;
    for (let i = 0; i < patternStr.length; i++) {
      const width = Number(patternStr[i]) * modW;
      if (i % 2 === 0) {
        ctx.fillRect(curX, y + 2, Math.max(0.8, width), barH);
      }
      curX += width;
    }

    ctx.font = "700 13px 'Courier New', ui-monospace, monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    ctx.fillText(label, x + w / 2, y + h);
    ctx.restore();
  }

  global.BarcodeStudio = { drawCode128 };
})(window);
