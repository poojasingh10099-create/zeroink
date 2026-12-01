/* Lightweight, self-contained QR Code matrix generator (Byte mode, Versions 1-6, EC Level M) */
(function (global) {
  const EXP = new Uint8Array(512);
  const LOG = new Uint8Array(256);
  let v = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = v;
    LOG[v] = i;
    v <<= 1;
    if (v & 0x100) v ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];

  function gfMul(a, b) {
    if (a === 0 || b === 0) return 0;
    return EXP[LOG[a] + LOG[b]];
  }

  function rsPoly(ecCount) {
    let poly = [1];
    for (let i = 0; i < ecCount; i++) {
      const next = new Array(poly.length + 1).fill(0);
      const factor = EXP[i];
      for (let j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMul(poly[j], factor);
      }
      poly = next;
    }
    return poly;
  }

  function rsCompute(data, ecCount) {
    const gen = rsPoly(ecCount);
    const res = new Uint8Array(data.length + ecCount);
    res.set(data, 0);
    for (let i = 0; i < data.length; i++) {
      const coef = res[i];
      if (coef !== 0) {
        for (let j = 0; j < gen.length; j++) {
          res[i + j] ^= gfMul(gen[j], coef);
        }
      }
    }
    return res.slice(data.length);
  }

  // Version specs for EC Level M: [totalDataCodewords, ecPerBlock, blocks]
  const SPECS_M = {
    1: { size: 21, data: 16, ec: 10, blocks: 1, align: [] },
    2: { size: 25, data: 28, ec: 16, blocks: 1, align: [6, 18] },
    3: { size: 29, data: 44, ec: 26, blocks: 1, align: [6, 22] },
    4: { size: 33, data: 64, ec: 18, blocks: 2, align: [6, 26] },
    5: { size: 37, data: 86, ec: 24, blocks: 2, align: [6, 30] },
    6: { size: 41, data: 108, ec: 16, blocks: 4, align: [6, 34] },
  };

  function encodeData(text) {
    const bytes = new TextEncoder().encode(text);
    let ver = 1;
    while (ver <= 6 && bytes.length + 2 > SPECS_M[ver].data) ver++;
    if (ver > 6) {
      const truncated = bytes.slice(0, SPECS_M[6].data - 2);
      return buildCodewords(truncated, 6);
    }
    return buildCodewords(bytes, ver);
  }

  function buildCodewords(bytes, ver) {
    const spec = SPECS_M[ver];
    const bits = [];
    const pushBits = (val, len) => {
      for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
    };
    pushBits(0b0100, 4); // Byte mode
    pushBits(bytes.length, 8);
    for (const b of bytes) pushBits(b, 8);
    const maxBits = spec.data * 8;
    const termLen = Math.min(4, maxBits - bits.length);
    pushBits(0, termLen);
    while (bits.length % 8 !== 0) bits.push(0);
    const padBytes = [0xec, 0x11];
    let p = 0;
    while (bits.length < maxBits) {
      pushBits(padBytes[p % 2], 8);
      p++;
    }
    const data = new Uint8Array(spec.data);
    for (let i = 0; i < spec.data; i++) {
      let val = 0;
      for (let b = 0; b < 8; b++) val = (val << 1) | bits[i * 8 + b];
      data[i] = val;
    }

    const blockSize = Math.floor(spec.data / spec.blocks);
    const extraBlocks = spec.data % spec.blocks;
    const dataBlocks = [];
    const ecBlocks = [];
    let offset = 0;
    for (let b = 0; b < spec.blocks; b++) {
      const len = blockSize + (b >= spec.blocks - extraBlocks ? 1 : 0);
      const slice = data.slice(offset, offset + len);
      offset += len;
      dataBlocks.push(slice);
      ecBlocks.push(rsCompute(slice, spec.ec));
    }

    const interleaved = [];
    const maxDataLen = blockSize + (extraBlocks > 0 ? 1 : 0);
    for (let i = 0; i < maxDataLen; i++) {
      for (let b = 0; b < spec.blocks; b++) {
        if (i < dataBlocks[b].length) interleaved.push(dataBlocks[b][i]);
      }
    }
    for (let i = 0; i < spec.ec; i++) {
      for (let b = 0; b < spec.blocks; b++) {
        interleaved.push(ecBlocks[b][i]);
      }
    }
    return { ver, spec, codewords: interleaved };
  }

  function makeMatrix(text) {
    const { spec, codewords } = encodeData(text);
    const n = spec.size;
    const grid = Array.from({ length: n }, () => new Int8Array(n).fill(-1));
    const fixed = Array.from({ length: n }, () => new Uint8Array(n));

    const setMod = (r, c, val, isFixed = true) => {
      if (r >= 0 && r < n && c >= 0 && c < n) {
        grid[r][c] = val ? 1 : 0;
        if (isFixed) fixed[r][c] = 1;
      }
    };

    const drawFinder = (r0, c0) => {
      for (let r = -1; r <= 7; r++) {
        for (let c = -1; c <= 7; c++) {
          const rr = r0 + r, cc = c0 + c;
          if (rr < 0 || rr >= n || cc < 0 || cc >= n) continue;
          const inOuter = r >= 0 && r <= 6 && c >= 0 && c <= 6;
          const onBorder = r === 0 || r === 6 || c === 0 || c === 6;
          const inInner = r >= 2 && r <= 4 && c >= 2 && c <= 4;
          setMod(rr, cc, inOuter && (onBorder || inInner));
        }
      }
    };

    drawFinder(0, 0);
    drawFinder(0, n - 7);
    drawFinder(n - 7, 0);

    for (let i = 8; i < n - 8; i++) {
      setMod(6, i, i % 2 === 0);
      setMod(i, 6, i % 2 === 0);
    }

    if (spec.align.length >= 2) {
      for (const r of spec.align) {
        for (const c of spec.align) {
          if (fixed[r][c]) continue;
          for (let dr = -2; dr <= 2; dr++) {
            for (let dc = -2; dc <= 2; dc++) {
              const border = Math.abs(dr) === 2 || Math.abs(dc) === 2;
              setMod(r + dr, c + dc, border || (dr === 0 && dc === 0));
            }
          }
        }
      }
    }

    // Reserve format info + dark module
    setMod(n - 8, 8, 1);
    for (let i = 0; i < 9; i++) {
      if (i !== 6) {
        fixed[8][i] = 1;
        fixed[i][8] = 1;
      }
    }
    for (let i = 0; i < 8; i++) {
      fixed[8][n - 1 - i] = 1;
      if (i < 7) fixed[n - 1 - i][8] = 1;
    }

    // Place data bits
    let bitIdx = 0;
    const totalBits = codewords.length * 8;
    let dir = -1;
    for (let col = n - 1; col > 0; col -= 2) {
      if (col === 6) col--;
      for (let i = 0; i < n; i++) {
        const r = dir === -1 ? n - 1 - i : i;
        for (let cOffset = 0; cOffset < 2; cOffset++) {
          const c = col - cOffset;
          if (fixed[r][c]) continue;
          let bit = 0;
          if (bitIdx < totalBits) {
            bit = (codewords[bitIdx >> 3] >> (7 - (bitIdx & 7))) & 1;
            bitIdx++;
          }
          // Mask 0: (r + c) % 2 === 0
          grid[r][c] = bit ^ ((r + c) % 2 === 0 ? 1 : 0);
        }
      }
      dir = -dir;
    }

    // Format info for EC Level M (00) + Mask 0 (000) -> 15-bit BCH + 0x5412 mask = 0x5412 ^ 0x0000 = 0x5412
    // Wait: let's compute exact BCH(15,5) for data=0b00000 -> 0 -> XOR 0b101010000010010 = 0x5412!
    const fmt = 0x5412;
    const fmtBits = [];
    for (let i = 14; i >= 0; i--) fmtBits.push((fmt >> i) & 1);
    const coords1 = [
      [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8],
      [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8],
    ];
    const coords2 = [
      [n - 1, 8], [n - 2, 8], [n - 3, 8], [n - 4, 8], [n - 5, 8], [n - 6, 8], [n - 7, 8],
      [8, n - 8], [8, n - 7], [8, n - 6], [8, n - 5], [8, n - 4], [8, n - 3], [8, n - 2], [8, n - 1],
    ];
    for (let i = 0; i < 15; i++) {
      grid[coords1[i][0]][coords1[i][1]] = fmtBits[i];
      grid[coords2[i][0]][coords2[i][1]] = fmtBits[i];
    }

    return grid;
  }

  function drawQR(ctx, text, x, y, size, fg = "#0f172a", bg = "#ffffff") {
    const grid = makeMatrix(String(text || "ID"));
    const n = grid.length;
    const quiet = 2;
    const cell = size / (n + quiet * 2);
    ctx.save();
    ctx.fillStyle = bg;
    ctx.fillRect(x, y, size, size);
    ctx.fillStyle = fg;
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (grid[r][c] === 1) {
          ctx.fillRect(
            x + (c + quiet) * cell,
            y + (r + quiet) * cell,
            Math.ceil(cell),
            Math.ceil(cell)
          );
        }
      }
    }
    ctx.restore();
  }

  global.QRStudio = { makeMatrix, drawQR };
})(window);
