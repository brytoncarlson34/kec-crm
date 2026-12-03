/* Quote / invoice / invoice + quote editor, preview, send (share sheet with the PDF), payments and receipts. */
(function () {
  'use strict';
  const APP = window.APP, C = window.C3, esc = APP.esc, $ = APP.$, $$ = APP.$$;
  const LETTERS = 'ABCDEFGH';

  APP.acts.newDoc = function (ds) {
    const type = ds.x || 'quote', l = ds.id ? APP.lead(ds.id) : null;
    const brand = APP.S.brands.find(b => l && b.trade === l.trade) || APP.S.brands[0] || {};
    const now = APP.now(), td = C.today(now);
    const d = {
      id: C.uid('D'), no: '', type, leadId: l ? l.id : '', brandId: brand.id, trade: brand.trade || 'hvac', date: td, validUntil: C.addDays(td, 14),
      cust: l ? { name: l.name, phone: l.phone, address: l.address, email: l.email } : { name: '', phone: '', address: '', email: '' },
      found: '', charges: [], options: [], addons: [], credit: null, notes: (brand.notes || []).slice(), pay: brand.pay || 'Cash, card, Zelle or Venmo.', warranty: brand.warranty || '',
      status: 'draft', sentAt: 0, sends: [], touches: [], payments: [], created: now, updated: now, zone: l ? C.zoneOf(APP.S, l) : 1
    };
    if (C.hasQuote(d)) d.options = C.defaultQuoteOptions();   /* 3 tiers by default (Good, Better, Premium). Problem this solves: higher average ticket. */
    d.no = C.nextNo(APP.S, type === 'invoice' ? 'invoice' : 'quote', brand);
    APP.S.docs[d.id] = d; APP.save(); APP.go('edit', d.id);
  };

  // ---------- editor ----------
  const lineRow = (path, l, i) => '<div class="ln" data-path="' + path + '" data-i="' + i + '"><input class="ln-n" data-k="name" value="' + esc(l.name) + '" placeholder="Charge"><input class="ln-a" data-k="amt" inputmode="numeric" value="' + (l.amt === '' || l.amt == null ? '' : esc(l.amt)) + '" placeholder="$"><button class="x" data-act="delLine" data-path="' + path + '" data-i="' + i + '" aria-label="Remove">×</button><input class="ln-d" data-k="desc" value="' + esc(l.desc) + '" placeholder="Description (optional)"><div class="hint"></div></div>';
  APP.views.edit = function (id) {
    const d = APP.doc(id); if (!d) return '<div class="empty">Not found.</div>';
    const b = APP.brand(d), favs = APP.S.pricebook.filter(p => p.star && (!p.trade || p.trade === d.trade)).slice(0, 8);
    let h = '<button class="back" data-act="back" data-v="docs">‹ Done</button><div class="bar"><h2 class="grow">' + esc(APP.typeName(d)) + ' ' + esc(d.no) + '</h2></div>';
    h += '<div class="seg">' + [['quote', 'Quote'], ['invoice', 'Invoice'], ['combo', 'Invoice + quote']].map(([k, t]) => '<button class="' + (d.type === k ? 'on' : '') + '" data-act="setType" data-x="' + k + '">' + t + '</button>').join('') + '</div>';
    if (APP.S.brands.length > 1) h += '<div class="seg">' + APP.S.brands.map(x => '<button class="' + (x.id === d.brandId ? 'on' : '') + '" data-act="setBrand" data-x="' + esc(x.id) + '">' + esc(x.name) + '</button>').join('') + '</div>';
    h += '<div class="seg">' + [[1, 'In town'], [2, 'Out of town (zone 2)']].map(([z, t]) => '<button class="' + ((d.zone || 1) === z ? 'on' : '') + '" data-act="setZone" data-x="' + z + '">' + t + '</button>').join('') + '</div>';
    h += '<div class="card"><div class="k">Customer</div><div class="row gap"><input id="cuName" data-c="name" value="' + esc(d.cust.name) + '" placeholder="Name" list="leadNames"><button class="btn sm" data-act="pickLead">Pick</button></div><input data-c="phone" type="tel" value="' + esc(d.cust.phone) + '" placeholder="Phone"><input data-c="address" value="' + esc(d.cust.address) + '" placeholder="Address"><input data-c="email" type="email" value="' + esc(d.cust.email || '') + '" placeholder="Email (optional)"></div>';
    h += '<div class="card"><div class="k">What we found <span class="muted sm">(optional)</span></div><textarea id="found" rows="2" placeholder="The inducer motor failed...">' + esc(d.found) + '</textarea></div>';
    h += '<div class="chips"><button class="chip" data-act="svcAdd" data-x="noHeat">No-heat diagnostic ' + C.money(C.rules(APP.S).noHeat[(d.zone || 1) === 2 ? 'out' : 'in']) + '</button><button class="chip" data-act="svcAdd" data-x="heaterCheck">Heater check ' + C.money(C.rules(APP.S).heaterCheck[(d.zone || 1) === 2 ? 'out' : 'in']) + '</button><button class="chip" data-act="laborAdd">+ Labor ' + C.money(C.rules(APP.S).labor) + '/hr</button><button class="chip" data-act="partnerAdd">+ Partner job</button></div>';
    if (favs.length) h += '<div class="k">Starred</div><div class="chips">' + favs.map(p => '<button class="chip fav" data-act="addPB" data-id="' + esc(p.id) + '">★ ' + esc(p.name) + ' ' + C.money(C.zonePrice(p, d.zone || 1)) + '</button>').join('') + '<button class="chip" data-act="pbPick">Price book…</button></div>';
    else h += '<div class="chips"><button class="chip" data-act="pbPick">Price book…</button></div>';
    if (C.hasInvoice(d)) {
      h += '<div class="card"><div class="k">' + (d.type === 'combo' ? "Today's work (invoice)" : 'Charges') + '</div>' + d.charges.map((l, i) => lineRow('charges', l, i)).join('') + '<button class="lnk" data-act="addLine" data-path="charges">+ Add a charge</button>';
      h += '<div class="tot"><span>Total</span><b id="invTot">' + C.money(C.invoiceTotal(d)) + '</b></div></div>';
    }
    if (C.hasQuote(d)) {
      h += '<div class="k">Options <span class="muted sm">(Good, Better, Premium)</span></div>';
      d.options.forEach((o, oi) => {
        h += '<div class="card opt' + (o.rec ? ' rec' : '') + '"><div class="row"><b class="ok">' + o.key + '.</b><input class="grow" data-o="' + oi + '" data-k="name" value="' + esc(o.name) + '" placeholder="Option name, like Repair only"><button class="star' + (o.rec ? ' on' : '') + '" data-act="recOpt" data-i="' + oi + '" title="Recommended">★</button><button class="x" data-act="delOpt" data-i="' + oi + '">×</button></div>' +
          o.lines.map((l, i) => lineRow('o' + oi, l, i)).join('') + '<div class="row gap"><button class="lnk" data-act="addLine" data-path="o' + oi + '">+ Line</button><button class="lnk" data-act="pbPick" data-o="' + oi + '">+ From price book</button></div>' +
          '<div class="row gap sm"><label class="grow">Deposit $<input data-o="' + oi + '" data-k="deposit" inputmode="numeric" value="' + (o.deposit || '') + '" placeholder="0"></label><div class="tot grow"><span>Total</span><b data-optot="' + oi + '">' + C.money(C.optionTotal(d, o)) + '</b></div></div></div>';
      });
      h += '<div class="row gap"><button class="btn" data-act="addOpt">+ Option</button><button class="btn" data-act="gbbPick">Good / better / best set</button></div>';
      h += '<div class="card"><div class="k">Credit <span class="muted sm">(only when real, shows on every option)</span></div><div class="row gap"><input id="crLabel" class="grow" value="' + esc(d.credit ? d.credit.label : '') + '" placeholder="Diagnostic credit, already paid"><input id="crAmt" class="ln-a" inputmode="numeric" value="' + (d.credit && d.credit.amt ? d.credit.amt : '') + '" placeholder="$"></div>' +
        (d.type === 'combo' ? '<button class="lnk" data-act="creditFromInv">Use today\'s diagnostic as the credit</button>' : '') + '</div>';
      h += '<div class="card"><div class="k">Optional add-ons</div>' + d.addons.map((l, i) => lineRow('addons', l, i)).join('') + '<button class="lnk" data-act="addLine" data-path="addons">+ Add-on</button></div>';
      h += '<div class="card"><div class="row gap"><label class="grow">Good through<input id="valid" type="date" value="' + esc(d.validUntil) + '"></label></div></div>';
    }
    const NOTE_CHIPS = ['Financing available.', 'Cash, card, Zelle or Venmo. No checks.', 'Special-order parts: the deposit cannot be refunded once ordered.', '90 days on labor. Parts carry the manufacturer warranty.'];
    h += '<div class="card"><div class="k">Notes</div><div class="chips">' + NOTE_CHIPS.map(n => '<button class="chip' + (d.notes.includes(n) ? ' on' : '') + '" data-act="noteChip" data-x="' + esc(n) + '">' + esc(n) + '</button>').join('') + '</div><textarea id="notesTxt" rows="2" placeholder="Other notes, one per line">' + esc(d.notes.filter(n => !NOTE_CHIPS.includes(n)).join('\n')) + '</textarea></div>';
    const pl = C.partnerLine(APP.S, d);
    h += '<div class="muted sm" id="partnerNote">' + (pl ? 'Shows: ' + esc(pl) : (b.partner ? 'Partner line shows only on options of $1,000 or more.' : '')) + '</div>';
    h += '<datalist id="leadNames">' + APP.leadsList().slice(0, 400).map(l => '<option value="' + esc(l.name) + '">').join('') + '</datalist>';
    h += '<div class="sticky"><button class="btn" data-act="preview" data-id="' + esc(d.id) + '">Preview PDF</button><button class="btn pri grow" data-act="send" data-id="' + esc(d.id) + '">Send</button></div><div style="height:70px"></div>';
    return h;
  };
  function cur() { return APP.doc(APP.arg); }
  // live edits: inputs write straight into the doc and refresh totals without re-render
  document.addEventListener('input', e => {
    if (APP.view !== 'edit') return; const d = cur(); if (!d) return; const t = e.target;
    if (t.dataset.c) d.cust[t.dataset.c] = t.value;
    else if (t.id === 'found') d.found = t.value;
    else if (t.id === 'valid') d.validUntil = t.value;
    else if (t.id === 'crLabel' || t.id === 'crAmt') { const a = C.whole($('#crAmt').value), lb = $('#crLabel').value.trim(); d.credit = a > 0 ? { label: lb || 'Credit', amt: a } : null; }
    else if (t.id === 'notesTxt') { const chips = d.notes.filter(n => $$('.chip.on[data-act=noteChip]').some(c => c.dataset.x === n)); d.notes = chips.concat(t.value.split('\n').map(s => s.trim()).filter(Boolean)); }
    else if (t.dataset.o != null && !t.closest('.ln')) { const o = d.options[+t.dataset.o]; if (t.dataset.k === 'deposit') o.deposit = C.whole(t.value); else o[t.dataset.k] = t.value; }
    else if (t.closest('.ln')) { const r = t.closest('.ln'), arr = pathArr(d, r.dataset.path), l = arr[+r.dataset.i]; l[t.dataset.k] = t.dataset.k === 'amt' ? (t.value.trim() === '' ? '' : C.whole(t.value)) : t.value; if (t.dataset.k === 'name') showHint(d, r, l); }
    else return;
    APP.touch(d); refreshTotals(d); clearTimeout(APP._es); APP._es = setTimeout(() => STORE.save(APP.S), 400);
  });
  // pricing help from the price book and past quotes (on the phone, rule based)
  function showHint(d, row, l) {
    const h = $('.hint', row); if (!h) return; const sg = C.priceSuggest(APP.S, l.name, d.zone || 1);
    if (!sg) { h.innerHTML = ''; return; }
    const pick = sg.past || sg.book;
    h.innerHTML = 'Suggested: ' + [sg.book ? 'price book ' + C.money(sg.book) : '', sg.pastN ? 'your past ' + sg.pastN + ' quote' + (sg.pastN > 1 ? 's' : '') + ' ' + (sg.low !== sg.high ? C.money(sg.low) + ' to ' + C.money(sg.high) + ', usual ' : '') + C.money(sg.past) : ''].filter(Boolean).join(' · ') + ' <button class="lnk" data-act="useHint" data-path="' + row.dataset.path + '" data-i="' + row.dataset.i + '" data-x="' + pick + '">Use ' + C.money(pick) + '</button>';
  }
  APP.acts.useHint = ds => { const d = cur(); pathArr(d, ds.path)[+ds.i].amt = C.whole(ds.x); rer(d); };
  APP.acts.setZone = ds => { const d = cur(), z = +ds.x; d.zone = z; const R = C.rules(APP.S);
    const all = d.charges.concat(...d.options.map(o => o.lines));
    all.forEach(l => { if (l.svc) l.amt = R[l.svc][z === 2 ? 'out' : 'in']; else if (l.pb) { const p = APP.S.pricebook.find(x => x.id === l.pb); if (p && C.whole(p.amt2)) l.amt = C.zonePrice(p, z); } });
    if (d.credit && d.credit.svc) d.credit.amt = R[d.credit.svc][z === 2 ? 'out' : 'in']; rer(d); };
  function addToDoc(d, line, kind) {
    if (d.type === 'invoice' || (d.type === 'combo' && kind === 'charge')) { d.charges.push(line); return; }
    let oi = d.options.findIndex(o => !o.lines.length); if (oi < 0) oi = d.options.length - 1; if (oi < 0) { d.options.push({ key: 'A', name: '', desc: '', lines: [], deposit: 0 }); oi = 0; }
    const o = d.options[oi]; o.lines.push(line); if (!o.name) { o.name = line.name; o.desc = line.desc; }
  }
  APP.acts.svcAdd = ds => { const d = cur(), R = C.rules(APP.S), z = d.zone || 1, k = ds.x;
    const name = k === 'noHeat' ? 'No-heat diagnostic' : 'Heater check', desc = (k === 'noHeat' ? 'Find the problem and give you options.' : 'Safety check, clean and test.') + (z === 2 ? ' Out of town.' : '');
    addToDoc(d, { name, desc, amt: R[k][z === 2 ? 'out' : 'in'], svc: k }, 'charge'); rer(d); };
  APP.acts.laborAdd = function () {
    APP.sheet('<h3>Labor at ' + C.money(C.rules(APP.S).labor) + '/hr</h3><label>Hours<input id="lbH" inputmode="decimal" value="2"></label><label>What<input id="lbW" value="Labor"></label><div class="muted sm" id="lbOut"></div><button class="btn pri wide mt" id="lbOk">Add</button>', c => {
      const upd = () => { $('#lbOut').textContent = 'Price: ' + C.money(C.laborPrice(APP.S, $('#lbH').value)) + ' (rounded to clean even dollars)'; }; $('#lbH').oninput = upd; upd(); $('#lbH').select();
      $('#lbOk').onclick = () => { const d = cur(), h = Number($('#lbH').value) || 0; addToDoc(d, { name: $('#lbW').value.trim() || 'Labor', desc: h + ' hour' + (h === 1 ? '' : 's') + ' at ' + C.money(C.rules(APP.S).labor) + '/hr', amt: C.laborPrice(APP.S, h) }, 'option'); APP.closeSheet(); rer(d); };
    });
  };
  APP.acts.partnerAdd = function () {
    const R = C.rules(APP.S);
    APP.sheet('<h3>Partner job</h3><div class="muted sm">Your cost from the partner plus your cushion. The cost never shows on the customer copy.</div><label>Partner<select id="ptP">' + R.partners.map(p => '<option>' + esc(p) + '</option>').join('') + '</select></label><label>What<input id="ptW" placeholder="New furnace and AC, whole system"></label><label>Partner cost $<input id="ptC" inputmode="numeric"></label><label>Cushion %<input id="ptM" inputmode="numeric" value="' + R.cushionPct + '"></label><div class="card" id="ptOut"></div><button class="btn pri wide mt" id="ptOk">Add as an option</button>', c => {
      const upd = () => { const cost = C.whole($('#ptC').value), pr = C.partnerPrice(APP.S, cost, $('#ptM').value); $('#ptOut').innerHTML = 'Customer price <b>' + C.money(pr) + '</b><div class="muted sm">Cost ' + C.money(cost) + ' · your margin ' + C.money(pr - cost) + '</div>'; };
      ['#ptC', '#ptM'].forEach(x => { $(x).oninput = upd; }); upd(); $('#ptW').focus();
      $('#ptOk').onclick = () => { const d = cur(), cost = C.whole($('#ptC').value); if (!cost) return APP.toast('Enter the partner cost.'); const name = $('#ptW').value.trim() || 'Partner job';
        if (C.hasQuote(d)) { let o = d.options.find(x => !x.lines.length); if (!o) { o = { key: LETTERS[d.options.length], name: '', desc: '', lines: [], deposit: 0 }; d.options.push(o); } o.lines.push({ name, desc: '', amt: C.partnerPrice(APP.S, cost, $('#ptM').value), cost, partner: $('#ptP').value, cushion: Number($('#ptM').value) }); if (!o.name || /^(Good|Better|Best|Premium)$/i.test(o.name)) o.name = name; }
        else d.charges.push({ name, desc: '', amt: C.partnerPrice(APP.S, cost, $('#ptM').value), cost, partner: $('#ptP').value });
        APP.closeSheet(); rer(d); };
    });
  };
  function refreshTotals(d) {
    const it = $('#invTot'); if (it) it.textContent = C.money(C.invoiceTotal(d));
    $$('[data-optot]').forEach(el => { el.textContent = C.money(C.optionTotal(d, d.options[+el.dataset.optot])); });
    const pn = $('#partnerNote'); if (pn) { const pl = C.partnerLine(APP.S, d); pn.textContent = pl ? 'Shows: ' + pl : (APP.brand(d).partner ? 'Partner line shows only on options of $1,000 or more.' : ''); }
  }
  function pathArr(d, p) { return p === 'charges' ? d.charges : p === 'addons' ? d.addons : d.options[+p.slice(1)].lines; }
  function rer(d) { APP.touch(d); APP.save(); const y = window.scrollY; APP.render(); window.scrollTo(0, y); }
  APP.acts.setType = ds => { const d = cur(); d.type = ds.x; if (C.hasQuote(d) && !d.options.length) d.options = C.defaultQuoteOptions(); rer(d); };
  APP.acts.setBrand = ds => { const d = cur(); d.brandId = ds.x; d.trade = APP.brand(d).trade || d.trade; rer(d); };
  APP.acts.addLine = ds => { const d = cur(); pathArr(d, ds.path).push({ name: '', desc: '', amt: '' }); rer(d); const rows = $$('.ln[data-path="' + ds.path + '"] .ln-n'); if (rows.length) rows[rows.length - 1].focus(); };
  APP.acts.delLine = ds => { const d = cur(); pathArr(d, ds.path).splice(+ds.i, 1); rer(d); };
  APP.acts.addOpt = () => { const d = cur(); d.options.push({ key: LETTERS[d.options.length], name: '', desc: '', lines: [], deposit: 0 }); rer(d); };
  APP.acts.delOpt = ds => { const d = cur(); d.options.splice(+ds.i, 1); d.options.forEach((o, i) => { o.key = LETTERS[i]; }); rer(d); };
  APP.acts.recOpt = ds => { const d = cur(); d.options.forEach((o, i) => { o.rec = i === +ds.i ? !o.rec : false; }); rer(d); };
  APP.acts.noteChip = ds => { const d = cur(); const i = d.notes.indexOf(ds.x); if (i >= 0) d.notes.splice(i, 1); else d.notes.push(ds.x); rer(d); };
  APP.acts.creditFromInv = () => { const d = cur(); const dx = d.charges.find(c => /diag|service call|trip/i.test(c.name)) || d.charges[0]; if (!dx) return APP.toast('Add the diagnostic charge first.'); d.credit = { label: (dx.name || 'Diagnostic') + ' credit', amt: C.whole(dx.amt), svc: dx.svc || '' }; rer(d); };
  APP.acts.pickLead = function () {
    APP.sheet('<h3>Pick a customer</h3><input id="plQ" type="search" placeholder="Search"><div id="plList"></div>', c => {
      const draw = () => { const q = $('#plQ').value.toLowerCase(); $('#plList').innerHTML = APP.leadsList().filter(l => !q || (l.name + ' ' + l.phone + ' ' + l.address).toLowerCase().includes(q)).slice(0, 30).map(l => '<div class="card row" data-act="plSet" data-id="' + esc(l.id) + '"><b class="grow">' + esc(l.name) + '</b><span class="muted sm">' + esc(C.prettyPhone(l.phone)) + '</span></div>').join(''); };
      $('#plQ').oninput = draw; draw(); $('#plQ').focus();
    });
  };
  APP.acts.plSet = ds => { const d = cur(), l = APP.lead(ds.id); d.leadId = l.id; d.cust = { name: l.name, phone: l.phone, address: l.address, email: l.email }; APP.closeSheet(); rer(d); };

  // ---------- price book in the editor (fill-in-the-blank: [brackets] ask for a value) ----------
  APP.acts.pbPick = function (ds) {
    const d = cur(), target = ds.o != null ? 'o' + ds.o : (C.hasInvoice(d) && d.type === 'invoice' ? 'charges' : null);
    const items = APP.S.pricebook.filter(p => !p.trade || p.trade === d.trade).sort((a, b) => (b.star ? 1 : 0) - (a.star ? 1 : 0) || a.name.localeCompare(b.name));
    APP.sheet('<h3>Price book</h3><input id="pbQ" type="search" placeholder="Search"><div id="pbList">' + items.map(p => '<div class="card row pbi" data-name="' + esc(p.name.toLowerCase()) + '"><div class="grow" data-act="addPB" data-id="' + esc(p.id) + '" data-t="' + (target || '') + '"><b>' + (p.star ? '★ ' : '') + esc(p.name) + '</b><div class="muted sm">' + esc(p.desc || '') + '</div></div><div class="amt">' + C.money(C.zonePrice(p, d.zone || 1)) + '</div></div>').join('') + '</div>', c => {
      $('#pbQ').oninput = e => { const q = e.target.value.toLowerCase(); $$('.pbi').forEach(r => r.classList.toggle('hide', !r.dataset.name.includes(q))); };
    });
  };
  APP.acts.addPB = function (ds) {
    const d = cur(), p = APP.S.pricebook.find(x => x.id === ds.id); if (!p) return;
    const blanks = (p.name + ' ' + (p.desc || '')).match(/\[[^\]]+\]/g) || [];
    const place = (name, desc) => {
      const line = { name, desc, amt: C.zonePrice(p, d.zone || 1), pb: p.id };
      let t = ds.t;
      if (!t) {
        if (d.type === 'invoice') t = 'charges';
        else if (d.type === 'combo' && (p.kind === 'diagnostic' || p.kind === 'charge')) t = 'charges';
        else { let oi = d.options.findIndex(o => !o.lines.length); if (oi < 0) { d.options.push({ key: LETTERS[d.options.length], name: '', desc: '', lines: [], deposit: 0 }); oi = d.options.length - 1; } t = 'o' + oi; }
      }
      if (t === 'charges') d.charges.push(line);
      else { const o = d.options[+t.slice(1)]; o.lines.push(line); if (!o.name || /^(Good|Better|Best|Premium)$/i.test(o.name)) { o.name = name; o.desc = desc; } if (p.deposit && !o.deposit) o.deposit = C.whole(p.deposit); }
      p.used = (p.used || 0) + 1; APP.closeSheet(); rer(d);
    };
    if (!blanks.length) return place(p.name, p.desc || '');
    APP.sheet('<h3>' + esc(p.name) + '</h3>' + blanks.map((b, i) => '<label>' + esc(b.slice(1, -1)) + '<input data-bl="' + i + '"></label>').join('') + '<button class="btn pri wide mt" id="blOk">Add</button>', c => {
      $('[data-bl]', c).focus();
      $('#blOk').onclick = () => { let n = p.name, de = p.desc || ''; blanks.forEach((b, i) => { const v = $('[data-bl="' + i + '"]').value.trim() || b.slice(1, -1); n = n.replace(b, v); de = de.replace(b, v); }); place(n, de); };
    });
  };
  APP.acts.gbbPick = function () {
    const d = cur(), sets = (APP.S.pricebook || []).filter(p => p.set && (!p.trade || p.trade === d.trade)).reduce((m, p) => { (m[p.set] = m[p.set] || []).push(p); return m; }, {});
    const names = Object.keys(sets);
    APP.sheet('<h3>Good / better / best</h3>' + (names.length ? names.map(n => '<div class="card" data-act="gbbAdd" data-x="' + esc(n) + '"><b>' + esc(n) + '</b><div class="muted sm">' + sets[n].sort((a, b) => a.amt - b.amt).map(p => esc(p.tier || '') + ': ' + esc(p.name) + ' ' + C.money(p.amt)).join(' · ') + '</div></div>').join('') : '<div class="empty">No sets yet. Give price book items the same set name and a tier.</div>'));
  };
  APP.acts.gbbAdd = function (ds) {
    const d = cur(), set = APP.S.pricebook.filter(p => p.set === ds.x).sort((a, b) => a.amt - b.amt);
    d.options = d.options.filter(o => o.lines.length || o.name);
    set.forEach(p => d.options.push({ key: '', name: p.name, desc: p.desc || '', tier: p.tier || '', lines: [{ name: p.name, desc: p.desc || '', amt: C.whole(p.amt) }], deposit: C.whole(p.deposit), rec: p.tier === 'Better' }));
    d.options.forEach((o, i) => { o.key = LETTERS[i]; }); APP.closeSheet(); rer(d);
  };

  // ---------- validate + clean before preview/send ----------
  function clean(d) {
    d.charges = d.charges.filter(l => l.name || C.whole(l.amt)); d.addons = d.addons.filter(l => l.name || C.whole(l.amt));
    d.options.forEach(o => { o.lines = o.lines.filter(l => l.name || C.whole(l.amt)); o.lines.forEach(l => { l.amt = C.whole(l.amt); }); if (!o.name && o.lines[0]) o.name = o.lines[0].name; });
    d.charges.forEach(l => { l.amt = C.whole(l.amt); }); d.addons.forEach(l => { l.amt = C.whole(l.amt); });
    if (C.hasQuote(d)) d.options = d.options.filter(o => o.lines.length); d.options.forEach((o, i) => { o.key = LETTERS[i]; });
    if (!C.hasQuote(d)) d.options = [];
    if (d.credit && !(C.whole(d.credit.amt) > 0)) d.credit = null;
    const errs = [];
    if (!d.cust.name) errs.push('Add the customer name.');
    if (C.hasInvoice(d) && !d.charges.length) errs.push('Add at least one charge.');
    if (C.hasQuote(d) && !d.options.length) errs.push('Add at least one option with a price.');
    // link or create the lead so follow-ups and replies land on it
    if (!errs.length && !d.leadId) {
      const dg = C.digits(d.cust.phone); let l = dg.length === 10 ? APP.leadsList().find(x => C.digits(x.phone) === dg) : null;
      if (!l) l = APP.newLead({ name: d.cust.name, phone: C.prettyPhone(d.cust.phone), address: d.cust.address, email: d.cust.email || '', source: 'Quote', isNew: false, firstContactAt: APP.now() });
      d.leadId = l.id;
    }
    APP.touch(d); APP.save(); return errs;
  }
  APP.clean = clean;
  APP.acts.preview = async function (ds) {
    const d = APP.doc(ds.id), errs = clean(d); if (errs.length) return APP.toast(errs[0]);
    const blob = DOCPDF.blob(APP.S, d, ds.kind || ''); const url = URL.createObjectURL(blob); APP.lastPreview = { url, size: blob.size, kind: ds.kind || '' };
    APP.sheet('<h3>Preview</h3><iframe class="pdfv" src="' + url + '#view=FitH" title="PDF preview"></iframe><div class="row gap mt"><a class="btn grow" href="' + url + '" target="_blank" rel="noopener">Open full screen</a><button class="btn pri grow" data-act="' + (ds.kind === 'receipt' ? 'sendReceipt' : 'send') + '" data-id="' + esc(d.id) + '">Send</button></div>');
  };

  // ---------- send: the PDF rides through the phone share sheet (Messages or Mail). Never a bare link. ----------
  APP.acts.resend = ds => APP.acts.send(ds);
  APP.acts.send = function (ds) {
    const d = APP.doc(ds.id), errs = clean(d); if (errs.length) { APP.go('edit', d.id); return APP.toast(errs[0]); }
    const l = APP.lead(d.leadId), b = APP.brand(d);
    if (C.isDead(d)) return APP.toast('This quote was replaced. Open the current one to send.');
    if (l && l.dnc) return APP.toast('This lead is marked do not contact.');
    const msg = sendText(d);
    const prior = (d.sends || []).filter(s => !s.test).length;
    APP.sheet('<h3>Send ' + esc(APP.typeName(d).toLowerCase()) + ' ' + esc(d.no) + '</h3><div class="muted">To ' + esc(d.cust.name) + ' · ' + esc(C.prettyPhone(d.cust.phone)) + (d.cust.email ? ' · ' + esc(d.cust.email) : '') + '</div>' +
      (prior ? '<div class="banner">Sent ' + prior + ' time' + (prior > 1 ? 's' : '') + ' before. Sending again keeps the same follow-up plan.</div>' : '') +
      '<label>Message<textarea id="sendMsg" rows="4">' + esc(msg) + '</textarea></label><div class="muted sm">The PDF is attached. Your phone\'s share sheet opens: pick Messages or Mail, then press send. The message is also copied, so paste it if it is missing.</div>' +
      '<div class="col gap mt"><button class="btn pri big" data-act="shareGo" data-id="' + esc(d.id) + '" data-x="cust">Share PDF to ' + esc(C.textWho(d)) + '</button>' +
      (l && C.preferChannel(l) === 'email' && (l.email || d.cust.email) ? '<button class="btn wide" data-act="openMail" data-id="' + esc(d.id) + '">Open Mail draft</button>' : '') +
      '<div class="row gap"><button class="btn grow" data-act="preview" data-id="' + esc(d.id) + '">Preview PDF</button><button class="btn grow" data-act="shareGo" data-id="' + esc(d.id) + '" data-x="test">Test send (to me)</button></div></div>');
  };
  function sendText(d) { const l = APP.lead(d.leadId) || { name: d.cust.name }; return C.message(APP.S, d.type === 'invoice' ? 'invoiceSend' : d.type === 'combo' ? 'comboSend' : 'quoteSend', l, d); }
  APP.sendText = sendText;
  APP.acts.shareGo = async function (ds) {
    const d = APP.doc(ds.id), test = ds.x === 'test', msg = ($('#sendMsg') || {}).value || sendText(d);
    const file = DOCPDF.file(APP.S, d, ds.kind || ''); APP.lastShare = { name: file.name, size: file.size, text: msg, test };
    let shared = false, how = 'share';
    // share must start inside the tap (iOS), so nothing is awaited before it
    try { navigator.clipboard && navigator.clipboard.writeText(msg).catch(() => {}); } catch (e) {}
    if (navigator.canShare && navigator.canShare({ files: [file] }) && !window.C3_TEST) {
      try { await navigator.share({ files: [file], text: msg, title: file.name.replace(/\.pdf$/, '') }); shared = true; } catch (e) { if (e && e.name === 'AbortError') return APP.toast('Not sent.'); }
    }
    if (!shared) {
      // no share sheet (desktop): save the PDF, then open Messages/Mail with the text. The PDF still goes as a file, not a link.
      how = 'download'; const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; if (!window.C3_TEST) { document.body.appendChild(a); a.click(); a.remove(); }
    }
    APP.confirmSent(d, test, how, msg, ds.kind || '');
  };
  // the share sheet cannot tell us who got it, so we ask once (one tap)
  APP.confirmSent = function (d, test, how, msg, kind) {
    if (test) { logSend(d, true, 'me', msg, kind); return; }
    APP.sheet('<h3>Did it go to ' + esc(C.first(d.cust.name)) + '?</h3>' + (how === 'download' ? '<div class="muted sm">The PDF was saved. Attach it in Messages or Mail.</div><div class="row gap"><button class="btn grow" data-act="openSms" data-id="' + esc(d.id) + '">Open Messages</button>' + (d.cust.email ? '<button class="btn grow" data-act="openMail" data-id="' + esc(d.id) + '">Open Mail</button>' : '') + '</div>' : '') +
      '<div class="col gap mt"><button class="btn pri big" data-act="sentYes" data-id="' + esc(d.id) + '" data-x="' + esc(kind) + '">Yes, sent to ' + esc(C.textWho(d)) + '</button><button class="btn" data-act="sentMe" data-id="' + esc(d.id) + '" data-x="' + esc(kind) + '">No, only to me (test)</button><button class="btn" data-act="closeSheet">Not sent</button></div>');
    APP._pendingMsg = msg;
  };
  APP.acts.openSms = ds => { const d = APP.doc(ds.id); APP.open(APP.smsHref(d.cust.phone, APP._pendingMsg || sendText(d))); };
  APP.acts.openMail = ds => { const d = APP.doc(ds.id); APP.open(APP.mailHref(d.cust.email, APP.typeName(d) + ' ' + d.no + ' from ' + APP.brand(d).name, APP._pendingMsg || sendText(d))); };
  APP.acts.sentYes = ds => logSend(APP.doc(ds.id), false, 'customer', APP._pendingMsg, ds.x);
  APP.acts.sentMe = ds => logSend(APP.doc(ds.id), true, 'me', APP._pendingMsg, ds.x);
  function logSend(d, test, to, msg, kind) {
    const at = APP.now(), l = APP.lead(d.leadId);
    d.sends = d.sends || []; d.sends.push({ at, to: test ? 'me' : (d.cust.phone || d.cust.email), via: 'share', test, kind: kind || '', note: test ? 'TEST: only to me' : '' });
    if (!test && kind !== 'receipt') {
      // the first real send starts the follow-up ladder; Send again never restarts it
      if (!d.sentAt) { d.sentAt = at; if (d.status === 'draft') d.status = 'sent'; }
      if (l && C.hasQuote(d) && ['New', 'Contacted'].includes(l.stage)) l.stage = 'Estimate sent';
    }
    if (l) APP.logOut(l, test ? 'test' : 'text', (kind === 'receipt' ? 'Receipt ' : APP.typeName(d) + ' ') + d.no + ' (PDF)' + (msg ? ': ' + msg : ''), { test, doc: d.id });
    APP.touch(d); APP.save(); APP.closeSheet(); APP.go('doc', d.id);
    APP.toast(test ? 'Logged as TEST. No follow-ups started.' : kind === 'receipt' ? 'Receipt logged.' : 'Sent. Follow-ups are on Today.');
  }

  // ---------- doc view ----------
  APP.views.doc = function (id) {
    const d = APP.doc(id); if (!d) return '<div class="empty">Not found.</div>';
    const l = APP.lead(d.leadId), nt = C.nextTouchFor(APP.S, d, APP.now());
    let h = '<button class="back" data-act="back" data-v="' + (l ? 'lead' : 'docs') + '" data-id="' + esc(l ? l.id : '') + '">‹ ' + esc(l ? l.name : 'Back') + '</button><h2>' + esc(APP.typeName(d)) + ' ' + esc(d.no) + '</h2>';
    h += '<div class="muted">' + esc(d.cust.name) + ' · ' + esc(C.niceDay(d.date)) + (d.validUntil && C.hasQuote(d) ? ' · good through ' + esc(C.niceDay(d.validUntil)) : '') + '</div>';
    if (d.outcome && !d.won) h += '<div class="banner">' + esc(d.outcome) + '</div>';
    if (d.status === 'superseded') h += '<div class="banner">Replaced' + (d.supersededBy ? ': ' + esc(d.supersededBy) : '') + '. No follow-ups.</div>';
    if (d.ladderHold) h += '<div class="banner">Follow-up texts held: ' + esc(d.ladderHold) + '</div>';
    // summary, line by line
    h += '<div class="card">';
    if (C.hasInvoice(d)) { h += d.charges.map(c => '<div class="li"><span>' + esc(c.name) + (c.desc ? '<small>' + esc(c.desc) + '</small>' : '') + '</span><b>' + C.money(c.amt) + '</b></div>').join(''); if (d.type === 'invoice' && C.creditAmt(d)) h += '<div class="li"><span>' + esc(d.credit.label) + '</span><b>' + C.money(-C.creditAmt(d)) + '</b></div>'; h += '<div class="li tot"><span>Total</span><b>' + C.money(C.invoiceTotal(d)) + '</b></div>'; C.realPayments(d).forEach(p => { h += '<div class="li"><span>Paid ' + esc(p.method) + ' ' + esc(C.niceDay(C.dayOf(p.at))) + '</span><b>' + C.money(-p.amt) + '</b></div>'; }); h += '<div class="li tot"><span>' + (C.balance(d) ? 'Balance due' : 'Paid in full') + '</span><b>' + C.money(C.balance(d)) + '</b></div>'; if (C.tipAmt(d)) h += '<div class="li"><span>Tip (kept separate)</span><b>' + C.money(C.tipAmt(d)) + '</b></div>'; }
    if (C.hasQuote(d)) d.options.forEach(o => { h += '<div class="li opt"><span><b>' + o.key + '. ' + esc(o.name) + '</b>' + (o.rec ? ' <span class="tag">recommended</span>' : '') + '</span><b>' + C.money(C.optionTotal(d, o)) + '</b></div>'; });
    h += '</div>';
    h += '<div class="row gap wrap"><button class="btn" data-act="preview" data-id="' + esc(d.id) + '">Preview PDF</button><button class="btn pri" data-act="send" data-id="' + esc(d.id) + '">' + (d.sentAt ? 'Send again' : 'Send') + '</button>' + (d.status !== 'paid' ? '<button class="btn" data-act="go" data-v="edit" data-id="' + esc(d.id) + '">Edit</button>' : '') + '</div>';
    h += '<div class="row gap wrap mt">' + (C.hasInvoice(d) && C.balance(d) > 0 ? '<button class="btn pri" data-act="markPaid" data-id="' + esc(d.id) + '">Mark paid</button>' : '') + (C.hasQuote(d) && !d.won && d.options.length ? '<button class="btn" data-act="pickOpt" data-id="' + esc(d.id) + '">Customer picked an option</button>' : '') + (C.realPayments(d).length ? '<button class="btn" data-act="preview" data-kind="receipt" data-id="' + esc(d.id) + '">Receipt</button>' : '') +
      (C.isOpen(d) && d.sentAt ? '<button class="btn" data-act="holdLadder" data-id="' + esc(d.id) + '">' + (d.ladderHold ? 'Resume follow-ups' : 'Hold follow-ups') + '</button>' : '') + '</div>';
    if (nt) h += '<div class="card mt"><div class="k">Next follow-up</div><b>' + esc(C.niceDay(nt.date)) + '</b> <span class="muted sm">' + (nt.step >= 0 ? 'Day ' + nt.day : '') + '</span><div class="tt">' + esc(nt.text) + '</div></div>';
    h += '<h3 class="sec">Send history</h3>' + ((d.sends || []).slice().reverse().map(s => '<div class="tl' + (s.test ? ' test' : '') + '"><span class="muted sm">' + esc(C.stampOf(s.at)) + '</span> ' + (s.test ? '<b>TEST</b> to me' : 'to ' + esc(s.to || 'customer')) + ' · ' + esc(s.kind === 'receipt' ? 'receipt' : s.via) + (s.n > 1 ? ' ×' + s.n : '') + (s.note && !s.test ? ' <span class="muted sm">' + esc(s.note) + '</span>' : '') + '</div>').join('') || '<div class="empty">Not sent yet.</div>');
    return h;
  };
  APP.acts.holdLadder = ds => { const d = APP.doc(ds.id); if (d.ladderHold) d.ladderHold = ''; else { const r = prompt('Why hold the follow-ups?', 'Customer asked for time'); if (r == null) return; d.ladderHold = r || 'held'; } APP.touch(d); APP.save(); APP.render(); };

  // ---------- customer picked an option -> invoice from that option (credit carried as its own line) ----------
  APP.acts.pickOpt = function (ds) {
    const d = APP.doc(ds.id);
    APP.sheet('<h3>Which option?</h3>' + d.options.map((o, i) => '<button class="btn wide" data-act="optWon" data-id="' + esc(d.id) + '" data-i="' + i + '">' + o.key + '. ' + esc(o.name) + ' · ' + C.money(C.optionTotal(d, o)) + '</button>').join(''));
  };
  APP.acts.optWon = function (ds) {
    const q = APP.doc(ds.id), o = q.options[+ds.i], now = APP.now(), b = APP.brand(q);
    q.won = true; q.status = 'won'; q.chosen = o.key; APP.touch(q);
    const inv = { id: C.uid('D'), no: C.nextNo(APP.S, 'invoice', b), type: 'invoice', leadId: q.leadId, brandId: q.brandId, trade: q.trade, date: C.today(now), cust: Object.assign({}, q.cust),
      found: '', charges: o.lines.map(l => Object.assign({}, l)), credit: (!o.noCredit && C.creditAmt(q)) ? Object.assign({}, q.credit) : null, options: [], addons: [], notes: [], pay: q.pay, status: 'draft', sentAt: 0, sends: [], touches: [], payments: [], fromQuote: q.id, created: now, updated: now };
    APP.S.docs[inv.id] = inv; const l = APP.lead(q.leadId); if (l) { l.stage = 'Booked'; APP.touch(l); }
    APP.save(); APP.go('doc', inv.id); APP.toast('Option ' + o.key + ' won. Invoice ' + inv.no + ' is ready.');
  };

  // ---------- payments + receipts. Tips are separate and never credited to a quote or bill. ----------
  APP.acts.markPaid = function (ds) {
    const d = APP.doc(ds.id), bal = C.balance(d);
    APP.sheet('<h3>Mark paid · ' + esc(d.no) + '</h3><div class="muted">Balance ' + C.money(bal) + '</div><label>Amount for the bill $<input id="pyAmt" inputmode="numeric" value="' + bal + '"></label>' +
      '<div class="chips" id="pyM">' + ['Zelle', 'Venmo', 'Cash', 'Card', 'Check', 'Apple Pay'].map((m, i) => '<button class="chip' + (i ? '' : ' on') + '" data-act="pyM" data-x="' + m + '">' + m + '</button>').join('') + '</div>' +
      '<label>Tip $ <span class="muted sm">(kept separate, not applied to the bill)</span><input id="pyTip" inputmode="numeric" placeholder="0"></label><label>Reference <span class="muted sm">(optional)</span><input id="pyRef"></label>' +
      '<button class="btn pri wide mt" data-act="pySave" data-id="' + esc(d.id) + '">Save payment + make receipt</button>');
  };
  APP.acts.pyM = (x, el) => { $$('#pyM .chip').forEach(b => b.classList.remove('on')); el.classList.add('on'); };
  APP.acts.pySave = function (ds) {
    const d = APP.doc(ds.id), amt = C.whole($('#pyAmt').value), tip = C.whole($('#pyTip').value), m = $('#pyM .chip.on').dataset.x;
    if (amt <= 0 && tip <= 0) return APP.toast('Enter an amount.');
    if (amt > C.balance(d)) return APP.toast('That is more than the balance. Put the extra in Tip.');
    d.payments = d.payments || []; d.payments.push({ id: C.uid('P'), at: APP.now(), amt, tip, method: m, ref: $('#pyRef').value.trim() });
    if (C.balance(d) === 0) d.status = 'paid';
    const l = APP.lead(d.leadId); if (l) { if (C.balance(d) === 0) l.stage = 'Paid'; l.log = l.log || []; l.log.push({ at: APP.now(), dir: 'note', ch: 'payment', text: 'Paid ' + C.money(amt) + ' by ' + m + (tip ? ' + ' + C.money(tip) + ' tip' : '') + ' on ' + d.no }); if (d.status === 'paid') C.queueReviewTouch(APP.S, l, APP.now()); APP.touch(l); }
    APP.touch(d); APP.save(); APP.closeSheet(); APP.go('doc', d.id);
    APP.acts.preview({ id: d.id, kind: 'receipt' });
  };
  APP.acts.sendReceipt = function (ds) {
    const d = APP.doc(ds.id);
    APP.sheet('<h3>Send receipt</h3><textarea id="sendMsg" rows="3">' + esc('Hi ' + C.first(d.cust.name) + ', thank you! Here is your receipt for ' + d.no + '.' + (APP.S.me.name ? ' - ' + APP.S.me.name : '')) + '</textarea><div class="col gap mt"><button class="btn pri big" data-act="shareGo" data-kind="receipt" data-id="' + esc(d.id) + '" data-x="cust">Share receipt PDF</button><button class="btn" data-act="shareGo" data-kind="receipt" data-id="' + esc(d.id) + '" data-x="test">Test send (to me)</button></div>');
  };
})();
