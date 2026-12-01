/* 300 DPI Card Canvas Renderer with Canva-Style Custom Size, Freeform Layout & Vector/Image Layers */
(function (global) {
  const DPI_300_LANDSCAPE = { w: 1011, h: 638 }; // 85.60 x 53.98 mm
  const DPI_300_PORTRAIT = { w: 638, h: 1011 };  // 53.98 x 85.60 mm

  const CARD_SIZE_PRESETS = {
    cr80_portrait: { label: "Standard ID Portrait (54 × 86 mm)", orientation: "portrait", w_mm: 54, h_mm: 85.6 },
    cr80_landscape: { label: "Standard ID Landscape (86 × 54 mm)", orientation: "landscape", w_mm: 85.6, h_mm: 54 },
    square_badge: { label: "Square Badge (70 × 70 mm)", orientation: "portrait", w_mm: 70, h_mm: 70 },
    event_vip: { label: "Large Event / VIP Pass (76 × 108 mm)", orientation: "portrait", w_mm: 76, h_mm: 108 },
    custom: { label: "Custom Card Size (mm)", orientation: null, w_mm: 54, h_mm: 85.6 },
  };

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

  function mmToPx300(mm) {
    return Math.max(360, Math.min(1800, Math.round((Number(mm) || 54) * (300 / 25.4))));
  }

  function getCardDims(project) {
    const lay = (project && project.custom_layout) || {};
    const isPortrait = ((project && project.orientation) || "portrait") === "portrait";
    if (lay.card_w_mm && lay.card_h_mm && (lay.card_size && lay.card_size !== "cr80_portrait" && lay.card_size !== "cr80_landscape")) {
      const w = mmToPx300(lay.card_w_mm);
      const h = mmToPx300(lay.card_h_mm);
      return { w, h, isPortrait: h >= w };
    }
    return isPortrait
      ? { w: DPI_300_PORTRAIT.w, h: DPI_300_PORTRAIT.h, isPortrait: true }
      : { w: DPI_300_LANDSCAPE.w, h: DPI_300_LANDSCAPE.h, isPortrait: false };
  }

  function getDefaultLayout(project) {
    const isPortrait = ((project && project.orientation) || "portrait") === "portrait";
    if (project && project.use_custom_bg) {
      return isPortrait
        ? { photo_x: 50, photo_y: 21, photo_size: 36, text_x: 50, text_y: 53, text_align: "center", photo_border: 4 }
        : { photo_x: 18, photo_y: 27, photo_size: 24, text_x: 34, text_y: 30, text_align: "left", photo_border: 4 };
    }
    return isPortrait
      ? { photo_x: 50, photo_y: 21, photo_size: 36, text_x: 50, text_y: 52, text_align: "center", photo_border: 4 }
      : { photo_x: 16, photo_y: 26, photo_size: 24, text_x: 31, text_y: 29, text_align: "left", photo_border: 4 };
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

  function polygonPath(ctx, cx, cy, sides, r, rotOffset = -Math.PI / 2) {
    ctx.beginPath();
    for (let i = 0; i < sides; i++) {
      const a = rotOffset + (i * Math.PI * 2) / sides;
      const px = cx + r * Math.cos(a);
      const py = cy + r * Math.sin(a);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  function starPath(ctx, cx, cy, spikes, outerR, innerR) {
    let rot = -Math.PI / 2;
    const step = Math.PI / spikes;
    ctx.beginPath();
    for (let i = 0; i < spikes; i++) {
      ctx.lineTo(cx + Math.cos(rot) * outerR, cy + Math.sin(rot) * outerR);
      rot += step;
      ctx.lineTo(cx + Math.cos(rot) * innerR, cy + Math.sin(rot) * innerR);
      rot += step;
    }
    ctx.closePath();
  }

  function drawCoverImage(ctx, img, x, y, w, h, radius = 0, clipFn = null) {
    ctx.save();
    if (clipFn) {
      clipFn();
      ctx.clip();
    } else if (radius > 0) {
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
      if (ctx.measureText(str).width <= Math.max(40, maxWidth)) break;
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
    return FONT_MAP[(project && project.font_family) || "sans"] || FONT_MAP.sans;
  }

  function drawLayerItem(ctx, W, H, layer, loadedImages, defaultFont, accent) {
    if (!layer || layer.hidden) return;
    ctx.save();
    ctx.globalAlpha = layer.opacity != null ? Math.max(0.05, Math.min(1, Number(layer.opacity))) : 1;

    const x = (Number(layer.x ?? 50) / 100) * W;
    const y = (Number(layer.y ?? 50) / 100) * H;
    const w = (Number(layer.w ?? 20) / 100) * W;
    const h = (Number(layer.h ?? 15) / 100) * H;
    const rot = (Number(layer.rotation || 0) * Math.PI) / 180;

    ctx.translate(x, y);
    if (rot) ctx.rotate(rot);

    const fill = layer.color || accent;
    const stroke = layer.strokeColor || "";
    const strokeW = Number(layer.strokeWidth || 0);

    if (layer.type === "shape") {
      const shape = layer.shape || "rect";
      ctx.fillStyle = fill;
      ctx.strokeStyle = stroke || fill;
      ctx.lineWidth = Math.max(2, strokeW || 4);

      if (shape === "circle") {
        const r = Math.min(w, h) / 2;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fill();
        if (strokeW > 0) ctx.stroke();
      } else if (shape === "ring") {
        const r = Math.min(w, h) / 2;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.lineWidth = Math.max(6, strokeW || Math.round(r * 0.22));
        ctx.strokeStyle = fill;
        ctx.stroke();
      } else if (shape === "pill") {
        roundRectPath(ctx, -w / 2, -h / 2, w, h, Math.min(w, h) / 2);
        ctx.fill();
        if (strokeW > 0) ctx.stroke();
      } else if (shape === "triangle") {
        polygonPath(ctx, 0, 0, 3, Math.min(w, h) / 2, -Math.PI / 2);
        ctx.fill();
        if (strokeW > 0) ctx.stroke();
      } else if (shape === "diamond") {
        ctx.beginPath();
        ctx.moveTo(0, -h / 2);
        ctx.lineTo(w / 2, 0);
        ctx.lineTo(0, h / 2);
        ctx.lineTo(-w / 2, 0);
        ctx.closePath();
        ctx.fill();
        if (strokeW > 0) ctx.stroke();
      } else if (shape === "star") {
        const r = Math.min(w, h) / 2;
        starPath(ctx, 0, 0, 5, r, r * 0.45);
        ctx.fill();
        if (strokeW > 0) ctx.stroke();
      } else if (shape === "ribbon") {
        ctx.beginPath();
        ctx.moveTo(-w / 2, -h / 2);
        ctx.lineTo(w / 2, -h / 2);
        ctx.lineTo(w / 2 - Math.min(26, h * 0.45), 0);
        ctx.lineTo(w / 2, h / 2);
        ctx.lineTo(-w / 2, h / 2);
        ctx.lineTo(-w / 2 + Math.min(26, h * 0.45), 0);
        ctx.closePath();
        ctx.fill();
      } else if (shape === "wave") {
        ctx.beginPath();
        ctx.moveTo(-w / 2, -h / 2);
        ctx.lineTo(w / 2, -h / 2);
        ctx.lineTo(w / 2, h * 0.25);
        ctx.quadraticCurveTo(w * 0.2, h * 0.65, 0, h * 0.2);
        ctx.quadraticCurveTo(-w * 0.25, -h * 0.25, -w / 2, h * 0.25);
        ctx.closePath();
        ctx.fill();
      } else if (shape === "line") {
        roundRectPath(ctx, -w / 2, -Math.max(4, h * 0.18) / 2, w, Math.max(4, h * 0.18), 4);
        ctx.fill();
      } else {
        roundRectPath(ctx, -w / 2, -h / 2, w, h, Number(layer.radius ?? 14));
        ctx.fill();
        if (strokeW > 0) ctx.stroke();
      }
    } else if (layer.type === "image") {
      const img = loadedImages.get(layer.src);
      if (img) {
        const rad = Number(layer.radius ?? 12);
        if (rad > 0) {
          roundRectPath(ctx, -w / 2, -h / 2, w, h, rad);
          ctx.clip();
        }
        drawContainImage(ctx, img, -w / 2, -h / 2, w, h);
      }
    } else if (layer.type === "text") {
      const ff = FONT_MAP[layer.fontFamily || ""] || defaultFont;
      const fSize = Math.max(14, Math.min(120, Math.round(Number(layer.fontSize || 28))));
      ctx.font = `${layer.fontWeight || "800"} ${fSize}px ${ff}`;
      ctx.fillStyle = layer.color || "#0f172a";
      ctx.textAlign = layer.align || "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(layer.text || "Custom Badge"), 0, 0);
    }

    ctx.restore();
  }

  async function renderCardFace(canvas, project, card, side = "front", scale = 1) {
    const seq = (canvas._renderSeq = (canvas._renderSeq || 0) + 1);
    const dims = getCardDims(project);
    const isPortrait = dims.isPortrait;

    const W = dims.w;
    const H = dims.h;
    const accent = project.accent_color || "#1d4ed8";
    const secondary = project.secondary_color || "#0f172a";
    const style = project.template_style || "modern_header";
    const fontFamily = resolveFont(project);
    const fontScale = Number(project.font_scale || 1.0) || 1.0;

    const lay = project.custom_layout || {};
    const layers = Array.isArray(lay.layers) ? lay.layers : [];
    const layerSrcs = [...new Set(layers.filter((l) => l && l.type === "image" && l.src).map((l) => l.src))];

    const [logoImg, photoImg, signImg, customFrontImg, customBackImg, ...layerImgs] = await Promise.all([
      loadImage(project.logo_data),
      loadImage(card.photo_data),
      loadImage(project.sign_data),
      project.use_custom_bg ? loadImage(project.custom_front_bg) : Promise.resolve(null),
      project.use_custom_bg ? loadImage(project.custom_back_bg) : Promise.resolve(null),
      ...layerSrcs.map((s) => loadImage(s)),
    ]);

    if (canvas._renderSeq !== seq) return;

    const loadedImages = new Map();
    layerSrcs.forEach((s, idx) => loadedImages.set(s, layerImgs[idx]));

    const targetW = Math.round(W * scale);
    const targetH = Math.round(H * scale);
    if (canvas.width !== targetW) canvas.width = targetW;
    if (canvas.height !== targetH) canvas.height = targetH;

    const ctx = canvas.getContext("2d");
    ctx.save();
    ctx.setTransform(scale, 0, 0, scale, 0, 0);

    const isDarkCard = style === "lanyard_dark";
    const cardBg = isDarkCard ? "#111827" : (project.card_bg_color || "#ffffff");
    const textColor = isDarkCard ? "#f8fafc" : (project.text_color || "#0f172a");
    ctx.fillStyle = cardBg;
    ctx.fillRect(0, 0, W, H);
    drawBgPattern(ctx, W, H, project.bg_pattern || "none", accent, isDarkCard);

    if (side === "front") {
      // Background decorative layers (below foreground details if marked behind: true)
      layers.filter((l) => (l.side || "front") === "front" && l.behind).forEach((l) => drawLayerItem(ctx, W, H, l, loadedImages, fontFamily, accent));

      if (project.use_custom_bg && customFrontImg) {
        drawCustomBgFront(ctx, W, H, isPortrait, project, card, { accent, secondary, photoImg, signImg, customFrontImg, fontFamily, fontScale, textColor });
      } else if (isPortrait) {
        drawPortraitFront(ctx, W, H, project, card, { accent, secondary, style, logoImg, photoImg, signImg, isDarkCard, fontFamily, fontScale, textColor });
      } else {
        drawLandscapeFront(ctx, W, H, project, card, { accent, secondary, style, logoImg, photoImg, signImg, isDarkCard, fontFamily, fontScale, textColor });
      }

      // Foreground Canva layers (shapes, stickers, imported images, extra text)
      layers.filter((l) => (l.side || "front") === "front" && !l.behind).forEach((l) => drawLayerItem(ctx, W, H, l, loadedImages, fontFamily, accent));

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
      layers.filter((l) => l.side === "back").forEach((l) => drawLayerItem(ctx, W, H, l, loadedImages, fontFamily, accent));
    }

    ctx.restore();
  }

  function drawFieldsBlock(ctx, startX, startY, maxW, align, W, H, project, card, opts) {
    const { accent, isDarkCard, fontFamily, fontScale, textColor } = opts;
    const lay = project.custom_layout || {};
    const showIdPill = lay.show_id_pill !== false;

    const fullName = (card.full_name || "FULL NAME").toUpperCase();
    const nameSize = fitText(ctx, fullName, maxW, Math.round(35 * fontScale), "800", fontFamily);
    ctx.font = `800 ${nameSize}px ${fontFamily}`;
    ctx.fillStyle = textColor;
    ctx.textAlign = align;
    ctx.textBaseline = "middle";
    ctx.fillText(fullName, startX, startY);

    let y = startY + Math.round(36 * fontScale);

    if (card.card_code && showIdPill) {
      const pillW = Math.min(270, maxW);
      const pillX = align === "center" ? startX - pillW / 2 : align === "right" ? startX - pillW : startX;
      ctx.save();
      roundRectPath(ctx, pillX, y - 6, pillW, 38, 10);
      ctx.fillStyle = hexToRgba(accent, isDarkCard ? 0.22 : 0.11);
      ctx.fill();
      ctx.fillStyle = accent;
      ctx.font = `700 ${Math.round(21 * fontScale)}px ${fontFamily}`;
      ctx.textAlign = "center";
      ctx.fillText(`ID: ${card.card_code}`, pillX + pillW / 2, y + 13);
      ctx.restore();
      y += 46;
    }

    const fields = project.fields || [];
    const values = card.fields || {};
    const maxY = H - (lay.show_footer === false ? 30 : 108);
    const rowStep = Math.min(44, Math.max(26, Math.floor((maxY - y) / Math.max(fields.length, 1))));

    ctx.textAlign = align;
    for (const f of fields) {
      const val = values[f.key];
      if (!val) continue;
      if (y + rowStep > maxY + 14) break;
      const line = `${f.label}: ${val}`;
      const sz = fitText(ctx, line, maxW, Math.round(20 * fontScale), "600", fontFamily);
      ctx.font = `700 ${sz}px ${fontFamily}`;
      ctx.fillStyle = textColor;
      ctx.fillText(line, startX, y);
      y += rowStep;
    }
  }

  function drawCustomBgFront(ctx, W, H, isPortrait, project, card, opts) {
    const { accent, signImg, customFrontImg, fontFamily, fontScale, textColor, photoImg } = opts;
    ctx.drawImage(customFrontImg, 0, 0, W, H);

    const lay = project.custom_layout || {};
    const shape = project.photo_shape || "rounded";
    const borderW = Number(lay.photo_border ?? 4);
    const pxPct = Number(lay.photo_x ?? (isPortrait ? 50 : 18));
    const pyPct = Number(lay.photo_y ?? (isPortrait ? 21 : 27));
    const sizePct = Number(lay.photo_size ?? (isPortrait ? 36 : 24));
    const txPct = Number(lay.text_x ?? (isPortrait ? 50 : 34));
    const tyPct = Number(lay.text_y ?? (isPortrait ? 53 : 30));
    const align = lay.text_align || (isPortrait && txPct >= 38 && txPct <= 62 ? "center" : "left");

    const photoW = Math.round((W * sizePct) / 100);
    const photoH = shape === "circle" || shape === "hexagon" ? photoW : Math.round(photoW * 1.22);
    const photoX = Math.round((W * pxPct) / 100 - photoW / 2);
    const photoY = Math.round((H * pyPct) / 100);

    drawPhotoWithFrame(ctx, photoImg, photoX, photoY, photoW, photoH, shape, accent, borderW);

    const textX = Math.round((W * txPct) / 100);
    const textY = Math.round((H * tyPct) / 100);
    const maxW = align === "center" ? Math.max(180, W - 64) : align === "right" ? Math.max(160, textX - 24) : Math.max(160, W - textX - 28);
    drawFieldsBlock(ctx, textX, textY, maxW, align, W, H, project, card, { accent, isDarkCard: false, fontFamily, fontScale, textColor });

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

  function drawPhotoWithFrame(ctx, photoImg, x, y, w, h, shape, accent, borderWidth = 4) {
    ctx.save();
    if (shape === "circle") {
      const r = Math.min(w, h) / 2;
      const cx = x + w / 2;
      const cy = y + h / 2;
      if (borderWidth > 0) {
        ctx.beginPath();
        ctx.arc(cx, cy, r + borderWidth + 3, 0, Math.PI * 2);
        ctx.fillStyle = hexToRgba(accent, 0.14);
        ctx.fill();
        ctx.lineWidth = borderWidth;
        ctx.strokeStyle = accent;
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.clip();
      drawCoverImage(ctx, photoImg, cx - r, cy - r, r * 2, r * 2, 0);
    } else if (shape === "hexagon") {
      const r = Math.min(w, h) / 2;
      const cx = x + w / 2;
      const cy = y + h / 2;
      if (borderWidth > 0) {
        polygonPath(ctx, cx, cy, 6, r + borderWidth + 3, -Math.PI / 2);
        ctx.fillStyle = hexToRgba(accent, 0.14);
        ctx.fill();
        ctx.lineWidth = borderWidth;
        ctx.strokeStyle = accent;
        ctx.stroke();
      }
      drawCoverImage(ctx, photoImg, cx - r, cy - r, r * 2, r * 2, 0, () => polygonPath(ctx, cx, cy, 6, r, -Math.PI / 2));
    } else {
      const rad = shape === "square" ? 2 : 16;
      if (borderWidth > 0) {
        roundRectPath(ctx, x - borderWidth - 2, y - borderWidth - 2, w + (borderWidth + 2) * 2, h + (borderWidth + 2) * 2, shape === "square" ? 4 : 22);
        ctx.fillStyle = hexToRgba(accent, 0.14);
        ctx.fill();
        ctx.lineWidth = borderWidth;
        ctx.strokeStyle = accent;
        ctx.stroke();
      }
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
    const lay = project.custom_layout || {};
    const headerH = Math.round(Math.min(185, H * 0.165));

    drawHeaderStyle(ctx, W, H, project, opts, headerH);

    // Role / Category badge
    if (lay.show_badge !== false) {
      const defaultCat = ({
        school: "STUDENT ID CARD",
        college: "STUDENT IDENTITY CARD",
        company: "EMPLOYEE ID CARD",
        event: "OFFICIAL ACCESS PASS",
      }[project.category] || "IDENTITY CARD");
      const catLabel = (project.badge_text || "").trim() || defaultCat;

      ctx.save();
      roundRectPath(ctx, W / 2 - 155, headerH - 20, 310, 40, 20);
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
      ctx.fillText(catLabel.toUpperCase(), W / 2, headerH);
      ctx.restore();
    }

    const shape = project.photo_shape || "rounded";
    const borderW = Number(lay.photo_border ?? 4);
    const hasCustomPos = Boolean(lay.custom_pos_active);

    if (hasCustomPos) {
      const pxPct = Number(lay.photo_x ?? 50);
      const pyPct = Number(lay.photo_y ?? 21);
      const sizePct = Number(lay.photo_size ?? 36);
      const txPct = Number(lay.text_x ?? 50);
      const tyPct = Number(lay.text_y ?? 52);
      const align = lay.text_align || "center";

      const photoW = Math.round((W * sizePct) / 100);
      const photoH = shape === "circle" || shape === "hexagon" ? photoW : Math.round(photoW * 1.22);
      const photoX = Math.round((W * pxPct) / 100 - photoW / 2);
      const photoY = Math.round((H * pyPct) / 100);
      drawPhotoWithFrame(ctx, photoImg, photoX, photoY, photoW, photoH, shape, accent, borderW);

      const textX = Math.round((W * txPct) / 100);
      const textY = Math.round((H * tyPct) / 100);
      const maxW = align === "center" ? Math.max(180, W - 64) : align === "right" ? Math.max(160, textX - 24) : Math.max(160, W - textX - 28);
      drawFieldsBlock(ctx, textX, textY, maxW, align, W, H, project, card, opts);
    } else {
      // Classic clean centered Portrait grid
      const photoW = shape === "circle" || shape === "hexagon" ? Math.round(W * 0.39) : Math.round(W * 0.36);
      const photoH = shape === "circle" || shape === "hexagon" ? photoW : Math.round(photoW * 1.21);
      const photoX = (W - photoW) / 2;
      const photoY = headerH + (shape === "circle" || shape === "hexagon" ? 48 : 42);

      drawPhotoWithFrame(ctx, photoImg, photoX, photoY, photoW, photoH, shape, accent, borderW);

      const nameY = photoY + photoH + 46;
      const fullName = (card.full_name || "FULL NAME").toUpperCase();
      const nameSize = fitText(ctx, fullName, W - 56, Math.round(36 * fontScale), "800", fontFamily);
      ctx.font = `800 ${nameSize}px ${fontFamily}`;
      ctx.fillStyle = textColor;
      ctx.textAlign = lay.text_align || "center";
      ctx.textBaseline = "middle";
      const anchorX = ctx.textAlign === "left" ? 42 : ctx.textAlign === "right" ? W - 42 : W / 2;
      ctx.fillText(fullName, anchorX, nameY);

      if (card.card_code && lay.show_id_pill !== false) {
        const pillX = ctx.textAlign === "left" ? 42 : ctx.textAlign === "right" ? W - 312 : W / 2 - 135;
        ctx.save();
        roundRectPath(ctx, pillX, nameY + 28, 270, 38, 10);
        ctx.fillStyle = hexToRgba(accent, isDarkCard ? 0.22 : 0.1);
        ctx.fill();
        ctx.fillStyle = accent;
        ctx.font = `700 ${Math.round(22 * fontScale)}px ${fontFamily}`;
        ctx.textAlign = "center";
        ctx.fillText(`ID: ${card.card_code}`, pillX + 135, nameY + 47);
        ctx.restore();
      }

      const fields = project.fields || [];
      const values = card.fields || {};
      let y = nameY + (card.card_code && lay.show_id_pill !== false ? 90 : 46);
      const maxY = H - (lay.show_footer === false ? 30 : 122);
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

        ctx.fillStyle = isDarkCard ? "rgba(255,255,255,0.08)" : "rgba(148,163,184,0.22)";
        ctx.fillRect(42, y + rowStep * 0.48, W - 84, 2);
        y += rowStep;
      }
    }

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

    if (lay.show_footer !== false) {
      const footH = 92;
      ctx.fillStyle = secondary;
      ctx.fillRect(0, H - footH, W, footH);
      ctx.fillStyle = accent;
      ctx.fillRect(0, H - footH, W, 6);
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
  }

  function drawLandscapeFront(ctx, W, H, project, card, opts) {
    const { accent, secondary, photoImg, signImg, isDarkCard, fontFamily, fontScale, textColor } = opts;
    const lay = project.custom_layout || {};
    const headerH = 136;

    drawHeaderStyle(ctx, W, H, project, opts, headerH);

    const shape = project.photo_shape || "rounded";
    const borderW = Number(lay.photo_border ?? 4);
    const hasCustomPos = Boolean(lay.custom_pos_active);

    if (hasCustomPos) {
      const pxPct = Number(lay.photo_x ?? 16);
      const pyPct = Number(lay.photo_y ?? 26);
      const sizePct = Number(lay.photo_size ?? 24);
      const txPct = Number(lay.text_x ?? 31);
      const tyPct = Number(lay.text_y ?? 29);
      const align = lay.text_align || "left";

      const photoW = Math.round((W * sizePct) / 100);
      const photoH = shape === "circle" || shape === "hexagon" ? photoW : Math.round(photoW * 1.22);
      const photoX = Math.round((W * pxPct) / 100 - photoW / 2);
      const photoY = Math.round((H * pyPct) / 100);
      drawPhotoWithFrame(ctx, photoImg, photoX, photoY, photoW, photoH, shape, accent, borderW);

      const textX = Math.round((W * txPct) / 100);
      const textY = Math.round((H * tyPct) / 100);
      const maxW = align === "center" ? Math.max(220, W - 80) : align === "right" ? Math.max(180, textX - 28) : Math.max(180, W - textX - 32);
      drawFieldsBlock(ctx, textX, textY, maxW, align, W, H, project, card, opts);
    } else {
      const photoX = 44;
      const photoY = shape === "circle" || shape === "hexagon" ? 186 : 166;
      const photoW = 240;
      const photoH = shape === "circle" || shape === "hexagon" ? 240 : 296;

      drawPhotoWithFrame(ctx, photoImg, photoX, photoY, photoW, photoH, shape, accent, borderW);

      if (card.card_code && lay.show_id_pill !== false) {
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

      const align = lay.text_align || "left";
      const infoX = align === "right" ? W - 36 : align === "center" ? (316 + W - 36) / 2 : 316;
      const maxInfoW = W - 316 - 36;
      const fullName = (card.full_name || "FULL NAME").toUpperCase();
      const nameSize = fitText(ctx, fullName, maxInfoW, Math.round(38 * fontScale), "800", fontFamily);
      ctx.font = `800 ${nameSize}px ${fontFamily}`;
      ctx.fillStyle = textColor;
      ctx.textAlign = align;
      ctx.textBaseline = "middle";
      ctx.fillText(fullName, infoX, 186);

      ctx.fillStyle = accent;
      const barX = align === "right" ? infoX - 140 : align === "center" ? infoX - 70 : infoX;
      ctx.fillRect(barX, 214, 140, 5);

      const fields = project.fields || [];
      const values = card.fields || {};
      let y = 252;
      const maxY = H - 96;
      const step = Math.min(48, Math.floor((maxY - y) / Math.max(fields.length, 1)));

      for (const f of fields) {
        const val = values[f.key];
        if (!val) continue;
        if (y + step > maxY + 12) break;
        ctx.textAlign = "left";
        ctx.font = `600 ${Math.round(20 * fontScale)}px ${fontFamily}`;
        ctx.fillStyle = isDarkCard ? "#9ca3af" : "#64748b";
        ctx.fillText(f.label, 316, y);

        const vSize = fitText(ctx, String(val), maxInfoW - 190, Math.round(22 * fontScale), "700", fontFamily);
        ctx.font = `700 ${vSize}px ${fontFamily}`;
        ctx.fillStyle = textColor;
        ctx.fillText(":  " + String(val), 316 + 178, y);

        ctx.fillStyle = isDarkCard ? "rgba(255,255,255,0.08)" : "rgba(148,163,184,0.22)";
        ctx.fillRect(316, y + step * 0.46, maxInfoW, 2);
        y += step;
      }
    }

    if (signImg) {
      drawContainImage(ctx, signImg, W - 190, H - 134, 150, 44);
      ctx.font = "600 16px system-ui, sans-serif";
      ctx.fillStyle = "#64748b";
      ctx.textAlign = "center";
      ctx.fillText("Authorized Signatory", W - 115, H - 80);
    }

    if (lay.show_footer !== false) {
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
  }

  function drawCardBack(ctx, W, H, isPortrait, project, card, opts) {
    const { accent, secondary, logoImg } = opts;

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

    const customLayout = project.custom_layout || {};
    const showBarcode = Boolean(customLayout.show_barcode) && Boolean(global.BarcodeStudio);
    if (project.show_qr && global.QRStudio) {
      const qrSize = isPortrait ? (showBarcode ? 174 : 210) : (showBarcode ? 156 : 184);
      const qrX = isPortrait ? (W - qrSize) / 2 : W - qrSize - 48;
      const qrY = isPortrait ? Math.max(y + 14, H - (showBarcode ? 518 : 470)) : 126;

      ctx.save();
      roundRectPath(ctx, qrX - 14, qrY - 14, qrSize + 28, qrSize + 48, 16);
      ctx.fillStyle = "#f8fafc";
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#cbd5e1";
      ctx.stroke();
      ctx.restore();

      const cardIdStr = String(card.id || "");
      const isSavedRealCard = Boolean(cardIdStr && cardIdStr !== "studio_preview" && !cardIdStr.startsWith("sample"));
      const rawBase = (global.ZEROINK_API_BASE || (global.location && /^https?:/.test(global.location.origin) ? global.location.origin : "") || "").replace(/\/+$/, "");
      const qrPayload = isSavedRealCard && rawBase
        ? `${rawBase}/verify/${encodeURIComponent(cardIdStr)}`
        : `${project.org_name || ""}|${card.card_code || card.id || ""}|${card.full_name || ""}`;
      global.QRStudio.drawQR(ctx, qrPayload, qrX, qrY, qrSize, secondary, "#ffffff");

      ctx.font = "700 17px system-ui, sans-serif";
      ctx.fillStyle = "#475569";
      ctx.textAlign = "center";
      ctx.fillText(card.card_code || "SCAN VERIFY", qrX + qrSize / 2, qrY + qrSize + 20);

      if (showBarcode) {
        const bcText = String(card.card_code || card.id || "ZEROINK-01").slice(0, 22);
        const bcW = isPortrait ? Math.min(340, W - 120) : Math.min(260, W - qrSize - 130);
        const bcH = isPortrait ? 64 : 58;
        const bcX = isPortrait ? (W - bcW) / 2 : padX;
        const bcY = isPortrait ? qrY + qrSize + 48 : H - 224;
        global.BarcodeStudio.drawCode128(ctx, bcText, bcX, bcY, bcW, bcH, "#0f172a", "#ffffff");
      }
    } else if (showBarcode) {
      const bcText = String(card.card_code || card.id || "ZEROINK-01").slice(0, 24);
      const bcW = isPortrait ? Math.min(380, W - 110) : 340;
      const bcH = 74;
      const bcX = (W - bcW) / 2;
      const bcY = isPortrait ? H - 305 : H - 240;
      global.BarcodeStudio.drawCode128(ctx, bcText, bcX, bcY, bcW, bcH, "#0f172a", "#ffffff");
    } else if (logoImg) {
      drawContainImage(ctx, logoImg, W / 2 - 60, H / 2 - 40, 120, 120);
    }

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
    getCardDims,
    getDefaultLayout,
    CARD_SIZE_PRESETS,
    DPI_300_LANDSCAPE,
    DPI_300_PORTRAIT,
  };
})(window);
