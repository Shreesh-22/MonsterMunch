window.MMC = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // src/mmc-ui.ts
  var mmc_ui_exports = {};
  __export(mmc_ui_exports, {
    DEFAULT_SETTINGS: () => DEFAULT_SETTINGS,
    ICONS: () => ICONS,
    ICON_NAMES: () => ICON_NAMES,
    VERSION: () => VERSION,
    bindItem: () => bindItem,
    createSettings: () => createSettings,
    iconSVG: () => iconSVG,
    initUI: () => initUI,
    renderIcons: () => renderIcons,
    setItemImage: () => setItemImage,
    setProgress: () => setProgress,
    setRing: () => setRing,
    setStars: () => setStars,
    toast: () => toast
  });

  // src/icons.ts
  var ICONS = {
    play: '<path class="f" d="M8 5.6v12.8a1.3 1.3 0 0 0 2 1.1l10-6.4a1.3 1.3 0 0 0 0-2.2L10 4.5a1.3 1.3 0 0 0-2 1.1z" stroke-width="1.4"/>',
    pause: '<rect class="f" x="6" y="4.5" width="4.4" height="15" rx="1.6"/><rect class="f" x="13.6" y="4.5" width="4.4" height="15" rx="1.6"/>',
    gear: '<path class="d" d="M21.11 10.15 L21.11 13.85 L18.83 14.26 L18.43 15.23 L19.75 17.14 L17.14 19.75 L15.23 18.43 L14.26 18.83 L13.85 21.11 L10.15 21.11 L9.74 18.83 L8.77 18.43 L6.86 19.75 L4.25 17.14 L5.57 15.23 L5.17 14.26 L2.89 13.85 L2.89 10.15 L5.17 9.74 L5.57 8.77 L4.25 6.86 L6.86 4.25 L8.77 5.57 L9.74 5.17 L10.15 2.89 L13.85 2.89 L14.26 5.17 L15.23 5.57 L17.14 4.25 L19.75 6.86 L18.43 8.77 L18.83 9.74z"/><path d="M21.11 10.15 L21.11 13.85 L18.83 14.26 L18.43 15.23 L19.75 17.14 L17.14 19.75 L15.23 18.43 L14.26 18.83 L13.85 21.11 L10.15 21.11 L9.74 18.83 L8.77 18.43 L6.86 19.75 L4.25 17.14 L5.57 15.23 L5.17 14.26 L2.89 13.85 L2.89 10.15 L5.17 9.74 L5.57 8.77 L4.25 6.86 L6.86 4.25 L8.77 5.57 L9.74 5.17 L10.15 2.89 L13.85 2.89 L14.26 5.17 L15.23 5.57 L17.14 4.25 L19.75 6.86 L18.43 8.77 L18.83 9.74z"/><circle cx="12" cy="12" r="3"/>',
    book: '<path class="d" d="M3 5.5c2.7-1 5.7-.8 9 1 3.3-1.8 6.3-2 9-1V19c-2.7-1-5.7-.8-9 1-3.3-1.8-6.3-2-9-1z"/><path d="M3 5.5c2.7-1 5.7-.8 9 1 3.3-1.8 6.3-2 9-1V19c-2.7-1-5.7-.8-9 1-3.3-1.8-6.3-2-9-1zM12 6.5V20"/>',
    chart: '<rect class="d" x="4" y="12" width="4" height="8" rx="1.2"/><rect class="d" x="10" y="5" width="4" height="15" rx="1.2"/><rect class="d" x="16" y="9" width="4" height="11" rx="1.2"/><rect x="4" y="12" width="4" height="8" rx="1.2"/><rect x="10" y="5" width="4" height="15" rx="1.2"/><rect x="16" y="9" width="4" height="11" rx="1.2"/>',
    close: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11" stroke-width="3"/>',
    back: '<path d="M19 12H5.5M11 6l-6 6 6 6" stroke-width="2.6"/>',
    "arrow-left": '<path d="M14.5 5.5L8 12l6.5 6.5" stroke-width="2.8"/>',
    "arrow-right": '<path d="M9.5 5.5L16 12l-6.5 6.5" stroke-width="2.8"/>',
    "chevron-down": '<path d="M6 9.5l6 6 6-6" stroke-width="2.8"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5" stroke-width="3"/>',
    restart: '<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><path d="M19.5 4.5v4h-4" stroke-width="2.4"/>',
    undo: '<path d="M9 14.5L4 9.5l5-5"/><path d="M4 9.5h10a6 6 0 0 1 0 12h-3"/>',
    exit: '<path class="d" d="M13 4h5a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-5z"/><path d="M13 4h5a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-5M9.5 16l-4-4 4-4M5.5 12H15"/>',
    home: '<path class="d" d="M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z"/><path d="M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z"/>',
    star: '<path class="f" d="M12 3.3l2.6 5.4 5.9.8-4.3 4.1 1.1 5.9L12 16.7l-5.3 2.8 1.1-5.9-4.3-4.1 5.9-.8z" stroke-width="1.6"/>',
    "star-outline": '<path d="M12 3.3l2.6 5.4 5.9.8-4.3 4.1 1.1 5.9L12 16.7l-5.3 2.8 1.1-5.9-4.3-4.1 5.9-.8z"/>',
    trophy: '<path class="d" d="M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M7 4h10v5a5 5 0 0 1-10 0zM7 6H4.5a2.8 2.8 0 0 0 3 4.4M17 6h2.5a2.8 2.8 0 0 1-3 4.4M12 14v3.5M8 20.5h8M9.5 17.5h5"/>',
    lightbulb: '<path class="d" d="M12 3a6 6 0 0 0-3.6 10.8c.7.5 1.1 1.3 1.1 2.1V16h5v-.1c0-.8.4-1.6 1.1-2.1A6 6 0 0 0 12 3z"/><path d="M12 3a6 6 0 0 0-3.6 10.8c.7.5 1.1 1.3 1.1 2.1V16h5v-.1c0-.8.4-1.6 1.1-2.1A6 6 0 0 0 12 3zM9.5 18.5h5M10.5 21h3"/>',
    help: '<circle class="d" cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="9"/><path d="M9.4 9.4a2.7 2.7 0 1 1 3.8 2.5c-.7.3-1.2 1-1.2 1.8v.5"/><circle class="f" cx="12" cy="17.2" r="1.3"/>',
    info: '<circle class="d" cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="9"/><path d="M12 11v6"/><circle class="f" cx="12" cy="7.6" r="1.3"/>',
    warning: '<path class="d" d="M10.3 4.5a2 2 0 0 1 3.4 0l7.4 12.8a2 2 0 0 1-1.7 3H4.6a2 2 0 0 1-1.7-3z"/><path d="M10.3 4.5a2 2 0 0 1 3.4 0l7.4 12.8a2 2 0 0 1-1.7 3H4.6a2 2 0 0 1-1.7-3zM12 9.5v4.5"/><circle class="f" cx="12" cy="17" r="1.2"/>',
    "volume-on": '<path class="d" d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4zM15.5 9a4 4 0 0 1 0 6M18.2 6.4a7.6 7.6 0 0 1 0 11.2"/>',
    "volume-off": '<path class="d" d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4zM16 9.5l5 5M21 9.5l-5 5"/>',
    music: '<path d="M9 17.5V5.5l10-2v12"/><circle class="d" cx="6.5" cy="17.5" r="2.5"/><circle class="d" cx="16.5" cy="15.5" r="2.5"/><circle cx="6.5" cy="17.5" r="2.5"/><circle cx="16.5" cy="15.5" r="2.5"/>',
    graphics: '<rect class="d" x="3" y="4" width="18" height="12" rx="2.5"/><rect x="3" y="4" width="18" height="12" rx="2.5"/><path d="M8.5 20h7M12 16v4"/>',
    gamepad: '<path class="d" d="M7 8h10a4 4 0 0 1 4 4v1.6a3 3 0 0 1-5.3 1.9L14.5 14h-5l-1.2 1.5A3 3 0 0 1 3 13.6V12a4 4 0 0 1 4-4z"/><path d="M7 8h10a4 4 0 0 1 4 4v1.6a3 3 0 0 1-5.3 1.9L14.5 14h-5l-1.2 1.5A3 3 0 0 1 3 13.6V12a4 4 0 0 1 4-4zM8 10.3v3.4M6.3 12h3.4"/><circle class="f" cx="15.6" cy="11" r="1.1"/><circle class="f" cx="17.6" cy="13" r="1.1"/>',
    accessibility: '<circle class="f" cx="12" cy="4.8" r="1.9"/><path d="M5 8.5l7 1.6 7-1.6M12 10.1v4.4M12 14.5l-3.2 6M12 14.5l3.2 6"/>',
    keyboard: '<rect class="d" x="2.5" y="6" width="19" height="12" rx="2.5"/><rect x="2.5" y="6" width="19" height="12" rx="2.5"/><path d="M6.5 10h.01M10 10h.01M14 10h.01M17.5 10h.01M8 14h8" stroke-width="2.6"/>',
    image: '<rect class="d" x="3.5" y="4.5" width="17" height="15" rx="3"/><rect x="3.5" y="4.5" width="17" height="15" rx="3"/><circle cx="9" cy="10" r="1.8"/><path d="M4 17.5l5-4.5 4 3.5 2.5-2 4.5 4"/>',
    food: '<path d="M6.5 3v7.5M4.5 3v5a2 2 0 0 0 4 0V3M6.5 10.5V21"/><path class="d" d="M17 21V3c-2.2 1.6-3.5 4.3-3.5 7.5V14H17"/><path d="M17 21V3c-2.2 1.6-3.5 4.3-3.5 7.5V14H17"/>',
    cube: '<path class="d" d="M12 3l8 4.5L12 12 4 7.5z"/><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9"/>',
    timer: '<circle class="d" cx="12" cy="13" r="7.5"/><circle cx="12" cy="13" r="7.5"/><path d="M12 13V9.5M10 2.8h4M18.4 6.6L20 5"/>',
    target: '<circle class="d" cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.6"/><circle class="f" cx="12" cy="12" r="1.5"/>',
    backpack: '<path class="d" d="M6.5 9a5.5 5.5 0 0 1 11 0v10a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-2z"/><path d="M6.5 9a5.5 5.5 0 0 1 11 0v10a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-2zM9.5 4.3V4a2.5 2.5 0 0 1 5 0v.3M9.5 14h5v3h-5z"/>',
    sparkle: '<path class="f" d="M12 2.8c.7 4.3 2.9 6.5 7.2 7.2-4.3.7-6.5 2.9-7.2 7.2-.7-4.3-2.9-6.5-7.2-7.2 4.3-.7 6.5-2.9 7.2-7.2z" stroke-width="1.4"/><path class="f" d="M18.5 15.5c.3 1.7 1.2 2.6 2.9 2.9-1.7.3-2.6 1.2-2.9 2.9-.3-1.7-1.2-2.6-2.9-2.9 1.7-.3 2.6-1.2 2.9-2.9z" stroke-width="1"/>',
    leaf: '<path class="d" d="M5 19C5 11 10 5 20 5c0 10-6 15-14 15z"/><path d="M5 19C5 11 10 5 20 5c0 10-6 15-14 15zM5 19l8-8"/>',
    fullscreen: '<path d="M4 9V5.5A1.5 1.5 0 0 1 5.5 4H9M15 4h3.5A1.5 1.5 0 0 1 20 5.5V9M20 15v3.5a1.5 1.5 0 0 1-1.5 1.5H15M9 20H5.5A1.5 1.5 0 0 1 4 18.5V15"/>',
    motion: '<path d="M3 8.5c3-3 6 3 9 0s6-3 9 0M3 15.5c3-3 6 3 9 0s6-3 9 0"/>',
    gauge: '<path class="d" d="M3.5 16a8.5 8.5 0 1 1 17 0z"/><path d="M3.5 16a8.5 8.5 0 1 1 17 0M12 16l4-5"/>',
    list: '<path d="M9 6.5h11M9 12h11M9 17.5h11"/><circle class="f" cx="4.8" cy="6.5" r="1.4"/><circle class="f" cx="4.8" cy="12" r="1.4"/><circle class="f" cx="4.8" cy="17.5" r="1.4"/>',
    "text-size": '<path d="M4 18L9 6l5 12M5.8 14h6.4M15 18l3-7 3 7M15.8 16h4.4"/>',
    hand: '<path class="d" d="M8 12V5.5a1.5 1.5 0 0 1 3 0V11V4a1.5 1.5 0 0 1 3 0v7V5.5a1.5 1.5 0 0 1 3 0V14a7 7 0 0 1-7 7h-.5a5.5 5.5 0 0 1-4.6-2.5L3.6 15a1.6 1.6 0 0 1 2.6-1.8z"/><path d="M8 12V5.5a1.5 1.5 0 0 1 3 0V11V4a1.5 1.5 0 0 1 3 0v7V5.5a1.5 1.5 0 0 1 3 0V14a7 7 0 0 1-7 7h-.5a5.5 5.5 0 0 1-4.6-2.5L3.6 15a1.6 1.6 0 0 1 2.6-1.8z"/>',
    medal: '<path d="M8 3l2.5 6M16 3l-2.5 6"/><circle class="d" cx="12" cy="15" r="6"/><circle cx="12" cy="15" r="6"/><path class="f" d="M12 11.8l1 2.1 2.3.3-1.7 1.6.4 2.3-2-1.1-2 1.1.4-2.3-1.7-1.6 2.3-.3z" stroke-width="1"/>'
  };
  var ICON_NAMES = Object.keys(ICONS);
  function iconSVG(name, opts = {}) {
    var _a;
    const body = ICONS[name];
    if (!body) return "";
    const size = (_a = opts.size) != null ? _a : 24;
    const a11y = opts.label ? `role="img" aria-label="${opts.label.replace(/"/g, "&quot;")}"` : 'aria-hidden="true" focusable="false"';
    const cls = ["mmc-icon", opts.className].filter(Boolean).join(" ");
    return `<svg class="${cls}" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" ${a11y}>${body}</svg>`;
  }
  var SPRIG_SVG = '<svg class="mmc-sprig__svg" viewBox="0 0 64 36" width="64" height="36" aria-hidden="true" focusable="false"><path d="M32 34c0-8 0-14 1-20" fill="none" stroke="var(--leaf-800)" stroke-width="3" stroke-linecap="round"/><path d="M32 22C22 24 11 20 6 10c10-4 22-1 26 12z" fill="var(--leaf-500)" stroke="var(--leaf-800)" stroke-width="2.5" stroke-linejoin="round"/><path d="M32 18c8-1 18-6 24-16-11-2-22 3-24 16z" fill="var(--leaf-300)" stroke="var(--leaf-800)" stroke-width="2.5" stroke-linejoin="round"/><path d="M12 11c6 2 12 5 18 10M52 4c-5 3-12 7-18 12" fill="none" stroke="var(--leaf-800)" stroke-width="1.6" stroke-linecap="round" opacity=".45"/></svg>';

  // src/mmc-ui.ts
  var DEFAULT_SETTINGS = {
    quality: "high",
    fps: "60",
    showFps: true,
    fullscreen: false,
    sound: true,
    masterVolume: 80,
    music: 60,
    effects: 70,
    hints: true,
    textSpeed: "normal",
    reduceMotion: false,
    textSize: "100"
  };
  var $$ = (root, sel) => Array.from(root.querySelectorAll(sel));
  var emit = (el, name, detail) => el.dispatchEvent(new CustomEvent(name, { detail, bubbles: true }));
  var bound = /* @__PURE__ */ new WeakSet();
  var once = (el) => bound.has(el) ? false : (bound.add(el), true);
  function renderIcons(root = document) {
    $$(root, "[data-mmc-icon]").forEach((el) => {
      const name = el.getAttribute("data-mmc-icon") || "";
      if (el.querySelector("svg")) return;
      const size = Number(el.getAttribute("data-size")) || void 0;
      el.innerHTML = iconSVG(name, { size, label: el.getAttribute("data-label") || void 0 });
    });
    $$(root, "[data-mmc-sprig]").forEach((el) => {
      if (!el.innerHTML.trim()) el.innerHTML = SPRIG_SVG;
    });
  }
  var PLACEHOLDER_INNER = (label) => `<i data-mmc-icon="image">${iconSVG("image")}</i><span>${label}</span>`;
  function bindItem(fig) {
    const img = fig.querySelector("img");
    let ph = fig.querySelector(".mmc-item__placeholder");
    if (!ph) {
      ph = document.createElement("span");
      ph.className = "mmc-item__placeholder";
      fig.appendChild(ph);
    }
    if (!ph.innerHTML.trim()) ph.innerHTML = PLACEHOLDER_INNER(fig.getAttribute("data-label") || "Item Image");
    const update = () => {
      const empty = !img || !img.getAttribute("src") || img.complete && img.naturalWidth === 0;
      fig.classList.toggle("is-empty", empty);
    };
    if (img && once(img)) {
      img.addEventListener("error", () => fig.classList.add("is-empty"));
      img.addEventListener("load", update);
    }
    update();
  }
  function setItemImage(fig, src, alt = "") {
    let img = fig.querySelector("img");
    if (!img) {
      img = document.createElement("img");
      img.className = "mmc-item__img";
      fig.prepend(img);
    }
    img.alt = alt;
    if (src) img.src = src;
    else img.removeAttribute("src");
    bindItem(fig);
  }
  function setProgress(el, value, max = 100) {
    const fill = el.classList.contains("mmc-progress__fill") ? el : el.querySelector(".mmc-progress__fill");
    const pct = Math.max(0, Math.min(100, value / max * 100));
    if (fill) fill.style.setProperty("--value", pct + "%");
    const track = el.querySelector('[role="progressbar"]') || (el.getAttribute("role") === "progressbar" ? el : null);
    if (track) {
      track.setAttribute("aria-valuenow", String(value));
      track.setAttribute("aria-valuemax", String(max));
    }
  }
  function setRing(el, percent) {
    el.setAttribute("data-value", String(percent));
    renderRing(el);
  }
  function renderRing(el) {
    const v = Math.max(0, Math.min(100, Number(el.getAttribute("data-value")) || 0));
    const caption = el.getAttribute("data-caption");
    const small = el.classList.contains("mmc-ring--sm");
    const sw = small ? 5 : 11;
    const r = 50 - sw / 2 - 1;
    const c = 2 * Math.PI * r;
    el.setAttribute("role", "img");
    el.setAttribute("aria-label", `${caption || "Progress"}: ${Math.round(v)}%`);
    el.innerHTML = `<svg viewBox="0 0 100 100" aria-hidden="true"><circle class="mmc-ring__track" cx="50" cy="50" r="${r}" stroke-width="${sw}"/><circle class="mmc-ring__bar" cx="50" cy="50" r="${r}" stroke-width="${sw}" stroke-dasharray="${c.toFixed(2)}" stroke-dashoffset="${(c * (1 - v / 100)).toFixed(2)}"/></svg><div class="mmc-ring__label"><span class="mmc-ring__value">${Math.round(v)}%</span>` + (caption && !small ? `<span class="mmc-ring__caption">${caption}</span>` : "") + `</div>`;
  }
  function setStars(el, value, max = Number(el.getAttribute("data-max")) || 3) {
    el.setAttribute("data-value", String(value));
    el.setAttribute("role", "img");
    el.setAttribute("aria-label", `${value} of ${max} stars`);
    el.innerHTML = Array.from({ length: max }, (_, i) => `<span class="mmc-star${i < value ? " is-on" : ""}">${iconSVG("star")}</span>`).join("");
  }
  function bindSegmented(group) {
    if (!once(group)) return;
    const opts = () => $$(group, ".mmc-seg__opt:not(:disabled)");
    const select = (btn, focus = false) => {
      $$(group, ".mmc-seg__opt").forEach((b) => {
        const on = b === btn;
        b.setAttribute("aria-checked", String(on));
        b.tabIndex = on ? 0 : -1;
      });
      if (focus) btn.focus();
      const value = btn.getAttribute("data-value");
      group.setAttribute("data-value", value || "");
      emit(group, "mmc:change", { name: group.getAttribute("data-setting") || group.getAttribute("data-name"), value });
    };
    const current = opts().find((b) => b.getAttribute("aria-checked") === "true") || opts()[0];
    $$(group, ".mmc-seg__opt").forEach((b) => {
      b.setAttribute("role", "radio");
      b.tabIndex = b === current ? 0 : -1;
      if (!b.hasAttribute("aria-checked")) b.setAttribute("aria-checked", String(b === current));
      b.addEventListener("click", () => select(b));
    });
    group.setAttribute("role", "radiogroup");
    group.addEventListener("keydown", (e) => {
      const list = opts();
      const i = list.indexOf(document.activeElement);
      if (i < 0) return;
      const dir = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
      if (!dir) return;
      e.preventDefault();
      select(list[(i + dir + list.length) % list.length], true);
    });
  }
  function bindToggle(btn) {
    if (!once(btn)) return;
    btn.setAttribute("role", "switch");
    if (!btn.hasAttribute("aria-checked")) btn.setAttribute("aria-checked", "false");
    if (!btn.querySelector(".mmc-toggle__knob")) btn.innerHTML = '<span class="mmc-toggle__knob"></span>';
    const knob = btn.querySelector(".mmc-toggle__knob");
    const paint = () => {
      knob.innerHTML = iconSVG(btn.getAttribute("aria-checked") === "true" ? "check" : "close");
    };
    paint();
    btn.addEventListener("click", () => {
      const on = btn.getAttribute("aria-checked") !== "true";
      btn.setAttribute("aria-checked", String(on));
      paint();
      emit(btn, "mmc:change", { name: btn.getAttribute("data-setting") || btn.getAttribute("data-name"), value: on });
    });
    btn._mmcPaint = paint;
  }
  function paintRange(input) {
    var _a, _b;
    const min = Number(input.min || 0), max = Number(input.max || 100);
    const pct = (Number(input.value) - min) / (max - min) * 100;
    input.style.setProperty("--val", pct + "%");
    const out = (_a = input.closest(".mmc-slider")) == null ? void 0 : _a.querySelector(".mmc-slider__value");
    if (out) out.textContent = `${input.value}${(_b = input.getAttribute("data-unit")) != null ? _b : "%"}`;
  }
  function bindRange(input) {
    if (!once(input)) return;
    paintRange(input);
    input.addEventListener("input", () => {
      paintRange(input);
      emit(input, "mmc:change", { name: input.getAttribute("data-setting") || input.name, value: Number(input.value) });
    });
  }
  function bindTabs(list) {
    if (!once(list)) return;
    const tabs = $$(list, '[role="tab"]');
    const show = (tab, focus = false) => {
      tabs.forEach((t) => {
        const on = t === tab;
        t.setAttribute("aria-selected", String(on));
        t.tabIndex = on ? 0 : -1;
        const pane = document.getElementById(t.getAttribute("aria-controls") || "") || (list.closest('[data-mmc="settings"], .mmc-ui') || document).querySelector(`#${t.getAttribute("aria-controls")}`);
        if (pane) pane.hidden = !on;
      });
      if (focus) tab.focus();
    };
    tabs.forEach((t) => t.addEventListener("click", () => show(t)));
    list.addEventListener("keydown", (e) => {
      const i = tabs.indexOf(document.activeElement);
      if (i < 0) return;
      const dir = ["ArrowDown", "ArrowRight"].includes(e.key) ? 1 : ["ArrowUp", "ArrowLeft"].includes(e.key) ? -1 : 0;
      if (!dir) return;
      e.preventDefault();
      show(tabs[(i + dir + tabs.length) % tabs.length], true);
    });
    show(tabs.find((t) => t.getAttribute("aria-selected") === "true") || tabs[0]);
  }
  function bindChoices(group) {
    if (!once(group)) return;
    const items = () => $$(group, "[data-value]");
    items().forEach((b) => {
      if (!b.hasAttribute("aria-pressed")) b.setAttribute("aria-pressed", "false");
      b.addEventListener("click", () => {
        items().forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
        emit(group, "mmc:choose", { group: group.getAttribute("data-name"), value: b.getAttribute("data-value") });
      });
    });
  }
  function bindTutorial(root) {
    if (!once(root)) return;
    const panes = $$(root, "[data-tutorial-pane]");
    const steps = $$(root, ".mmc-step");
    const dotsEl = root.querySelector(".mmc-dots");
    const prev = root.querySelector('[data-action="prev"]');
    const next = root.querySelector('[data-action="next"]');
    const n = Math.max(panes.length, steps.length);
    let i = 0;
    if (dotsEl && !dotsEl.children.length) {
      dotsEl.innerHTML = Array.from({ length: n }, (_, k) => `<button type="button" class="mmc-dots__dot" aria-label="Go to step ${k + 1}"></button>`).join("");
    }
    const dots = dotsEl ? $$(dotsEl, ".mmc-dots__dot") : [];
    const go = (k) => {
      i = Math.max(0, Math.min(n - 1, k));
      panes.forEach((p, j) => {
        p.hidden = j !== i;
      });
      steps.forEach((s, j) => {
        if (j === i) s.setAttribute("aria-current", "step");
        else s.removeAttribute("aria-current");
        s.classList.toggle("is-done", j < i);
      });
      dots.forEach((d, j) => d.setAttribute("aria-current", String(j === i)));
      if (prev) prev.disabled = i === 0;
      if (next) next.disabled = i === n - 1;
      emit(root, "mmc:change", { name: "tutorialStep", value: i });
    };
    steps.forEach((s, j) => s.addEventListener("click", () => go(j)));
    dots.forEach((d, j) => d.addEventListener("click", () => go(j)));
    prev == null ? void 0 : prev.addEventListener("click", () => go(i - 1));
    next == null ? void 0 : next.addEventListener("click", () => go(i + 1));
    go(Number(root.getAttribute("data-step")) || 0);
  }
  function createSettings(el, opts = {}) {
    const defaults = { ...DEFAULT_SETTINGS, ...opts.defaults };
    let applied = { ...defaults, ...opts.initial };
    let draft = { ...applied };
    const rmTarget = opts.reduceMotionTarget === void 0 ? document.documentElement : opts.reduceMotionTarget;
    const applyBtn = el.querySelector('[data-action="apply"]');
    const status = el.querySelector(".mmc-settings__status");
    const isDirty = () => Object.keys(draft).some((k) => draft[k] !== applied[k]);
    const writeControls = (state) => {
      $$(el, "[data-setting]").forEach((c) => {
        var _a;
        const key = c.getAttribute("data-setting");
        const v = state[key];
        if (v === void 0) return;
        if (c.classList.contains("mmc-seg")) {
          $$(c, ".mmc-seg__opt").forEach((b) => {
            const on = b.getAttribute("data-value") === String(v);
            b.setAttribute("aria-checked", String(on));
            b.tabIndex = on ? 0 : -1;
          });
        } else if (c.classList.contains("mmc-toggle")) {
          c.setAttribute("aria-checked", String(Boolean(v)));
          (_a = c._mmcPaint) == null ? void 0 : _a.call(c);
        } else if (c instanceof HTMLInputElement) {
          c.value = String(v);
          paintRange(c);
        }
      });
    };
    const paintStatus = () => {
      const dirty = isDirty();
      if (applyBtn) applyBtn.disabled = !dirty;
      if (status) {
        status.setAttribute("data-state", dirty ? "dirty" : "saved");
        const txt = status.querySelector("span:last-child");
        if (txt) txt.textContent = dirty ? "Unsaved changes" : "All changes saved";
      }
    };
    const syncSideEffects = (state) => {
      if (rmTarget) rmTarget.setAttribute("data-mmc-reduce-motion", String(state.reduceMotion));
    };
    const onChange = (e) => {
      var _a;
      const { name, value } = e.detail || {};
      if (!name || !(name in draft)) return;
      e.stopPropagation();
      draft = { ...draft, [name]: value };
      paintStatus();
      (_a = opts.onChange) == null ? void 0 : _a.call(opts, draft, name, value);
      emit(el, "mmc:settings-change", { key: name, value, state: { ...draft }, dirty: isDirty() });
    };
    const api = {
      el,
      get: () => ({ ...draft }),
      isDirty,
      set(patch, o = {}) {
        draft = { ...draft, ...patch };
        if (o.apply) {
          applied = { ...draft };
          syncSideEffects(applied);
        }
        writeControls(draft);
        paintStatus();
      },
      reset() {
        draft = { ...defaults };
        writeControls(draft);
        paintStatus();
        emit(el, "mmc:settings-change", { key: "*", value: null, state: { ...draft }, dirty: isDirty() });
      },
      apply() {
        var _a;
        applied = { ...draft };
        syncSideEffects(applied);
        paintStatus();
        (_a = opts.onApply) == null ? void 0 : _a.call(opts, { ...applied });
        emit(el, "mmc:settings-apply", { state: { ...applied } });
      },
      open() {
        var _a;
        draft = { ...applied };
        writeControls(draft);
        paintStatus();
        const host = el.closest(".mmc-scrim") || el;
        host.hidden = false;
        (_a = el.querySelector('[role="tab"][aria-selected="true"]')) == null ? void 0 : _a.focus();
      },
      close() {
        var _a;
        draft = { ...applied };
        writeControls(draft);
        paintStatus();
        const host = el.closest(".mmc-scrim");
        if (host && !el.hasAttribute("data-static")) host.hidden = true;
        (_a = opts.onClose) == null ? void 0 : _a.call(opts, { ...applied });
        emit(el, "mmc:settings-close", { state: { ...applied } });
      },
      destroy() {
        el.removeEventListener("mmc:change", onChange);
        el.removeEventListener("click", onClick);
        el.removeEventListener("keydown", onKey);
      }
    };
    const onClick = (e) => {
      const btn = e.target.closest("[data-action]");
      if (!btn || !el.contains(btn)) return;
      const a = btn.getAttribute("data-action");
      if (a === "apply") api.apply();
      else if (a === "reset") api.reset();
      else if (a === "close") api.close();
    };
    const onKey = (e) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        api.close();
      }
    };
    el.addEventListener("mmc:change", onChange);
    el.addEventListener("click", onClick);
    el.addEventListener("keydown", onKey);
    initUI(el);
    writeControls(draft);
    paintStatus();
    el.mmcSettings = api;
    return api;
  }
  function toast(message, o = {}) {
    var _a;
    const tone = o.tone || "info";
    const icon = o.icon || { info: "info", success: "check", warning: "warning", danger: "close" }[tone];
    let stack = o.container || document.querySelector(".mmc-toast-stack");
    if (!stack) {
      stack = document.createElement("div");
      stack.className = "mmc-toast-stack mmc-ui";
      stack.setAttribute("aria-live", "polite");
      document.body.appendChild(stack);
    }
    const t = document.createElement("div");
    t.className = `mmc-toast mmc-toast--${tone}`;
    t.setAttribute("role", tone === "danger" ? "alert" : "status");
    t.innerHTML = `<span class="mmc-toast__icon">${iconSVG(icon)}</span><span class="mmc-toast__text"></span><button type="button" class="mmc-icon-btn" aria-label="Dismiss">${iconSVG("close")}</button>`;
    t.querySelector(".mmc-toast__text").textContent = message;
    const remove = () => {
      t.classList.add("is-leaving");
      setTimeout(() => t.remove(), 240);
    };
    t.querySelector("button").addEventListener("click", remove);
    stack.appendChild(t);
    const d = (_a = o.duration) != null ? _a : 3200;
    if (d > 0) setTimeout(remove, d);
    return t;
  }
  function initUI(root = document) {
    renderIcons(root);
    $$(root, ".mmc-item").forEach(bindItem);
    $$(root, ".mmc-seg").forEach(bindSegmented);
    $$(root, ".mmc-toggle").forEach(bindToggle);
    $$(root, "input.mmc-range").forEach(bindRange);
    $$(root, '[role="tablist"]').forEach(bindTabs);
    $$(root, '[data-mmc="choices"]').forEach(bindChoices);
    $$(root, '[data-mmc="tutorial"]').forEach(bindTutorial);
    $$(root, '[data-mmc="ring"]').forEach((el) => {
      if (!el.querySelector("svg")) renderRing(el);
    });
    $$(root, '[data-mmc="stars"]').forEach((el) => {
      if (!el.children.length) setStars(el, Number(el.getAttribute("data-value")) || 0);
    });
    $$(root, ".mmc-progress[data-value]").forEach((el) => setProgress(el, Number(el.getAttribute("data-value")), Number(el.getAttribute("data-max")) || 100));
    $$(root, '[data-mmc="settings"]').forEach((el) => {
      if (!el.mmcSettings) createSettings(el, { reduceMotionTarget: el.closest(".mmc-ui") });
    });
    $$(root, "[data-action]").forEach((btn) => {
      if (!once(btn)) return;
      btn.addEventListener("click", () => {
        const action = btn.getAttribute("data-action");
        if (action === "dismiss") {
          const box = btn.closest("[data-dismissible]");
          if (box) {
            box.classList.add("is-leaving");
            box.style.transition = "opacity .2s, transform .2s";
            box.style.opacity = "0";
            box.style.transform = "translateY(-8px)";
            setTimeout(() => {
              box.hidden = true;
            }, 220);
          }
        }
        emit(btn, "mmc:action", { action });
      });
    });
  }
  var VERSION = "1.0.0";
  return __toCommonJS(mmc_ui_exports);
})();
