/* SA Calculation Form app - UI, local storage, PDF export */
(function () {
  "use strict";
  var STORE = "sacalc.forms.v1";
  var $ = function (id) { return document.getElementById(id); };

  /* ---------- number helpers ---------- */
  function num(v) {
    var n = parseFloat(String(v === undefined || v === null ? "" : v).replace(/[^0-9.\-]/g, ""));
    return isNaN(n) ? 0 : n;
  }
  function money(n) {
    var neg = n < 0, s = Math.abs(n).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    return neg ? "-" + s : s;
  }
  function rm(n) { return n < 0 ? "(RM " + money(-n) + ")" : "RM " + money(n); }
  function today() { var d = new Date(); return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); }
  function fmtDate(s) { var m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(s || ""); return m ? m[3] + "/" + m[2] + "/" + m[1] : (s || ""); }

  /* ---------- calculations (same as the Excel form) ---------- */
  function compute(d) {
    return { totalSelling: num(d.otr) + num(d.ins) };
  }

  /* ---------- storage ---------- */
  function load() { try { return JSON.parse(localStorage.getItem(STORE)) || []; } catch (e) { return []; } }
  function saveAll(list, noSync) {
    try { localStorage.setItem(STORE, JSON.stringify(list)); if (!noSync) syncSoon(); return true; }
    catch (e) { toast("Could not save - phone storage is full."); return false; }
  }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  var forms = load();
  var current = null;
  /* deleted forms stay as {id, updated, del:true} so a delete also reaches Google Drive and other phones */
  function live() { return forms.filter(function (o) { return !o.del; }); }

  /* ---------- Toyota Malaysia model list + OTR prices (prices.json, refreshed on the 28th by GitHub Actions) ---------- */
  var PRICE_KEY = "sacalc.prices.v1";
  var PRICES = { models: [], updated: "" };
  try { var cachedP = JSON.parse(localStorage.getItem(PRICE_KEY)); if (cachedP && cachedP.models) PRICES = cachedP; } catch (e) { /* none yet */ }
  function modelByName(n) { return PRICES.models.filter(function (m) { return m.name === n; })[0]; }
  function priceNote() {
    if (!PRICES.models.length) return "Model list loads from toyota.com.my when you are online.";
    return "OTR w/out insurance, Peninsular Malaysia, from toyota.com.my (updated " + fmtDate(PRICES.updated) + "). You can edit the amount.";
  }
  function populateModels() {
    var sel = document.querySelector('[data-k="model"]'); if (!sel) return;
    var keep = sel.value;
    sel.innerHTML = "";
    sel.appendChild(el("option", { value: "", text: "- select model -" }));
    PRICES.models.forEach(function (m) { sel.appendChild(el("option", { value: m.name, text: m.name })); });
    if (keep && !modelByName(keep)) sel.appendChild(el("option", { value: keep, text: keep }));
    sel.value = keep;
    var note = $("priceNote"); if (note) note.textContent = priceNote();
  }
  function loadPrices() {
    fetch("prices.json", { cache: "no-store" }).then(function (r) { return r.ok ? r.json() : Promise.reject(); }).then(function (p) {
      if (!p || !p.models || !p.models.length) return;
      PRICES = p;
      try { localStorage.setItem(PRICE_KEY, JSON.stringify(p)); } catch (e) { /* ignore */ }
      populateModels();
    }).catch(function () { /* offline: keep cached list */ });
  }
  function fmt2(v) { return v === "" || v === undefined || v === null ? "" : money(num(v)); }

  /* ---------- schema ---------- */
  var T = function (key, label, o) { return Object.assign({ key: key, label: label, type: "text" }, o || {}); };
  var M = function (key, label) { return { key: key, label: label, money: true }; };
  var MONTHS = ["JANUARY", "FEBRUARY", "MARCH", "APRIL", "MAY", "JUNE", "JULY", "AUGUST", "SEPTEMBER", "OCTOBER", "NOVEMBER", "DECEMBER"];
  var SECTIONS = [
    { title: "1. Customer & vehicle", open: true, fields: [
      { type: "fu", label: "Fill from Follow Up Cust" },
      T("customer", "Customer"), T("sa", "SA"), { key: "month", label: "Month & Year", type: "monthyear" }, T("regno", "Reg No"),
      T("regdate", "Reg Date", { type: "date" }), { key: "model", label: "Model", type: "model" }] },
    { title: "2. Pricing", open: true, fields: [
      M("otr", "OTR Price w/out Insurance"), M("ins", "Insurance"), { calc: "totalSelling", label: "TOTAL SELLING PRICE", big: true },
      M("loan", "Less Loan Amount"), M("sppn", "Less SPPN/MLM"), { hint: "SPPN/MLM is the car rebate: it fills in when you pick the model. You can edit it." }, M("booking", "Less Booking"),
      M("dp1", "Less Downpayment - 1"), M("dp2", "Less Downpayment - 2"), M("dp3", "Less Downpayment - 3"),
      M("extra", "Less Extra Discounting"), M("broker_claims", "Broker Claims")] },
    { title: "3. Broker details", fields: [
      { type: "broker", label: "Use a previous broker" },
      T("b_name", "Name"), T("b_ic", "IC"), T("b_bank", "Bank"),
      T("b_acct", "Account", { mode: "numeric" }), { hint: "Include front/back IC and bank statement." }] }
  ];
  /* SA Entitlement, OM Approval and Contributions are filled by the manager on the printed PDF, so they are not in the app. */

  function el(tag, attrs, kids) {
    var e = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) { if (k === "text") e.textContent = attrs[k]; else e.setAttribute(k, attrs[k]); });
    (kids || []).forEach(function (k) { if (k) e.appendChild(k); });
    return e;
  }
  function fieldEl(f) {
    if (f.sub) return el("div", { class: "sub", text: f.sub });
    if (f.hint) return el("div", { class: "hint", text: f.hint });
    if (f.calc) return el("div", { class: "calc" + (f.big ? " big" : "") }, [el("span", { text: f.label }), el("span", { id: "c_" + f.calc, text: "-" })]);
    if (f.money) {
      return el("div", { class: "money" }, [el("div", { class: "lbl", text: f.label }),
        el("div", { class: "mw" }, [el("span", { class: "rmtag", text: "RM" }),
          el("input", { "data-k": f.key, type: "text", inputmode: "decimal", placeholder: "0.00", class: "mny" })])]);
    }
    if (f.type === "monthyear") {
      var ms = el("select", { "data-my": "m" }), ys = el("select", { "data-my": "y" });
      ms.appendChild(el("option", { value: "", text: "- month -" }));
      MONTHS.forEach(function (m) { ms.appendChild(el("option", { value: m, text: m })); });
      ys.appendChild(el("option", { value: "", text: "- year -" }));
      var y0 = new Date().getFullYear();
      for (var y = y0 - 1; y <= 2070; y++) ys.appendChild(el("option", { value: String(y), text: String(y) }));
      return el("label", { class: "f" }, [el("span", { text: f.label }), el("div", { class: "row2" }, [ms, ys])]);
    }
    if (f.type === "model") {
      var msel = el("select", { "data-k": "model" });
      return el("label", { class: "f" }, [el("span", { text: f.label }), msel, el("div", { class: "hint", id: "priceNote" })]);
    }
    if (f.type === "fu") {
      return el("label", { class: "f" }, [el("span", { text: f.label }), el("select", { "data-fu": "1" }),
        el("div", { class: "hint", id: "fuNote" })]);
    }
    if (f.type === "broker") {
      return el("label", { class: "f" }, [el("span", { text: f.label }), el("select", { "data-bk": "1" }),
        el("div", { class: "hint", id: "bkNote" })]);
    }
    if (f.type === "select") {
      var sel = el("select", { "data-k": f.key });
      f.options.forEach(function (o) { sel.appendChild(el("option", { value: o, text: o || "- select -" })); });
      return el("label", { class: "f" }, [el("span", { text: f.label }), sel]);
    }
    var input = el("input", { "data-k": f.key, type: f.type });
    if (f.type === "text") { input.setAttribute("autocapitalize", "characters"); input.className = "caps"; }
    if (f.mode) input.setAttribute("inputmode", f.mode);
    return el("label", { class: "f" }, [el("span", { text: f.label }), input]);
  }
  function buildForm() {
    var form = $("form"); form.innerHTML = "";
    SECTIONS.forEach(function (s) {
      var d = el("details", { class: "sec" }, [el("summary", { text: s.title }), el("div", { class: "sec-body" }, s.fields.map(fieldEl))]);
      if (s.open) d.open = true;
      form.appendChild(d);
    });
    populateModels();
    form.addEventListener("input", onInput);
    form.addEventListener("focusout", function (e) {
      var t = e.target;
      if (t.className === "mny" && current) { t.value = fmt2(t.value); current.data[t.getAttribute("data-k")] = t.value; refreshCalc(); scheduleSave(); }
    });
    form.addEventListener("change", function (e) {
      if (e.target.getAttribute("data-fu")) { applyFu(e.target); return; }
      if (e.target.getAttribute("data-bk")) { applyBroker(e.target); return; }
      if (!e.target.getAttribute("data-my") || !current) return;
      var m = form.querySelector('[data-my="m"]').value, y = form.querySelector('[data-my="y"]').value;
      current.data.month = [m, y].filter(Boolean).join(" ");
      scheduleSave();
    });
  }

  /* ---------- customers from Follow Up Cust (same origin on github.io, so its localStorage "fuc.data" is shared) ---------- */
  var FU = [];
  function fuCar(c) {
    var m = String(c.model || "").trim(), v = String(c.variant || "").trim();
    return (v && m && v.toLowerCase().indexOf(m.toLowerCase()) === 0 ? v : [m, v].filter(Boolean).join(" "));
  }
  function fuRegNo(c) { return String(c.regNo || c.plate || "").toUpperCase(); }
  function refreshFu() {
    var sel = document.querySelector('[data-fu]'); if (!sel) return;
    var db = null; try { db = JSON.parse(localStorage.getItem("fuc.data")); } catch (e) { /* none */ }
    FU = (db && Array.isArray(db.customers) ? db.customers : []).filter(function (c) { return c && !c.deleted && c.name; })
      .sort(function (a, b) { return String(a.name).localeCompare(String(b.name)); });
    sel.innerHTML = "";
    sel.appendChild(el("option", { value: "", text: FU.length ? "- choose a customer -" : "No Follow Up Cust list on this device" }));
    FU.forEach(function (c, i) { sel.appendChild(el("option", { value: String(i), text: fuCar(c) ? c.name + " | " + fuCar(c) : c.name })); });
    sel.disabled = !FU.length; sel.value = "";
    var note = $("fuNote"); if (note) note.textContent = FU.length ? "Fills customer, reg no, reg date, month, SA and model. You can edit everything after." : "Open Follow Up Cust once on this phone, then come back.";
  }
  /* Follow Up Cust model + variant ("Vios" + "1.5G AT") -> price-list model name ("Vios 1.5G AT"); only when exactly one matches */
  function matchModel(c) {
    var want = String(fuCar(c)).toLowerCase().replace(/\btoyota\b/g, "").split(/[\s\/]+/).filter(Boolean);
    if (!want.length) return "";
    var hits = PRICES.models.filter(function (m) {
      var n = m.name.toLowerCase();
      return want.every(function (w) { return n.indexOf(w) >= 0; });
    });
    var exact = hits.filter(function (m) { return m.name.toLowerCase() === String(c.variant || "").toLowerCase() || m.name.toLowerCase() === fuCar(c).toLowerCase(); });
    if (exact.length === 1) return exact[0].name;
    return hits.length === 1 ? hits[0].name : "";
  }
  /* ---------- car rebate (-> "Less SPPN/MLM") from the monthly rebates.json of the Toyota loan calculator ---------- */
  var REB_KEY = "sacalc.rebates.v1", REB_URL = "https://mohdridzuan87.github.io/toyota-loan-calculator/rebates.json";
  var REB = { byGrade: {}, month: "" };
  try { var cachedR = JSON.parse(localStorage.getItem(REB_KEY)); if (cachedR && cachedR.byGrade) REB = cachedR; } catch (e) { /* none yet */ }
  var REB_ALIAS = { "corolla cross hybrid electric": "corolla cross hev", "hilux gr sport": "hilux gr sport 2.8 at 4wd" };
  function loadRebates() {
    fetch(REB_URL, { cache: "no-store" }).then(function (r) { return r.ok ? r.json() : Promise.reject(); }).then(function (j) {
      if (!j || !j.byGrade) return;
      REB = { byGrade: j.byGrade, month: j.month || "" };
      try { localStorage.setItem(REB_KEY, JSON.stringify(REB)); } catch (e) { /* ignore */ }
    }).catch(function () { /* offline: keep cached rebates */ });
  }
  function rebateFor(model) {
    var k = String(model || "").toLowerCase(); if (!k) return null;
    k = REB_ALIAS[k] || k;
    var hit = Object.keys(REB.byGrade).filter(function (g) { return g.toLowerCase() === k; })[0];
    return hit === undefined ? null : Number(REB.byGrade[hit]) || null;
  }
  /* Fill SPPN/MLM with the model's rebate. Leaves it alone when you typed your own amount; clears the old auto amount when the new model has no rebate. */
  function autoRebate(d, model, force) {
    if (force) { d.sppn = ""; d.sppn_auto = ""; }
    if (d.sppn && d.sppn !== d.sppn_auto) return;
    var rb = rebateFor(model);
    d.sppn = rb ? fmt2(rb) : ""; d.sppn_auto = d.sppn;
  }
  /* ---------- loan amount + insurance from the VSO Order of the same customer (localStorage "vso.orders.v1", same origin) ---------- */
  function onlyLetters(s) { return String(s || "").toUpperCase().replace(/[^A-Z]/g, ""); }
  function tail9(s) { var d = String(s || "").replace(/\D/g, ""); return d.length >= 8 ? d.slice(-9) : ""; }
  function readList(key) { try { var a = JSON.parse(localStorage.getItem(key)); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
  /* Loan + net insurance of this customer from the other apps on this phone, newest first: VSO Order and Payment Breakdown.
     Matched by phone number or exact name (letters only). */
  function otherSources(c) {
    var n = onlyLetters(c.name), p = tail9(c.phone), out = [];
    function same(name, phone) { return (p && tail9(phone) === p) || (n && onlyLetters(name) === n); }
    readList("vso.orders.v1").forEach(function (o) {
      var d = o && o.data; if (!d || !same(d.name, d.tel_mobile)) return;
      out.push({ from: "VSO Order", updated: o.updated || 0, loan: num(d.loan), ins: num(d.ins_prem) * (1 - num(d.ncd) / 100), booking: num(d.booking) });
    });
    readList("breakdown.forms.v1").forEach(function (o) {
      var d = o && o.data; if (!d || o.deleted || !same(d.customer, d.phone)) return;
      out.push({ from: "Payment Breakdown", updated: o.updated || 0, loan: num(d.loan), ins: num(d.insurance), booking: num(d.booking) });
    });
    return out.sort(function (a, b) { return b.updated - a.updated; });
  }
  function applyFu(sel) {
    var c = FU[Number(sel.value)]; if (sel.value === "" || !c || !current) return;
    var d = current.data, set = {}; try { set = JSON.parse(localStorage.getItem("fuc.settings")) || {}; } catch (e) { /* none */ }
    d.customer = String(c.name).toUpperCase();
    d.regno = fuRegNo(c);
    d.regdate = /^\d{4}-\d{2}-\d{2}$/.test(c.registerDate || "") ? c.registerDate : "";
    if (!d.sa && set.name) d.sa = String(set.name).toUpperCase();
    var ym = (d.regdate || "").slice(0, 7);
    if (ym) d.month = MONTHS[Number(ym.slice(5)) - 1] + " " + ym.slice(0, 4);
    var model = matchModel(c);
    d.model = model || fuCar(c).toUpperCase();
    var mm = modelByName(model);
    if (mm) d.otr = fmt2(mm.otr);
    autoRebate(d, model, true);
    /* loan + net insurance belong to this customer, so reset them, then take the newest value found in VSO Order / Payment Breakdown */
    d.loan = ""; d.ins = ""; d.booking = "";
    var src = otherSources(c), used = [];
    function newest(k) { return src.filter(function (s) { return s[k] > 0; })[0]; }
    function note(s) { if (s && used.indexOf(s.from) < 0) used.push(s.from); }
    var l = newest("loan"), i = newest("ins"), b = newest("booking");
    if (l) d.loan = fmt2(l.loan);
    if (i) d.ins = fmt2(Math.round(i.ins * 100) / 100);
    if (b) d.booking = fmt2(b.booking);
    note(l); note(i); note(b);
    fillForm(d); scheduleSave();
    toast(!model ? "Filled. Check the model: no exact match in the price list."
      : !used.length ? "Filled. No VSO Order or Payment Breakdown found for this customer, so loan, insurance and booking are blank."
      : "Filled from Follow Up Cust and " + used.join(" + "));
    sel.value = "";
  }
  addEventListener("storage", function (e) { if (e.key === "fuc.data") refreshFu(); });

  /* ---------- previous brokers: every broker already keyed in a saved form (also those synced from other phones) ---------- */
  var BK = [];
  function refreshBrokers() {
    var sel = document.querySelector('[data-bk]'); if (!sel) return;
    var seen = {};
    BK = live().filter(function (o) { return o.data && (o.data.b_name || o.data.b_ic); })
      .sort(function (a, b) { return (b.updated || 0) - (a.updated || 0); })
      .filter(function (o) {
        var k = String(o.data.b_ic || "").replace(/\D/g, "") || onlyLetters(o.data.b_name);
        if (!k || seen[k]) return false; seen[k] = 1; return true;
      }).map(function (o) { return o.data; })
      .sort(function (a, b) { return String(a.b_name || "").localeCompare(String(b.b_name || "")); });
    sel.innerHTML = "";
    sel.appendChild(el("option", { value: "", text: BK.length ? "- choose a broker -" : "No previous broker yet" }));
    BK.forEach(function (b, i) {
      var acct = String(b.b_acct || "").replace(/\D/g, ""), more = [b.b_bank, acct ? "..." + acct.slice(-4) : ""].filter(Boolean).join(" ");
      sel.appendChild(el("option", { value: String(i), text: more ? (b.b_name || b.b_ic) + " | " + more : (b.b_name || b.b_ic) }));
    });
    sel.disabled = !BK.length; sel.value = "";
    var note = $("bkNote"); if (note) note.textContent = BK.length ? "Fills name, IC, bank and account from a form you made before. You can edit after." : "Brokers you key in will appear here next time.";
  }
  function applyBroker(sel) {
    var b = BK[Number(sel.value)]; if (sel.value === "" || !b || !current) return;
    var d = current.data;
    d.b_name = b.b_name || ""; d.b_ic = b.b_ic || ""; d.b_bank = b.b_bank || ""; d.b_acct = b.b_acct || "";
    fillForm(d); scheduleSave(); toast("Broker details filled"); sel.value = "";
  }

  function emptyForm() { return { regdate: "" }; }
  function fillForm(data) {
    populateModels(); refreshFu(); refreshBrokers();
    document.querySelectorAll("#form [data-k]").forEach(function (i) {
      var v = data[i.getAttribute("data-k")]; v = v === undefined || v === null ? "" : v;
      if (i.tagName === "SELECT" && v && !Array.prototype.some.call(i.options, function (o) { return o.value === v; })) i.appendChild(el("option", { value: v, text: v }));
      i.value = i.className === "mny" ? fmt2(v) : v;
      if (i.className === "mny" && v) data[i.getAttribute("data-k")] = i.value;
    });
    var parts = String(data.month || "").split(" "), mm = String(parts[0] || "").toUpperCase(), yy = parts[1] || "";
    var ms2 = document.querySelector('[data-my="m"]'), ys2 = document.querySelector('[data-my="y"]');
    if (ms2 && ys2) {
      ms2.value = MONTHS.indexOf(mm) >= 0 ? mm : "";
      if (yy && !Array.prototype.some.call(ys2.options, function (o) { return o.value === yy; })) ys2.appendChild(el("option", { value: yy, text: yy }));
      ys2.value = /^[0-9]{4}$/.test(yy) ? yy : "";
    }
    refreshCalc();
  }
  function onInput(e) {
    var k = e.target.getAttribute && e.target.getAttribute("data-k");
    if (!k || !current) return;
    var t = e.target;
    if (t.className === "mny") {
      /* RM amount: commas + always two decimals (12,000.00) while typing */
      var pos = t.selectionStart, before = t.value.slice(0, pos).replace(/[^0-9.]/g, "").length;
      var raw = t.value.replace(/[^0-9.]/g, "");
      var out = "";
      if (raw !== "") {
        var dot = raw.indexOf(".");
        var ip = (dot >= 0 ? raw.slice(0, dot) : raw).replace(/^0+(?=\d)/, "") || "0";
        var fp = ((dot >= 0 ? raw.slice(dot + 1).replace(/\./g, "") : "") + "00").slice(0, 2);
        out = ip.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + "." + fp;
      }
      if (out !== t.value) {
        t.value = out;
        var n = 0, np = 0; while (np < out.length && n < before) { if (/[0-9.]/.test(out[np])) n++; np++; }
        try { t.setSelectionRange(np, np); } catch (x) { /* ignore */ }
      }
    }
    if (t.tagName === "INPUT" && t.type === "text" && t.className === "caps") {
      var up = t.value.toUpperCase();
      if (up !== t.value) { var p = t.selectionStart; t.value = up; try { t.setSelectionRange(p, p); } catch (x) { /* ignore */ } }
    }
    current.data[k] = t.value;
    if (k === "model") {
      var mm2 = modelByName(t.value), otrIn = document.querySelector('[data-k="otr"]');
      if (mm2 && otrIn) { otrIn.value = fmt2(mm2.otr); current.data.otr = otrIn.value; }
      var spIn = document.querySelector('[data-k="sppn"]');
      autoRebate(current.data, t.value);
      if (spIn) spIn.value = current.data.sppn || "";
    }
    refreshCalc(); scheduleSave();
  }
  function refreshCalc() {
    if (!current) return;
    var c = compute(current.data);
    ["totalSelling"].forEach(function (k) { var n = $("c_" + k); if (n) n.textContent = rm(c[k]); });
    $("dueVal").textContent = rm(c.totalSelling);
  }
  var saveTimer = null;
  function scheduleSave() { clearTimeout(saveTimer); saveTimer = setTimeout(saveCurrent, 300); }
  function saveCurrent() {
    if (!current) return;
    current.updated = Date.now();
    var i = forms.findIndex(function (o) { return o.id === current.id; });
    if (i < 0) forms.unshift(current); else forms[i] = current;
    saveAll(forms);
  }

  /* ---------- views ---------- */
  function showList() {
    saveCurrent(); current = null;
    $("listView").hidden = false; $("editView").hidden = true; $("editBar").hidden = true;
    $("backBtn").hidden = true; $("title").textContent = "SA & Broker Comm Claim"; document.querySelector(".brand").hidden = false;
    renderList(); window.scrollTo(0, 0);
  }
  function renderList() {
    forms.sort(function (a, b) { return b.updated - a.updated; });
    var box = $("orderList"); box.innerHTML = ""; var shown = live(); $("emptyMsg").hidden = shown.length > 0;
    if (driveOn() && !window.Drive.connected()) {
      var rb = el("button", { class: "banner", type: "button", text: "Reconnect Google Drive to sync" });
      rb.addEventListener("click", function () { syncNow(true); }); box.appendChild(rb);
    }
    shown.forEach(function (o) {
      var d = o.data, c = compute(d);
      var info = el("div", { class: "info" }, [
        el("div", { class: "name", text: d.customer || "(no customer yet)" }),
        el("div", { class: "meta", text: [d.model, d.regno, d.month].filter(Boolean).join(" | ") || "Draft" }),
        el("div", { class: "amt", text: "Total selling price: " + rm(c.totalSelling) })]);
      var dup = el("button", { class: "small", text: "Copy" });
      var del = el("button", { class: "small danger", text: "Delete" });
      var card = el("div", { class: "order" }, [info, el("div", { class: "acts" }, [dup, del])]);
      info.addEventListener("click", function () { openForm(o.id); });
      dup.addEventListener("click", function () {
        var cp = { id: uid(), updated: Date.now(), data: JSON.parse(JSON.stringify(o.data)) };
        forms.unshift(cp); saveAll(forms); renderList(); toast("Copied");
      });
      del.addEventListener("click", function () {
        if (!confirm("Delete the form for " + (d.customer || "this customer") + "? This cannot be undone.")) return;
        o.del = true; o.updated = Date.now(); o.data = {}; saveAll(forms); renderList();
      });
      box.appendChild(card);
    });
  }
  function openForm(id) {
    var o = forms.find(function (x) { return x.id === id && !x.del; }); if (!o) return;
    current = o;
    $("listView").hidden = true; $("editView").hidden = false; $("editBar").hidden = false;
    $("backBtn").hidden = false; $("title").textContent = "SA/Broker Commission Calculation"; document.querySelector(".brand").hidden = true;
    fillForm(o.data); window.scrollTo(0, 0); location.hash = "#edit";
  }
  function newForm() {
    var o = { id: uid(), updated: Date.now(), data: emptyForm() };
    var last = live()[0] && live()[0].data;
    if (last && last.sa) o.data.sa = last.sa;
    o.data.month = MONTHS[new Date().getMonth()] + " " + new Date().getFullYear();
    forms.unshift(o); saveAll(forms); openForm(o.id);
  }

  /* ---------- Google Drive sync (same way as Bill Of Sale): one file "Data SA Broker Comm Claim" in the Drive folder "SA Hub Data".
     Forms merge by id, the newest edit wins; deletes sync too. The Google sign-in is shared with SA Hub and the other apps (same origin). ---------- */
  var SYNCON = "sacalc.sync.on", SYNCMAIL = "sacalc.sync.mail";
  var syncing = false, syncTimer = 0;
  function driveOn() { return !!window.Drive && localStorage.getItem(SYNCON) === "1"; }
  function setSync(st, tip) { var b = $("syncBtn"); if (b) { b.className = "iconbtn cloudbtn " + st; b.title = tip || ""; } }
  function mergeRemote(remote) {
    var map = {}; forms.forEach(function (o) { map[o.id] = o; });
    (remote || []).forEach(function (r) {
      if (!r || !r.id) return;
      var m = map[r.id]; if (!m || (r.updated || 0) > (m.updated || 0)) map[r.id] = r;
    });
    forms = Object.keys(map).map(function (k) { return map[k]; });
    saveAll(forms, true);
    if (current) { var cur = forms.filter(function (o) { return o.id === current.id && !o.del; })[0]; if (cur) current = cur; }
    if (!$("listView").hidden) renderList();
  }
  function syncNow(interactive) {
    if (!window.Drive || syncing) return Promise.resolve();
    syncing = true; setSync("busy", "Syncing...");
    var D = window.Drive;
    return D.getToken(!!interactive, localStorage.getItem(SYNCMAIL) || "", !!interactive).then(function () { return D.findFiles(); }).then(function (files) {
      var f = files[0];
      return (f ? D.read(f.id) : Promise.resolve(null)).then(function (data) {
        mergeRemote(data && data.records);
        var body = { app: "SA & Broker Comm Claim", saved: Date.now(), records: forms };
        return f ? D.update(f.id, body) : D.create(body);
      });
    }).then(function () { return D.email().then(function (m) { if (m) localStorage.setItem(SYNCMAIL, m); }); })
      .then(function () { localStorage.setItem(SYNCON, "1"); setSync("on", localStorage.getItem(SYNCMAIL) || "Synced"); toast("Synced with Google Drive"); })
      .catch(function (e) {
        setSync("err", "Sync failed");
        toast(e && e.message === "AUTH_EXPIRED" ? "Reconnect Google Drive" : String(e && e.message || e));
      })
      .then(function () { syncing = false; });
  }
  function syncSoon() {
    if (!driveOn() || !window.Drive.connected()) return;
    clearTimeout(syncTimer); syncTimer = setTimeout(function () { syncNow(false); }, 1200);
  }

  /* ---------- PDF (A4 portrait, laid out like the paper form) ---------- */
  function buildPdf(d) {
    var doc = new window.jspdf.jsPDF({ unit: "mm", format: "a4" });
    var c = compute(d), L = 20, R = 190;
    function lab(t, x, y, bold) { doc.setFont("helvetica", bold === false ? "normal" : "bold"); doc.setFontSize(9.5); doc.text(t, x, y); }
    function line(x1, x2, y, val, right) {
      if (typeof val === "string") val = val.toUpperCase();
      doc.setDrawColor(90); doc.setLineWidth(0.2); doc.line(x1, y + 1.2, x2, y + 1.2);
      if (val) {
        var fs = 13; doc.setFont("helvetica", "bold"); doc.setFontSize(fs);
        while (fs > 7 && doc.getTextWidth(String(val)) > x2 - x1 - 2) { fs -= 0.5; doc.setFontSize(fs); }
        doc.text(String(val), x1 + 1, y);
      }
    }
    doc.setFont("helvetica", "bold"); doc.setFontSize(14); doc.text("CALCULATIONS FORM", 105, 18, { align: "center" });
    var head = [["CUSTOMER", d.customer], ["SA", d.sa], ["MONTH", d.month], ["REG NO", d.regno], ["REG DATE", fmtDate(d.regdate)], ["MODEL", d.model]];
    head.forEach(function (h, i) { var y = 32 + i * 8; lab(h[0], L, y); lab(":", 52, y); line(55, R, y, h[1]); });
    var rows = [["OTR PRICE W/OUT INSURANCE", d.otr], ["INSURANCE", d.ins], ["TOTAL SELLING PRICE", (d.otr || d.ins) ? c.totalSelling : ""], ["LESS LOAN AMOUNT", d.loan],
      ["LESS SPPN/MLM", d.sppn], ["LESS BOOKING", d.booking], ["LESS DOWNPAYMENT - 1", d.dp1], ["LESS DOWNPAYMENT - 2", d.dp2],
      ["LESS DOWNPAYMENT - 3", d.dp3], ["LESS EXTRA DISCOUNTING", d.extra], ["BROKER CLAIMS", d.broker_claims]];
    rows.forEach(function (r, i) {
      var y = 90 + i * 8, v = (r[1] === "" || r[1] === undefined) ? "" : "RM " + money(num(r[1]));
      lab(r[0], L, y); lab(":", 85, y); line(88, R, y, v);
    });
    lab("SA ENTITLEMENT", L, 190); doc.setFontSize(7); doc.text("*PLS DON'T FILL IN", 52, 190);
    var cols = ["BODY COMM", "HP", "INSURANCE", "MI", "VI", "TOTAL"];
    var cw = 28.3, x0 = L;
    cols.forEach(function (h, i) {
      var x = x0 + i * cw;
      doc.setFillColor(217, 225, 242); doc.rect(x, 194, cw, 8, "FD"); doc.rect(x, 202, cw, 9, "S");
      doc.setFont("helvetica", "bold"); doc.setFontSize(8.5); doc.text(h, x + cw / 2, 199.3, { align: "center" });
    });
    lab("OM APPROVAL", 95, 224); lab(":", 125, 224); line(128, R, 224, "");
    doc.setFont("helvetica", "bold"); doc.setFontSize(9.5); doc.text("BROKER DETAILS", L, 238); doc.line(L, 239, L + 28, 239);
    [["NAME", d.b_name], ["IC", d.b_ic], ["BANK", d.b_bank], ["ACCOUNT", d.b_acct]].forEach(function (r, i) {
      var y = 246 + i * 8; lab(r[0], L, y); lab(":", 52, y); line(55, 102, y, r[1]);
    });
    doc.setFont("helvetica", "italic"); doc.setFontSize(7); doc.text("*INCLUDE FRONT/BACK IC AND BANK STATEMENT", L, 281);
    [["SA CONTRIBUTION", ""], ["COMP. CONTRIBUTION", ""], ["OTHERS", ""]].forEach(function (r, i) {
      var y = 255 + i * 8.5;
      doc.setDrawColor(0); doc.rect(108, y, 52, 8.5, "S"); doc.rect(160, y, 30, 8.5, "S");
      lab(r[0], 110, y + 5.6);
      if (r[1] !== "" && r[1] !== undefined && num(r[1]) !== 0) { doc.setFont("helvetica", "normal"); doc.text(money(num(r[1])), 188.5, y + 5.6, { align: "right" }); }
    });
    return doc;
  }
  function fileName(d) {
    var s = (d.customer || "customer").replace(/[^A-Za-z0-9]+/g, "_").replace(/^_|_$/g, "");
    return "SA_Calculation_" + s + "_" + (d.month || today()).replace(/[^A-Za-z0-9]+/g, "") + ".pdf";
  }
  function openSheet() {
    saveCurrent();
    var blob, name;
    try { blob = buildPdf(current.data).output("blob"); name = fileName(current.data); } catch (e) { toast("Could not create PDF: " + e.message); return; }
    var url = URL.createObjectURL(blob), body = $("sheetBody"); body.innerHTML = "";
    body.appendChild(el("div", { class: "fname", text: name + "  (" + Math.round(blob.size / 1024) + " KB, A4 1 page)" }));
    body.appendChild(el("a", { class: "primary act", href: url, download: name, text: "Download PDF" }));
    var file = null; try { file = new File([blob], name, { type: "application/pdf" }); } catch (e) { /* old browser */ }
    if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
      var sh = el("button", { class: "primary act sec2", type: "button", text: "Share (WhatsApp, Email, Drive...)" });
      sh.addEventListener("click", function () { navigator.share({ files: [file], title: name }).catch(function (e) { if (e.name !== "AbortError") toast("Share failed: " + e.message); }); });
      body.appendChild(sh);
    }
    body.appendChild(el("a", { class: "primary act sec2", href: url, target: "_blank", rel: "noopener", text: "Open / Print" }));
    $("sheet").hidden = false; $("sheet").dataset.url = url;
  }
  function closeSheet() {
    $("sheet").hidden = true; var u = $("sheet").dataset.url;
    if (u) setTimeout(function () { URL.revokeObjectURL(u); }, 60000);
  }
  var toastTimer;
  function toast(msg) { var t = $("toast"); t.textContent = msg; t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.hidden = true; }, 2600); }

  /* ---------- wire up ---------- */
  buildForm();
  $("newBtn").addEventListener("click", newForm);
  $("backBtn").addEventListener("click", function () { if (location.hash === "#edit") history.back(); else showList(); });
  $("pdfBtn").addEventListener("click", openSheet);
  $("sheetClose").addEventListener("click", closeSheet);
  $("sheet").addEventListener("click", function (e) { if (e.target.id === "sheet") closeSheet(); });
  window.addEventListener("hashchange", function () { if (location.hash !== "#edit" && current) showList(); });
  window.addEventListener("pagehide", saveCurrent);
  document.addEventListener("visibilitychange", function () { if (document.hidden) saveCurrent(); });
  if (location.hash === "#edit") history.replaceState(null, "", location.pathname);
  $("syncBtn").addEventListener("click", function () { syncNow(true); });
  setSync("off", "Google Drive sync");
  showList();
  loadPrices(); loadRebates();
  if (driveOn()) {
    setSync("busy", "Google...");
    if (window.Drive.connected()) syncNow(false); else { setSync("off", "Reconnect Google Drive"); renderList(); }
  }
  if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol)) navigator.serviceWorker.register("sw.js").catch(function () {});
  window.__sa = { buildPdf: buildPdf, forms: function () { return forms; } };
})();
