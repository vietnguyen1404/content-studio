/* eslint-disable @typescript-eslint/no-unused-expressions, @typescript-eslint/no-unused-vars */
// Vẽ các lớp chữ có emoji/icon màu bằng AppKit/CoreText trên macOS (hỗ trợ Apple Color Emoji + font Be Vietnam Pro).
// Chạy qua: osascript -l JavaScript lib/text-png.jxa.js <fontsDir> <manifestJsonPath>
ObjC.import('Foundation');
ObjC.import('AppKit');
ObjC.import('CoreText');
ObjC.import('CoreGraphics');

function hexColor(hex, alpha) {
  const h = String(hex || '#FFFFFF').replace(/^#/, '');
  const r = parseInt(h.slice(0, 2), 16) / 255;
  const g = parseInt(h.slice(2, 4), 16) / 255;
  const b = parseInt(h.slice(4, 6), 16) / 255;
  return $.NSColor.colorWithCalibratedRedGreenBlueAlpha(r, g, b, alpha === undefined ? 1 : alpha);
}

function buildAttributed(runs, font, para, baseColor, hiColor, extraAttrs) {
  const s = $.NSMutableAttributedString.alloc.init;
  let offset = 0;
  for (let i = 0; i < runs.length; i++) {
    const run = runs[i];
    const ns = $(run.text);
    const len = Number(ns.length);
    s.mutableString.appendString(ns);
    if (len > 0) {
      const range = $.NSMakeRange(offset, len);
      s.addAttributeValueRange($.NSFontAttributeName, font, range);
      s.addAttributeValueRange($.NSParagraphStyleAttributeName, para, range);
      s.addAttributeValueRange($.NSForegroundColorAttributeName, run.highlight ? hiColor : baseColor, range);
      for (let j = 0; j < extraAttrs.length; j++) {
        s.addAttributeValueRange(extraAttrs[j][0], extraAttrs[j][1], range);
      }
    }
    offset += len;
  }
  return s;
}

function makeLayout(attrStr, boxW) {
  const storage = $.NSTextStorage.alloc.init;
  storage.setAttributedString(attrStr);
  const lm = $.NSLayoutManager.alloc.init;
  const tc = $.NSTextContainer.alloc.initWithContainerSize($.NSMakeSize(boxW, 10000));
  tc.setLineFragmentPadding(0);
  lm.addTextContainer(tc);
  storage.addLayoutManager(lm);
  lm.ensureLayoutForTextContainer(tc);
  return { storage, lm, tc };
}

function renderOneClip(W, H, clip) {
  const rep = $.NSBitmapImageRep.alloc.initWithBitmapDataPlanesPixelsWidePixelsHighBitsPerSampleSamplesPerPixelHasAlphaIsPlanarColorSpaceNameBytesPerRowBitsPerPixel(
    $(), W, H, 8, 4, true, false, $.NSCalibratedRGBColorSpace, 0, 0
  );
  const rawCtx = $.NSGraphicsContext.graphicsContextWithBitmapImageRep(rep);
  const cg = rawCtx.CGContext;
  // Lật trục Y để gốc (0, 0) nằm ở góc trên-trái giống CSS xem trước và ASS.
  $.CGContextTranslateCTM(cg, 0, H);
  $.CGContextScaleCTM(cg, 1, -1);
  const nsCtx = $.NSGraphicsContext.graphicsContextWithCGContextFlipped(cg, true);
  $.NSGraphicsContext.saveGraphicsState;
  $.NSGraphicsContext.setCurrentContext(nsCtx);

  const st = clip.style;
  // Tỉ lệ 0.655 khớp ASS_TO_CSS_FONT trong text-overlay.tsx (đo từ BeVietnamPro-Bold.ttf).
  const fontSize = Math.max(6, st.size * 0.655);
  const lineHeight = Math.max(8, st.size * 1.02);
  const fontName = st.bold ? 'BeVietnamPro-Bold' : 'BeVietnamPro-Medium';
  const font = $.NSFont.fontWithNameSize(fontName, fontSize)
    || (st.bold ? $.NSFont.boldSystemFontOfSize(fontSize) : $.NSFont.systemFontOfSize(fontSize));

  const para = $.NSMutableParagraphStyle.alloc.init;
  // macOS 11+ chuẩn hóa NSTextAlignment: Left = 0, Center = 1, Right = 2 (BridgeSupport cũ bị đảo 1/2 nên dùng số trực tiếp).
  const alignMap = { left: 0, center: 1, right: 2 };
  para.setAlignment(alignMap[st.align] !== undefined ? alignMap[st.align] : 1);
  para.setMinimumLineHeight(lineHeight);
  para.setMaximumLineHeight(lineHeight);
  para.setLineBreakMode(0);

  const cx = st.x * W;
  const cy = st.y * H;
  const boxW = st.maxWidth * W;
  const baseColor = hexColor(st.color, 1);
  const hiColor = hexColor(clip.highlightColor, 1);

  const fillStr = buildAttributed(clip.runs, font, para, baseColor, hiColor, []);
  const layout = makeLayout(fillStr, boxW);
  const used = layout.lm.usedRectForTextContainer(layout.tc);
  const blockH = Number(used.size.height);
  const ox = cx - boxW / 2;
  const oy = cy - blockH / 2;
  const glyphRange = layout.lm.glyphRangeForTextContainer(layout.tc);

  $.CGContextSaveGState(cg);
  if (st.rotate) {
    $.CGContextTranslateCTM(cg, cx, cy);
    $.CGContextRotateCTM(cg, (st.rotate * Math.PI) / 180);
    $.CGContextTranslateCTM(cg, -cx, -cy);
  }

  if (st.preset === 'box_dark' || st.preset === 'box_light' || st.preset === 'box_yellow') {
    const padX = Math.max(4, st.size * 0.16);
    const padY = Math.max(2, st.size * 0.06);
    const bgHex = st.preset === 'box_dark' ? '#181818' : st.preset === 'box_light' ? '#FFFFFF' : '#FFE500';
    hexColor(bgHex, 1).setFill;
    const totalGlyphs = Number(glyphRange.length);
    let g = 0;
    while (g < totalGlyphs) {
      const lr = layout.lm.lineFragmentRectForGlyphAtIndexEffectiveRange(g, $());
      const ur = layout.lm.lineFragmentUsedRectForGlyphAtIndexEffectiveRange(g, $());
      const uw = Number(ur.size.width);
      const uh = Number(ur.size.height);
      if (uw > 0 && uh > 0) {
        const bx = ox + Number(ur.origin.x) - padX;
        const by = oy + Number(ur.origin.y) - padY;
        $.NSBezierPath.fillRect($.NSMakeRect(bx, by, uw + padX * 2, uh + padY * 2));
      }
      let nextG = g + 1;
      const lrY = Number(lr.origin.y);
      while (nextG < totalGlyphs) {
        const nr = layout.lm.lineFragmentRectForGlyphAtIndexEffectiveRange(nextG, $());
        if (Math.abs(Number(nr.origin.y) - lrY) > 0.5) break;
        nextG++;
      }
      g = nextG;
    }
    layout.lm.drawGlyphsForGlyphRangeAtPoint(glyphRange, $.NSMakePoint(ox, oy));
  } else if (st.preset === 'outline') {
    const outlinePx = Math.max(4, Math.round(st.size * 0.085));
    const shadowPx = Math.max(2, Math.round(st.size * 0.04));
    const strokePct = Math.round(((outlinePx * 2) / fontSize) * 1000) / 10;

    $.CGContextSaveGState(cg);
    $.CGContextSetShadowWithColor(
      cg,
      $.CGSizeMake(shadowPx, -shadowPx),
      Math.max(1, shadowPx * 0.5),
      hexColor('#000000', 0.65).CGColor
    );
    const strokeStr = buildAttributed(clip.runs, font, para, baseColor, hiColor, [
      [$.NSStrokeWidthAttributeName, $.NSNumber.numberWithDouble(strokePct)],
      [$.NSStrokeColorAttributeName, $.NSColor.blackColor],
    ]);
    const sl = makeLayout(strokeStr, boxW);
    const sRange = sl.lm.glyphRangeForTextContainer(sl.tc);
    sl.lm.drawGlyphsForGlyphRangeAtPoint(sRange, $.NSMakePoint(ox, oy));
    $.CGContextRestoreGState(cg);

    layout.lm.drawGlyphsForGlyphRangeAtPoint(glyphRange, $.NSMakePoint(ox, oy));
  } else if (st.preset === 'shadow') {
    const sh = Math.max(3, st.size * 0.055);
    $.CGContextSaveGState(cg);
    $.CGContextSetShadowWithColor(
      cg,
      $.CGSizeMake(sh, -sh),
      sh * 1.4,
      hexColor('#000000', 0.75).CGColor
    );
    layout.lm.drawGlyphsForGlyphRangeAtPoint(glyphRange, $.NSMakePoint(ox, oy));
    $.CGContextRestoreGState(cg);
  } else {
    layout.lm.drawGlyphsForGlyphRangeAtPoint(glyphRange, $.NSMakePoint(ox, oy));
  }

  $.CGContextRestoreGState(cg);
  $.NSGraphicsContext.restoreGraphicsState;

  const png = rep.representationUsingTypeProperties($.NSBitmapImageFileTypePNG, $.NSDictionary.dictionary);
  if (!png.writeToFileAtomically(clip.outPath, true)) {
    throw new Error('Failed to write PNG: ' + clip.outPath);
  }
}

function run(argv) {
  const fontsDir = argv[0];
  const manifestPath = argv[1];

  const fm = $.NSFileManager.defaultManager;
  const files = fm.contentsOfDirectoryAtPathError(fontsDir, $());
  if (files && files.count) {
    const count = Number(files.count);
    for (let i = 0; i < count; i++) {
      const name = files.objectAtIndex(i).js;
      if (!name.endsWith('.ttf')) continue;
      const url = $.NSURL.fileURLWithPath(fontsDir + '/' + name);
      $.CTFontManagerRegisterFontsForURL(url, $.kCTFontManagerScopeProcess, $());
    }
  }

  const raw = $.NSString.stringWithContentsOfFileEncodingError(manifestPath, $.NSUTF8StringEncoding, $());
  if (!raw || !raw.js) throw new Error('Cannot read manifest: ' + manifestPath);
  const manifest = JSON.parse(raw.js);
  const W = manifest.width || 1080;
  const H = manifest.height || 1920;

  for (let i = 0; i < manifest.clips.length; i++) {
    renderOneClip(W, H, manifest.clips[i]);
  }
  return 'OK:' + manifest.clips.length;
}
