/* Zero-dependency 300 DPI PDF 1.4 Generator (A4 Sheet + Crop Marks + Mirror Back + Single CR80) */
(function (global) {
  const MM_TO_PT = 72 / 25.4;

  function dataUrlToJpegBytes(dataUrl) {
    const b64 = dataUrl.split(",")[1];
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }

  function buildPdfFromPages(pages) {
    // pages: [{ widthPt, heightPt, images: [{ xPt, yPt, wPt, hPt, pxW, pxH, jpegBytes }], vectorOps: string }]
    const enc = new TextEncoder();
    const chunks = [];
    let offset = 0;
    const offsets = [0]; // 1-based object offsets

    function pushBytes(u8) {
      chunks.push(u8);
      offset += u8.length;
    }

    function pushStr(str) {
      pushBytes(enc.encode(str));
    }

    function beginObj(id) {
      offsets[id] = offset;
      pushStr(`${id} 0 obj\n`);
    }

    function endObj() {
      pushStr("\nendobj\n");
    }

    pushBytes(enc.encode("%PDF-1.4\n%\xFF\xFF\xFF\xFF\n"));

    // Object 1: Catalog, Object 2: Pages
    // Assign IDs sequentially starting at 3
    let nextId = 3;
    const pageObjIds = [];
    const pageSpecs = [];

    for (const pg of pages) {
      const imgObjIds = [];
      for (const img of pg.images) {
        const id = nextId++;
        imgObjIds.push({ id, img });
      }
      const contentId = nextId++;
      const pageId = nextId++;
      pageObjIds.push(pageId);
      pageSpecs.push({ pg, imgObjIds, contentId, pageId });
    }

    // Write Catalog (1) and Pages (2)
    beginObj(1);
    pushStr("<< /Type /Catalog /Pages 2 0 R >>");
    endObj();

    beginObj(2);
    pushStr(`<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageObjIds.length} >>`);
    endObj();

    // Write each page's image objects, content stream, and page object
    for (const spec of pageSpecs) {
      const { pg, imgObjIds, contentId, pageId } = spec;
      const xobjMap = [];

      imgObjIds.forEach((entry, idx) => {
        const name = `/Im${idx}`;
        xobjMap.push(`${name} ${entry.id} 0 R`);
        const jb = entry.img.jpegBytes;
        beginObj(entry.id);
        pushStr(
          `<< /Type /XObject /Subtype /Image /Width ${entry.img.pxW} /Height ${entry.img.pxH} ` +
            `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jb.length} >>\nstream\n`
        );
        pushBytes(jb);
        pushStr("\nendstream");
        endObj();
      });

      // Content stream: draw images + crop marks
      let stream = "";
      imgObjIds.forEach((entry, idx) => {
        const im = entry.img;
        // PDF origin is bottom-left
        const yBottomPt = pg.heightPt - im.yPt - im.hPt;
        stream += `q\n${im.wPt.toFixed(3)} 0 0 ${im.hPt.toFixed(3)} ${im.xPt.toFixed(3)} ${yBottomPt.toFixed(3)} cm\n/Im${idx} Do\nQ\n`;
      });
      if (pg.vectorOps) {
        stream += pg.vectorOps;
      }
      const streamBytes = enc.encode(stream);
      beginObj(contentId);
      pushStr(`<< /Length ${streamBytes.length} >>\nstream\n`);
      pushBytes(streamBytes);
      pushStr("\nendstream");
      endObj();

      beginObj(pageId);
      pushStr(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pg.widthPt.toFixed(2)} ${pg.heightPt.toFixed(2)}] ` +
          `/Resources << /XObject << ${xobjMap.join(" ")} >> >> /Contents ${contentId} 0 R >>`
      );
      endObj();
    }

    const xrefStart = offset;
    const totalObjs = nextId;
    pushStr(`xref\n0 ${totalObjs}\n0000000000 65535 f \n`);
    for (let id = 1; id < totalObjs; id++) {
      const off = String(offsets[id] || 0).padStart(10, "0");
      pushStr(`${off} 00000 n \n`);
    }
    pushStr(`trailer\n<< /Size ${totalObjs} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`);

    return new Blob(chunks, { type: "application/pdf" });
  }

  function cropMarksOps(xPt, yTopPt, wPt, hPt, pageHPt) {
    const yBottom = pageHPt - yTopPt - hPt;
    const yTop = pageHPt - yTopPt;
    const xRight = xPt + wPt;
    const len = 3 * MM_TO_PT;
    const gap = 1 * MM_TO_PT;
    let s = "0.4 w 0.35 0.35 0.35 RG\n";
    // Top-left
    s += `${(xPt - gap - len).toFixed(2)} ${yTop.toFixed(2)} m ${(xPt - gap).toFixed(2)} ${yTop.toFixed(2)} l S\n`;
    s += `${xPt.toFixed(2)} ${(yTop + gap).toFixed(2)} m ${xPt.toFixed(2)} ${(yTop + gap + len).toFixed(2)} l S\n`;
    // Top-right
    s += `${(xRight + gap).toFixed(2)} ${yTop.toFixed(2)} m ${(xRight + gap + len).toFixed(2)} ${yTop.toFixed(2)} l S\n`;
    s += `${xRight.toFixed(2)} ${(yTop + gap).toFixed(2)} m ${xRight.toFixed(2)} ${(yTop + gap + len).toFixed(2)} l S\n`;
    // Bottom-left
    s += `${(xPt - gap - len).toFixed(2)} ${yBottom.toFixed(2)} m ${(xPt - gap).toFixed(2)} ${yBottom.toFixed(2)} l S\n`;
    s += `${xPt.toFixed(2)} ${(yBottom - gap).toFixed(2)} m ${xPt.toFixed(2)} ${(yBottom - gap - len).toFixed(2)} l S\n`;
    // Bottom-right
    s += `${(xRight + gap).toFixed(2)} ${yBottom.toFixed(2)} m ${(xRight + gap + len).toFixed(2)} ${yBottom.toFixed(2)} l S\n`;
    s += `${xRight.toFixed(2)} ${(yBottom - gap).toFixed(2)} m ${xRight.toFixed(2)} ${(yBottom - gap - len).toFixed(2)} l S\n`;
    // Light card border guide
    s += `0.2 w 0.85 0.85 0.85 RG ${xPt.toFixed(2)} ${yBottom.toFixed(2)} ${wPt.toFixed(2)} ${hPt.toFixed(2)} re S\n`;
    return s;
  }

  function getGridConfig(layout, orientation) {
    // A4 = 210 x 297 mm
    if (layout === "a4_8_tray") {
      // 2x4 Landscape slots (if card is portrait we auto-rotate on export canvas so it fits 8-up PVC tray!)
      return {
        pageWmm: 210,
        pageHmm: 297,
        cols: 2,
        rows: 4,
        cardWmm: 85.6,
        cardHmm: 53.98,
        gapXmm: 12,
        gapYmm: 14,
        rotatePortraitToLandscape: orientation === "portrait",
      };
    }
    if (orientation === "portrait") {
      // 3x3 = 9 Portrait cards per A4
      return {
        pageWmm: 210,
        pageHmm: 297,
        cols: 3,
        rows: 3,
        cardWmm: 53.98,
        cardHmm: 85.6,
        gapXmm: 8,
        gapYmm: 7,
        rotatePortraitToLandscape: false,
      };
    }
    // 2x5 = 10 Landscape cards per A4
    return {
      pageWmm: 210,
      pageHmm: 297,
      cols: 2,
      rows: 5,
      cardWmm: 85.6,
      cardHmm: 53.98,
      gapXmm: 10,
      gapYmm: 3.8,
      rotatePortraitToLandscape: false,
    };
  }

  function drawProofDraftWatermark(canvas) {
    const ctx = canvas.getContext("2d");
    const w = canvas.width;
    const h = canvas.height;
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.rotate(-0.48);
    ctx.font = `900 ${Math.round(Math.min(w, h) * 0.085)}px system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "rgba(220, 38, 38, 0.24)";
    ctx.fillText("DRAFT - CHECK SPELLING", 0, -Math.round(h * 0.14));
    ctx.fillText("PROOF ONLY", 0, Math.round(h * 0.14));
    ctx.restore();
  }

  async function renderCardJpeg(project, card, side, rotate90 = false, proofWatermark = false) {
    const canvas = document.createElement("canvas");
    await global.CardRenderer.renderCardFace(canvas, project, card, side, 1);

    let target = canvas;
    if (proofWatermark) {
      drawProofDraftWatermark(target);
    }
    if (rotate90) {
      const rot = document.createElement("canvas");
      rot.width = canvas.height;
      rot.height = canvas.width;
      const rctx = rot.getContext("2d");
      rctx.translate(rot.width / 2, rot.height / 2);
      rctx.rotate(-Math.PI / 2);
      rctx.drawImage(canvas, -canvas.width / 2, -canvas.height / 2);
      target = rot;
    }

    const dataUrl = target.toDataURL("image/jpeg", 0.94);
    return {
      pxW: target.width,
      pxH: target.height,
      jpegBytes: dataUrlToJpegBytes(dataUrl),
    };
  }

  async function generatePrintPdf(project, cards, options = {}, onProgress = null) {
    const {
      layout = "a4_auto",     // "a4_auto" | "a4_8_tray" | "cr80_single" | "a4_proof"
      includeBack = true,
      mirrorBack = true,
      cropMarks = true,
      startSlot = 1,          // 1-based slot for partial A4 sheets
    } = options;

    if (!cards.length) throw new Error("No cards selected to export");

    const orientation = project.orientation || "portrait";
    const isProof = layout === "a4_proof";
    const effectiveLayout = isProof ? "a4_auto" : layout;
    const pages = [];

    if (effectiveLayout === "cr80_single") {
      const wMm = orientation === "portrait" ? 53.98 : 85.6;
      const hMm = orientation === "portrait" ? 85.6 : 53.98;
      const wPt = wMm * MM_TO_PT;
      const hPt = hMm * MM_TO_PT;

      for (let i = 0; i < cards.length; i++) {
        if (onProgress) onProgress(i + 1, cards.length, `Rendering card ${i + 1} of ${cards.length}...`);
        const front = await renderCardJpeg(project, cards[i], "front", false, false);
        pages.push({
          widthPt: wPt,
          heightPt: hPt,
          images: [{ xPt: 0, yPt: 0, wPt, hPt, ...front }],
          vectorOps: "",
        });
        if (includeBack) {
          const back = await renderCardJpeg(project, cards[i], "back", false, false);
          pages.push({
            widthPt: wPt,
            heightPt: hPt,
            images: [{ xPt: 0, yPt: 0, wPt, hPt, ...back }],
            vectorOps: "",
          });
        }
      }
      return buildPdfFromPages(pages);
    }

    // A4 Sheet Grid
    const cfg = getGridConfig(effectiveLayout, orientation);
    const pageWPt = cfg.pageWmm * MM_TO_PT;
    const pageHPt = cfg.pageHmm * MM_TO_PT;
    const cardWPt = cfg.cardWmm * MM_TO_PT;
    const cardHPt = cfg.cardHmm * MM_TO_PT;
    const gapXPt = cfg.gapXmm * MM_TO_PT;
    const gapYPt = cfg.gapYmm * MM_TO_PT;
    const gridW = cfg.cols * cardWPt + (cfg.cols - 1) * gapXPt;
    const gridH = cfg.rows * cardHPt + (cfg.rows - 1) * gapYPt;
    const marginXPt = (pageWPt - gridW) / 2;
    const marginYPt = (pageHPt - gridH) / 2;
    const perPage = cfg.cols * cfg.rows;

    // Build padded slot array for page 1 if startSlot > 1
    const offsetSlots = Math.max(0, Math.min(perPage - 1, (Number(startSlot) || 1) - 1));
    const padded = new Array(offsetSlots).fill(null).concat(cards);

    let done = 0;
    for (let start = 0; start < padded.length; start += perPage) {
      const slice = padded.slice(start, start + perPage);
      const frontImgs = [];
      let frontOps = "";
      const backImgs = [];
      let backOps = "";

      for (let slot = 0; slot < slice.length; slot++) {
        const card = slice[slot];
        if (!card) continue;
        done++;
        if (onProgress) onProgress(done, cards.length, `Rendering card ${done} of ${cards.length}...`);

        const row = Math.floor(slot / cfg.cols);
        const col = slot % cfg.cols;
        const xPt = marginXPt + col * (cardWPt + gapXPt);
        const yPt = marginYPt + row * (cardHPt + gapYPt);

        const front = await renderCardJpeg(project, card, "front", cfg.rotatePortraitToLandscape, isProof);
        frontImgs.push({ xPt, yPt, wPt: cardWPt, hPt: cardHPt, ...front });
        if (cropMarks) frontOps += cropMarksOps(xPt, yPt, cardWPt, cardHPt, pageHPt);

        if (includeBack) {
          const bCol = mirrorBack ? cfg.cols - 1 - col : col;
          const bxPt = marginXPt + bCol * (cardWPt + gapXPt);
          const back = await renderCardJpeg(project, card, "back", cfg.rotatePortraitToLandscape, isProof);
          backImgs.push({ xPt: bxPt, yPt, wPt: cardWPt, hPt: cardHPt, ...back });
          if (cropMarks) backOps += cropMarksOps(bxPt, yPt, cardWPt, cardHPt, pageHPt);
        }
      }

      if (frontImgs.length) {
        pages.push({ widthPt: pageWPt, heightPt: pageHPt, images: frontImgs, vectorOps: frontOps });
      }
      if (includeBack && backImgs.length) {
        pages.push({ widthPt: pageWPt, heightPt: pageHPt, images: backImgs, vectorOps: backOps });
      }
    }

    return buildPdfFromPages(pages);
  }

  async function generatePassportSheetPdf(photoDataUrl, options = {}) {
    if (!photoDataUrl) throw new Error("No photo available for passport sheet");
    const sheet = options.sheet === "a4" ? "a4" : "4x6";
    // Load image into high-res canvas (413 x 531 px = 35x45mm @ 300 DPI)
    const img = await new Promise((resolve, reject) => {
      const im = new Image();
      im.onload = () => resolve(im);
      im.onerror = () => reject(new Error("Could not load photo for passport sheet"));
      im.src = photoDataUrl;
    });
    const pw = 413;
    const ph = 531;
    const c = document.createElement("canvas");
    c.width = pw;
    c.height = ph;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, pw, ph);
    // Cover-crop onto 35x45 aspect
    const scale = Math.max(pw / img.naturalWidth, ph / img.naturalHeight);
    const dw = img.naturalWidth * scale;
    const dh = img.naturalHeight * scale;
    ctx.drawImage(img, (pw - dw) / 2, (ph - dh) / 2, dw, dh);
    // Thin neutral hairline inside edge
    ctx.strokeStyle = "#cbd5e1";
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, pw - 1, ph - 1);

    const jpegBytes = dataUrlToJpegBytes(c.toDataURL("image/jpeg", 0.95));

    // Sheet geometry
    const cfg = sheet === "a4"
      ? { pageWmm: 210, pageHmm: 297, cols: 5, rows: 6, photoWmm: 35, photoHmm: 45, gapXmm: 4, gapYmm: 3.5 }
      : { pageWmm: 152.4, pageHmm: 101.6, cols: 4, rows: 2, photoWmm: 35, photoHmm: 45, gapXmm: 2.5, gapYmm: 3.2 };

    const pageWPt = cfg.pageWmm * MM_TO_PT;
    const pageHPt = cfg.pageHmm * MM_TO_PT;
    const wPt = cfg.photoWmm * MM_TO_PT;
    const hPt = cfg.photoHmm * MM_TO_PT;
    const gxPt = cfg.gapXmm * MM_TO_PT;
    const gyPt = cfg.gapYmm * MM_TO_PT;
    const gridW = cfg.cols * wPt + (cfg.cols - 1) * gxPt;
    const gridH = cfg.rows * hPt + (cfg.rows - 1) * gyPt;
    const mxPt = (pageWPt - gridW) / 2;
    const myPt = (pageHPt - gridH) / 2;

    const images = [];
    let ops = "";
    for (let r = 0; r < cfg.rows; r++) {
      for (let col = 0; col < cfg.cols; col++) {
        const xPt = mxPt + col * (wPt + gxPt);
        const yPt = myPt + r * (hPt + gyPt);
        images.push({ xPt, yPt, wPt, hPt, pxW: pw, pxH: ph, jpegBytes });
        ops += cropMarksOps(xPt, yPt, wPt, hPt, pageHPt);
      }
    }

    return buildPdfFromPages([{ widthPt: pageWPt, heightPt: pageHPt, images, vectorOps: ops }]);
  }

  global.PdfBuilder = { generatePrintPdf, generatePassportSheetPdf };
})(window);
