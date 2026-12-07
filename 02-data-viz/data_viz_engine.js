/* ==========================================================================
   Studio Press Data Visualization Engine (02-data-viz)
   Version: 2.6.1
   Scope: Zero-dependency inline SVG chart engine (IIFE, file:// safe)
   Features:
     - 8 Flourish-style chart types with organic CSS/SVG growth animation
     - 4 color palettes (focus, categorical, pantone2027, theme-sync)
     - Print & reduced-motion freeze, replay(container), observeScroll(root)
   Rules: Max font-weight 500, >= 13px labels, 0px sharp corners, no internal title
   ========================================================================== */
(function () {
  'use strict';

  var CHART_LABELS = {
    'ranked-bar': '横向排序条形图',
    'grouped-column': '分组柱状图',
    'stacked-bar': '堆叠结构条形图',
    'line-trend': '折线趋势图',
    'slope-chart': '坡度对比图',
    'bullet-range': '目标区间子弹图',
    'quadrant-scatter': '二维象限散点图',
    'sankey-flow': '流向桑基图'
  };

  var PALETTES = {
    focus: {
      name: '重点聚焦（黑白灰为主）',
      series: ['#0F0E12', '#6E6C73', '#9C9AA2', '#C8C6CC', '#4E4C52'],
      muted: '#D5D3DA',
      band: '#E6E5E1',
      alert: '#C83223'
    },
    categorical: {
      name: '多类对照（工程多色）',
      series: ['#0F0E12', '#0530AD', '#EB4433', '#0B6E0B', '#6E6C73', '#1B6B70'],
      muted: '#D5D3DA',
      band: '#E6E5E1',
      alert: '#C83223'
    },
    pantone2027: {
      name: '2027 潘通·水光青',
      series: ['#1B6B70', '#0F0E12', '#85CED1', '#6E6C73', '#3A3840'],
      muted: '#DCEEEF',
      band: '#E3F3F4',
      alert: '#C83223'
    },
    theme: {
      name: '跟随页面主题色',
      series: ['#0F0E12', '#6E6C73', '#9C9AA2', '#C8C6CC', '#4E4C52'],
      muted: '#D5D3DA',
      band: '#E6E5E1',
      alert: '#C83223'
    }
  };

  var SVG_SCOPED_STYLE = [
    '<style>',
    '  .sp-dv-svg .sp-dv-grow-x { transform-box: fill-box; transform-origin: left center; }',
    '  .sp-dv-svg .sp-dv-grow-y { transform-box: fill-box; transform-origin: center bottom; }',
    '  .sp-dv-svg .sp-dv-grow-ydown { transform-box: fill-box; transform-origin: center top; }',
    '  .sp-dv-svg .sp-dv-pop { transform-box: fill-box; transform-origin: center; }',
    '  .sp-dv-svg.is-waiting * { animation: none !important; opacity: 0 !important; }',
    '  .sp-dv-svg.is-animate .sp-dv-grow-x { transform: scaleX(0); animation: spDvGrowX 580ms cubic-bezier(0.22, 1, 0.36, 1) forwards; }',
    '  .sp-dv-svg.is-animate .sp-dv-grow-y { transform: scaleY(0); animation: spDvGrowY 560ms cubic-bezier(0.22, 1, 0.36, 1) forwards; }',
    '  .sp-dv-svg.is-animate .sp-dv-grow-ydown { transform: scaleY(0); animation: spDvGrowYDown 520ms cubic-bezier(0.22, 1, 0.36, 1) forwards; }',
    '  .sp-dv-svg.is-animate .sp-dv-draw { stroke-dasharray: 100; stroke-dashoffset: 100; animation: spDvDrawLine 700ms cubic-bezier(0.22, 1, 0.36, 1) forwards; }',
    '  .sp-dv-svg.is-animate .sp-dv-pop { opacity: 0; transform: scale(0.15); animation: spDvPop 420ms cubic-bezier(0.22, 1, 0.36, 1) forwards; }',
    '  .sp-dv-svg.is-animate .sp-dv-sweep { clip-path: inset(0 100% 0 0); animation: spDvSweepX 680ms cubic-bezier(0.22, 1, 0.36, 1) forwards; }',
    '  .sp-dv-svg.is-animate .sp-dv-fade { opacity: 0; animation: spDvFadeIn 420ms cubic-bezier(0.22, 1, 0.36, 1) forwards; }',
    '  @keyframes spDvGrowX { from { transform: scaleX(0); } to { transform: scaleX(1); } }',
    '  @keyframes spDvGrowY { from { transform: scaleY(0); } to { transform: scaleY(1); } }',
    '  @keyframes spDvGrowYDown { from { transform: scaleY(0); } to { transform: scaleY(1); } }',
    '  @keyframes spDvDrawLine { from { stroke-dashoffset: 100; } to { stroke-dashoffset: 0; } }',
    '  @keyframes spDvPop { from { opacity: 0; transform: scale(0.15); } to { opacity: 1; transform: scale(1); } }',
    '  @keyframes spDvSweepX { from { clip-path: inset(0 100% 0 0); } to { clip-path: inset(0 0 0 0); } }',
    '  @keyframes spDvFadeIn { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: translateY(0); } }',
    '  @media print, (prefers-reduced-motion: reduce) {',
    '    .sp-dv-svg.is-waiting *, .sp-dv-svg * { animation: none !important; opacity: 1 !important; transform: none !important; stroke-dashoffset: 0 !important; clip-path: none !important; }',
    '  }',
    '</style>'
  ].join('\n');

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function parseCSV(csvText) {
    var lines = String(csvText || '')
      .replace(/\r\n/g, '\n')
      .replace(/\r/g, '\n')
      .split('\n');
    var clean = [];
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].trim();
      if (line) clean.push(line);
    }
    if (clean.length < 2) {
      return { headers: [], rows: [], seriesNames: [] };
    }
    var sep = clean[0].indexOf('\t') !== -1 && clean[0].indexOf(',') === -1 ? '\t' : ',';
    function splitRow(r) {
      var cells = r.split(sep);
      var out = [];
      for (var k = 0; k < cells.length; k++) out.push(cells[k].trim());
      return out;
    }
    var headers = splitRow(clean[0]);
    var rows = [];
    for (var r = 1; r < clean.length; r++) {
      var vals = splitRow(clean[r]);
      if (vals.length === 0 || !vals[0]) continue;
      var numVals = [];
      for (var c = 1; c < headers.length; c++) {
        var n = parseFloat(vals[c]);
        numVals.push(isNaN(n) ? 0 : n);
      }
      rows.push({
        label: vals[0],
        raw: vals,
        values: numVals
      });
    }
    return {
      headers: headers,
      rows: rows,
      seriesNames: headers.slice(1)
    };
  }

  function formatNum(v) {
    if (Math.abs(v) >= 1000) return Math.round(v).toString();
    if (Math.abs(v - Math.round(v)) < 0.001) return String(Math.round(v));
    return Number(v).toFixed(1);
  }

  function resolveThemeColor() {
    if (typeof window === 'undefined' || !document.documentElement) return '#0F0E12';
    var cs = getComputedStyle(document.documentElement);
    var accentText = (cs.getPropertyValue('--accent-text') || '').trim();
    var accent = (cs.getPropertyValue('--accent') || '').trim();
    var picked = accentText || accent || '#0F0E12';
    if (!picked || picked === 'transparent') return '#0F0E12';
    return picked;
  }

  function getPalette(name) {
    if (name === 'theme') {
      var themeCol = resolveThemeColor();
      var fillAccent = '#0F0E12';
      if (typeof window !== 'undefined' && document.documentElement) {
        var accentRaw = (getComputedStyle(document.documentElement).getPropertyValue('--accent') || '').trim();
        if (accentRaw && document.documentElement.getAttribute('data-accent') === 'surgical') {
          fillAccent = accentRaw;
        }
      }
      return {
        name: PALETTES.theme.name,
        series: [themeCol, '#4E4C52', '#8A8890', '#B4B2BA', '#0F0E12'],
        muted: '#D5D3DA',
        band: '#E6E5E1',
        alert: '#C83223',
        fillPrimary: themeCol,
        accentRaw: fillAccent
      };
    }
    return PALETTES[name] || PALETTES.focus;
  }

  function renderLegend(seriesNames, colors, xStart, yStart) {
    if (!seriesNames || seriesNames.length <= 1) return '';
    var parts = [];
    var x = xStart;
    for (var i = 0; i < seriesNames.length; i++) {
      var label = seriesNames[i];
      var col = colors[i % colors.length];
      parts.push('<rect x="' + x + '" y="' + (yStart - 10) + '" width="12" height="12" fill="' + col + '" />');
      parts.push('<text x="' + (x + 17) + '" y="' + yStart + '" fill="#0F0E12" font-size="13" font-weight="400">' + esc(label) + '</text>');
      x += Math.max(82, label.length * 14 + 34);
    }
    return parts.join('');
  }

  function niceMax(val) {
    if (val <= 0) return 10;
    var exp = Math.floor(Math.log(val) / Math.LN10);
    var base = Math.pow(10, exp);
    var f = val / base;
    var nice = 10;
    if (f <= 1.2) nice = 1.2;
    else if (f <= 1.5) nice = 1.5;
    else if (f <= 2) nice = 2;
    else if (f <= 2.5) nice = 2.5;
    else if (f <= 3) nice = 3;
    else if (f <= 4) nice = 4;
    else if (f <= 5) nice = 5;
    else if (f <= 6) nice = 6;
    else if (f <= 8) nice = 8;
    return nice * base;
  }

  function renderRankedBar(data, opts, pal) {
    var rows = data.rows.slice().sort(function (a, b) {
      return (b.values[0] || 0) - (a.values[0] || 0);
    });
    var w = 720;
    var padL = 176;
    var padR = 72;
    var padT = 36;
    var rowH = 38;
    var h = Math.max(180, padT + rows.length * rowH + 24);
    var plotW = w - padL - padR;

    var maxV = 0;
    for (var i = 0; i < rows.length; i++) {
      if ((rows[i].values[0] || 0) > maxV) maxV = rows[i].values[0] || 0;
    }
    maxV = niceMax(maxV);

    var svg = [];
    if (opts.unit) {
      svg.push('<text x="' + padL + '" y="20" fill="#4E4C52" font-size="13" font-weight="400">单位：' + esc(opts.unit) + '</text>');
    }
    for (var g = 0; g <= 4; g++) {
      var gx = padL + (plotW * g) / 4;
      svg.push('<line x1="' + gx.toFixed(1) + '" y1="' + (padT - 6) + '" x2="' + gx.toFixed(1) + '" y2="' + (h - 24) + '" stroke="#E4E2DD" stroke-width="1" />');
      svg.push('<text x="' + gx.toFixed(1) + '" y="' + (h - 6) + '" text-anchor="middle" fill="#6E6C73" font-size="13" font-weight="400">' + formatNum((maxV * g) / 4) + '</text>');
    }
    for (var r = 0; r < rows.length; r++) {
      var item = rows[r];
      var val = item.values[0] || 0;
      var y = padT + r * rowH;
      var bw = maxV > 0 ? (val / maxV) * plotW : 0;
      var isTop = r === 0 || (opts.highlightLabel && item.label.indexOf(opts.highlightLabel) !== -1);
      var fillCol = isTop ? pal.series[0] : (opts.palette === 'categorical' ? pal.series[r % pal.series.length] : pal.series[1]);
      var delayBar = r * 65;
      var delayLbl = r * 65 + 260;
      svg.push('<text x="' + (padL - 12) + '" y="' + (y + 20) + '" text-anchor="end" fill="#0F0E12" font-size="13" font-weight="' + (isTop ? '500' : '400') + '">' + esc(item.label) + '</text>');
      svg.push('<rect class="sp-dv-grow-x" style="animation-delay:' + delayBar + 'ms" x="' + padL + '" y="' + (y + 7) + '" width="' + Math.max(2, bw).toFixed(1) + '" height="18" fill="' + fillCol + '"><title>' + esc(item.label) + ': ' + formatNum(val) + '</title></rect>');
      svg.push('<text class="sp-dv-fade" style="animation-delay:' + delayLbl + 'ms" x="' + (padL + bw + 8).toFixed(1) + '" y="' + (y + 20) + '" fill="#0F0E12" font-size="13" font-weight="500">' + formatNum(val) + '</text>');
    }
    return { width: w, height: h, inner: svg.join('') };
  }

  function renderGroupedColumn(data, opts, pal) {
    var rows = data.rows;
    var sNames = data.seriesNames.length ? data.seriesNames : ['数值'];
    var w = 720;
    var h = 320;
    var padL = 56;
    var padR = 24;
    var padT = 46;
    var padB = 48;
    var plotW = w - padL - padR;
    var plotH = h - padT - padB;

    var maxV = 0;
    for (var i = 0; i < rows.length; i++) {
      for (var s = 0; s < sNames.length; s++) {
        if ((rows[i].values[s] || 0) > maxV) maxV = rows[i].values[s] || 0;
      }
    }
    maxV = niceMax(maxV);

    var svg = [];
    svg.push(renderLegend(sNames, pal.series, padL, 20));
    for (var g = 0; g <= 4; g++) {
      var gy = padT + plotH - (plotH * g) / 4;
      svg.push('<line x1="' + padL + '" y1="' + gy.toFixed(1) + '" x2="' + (w - padR) + '" y2="' + gy.toFixed(1) + '" stroke="' + (g === 0 ? '#0F0E12' : '#E4E2DD') + '" stroke-width="1" />');
      svg.push('<text x="' + (padL - 8) + '" y="' + (gy + 4).toFixed(1) + '" text-anchor="end" fill="#6E6C73" font-size="13" font-weight="400">' + formatNum((maxV * g) / 4) + '</text>');
    }

    var groupW = plotW / Math.max(1, rows.length);
    var barArea = Math.min(groupW * 0.72, 110);
    var singleW = barArea / Math.max(1, sNames.length);
    var barIdx = 0;

    for (var r = 0; r < rows.length; r++) {
      var gxStart = padL + r * groupW + (groupW - barArea) / 2;
      for (var c = 0; c < sNames.length; c++) {
        var v = rows[r].values[c] || 0;
        var bh = maxV > 0 ? (v / maxV) * plotH : 0;
        var bx = gxStart + c * singleW;
        var by = padT + plotH - bh;
        var col = pal.series[c % pal.series.length];
        var delayB = barIdx * 48;
        var delayL = delayB + 260;
        barIdx++;
        svg.push('<rect class="sp-dv-grow-y" style="animation-delay:' + delayB + 'ms" x="' + bx.toFixed(1) + '" y="' + by.toFixed(1) + '" width="' + Math.max(4, singleW - 3).toFixed(1) + '" height="' + Math.max(1, bh).toFixed(1) + '" fill="' + col + '"><title>' + esc(rows[r].label) + ' · ' + esc(sNames[c]) + ': ' + formatNum(v) + '</title></rect>');
        svg.push('<text class="sp-dv-fade" style="animation-delay:' + delayL + 'ms" x="' + (bx + (singleW - 3) / 2).toFixed(1) + '" y="' + (by - 5).toFixed(1) + '" text-anchor="middle" fill="#0F0E12" font-size="13" font-weight="400">' + formatNum(v) + '</text>');
      }
      svg.push('<text x="' + (padL + r * groupW + groupW / 2).toFixed(1) + '" y="' + (h - 18) + '" text-anchor="middle" fill="#0F0E12" font-size="13" font-weight="400">' + esc(rows[r].label) + '</text>');
    }
    return { width: w, height: h, inner: svg.join('') };
  }

  function renderStackedBar(data, opts, pal) {
    var rows = data.rows;
    var sNames = data.seriesNames.length ? data.seriesNames : ['分量'];
    var w = 720;
    var padL = 160;
    var padR = 72;
    var padT = 46;
    var rowH = 42;
    var h = Math.max(200, padT + rows.length * rowH + 28);
    var plotW = w - padL - padR;

    var totals = [];
    var maxT = 0;
    for (var i = 0; i < rows.length; i++) {
      var sum = 0;
      for (var s = 0; s < sNames.length; s++) sum += Math.max(0, rows[i].values[s] || 0);
      totals.push(sum);
      if (sum > maxT) maxT = sum;
    }
    maxT = niceMax(maxT);

    var svg = [];
    svg.push(renderLegend(sNames, pal.series, padL, 20));
    for (var g = 0; g <= 4; g++) {
      var gx = padL + (plotW * g) / 4;
      svg.push('<line x1="' + gx.toFixed(1) + '" y1="' + (padT - 4) + '" x2="' + gx.toFixed(1) + '" y2="' + (h - 24) + '" stroke="#E4E2DD" stroke-width="1" />');
      svg.push('<text x="' + gx.toFixed(1) + '" y="' + (h - 6) + '" text-anchor="middle" fill="#6E6C73" font-size="13" font-weight="400">' + formatNum((maxT * g) / 4) + '</text>');
    }

    for (var r = 0; r < rows.length; r++) {
      var y = padT + r * rowH;
      svg.push('<text x="' + (padL - 12) + '" y="' + (y + 22) + '" text-anchor="end" fill="#0F0E12" font-size="13" font-weight="400">' + esc(rows[r].label) + '</text>');
      var curX = padL;
      for (var c = 0; c < sNames.length; c++) {
        var val = Math.max(0, rows[r].values[c] || 0);
        var segW = maxT > 0 ? (val / maxT) * plotW : 0;
        var col = pal.series[c % pal.series.length];
        if (segW > 0) {
          var delaySeg = r * 70 + c * 45;
          svg.push('<rect class="sp-dv-grow-x" style="animation-delay:' + delaySeg + 'ms" x="' + curX.toFixed(1) + '" y="' + (y + 8) + '" width="' + segW.toFixed(1) + '" height="20" fill="' + col + '"><title>' + esc(rows[r].label) + ' · ' + esc(sNames[c]) + ': ' + formatNum(val) + '</title></rect>');
        }
        curX += segW;
      }
      svg.push('<text class="sp-dv-fade" style="animation-delay:' + (r * 70 + 300) + 'ms" x="' + (curX + 8).toFixed(1) + '" y="' + (y + 22) + '" fill="#0F0E12" font-size="13" font-weight="500">' + formatNum(totals[r]) + '</text>');
    }
    return { width: w, height: h, inner: svg.join('') };
  }

  function renderLineTrend(data, opts, pal) {
    var rows = data.rows;
    var sNames = data.seriesNames.length ? data.seriesNames : ['数值'];
    var w = 720;
    var h = 320;
    var padL = 62;
    var padR = 32;
    var padT = 46;
    var padB = 46;
    var plotW = w - padL - padR;
    var plotH = h - padT - padB;

    var maxV = 0;
    for (var i = 0; i < rows.length; i++) {
      for (var s = 0; s < sNames.length; s++) {
        if ((rows[i].values[s] || 0) > maxV) maxV = rows[i].values[s] || 0;
      }
    }
    maxV = niceMax(maxV);

    var svg = [];
    svg.push(renderLegend(sNames, pal.series, padL, 20));
    for (var g = 0; g <= 4; g++) {
      var gy = padT + plotH - (plotH * g) / 4;
      svg.push('<line x1="' + padL + '" y1="' + gy.toFixed(1) + '" x2="' + (w - padR) + '" y2="' + gy.toFixed(1) + '" stroke="' + (g === 0 ? '#0F0E12' : '#E4E2DD') + '" stroke-width="1" />');
      svg.push('<text x="' + (padL - 8) + '" y="' + (gy + 4).toFixed(1) + '" text-anchor="end" fill="#6E6C73" font-size="13" font-weight="400">' + formatNum((maxV * g) / 4) + '</text>');
    }

    var n = Math.max(1, rows.length - 1);
    for (var r = 0; r < rows.length; r++) {
      var xLbl = padL + (plotW * r) / n;
      svg.push('<text x="' + xLbl.toFixed(1) + '" y="' + (h - 16) + '" text-anchor="middle" fill="#0F0E12" font-size="13" font-weight="400">' + esc(rows[r].label) + '</text>');
    }

    for (var c = 0; c < sNames.length; c++) {
      var col = pal.series[c % pal.series.length];
      var pts = [];
      for (var idx = 0; idx < rows.length; idx++) {
        var px = padL + (plotW * idx) / n;
        var py = padT + plotH - ((rows[idx].values[c] || 0) / maxV) * plotH;
        pts.push(px.toFixed(1) + ',' + py.toFixed(1));
      }
      var lineDelay = c * 120;
      svg.push('<polyline class="sp-dv-draw" pathLength="100" style="animation-delay:' + lineDelay + 'ms" fill="none" stroke="' + col + '" stroke-width="' + (c === 0 ? '2.5' : '1.75') + '" points="' + pts.join(' ') + '" />');
      for (var pIdx = 0; pIdx < rows.length; pIdx++) {
        var cx = padL + (plotW * pIdx) / n;
        var val = rows[pIdx].values[c] || 0;
        var cy = padT + plotH - (val / maxV) * plotH;
        var ptDelay = lineDelay + pIdx * 75 + 140;
        svg.push('<circle class="sp-dv-pop" style="animation-delay:' + ptDelay + 'ms" cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" r="4" fill="' + col + '"><title>' + esc(rows[pIdx].label) + ' · ' + esc(sNames[c]) + ': ' + formatNum(val) + '</title></circle>');
        if (c === 0) {
          var lblX = pIdx === 0 ? cx + 10 : cx;
          var lblAnchor = pIdx === 0 ? 'start' : 'middle';
          svg.push('<text class="sp-dv-fade" style="animation-delay:' + (ptDelay + 80) + 'ms" x="' + lblX.toFixed(1) + '" y="' + (cy - 10).toFixed(1) + '" text-anchor="' + lblAnchor + '" fill="' + col + '" font-size="13" font-weight="500">' + formatNum(val) + '</text>');
        }
      }
    }
    return { width: w, height: h, inner: svg.join('') };
  }

  function renderSlopeChart(data, opts, pal) {
    var rows = data.rows;
    var sNames = data.seriesNames;
    var leftName = sNames[0] || '对比前';
    var rightName = sNames.length > 1 ? sNames[1] : (sNames[0] || '对比后');
    var w = 720;
    var h = Math.max(260, rows.length * 46 + 90);
    var xLeft = 220;
    var xRight = 500;
    var padT = 48;
    var padB = 34;
    var plotH = h - padT - padB;

    var maxV = 0;
    for (var i = 0; i < rows.length; i++) {
      var v1 = rows[i].values[0] || 0;
      var v2 = rows[i].values.length > 1 ? rows[i].values[1] : v1;
      if (v1 > maxV) maxV = v1;
      if (v2 > maxV) maxV = v2;
    }
    maxV = niceMax(maxV);

    var svg = [];
    svg.push('<text x="' + xLeft + '" y="24" text-anchor="middle" fill="#0F0E12" font-size="14" font-weight="500">' + esc(leftName) + '</text>');
    svg.push('<text x="' + xRight + '" y="24" text-anchor="middle" fill="#0F0E12" font-size="14" font-weight="500">' + esc(rightName) + '</text>');
    svg.push('<line x1="' + xLeft + '" y1="' + padT + '" x2="' + xLeft + '" y2="' + (h - padB) + '" stroke="#C8C6CC" stroke-width="1" />');
    svg.push('<line x1="' + xRight + '" y1="' + padT + '" x2="' + xRight + '" y2="' + (h - padB) + '" stroke="#C8C6CC" stroke-width="1" />');

    for (var r = 0; r < rows.length; r++) {
      var a = rows[r].values[0] || 0;
      var b = rows[r].values.length > 1 ? rows[r].values[1] : a;
      var y1 = padT + plotH - (a / maxV) * plotH;
      var y2 = padT + plotH - (b / maxV) * plotH;
      var col = pal.series[r % pal.series.length];
      var dSlope = r * 95;
      svg.push('<line class="sp-dv-draw" pathLength="100" style="animation-delay:' + dSlope + 'ms" x1="' + xLeft + '" y1="' + y1.toFixed(1) + '" x2="' + xRight + '" y2="' + y2.toFixed(1) + '" stroke="' + col + '" stroke-width="2" />');
      svg.push('<circle class="sp-dv-pop" style="animation-delay:' + dSlope + 'ms" cx="' + xLeft + '" cy="' + y1.toFixed(1) + '" r="4" fill="' + col + '" />');
      svg.push('<circle class="sp-dv-pop" style="animation-delay:' + (dSlope + 260) + 'ms" cx="' + xRight + '" cy="' + y2.toFixed(1) + '" r="4" fill="' + col + '" />');
      svg.push('<text x="' + (xLeft - 12) + '" y="' + (y1 + 4).toFixed(1) + '" text-anchor="end" fill="#0F0E12" font-size="13" font-weight="400">' + esc(rows[r].label) + '  ' + formatNum(a) + '</text>');
      svg.push('<text class="sp-dv-fade" style="animation-delay:' + (dSlope + 280) + 'ms" x="' + (xRight + 12) + '" y="' + (y2 + 4).toFixed(1) + '" text-anchor="start" fill="' + col + '" font-size="13" font-weight="500">' + formatNum(b) + '</text>');
    }
    return { width: w, height: h, inner: svg.join('') };
  }

  function renderBulletRange(data, opts, pal) {
    var rows = data.rows;
    var w = 720;
    var padL = 176;
    var padR = 96;
    var padT = 36;
    var rowH = 44;
    var h = Math.max(190, padT + rows.length * rowH + 26);
    var plotW = w - padL - padR;

    var maxV = 0;
    for (var i = 0; i < rows.length; i++) {
      for (var k = 0; k < rows[i].values.length; k++) {
        if (rows[i].values[k] > maxV) maxV = rows[i].values[k];
      }
    }
    maxV = niceMax(maxV * 1.15);

    var svg = [];
    svg.push('<text x="' + padL + '" y="20" fill="#4E4C52" font-size="13" font-weight="400">深条：实际值 · 灰底带：目标区间（列2~列3 或 列2 基准）</text>');
    for (var r = 0; r < rows.length; r++) {
      var vals = rows[r].values;
      var actual = vals[0] || 0;
      var tMin = vals.length >= 3 ? Math.min(vals[1], vals[2]) : 0;
      var tMax = vals.length >= 3 ? Math.max(vals[1], vals[2]) : (vals[1] || actual * 0.8);
      var y = padT + r * rowH;

      svg.push('<text x="' + (padL - 12) + '" y="' + (y + 22) + '" text-anchor="end" fill="#0F0E12" font-size="13" font-weight="400">' + esc(rows[r].label) + '</text>');
      svg.push('<rect x="' + padL + '" y="' + (y + 10) + '" width="' + plotW + '" height="16" fill="#F2F1EE" />');
      var bx1 = padL + (tMin / maxV) * plotW;
      var bwBand = Math.max(6, ((tMax - tMin) / maxV) * plotW);
      svg.push('<rect x="' + bx1.toFixed(1) + '" y="' + (y + 10) + '" width="' + bwBand.toFixed(1) + '" height="16" fill="' + pal.band + '" stroke="#B4B2BA" stroke-width="1" />');
      var aw = (actual / maxV) * plotW;
      var inRange = actual >= tMin && actual <= tMax;
      var barCol = inRange ? pal.series[0] : pal.alert;
      var delayB = r * 70;
      svg.push('<rect class="sp-dv-grow-x" style="animation-delay:' + delayB + 'ms" x="' + padL + '" y="' + (y + 14) + '" width="' + Math.max(3, aw).toFixed(1) + '" height="8" fill="' + barCol + '" />');
      svg.push('<line x1="' + (padL + (tMax / maxV) * plotW).toFixed(1) + '" y1="' + (y + 6) + '" x2="' + (padL + (tMax / maxV) * plotW).toFixed(1) + '" y2="' + (y + 30) + '" stroke="#0F0E12" stroke-width="1.5" />');
      svg.push('<text class="sp-dv-fade" style="animation-delay:' + (delayB + 260) + 'ms" x="' + (padL + plotW + 10) + '" y="' + (y + 22) + '" fill="' + barCol + '" font-size="13" font-weight="500">' + formatNum(actual) + (inRange ? ' 达标' : ' 越界') + '</text>');
    }
    return { width: w, height: h, inner: svg.join('') };
  }

  function renderQuadrantScatter(data, opts, pal) {
    var rows = data.rows;
    var sNames = data.seriesNames;
    var xName = sNames[0] || '维度 X';
    var yName = sNames[1] || '维度 Y';
    var w = 720;
    var h = 340;
    var padL = 54;
    var padR = 48;
    var padT = 42;
    var padB = 48;
    var plotW = w - padL - padR;
    var plotH = h - padT - padB;

    var maxX = 0;
    var maxY = 0;
    for (var i = 0; i < rows.length; i++) {
      var xv = rows[i].values[0] || 0;
      var yv = rows[i].values.length > 1 ? rows[i].values[1] : xv;
      if (xv > maxX) maxX = xv;
      if (yv > maxY) maxY = yv;
    }
    maxX = niceMax(maxX * 1.1);
    maxY = niceMax(maxY * 1.1);

    var svg = [];
    svg.push('<rect x="' + padL + '" y="' + padT + '" width="' + plotW + '" height="' + plotH + '" fill="#FAF9F7" stroke="#D8D6DC" stroke-width="1" />');
    svg.push('<line x1="' + (padL + plotW / 2).toFixed(1) + '" y1="' + padT + '" x2="' + (padL + plotW / 2).toFixed(1) + '" y2="' + (padT + plotH) + '" stroke="#9C9AA2" stroke-width="1" stroke-dasharray="4 4" />');
    svg.push('<line x1="' + padL + '" y1="' + (padT + plotH / 2).toFixed(1) + '" x2="' + (padL + plotW) + '" y2="' + (padT + plotH / 2).toFixed(1) + '" stroke="#9C9AA2" stroke-width="1" stroke-dasharray="4 4" />');

    svg.push('<text x="' + (padL + plotW / 2) + '" y="' + (h - 12) + '" text-anchor="middle" fill="#4E4C52" font-size="13" font-weight="400">横轴：' + esc(xName) + '</text>');
    svg.push('<text x="' + padL + '" y="24" text-anchor="start" fill="#4E4C52" font-size="13" font-weight="400">纵轴：' + esc(yName) + '</text>');

    for (var r = 0; r < rows.length; r++) {
      var xVal = rows[r].values[0] || 0;
      var yVal = rows[r].values.length > 1 ? rows[r].values[1] : xVal;
      var cx = padL + (xVal / maxX) * plotW;
      var cy = padT + plotH - (yVal / maxY) * plotH;
      var col = pal.series[r % pal.series.length];
      var delayP = r * 95 + 60;
      svg.push('<circle class="sp-dv-pop" style="animation-delay:' + delayP + 'ms" cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" r="6" fill="' + col + '" stroke="#FFFFFF" stroke-width="1.5"><title>' + esc(rows[r].label) + ' (' + formatNum(xVal) + ', ' + formatNum(yVal) + ')</title></circle>');
      svg.push('<text class="sp-dv-fade" style="animation-delay:' + (delayP + 110) + 'ms" x="' + (cx + 9).toFixed(1) + '" y="' + (cy + 4).toFixed(1) + '" fill="#0F0E12" font-size="13" font-weight="400">' + esc(rows[r].label) + '</text>');
    }
    return { width: w, height: h, inner: svg.join('') };
  }

  function renderSankeyFlow(data, opts, pal) {
    var rows = data.rows;
    var sNames = data.seriesNames;
    var srcLabel = sNames[0] ? ('总汇：' + sNames[0]) : '总输入';
    var w = 720;
    var h = Math.max(240, rows.length * 46 + 44);
    var xSrc = 44;
    var xDst = 500;
    var total = 0;
    for (var i = 0; i < rows.length; i++) total += Math.max(1, rows[i].values[0] || 0);

    var svg = [];
    var availH = h - 44;
    var ySrcTop = 22;
    svg.push('<rect class="sp-dv-grow-ydown" x="' + xSrc + '" y="' + ySrcTop + '" width="18" height="' + availH + '" fill="' + pal.series[0] + '" />');
    svg.push('<text x="' + (xSrc + 26) + '" y="' + (ySrcTop + 16) + '" fill="#0F0E12" font-size="13" font-weight="500">' + esc(srcLabel) + ' (' + formatNum(total) + ')</text>');

    var curSrcY = ySrcTop;
    var dstGap = 10;
    var dstTotalH = availH - Math.max(0, rows.length - 1) * dstGap;
    var curDstY = ySrcTop;

    for (var r = 0; r < rows.length; r++) {
      var val = Math.max(1, rows[r].values[0] || 0);
      var frac = val / total;
      var srcSpan = frac * availH;
      var dstSpan = Math.max(14, frac * dstTotalH);
      var col = pal.series[(r + 1) % pal.series.length];

      var y1a = curSrcY;
      var y1b = curSrcY + srcSpan;
      var y2a = curDstY;
      var y2b = curDstY + dstSpan;
      var midX = (xSrc + 18 + xDst) / 2;

      var pathD = 'M ' + (xSrc + 18) + ' ' + y1a.toFixed(1) +
        ' C ' + midX.toFixed(1) + ' ' + y1a.toFixed(1) + ', ' + midX.toFixed(1) + ' ' + y2a.toFixed(1) + ', ' + xDst + ' ' + y2a.toFixed(1) +
        ' L ' + xDst + ' ' + y2b.toFixed(1) +
        ' C ' + midX.toFixed(1) + ' ' + y2b.toFixed(1) + ', ' + midX.toFixed(1) + ' ' + y1b.toFixed(1) + ', ' + (xSrc + 18) + ' ' + y1b.toFixed(1) + ' Z';

      var delayF = r * 70 + 80;
      svg.push('<path class="sp-dv-sweep" style="animation-delay:' + delayF + 'ms" d="' + pathD + '" fill="' + col + '" fill-opacity="0.28" stroke="' + col + '" stroke-opacity="0.55" stroke-width="1"><title>' + esc(rows[r].label) + ': ' + formatNum(val) + '</title></path>');
      svg.push('<rect class="sp-dv-fade" style="animation-delay:' + (delayF + 220) + 'ms" x="' + xDst + '" y="' + y2a.toFixed(1) + '" width="14" height="' + dstSpan.toFixed(1) + '" fill="' + col + '" />');
      svg.push('<text class="sp-dv-fade" style="animation-delay:' + (delayF + 260) + 'ms" x="' + (xDst + 22) + '" y="' + (y2a + dstSpan / 2 + 5).toFixed(1) + '" fill="#0F0E12" font-size="13" font-weight="400">' + esc(rows[r].label) + '  ' + formatNum(val) + '</text>');

      curSrcY += srcSpan;
      curDstY += dstSpan + dstGap;
    }
    return { width: w, height: h, inner: svg.join('') };
  }

  function render(container, config) {
    if (!container) return '';
    var cfg = config || {};
    var data = cfg.data || parseCSV(cfg.csv || '');
    var type = cfg.type || 'ranked-bar';
    var pal = getPalette(cfg.palette || 'focus');
    var animate = cfg.animate !== false;
    var scrollAnimate = !!cfg.scrollAnimate;

    if (!data.rows || data.rows.length === 0) {
      container.innerHTML = '<div style="padding:20px;border:1px solid #D8D6DC;font-size:13px;color:#4E4C52;">缺少可用数据，请至少提供表头和两行数字。</div>';
      return '';
    }

    var res;
    if (type === 'grouped-column') res = renderGroupedColumn(data, cfg, pal);
    else if (type === 'stacked-bar') res = renderStackedBar(data, cfg, pal);
    else if (type === 'line-trend') res = renderLineTrend(data, cfg, pal);
    else if (type === 'slope-chart') res = renderSlopeChart(data, cfg, pal);
    else if (type === 'bullet-range') res = renderBulletRange(data, cfg, pal);
    else if (type === 'quadrant-scatter') res = renderQuadrantScatter(data, cfg, pal);
    else if (type === 'sankey-flow') res = renderSankeyFlow(data, cfg, pal);
    else res = renderRankedBar(data, cfg, pal);

    var cls = 'sp-dv-svg';
    if (scrollAnimate) cls += ' is-waiting';
    else if (animate) cls += ' is-animate';

    var scrollAttr = scrollAnimate ? ' data-scroll-animate="true"' : '';
    var svgHtml = '<svg class="' + cls + '"' + scrollAttr + ' viewBox="0 0 ' + res.width + ' ' + res.height + '" role="img" aria-label="' + esc(CHART_LABELS[type] || '数据图表') + '" style="width:100%;height:auto;display:block;font-family:\'Noto Sans SC\',\'Noto Sans Mono\',sans-serif;">' +
      SVG_SCOPED_STYLE + res.inner + '</svg>';
    container.innerHTML = svgHtml;
    return svgHtml;
  }

  function triggerSvgPlay(svg) {
    if (!svg) return;
    svg.classList.remove('is-waiting');
    svg.classList.remove('is-animate');
    void svg.getBoundingClientRect();
    svg.classList.add('is-animate');
  }

  function replay(container) {
    var scope = container || document;
    var svgs = scope.querySelectorAll('.sp-dv-svg');
    for (var i = 0; i < svgs.length; i++) {
      triggerSvgPlay(svgs[i]);
    }
  }

  function observeScroll(root) {
    var scope = root || document;
    var svgs = scope.querySelectorAll('.sp-dv-svg[data-scroll-animate="true"]');
    if (!svgs.length) return;
    if (typeof IntersectionObserver === 'undefined') {
      for (var i = 0; i < svgs.length; i++) triggerSvgPlay(svgs[i]);
      return;
    }
    var io = new IntersectionObserver(function (entries) {
      for (var j = 0; j < entries.length; j++) {
        if (entries[j].isIntersecting) {
          triggerSvgPlay(entries[j].target);
          io.unobserve(entries[j].target);
        }
      }
    }, { threshold: 0.2 });
    for (var k = 0; k < svgs.length; k++) {
      io.observe(svgs[k]);
    }
  }

  window.StudioDataViz = {
    CHART_LABELS: CHART_LABELS,
    PALETTES: PALETTES,
    parseCSV: parseCSV,
    getPalette: getPalette,
    render: render,
    replay: replay,
    observeScroll: observeScroll
  };
})();
