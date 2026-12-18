(() => {
  "use strict";
  let CAT = Array.isArray(window.WP_CATALOG) ? window.WP_CATALOG : [];
  let BY = new Map(CAT.map(p => [p.sku, p]));
  let SYNC_STATE = {
    syncMode: "snapshot",
    syncedAt: window.WP_STOCK_AT || null,
    checkoutReady: false,
    metaPixelId: window.WP_META_PIXEL_ID || null,
  };

  const PACK = 999, PIECE = 199;
  const MIX_N = 15, MIX_OFF = 0.15;
  const FREE_AT = 4900;

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const money = c => "$" + (c / 100).toFixed(2);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const img = (url, w) => url + (url.includes("?") ? "&" : "?") + "width=" + w;
  const store = {
    get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
  };

  let bag = store.get("wp.bag", {});
  let tried = new Set(store.get("wp.tried", []));
  let family = "all", inStockOnly = false;

  const qty = (sku, kind) => bag[sku + "|" + kind] || 0;
  const per = p => p.pieces || 0;
  const cap = p => per(p) ? p.available * per(p) : p.available;
  const used = p => per(p) ? qty(p.sku, "pack") * per(p) + qty(p.sku, "piece") : qty(p.sku, "pack");
  const sellsPieces = p => per(p) > 0;

  function canAdd(sku, kind) {
    const p = BY.get(sku);
    if (!p || p.available <= 0) return false;
    if (kind === "piece") return sellsPieces(p) && used(p) + 1 <= cap(p);
    return used(p) + (per(p) || 1) <= cap(p);
  }

  for (const key of Object.keys(bag)) {
    const [sku, kind] = key.split("|");
    const p = BY.get(sku);
    if (!p || p.available <= 0 || (kind === "piece" && !sellsPieces(p))) delete bag[key];
  }
  for (const p of CAT) {
    while (used(p) > cap(p)) {
      const k = qty(p.sku, "piece") > 0 ? p.sku + "|piece" : p.sku + "|pack";
      if (!bag[k]) break;
      if (--bag[k] <= 0) delete bag[k];
    }
  }

  const familyLabel = {
    tea: "Matcha & Tea",
    fruit: "Fruit & Berry",
    dessert: "Dessert",
    classic: "Classic"
  };

  const checkSVG = `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 8.5l3.2 3.2L13 5"/></svg>`;
  const stampSVG = `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="8" cy="8" r="5.8"/><path d="M5.5 8h5"/></svg>`;

  const lines = () => Object.entries(bag).filter(([, q]) => q > 0).map(([key, q]) => {
    const [sku, kind] = key.split("|");
    return { key, sku, kind, q, p: BY.get(sku), each: kind === "pack" ? PACK : PIECE };
  });
  const pieceCount = () => lines().filter(l => l.kind === "piece").reduce((a, l) => a + l.q, 0);
  const subtotal = () => lines().reduce((s, l) => s + l.each * l.q, 0);
  const discount = () => { const n = pieceCount(); return n >= MIX_N ? Math.round(n * PIECE * MIX_OFF) : 0; };
  const totalCount = () => lines().reduce((a, l) => a + l.q, 0);

  function postage(total) {
    if (total <= 0) return "—";
    if (total >= FREE_AT) return "Free";
    if (total < 1500) return "$8.49";
    return "$7.99 – $11.99";
  }

  const getCookie = name => {
    const m = document.cookie.match(new RegExp("(?:^|; )" + name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "=([^;]*)"));
    return m ? decodeURIComponent(m[1]) : "";
  };
  const makeEventId = prefix => `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;

  function captureUtms() {
    const sp = new URLSearchParams(location.search);
    const saved = store.get("wp.utm", {});
    for (const k of ["utm_source", "utm_medium", "utm_campaign", "utm_content"]) {
      if (sp.get(k)) saved[k] = sp.get(k);
    }
    store.set("wp.utm", saved);
    return saved;
  }
  const UTMS = captureUtms();

  function initMetaPixel(pixelId) {
    if (!pixelId || window.__wpPixelInit) return;
    window.__wpPixelInit = true;
    !(function(f, b, e, v, n, t, s) {
      if (f.fbq) return;
      n = f.fbq = function() { n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments); };
      if (!f._fbq) f._fbq = n;
      n.push = n; n.loaded = true; n.version = "2.0"; n.queue = [];
      t = b.createElement(e); t.async = true; t.src = v;
      s = b.getElementsByTagName(e)[0]; s.parentNode.insertBefore(t, s);
    })(window, document, "script", "https://connect.facebook.net/en_US/fbevents.js");
    window.fbq("init", pixelId);
    window.fbq("track", "PageView");
  }

  function track(name, sku, kind, n = 1, extra = {}) {
    const p = sku ? BY.get(sku) : null;
    const eventID = extra.eventID || makeEventId("wp");
    const data = p ? {
      content_type: "product",
      content_ids: [kind === "piece" ? sku + "-PIECE" : sku],
      content_name: p.name + (kind === "piece" ? " (1 piece)" : " (pack)"),
      value: (kind === "piece" ? PIECE : PACK) * n / 100,
      currency: "USD"
    } : {
      content_type: "product",
      content_ids: extra.content_ids || [],
      value: extra.value ?? 0,
      currency: "USD",
      num_items: extra.num_items ?? 0,
    };
    (window.dataLayer = window.dataLayer || []).push({ event: name, eventID, ...data });
    if (typeof window.fbq === "function") window.fbq("track", name, data, { eventID });
    return eventID;
  }

  function renderHero() {
    const order = ["TS899", "TS911", "TS831", "TS1097"];
    const picks = order.map(s => BY.get(s)).filter(p => p && p.available > 0);
    const inStock = CAT.filter(p => p.available > 0);
    const heroItems = picks.length >= 4 ? picks : inStock.slice(0, 4);

    $("[data-hero-showcase]").innerHTML = heroItems.map(p => `
      <article class="spot" style="--c:${p.ink}">
        <button type="button" class="spot__img" data-loupe-open="${esc(p.sku)}" aria-label="View ${esc(p.name)} details">
          <img src="${img(p.images[0], 360)}" alt="${esc(p.alt)}" width="240" height="240" loading="eager">
        </button>
        <div class="spot__head">
          <strong class="spot__name">${esc(p.name)}</strong>
          <span class="spot__jp" lang="ja">${esc(p.jp)}</span>
        </div>
        <div class="spot__actions">
          ${sellsPieces(p) ? `<button type="button" class="mini-buy" data-add="${esc(p.sku)}" data-kind="piece">+ 1 pc $1.99</button>` : ""}
          <button type="button" class="mini-buy mini-buy--pack" data-add="${esc(p.sku)}" data-kind="pack">+ Pack $9.99</button>
        </div>
      </article>
    `).join("");

    $$("[data-instock-count]").forEach(n => n.textContent = inStock.length);
  }

  function renderPicker() {
    const inStock = CAT.filter(p => p.available > 0 && sellsPieces(p));
    $("[data-mix-picker]").innerHTML = inStock.map(p => {
      const q = qty(p.sku, "piece");
      return `
        <div class="pick-row" style="--c:${p.ink}">
          <button type="button" class="pick-row__thumb" data-loupe-open="${esc(p.sku)}" aria-label="Inspect ${esc(p.name)}">
            <img src="${img(p.images[0], 180)}" alt="${esc(p.name)}" width="80" height="80">
          </button>
          <div>
            <div class="pick-row__title">
              <strong>${esc(p.name)}</strong>
              <span class="pick-row__jp" lang="ja">${esc(p.jp)}</span>
            </div>
            <p class="pick-row__note">${esc(p.blurb)}</p>
          </div>
          <div class="stepper" aria-label="${esc(p.name)} single pieces">
            <button type="button" data-dec="${esc(p.sku)}|piece" aria-label="Remove one ${esc(p.name)} piece" ${q > 0 ? "" : "disabled"}>−</button>
            <span aria-live="polite">${q}</span>
            <button type="button" data-add="${esc(p.sku)}" data-kind="piece" aria-label="Add one ${esc(p.name)} piece, $1.99" ${canAdd(p.sku, "piece") ? "" : "disabled"}>+</button>
          </div>
        </div>
      `;
    }).join("");
  }

  function renderMixTray() {
    const picked = [];
    lines().filter(l => l.kind === "piece").forEach(l => {
      for (let i = 0; i < l.q; i++) picked.push(l);
    });
    const n = picked.length;
    const full = n >= MIX_N;

    $("[data-mixrow]").innerHTML = Array.from({ length: MIX_N }, (_, i) => {
      const l = picked[i];
      if (!l) return `<li class="tray-slot">${i + 1}</li>`;
      return `<li class="tray-slot is-filled" style="--c:${l.p.ink}">
        <button type="button" data-dec="${esc(l.key)}" aria-label="Remove one ${esc(l.p.name)} piece" title="Remove ${esc(l.p.name)}">
          <img src="${img(l.p.images[0], 120)}" alt="${esc(l.p.name)}">
          <span class="tray-slot__x" aria-hidden="true">×</span>
        </button>
      </li>`;
    }).join("");

    const board = $("[data-mix-board]");
    board.classList.toggle("is-full", full);
    $("[data-clear-mix]").hidden = n === 0;
    $("[data-mix-badge]").textContent = full ? "15% Off Unlocked" : `${n} / ${MIX_N}`;
    $("[data-mix-bar]").style.width = Math.min(100, (n / MIX_N) * 100) + "%";

    $("[data-mix-status]").textContent = n === 0
      ? "Tap + on any flavor to fill your 15-compartment tray."
      : full
        ? `${n} single pieces in your box. Every piece gets 15% off.`
        : `${MIX_N - n} more ${MIX_N - n === 1 ? "piece" : "pieces"} to unlock 15% off all single pieces.`;

    const gross = n * PIECE;
    const off = full ? Math.round(gross * MIX_OFF) : 0;
    $("[data-mix-math]").innerHTML = n === 0
      ? `<span>15-piece box</span><div><s>$29.85</s> <strong>$25.37</strong></div>`
      : full
        ? `<span>${n} single pieces (15% off)</span><div><s>${money(gross)}</s> <strong>${money(gross - off)}</strong></div>`
        : `<span>${n} ${n === 1 ? "piece" : "pieces"} selected</span><div><strong>${money(gross)}</strong></div>`;
  }

  function buyButtonsHTML(p) {
    if (p.available <= 0) return `<div class="soldout-bar">Sold out right now</div>`;
    return `<div class="card__buy">
      <button type="button" class="buy-btn buy-btn--pack" data-add="${esc(p.sku)}" data-kind="pack" aria-label="Add full pack of ${esc(p.name)}, $9.99">
        <span>Full pack</span><strong>$9.99</strong>
      </button>
      ${sellsPieces(p) ? `<button type="button" class="buy-btn buy-btn--piece" data-add="${esc(p.sku)}" data-kind="piece" aria-label="Add 1 piece of ${esc(p.name)}, $1.99">
        <span>1 piece</span><strong>$1.99</strong>
      </button>` : ""}
    </div>`;
  }

  function cardHTML(p) {
    const out = p.available <= 0;
    const isTried = tried.has(p.sku);
    const sub = [
      p.jp,
      per(p) ? `${per(p)} pcs / pack` : null,
      p.edition !== "Regular" ? p.edition : null
    ].filter(Boolean).join(" · ");

    const badge = out
      ? `<span class="stock-badge stock-badge--out">Sold out</span>`
      : p.available < 10
        ? `<span class="stock-badge stock-badge--low">Only ${p.available} packs left</span>`
        : "";

    return `<li class="card${out ? " is-out" : ""}" style="--c:${p.ink}">
      <div class="card__top">
        <span class="flavor-tag"><span class="flavor-tag__dot" aria-hidden="true"></span>${esc(familyLabel[p.family] || "Japan")}</span>
        <button type="button" class="stamp-toggle" data-tried="${esc(p.sku)}" aria-pressed="${isTried}">
          ${isTried ? checkSVG : stampSVG}
          <span>${isTried ? "Stamped" : "Tried it"}</span>
        </button>
      </div>
      <button type="button" class="card__stage" data-loupe-open="${esc(p.sku)}" aria-label="See details for ${esc(p.name)}">
        <img src="${img(p.images[0], 420)}" alt="${esc(p.alt)}" loading="lazy" width="320" height="240">
        ${badge}
      </button>
      <div class="card__body">
        <h3 class="card__title">${esc(p.name)}</h3>
        <p class="card__sub">${esc(sub)}</p>
        <p class="card__blurb">${esc(p.blurb)}</p>
      </div>
      ${buyButtonsHTML(p)}
    </li>`;
  }

  function renderCatalog() {
    const list = CAT.filter(p => (family === "all" || p.family === family) && (!inStockOnly || p.available > 0));
    $("[data-album]").innerHTML = list.map(cardHTML).join("");
    $("[data-album-empty]").hidden = list.length > 0;
    syncButtons();
  }

  function renderPassport() {
    $$("[data-tried-count]").forEach(n => n.textContent = tried.size);
    $("[data-clear-tried]").hidden = tried.size === 0;
    const today = new Date().toLocaleDateString("en-US", { month: "short", day: "numeric" }).toUpperCase();
    const stampedAt = store.get("wp.triedAt", {});

    $("[data-visas]").innerHTML = CAT.map((p, i) => {
      const rot = ((i * 31) % 13) - 6;
      if (!tried.has(p.sku)) {
        return `<li><button type="button" class="stamp-cell" data-tried="${esc(p.sku)}" aria-pressed="false" aria-label="Stamp ${esc(p.name)} as tried">
          <span class="stamp-cell__empty"><span class="stamp-cell__jp-hint" lang="ja">${esc(p.jp)}</span>${esc(p.name)}</span>
        </button></li>`;
      }
      return `<li><button type="button" class="stamp-cell is-stamped" style="--c:${p.ink};--rot:${rot}deg" data-tried="${esc(p.sku)}" aria-pressed="true" aria-label="Remove stamp for ${esc(p.name)}">
        <span class="stamp-seal">
          <span class="stamp-seal__jp" lang="ja">${esc(p.jp.slice(0, 4))}</span>
          <span class="stamp-seal__en">${esc(p.name.length > 13 ? p.name.split(" ")[0] : p.name)}</span>
          <span class="stamp-seal__dt">${esc(stampedAt[p.sku] || today)}</span>
        </span>
      </button></li>`;
    }).join("");
  }

  function renderBag() {
    const ls = lines();
    $("[data-bag-lines]").innerHTML = ls.map(l => {
      const label = l.kind === "pack" ? `Full pack${per(l.p) ? ` (${per(l.p)} pcs)` : ""}` : "Single piece";
      return `<li class="bag-line">
        <img src="${img(l.p.images[0], 140)}" alt="" width="52" height="52">
        <div class="bag-line__info">
          <strong>${esc(l.p.name)}</strong>
          <span>${label} · ${money(l.each)}</span>
        </div>
        <div class="stepper">
          <button type="button" data-dec="${esc(l.key)}" aria-label="Decrease ${esc(l.p.name)}">−</button>
          <span>${l.q}</span>
          <button type="button" data-inc="${esc(l.key)}" aria-label="Increase ${esc(l.p.name)}" ${canAdd(l.sku, l.kind) ? "" : "disabled"}>+</button>
        </div>
        <strong class="bag-line__sum">${money(l.each * l.q)}</strong>
      </li>`;
    }).join("");

    const sub = subtotal(), off = discount(), total = sub - off, n = pieceCount();
    $("[data-bag-empty]").hidden = ls.length > 0;
    $("[data-subtotal]").textContent = money(sub);
    $("[data-discount-row]").hidden = off === 0;
    $("[data-discount]").textContent = "−" + money(off);
    $("[data-postage]").textContent = postage(total);
    $("[data-nav-total]").textContent = money(total);

    const left = FREE_AT - total;
    $("[data-meter-label]").textContent = total <= 0
      ? "Free US shipping on orders $49+"
      : left > 0
        ? `Add ${money(left)} more for free US shipping`
        : "Free US shipping unlocked";
    $("[data-meter-fill]").style.width = Math.min(100, (total / FREE_AT) * 100) + "%";

    $("[data-mix-meter]").hidden = n === 0;
    $("[data-mix-meter-label]").textContent = n >= MIX_N
      ? `${n} single pieces: 15% discount active`
      : `${n} / ${MIX_N} single pieces (${MIX_N - n} more for 15% off)`;
    $("[data-mix-meter-fill]").style.width = Math.min(100, (n / MIX_N) * 100) + "%";

    $$("[data-bag-count]").forEach(el => el.textContent = totalCount());
    const coBtn = $("[data-checkout]");
    if (coBtn) {
      coBtn.disabled = ls.length === 0;
      const lbl = $("[data-checkout-label]");
      if (lbl && !coBtn.dataset.busy) {
        lbl.textContent = ls.length === 0
          ? "Add items to check out"
          : `Checkout · ${money(total)}`;
      }
    }
    const alertBox = $("[data-checkout-alert]");
    if (alertBox && ls.length === 0) alertBox.hidden = true;
    store.set("wp.bag", bag);
  }

  function syncButtons() {
    $$("[data-add]").forEach(b => {
      b.disabled = !canAdd(b.dataset.add, b.dataset.kind);
    });
  }

  function refreshAll() {
    renderPicker();
    renderMixTray();
    renderCatalog();
    renderBag();
    syncButtons();
  }

  function add(sku, kind) {
    if (!canAdd(sku, kind)) return;
    const p = BY.get(sku), key = sku + "|" + kind;
    bag[key] = (bag[key] || 0) + 1;
    track("AddToCart", sku, kind);
    refreshAll();
    const pill = $(".bagpill");
    pill.classList.remove("is-bumped");
    void pill.offsetWidth;
    pill.classList.add("is-bumped");
    toast(kind === "pack" ? `Added ${p.name} pack ($9.99)` : `Added 1 ${p.name} piece ($1.99)`);
  }

  function setQty(key, q) {
    const [sku, kind] = key.split("|");
    const cur = bag[key] || 0;
    if (q > cur && !canAdd(sku, kind)) return;
    if (q <= 0) delete bag[key];
    else bag[key] = q;
    refreshAll();
  }

  function autoFillSampler() {
    const pool = CAT.filter(p => p.available > 0 && sellsPieces(p));
    if (!pool.length) return;
    let need = MIX_N - pieceCount();
    if (need <= 0) need = MIX_N;
    let added = 0, guard = 0;
    while (added < need && guard < 200) {
      const p = pool[guard % pool.length];
      guard++;
      if (canAdd(p.sku, "piece")) {
        const k = p.sku + "|piece";
        bag[k] = (bag[k] || 0) + 1;
        added++;
      }
    }
    if (added > 0) {
      refreshAll();
      toast(`Filled ${added} single pieces across ${pool.length} Japanese flavors (15% off unlocked)`);
    }
  }

  let lastFocus = null;
  function openBag() {
    lastFocus = document.activeElement;
    $("#bag").hidden = false;
    $$("[data-open-bag]").forEach(b => b.setAttribute("aria-expanded", "true"));
    document.body.style.overflow = "hidden";
    $(".bag__panel").focus();
  }
  function closeBag() {
    $("#bag").hidden = true;
    $$("[data-open-bag]").forEach(b => b.setAttribute("aria-expanded", "false"));
    document.body.style.overflow = "";
    if (lastFocus) lastFocus.focus();
  }

  function openLoupe(sku) {
    const p = BY.get(sku);
    if (!p) return;
    const out = p.available <= 0;
    const dlg = $("[data-loupe]");
    dlg.style.setProperty("--c", p.ink);
    $("[data-loupe-body]").innerHTML = `
      <div class="modal__media">
        <img data-loupe-main src="${img(p.images[0], 800)}" alt="${esc(p.alt)}">
        ${p.images.length > 1 ? `<div class="modal__thumbs">${p.images.map((u, i) => `<button type="button" data-thumb="${esc(u)}" aria-label="View photo ${i + 1}" aria-current="${i === 0}"><img src="${img(u, 140)}" alt=""></button>`).join("")}</div>` : ""}
      </div>
      <div class="modal__info">
        <span class="flavor-tag"><span class="flavor-tag__dot" aria-hidden="true"></span>${esc(familyLabel[p.family] || "Japan")} · <span lang="ja">${esc(p.jp)}</span></span>
        <h3 id="loupe-h">${esc(p.name)}</h3>
        <p class="modal__blurb">${esc(p.blurb)}</p>
        <dl class="modal__specs">
          <dt>Origin</dt><dd>Japan</dd>
          ${per(p) ? `<dt>Pack size</dt><dd>${per(p)} mini bars</dd>` : ""}
          ${p.weight ? `<dt>Net weight</dt><dd>${esc(p.weight)}</dd>` : ""}
          ${p.edition !== "Regular" ? `<dt>Release</dt><dd>${esc(p.edition)} edition</dd>` : ""}
          <dt>Availability</dt><dd>${out ? "Sold out" : p.available < 10 ? `Only ${p.available} packs left` : "In stock · Ships from US"}</dd>
        </dl>
        ${buyButtonsHTML(p)}
        <p class="modal__legal">${esc(p.title)}</p>
      </div>
    `;
    syncButtons();
    dlg.showModal();
    track("ViewContent", sku, "pack");
  }

  let tt;
  function toast(msg) {
    const t = $("[data-toast]");
    t.textContent = msg;
    t.classList.add("is-on");
    clearTimeout(tt);
    tt = setTimeout(() => t.classList.remove("is-on"), 2300);
  }

  document.addEventListener("click", e => {
    const t = e.target.closest("button, a, [data-close-bag]");
    if (!t) return;
    if (t.dataset.add) return add(t.dataset.add, t.dataset.kind);
    if (t.dataset.inc) return setQty(t.dataset.inc, (bag[t.dataset.inc] || 0) + 1);
    if (t.dataset.dec) return setQty(t.dataset.dec, (bag[t.dataset.dec] || 0) - 1);
    if (t.hasAttribute("data-autofill-mix")) return autoFillSampler();
    if (t.hasAttribute("data-clear-mix")) {
      for (const k of Object.keys(bag)) if (k.endsWith("|piece")) delete bag[k];
      refreshAll();
      toast("Cleared single pieces from tasting tray");
      return;
    }
    if (t.dataset.tried) {
      const sku = t.dataset.tried;
      const at = store.get("wp.triedAt", {});
      if (tried.has(sku)) { tried.delete(sku); delete at[sku]; }
      else {
        tried.add(sku);
        at[sku] = new Date().toLocaleDateString("en-US", { month: "short", day: "numeric" }).toUpperCase();
      }
      store.set("wp.tried", [...tried]);
      store.set("wp.triedAt", at);
      renderCatalog();
      renderPassport();
      if (tried.has(sku)) toast(`Stamped ${BY.get(sku).name} in your Flavor Passport`);
      return;
    }
    if (t.dataset.loupeOpen) return openLoupe(t.dataset.loupeOpen);
    if (t.dataset.thumb) {
      $("[data-loupe-main]").src = img(t.dataset.thumb, 800);
      $$("[data-thumb]").forEach(b => b.setAttribute("aria-current", b === t));
      return;
    }
    if (t.hasAttribute("data-open-bag")) return openBag();
    if (t.hasAttribute("data-close-bag")) return closeBag();
    if (t.dataset.family) {
      family = t.dataset.family;
      $$("[data-family]").forEach(b => b.setAttribute("aria-checked", b === t));
      return renderCatalog();
    }
    if (t.hasAttribute("data-checkout")) return startCheckout();
    if (t.hasAttribute("data-clear-tried")) {
      tried.clear();
      store.set("wp.tried", []);
      store.set("wp.triedAt", {});
      renderCatalog();
      renderPassport();
    }
  });

  $("[data-instock-only]").addEventListener("change", e => {
    inStockOnly = e.target.checked;
    renderCatalog();
  });

  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && !$("#bag").hidden) closeBag();
  });

  async function startCheckout() {
    const ls = lines();
    if (!ls.length) return;
    const btn = $("[data-checkout]");
    const lbl = $("[data-checkout-label]");
    const alertBox = $("[data-checkout-alert]");
    if (alertBox) { alertBox.hidden = true; alertBox.textContent = ""; }
    btn.disabled = true;
    btn.dataset.busy = "1";
    if (lbl) lbl.textContent = "Syncing live stock & opening Shopify…";

    const total = (subtotal() - discount()) / 100;
    const eventId = track("InitiateCheckout", null, null, 1, {
      content_ids: ls.map(l => l.kind === "piece" ? `${l.sku}-PIECE` : l.sku),
      value: total,
      num_items: totalCount(),
    });

    const cfg = window.WP_CONFIG || {};
    const attribution = {
      fbp: getCookie("_fbp"),
      fbc: getCookie("_fbc"),
      eventId,
      utmSource: UTMS.utm_source || "",
      utmMedium: UTMS.utm_medium || "",
      utmCampaign: UTMS.utm_campaign || "",
      utmContent: UTMS.utm_content || "",
    };

    try {
      // Path 1: Direct browser Shopify Storefront API (used on GitHub Pages / static CDN)
      if (cfg.storefrontToken && cfg.shopDomain) {
        const missing = [];
        const lines = [];
        for (const l of ls) {
          const gid = l.kind === "piece" ? l.p.wpPieceVariantGid : l.p.wpPackVariantGid;
          if (!gid) missing.push(`${l.p.name} (${l.kind})`);
          else lines.push({ merchandiseId: gid, quantity: l.q });
        }
        if (missing.length === 0 && lines.length > 0) {
          const attrs = [
            { key: "source", value: "wafer-passport" },
            ...(attribution.fbp ? [{ key: "wp_fbp", value: attribution.fbp }] : []),
            ...(attribution.fbc ? [{ key: "wp_fbc", value: attribution.fbc }] : []),
            ...(attribution.eventId ? [{ key: "wp_event_id", value: attribution.eventId }] : []),
            ...(attribution.utmSource ? [{ key: "utm_source", value: attribution.utmSource }] : []),
            ...(attribution.utmMedium ? [{ key: "utm_medium", value: attribution.utmMedium }] : []),
            ...(attribution.utmCampaign ? [{ key: "utm_campaign", value: attribution.utmCampaign }] : []),
            ...(attribution.utmContent ? [{ key: "utm_content", value: attribution.utmContent }] : []),
          ];
          const sfRes = await fetch(`https://${cfg.shopDomain}/api/${cfg.apiVersion || "2025-01"}/graphql.json`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "X-Shopify-Storefront-Access-Token": cfg.storefrontToken,
            },
            body: JSON.stringify({
              query: `mutation CartCreate($input: CartInput!) { cartCreate(input: $input) { cart { id checkoutUrl } userErrors { message } } }`,
              variables: { input: { lines, attributes: attrs } },
            }),
          });
          const sfData = await sfRes.json();
          const url = sfData?.data?.cartCreate?.cart?.checkoutUrl;
          if (url) { location.href = url; return; }
        }
      }

      // Path 2: Local/hosted Node API server (/api/checkout)
      const res = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: ls.map(l => ({ sku: l.sku, kind: l.kind, quantity: l.q })),
          attribution,
        }),
      });
      const data = await res.json();
      if (data.ok && data.checkoutUrl) {
        location.href = data.checkoutUrl;
        return;
      }
      if (alertBox) {
        alertBox.textContent = data.error || "Checkout is activating now while Shopify Headless and $9.99/$1.99 listings finish syncing.";
        alertBox.hidden = false;
      }
      if (res.status === 409) await fetchLiveCatalog(true);
    } catch {
      if (alertBox) {
        alertBox.textContent = "Preview mode: checkout activates automatically as soon as Shopify Headless and the $9.99/$1.99 Wafer Passport listings finish syncing.";
        alertBox.hidden = false;
      }
    } finally {
      delete btn.dataset.busy;
      renderBag();
    }
  }

  function updateJsonLd() {
    let el = $("#wp-jsonld");
    if (!el) {
      el = document.createElement("script");
      el.id = "wp-jsonld";
      el.type = "application/ld+json";
      document.head.appendChild(el);
    }
    const inStock = CAT.filter(p => p.available > 0);
    el.textContent = JSON.stringify({
      "@context": "https://schema.org",
      "@type": "ItemList",
      name: "Wafer Passport Japanese Kit Kat Flavors",
      numberOfItems: inStock.length,
      itemListElement: inStock.map((p, i) => ({
        "@type": "ListItem",
        position: i + 1,
        item: {
          "@type": "Product",
          name: `Japanese Kit Kat ${p.name}`,
          sku: p.sku,
          image: p.images[0],
          description: p.blurb,
          brand: { "@type": "Brand", name: "Nestlé Japan" },
          offers: {
            "@type": "Offer",
            priceCurrency: "USD",
            price: "9.99",
            availability: "https://schema.org/InStock",
          },
        },
      })),
    });
  }

  function syncTimestamps() {
    const at = SYNC_STATE.syncedAt ? new Date(SYNC_STATE.syncedAt) : null;
    $$("[data-stock-at]").forEach(n => {
      if (!at || isNaN(at)) return;
      n.dateTime = SYNC_STATE.syncedAt;
      n.textContent = at.toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
    });
    const label = SYNC_STATE.syncMode === "live-shopify-g17" ? "Live Shopify G17 sync" : "Inventory snapshot";
    $$("[data-sync-label]").forEach(n => n.textContent = label);
    $$("[data-total-count]").forEach(n => n.textContent = CAT.length);
  }

  function clampBagToStock() {
    for (const key of Object.keys(bag)) {
      const [sku, kind] = key.split("|");
      const p = BY.get(sku);
      if (!p || p.available <= 0 || (kind === "piece" && !sellsPieces(p))) delete bag[key];
    }
    for (const p of CAT) {
      while (used(p) > cap(p)) {
        const k = qty(p.sku, "piece") > 0 ? p.sku + "|piece" : p.sku + "|pack";
        if (!bag[k]) break;
        if (--bag[k] <= 0) delete bag[k];
      }
    }
  }

  async function fetchLiveCatalog(force = false) {
    if (location.protocol === "file:" || location.hostname.endsWith(".github.io")) return;
    try {
      const res = await fetch(`/api/catalog${force ? "?refresh=1" : ""}`, { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      if (!Array.isArray(data.products) || !data.products.length) return;
      CAT = data.products;
      BY = new Map(CAT.map(p => [p.sku, p]));
      SYNC_STATE = {
        syncMode: data.syncMode,
        syncedAt: data.syncedAt,
        checkoutReady: Boolean(data.checkoutReady),
        metaPixelId: data.metaPixelId || SYNC_STATE.metaPixelId,
      };
      if (SYNC_STATE.metaPixelId) initMetaPixel(SYNC_STATE.metaPixelId);
      clampBagToStock();
      syncTimestamps();
      renderHero();
      refreshAll();
      renderPassport();
      updateJsonLd();
    } catch {}
  }

  syncTimestamps();
  renderHero();
  renderPicker();
  renderMixTray();
  renderCatalog();
  renderPassport();
  renderBag();
  syncButtons();
  updateJsonLd();
  if (SYNC_STATE.metaPixelId) initMetaPixel(SYNC_STATE.metaPixelId);
  fetchLiveCatalog();
  setInterval(() => { if (document.visibilityState === "visible") fetchLiveCatalog(); }, 60_000);
})();
