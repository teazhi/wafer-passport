(() => {
  "use strict";

  let CAT = Array.isArray(window.WP_CATALOG) ? window.WP_CATALOG : [];
  let BY = new Map(CAT.map(p => [p.sku, p]));
  let SYNC_STATE = {
    syncMode: "snapshot",
    syncedAt: window.WP_STOCK_AT || null,
    metaPixelId: window.WP_META_PIXEL_ID || null,
  };

  // Authentic real Nestlé Japan individual mini wrapper photos
  const MINI_IMAGES = {
    TS1097: "TS1097-mini.jpg",
    TS831:  "TS831-mini.jpg",
    TS899:  "TS899-mini.jpg",
    TS911:  "TS911-mini.jpg",
    TS1291: "TS1291-mini.jpg",
    TS1178: "TS1178-mini.jpg",
    TS832:  "TS832-mini.jpg",
  };

  const PIECE = 199;        // $1.99 per individual ~2-inch mini piece
  const MIX_N = 15;         // 15+ pieces unlocks Free US shipping (no discounts)
  const MIX_OFF = 0;        // no percentage discount
  const MYSTERY_SKU = "EW-MYSTERY-15";
  const MYSTERY_PIECES = 15;
  const MYSTERY_PRICE = 2985; // $29.85 per 15-Piece Exotic Mystery Bag
  const MYSTERY_MAX = 10;

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const money = c => "$" + (c / 100).toFixed(2);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const store = {
    get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
  };

  let bag = store.get("se.mini.bag", {}); // { [sku]: qty }

  const qty = sku => bag[sku] || 0;
  const per = p => p.pieces || 10;
  const cap = p => p.available * per(p);
  const miniPhoto = p => MINI_IMAGES[p.sku] || p.images[0];

  function canAdd(sku) {
    if (sku === MYSTERY_SKU) return qty(MYSTERY_SKU) < MYSTERY_MAX;
    const p = BY.get(sku);
    return Boolean(p && p.available > 0 && qty(sku) + 1 <= cap(p));
  }

  function clampBagToStock() {
    for (const sku of Object.keys(bag)) {
      if (sku === MYSTERY_SKU) {
        if (bag[sku] > MYSTERY_MAX) bag[sku] = MYSTERY_MAX;
        if (bag[sku] <= 0) delete bag[sku];
        continue;
      }
      const p = BY.get(sku);
      if (!p || p.available <= 0) { delete bag[sku]; continue; }
      if (bag[sku] > cap(p)) bag[sku] = cap(p);
      if (bag[sku] <= 0) delete bag[sku];
    }
    store.set("se.mini.bag", bag);
  }
  clampBagToStock();

  const lines = () => Object.entries(bag)
    .map(([sku, q]) => sku === MYSTERY_SKU
      ? { sku, q, isMystery: true, p: { sku: MYSTERY_SKU, name: "15-Piece Exotic Mystery Bag", wpPieceVariantGid: (window.WP_CONFIG && window.WP_CONFIG.mysteryVariantGid) || "gid://shopify/ProductVariant/68434389598268" } }
      : { sku, q, isMystery: false, p: BY.get(sku) }
    )
    .filter(l => l.p && l.q > 0);
  const pieceCount = () => lines().reduce((a, l) => a + (l.isMystery ? l.q * MYSTERY_PIECES : l.q), 0);
  const subtotal = () => lines().reduce((a, l) => a + (l.isMystery ? l.q * MYSTERY_PRICE : l.q * PIECE), 0);
  const discount = () => { const n = pieceCount(); return n >= MIX_N ? Math.round(n * PIECE * MIX_OFF) : 0; };
  const netTotal = () => Math.max(0, subtotal() - discount());
  const freeShipping = () => pieceCount() >= MIX_N;

  function postage() {
    const n = pieceCount();
    if (n <= 0) return "—";
    if (n >= MIX_N) return "FREE";
    return netTotal() < 1500 ? "$8.49" : "$7.99";
  }

  // Attribution & Meta Pixel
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

  function clarityTag(k, v) {
    if (typeof window.clarity !== "function" || v == null) return;
    const clean = String(v).replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, "[redacted]").slice(0, 250);
    window.clarity("set", k, clean);
  }
  function clarityEvent(name) {
    if (typeof window.clarity === "function") window.clarity("event", name);
  }
  function ga4Event(name, params = {}) {
    if (typeof window.gtag === "function") window.gtag("event", name, params);
  }

  let firstPickSent = false;
  let freeShipSent = false;
  let cartDebounce = null;

  function cartSummaryTags() {
    const ls = lines();
    const count = pieceCount();
    const total = (netTotal() / 100).toFixed(2);
    const items = ls.map(l => `${l.isMystery ? "mystery-15" : (l.p.handle || l.sku)}x${l.q}`).join(",").slice(0, 250);
    return { count, total, items };
  }

  function scheduleCartUpdated() {
    clearTimeout(cartDebounce);
    cartDebounce = setTimeout(() => {
      const s = cartSummaryTags();
      clarityTag("cart_count", String(s.count));
      clarityTag("cart_total", s.total);
      clarityTag("cart_items", s.items || "empty");
      clarityEvent("cart_updated");
    }, 700);
  }

  function checkoutPath() {
    const ls = lines();
    const hasMystery = ls.some(l => l.isMystery);
    const hasSingles = ls.some(l => !l.isMystery);
    if (hasMystery && hasSingles) return "mixed";
    if (hasMystery) return "mystery_bag";
    return pieceCount() >= MIX_N ? "custom_15plus" : "under_15_paid_ship";
  }

  function track(name, sku, n = 1, extra = {}) {
    const p = sku ? BY.get(sku) : null;
    const eventID = extra.eventID || makeEventId("se");
    const data = p ? {
      content_type: "product",
      content_ids: [sku + "-PIECE"],
      content_name: p.name + " (1 mini piece)",
      value: (PIECE * n) / 100,
      currency: "USD",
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

  let toastTimer = null;
  function showToast(msg) {
    const el = $("[data-toast]");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("is-show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("is-show"), 2000);
  }

  function cardHTML(p) {
    const out = p.available <= 0;
    const q = qty(p.sku);
    const badge = out
      ? `<span class="pill-badge pill-badge--out">Sold out</span>`
      : `<span class="pill-badge">~2" mini piece</span>`;
    const collab = !out && p.edition === "Collab"
      ? `<span class="pill-badge pill-badge--collab">Limited</span>`
      : "";

    let action = `<div class="soldout-pill">Sold out</div>`;
    if (!out) {
      action = q > 0
        ? `<div class="stepper" aria-label="${esc(p.name)} quantity">
            <button type="button" data-dec="${esc(p.sku)}" aria-label="Remove one">−</button>
            <span>${q} in bag</span>
            <button type="button" data-add="${esc(p.sku)}" aria-label="Add one more" ${canAdd(p.sku) ? "" : "disabled"}>+</button>
          </div>`
        : `<button type="button" class="btn btn--add" data-add="${esc(p.sku)}">
            + Add 1 Piece · $1.99
          </button>`;
    }

    return `
      <article class="card${out ? " card--out" : ""}">
        <button type="button" class="card__media" data-qv="${esc(p.sku)}" aria-label="View ${esc(p.name)} mini piece">
          ${badge}${collab}
          <img src="${miniPhoto(p)}" alt="${esc(p.name)} individual mini piece" loading="lazy">
        </button>
        <div class="card__body">
          <div class="card__head">
            <h3 class="card__title">${esc(p.name)}</h3>
            <span class="card__price">$1.99</span>
          </div>
          <div class="card__meta">1 sealed ~2" mini bar · ${esc(p.country || "Japan")}</div>
          <p class="card__blurb">${esc(p.blurb)}</p>
          <div class="card__action">${action}</div>
        </div>
      </article>
    `;
  }

  function renderProducts() {
    const inStock = CAT.filter(p => p.available > 0);
    const soldOut = CAT.filter(p => p.available <= 0);

    $$("[data-instock-count]").forEach(n => n.textContent = inStock.length);
    const sc = $("[data-soldout-count]");
    if (sc) sc.textContent = soldOut.length;

    const grid = $("[data-product-grid]");
    if (grid) grid.innerHTML = inStock.map(cardHTML).join("");

    const sgrid = $("[data-soldout-grid]");
    if (sgrid) sgrid.innerHTML = soldOut.map(cardHTML).join("");

    const wrap = $("[data-soldout-wrap]");
    if (wrap) wrap.hidden = soldOut.length === 0;

    // 25-piece banner
    const n = pieceCount();
    const full = n >= MIX_N;
    const banner = $("[data-mix-banner]");
    if (banner) banner.classList.toggle("is-full", full);
    const badge = $("[data-mix-badge]");
    if (badge) {
      badge.classList.toggle("is-full", full);
      badge.textContent = full
        ? `${n} pieces · FREE US SHIPPING UNLOCKED`
        : `${n} of ${MIX_N} pieces in bag`;
    }
    const bar = $("[data-mix-bar]");
    if (bar) bar.style.width = Math.min(100, (n / MIX_N) * 100) + "%";
    const status = $("[data-mix-status]");
    if (status) {
      status.innerHTML = n === 0
        ? "Pick any flavors below. Reach <strong>15 pieces</strong> ($29.85) to unlock <strong>FREE US Shipping</strong>."
        : full
          ? `<strong>${n} pieces in your bag</strong> — <strong>FREE US Shipping</strong> is unlocked!`
          : `Add <strong>${MIX_N - n} more ${MIX_N - n === 1 ? "piece" : "pieces"}</strong> below to unlock <strong>FREE US Shipping</strong>.`;
    }
    const clearBtn = $("[data-clear-mix]");
    if (clearBtn) clearBtn.hidden = n === 0;
  }

  function renderBagAndDock() {
    const ls = lines();
    const n = pieceCount();
    const sub = subtotal();
    const off = discount();
    const net = netTotal();
    const unlocked = freeShipping();

    $$("[data-bag-count]").forEach(el => el.textContent = n);
    $$("[data-nav-total]").forEach(el => el.textContent = money(net));

    // Sticky bottom dock
    const dock = $("[data-dock]");
    if (dock) {
      dock.hidden = n === 0;
      const dc = $("[data-dock-count]");
      if (dc) dc.textContent = `${n} ${n === 1 ? "piece" : "pieces"} · ${money(net)}`;
      const ds = $("[data-dock-ship]");
      if (ds) {
        ds.classList.toggle("is-free", unlocked);
        ds.textContent = unlocked
          ? "FREE US shipping unlocked!"
          : `Add ${MIX_N - n} more ${MIX_N - n === 1 ? "piece" : "pieces"} for FREE US shipping`;
      }
      const cta = $("[data-dock-cta]");
      if (cta) cta.textContent = `Checkout · ${money(net)}`;
    }

    // Drawer meter
    const ml = $("[data-meter-label]");
    const mf = $("[data-meter-fill]");
    if (ml && mf) {
      ml.textContent = unlocked
        ? "FREE US shipping unlocked!"
        : `Add ${MIX_N - n} more ${MIX_N - n === 1 ? "piece" : "pieces"} for FREE US shipping`;
      mf.style.width = Math.min(100, (n / MIX_N) * 100) + "%";
    }

    // Drawer lines
    const ul = $("[data-bag-lines]");
    const empty = $("[data-bag-empty]");
    if (ul && empty) {
      empty.hidden = ls.length > 0;
      ul.hidden = ls.length === 0;
      ul.innerHTML = ls.map(l => l.isMystery ? `
        <li class="bag-line bag-line--mystery">
          <div class="bag-line__mystery-icon" aria-hidden="true" style="width:52px;height:52px;border-radius:10px;background:linear-gradient(135deg,#c9342a,#8c1d18);color:#fff;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:20px;letter-spacing:-0.02em;flex-shrink:0;">?</div>
          <div>
            <div class="bag-line__name">15-Piece Exotic Mystery Bag</div>
            <div class="bag-line__kind">15 assorted ~2" mini pieces · Surprise mix · $29.85</div>
          </div>
          <div class="bag-line__ctrl">
            <button type="button" data-dec="${MYSTERY_SKU}" aria-label="Decrease">−</button>
            <span>${l.q}</span>
            <button type="button" data-add="${MYSTERY_SKU}" aria-label="Increase" ${canAdd(MYSTERY_SKU) ? "" : "disabled"}>+</button>
          </div>
        </li>
      ` : `
        <li class="bag-line">
          <img src="${miniPhoto(l.p)}" alt="${esc(l.p.name)}">
          <div>
            <div class="bag-line__name">${esc(l.p.name)}</div>
            <div class="bag-line__kind">~2" mini piece · $1.99 each</div>
          </div>
          <div class="bag-line__ctrl">
            <button type="button" data-dec="${esc(l.sku)}" aria-label="Decrease">−</button>
            <span>${l.q}</span>
            <button type="button" data-add="${esc(l.sku)}" aria-label="Increase" ${canAdd(l.sku) ? "" : "disabled"}>+</button>
          </div>
        </li>
      `).join("");
    }

    $("[data-subtotal]").textContent = money(sub);
    $("[data-discount-row]").hidden = off <= 0;
    $("[data-discount]").textContent = "−" + money(off);
    $("[data-postage]").textContent = postage();

    const coBtn = $("[data-checkout]");
    if (coBtn) {
      coBtn.disabled = n === 0 || Boolean(coBtn.dataset.busy);
      const label = $("[data-checkout-label]");
      if (label && !coBtn.dataset.busy) {
        label.textContent = n > 0 ? `Proceed to Shopify Checkout · ${money(net)}` : "Proceed to Shopify Checkout";
      }
    }
  }

  function refreshAll() {
    store.set("se.mini.bag", bag);
    renderProducts();
    renderBagAndDock();
  }

  function addPiece(sku) {
    if (sku === MYSTERY_SKU) { addMysteryBox(); return; }
    if (!canAdd(sku)) { showToast("Max available stock in bag"); return; }
    const prevCount = pieceCount();
    bag[sku] = (bag[sku] || 0) + 1;
    const p = BY.get(sku);
    const newCount = pieceCount();
    const totalStr = (netTotal() / 100).toFixed(2);
    track("AddToCart", sku, 1);
    clarityTag("flavor_handle", p ? (p.handle || sku) : sku);
    clarityTag("piece_count", String(newCount));
    clarityTag("cart_total", totalStr);
    if (!firstPickSent) {
      firstPickSent = true;
      clarityEvent("first_pick");
    }
    clarityEvent("pick_add");
    if (prevCount < MIX_N && newCount >= MIX_N && !freeShipSent) {
      freeShipSent = true;
      clarityEvent("free_shipping_unlocked");
    }
    scheduleCartUpdated();
    ga4Event("add_to_cart", {
      currency: "USD",
      value: PIECE / 100,
      items: [{ item_id: sku + "-PIECE", item_name: p ? p.name + " (1 mini piece)" : sku, price: PIECE / 100, quantity: 1 }],
    });
    refreshAll();
    if (p) showToast(`Added ${p.name} (1 mini piece)`);
  }

  function decPiece(sku) {
    if (!bag[sku]) return;
    const p = sku === MYSTERY_SKU ? null : BY.get(sku);
    if (--bag[sku] <= 0) delete bag[sku];
    if (pieceCount() < MIX_N) freeShipSent = false;
    clarityTag("flavor_handle", sku === MYSTERY_SKU ? "ew-mystery-15" : (p ? (p.handle || sku) : sku));
    clarityTag("piece_count", String(pieceCount()));
    clarityTag("cart_total", (netTotal() / 100).toFixed(2));
    clarityEvent("pick_remove");
    scheduleCartUpdated();
    ga4Event("remove_from_cart", {
      currency: "USD",
      value: (sku === MYSTERY_SKU ? MYSTERY_PRICE : PIECE) / 100,
      items: [{ item_id: sku === MYSTERY_SKU ? MYSTERY_SKU : sku + "-PIECE", item_name: sku === MYSTERY_SKU ? "15-Piece Exotic Mystery Bag" : (p ? p.name + " (1 mini piece)" : sku), price: (sku === MYSTERY_SKU ? MYSTERY_PRICE : PIECE) / 100, quantity: 1 }],
    });
    refreshAll();
  }

  function addMysteryBox() {
    if (!canAdd(MYSTERY_SKU)) { showToast("Max Mystery Bags in bag"); return; }
    const prevCount = pieceCount();
    bag[MYSTERY_SKU] = (bag[MYSTERY_SKU] || 0) + 1;
    const newCount = pieceCount();
    track("AddToCart", null, MYSTERY_PIECES, {
      content_ids: [MYSTERY_SKU],
      value: MYSTERY_PRICE / 100,
      num_items: MYSTERY_PIECES,
    });
    clarityTag("flavor_handle", "ew-mystery-15");
    clarityTag("piece_count", String(newCount));
    clarityTag("cart_total", (netTotal() / 100).toFixed(2));
    clarityEvent("mystery_bag_add");
    if (prevCount < MIX_N && newCount >= MIX_N && !freeShipSent) {
      freeShipSent = true;
      clarityEvent("free_shipping_unlocked");
    }
    scheduleCartUpdated();
    ga4Event("add_to_cart", {
      currency: "USD",
      value: MYSTERY_PRICE / 100,
      items: [{ item_id: MYSTERY_SKU, item_name: "15-Piece Exotic Mystery Bag", price: MYSTERY_PRICE / 100, quantity: 1 }],
    });
    refreshAll();
    showToast("15-Piece Mystery Bag added — FREE US Shipping unlocked!");
  }

  function openBag() {
    const el = $("#bag");
    if (!el) return;
    el.hidden = false;
    $$("[data-open-bag]").forEach(b => b.setAttribute("aria-expanded", "true"));
    $(".bag__panel", el)?.focus();
  }
  function closeBag() {
    const el = $("#bag");
    if (!el) return;
    el.hidden = true;
    $$("[data-open-bag]").forEach(b => b.setAttribute("aria-expanded", "false"));
  }

  function openQuickView(sku) {
    const p = BY.get(sku);
    if (!p) return;
    track("ViewContent", sku, 1);
    ga4Event("view_item", {
      currency: "USD",
      value: PIECE / 100,
      items: [{ item_id: sku + "-PIECE", item_name: p.name + " (1 mini piece)", price: PIECE / 100, quantity: 1 }],
    });
    const out = p.available <= 0;
    const body = $("[data-modal-body]");
    body.innerHTML = `
      <div class="qv__img">
        <img src="${miniPhoto(p)}" alt="${esc(p.name)} 2-inch single piece">
        <span>Actual ~2-inch (5 cm) individually wrapped mini bar · $1.99 each</span>
      </div>
      <h2 class="qv__title" id="qv-title">${esc(p.name)}</h2>
      <p class="qv__blurb">${esc(p.blurb)}</p>
      ${out ? `<div class="soldout-pill">Currently sold out</div>` : `
        <button type="button" class="btn btn--add btn--lg" data-add="${esc(p.sku)}">+ Add 1 Mini Piece · $1.99</button>
      `}
    `;
    $("#quickview").hidden = false;
    $(".modal__panel")?.focus();
  }
  function closeQuickView() {
    const m = $("#quickview");
    if (m) m.hidden = true;
  }

  async function startCheckout(triggerBtn) {
    const ls = lines();
    if (!ls.length) return;
    const coBtn = $("[data-checkout]");
    const dockBtn = $("[data-quick-checkout]");
    const alertBox = $("[data-checkout-alert]");
    if (alertBox) { alertBox.hidden = true; alertBox.textContent = ""; }

    const eventId = track("InitiateCheckout", null, pieceCount(), {
      content_ids: ls.map(l => l.isMystery ? MYSTERY_SKU : l.sku + "-PIECE"),
      value: netTotal() / 100,
      num_items: pieceCount(),
    });
    const cs = cartSummaryTags();
    const path = checkoutPath();
    clarityTag("checkout_path", path);
    clarityTag("cart_count", String(cs.count));
    clarityTag("cart_total", cs.total);
    clarityTag("cart_items", cs.items || "empty");
    clarityEvent("checkout_click");
    ga4Event("begin_checkout", {
      currency: "USD",
      value: netTotal() / 100,
      items: ls.map(l => ({
        item_id: l.isMystery ? MYSTERY_SKU : l.sku + "-PIECE",
        item_name: l.isMystery ? "15-Piece Exotic Mystery Bag" : `${l.p.name} (1 mini piece)`,
        price: (l.isMystery ? MYSTERY_PRICE : PIECE) / 100,
        quantity: l.q,
      })),
    });

    if (coBtn) coBtn.dataset.busy = "1";
    if (triggerBtn) triggerBtn.disabled = true;
    const dockCta = $("[data-dock-cta]");
    const coLabel = $("[data-checkout-label]");
    if (dockCta) dockCta.textContent = "Opening Checkout…";
    if (coLabel) coLabel.textContent = "Opening Shopify Checkout…";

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
      if (cfg.storefrontToken && cfg.shopDomain) {
        const missing = [];
        const sfLines = [];
        for (const l of ls) {
          if (!l.p.wpPieceVariantGid) missing.push(l.p.name);
          else sfLines.push({ merchandiseId: l.p.wpPieceVariantGid, quantity: l.q });
        }

        if (missing.length > 0) {
          openBag();
          if (alertBox) {
            alertBox.textContent = "Single-piece checkout activates as soon as loose-piece SKUs finish warehouse English labeling & best-by logging in Shopify.";
            alertBox.hidden = false;
          }
          return;
        }

        const attrs = [
          { key: "source", value: "exotic-wafers" },
          { key: "brand", value: "exotic-wafers" },
          ...(attribution.fbp ? [{ key: "wp_fbp", value: attribution.fbp }] : []),
          ...(attribution.fbc ? [{ key: "wp_fbc", value: attribution.fbc }] : []),
          ...(attribution.eventId ? [{ key: "wp_event_id", value: attribution.eventId }] : []),
          ...(attribution.utmSource ? [{ key: "utm_source", value: attribution.utmSource }] : []),
          ...(attribution.utmMedium ? [{ key: "utm_medium", value: attribution.utmMedium }] : []),
          ...(attribution.utmCampaign ? [{ key: "utm_campaign", value: attribution.utmCampaign }] : []),
          ...(attribution.utmContent ? [{ key: "utm_content", value: attribution.utmContent }] : []),
        ];
        const sfRes = await fetch(`https://${cfg.shopDomain}/api/${cfg.apiVersion || "2025-10"}/graphql.json`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Shopify-Storefront-Access-Token": cfg.storefrontToken,
          },
          body: JSON.stringify({
            query: `mutation CartCreate($input: CartInput!) { cartCreate(input: $input) { cart { id checkoutUrl } userErrors { message } } }`,
            variables: { input: { lines: sfLines, attributes: attrs } },
          }),
        });
        const sfData = await sfRes.json();
        const url = sfData?.data?.cartCreate?.cart?.checkoutUrl;
        if (url) {
          await new Promise(r => setTimeout(r, 120));
          location.href = url;
          return;
        }
      }

      openBag();
      if (alertBox) {
        alertBox.textContent = "Could not open Shopify checkout right now. Please try again.";
        alertBox.hidden = false;
      }
    } catch {
      openBag();
      if (alertBox) {
        alertBox.textContent = "Network hiccup opening Shopify checkout. Please try again.";
        alertBox.hidden = false;
      }
    } finally {
      if (coBtn) delete coBtn.dataset.busy;
      if (dockBtn) dockBtn.disabled = false;
      renderBagAndDock();
    }
  }

  document.addEventListener("click", e => {
    const addBtn = e.target.closest("[data-add]");
    if (addBtn) { addPiece(addBtn.dataset.add); return; }

    const decBtn = e.target.closest("[data-dec]");
    if (decBtn) { decPiece(decBtn.dataset.dec); return; }

    if (e.target.closest("[data-add-mystery]")) { addMysteryBox(); return; }

    if (e.target.closest("[data-clear-mix]")) {
      bag = {};
      refreshAll();
      return;
    }

    const qv = e.target.closest("[data-qv]");
    if (qv) { openQuickView(qv.dataset.qv); return; }

    if (e.target.closest("[data-open-bag]")) { openBag(); return; }
    if (e.target.closest("[data-close-bag]")) { closeBag(); return; }
    if (e.target.closest("[data-close-modal]")) { closeQuickView(); return; }

    const quickCo = e.target.closest("[data-quick-checkout]");
    if (quickCo) { startCheckout(quickCo); return; }

    const co = e.target.closest("[data-checkout]");
    if (co) { startCheckout(co); return; }
  });

  document.addEventListener("keydown", e => {
    if (e.key === "Escape") { closeBag(); closeQuickView(); }
  });

  function syncTimestamps() {
    const at = SYNC_STATE.syncedAt ? new Date(SYNC_STATE.syncedAt) : null;
    $$("[data-stock-at]").forEach(n => {
      if (!at || isNaN(at)) return;
      n.dateTime = SYNC_STATE.syncedAt;
      n.textContent = at.toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
    });
    const label = SYNC_STATE.syncMode === "live-shopify-g17" ? "Live Shopify G17 sync" : "Inventory snapshot";
    $$("[data-sync-label]").forEach(n => n.textContent = label);
  }

  syncTimestamps();
  renderProducts();
  renderBagAndDock();
  if (SYNC_STATE.metaPixelId) initMetaPixel(SYNC_STATE.metaPixelId);
})();
