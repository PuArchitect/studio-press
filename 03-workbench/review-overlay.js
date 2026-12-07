/* ==========================================================================
   Studio Press Review Overlay (Cross-Platform Workbench UI)
   Version: 2.6.0
   Scope: Single-file IIFE injection (file:// safe, zero dependencies, 0px sharp)
   Features:
     1. Bottom Review Dock (Final / Wireframe / Storyboard Outline Studio)
     2. Theme Color & Contrast Engine (Mono B&W + 4 Base + Annual Pantone + Custom)
     3. Boxless Status Mark Switcher (dot / bar)
     4. Natural-Language Edit Drawer ("对话调整" with live safe tweaks + Undo + AI Handoff)
     5. Editable Outline Studio ("大纲与分页" with Mind-Map & Tree modes synced to DOM)
   ========================================================================== */
(function () {
  'use strict';

  var PRESET_COLORS = [
    { id: 'yellow', label: '黄色', hex: '#FFFF00', surfaceInk: '#0F0E12', textOnLight: '#0F0E12' },
    { id: 'green', label: '绿色', hex: '#01FF01', surfaceInk: '#0F0E12', textOnLight: '#0B6E0B' },
    { id: 'orange-red', label: '橙红', hex: '#EB4433', surfaceInk: '#FFFFFF', textOnLight: '#C83223' },
    { id: 'blue', label: '蓝色', hex: '#0530AD', surfaceInk: '#FFFFFF', textOnLight: '#0530AD' },
    { id: 'pantone2027', label: '2027 潘通·水光青', hex: '#85CED1', surfaceInk: '#0F0E12', textOnLight: '#1B6B70' }
  ];

  var PAGE_TEMPLATES = [
    { id: 'cover', label: '封面', desc: '主标题、核心结论一句话、元信息底栏' },
    { id: 'two-col', label: '双栏图文', desc: '左栏结论与要点，右栏图示或实景对比' },
    { id: 'kpi', label: '关键指标', desc: '4 项核心指标数值卡与横向标尺条' },
    { id: 'data-compare', label: '数据对比', desc: '内嵌 SVG 条形/折线图表与口径说明' },
    { id: 'table-matrix', label: '表格与边界', desc: '实测/目标对比表与条文或适用边界' },
    { id: 'pending', label: '待确认清单', desc: '需要业务方核对或补充资料的事项列表' }
  ];

  var state = {
    view: 'final',
    outlineMode: 'mindmap',
    chatOpen: false,
    colorPopoverOpen: false,
    annotationsOpen: false,
    accentMode: 'mono',
    accentColor: '#EB4433',
    statusStyle: 'dot',
    aiRequests: [],
    chatHistory: [],
    undoStack: [],
    addedChapters: [],
    extraPagesCounter: 0,
    forceModalOpen: false
  };

  function normalizeHex(hex) {
    if (!hex) return '';
    var clean = String(hex).trim().replace(/^#/, '');
    if (/^[0-9a-fA-F]{3}$/.test(clean)) {
      clean = clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2];
    }
    if (!/^[0-9a-fA-F]{6}$/.test(clean)) return '';
    return '#' + clean.toUpperCase();
  }

  function hexToRgb(hex) {
    var norm = normalizeHex(hex);
    if (!norm) return { r: 15, g: 14, b: 18 };
    return {
      r: parseInt(norm.slice(1, 3), 16),
      g: parseInt(norm.slice(3, 5), 16),
      b: parseInt(norm.slice(5, 7), 16)
    };
  }

  function rgbToHex(r, g, b) {
    function to2(v) {
      var clamped = Math.max(0, Math.min(255, Math.round(v)));
      var h = clamped.toString(16).toUpperCase();
      return h.length === 1 ? '0' + h : h;
    }
    return '#' + to2(r) + to2(g) + to2(b);
  }

  function relativeLuminance(hex) {
    var rgb = hexToRgb(hex);
    function lin(c) {
      var s = c / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    }
    return 0.2126 * lin(rgb.r) + 0.7152 * lin(rgb.g) + 0.0722 * lin(rgb.b);
  }

  function computeContrastTokens(hex) {
    var norm = normalizeHex(hex) || '#EB4433';
    for (var i = 0; i < PRESET_COLORS.length; i++) {
      if (PRESET_COLORS[i].hex === norm) {
        return {
          hex: norm,
          surfaceInk: PRESET_COLORS[i].surfaceInk,
          textOnLight: PRESET_COLORS[i].textOnLight,
          label: PRESET_COLORS[i].label
        };
      }
    }
    var lum = relativeLuminance(norm);
    var rgb = hexToRgb(norm);
    var surfaceInk = lum > 0.34 ? '#0F0E12' : '#FFFFFF';
    var textOnLight = norm;
    if (lum > 0.36) {
      var factor = lum > 0.72 ? 0.38 : 0.52;
      textOnLight = rgbToHex(rgb.r * factor, rgb.g * factor, rgb.b * factor);
      if (relativeLuminance(textOnLight) > 0.22) {
        textOnLight = '#0F0E12';
      }
    }
    return {
      hex: norm,
      surfaceInk: surfaceInk,
      textOnLight: textOnLight,
      label: '自选色 ' + norm
    };
  }

  function applyCustomAccent(hex) {
    var tokens = computeContrastTokens(hex);
    var root = document.documentElement;
    root.setAttribute('data-accent', 'surgical');
    root.style.setProperty('--accent-custom', tokens.hex);
    root.style.setProperty('--accent-ink-custom', tokens.surfaceInk);
    root.style.setProperty('--accent-text-custom', tokens.textOnLight);
    state.accentMode = 'surgical';
    state.accentColor = tokens.hex;
    syncReviewControls();
    if (typeof CustomEvent !== 'undefined') document.dispatchEvent(new CustomEvent('studiopress:statechange'));
    return tokens;
  }

  function clearCustomAccent() {
    var root = document.documentElement;
    root.setAttribute('data-accent', 'mono');
    root.style.removeProperty('--accent-custom');
    root.style.removeProperty('--accent-ink-custom');
    root.style.removeProperty('--accent-text-custom');
    state.accentMode = 'mono';
    syncReviewControls();
    if (typeof CustomEvent !== 'undefined') document.dispatchEvent(new CustomEvent('studiopress:statechange'));
  }

  function setStatusStyle(styleName) {
    var s = styleName === 'bar' ? 'bar' : 'dot';
    document.documentElement.setAttribute('data-status-style', s);
    state.statusStyle = s;
    syncReviewControls();
  }

  function getFrames() {
    var nodes = document.querySelectorAll('[data-frame], .sp-slide');
    var list = [];
    for (var i = 0; i < nodes.length; i++) {
      list.push(nodes[i]);
    }
    return list;
  }

  function getFrameChapter(el) {
    if (!el) return '正文';
    var explicit = el.getAttribute('data-chapter');
    if (explicit) return explicit;
    if (el.getAttribute('data-section') === 'appendix') return '附录';
    var kicker = el.querySelector('.sp-kicker');
    if (kicker && kicker.textContent.trim()) {
      return kicker.textContent.trim().slice(0, 18);
    }
    return '正文';
  }

  function getFrameTitle(el, idx) {
    if (!el) return '第 ' + (idx + 1) + ' 页';
    var attrTitle = el.getAttribute('data-title');
    if (attrTitle && attrTitle.trim()) return attrTitle.trim();
    var head = el.querySelector('.sp-frame-head strong, .sp-frame-head span, h1, h2, h3');
    if (head && head.textContent.trim()) {
      return head.textContent.trim().replace(/\s+/g, ' ').slice(0, 36);
    }
    return '第 ' + (idx + 1) + ' 页';
  }

  function setFrameTitle(el, newTitle) {
    if (!el) return;
    var clean = String(newTitle || '').trim();
    if (!clean) return;
    el.setAttribute('data-title', clean);
    var headTitle = el.querySelector('.sp-frame-head strong, h2, h1');
    if (headTitle) {
      headTitle.textContent = clean;
    }
  }

  function countFlags(scope) {
    var root = scope || document;
    var all = root.querySelectorAll('[data-flag]');
    var counts = { assumption: 0, gap: 0, density: 0, total: 0, items: [] };
    for (var i = 0; i < all.length; i++) {
      var el = all[i];
      if (el.closest('#sp-review-root')) continue;
      var t = el.getAttribute('data-flag');
      if (t === 'assumption') counts.assumption++;
      else if (t === 'gap') counts.gap++;
      else if (t === 'density') counts.density++;
      counts.total++;
      counts.items.push({
        type: t,
        note: el.getAttribute('data-flag-note') || el.textContent.trim().slice(0, 60),
        element: el
      });
    }
    return counts;
  }

  function parseQueryAndHydrate() {
    var q = window.location.search || '';
    if (!q) return;
    var params = new URLSearchParams(q);
    var root = document.documentElement;

    var vocab = params.get('vocab');
    if (vocab === 'mono-grid' || vocab === 'stone-editorial') {
      root.setAttribute('data-vocab', vocab);
    }

    var archetype = params.get('archetype');
    if (archetype === 'deck' || archetype === 'report' || archetype === 'brief') {
      root.setAttribute('data-archetype', archetype);
    }

    var statusStyle = params.get('statusStyle');
    if (statusStyle === 'dot' || statusStyle === 'bar') {
      state.statusStyle = statusStyle;
      root.setAttribute('data-status-style', statusStyle);
    } else if (!root.getAttribute('data-status-style')) {
      root.setAttribute('data-status-style', 'dot');
    }

    var accent = params.get('accent');
    var accentColor = params.get('accentColor');
    if (accentColor) {
      applyCustomAccent(accentColor);
    } else if (accent === 'mono') {
      clearCustomAccent();
    } else if (accent === 'surgical') {
      var existing = root.style.getPropertyValue('--accent-custom') || '#EB4433';
      applyCustomAccent(existing);
    }

    var view = params.get('view');
    if (view === 'final' || view === 'wireframe' || view === 'storyboard') {
      state.view = view;
      root.setAttribute('data-view', view);
    }

    var outlineMode = params.get('outlineMode');
    if (outlineMode === 'mindmap' || outlineMode === 'tree') {
      state.outlineMode = outlineMode;
    }

    var chat = params.get('chat');
    if (chat === 'open') {
      state.chatOpen = true;
    }

    var forceModal = params.get('forceModal');
    if (forceModal === 'open') {
      state.forceModalOpen = true;
    }
  }

  function injectStyles() {
    if (document.getElementById('sp-review-overlay-css')) return;
    var css = [
      '@layer review {',
      '  #sp-review-root { font-family: var(--font-sans, "Noto Sans SC", system-ui, sans-serif); color: #0F0E12; }',
      '  #sp-review-root *, #sp-review-root *::before, #sp-review-root *::after { box-sizing: border-box; border-radius: 0px; }',
      '  .sp-review-dock {',
      '    position: fixed; left: 50%; bottom: 14px; transform: translateX(-50%); z-index: 9994;',
      '    display: flex; align-items: center; gap: 6px; flex-wrap: nowrap;',
      '    background: #0F0E12; color: #FAF9F7; border: 1px solid #3A3840;',
      '    padding: 6px 10px; max-width: calc(100vw - 24px); overflow-x: auto;',
      '    font-size: 13px; line-height: 1.3; font-weight: 400;',
      '  }',
      '  .sp-review-sep { width: 1px; height: 18px; background: rgba(255,255,255,0.22); flex-shrink: 0; margin: 0 2px; }',
      '  .sp-review-btn {',
      '    appearance: none; background: transparent; color: #FAF9F7; border: 1px solid rgba(255,255,255,0.22);',
      '    padding: 4px 10px; font-size: 13px; font-weight: 400; cursor: pointer; white-space: nowrap;',
      '    font-family: inherit; line-height: 1.3;',
      '  }',
      '  .sp-review-btn:hover { background: rgba(255,255,255,0.12); border-color: rgba(255,255,255,0.5); }',
      '  .sp-review-btn.is-active { background: #FAF9F7; color: #0F0E12; border-color: #FAF9F7; font-weight: 500; }',
      '  .sp-review-btn-accent { background: var(--accent, #EB4433); color: var(--accent-ink, #FFFFFF); border-color: var(--accent, #EB4433); font-weight: 500; }',
      '  .sp-review-btn-accent:hover { filter: brightness(0.95); background: var(--accent, #EB4433); }',
      '  .sp-review-status { display: inline-flex; align-items: center; gap: 6px; padding: 3px 8px; font-size: 13px; white-space: nowrap; }',
      '  .sp-review-dot { width: 6px; height: 6px; border-radius: 50% !important; display: inline-block; flex-shrink: 0; }',
      '  .sp-review-swatch-pop {',
      '    position: fixed; left: 50%; bottom: 62px; transform: translateX(-50%); z-index: 9995;',
      '    background: #FFFFFF; color: #0F0E12; border: 1px solid #0F0E12; padding: 14px 16px;',
      '    width: min(560px, calc(100vw - 24px)); display: none;',
      '  }',
      '  .sp-review-swatch-pop.is-open { display: block; }',
      '  .sp-review-swatch-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-top: 8px; }',
      '  .sp-review-swatch-btn {',
      '    display: inline-flex; align-items: center; gap: 6px; padding: 5px 10px;',
      '    border: 1px solid #C8C6CC; background: #FAF9F7; color: #0F0E12; font-size: 13px; cursor: pointer;',
      '  }',
      '  .sp-review-swatch-btn.is-active { border: 2px solid #0F0E12; font-weight: 500; }',
      '  .sp-review-chip { width: 14px; height: 14px; border: 1px solid rgba(15,14,18,0.35); display: inline-block; flex-shrink: 0; }',
      '  .sp-chat-drawer {',
      '    position: fixed; top: 0; right: 0; bottom: 0; width: min(410px, 100vw); z-index: 9996;',
      '    background: #FFFFFF; color: #0F0E12; border-left: 1px solid #0F0E12;',
      '    display: none; flex-direction: column;',
      '  }',
      '  .sp-chat-drawer.is-open { display: flex; }',
      '  .sp-chat-head {',
      '    padding: 14px 16px; border-bottom: 1px solid #D8D6DC; background: #FAF9F7;',
      '    display: flex; align-items: center; justify-content: space-between; gap: 8px;',
      '  }',
      '  .sp-chat-body { flex: 1; overflow-y: auto; padding: 14px 16px; display: flex; flex-direction: column; gap: 12px; }',
      '  .sp-chat-chips { display: flex; flex-wrap: wrap; gap: 6px; }',
      '  .sp-chat-chip {',
      '    border: 1px solid #C8C6CC; background: #FAF9F7; color: #0F0E12; font-size: 13px;',
      '    padding: 4px 8px; cursor: pointer; text-align: left;',
      '  }',
      '  .sp-chat-chip:hover { border-color: #0F0E12; background: #EFEFEF; }',
      '  .sp-chat-msg { padding: 8px 10px; border-left: 2px solid #0F0E12; background: #FAF9F7; font-size: 13px; line-height: 1.5; }',
      '  .sp-chat-msg.is-user { border-left-color: var(--accent-text, #0F0E12); background: #FFFFFF; border: 1px solid #D8D6DC; }',
      '  .sp-chat-list { border-top: 1px solid #D8D6DC; padding-top: 10px; }',
      '  .sp-chat-req-item { display: flex; justify-content: space-between; gap: 8px; padding: 6px 0; border-bottom: 1px solid #EFEFEF; font-size: 13px; }',
      '  .sp-chat-foot { padding: 12px 16px; border-top: 1px solid #D8D6DC; background: #FAF9F7; display: flex; flex-direction: column; gap: 8px; }',
      '  .sp-chat-input { width: 100%; min-height: 68px; border: 1px solid #0F0E12; padding: 8px; font-family: inherit; font-size: 13px; resize: vertical; }',
      '  .sp-os-wrap {',
      '    position: fixed; inset: 0 0 54px 0; z-index: 9992; background: #F4F3F0; color: #0F0E12;',
      '    display: none; flex-direction: column; overflow: hidden;',
      '  }',
      '  :root[data-view="storyboard"] .sp-demo-bar { display: none !important; }',
      '  :root[data-view="storyboard"] .sp-os-wrap { display: flex; }',
      '  .sp-os-toolbar {',
      '    display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 10px;',
      '    padding: 12px 24px; background: #FFFFFF; border-bottom: 1px solid #0F0E12;',
      '  }',
      '  .sp-os-btn {',
      '    appearance: none; border: 1px solid #0F0E12; background: #FFFFFF; color: #0F0E12;',
      '    padding: 5px 12px; font-size: 13px; cursor: pointer; font-family: inherit;',
      '  }',
      '  .sp-os-btn:hover { background: #EFEFEF; }',
      '  .sp-os-btn.is-active { background: #0F0E12; color: #FAF9F7; }',
      '  .sp-os-btn-primary { background: var(--accent, #0F0E12); color: var(--accent-ink, #FFFFFF); border-color: var(--accent, #0F0E12); }',
      '  .sp-os-canvas { flex: 1; overflow: auto; padding: 24px; }',
      '  .sp-os-mindmap { display: flex; align-items: flex-start; gap: 28px; min-width: 960px; }',
      '  .sp-os-root-node {',
      '    width: 220px; flex-shrink: 0; background: #0F0E12; color: #FAF9F7; padding: 16px;',
      '    border: 1px solid #0F0E12; position: relative;',
      '  }',
      '  .sp-os-branches { flex: 1; display: flex; flex-direction: column; gap: 18px; border-left: 2px solid #0F0E12; padding-left: 22px; }',
      '  .sp-os-branch { display: flex; align-items: flex-start; gap: 20px; position: relative; }',
      '  .sp-os-branch::before {',
      '    content: ""; position: absolute; left: -22px; top: 20px; width: 20px; height: 1px; background: #0F0E12;',
      '  }',
      '  .sp-os-chap-node {',
      '    width: 190px; flex-shrink: 0; background: #FFFFFF; border: 1px solid #0F0E12; padding: 10px 12px;',
      '  }',
      '  .sp-os-chap-node.is-appendix { border-style: dashed; background: #FAF9F7; }',
      '  .sp-os-pages-col { flex: 1; display: flex; flex-direction: column; gap: 8px; border-left: 1px solid #A8A6AE; padding-left: 16px; }',
      '  .sp-os-page-card {',
      '    background: #FFFFFF; border: 1px solid #C8C6CC; padding: 10px 12px;',
      '    display: flex; align-items: center; justify-content: space-between; gap: 12px; position: relative;',
      '  }',
      '  .sp-os-page-card::before { content: ""; position: absolute; left: -16px; top: 50%; width: 16px; height: 1px; background: #A8A6AE; }',
      '  .sp-os-page-card.is-hidden { opacity: 0.5; border-style: dashed; }',
      '  .sp-os-page-card.is-appendix { border-left: 3px solid #6E6C73; }',
      '  .sp-os-tree { max-width: 1080px; margin: 0 auto; display: flex; flex-direction: column; gap: 16px; }',
      '  .sp-os-tree-group { background: #FFFFFF; border: 1px solid #D8D6DC; }',
      '  .sp-os-tree-head {',
      '    display: flex; align-items: center; justify-content: space-between; gap: 12px;',
      '    padding: 10px 14px; background: #FAF9F7; border-bottom: 1px solid #D8D6DC;',
      '  }',
      '  .sp-os-tree-row {',
      '    display: grid; grid-template-columns: 56px 1fr auto auto; gap: 12px; align-items: center;',
      '    padding: 10px 14px; border-bottom: 1px solid #EFEFEF;',
      '  }',
      '  .sp-os-tree-row:last-child { border-bottom: none; }',
      '  .sp-os-mini-btn {',
      '    border: 1px solid #C8C6CC; background: #FAF9F7; color: #0F0E12; padding: 2px 7px;',
      '    font-size: 13px; cursor: pointer; font-family: inherit;',
      '  }',
      '  .sp-os-mini-btn:hover { border-color: #0F0E12; background: #FFFFFF; }',
      '  .sp-os-title-input {',
      '    border: 1px solid transparent; background: transparent; color: #0F0E12;',
      '    font-family: inherit; font-size: 14px; font-weight: 500; padding: 2px 4px; width: 100%;',
      '  }',
      '  .sp-os-title-input:focus { outline: none; border-color: #0F0E12; background: #FAF9F7; }',
      '  .sp-os-modal {',
      '    position: fixed; inset: 0; z-index: 9998; background: rgba(15,14,18,0.45);',
      '    display: none; align-items: center; justify-content: center; padding: 16px;',
      '  }',
      '  .sp-os-modal.is-open { display: flex; }',
      '  .sp-os-modal-box { background: #FFFFFF; border: 1px solid #0F0E12; padding: 20px; width: min(520px, 100%); }',
      '  .sp-os-tpl-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; margin-top: 12px; }',
      '  .sp-os-tpl-card { border: 1px solid #C8C6CC; padding: 10px; background: #FAF9F7; cursor: pointer; text-align: left; }',
      '  .sp-os-tpl-card:hover, .sp-os-tpl-card.is-active { border-color: #0F0E12; background: #FFFFFF; }',
      '  .sp-force-list { margin-top: 10px; border: 1px solid #D8D6DC; background: #FAF9F7; max-height: 180px; overflow-y: auto; padding: 10px 12px; font-size: 13px; line-height: 1.55; }',
      '  .sp-force-item { padding: 4px 0; border-bottom: 1px solid #E5E4E0; }',
      '  .sp-force-item:last-child { border-bottom: none; }',
      '  .sp-force-ack-row { margin-top: 12px; display: flex; align-items: flex-start; gap: 8px; font-size: 13px; line-height: 1.5; padding: 10px 12px; border: 1px solid #C62828; background: #FFFFFF; cursor: pointer; }',
      '  .sp-os-btn:disabled { opacity: 0.42; cursor: not-allowed; }',
      '  .sp-review-toast {',
      '    position: fixed; top: 16px; left: 50%; transform: translateX(-50%); z-index: 9999;',
      '    background: #0F0E12; color: #FAF9F7; padding: 8px 16px; font-size: 13px; display: none;',
      '  }',
      '  .sp-review-toast.is-open { display: block; }',
      '  @media print { #sp-review-root { display: none !important; } }',
      '}'
    ].join('\n');
    var style = document.createElement('style');
    style.id = 'sp-review-overlay-css';
    style.textContent = css;
    document.head.appendChild(style);
  }

  var toastTimer = null;
  function showToast(msg) {
    var el = document.getElementById('sp-review-toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('is-open');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      el.classList.remove('is-open');
    }, 2600);
  }

  function setView(viewName) {
    var v = viewName || 'final';
    state.view = v;
    document.documentElement.setAttribute('data-view', v);
    if (v === 'storyboard') {
      document.body.classList.add('sp-outline-studio-active');
      renderOutlineStudio();
    } else {
      document.body.classList.remove('sp-outline-studio-active');
    }
    syncReviewControls();
  }

  function pushUndo(label, fn) {
    state.undoStack.push({ label: label, undo: fn });
  }

  function undoLast() {
    if (state.undoStack.length === 0) {
      showToast('没有可撤销的操作');
      return;
    }
    var item = state.undoStack.pop();
    try {
      item.undo();
      showToast('已撤销：' + item.label);
      renderOutlineStudio();
      syncReviewControls();
    } catch (e) {
      showToast('撤销时遇到 DOM 变动');
    }
  }

  function moveFrameRelative(frameEl, delta) {
    var frames = getFrames();
    var idx = frames.indexOf(frameEl);
    var targetIdx = idx + delta;
    if (idx < 0 || targetIdx < 0 || targetIdx >= frames.length) return;
    var parent = frameEl.parentNode;
    var sibling = frames[targetIdx];
    if (parent !== sibling.parentNode) return;
    var prevNext = frameEl.nextSibling;
    var prevParent = parent;
    if (delta < 0) {
      parent.insertBefore(frameEl, sibling);
    } else {
      parent.insertBefore(frameEl, sibling.nextSibling);
    }
    pushUndo('调整页面顺序', function () {
      prevParent.insertBefore(frameEl, prevNext);
    });
    renumberFrames();
    renderOutlineStudio();
    showToast('已调整页面顺序');
  }

  function toggleFrameHidden(frameEl) {
    var wasHidden = frameEl.classList.contains('sp-frame-hidden');
    if (wasHidden) {
      frameEl.classList.remove('sp-frame-hidden');
    } else {
      frameEl.classList.add('sp-frame-hidden');
    }
    pushUndo(wasHidden ? '显示页面' : '隐藏页面', function () {
      frameEl.classList.toggle('sp-frame-hidden', !wasHidden);
    });
    renderOutlineStudio();
  }

  function toggleFrameAppendix(frameEl) {
    var isApp = frameEl.getAttribute('data-section') === 'appendix';
    var oldChap = frameEl.getAttribute('data-chapter') || '';
    if (isApp) {
      frameEl.removeAttribute('data-section');
      if (oldChap === '附录') frameEl.setAttribute('data-chapter', '正文');
    } else {
      frameEl.setAttribute('data-section', 'appendix');
      frameEl.setAttribute('data-chapter', '附录');
    }
    pushUndo(isApp ? '移回正文' : '移到附录', function () {
      if (isApp) {
        frameEl.setAttribute('data-section', 'appendix');
      } else {
        frameEl.removeAttribute('data-section');
      }
      if (oldChap) frameEl.setAttribute('data-chapter', oldChap);
    });
    renderOutlineStudio();
  }

  function renumberFrames() {
    var frames = getFrames();
    for (var i = 0; i < frames.length; i++) {
      var noEl = frames[i].querySelector('.sp-frame-no');
      if (noEl) {
        var numStr = i + 1 < 10 ? '0' + (i + 1) : String(i + 1);
        noEl.textContent = numStr;
      }
    }
  }

  function createPageFromTemplate(tplId, chapterName, titleText, insertAfterEl) {
    state.extraPagesCounter++;
    var tplLabel = tplId;
    for (var i = 0; i < PAGE_TEMPLATES.length; i++) {
      if (PAGE_TEMPLATES[i].id === tplId) { tplLabel = PAGE_TEMPLATES[i].label; break; }
    }
    var pageTitle = (titleText && titleText.trim()) || ('新增页面 · ' + tplLabel);
    var section = document.createElement('section');
    section.className = 'sp-frame';
    section.setAttribute('data-frame', '');
    section.setAttribute('data-added-by-user', 'true');
    section.setAttribute('data-template', tplId);
    section.setAttribute('data-chapter', chapterName || '新增章节');
    section.setAttribute('data-title', pageTitle);

    var innerHtml = '';
    if (tplId === 'cover') {
      innerHtml = '<div class="sp-plate" style="padding:32px;"><div class="sp-kicker">' + (chapterName || '封面') + '</div><h2 style="margin-top:12px;">' + pageTitle + '</h2><p class="sp-lead" style="margin-top:12px;" data-flag="gap" data-flag-note="请补充本页核心结论一句话与署名信息">[待补] 请填写一句话核心结论</p></div>';
    } else if (tplId === 'two-col') {
      innerHtml = '<div class="sp-grid-2"><div class="sp-card"><div class="sp-kicker">要点说明</div><p data-flag="gap" data-flag-note="补充左栏正文要点">[待补] 左栏结论与依据</p></div><div class="sp-card"><div class="sp-kicker">图示 / 对照</div><p data-flag="gap" data-flag-note="补充右栏图表或现场图">[待补] 右栏配图或案例对比</p></div></div>';
    } else if (tplId === 'kpi') {
      innerHtml = '<div class="sp-kpi-grid"><div class="sp-kpi"><div class="sp-kpi-label">关键指标 01</div><div class="sp-kpi-val">--</div></div><div class="sp-kpi"><div class="sp-kpi-label">关键指标 02</div><div class="sp-kpi-val">--</div></div><div class="sp-kpi"><div class="sp-kpi-label">关键指标 03</div><div class="sp-kpi-val">--</div></div><div class="sp-kpi"><div class="sp-kpi-label">关键指标 04</div><div class="sp-kpi-val">--</div></div></div>';
    } else if (tplId === 'data-compare') {
      innerHtml = '<div class="sp-card"><div class="sp-kicker">数据对比</div><p data-flag="gap" data-flag-note="请提供 CSV 或实测数值以生成图表">[待补] 在 02-data-viz/data_viz_playground.html 生成图表后嵌入此处</p></div>';
    } else if (tplId === 'table-matrix') {
      innerHtml = '<table class="sp-table"><thead><tr><th>核对项</th><th>目标值</th><th>当前值</th><th>状态</th></tr></thead><tbody><tr><td>示例行</td><td>--</td><td>--</td><td><span class="sp-badge is-check">待核对</span></td></tr></tbody></table>';
    } else {
      innerHtml = '<div class="sp-callout" data-flag="gap" data-flag-note="列出待业务方确认的关键假设与缺少资料"><strong>待确认清单</strong><p style="margin-top:6px;">1. 请补充本页需要业务方拍板或核实的数据。</p></div>';
    }

    section.innerHTML =
      '<div class="sp-frame-head">' +
        '<div><span class="sp-frame-no">NEW</span><strong>' + pageTitle + '</strong></div>' +
        '<div style="display:flex;gap:8px;align-items:center;"><span class="sp-stamp">' + tplLabel + '</span><span class="sp-stamp">人工新增页</span></div>' +
      '</div>' + innerHtml;

    var frames = getFrames();
    if (insertAfterEl && insertAfterEl.parentNode) {
      insertAfterEl.parentNode.insertBefore(section, insertAfterEl.nextSibling);
    } else if (frames.length > 0 && frames[frames.length - 1].parentNode) {
      frames[frames.length - 1].parentNode.insertBefore(section, frames[frames.length - 1].nextSibling);
    } else {
      document.body.appendChild(section);
    }
    renumberFrames();
    pushUndo('新增页面：' + pageTitle, function () {
      if (section.parentNode) section.parentNode.removeChild(section);
      renumberFrames();
    });
    state.aiRequests.push('新增一页【' + pageTitle + '】（所属章节：' + (chapterName || '正文') + '，版式：' + tplLabel + '）');
    syncReviewControls();
    renderOutlineStudio();
    showToast('已新增页面：' + pageTitle);
    return section;
  }

  function removeAddedPage(frameEl) {
    var parent = frameEl.parentNode;
    var next = frameEl.nextSibling;
    if (!parent) return;
    parent.removeChild(frameEl);
    renumberFrames();
    pushUndo('删除新增页', function () {
      parent.insertBefore(frameEl, next);
      renumberFrames();
    });
    renderOutlineStudio();
  }

  function applyNaturalCommand(rawText) {
    var text = String(rawText || '').trim();
    if (!text) return;
    var executed = '';
    var root = document.documentElement;

    if (/纯黑白|去掉颜色|默认黑白|回到黑白/.test(text)) {
      var prevMode = state.accentMode;
      var prevHex = state.accentColor;
      clearCustomAccent();
      pushUndo('切回纯黑白', function () {
        if (prevMode === 'surgical') applyCustomAccent(prevHex);
      });
      executed = '已切回纯黑白默认主题。';
    } else if (/潘通|pantone|水光青|85CED1/i.test(text)) {
      applyCustomAccent('#85CED1');
      executed = '已切换为 2027 潘通主题色：水光青（#85CED1），并自动启用深色对比文字。';
    } else if (/黄色|FFFF00/i.test(text)) {
      applyCustomAccent('#FFFF00');
      executed = '已切换为主题色：黄色（#FFFF00），浅底自动改为深黑字保证可读。';
    } else if (/绿色|01FF01/i.test(text)) {
      applyCustomAccent('#01FF01');
      executed = '已切换为主题色：绿色（#01FF01），白底伴生文字已加深为 #0B6E0B。';
    } else if (/橙红|EB4433/i.test(text)) {
      applyCustomAccent('#EB4433');
      executed = '已切换为主题色：橙红（#EB4433）。';
    } else if (/蓝色|0530AD/i.test(text)) {
      applyCustomAccent('#0530AD');
      executed = '已切换为主题色：蓝色（#0530AD）。';
    } else if (/#[0-9a-fA-F]{6}\b/.test(text)) {
      var match = text.match(/#[0-9a-fA-F]{6}\b/);
      var tk = applyCustomAccent(match[0]);
      executed = '已应用自选颜色 ' + tk.hex + '（色块文字 ' + tk.surfaceInk + '，白底字 ' + tk.textOnLight + '）。';
    } else if (/竖线|bar|左侧线/.test(text)) {
      setStatusStyle('bar');
      executed = '已将状态标记切换为「左侧细竖线」模式。';
    } else if (/圆点|dot/.test(text)) {
      setStatusStyle('dot');
      executed = '已将状态标记切换为「实心圆点」模式。';
    } else if (/字间距.*(大|宽|松|加)/.test(text)) {
      var oldLs = root.style.getPropertyValue('--ls-body');
      root.style.setProperty('--ls-body', '0.03em');
      pushUndo('调大字间距', function () { root.style.setProperty('--ls-body', oldLs || '0.015em'); });
      executed = '已将正文字间距微调放宽至 0.03em（行距保持不变）。';
    } else if (/字号.*大|字体.*大|放大一点/.test(text)) {
      var oldFs = root.style.getPropertyValue('--fs-body');
      root.style.setProperty('--fs-body', '17px');
      pushUndo('调大正文字号', function () { root.style.setProperty('--fs-body', oldFs || '16px'); });
      executed = '已将正文基准字号从 16px 调大到 17px。';
    } else if (/大纲|思维导图|分页/.test(text)) {
      if (/树状/.test(text)) state.outlineMode = 'tree';
      if (/导图/.test(text)) state.outlineMode = 'mindmap';
      setView('storyboard');
      executed = '已打开「大纲与分页」工作区，你可以直接改标题、调整页序或增删页面。';
    } else if (/草稿|线框/.test(text)) {
      setView('wireframe');
      executed = '已切换到「结构草稿」视图。';
    } else if (/成品|预览/.test(text)) {
      setView('final');
      executed = '已回到「成品预览」视图。';
    } else if (/新增一页|加一页|增加一页/.test(text)) {
      var pageTitle = text.replace(/^.*(?:新增一页|加一页|增加一页)[：:，, ]*/, '').trim() || '新增内容页';
      createPageFromTemplate('two-col', '新增内容', pageTitle, null);
      executed = '已在末尾新增一页【' + pageTitle + '】，已同步到大纲。';
    } else if (/紧急导出|强制导出|直接导出|强行导出/.test(text)) {
      openForceExportModal();
      executed = '已打开「紧急导出」确认窗口：勾选确认风险后，可直接打印紧急 PDF 或复制带 -ForceExport 的强制打包命令。';
    } else {
      state.aiRequests.push(text);
      executed = '这条修改涉及内容重写或版式深调，已记入下方「待转发给 AI 的修改清单」。改完其他条目后，点「复制全部给 AI」即可一次发给你的 AI 助手执行。';
    }

    state.chatHistory.push({ role: 'user', text: text });
    state.chatHistory.push({ role: 'system', text: executed });
    renderChatDrawer();
    syncReviewControls();
  }

  function buildAiPromptText() {
    var frames = getFrames();
    var flags = countFlags(document);
    var fileRef = window.location.pathname.split('/').pop() || '当前页面';
    var lines = [];
    lines.push('请按 Studio Press 的排版规范和《日常中文改稿对照表》（00-protocol/natural_edit_map.md）修改文件：' + fileRef);
    lines.push('');
    lines.push('【一、视觉设置】');
    lines.push('- 主题色模式：' + (state.accentMode === 'mono' ? '纯黑白默认' : '主题色 ' + state.accentColor));
    lines.push('- 状态标记样式：实心圆点（已锁定）');
    lines.push('');
    if (state.aiRequests.length > 0) {
      lines.push('【二、对话收集的修改需求】');
      for (var i = 0; i < state.aiRequests.length; i++) {
        lines.push((i + 1) + '. ' + state.aiRequests[i]);
      }
      lines.push('');
    }
    if (flags.items.length > 0) {
      lines.push('【三、页面上未消掉的待确认标记】');
      for (var j = 0; j < flags.items.length; j++) {
        var f = flags.items[j];
        var typeName = f.type === 'assumption' ? '待核实(红)' : (f.type === 'gap' ? '待补资料(橙)' : '内容过长(紫)');
        lines.push('- [' + typeName + '] ' + f.note);
      }
      lines.push('');
    }
    lines.push('【四、当前页面大纲顺序（共 ' + frames.length + ' 页）】');
    for (var k = 0; k < frames.length; k++) {
      var fr = frames[k];
      var st = fr.classList.contains('sp-frame-hidden') ? ' [已隐藏]' : (fr.getAttribute('data-section') === 'appendix' ? ' [附录]' : '');
      var added = fr.getAttribute('data-added-by-user') === 'true' ? ' [人工新增-' + (fr.getAttribute('data-template') || '') + ']' : '';
      lines.push((k + 1) + '. [' + getFrameChapter(fr) + '] ' + getFrameTitle(fr, k) + st + added);
    }
    return lines.join('\n');
  }

  function copyToClipboard(text, okMsg) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        showToast(okMsg || '已复制到剪贴板');
      }, function () {
        fallbackCopy(text, okMsg);
      });
    } else {
      fallbackCopy(text, okMsg);
    }
  }

  function fallbackCopy(text, okMsg) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch (e) {}
    document.body.removeChild(ta);
    showToast(okMsg || '已复制到剪贴板');
  }

  function groupFramesByChapter() {
    var frames = getFrames();
    var groups = [];
    var map = {};
    for (var i = 0; i < state.addedChapters.length; i++) {
      var cname = state.addedChapters[i];
      if (!map[cname]) {
        map[cname] = { chapter: cname, isAppendix: cname === '附录', frames: [] };
        groups.push(map[cname]);
      }
    }
    for (var j = 0; j < frames.length; j++) {
      var fr = frames[j];
      var chap = getFrameChapter(fr);
      if (!map[chap]) {
        map[chap] = { chapter: chap, isAppendix: chap === '附录' || fr.getAttribute('data-section') === 'appendix', frames: [] };
        groups.push(map[chap]);
      }
      map[chap].frames.push({ el: fr, index: j });
    }
    return groups;
  }

  function openAddPageModal(defaultChapter, afterEl) {
    var modal = document.getElementById('sp-os-add-modal');
    if (!modal) return;
    modal.setAttribute('data-target-chapter', defaultChapter || '新增章节');
    modal._afterEl = afterEl || null;
    var chapInput = document.getElementById('sp-os-add-chap');
    var titleInput = document.getElementById('sp-os-add-title');
    if (chapInput) chapInput.value = defaultChapter || '新增章节';
    if (titleInput) titleInput.value = '';
    modal.classList.add('is-open');
  }

  function renderOutlineStudio() {
    var host = document.getElementById('sp-os-canvas');
    if (!host) return;
    var groups = groupFramesByChapter();
    var docTitle = document.title || '当前演示与报告文稿';
    var arch = document.documentElement.getAttribute('data-archetype') || 'report';
    var archZh = arch === 'deck' ? '横屏汇报 (16:9)' : (arch === 'brief' ? '轻量文书 (A4)' : '研究长报告 (A4)');

    var btnMind = document.getElementById('sp-os-mode-mindmap');
    var btnTree = document.getElementById('sp-os-mode-tree');
    if (btnMind) btnMind.classList.toggle('is-active', state.outlineMode === 'mindmap');
    if (btnTree) btnTree.classList.toggle('is-active', state.outlineMode === 'tree');

    host.innerHTML = '';

    if (state.outlineMode === 'mindmap') {
      var wrap = document.createElement('div');
      wrap.className = 'sp-os-mindmap';

      var rootNode = document.createElement('div');
      rootNode.className = 'sp-os-root-node';
      rootNode.innerHTML =
        '<div style="font-size:12px;opacity:0.72;letter-spacing:0.06em;">当前文稿结构</div>' +
        '<div style="font-size:17px;font-weight:500;margin-top:6px;line-height:1.4;">' + escapeHtml(docTitle) + '</div>' +
        '<div style="margin-top:10px;padding-top:8px;border-top:1px solid rgba(255,255,255,0.2);font-size:13px;">版式：' + archZh + '</div>' +
        '<div style="font-size:13px;margin-top:4px;">共 ' + getFrames().length + ' 页 / ' + groups.length + ' 章节</div>';
      wrap.appendChild(rootNode);

      var branches = document.createElement('div');
      branches.className = 'sp-os-branches';

      for (var g = 0; g < groups.length; g++) {
        (function (grp) {
          var branch = document.createElement('div');
          branch.className = 'sp-os-branch';

          var chapBox = document.createElement('div');
          chapBox.className = 'sp-os-chap-node' + (grp.isAppendix ? ' is-appendix' : '');
          var chapInput = document.createElement('input');
          chapInput.className = 'sp-os-title-input';
          chapInput.value = grp.chapter;
          chapInput.title = '直接编辑章节名';
          chapInput.addEventListener('change', function () {
            var nextName = chapInput.value.trim() || grp.chapter;
            for (var k = 0; k < grp.frames.length; k++) {
              grp.frames[k].el.setAttribute('data-chapter', nextName);
            }
            renderOutlineStudio();
          });
          var chapMeta = document.createElement('div');
          chapMeta.style.cssText = 'display:flex;justify-content:space-between;align-items:center;margin-top:6px;font-size:13px;color:#4E4C52;';
          chapMeta.innerHTML = '<span>' + grp.frames.length + ' 页</span>';
          var addInChap = document.createElement('button');
          addInChap.className = 'sp-os-mini-btn';
          addInChap.textContent = '+ 加一页';
          addInChap.addEventListener('click', function () {
            var lastEl = grp.frames.length ? grp.frames[grp.frames.length - 1].el : null;
            openAddPageModal(grp.chapter, lastEl);
          });
          chapMeta.appendChild(addInChap);
          chapBox.appendChild(chapInput);
          chapBox.appendChild(chapMeta);
          branch.appendChild(chapBox);

          var pagesCol = document.createElement('div');
          pagesCol.className = 'sp-os-pages-col';

          if (grp.frames.length === 0) {
            var emptyCard = document.createElement('div');
            emptyCard.className = 'sp-os-page-card';
            emptyCard.innerHTML = '<span style="font-size:13px;color:#6E6C73;">空章节，点左侧「+ 加一页」放入内容</span>';
            pagesCol.appendChild(emptyCard);
          }

          for (var f = 0; f < grp.frames.length; f++) {
            pagesCol.appendChild(buildOutlinePageCard(grp.frames[f].el, grp.frames[f].index, grp.chapter));
          }
          branch.appendChild(pagesCol);
          branches.appendChild(branch);
        })(groups[g]);
      }
      wrap.appendChild(branches);
      host.appendChild(wrap);
    } else {
      var tree = document.createElement('div');
      tree.className = 'sp-os-tree';

      for (var t = 0; t < groups.length; t++) {
        (function (grp) {
          var box = document.createElement('div');
          box.className = 'sp-os-tree-group';

          var hd = document.createElement('div');
          hd.className = 'sp-os-tree-head';
          var chIn = document.createElement('input');
          chIn.className = 'sp-os-title-input';
          chIn.style.maxWidth = '360px';
          chIn.value = grp.chapter;
          chIn.addEventListener('change', function () {
            var nv = chIn.value.trim() || grp.chapter;
            for (var x = 0; x < grp.frames.length; x++) {
              grp.frames[x].el.setAttribute('data-chapter', nv);
            }
            renderOutlineStudio();
          });
          var hdRight = document.createElement('div');
          hdRight.style.cssText = 'display:flex;gap:8px;align-items:center;';
          var addBtn = document.createElement('button');
          addBtn.className = 'sp-os-mini-btn';
          addBtn.textContent = '+ 本章加页';
          addBtn.addEventListener('click', function () {
            var lastEl = grp.frames.length ? grp.frames[grp.frames.length - 1].el : null;
            openAddPageModal(grp.chapter, lastEl);
          });
          hdRight.innerHTML = '<span style="font-size:13px;color:#4E4C52;">共 ' + grp.frames.length + ' 页</span>';
          hdRight.appendChild(addBtn);
          hd.appendChild(chIn);
          hd.appendChild(hdRight);
          box.appendChild(hd);

          for (var r = 0; r < grp.frames.length; r++) {
            var item = grp.frames[r];
            var row = document.createElement('div');
            row.className = 'sp-os-tree-row';
            if (item.el.classList.contains('sp-frame-hidden')) row.style.opacity = '0.5';

            var numCell = document.createElement('div');
            numCell.style.cssText = 'font-family:var(--font-mono, monospace);font-size:13px;color:#4E4C52;';
            numCell.textContent = 'P' + (item.index + 1 < 10 ? '0' + (item.index + 1) : (item.index + 1));

            var titleIn = document.createElement('input');
            titleIn.className = 'sp-os-title-input';
            titleIn.value = getFrameTitle(item.el, item.index);
            (function (elRef, inputRef) {
              inputRef.addEventListener('change', function () {
                setFrameTitle(elRef, inputRef.value);
              });
            })(item.el, titleIn);

            var flagCell = document.createElement('div');
            flagCell.innerHTML = buildFlagSummaryHtml(item.el);

            var actCell = buildPageActions(item.el, grp.chapter);

            row.appendChild(numCell);
            row.appendChild(titleIn);
            row.appendChild(flagCell);
            row.appendChild(actCell);
            box.appendChild(row);
          }
          tree.appendChild(box);
        })(groups[t]);
      }
      host.appendChild(tree);
    }
  }

  function buildFlagSummaryHtml(el) {
    var fc = countFlags(el);
    var parts = [];
    if (fc.assumption > 0) parts.push('<span style="color:#A61B1B;font-size:13px;margin-right:8px;">● ' + fc.assumption + ' 待核实</span>');
    if (fc.gap > 0) parts.push('<span style="color:#8F4800;font-size:13px;margin-right:8px;">● ' + fc.gap + ' 待补资料</span>');
    if (fc.density > 0) parts.push('<span style="color:#5B2D90;font-size:13px;">● ' + fc.density + ' 偏挤</span>');
    if (parts.length === 0) parts.push('<span style="color:#116634;font-size:13px;">● 完整</span>');
    return parts.join('');
  }

  function buildPageActions(el, chapterName) {
    var box = document.createElement('div');
    box.style.cssText = 'display:flex;gap:4px;align-items:center;flex-wrap:wrap;';

    var bUp = document.createElement('button');
    bUp.className = 'sp-os-mini-btn';
    bUp.textContent = '↑';
    bUp.title = '上移一页';
    bUp.addEventListener('click', function () { moveFrameRelative(el, -1); });

    var bDn = document.createElement('button');
    bDn.className = 'sp-os-mini-btn';
    bDn.textContent = '↓';
    bDn.title = '下移一页';
    bDn.addEventListener('click', function () { moveFrameRelative(el, 1); });

    var isApp = el.getAttribute('data-section') === 'appendix';
    var bApp = document.createElement('button');
    bApp.className = 'sp-os-mini-btn';
    bApp.textContent = isApp ? '回正文' : '转附录';
    bApp.addEventListener('click', function () { toggleFrameAppendix(el); });

    var isHid = el.classList.contains('sp-frame-hidden');
    var bHid = document.createElement('button');
    bHid.className = 'sp-os-mini-btn';
    bHid.textContent = isHid ? '显示' : '隐藏';
    bHid.addEventListener('click', function () { toggleFrameHidden(el); });

    var bJump = document.createElement('button');
    bJump.className = 'sp-os-mini-btn';
    bJump.textContent = '跳转';
    bJump.addEventListener('click', function () {
      setView('final');
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });

    var bAddAfter = document.createElement('button');
    bAddAfter.className = 'sp-os-mini-btn';
    bAddAfter.textContent = '+页';
    bAddAfter.title = '在本页后新增一页';
    bAddAfter.addEventListener('click', function () { openAddPageModal(chapterName, el); });

    box.appendChild(bUp);
    box.appendChild(bDn);
    box.appendChild(bApp);
    box.appendChild(bHid);
    box.appendChild(bAddAfter);
    box.appendChild(bJump);

    if (el.getAttribute('data-added-by-user') === 'true') {
      var bDel = document.createElement('button');
      bDel.className = 'sp-os-mini-btn';
      bDel.textContent = '删';
      bDel.style.color = '#A61B1B';
      bDel.addEventListener('click', function () { removeAddedPage(el); });
      box.appendChild(bDel);
    }
    return box;
  }

  function buildOutlinePageCard(el, index, chapterName) {
    var card = document.createElement('div');
    var isHid = el.classList.contains('sp-frame-hidden');
    var isApp = el.getAttribute('data-section') === 'appendix';
    card.className = 'sp-os-page-card' + (isHid ? ' is-hidden' : '') + (isApp ? ' is-appendix' : '');

    var left = document.createElement('div');
    left.style.cssText = 'flex:1;min-width:220px;';
    var metaLine = document.createElement('div');
    metaLine.style.cssText = 'display:flex;align-items:center;gap:10px;margin-bottom:4px;font-size:13px;color:#4E4C52;';
    var pno = index + 1 < 10 ? '0' + (index + 1) : (index + 1);
    metaLine.innerHTML = '<span>P' + pno + '</span>' + buildFlagSummaryHtml(el) + (isApp ? '<span style="color:#4E4C52;">[附录]</span>' : '');

    var tInput = document.createElement('input');
    tInput.className = 'sp-os-title-input';
    tInput.value = getFrameTitle(el, index);
    tInput.addEventListener('change', function () { setFrameTitle(el, tInput.value); });

    left.appendChild(metaLine);
    left.appendChild(tInput);
    card.appendChild(left);
    card.appendChild(buildPageActions(el, chapterName));
    return card;
  }

  function escapeHtml(str) {
    return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function renderChatDrawer() {
    var msgHost = document.getElementById('sp-chat-log');
    var reqHost = document.getElementById('sp-chat-requests');
    if (msgHost) {
      msgHost.innerHTML = '';
      if (state.chatHistory.length === 0) {
        var intro = document.createElement('div');
        intro.className = 'sp-chat-msg';
        intro.textContent = '直接用大白话告诉我想怎么改。比如「换成黄色」「状态标改成左竖线」「字间距大一点」会当场生效；涉及整段文字重写的需求会自动放进待转发清单，点底部按钮复制给你的 AI 助手。';
        msgHost.appendChild(intro);
      } else {
        for (var i = 0; i < state.chatHistory.length; i++) {
          var m = document.createElement('div');
          m.className = 'sp-chat-msg' + (state.chatHistory[i].role === 'user' ? ' is-user' : '');
          m.textContent = state.chatHistory[i].text;
          msgHost.appendChild(m);
        }
      }
      msgHost.scrollTop = msgHost.scrollHeight;
    }
    if (reqHost) {
      reqHost.innerHTML = '';
      if (state.aiRequests.length === 0) {
        reqHost.innerHTML = '<div style="font-size:13px;color:#6E6C73;">暂无待转发条目</div>';
      } else {
        for (var j = 0; j < state.aiRequests.length; j++) {
          (function (idx) {
            var row = document.createElement('div');
            row.className = 'sp-chat-req-item';
            var sp = document.createElement('span');
            sp.textContent = (idx + 1) + '. ' + state.aiRequests[idx];
            var del = document.createElement('button');
            del.className = 'sp-os-mini-btn';
            del.textContent = '移除';
            del.addEventListener('click', function () {
              state.aiRequests.splice(idx, 1);
              renderChatDrawer();
            });
            row.appendChild(sp);
            row.appendChild(del);
            reqHost.appendChild(row);
          })(j);
        }
      }
    }
  }

  function syncReviewControls() {
    var v = state.view;
    var bFinal = document.getElementById('sp-dock-final');
    var bWire = document.getElementById('sp-dock-wire');
    var bStory = document.getElementById('sp-dock-story');
    if (bFinal) bFinal.classList.toggle('is-active', v === 'final');
    if (bWire) bWire.classList.toggle('is-active', v === 'wireframe');
    if (bStory) bStory.classList.toggle('is-active', v === 'storyboard');

    var bChat = document.getElementById('sp-dock-chat');
    if (bChat) bChat.classList.toggle('is-active', state.chatOpen);
    var drawer = document.getElementById('sp-chat-drawer');
    if (drawer) drawer.classList.toggle('is-open', state.chatOpen);

    var pop = document.getElementById('sp-review-swatch-pop');
    if (pop) pop.classList.toggle('is-open', state.colorPopoverOpen);
    var bColor = document.getElementById('sp-dock-color');
    if (bColor) bColor.classList.toggle('is-active', state.accentMode === 'surgical');

    var bDot = document.getElementById('sp-sw-status-dot');
    var bBar = document.getElementById('sp-sw-status-bar');
    if (bDot) bDot.classList.toggle('is-active', state.statusStyle === 'dot');
    if (bBar) bBar.classList.toggle('is-active', state.statusStyle === 'bar');

    var swatchBtns = document.querySelectorAll('[data-sp-swatch]');
    for (var i = 0; i < swatchBtns.length; i++) {
      var val = swatchBtns[i].getAttribute('data-sp-swatch');
      if (val === 'mono') {
        swatchBtns[i].classList.toggle('is-active', state.accentMode === 'mono');
      } else {
        swatchBtns[i].classList.toggle('is-active', state.accentMode === 'surgical' && normalizeHex(val) === normalizeHex(state.accentColor));
      }
    }

    var flags = countFlags(document);
    var statusEl = document.getElementById('sp-dock-readiness');
    if (statusEl) {
      if (flags.assumption > 0) {
        statusEl.innerHTML = '<span class="sp-review-dot" style="background:#FF5A5A;"></span><span>有 ' + flags.assumption + ' 处待确认，暂不能导出</span>';
      } else {
        statusEl.innerHTML = '<span class="sp-review-dot" style="background:#3CE07A;"></span><span>可导出</span>';
      }
    }
    var annoBtn = document.getElementById('sp-dock-anno');
    if (annoBtn) {
      annoBtn.textContent = '待确认 (' + flags.total + ')';
    }
  }

  function buildUI() {
    if (document.getElementById('sp-review-root')) return;
    var root = document.createElement('div');
    root.id = 'sp-review-root';

    var tplCardsHtml = '';
    for (var i = 0; i < PAGE_TEMPLATES.length; i++) {
      var tp = PAGE_TEMPLATES[i];
      tplCardsHtml += '<button type="button" class="sp-os-tpl-card' + (i === 1 ? ' is-active' : '') + '" data-tpl-pick="' + tp.id + '"><div style="font-size:14px;font-weight:500;">' + tp.label + '</div><div style="font-size:13px;color:#4E4C52;margin-top:3px;">' + tp.desc + '</div></button>';
    }

    var presetBtnsHtml = '<button type="button" class="sp-review-swatch-btn" data-sp-swatch="mono"><span class="sp-chip" style="display:none;"></span><span class="sp-review-chip" style="background:#0F0E12;"></span><span>纯黑白（默认）</span></button>';
    for (var p = 0; p < PRESET_COLORS.length; p++) {
      var pc = PRESET_COLORS[p];
      presetBtnsHtml += '<button type="button" class="sp-review-swatch-btn" data-sp-swatch="' + pc.hex + '"><span class="sp-review-chip" style="background:' + pc.hex + ';"></span><span>' + pc.label + '</span></button>';
    }

    root.innerHTML =
      '<div class="sp-review-toast" id="sp-review-toast"></div>' +

      '<div class="sp-os-wrap" id="sp-outline-studio">' +
        '<div class="sp-os-toolbar">' +
          '<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">' +
            '<span style="font-size:15px;font-weight:500;">大纲与分页工作区</span>' +
            '<button type="button" class="sp-os-btn is-active" id="sp-os-mode-mindmap">横向思维导图（默认）</button>' +
            '<button type="button" class="sp-os-btn" id="sp-os-mode-tree">列表大纲</button>' +
          '</div>' +
          '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">' +
            '<button type="button" class="sp-os-btn" id="sp-os-add-chap">+ 新增章节</button>' +
            '<button type="button" class="sp-os-btn" id="sp-os-add-page">+ 新增页面</button>' +
            '<button type="button" class="sp-os-btn sp-os-btn-primary" id="sp-os-copy-outline">复制新大纲给 AI</button>' +
            '<button type="button" class="sp-os-btn" id="sp-os-back-final">回到成品预览</button>' +
          '</div>' +
        '</div>' +
        '<div class="sp-os-canvas" id="sp-os-canvas"></div>' +
      '</div>' +

      '<div class="sp-os-modal" id="sp-os-add-modal">' +
        '<div class="sp-os-modal-box">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;">' +
            '<span style="font-size:16px;font-weight:500;">新增一页与版式骨架</span>' +
            '<button type="button" class="sp-os-mini-btn" id="sp-os-modal-close">关闭</button>' +
          '</div>' +
          '<div style="margin-top:12px;display:grid;grid-template-columns:1fr 1fr;gap:10px;">' +
            '<label style="font-size:13px;">所属章节<input type="text" id="sp-os-add-chap" style="width:100%;margin-top:4px;padding:6px;border:1px solid #0F0E12;font-size:13px;"></label>' +
            '<label style="font-size:13px;">本页标题<input type="text" id="sp-os-add-title" placeholder="例如：核心结论摘要" style="width:100%;margin-top:4px;padding:6px;border:1px solid #0F0E12;font-size:13px;"></label>' +
          '</div>' +
          '<div style="font-size:13px;margin-top:12px;color:#4E4C52;">选择这一页的内容骨架：</div>' +
          '<div class="sp-os-tpl-grid">' + tplCardsHtml + '</div>' +
          '<div style="margin-top:14px;display:flex;justify-content:flex-end;gap:8px;">' +
            '<button type="button" class="sp-os-btn" id="sp-os-modal-cancel">取消</button>' +
            '<button type="button" class="sp-os-btn sp-os-btn-primary" id="sp-os-modal-confirm">确认添加这一页</button>' +
          '</div>' +
        '</div>' +
      '</div>' +

      '<div class="sp-os-modal" id="sp-force-modal">' +
        '<div class="sp-os-modal-box" style="width:min(580px,100%);">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #0F0E12;padding-bottom:10px;">' +
            '<span style="font-size:16px;font-weight:500;">紧急情况：跳过审核直接导出</span>' +
            '<button type="button" class="sp-os-mini-btn" id="sp-force-close">关闭</button>' +
          '</div>' +
          '<p style="margin:10px 0 0;font-size:13px;line-height:1.6;color:#4E4C52;">正常交付会拦截待核实的红色假设项与报错。如果急着上会汇报来不及修改，可跳过拦截直接输出；命令行打包还会在输出目录旁生成 <span style="font-family:var(--font-mono,monospace);">FORCE_EXPORT_WARNINGS.txt</span> 供会后补查。</p>' +
          '<div class="sp-force-list" id="sp-force-list"></div>' +
          '<label class="sp-force-ack-row">' +
            '<input type="checkbox" id="sp-force-ack" style="margin-top:3px;width:15px;height:15px;cursor:pointer;">' +
            '<span>我已知晓当前文稿仍有未核对项或可能存在检查报错，因紧急汇报需要强制导出。</span>' +
          '</label>' +
          '<div style="margin-top:14px;display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap;">' +
            '<button type="button" class="sp-os-btn" id="sp-force-cancel">暂不导出</button>' +
            '<button type="button" class="sp-os-btn" id="sp-force-copy-cmd" disabled>复制强制打包命令（HTML + PDF）</button>' +
            '<button type="button" class="sp-os-btn sp-os-btn-primary" id="sp-force-print" disabled>立即打印 / 另存紧急 PDF</button>' +
          '</div>' +
        '</div>' +
      '</div>' +

      '<div class="sp-review-swatch-pop" id="sp-review-swatch-pop">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;">' +
          '<span style="font-size:14px;font-weight:500;">页面主题色设置（状态标记已锁定实心圆点）</span>' +
          '<button type="button" class="sp-os-mini-btn" id="sp-sw-close">收起</button>' +
        '</div>' +
        '<div class="sp-review-swatch-row">' + presetBtnsHtml +
          '<label class="sp-review-swatch-btn" style="cursor:pointer;">' +
            '<input type="color" id="sp-sw-custom-picker" value="#EB4433" style="width:18px;height:18px;border:none;padding:0;background:none;cursor:pointer;">' +
            '<span>自选颜色</span>' +
          '</label>' +
        '</div>' +
      '</div>' +

      '<aside class="sp-chat-drawer" id="sp-chat-drawer">' +
        '<div class="sp-chat-head">' +
          '<span style="font-size:15px;font-weight:500;">对话调整（自然语言改稿）</span>' +
          '<div style="display:flex;gap:6px;">' +
            '<button type="button" class="sp-os-mini-btn" id="sp-chat-undo">撤销上一条</button>' +
            '<button type="button" class="sp-os-mini-btn" id="sp-chat-close">收起</button>' +
          '</div>' +
        '</div>' +
        '<div class="sp-chat-body">' +
          '<div style="font-size:13px;color:#4E4C52;">点一下直接试效果：</div>' +
          '<div class="sp-chat-chips">' +
            '<button type="button" class="sp-chat-chip" data-chip="切回纯黑白默认">切回纯黑白</button>' +
            '<button type="button" class="sp-chat-chip" data-chip="主题色换成2027潘通水光青">用今年潘通色</button>' +
            '<button type="button" class="sp-chat-chip" data-chip="主题色换成橙红">用橙红重点提亮</button>' +
            '<button type="button" class="sp-chat-chip" data-chip="正文字间距加大一点">字间距加宽</button>' +
            '<button type="button" class="sp-chat-chip" data-chip="打开大纲与分页">调页序/增删页</button>' +
            '<button type="button" class="sp-chat-chip" data-chip="把第2页结论改写成给老板看的一句话">精简第2页结论</button>' +
          '</div>' +
          '<div id="sp-chat-log" style="display:flex;flex-direction:column;gap:8px;"></div>' +
          '<div class="sp-chat-list">' +
            '<div style="font-size:13px;font-weight:500;margin-bottom:4px;">待转发给 AI 的修改清单：</div>' +
            '<div id="sp-chat-requests"></div>' +
          '</div>' +
        '</div>' +
        '<div class="sp-chat-foot">' +
          '<textarea class="sp-chat-input" id="sp-chat-input" placeholder="用大白话写下要改的地方，例如：「把结论字大一点」「把第3页和第4页换个顺序」「加一页说明下阶段费用」"></textarea>' +
          '<div style="display:flex;gap:8px;justify-content:space-between;">' +
            '<button type="button" class="sp-os-btn sp-os-btn-primary" id="sp-chat-send" style="flex:1;">执行 / 记入清单</button>' +
            '<button type="button" class="sp-os-btn" id="sp-chat-copy-all">复制全部给 AI</button>' +
          '</div>' +
        '</div>' +
      '</aside>' +

      '<div class="sp-review-dock" id="sp-review-dock">' +
        '<button type="button" class="sp-review-btn is-active" id="sp-dock-final">成品预览</button>' +
        '<button type="button" class="sp-review-btn" id="sp-dock-wire">结构草稿</button>' +
        '<button type="button" class="sp-review-btn" id="sp-dock-story">大纲与分页</button>' +
        '<span class="sp-review-sep"></span>' +
        '<button type="button" class="sp-review-btn" id="sp-dock-color">主题色</button>' +
        '<button type="button" class="sp-review-btn" id="sp-dock-anno">待确认 (0)</button>' +
        '<span class="sp-review-sep"></span>' +
        '<button type="button" class="sp-review-btn sp-review-btn-accent" id="sp-dock-chat">对话调整</button>' +
        '<span class="sp-review-sep"></span>' +
        '<span class="sp-review-status" id="sp-dock-readiness">可导出</span>' +
        '<button type="button" class="sp-review-btn" id="sp-dock-force-export" title="有错误或待确认项但急着汇报时使用">紧急导出</button>' +
        '<button type="button" class="sp-review-btn" id="sp-dock-copy">复制待改清单</button>' +
      '</div>';

    document.body.appendChild(root);
    bindEvents();
    renderChatDrawer();
    syncReviewControls();
  }

  function bindEvents() {
    document.getElementById('sp-dock-final').addEventListener('click', function () { setView('final'); });
    document.getElementById('sp-dock-wire').addEventListener('click', function () { setView('wireframe'); });
    document.getElementById('sp-dock-story').addEventListener('click', function () { setView('storyboard'); });
    document.getElementById('sp-os-back-final').addEventListener('click', function () { setView('final'); });

    document.getElementById('sp-dock-color').addEventListener('click', function () {
      state.colorPopoverOpen = !state.colorPopoverOpen;
      syncReviewControls();
    });
    document.getElementById('sp-sw-close').addEventListener('click', function () {
      state.colorPopoverOpen = false;
      syncReviewControls();
    });

    var swBtns = document.querySelectorAll('[data-sp-swatch]');
    for (var i = 0; i < swBtns.length; i++) {
      swBtns[i].addEventListener('click', function () {
        var val = this.getAttribute('data-sp-swatch');
        if (val === 'mono') clearCustomAccent();
        else applyCustomAccent(val);
      });
    }
    document.getElementById('sp-sw-custom-picker').addEventListener('input', function () {
      applyCustomAccent(this.value);
    });

    document.getElementById('sp-dock-anno').addEventListener('click', function () {
      var flags = countFlags(document);
      if (flags.items.length === 0) {
        showToast('当前文档没有待确认标记');
        return;
      }
      var next = flags.items[0].element;
      setView('final');
      next.scrollIntoView({ behavior: 'smooth', block: 'center' });
      showToast('共 ' + flags.total + ' 处待确认：已定位到第一处');
    });

    document.getElementById('sp-dock-chat').addEventListener('click', function () {
      state.chatOpen = !state.chatOpen;
      syncReviewControls();
    });
    document.getElementById('sp-chat-close').addEventListener('click', function () {
      state.chatOpen = false;
      syncReviewControls();
    });
    document.getElementById('sp-chat-undo').addEventListener('click', undoLast);

    var chips = document.querySelectorAll('[data-chip]');
    for (var c = 0; c < chips.length; c++) {
      chips[c].addEventListener('click', function () {
        applyNaturalCommand(this.getAttribute('data-chip'));
      });
    }
    document.getElementById('sp-chat-send').addEventListener('click', function () {
      var ta = document.getElementById('sp-chat-input');
      if (ta && ta.value.trim()) {
        applyNaturalCommand(ta.value.trim());
        ta.value = '';
      }
    });
    document.getElementById('sp-chat-copy-all').addEventListener('click', function () {
      copyToClipboard(buildAiPromptText(), '已复制完整改稿指令（含大纲与清单）');
    });
    document.getElementById('sp-dock-copy').addEventListener('click', function () {
      copyToClipboard(buildAiPromptText(), '已复制待改清单与页面大纲');
    });

    document.getElementById('sp-dock-force-export').addEventListener('click', openForceExportModal);
    document.getElementById('sp-force-close').addEventListener('click', closeForceExportModal);
    document.getElementById('sp-force-cancel').addEventListener('click', closeForceExportModal);
    document.getElementById('sp-force-ack').addEventListener('change', function () {
      var ok = !!this.checked;
      document.getElementById('sp-force-copy-cmd').disabled = !ok;
      document.getElementById('sp-force-print').disabled = !ok;
    });
    document.getElementById('sp-force-print').addEventListener('click', function () {
      closeForceExportModal();
      setTimeout(function () { window.print(); }, 80);
    });
    document.getElementById('sp-force-copy-cmd').addEventListener('click', function () {
      var rel = guessRelHtmlPath();
      var isNonWin = !/Win/i.test(navigator.platform || navigator.userAgent);
      var posixRel = rel.replace(/\\/g, '/');
      var winRel = rel.replace(/\//g, '\\');
      var cmd = isNonWin
        ? 'python3 03-workbench/studio-press.py build --input "' + posixRel + '" --force-export'
        : 'powershell -NoProfile -ExecutionPolicy Bypass -File 03-workbench\\studio-press.ps1 -Command build -Input "' + winRel + '" -ForceExport';
      copyToClipboard(cmd, '已复制强制打包命令（会跳过报错直接出 HTML + PDF）');
    });

    document.getElementById('sp-os-mode-mindmap').addEventListener('click', function () {
      state.outlineMode = 'mindmap';
      renderOutlineStudio();
    });
    document.getElementById('sp-os-mode-tree').addEventListener('click', function () {
      state.outlineMode = 'tree';
      renderOutlineStudio();
    });
    document.getElementById('sp-os-add-chap').addEventListener('click', function () {
      var name = '新章节 ' + (state.addedChapters.length + 1);
      state.addedChapters.push(name);
      openAddPageModal(name, null);
      renderOutlineStudio();
    });
    document.getElementById('sp-os-add-page').addEventListener('click', function () {
      openAddPageModal('正文补充', null);
    });
    document.getElementById('sp-os-copy-outline').addEventListener('click', function () {
      copyToClipboard(buildAiPromptText(), '已复制最新大纲结构给 AI');
    });

    var pickedTpl = 'two-col';
    var tplCards = document.querySelectorAll('[data-tpl-pick]');
    for (var t = 0; t < tplCards.length; t++) {
      tplCards[t].addEventListener('click', function () {
        for (var k = 0; k < tplCards.length; k++) tplCards[k].classList.remove('is-active');
        this.classList.add('is-active');
        pickedTpl = this.getAttribute('data-tpl-pick');
      });
    }
    function closeAddModal() {
      document.getElementById('sp-os-add-modal').classList.remove('is-open');
    }
    document.getElementById('sp-os-modal-close').addEventListener('click', closeAddModal);
    document.getElementById('sp-os-modal-cancel').addEventListener('click', closeAddModal);
    document.getElementById('sp-os-modal-confirm').addEventListener('click', function () {
      var modal = document.getElementById('sp-os-add-modal');
      var chap = document.getElementById('sp-os-add-chap').value.trim() || '新增章节';
      var title = document.getElementById('sp-os-add-title').value.trim();
      createPageFromTemplate(pickedTpl, chap, title, modal._afterEl);
      closeAddModal();
    });
  }

  function guessRelHtmlPath() {
    var path = decodeURIComponent(window.location.pathname || '');
    var anchors = ['/projects/', '/04-specimens/', '/02-data-viz/', '/02-primitives/'];
    for (var i = 0; i < anchors.length; i++) {
      var pos = path.indexOf(anchors[i]);
      if (pos !== -1) return path.slice(pos + 1).replace(/\//g, '\\');
    }
    return path.split('/').pop() || 'index.html';
  }

  function openForceExportModal() {
    var modal = document.getElementById('sp-force-modal');
    var listEl = document.getElementById('sp-force-list');
    var ack = document.getElementById('sp-force-ack');
    if (!modal || !listEl) return;
    var flags = countFlags(document);
    var html = [];
    if (flags.items.length === 0) {
      html.push('<div class="sp-force-item">当前网页视图里没有发现未消掉的待确认标记。如果命令行打包仍因排版规范报错拦截，可直接复制下方 `-ForceExport` 强制打包命令跳过报错。</div>');
    } else {
      html.push('<div class="sp-force-item" style="font-weight:500;">以下 ' + flags.items.length + ' 项待确认/待补资料内容将在导出时保留并跳过拦截：</div>');
      for (var i = 0; i < flags.items.length; i++) {
        var f = flags.items[i];
        var label = f.type === 'assumption' ? '● 待核实(红)' : (f.type === 'gap' ? '● 待补资料(橙)' : '● 内容偏挤(紫)');
        var col = f.type === 'assumption' ? '#A61B1B' : (f.type === 'gap' ? '#8F4800' : '#5B2D90');
        html.push('<div class="sp-force-item"><span style="color:' + col + ';margin-right:6px;">' + label + '</span>' + escapeHtml(f.note) + '</div>');
      }
    }
    listEl.innerHTML = html.join('');
    if (ack) ack.checked = false;
    document.getElementById('sp-force-copy-cmd').disabled = true;
    document.getElementById('sp-force-print').disabled = true;
    modal.classList.add('is-open');
  }

  function closeForceExportModal() {
    var modal = document.getElementById('sp-force-modal');
    if (modal) modal.classList.remove('is-open');
  }

  function init() {
    parseQueryAndHydrate();
    injectStyles();
    buildUI();
    if (state.view === 'storyboard') {
      document.body.classList.add('sp-outline-studio-active');
      renderOutlineStudio();
    }
    if (state.forceModalOpen) {
      openForceExportModal();
    }
  }

  window.StudioPressReview = {
    PRESET_COLORS: PRESET_COLORS,
    computeContrastTokens: computeContrastTokens,
    applyCustomAccent: applyCustomAccent,
    clearCustomAccent: clearCustomAccent,
    setStatusStyle: setStatusStyle,
    setView: setView,
    getAnnotations: function () { return countFlags(document).items; },
    getAiRequests: function () { return state.aiRequests.slice(); }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
