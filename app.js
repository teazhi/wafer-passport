(() => {
  "use strict";

  let CAT = Array.isArray(window.WP_CATALOG) ? window.WP_CATALOG : [];
  let BY = new Map(CAT.map(p => [p.sku, p]));
  let SYNC_STATE = {
    syncMode: "snapshot",
    syncedAt: window.WP_STOCK_AT || null,
    metaPixelId: window.WP_META_PIXEL_ID || null,
  };

  // Studio photos of individual ~2-inch Japanese mini bars + wrappers
  const PIECE_IMAGES = {
    TS1097: "TS1097-piece.jpg",
    TS831:  "TS831-piece.jpg",
    TS899:  "TS899-piece.jpg",
    TS911:  "TS911-piece.jpg",
    TS1291: "TS1291-piece.jpg",
    TS1178: "TS1178-piece.jpg",
    TS832:  "TS832-piece.jpg",
  };

  const PACK = 999;         // $9.99 per full bag (9-11 mini pieces)
  const FREE_AT = 4900;     // Free US shipping at $49+ (5+ bags)
  const SAMPLER_SKUS = ["TS899", "TS911", "TS831", "TS1097", "TS1291"];

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const money = c => "$" + (c / 100).toFixed(2);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const img = (url, w) => url.startsWith("http") ? url + (url.includes("?") ? "&" : "?") + "width=" + w : url;
  const store = {
    get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
  };

  let bag = store.get("se.bag", {}); // { [sku]: qty }

  const qty = sku => bag[sku] || 0;
  const per = p => p.pieces || 10;
  const bagPhoto = p => img(p.images[0], 480);
  const piecePhoto = p => PIECE_IMAGES[p.sku] || bagPhoto(p);

  function canAdd(sku) {
    const p = BY.get(sku);
    return Boolean(p && p.available > 0 && qty(sku) + 1 <= p.available);
  }

  function clampBagToStock() {
    for (const sku of Object.keys(bag)) {
      const p = BY.get(sku);
      if (!p || p.available <= 0) { delete bag[sku]; continue; }
      if (bag[sku] > p.available) bag[sku] = p.available;
      if (bag[sku] <= 0) delete bag[sku];
    }
    store.set("se.bag", bag);
  }
  clampBagToStock();

  const lines = () => Object.entries(bag)
    .map(([sku, q]) => ({ sku, q, p: BY.get(sku) }))
    .filter(l => l.p && l.q > 0);
  const bagCount = () => lines().reduce((a, l) => a + l.q, 0);
  const subtotal = () => bagCount() * PACK;
  const freeShipping = () => subtotal() >= FREE_AT;

  function postage() {
    const sub = subtotal();
    if (sub <= 0) return "—";
    if (sub >= FREE_AT) return "FREE";
    return sub < 1500 ? "$8.49" : "$7.99 – $11.99";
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

  function track(name, sku, n = 1, extra = {}) {
    const p = sku ? BY.get(sku) : null;
    const eventID = extra.eventID || makeEventId("se");
    const data = p ? {
      content_type: "product",
      content_ids: [sku],
      content_name: p.name + " (Full Bag)",
      value: (PACK * n) / 100,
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
    const hasPieceShot = Boolean(PIECE_IMAGES[p.sku]);

    let badge = "";
    if (out) badge = `<span class="pill-badge pill-badge--out">Sold out</span>`;
    else if (p.available < 10) badge = `<span class="pill-badge pill-badge--low">Only ${p.available} left</span>`;
    else badge = `<span class="pill-badge">${per(p)} mini pcs</span>`;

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
            + Add Bag · $9.99
          </button>`;
    }

    return `
      <article class="card${out ? " card--out" : ""}">
        <button type="button" class="card__media" data-qv="${esc(p.sku)}" aria-label="View ${esc(p.name)} bag and 2-inch piece">
          ${badge}${collab}
          <img src="${bagPhoto(p)}" alt="${esc(p.name)} full bag" loading="lazy">
          ${hasPieceShot && !out ? `<img class="piece-pip" src="${piecePhoto(p)}" alt="" aria-hidden="true">` : ""}
        </button>
        <div class="card__body">
          <div class="card__head">
            <h3 class="card__title">${esc(p.name)}</h3>
            <span class="card__price">$9.99</span>
          </div>
          <div class="card__meta">${per(p)} sealed ~2" mini bars · ${esc(p.country || "Japan")}</div>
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

    // Free shipping banner
    const sub = subtotal();
    const unlocked = freeShipping();
    const banner = $("[data-ship-banner]");
    if (banner) banner.classList.toggle("is-full", unlocked);
    const badge = $("[data-ship-badge]");
    if (badge) {
      badge.textContent = unlocked ? "Free US Shipping Unlocked!" : `${money(Math.max(0, FREE_AT - sub))} to Free US Shipping`;
      badge.classList.toggle("is-full", unlocked);
    }
    const bar = $("[data-ship-bar]");
    if (bar) bar.style.width = Math.min(100, (sub / FREE_AT) * 100) + "%";
    const clearBtn = $("[data-clear-bag]");
    if (clearBtn) clearBtn.hidden = bagCount() === 0;
  }

  function renderBagAndDock() {
    const ls = lines();
    const n = bagCount();
    const sub = subtotal();
    const unlocked = freeShipping();

    $$("[data-bag-count]").forEach(el => el.textContent = n);
    $$("[data-nav-total]").forEach(el => el.textContent = money(sub));

    // Sticky bottom dock
    const dock = $("[data-dock]");
    if (dock) {
      dock.hidden = n === 0;
      const dc = $("[data-dock-count]");
      if (dc) dc.textContent = `${n} ${n === 1 ? "bag" : "bags"} · ${money(sub)}`;
      const ds = $("[data-dock-ship]");
      if (ds) {
        ds.classList.toggle("is-free", unlocked);
        ds.textContent = unlocked
          ? "FREE US shipping unlocked!"
          : `Add ${money(FREE_AT - sub)} for Free US Shipping`;
      }
      const cta = $("[data-dock-cta]");
      if (cta) cta.textContent = `Checkout · ${money(sub)}`;
    }

    // Drawer meter
    const ml = $("[data-meter-label]");
    const mf = $("[data-meter-fill]");
    if (ml && mf) {
      ml.textContent = unlocked
        ? "FREE US shipping unlocked!"
        : `Add ${money(FREE_AT - sub)} more for Free US Shipping`;
      mf.style.width = Math.min(100, (sub / FREE_AT) * 100) + "%";
    }

    // Drawer lines
    const ul = $("[data-bag-lines]");
    const empty = $("[data-bag-empty]");
    if (ul && empty) {
      empty.hidden = ls.length > 0;
      ul.hidden = ls.length === 0;
      ul.innerHTML = ls.map(l => `
        <li class="bag-line">
          <img src="${bagPhoto(l.p)}" alt="${esc(l.p.name)}">
          <div>
            <div class="bag-line__name">${esc(l.p.name)}</div>
            <div class="bag-line__kind">Full Bag (${per(l.p)} mini pcs) · $9.99</div>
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
    $("[data-postage]").textContent = postage();

    const coBtn = $("[data-checkout]");
    if (coBtn) {
      coBtn.disabled = n === 0 || Boolean(coBtn.dataset.busy);
      const label = $("[data-checkout-label]");
      if (label && !coBtn.dataset.busy) {
        label.textContent = n > 0 ? `Proceed to Shopify Checkout · ${money(sub)}` : "Proceed to Shopify Checkout";
      }
    }
  }

  function refreshAll() {
    store.set("se.bag", bag);
    renderProducts();
    renderBagAndDock();
  }

  function addBag(sku) {
    if (!canAdd(sku)) { showToast("Max available stock in bag"); return; }
    bag[sku] = (bag[sku] || 0) + 1;
    const p = BY.get(sku);
    track("AddToCart", sku, 1);
    refreshAll();
    if (p) showToast(`Added ${p.name} Full Bag`);
  }

  function decBag(sku) {
    if (!bag[sku]) return;
    if (--bag[sku] <= 0) delete bag[sku];
    refreshAll();
  }

  function addSampler() {
    let added = 0;
    const skus = [];
    for (const sku of SAMPLER_SKUS) {
      if (canAdd(sku)) {
        bag[sku] = (bag[sku] || 0) + 1;
        added++;
        skus.push(sku);
      }
    }
    if (added > 0) {
      track("AddToCart", null, added, {
        content_ids: skus,
        value: (added * PACK) / 100,
        num_items: added,
      });
      refreshAll();
      showToast("5-Bag Exotic Sampler added — Free US Shipping unlocked!");
    }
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
    const out = p.available <= 0;
    const body = $("[data-modal-body]");
    body.innerHTML = `
      <div class="qv__grid">
        <div class="qv__img">
          <img src="${bagPhoto(p)}" alt="${esc(p.name)} full bag">
          <span>Full Bag (${per(p)} mini pcs) · $9.99</span>
        </div>
        <div class="qv__img">
          <img src="${piecePhoto(p)}" alt="${esc(p.name)} 2-inch mini piece">
          <span>Inside: ~2-inch (5 cm) individually wrapped mini bar</span>
        </div>
      </div>
      <h2 class="qv__title" id="qv-title">${esc(p.name)}</h2>
      <p class="qv__blurb">${esc(p.blurb)}</p>
      ${out ? `<div class="soldout-pill">Currently sold out</div>` : `
        <button type="button" class="btn btn--add btn--lg" data-add="${esc(p.sku)}">+ Add Full Bag · $9.99</button>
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

    const eventId = track("InitiateCheckout", null, bagCount(), {
      content_ids: ls.map(l => l.sku),
      value: subtotal() / 100,
      num_items: bagCount(),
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
        const sfLines = ls
          .filter(l => l.p.wpPackVariantGid)
          .map(l => ({ merchandiseId: l.p.wpPackVariantGid, quantity: l.q }));

        if (sfLines.length > 0) {
          const attrs = [
            { key: "source", value: "wafer-passport" },
            { key: "brand", value: "snap-exotics" },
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
          if (url) { location.href = url; return; }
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
    if (addBtn) { addBag(addBtn.dataset.add); return; }

    const decBtn = e.target.closest("[data-dec]");
    if (decBtn) { decBag(decBtn.dataset.dec); return; }

    if (e.target.closest("[data-add-sampler]")) { addSampler(); return; }

    if (e.target.closest("[data-clear-bag]")) {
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
