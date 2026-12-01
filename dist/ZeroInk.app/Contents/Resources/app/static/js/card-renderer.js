/* 300 DPI CR80 Card Canvas Renderer (Front & Back, Portrait & Landscape) */
(function (global) {
  const DPI_300_LANDSCAPE = { w: 1011, h: 638 }; // 85.60 x 53.98 mm
  const DPI_300_PORTRAIT = { w: 638, h: 1011 };  // 53.98 x 85.60 mm

  const imageCache = new Map();

  function loadImage(src) {
    if (!src) return Promise.resolve(null);
    if (imageCache.has(src)) return imageCache.get(src);
    const p = new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });
    imageCache.set(src, p);
    return p;
  }

  function roundRectPath(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  function drawCoverImage(ctx, img, x, y, w, h, radius = 0) {
    ctx.save();
    if (radius > 0) {
      roundRectPath(ctx, x, y, w, h, radius);
      ctx.clip();
    } else {
      ctx.beginPath();
      ctx.rect(x, y, w, h);
      ctx.clip();
    }
    if (!img) {
      ctx.fillStyle = "#e2e8f0";
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = "#94a3b8";
      ctx.font = "600 22px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("NO PHOTO", x + w / 2, y + h / 2);
      ctx.restore();
      return;
    }
    const imgRatio = img.width / img.height;
    const boxRatio = w / h;
    let dw = w, dh = h, dx = x, dy = y;
    if (imgRatio > boxRatio) {
      dh = h;
      dw = h * imgRatio;
      dx = x - (dw - w) / 2;
    } else {
      dw = w;
      dh = w / imgRatio;
      dy = y - (dh - h) / 2;
    }
    ctx.drawImage(img, dx, dy, dw, dh);
    ctx.restore();
  }

  function drawContainImage(ctx, img, x, y, w, h) {
    if (!img) return;
    const scale = Math.min(w / img.width, h / img.height);
    const dw = img.width * scale;
    const dh = img.height * scale;
    ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  }

  function fitText(ctx, text, maxWidth, baseSize, weight = "700", family = "system-ui, -apple-system, sans-serif") {
    let size = baseSize;
    const str = String(text || "");
    while (size > 12) {
      ctx.font = `${weight} ${size}px ${family}`;
      if (ctx.measureText(str).width <= maxWidth) break;
      size -= 2;
    }
    return size;
  }

  function wrapLines(ctx, text, maxWidth, maxLines = 3) {
    const words = String(text || "").trim().split(/\s+/);
    if (!words[0]) return [];
    const lines = [];
    let current = words[0];
    for (let i = 1; i < words.length; i++) {
      const next = current + " " + words[i];
      if (ctx.measureText(next).width <= maxWidth) {
        current = next;
      } else {
        lines.push(current);
        current = words[i];
        if (lines.length >= maxLines - 1) break;
      }
    }
    if (lines.length < maxLines) lines.push(current);
    return lines;
  }

  function hexToRgba(hex, alpha) {
    const clean = (hex || "#1d4ed8").replace("#", "");
    const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean;
    const num = parseInt(full, 16) || 0x1d4ed8;
    const r = (num >> 16) & 255;
    const g = (num >> 8) & 255;
    const b = num & 255;
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  const FONT_MAP = {
    sans: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
    display: '"Trebuchet MS", "Arial Black", sans-serif',
    serif: 'Georgia, "Times New Roman", serif',
    editorial: '"Palatino Linotype", "Book Antiqua", Palatino, serif',
    rounded: 'ui-rounded, "SF Pro Rounded", "Hiragino Maru Gothic ProN", sans-serif',
    compact: '"Arial Narrow", "Roboto Condensed", Arial, sans-serif',
    mono: '"Courier New", ui-monospace, monospace',
    script: '"Snell Roundhand", "Brush Script MT", "Segoe Script", cursive',
  };

  function resolveFont(project) {
    return FONT_MAP[project.font_family || "sans"] || FONT_MAP.sans;
  }

  async function renderCardFace(canvas, project, card, side = "front", scale = 1) {
    const seq = (canvas._renderSeq = (canvas._renderSeq || 0) + 1);
    const isPortrait = (project.orientation || "portrait") === "portrait";
    const base = isPortrait ? DPI_300_PORTRAIT : DPI_300_LANDSCAPE;

    const W = base.w;
    const H = base.h;
    const accent = project.accent_color || "#1d4ed8";
    const secondary = project.secondary_color || "#0f172a";
    const style = project.template_style || "modern_header";
    const fontFamily = resolveFont(project);
    const fontScale = Number(project.font_scale || 1.0) || 1.0;

    const [logoImg, photoImg, signImg, customFrontImg, customBackImg] = await Promise.all([
      loadImage(project.logo_data),
      loadImage(card.photo_data),
      loadImage(project.sign_data),
      project.use_custom_bg ? loadImage(project.custom_front_bg) : Promise.resolve(null),
      project.use_custom_bg ? loadImage(project.custom_back_bg) : Promise.resolve(null),
    ]);

    if (canvas._renderSeq !== seq) return;

    const targetW = Math.round(W * scale);
    const targetH = Math.round(H * scale);
    if (canvas.width !== targetW) canvas.width = targetW;
    if (canvas.height !== targetH) canvas.height = targetH;

    const ctx = canvas.getContext("2d");
    ctx.save();
    ctx.setTransform(scale, 0, 0, scale, 0, 0);

    // Clean base
    const isDarkCard = style === "lanyard_dark";
    const cardBg = isDarkCard ? "#111827" : (project.card_bg_color || "#ffffff");
    const textColor = isDarkCard ? "#f8fafc" : (project.text_color || "#0f172a");
    ctx.fillStyle = cardBg;
    ctx.fillRect(0, 0, W, H);
    drawBgPattern(ctx, W, H, project.bg_pattern || "none", accent, isDarkCard);

    if (side === "front") {
      if (project.use_custom_bg && customFrontImg) {
        drawCustomBgFront(ctx, W, H, isPortrait, project, card, { accent, secondary, photoImg, signImg, customFrontImg, fontFamily, fontScale, textColor });
      } else if (isPortrait) {
        drawPortraitFront(ctx, W, H, project, card, { accent, secondary, style, logoImg, photoImg, signImg, isDarkCard, fontFamily, fontScale, textColor });
      } else {
        drawLandscapeFront(ctx, W, H, project, card, { accent, secondary, style, logoImg, photoImg, signImg, isDarkCard, fontFamily, fontScale, textColor });
      }
      if (project.show_lanyard_hole) {
        ctx.save();
        roundRectPath(ctx, W / 2 - 42, 12, 84, 14, 7);
        ctx.fillStyle = "rgba(15,23,42,0.18)";
        ctx.fill();
        ctx.strokeStyle = "rgba(255,255,255,0.65)";
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();
      }
    } else {
      if (project.use_custom_bg && customBackImg) {
        drawCustomBgBack(ctx, W, H, isPortrait, project, card, { accent, secondary, customBackImg, fontFamily, fontScale, textColor });
      } else {
        drawCardBack(ctx, W, H, isPortrait, project, card, { accent, secondary, style, logoImg, signImg });
      }
    }

    ctx.restore();
  }

  function drawCustomBgFront(ctx, W, H, isPortrait, project, card, opts) {
    const { accent, photoImg, signImg, customFrontImg, fontFamily, fontScale, textColor } = opts;
    ctx.drawImage(customFrontImg, 0, 0, W, H);

    const lay = project.custom_layout || {};
    const shape = project.photo_shape || "rounded";
    const pxPct = Number(lay.photo_x ?? (isPortrait ? 50 : 18));
    const pyPct = Number(lay.photo_y ?? (isPortrait ? 21 : 27));
    const sizePct = Number(lay.photo_size ?? (isPortrait ? 36 : 24));
    const txPct = Number(lay.text_x ?? (isPortrait ? 50 : 34));
    const tyPct = Number(lay.text_y ?? (isPortrait ? 53 : 30));

    const photoW = Math.round((W * sizePct) / 100);
    const photoH = shape === "circle" ? photoW : Math.round(photoW * 1.22);
    const photoX = Math.round((W * pxPct) / 100 - photoW / 2);
    const photoY = Math.round((H * pyPct) / 100);

    drawPhotoWithFrame(ctx, photoImg, photoX, photoY, photoW, photoH, shape, accent);

    // Text overlay
    const alignCenter = isPortrait ? txPct >= 38 && txPct <= 62 : false;
    const textX = Math.round((W * txPct) / 100);
    let y = Math.round((H * tyPct) / 100);
    const maxW = alignCenter ? W - 64 : W - textX - 28;

    const fullName = (card.full_name || "FULL NAME").toUpperCase();
    const nameSize = fitText(ctx, fullName, maxW, Math.round(34 * fontScale), "800", fontFamily);
    ctx.font = `800 ${nameSize}px ${fontFamily}`;
    ctx.fillStyle = textColor;
    ctx.textAlign = alignCenter ? "center" : "left";
    ctx.textBaseline = "middle";
    ctx.fillText(fullName, textX, y);
    y += Math.round(36 * fontScale);

    if (card.card_code) {
      ctx.font = `700 ${Math.round(22 * fontScale)}px ${fontFamily}`;
      ctx.fillStyle = accent;
      ctx.fillText(`ID: ${card.card_code}`, textX, y);
      y += Math.round(34 * fontScale);
    }

    const fields = project.fields || [];
    const values = card.fields || {};
    const step = Math.round(36 * fontScale);
    for (const f of fields) {
      const val = values[f.key];
      if (!val) continue;
      if (y > H - 40) break;
      const line = `${f.label}: ${val}`;
      const fSize = fitText(ctx, line, maxW, Math.round(20 * fontScale), "600", fontFamily);
      ctx.font = `600 ${fSize}px ${fontFamily}`;
      ctx.fillStyle = textColor;
      ctx.fillText(line, textX, y);
      y += step;
    }

    if (signImg) {
      drawContainImage(ctx, signImg, W - 180, H - 110, 140, 44);
    }
  }

  function drawCustomBgBack(ctx, W, H, isPortrait, project, card, opts) {
    const { accent, secondary, customBackImg, fontFamily, fontScale, textColor } = opts;
    ctx.drawImage(customBackImg, 0, 0, W, H);

    const backFields = project.back_fields || [];
    const values = card.fields || {};
    let y = Math.round(H * 0.22);
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    for (const bf of backFields) {
      const val = values[bf.key];
      if (!val) continue;
      if (y > H - 220) break;
      const txt = `${bf.label}: ${val}`;
      const sz = fitText(ctx, txt, W - 84, Math.round(20 * fontScale), "600", fontFamily);
      ctx.font = `600 ${sz}px ${fontFamily}`;
      ctx.fillStyle = textColor;
      ctx.fillText(txt, 42, y);
      y += 34;
    }

    if (project.show_qr && global.QRStudio) {
      const qrSize = isPortrait ? 180 : 160;
      const qrX = isPortrait ? (W - qrSize) / 2 : W - qrSize - 44;
      const qrY = isPortrait ? H - qrSize - 68 : H - qrSize - 48;
      const qrPayload = `${project.org_name || ""}|${card.card_code || card.id}|${card.full_name || ""}`;
      global.QRStudio.drawQR(ctx, qrPayload, qrX, qrY, qrSize, secondary, "#ffffff");
    }
  }

  function drawBgPattern(ctx, W, H, pattern, accent, isDark) {
    if (!pattern || pattern === "none") return;
    ctx.save();
    const alpha = isDark ? 0.1 : 0.055;
    ctx.fillStyle = hexToRgba(accent, alpha);
    ctx.strokeStyle = hexToRgba(accent, alpha);
    if (pattern === "dots") {
      for (let y = 24; y < H; y += 34) {
        for (let x = 24; x < W; x += 34) {
          ctx.beginPath();
          ctx.arc(x, y, 3, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else if (pattern === "diagonal") {
      ctx.lineWidth = 6;
      for (let x = -H; x < W + H; x += 48) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x + H, H);
        ctx.stroke();
      }
    } else if (pattern === "circles") {
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(W - 40, H - 110, 210, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(60, H * 0.55, 130, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawPhotoWithFrame(ctx, photoImg, x, y, w, h, shape, accent) {
    ctx.save();
    if (shape === "circle") {
      const r = Math.min(w, h) / 2;
      const cx = x + w / 2;
      const cy = y + h / 2;
      ctx.beginPath();
      ctx.arc(cx, cy, r + 7, 0, Math.PI * 2);
      ctx.fillStyle = hexToRgba(accent, 0.14);
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = accent;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.clip();
      drawCoverImage(ctx, photoImg, cx - r, cy - r, r * 2, r * 2, 0);
    } else {
      const rad = shape === "square" ? 2 : 16;
      roundRectPath(ctx, x - 6, y - 6, w + 12, h + 12, shape === "square" ? 4 : 22);
      ctx.fillStyle = hexToRgba(accent, 0.14);
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = accent;
      ctx.stroke();
      drawCoverImage(ctx, photoImg, x, y, w, h, rad);
    }
    ctx.restore();
  }

  function drawHeaderStyle(ctx, W, H, project, opts, headerH) {
    const { accent, secondary, style, logoImg } = opts;

    if (style === "minimal_clean") {
      ctx.fillStyle = "#f8fafc";
      ctx.fillRect(0, 0, W, headerH);
      ctx.fillStyle = accent;
      ctx.fillRect(0, 0, W, 14);
      ctx.fillStyle = "#e2e8f0";
      ctx.fillRect(0, headerH - 3, W, 3);
    } else if (style === "classic_crest") {
      const grad = ctx.createLinearGradient(0, 0, W, headerH);
      grad.addColorStop(0, secondary);
      grad.addColorStop(1, accent);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, headerH);
      ctx.fillStyle = "#f59e0b";
      ctx.fillRect(0, headerH - 8, W, 8);
    } else if (style === "corporate_stripe") {
      ctx.fillStyle = secondary;
      ctx.fillRect(0, 0, W, headerH);
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.moveTo(0, headerH - 18);
      ctx.lineTo(W, headerH - 42);
      ctx.lineTo(W, headerH);
      ctx.lineTo(0, headerH);
      ctx.closePath();
      ctx.fill();
    } else if (style === "badge_bold") {
      ctx.fillStyle = accent;
      ctx.fillRect(0, 0, W, headerH);
      ctx.fillStyle = secondary;
      ctx.fillRect(0, headerH - 12, W, 12);
    } else if (style === "split_sidebar") {
      ctx.fillStyle = secondary;
      ctx.fillRect(0, 0, W, headerH);
      ctx.fillStyle = accent;
      ctx.fillRect(0, 0, 26, H);
    } else if (style === "lanyard_dark") {
      ctx.fillStyle = accent;
      ctx.fillRect(0, 0, W, headerH);
    } else {
      // modern_header
      const grad = ctx.createLinearGradient(0, 0, W, 0);
      grad.addColorStop(0, accent);
      grad.addColorStop(1, secondary);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(W, 0);
      ctx.lineTo(W, headerH - 22);
      ctx.quadraticCurveTo(W / 2, headerH + 22, 0, headerH - 22);
      ctx.closePath();
      ctx.fill();
    }

    const darkHeader = style !== "minimal_clean" && style !== "lanyard_dark";
    const textX = logoImg ? 132 : 28;
    const maxTextW = W - textX - 24;

    if (logoImg) {
      ctx.save();
      roundRectPath(ctx, 24, 24, 92, 92, 16);
      ctx.fillStyle = "#ffffff";
      ctx.fill();
      ctx.restore();
      drawContainImage(ctx, logoImg, 30, 30, 80, 80);
    }

    ctx.textAlign = logoImg ? "left" : "center";
    const anchorX = logoImg ? textX : W / 2;
    const ff = opts.fontFamily || FONT_MAP.sans;
    const fs = opts.fontScale || 1.0;
    const orgTitle = project.org_name || project.name || "ORGANIZATION";
    const orgSize = fitText(ctx, orgTitle.toUpperCase(), maxTextW, Math.round(34 * fs), "800", ff);
    ctx.font = `800 ${orgSize}px ${ff}`;
    ctx.fillStyle = darkHeader ? "#ffffff" : secondary;
    ctx.textBaseline = "middle";
    ctx.fillText(orgTitle.toUpperCase(), anchorX, 54);

    if (project.org_subtitle) {
      const subSize = fitText(ctx, project.org_subtitle, maxTextW, Math.round(20 * fs), "500", ff);
      ctx.font = `500 ${subSize}px ${ff}`;
      ctx.fillStyle = darkHeader ? "rgba(255,255,255,0.88)" : (style === "lanyard_dark" ? "#111827" : "#475569");
      ctx.fillText(project.org_subtitle, anchorX, 94);
    }
  }

  function drawPortraitFront(ctx, W, H, project, card, opts) {
    const { accent, secondary, photoImg, signImg, isDarkCard, fontFamily, fontScale, textColor } = opts;
    const headerH = 166;

    drawHeaderStyle(ctx, W, H, project, opts, headerH);

    // Role / Category badge
    const defaultCat = ({
      school: "STUDENT ID CARD",
      college: "STUDENT IDENTITY CARD",
      company: "EMPLOYEE ID CARD",
      event: "OFFICIAL ACCESS PASS",
    }[project.category] || "IDENTITY CARD");
    const catLabel = (project.badge_text || "").trim() || defaultCat;

    ctx.save();
    roundRectPath(ctx, W / 2 - 155, 146, 310, 40, 20);
    ctx.fillStyle = isDarkCard ? "#1f2937" : "#ffffff";
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = accent;
    ctx.stroke();
    ctx.fillStyle = accent;
    const bSize = fitText(ctx, catLabel.toUpperCase(), 280, 20, "800", fontFamily);
    ctx.font = `800 ${bSize}px ${fontFamily}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(catLabel.toUpperCase(), W / 2, 166);
    ctx.restore();

    // Photo frame
    const shape = project.photo_shape || "rounded";
    const photoW = shape === "circle" ? 248 : 228;
    const photoH = shape === "circle" ? 248 : 276;
    const photoX = (W - photoW) / 2;
    const photoY = shape === "circle" ? 216 : 208;

    drawPhotoWithFrame(ctx, photoImg, photoX, photoY, photoW, photoH, shape, accent);

    // Full Name
    const nameY = 524;
    const fullName = (card.full_name || "FULL NAME").toUpperCase();
    const nameSize = fitText(ctx, fullName, W - 56, Math.round(36 * fontScale), "800", fontFamily);
    ctx.font = `800 ${nameSize}px ${fontFamily}`;
    ctx.fillStyle = textColor;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(fullName, W / 2, nameY);

    // Highlight ID pill / sub-tag
    if (card.card_code) {
      ctx.save();
      roundRectPath(ctx, W / 2 - 135, 554, 270, 38, 10);
      ctx.fillStyle = hexToRgba(accent, isDarkCard ? 0.22 : 0.1);
      ctx.fill();
      ctx.fillStyle = accent;
      ctx.font = `700 ${Math.round(22 * fontScale)}px ${fontFamily}`;
      ctx.fillText(`ID: ${card.card_code}`, W / 2, 573);
      ctx.restore();
    }

    // Dynamic fields grid
    const fields = project.fields || [];
    const values = card.fields || {};
    let y = 616;
    const maxY = H - 122;
    const rowStep = Math.min(46, Math.floor((maxY - y) / Math.max(fields.length, 1)));

    ctx.textBaseline = "middle";
    for (const f of fields) {
      const val = values[f.key];
      if (!val) continue;
      if (y + rowStep > maxY + 12) break;
      ctx.textAlign = "left";
      ctx.font = `600 ${Math.round(20 * fontScale)}px ${fontFamily}`;
      ctx.fillStyle = isDarkCard ? "#9ca3af" : "#64748b";
      ctx.fillText(f.label, 42, y);

      ctx.fillStyle = textColor;
      const valStr = String(val);
      const valSize = fitText(ctx, valStr, W - 265, Math.round(22 * fontScale), "700", fontFamily);
      ctx.font = `700 ${valSize}px ${fontFamily}`;
      ctx.fillText(":  " + valStr, 212, y);

      // Divider hair line
      ctx.fillStyle = isDarkCard ? "rgba(255,255,255,0.08)" : "rgba(148,163,184,0.22)";
      ctx.fillRect(42, y + rowStep * 0.48, W - 84, 2);
      y += rowStep;
    }

    // Footer + Authority signature
    const footH = 92;
    ctx.fillStyle = secondary;
    ctx.fillRect(0, H - footH, W, footH);
    ctx.fillStyle = accent;
    ctx.fillRect(0, H - footH, W, 6);

    if (signImg) {
      ctx.save();
      roundRectPath(ctx, W - 188, H - 146, 152, 48, 8);
      ctx.fillStyle = "rgba(255,255,255,0.92)";
      ctx.fill();
      ctx.restore();
      drawContainImage(ctx, signImg, W - 182, H - 142, 140, 40);
      ctx.font = "600 15px system-ui, sans-serif";
      ctx.fillStyle = "#475569";
      ctx.textAlign = "center";
      ctx.fillText("Auth. Signatory", W - 112, H - 98);
    }

    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "center";
    ctx.font = "600 19px system-ui, sans-serif";
    const footLine1 = project.org_address || project.org_name || "";
    const footLine2 = project.org_phone ? `Ph: ${project.org_phone}` : "";
    ctx.fillText(footLine1.slice(0, 48), W / 2, H - 56);
    if (footLine2) {
      ctx.fillStyle = "rgba(255,255,255,0.8)";
      ctx.font = "500 18px system-ui, sans-serif";
      ctx.fillText(footLine2, W / 2, H - 26);
    }
  }

  function drawLandscapeFront(ctx, W, H, project, card, opts) {
    const { accent, secondary, photoImg, signImg, isDarkCard, fontFamily, fontScale, textColor } = opts;
    const headerH = 136;

    drawHeaderStyle(ctx, W, H, project, opts, headerH);

    // Photo on left
    const shape = project.photo_shape || "rounded";
    const photoX = 44;
    const photoY = shape === "circle" ? 186 : 166;
    const photoW = shape === "circle" ? 240 : 240;
    const photoH = shape === "circle" ? 240 : 296;

    drawPhotoWithFrame(ctx, photoImg, photoX, photoY, photoW, photoH, shape, accent);

    if (card.card_code) {
      ctx.save();
      roundRectPath(ctx, photoX, 480, photoW, 44, 10);
      ctx.fillStyle = accent;
      ctx.fill();
      ctx.fillStyle = isDarkCard ? "#111827" : "#ffffff";
      ctx.font = `800 ${Math.round(22 * fontScale)}px ${fontFamily}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(card.card_code, photoX + photoW / 2, 502);
      ctx.restore();
    }

    // Right column details
    const infoX = 316;
    const maxInfoW = W - infoX - 36;
    const fullName = (card.full_name || "FULL NAME").toUpperCase();
    const nameSize = fitText(ctx, fullName, maxInfoW, Math.round(38 * fontScale), "800", fontFamily);
    ctx.font = `800 ${nameSize}px ${fontFamily}`;
    ctx.fillStyle = textColor;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(fullName, infoX, 186);

    ctx.fillStyle = accent;
    ctx.fillRect(infoX, 214, 140, 5);

    const fields = project.fields || [];
    const values = card.fields || {};
    let y = 252;
    const maxY = H - 96;
    const step = Math.min(48, Math.floor((maxY - y) / Math.max(fields.length, 1)));

    for (const f of fields) {
      const val = values[f.key];
      if (!val) continue;
      if (y + step > maxY + 12) break;
      ctx.font = `600 ${Math.round(20 * fontScale)}px ${fontFamily}`;
      ctx.fillStyle = isDarkCard ? "#9ca3af" : "#64748b";
      ctx.fillText(f.label, infoX, y);

      const vSize = fitText(ctx, String(val), maxInfoW - 190, Math.round(22 * fontScale), "700", fontFamily);
      ctx.font = `700 ${vSize}px ${fontFamily}`;
      ctx.fillStyle = textColor;
      ctx.fillText(":  " + String(val), infoX + 178, y);

      ctx.fillStyle = isDarkCard ? "rgba(255,255,255,0.08)" : "rgba(148,163,184,0.22)";
      ctx.fillRect(infoX, y + step * 0.46, maxInfoW, 2);
      y += step;
    }

    // Signature bottom right
    if (signImg) {
      drawContainImage(ctx, signImg, W - 190, H - 134, 150, 44);
      ctx.font = "600 16px system-ui, sans-serif";
      ctx.fillStyle = "#64748b";
      ctx.textAlign = "center";
      ctx.fillText("Authorized Signatory", W - 115, H - 80);
    }

    // Footer bar
    ctx.fillStyle = secondary;
    ctx.fillRect(0, H - 62, W, 62);
    ctx.fillStyle = accent;
    ctx.fillRect(0, H - 62, W, 5);
    ctx.fillStyle = "#ffffff";
    ctx.font = "600 20px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText((project.org_address || project.org_name || "").slice(0, 56), 34, H - 30);
    if (project.org_phone) {
      ctx.textAlign = "right";
      ctx.fillText(`Ph: ${project.org_phone}`, W - 34, H - 30);
    }
  }

  function drawCardBack(ctx, W, H, isPortrait, project, card, opts) {
    const { accent, secondary, logoImg } = opts;

    // Top accent strip
    ctx.fillStyle = secondary;
    ctx.fillRect(0, 0, W, 86);
    ctx.fillStyle = accent;
    ctx.fillRect(0, 86, W, 8);

    ctx.fillStyle = "#ffffff";
    ctx.font = "800 28px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText((project.org_name || "IDENTITY DETAILS").toUpperCase().slice(0, 32), W / 2, 44);

    const backFields = project.back_fields || [];
    const values = card.fields || {};
    let y = 140;
    const padX = 42;
    const labelW = isPortrait ? 190 : 220;
    const valMaxW = W - padX * 2 - labelW - 10;

    ctx.textAlign = "left";
    for (const bf of backFields) {
      const val = values[bf.key];
      if (!val) continue;
      ctx.font = "700 21px system-ui, sans-serif";
      ctx.fillStyle = accent;
      ctx.fillText(bf.label, padX, y);

      ctx.font = "600 21px system-ui, sans-serif";
      ctx.fillStyle = "#0f172a";
      const lines = wrapLines(ctx, String(val), valMaxW, 2);
      lines.forEach((line, idx) => {
        ctx.fillText((idx === 0 ? ": " : "  ") + line, padX + labelW, y + idx * 28);
      });
      y += Math.max(44, lines.length * 28 + 18);
    }

    // QR Code
    if (project.show_qr && global.QRStudio) {
      const qrSize = isPortrait ? 210 : 184;
      const qrX = isPortrait ? (W - qrSize) / 2 : W - qrSize - 48;
      const qrY = isPortrait ? Math.max(y + 18, H - 470) : 136;

      ctx.save();
      roundRectPath(ctx, qrX - 14, qrY - 14, qrSize + 28, qrSize + 52, 16);
      ctx.fillStyle = "#f8fafc";
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#cbd5e1";
      ctx.stroke();
      ctx.restore();

      const qrPayload = `${project.org_name || ""}|${card.card_code || card.id}|${card.full_name || ""}`;
      global.QRStudio.drawQR(ctx, qrPayload, qrX, qrY, qrSize, secondary, "#ffffff");

      ctx.font = "700 18px system-ui, sans-serif";
      ctx.fillStyle = "#475569";
      ctx.textAlign = "center";
      ctx.fillText(card.card_code || "SCAN VERIFY", qrX + qrSize / 2, qrY + qrSize + 20);
    } else if (logoImg) {
      drawContainImage(ctx, logoImg, W / 2 - 60, H / 2 - 40, 120, 120);
    }

    // Terms & Return Notice
    const termsY = isPortrait ? H - 205 : H - 154;
    const termsW = isPortrait ? W - 84 : W - 290;
    ctx.save();
    roundRectPath(ctx, padX, termsY, termsW, 108, 12);
    ctx.fillStyle = hexToRgba(accent, 0.06);
    ctx.fill();
    ctx.restore();

    ctx.textAlign = "left";
    ctx.font = "700 18px system-ui, sans-serif";
    ctx.fillStyle = accent;
    ctx.fillText("IMPORTANT INSTRUCTIONS", padX + 16, termsY + 26);

    ctx.font = "500 18px system-ui, sans-serif";
    ctx.fillStyle = "#334155";
    const tLines = wrapLines(ctx, project.back_terms || "If found, please return to issuing office.", termsW - 32, 3);
    tLines.forEach((ln, idx) => {
      ctx.fillText(ln, padX + 16, termsY + 54 + idx * 24);
    });

    // Bottom bar
    ctx.fillStyle = secondary;
    ctx.fillRect(0, H - 64, W, 64);
    ctx.fillStyle = "#ffffff";
    ctx.font = "600 19px system-ui, sans-serif";
    ctx.textAlign = "center";
    const contact = [project.org_phone ? `Helpline: ${project.org_phone}` : "", project.org_address || ""]
      .filter(Boolean)
      .join("  •  ");
    ctx.fillText(contact.slice(0, 62), W / 2, H - 30);
  }

  global.CardRenderer = {
    renderCardFace,
    DPI_300_LANDSCAPE,
    DPI_300_PORTRAIT,
  };
})(window);
