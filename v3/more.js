/* More: business, price book, lead capture (request link + QR + CSV), forms (builder + upload), data (export, old app import, sync), first run. */
(function () {
  'use strict';
  const APP = window.APP, C = window.C3, esc = APP.esc, $ = APP.$, $$ = APP.$$;
  const b64 = s => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const unb64 = s => decodeURIComponent(escape(atob(String(s).replace(/-/g, '+').replace(/_/g, '/'))));
  APP.b64 = b64; APP.unb64 = unb64;

  APP.views.more = function () {
    const s = APP.S;
    const item = (v, t, sub) => '<div class="card row" data-act="go" data-v="' + v + '"><div class="grow"><b>' + t + '</b><div class="muted sm">' + sub + '</div></div><span>›</span></div>';
    return '<h2>More</h2>' + item('capture', 'Get leads', 'Request form link and QR per trade, CSV import') + item('pricebook', 'Price book', s.pricebook.length + ' items, starred favorites, good / better / best sets') +
      item('rules', 'Pricing rules', esc(C.money(C.rules(s).labor)) + '/hr · heater check ' + C.money(C.rules(s).heaterCheck.in) + '/' + C.money(C.rules(s).heaterCheck.out) + ' · partner +' + C.rules(s).cushionPct + '%') + item('templates', 'Message templates', 'Quote send, follow-ups, booking, thank-you, missed call') + item('forms', 'Forms', (s.forms || []).length + ' forms. Build one or upload a PDF or photo') + item('settings', 'Business and me', s.brands.map(b => esc(b.name)).join(', ')) +
      item('blocks', 'Blocked time', 'Personal days and limits. Kept off Today, still stops double booking') + item('data', 'Your data', 'Stored on this phone. Export, restore, sync') +
      '<div class="muted sm mt">KEG CRM v' + esc(window.C3_VERSION || '') + ' · Shop: ' + esc(s.tenant.name || s.tenant.id) + '</div>';
  };


  // ---------- Completed: paid jobs, review and referral ask status (nothing is sent from here) ----------
  APP.views.done = function () {
    const c = C.completed(APP.S, APP.now()), chip = (it, which) => '<button class="chip ask ' + it[which].replace(' ', '-') + '" data-act="askCycle" data-lead="' + esc(it.leadId) + '" data-key="' + esc(it.key) + '" data-which="' + which + '">' + (which === 'review' ? 'Review: ' : 'Referral: ') + esc(it[which]) + '</button>';
    let h = '<h2>Completed</h2><section class="tiles two"><div class="tile"><div class="k">Paid, all time</div><div class="tv" id="doneTotal">' + C.money(c.total) + '</div><div class="muted sm">' + c.count + ' job' + (c.count === 1 ? '' : 's') + '</div></div><div class="tile"><div class="k">Paid this month</div><div class="tv" id="doneMonth">' + C.money(c.month) + '</div><div class="muted sm">' + c.monthCount + ' job' + (c.monthCount === 1 ? '' : 's') + '</div></div></section>';
    h += '<div class="muted sm">Ask the same day a job is paid. The button opens Messages with the text ready. You tap Send. Nothing is sent from the app.</div>';
    h += c.items.length ? c.items.map(it => {
      const pending = !it.asked;   // v3.0.8: once an ask is marked asked (any channel) the send button is gone, so a second ask can't go out
      const asked = it.asked;
      const staged = C.reviewTouchOpen(APP.lead(it.leadId));  // v3.0.11: staged one-tap lives on Today; don't offer a second, different text here
      return '<div class="card done" data-key="' + esc(it.key) + '"><div class="row"><div class="grow" data-act="go" data-v="lead" data-id="' + esc(it.leadId) + '"><b>' + esc(it.name) + '</b><div class="muted">' + esc(it.what) + ' · ' + esc(C.niceDay(it.date)) + (it.method ? ' · ' + esc(it.method) : '') + (it.no ? ' · ' + esc(it.no) : '') + '</div></div><div class="amt">' + C.money(it.amt) + '</div></div><div class="chips">' + chip(it, 'review') + chip(it, 'referral') + '</div>' +
        (pending && !staged ? '<button class="btn sm pri wide mt" data-act="askSend" data-key="' + esc(it.key) + '" data-lead="' + esc(it.leadId) + '">Send review + referral ask</button>' : '') +
        (pending && staged ? '<div class="muted sm mt">The review ask is on Today. You tap Send there. Nothing is sent from the app.</div>' : '') +
        (asked ? '<div class="row gap mt"><span class="tag green asklock" data-asked="1">' + esc(it.askLabel) + '</span><button class="lnk grow" data-act="askUndo" data-key="' + esc(it.key) + '" data-lead="' + esc(it.leadId) + '">Undo (marked by mistake)</button></div>' : '') + '</div>';
    }).join('') : '<div class="empty">No paid jobs yet.</div>';
    return h;
  };
  APP.acts.askCycle = function (d) {
    const l = APP.lead(d.lead); if (!l) return; l.asks = l.asks || {}; const a = l.asks[d.key] = l.asks[d.key] || {};
    const it = C.completed(APP.S, APP.now()).items.find(x => x.key === d.key && x.leadId === d.lead); const cur = (it && it[d.which]) || 'not asked';
    a[d.which] = C.ASKS[(C.ASKS.indexOf(cur) + 1) % C.ASKS.length]; APP.touch(l); APP.save(); APP.render();
  };

  APP.acts.askSend = function (d) {
    const lead = APP.lead(d.lead); if (!lead) return;
    const it = C.completed(APP.S, APP.now()).items.find(x => x.key === d.key) || { key: d.key, trade: C.leadTrade(lead), leadId: lead.id };
    if (it.asked) { APP.toast(it.askLabel + '. Undo it first if that was a mistake.'); return; }
    const a = C.reviewAsk(APP.S, lead, it);
    APP._ask = { key: d.key, leadId: lead.id, href: a.href, body: a.body };
    APP.sheet('<h3>Review + referral ask</h3><div class="muted sm">Opens Messages with this text. You tap Send. Nothing is sent from the app.</div>' +
      (a.missing ? '<div class="warn mt">No Google review link yet. Add it once in Message templates so the text includes your link.</div>' : '') +
      '<div class="msgpv" id="askPreview">' + esc(a.body) + '</div>' +
      '<button class="btn pri wide mt" data-act="askOpen">Open Messages</button>' +
      (a.missing ? '<button class="btn wide mt" data-act="go" data-v="templates">Add review link</button>' : '') +
      (lead.phone ? '' : '<div class="muted sm mt">No phone on file. The text is still ready to copy.</div>'));
  };
  APP.acts.askOpen = function () {
    const a = APP._ask; if (!a) return;
    const lead = APP.lead(a.leadId); if (!lead) return;
    const cur = C.completed(APP.S, APP.now()).items.find(x => x.key === a.key);
    if (cur && cur.asked) { APP.closeSheet(); APP.render(); APP.toast(cur.askLabel + '. Not sent again.'); return; }
    APP.open(a.href);
    C.markAsked(lead, a.key, APP.now(), a.body);
    APP.save(); APP.closeSheet(); APP.render(); APP.toast('Marked as asked. Undo is on the card.');
  };
  APP.acts.askUndo = function (d) {
    const lead = APP.lead(d.lead); if (!lead) return;
    C.undoAsked(lead, d.key); APP.save(); APP.render(); APP.toast('Ask undone. Nothing was sent.');
  };
  // ---------- Blocked time (personal days stay off Today but still block booking) + standing limits ----------
  APP.views.blocks = function () {
    const S = APP.S, L = C.limits(S), bl = C.blocks(S).slice().sort((a, b) => a.date < b.date ? -1 : 1);
    return '<button class="back" data-act="back" data-v="more">‹ More</button><h2>Blocked time</h2><div class="muted sm">Personal days and appointments. They never show on Today. Booking a job on top of one warns you.</div>' +
      (bl.length ? bl.map((n, i) => '<div class="card row"><div class="grow"><b>' + esc(C.niceDay(n.date)) + '</b><div class="muted">' + esc(n.text || 'Blocked') + ' · ' + (n.all_day || !n.start ? 'all day' : esc(C.clock(n.start) + ' to ' + C.clock(n.end || ''))) + '</div></div><button class="x" data-act="blockDel" data-i="' + C.blocks(S).indexOf(n) + '" aria-label="Remove">×</button></div>').join('') : '<div class="empty">Nothing blocked.</div>') +
      '<div class="card"><div class="k">Block time off</div><label>Day<input id="blD" type="date" value="' + C.addDays(C.today(APP.now()), 1) + '"></label><label>From <span class="muted sm">(blank = all day)</span><input id="blS" type="time"></label><label>To<input id="blE" type="time"></label><label>What <span class="muted sm">(only you see this)</span><input id="blT" placeholder="Personal"></label><button class="btn pri wide mt" data-act="blockAdd">Block it</button></div>' +
      '<div class="card"><div class="k">Standing limits</div><div class="muted">No work before ' + esc(C.clock(L.noBefore)) + ' (school run).</div><div class="muted">' + (L.oneCar ? 'One truck: no two jobs at once, and ' + L.gapMins + ' minutes to drive between them.' : 'Two jobs may overlap.') + '</div></div>';
  };
  APP.acts.blockAdd = function () {
    const date = $('#blD').value; if (!date) return APP.toast('Pick a day.');
    const s = $('#blS').value, e = $('#blE').value, n = { date, kind: 'busy', text: $('#blT').value.trim() || 'Personal' };
    if (s) { n.start = s; if (e) n.end = e; } else n.all_day = true;
    APP.S.settings.scheduleNotes = C.blocks(APP.S).concat([n]); APP.save(); APP.render(); APP.toast('Blocked.');
  };
  APP.acts.blockDel = function (d) { const a = C.blocks(APP.S).slice(); a.splice(+d.i, 1); APP.S.settings.scheduleNotes = a; APP.save(); APP.render(); };

  // ---------- business + me ----------
  APP.views.settings = function () {
    const s = APP.S;
    return '<button class="back" data-act="back" data-v="more">‹ More</button><h2>Business and me</h2><div class="card"><div class="k">You</div><label>Your name<input data-me="name" value="' + esc(s.me.name) + '"></label><label>Your own cell <span class="muted sm">(sends to this number are logged as TEST)</span><input data-me="phone" type="tel" value="' + esc(s.me.phone) + '"></label><label>Your email<input data-me="email" value="' + esc(s.me.email) + '"></label></div>' +
      s.brands.map((b, i) => '<div class="card"><div class="k">Brand ' + (i + 1) + ' · ' + esc(b.trade) + '</div>' + [['name', 'Name'], ['area', 'Area'], ['phone', 'Phone'], ['email', 'Email'], ['pay', 'How to pay'], ['prefix', 'Number prefix']].map(([k, t]) => '<label>' + t + '<input data-br="' + i + '" data-k="' + k + '" value="' + esc(b[k] || '') + '"></label>').join('') +
        (/knockout/i.test(b.name) ? '<div class="muted sm">No partner line on Knockout.</div>' : '<label class="row gap"><input type="checkbox" data-br="' + i + '" data-k="partner"' + (b.partner ? ' checked' : '') + '> Show the New Era partner line on options of $1,000 or more</label>') + '</div>').join('') +
      '<button class="btn" data-act="addBrand">+ Brand / trade</button>' +
      '<div class="card mt"><div class="k">Plan <span class="muted sm">(placeholder, nothing is charged)</span></div><div>Local: ' + esc(s.settings.plans.local) + ' · Hosted sync: ' + esc(s.settings.plans.hosted) + '</div></div>';
  };
  document.addEventListener('input', e => {
    const t = e.target; if (APP.view !== 'settings') return;
    if (t.dataset.me) APP.S.me[t.dataset.me] = t.value.trim();
    else if (t.dataset.br != null) { const b = APP.S.brands[+t.dataset.br]; b[t.dataset.k] = t.type === 'checkbox' ? t.checked : t.value; if (/knockout/i.test(b.name)) b.partner = false; }
    else return; clearTimeout(APP._ss); APP._ss = setTimeout(() => APP.save(), 300);
  });
  document.addEventListener('change', e => { if (APP.view === 'settings' && e.target.type === 'checkbox') { const b = APP.S.brands[+e.target.dataset.br]; b.partner = e.target.checked && !/knockout/i.test(b.name); APP.save(); } });
  APP.acts.addBrand = function () {
    const tr = prompt('Trade (hvac, plumbing, electrical, roofing, solar, landscaping, cleaning, pest, pool, handyman...)', 'electrical'); if (!tr) return;
    APP.S.brands.push({ id: C.uid('B'), trade: tr.toLowerCase().trim(), name: 'New brand', area: '', phone: '', email: '', partner: false }); APP.save(); APP.render();
  };

  // ---------- price book ----------
  APP.views.pricebook = function () {
    const tr = APP.pbTrade || 'all', items = APP.S.pricebook.filter(p => tr === 'all' || p.trade === tr);
    const trades = Array.from(new Set(APP.S.pricebook.map(p => p.trade).concat(APP.S.brands.map(b => b.trade))));
    return '<button class="back" data-act="back" data-v="more">‹ More</button><div class="bar"><h2 class="grow">Price book</h2><button class="btn pri" data-act="pbEdit">+ Item</button></div><div class="chips">' + ['all'].concat(trades).map(t => '<button class="chip' + (tr === t ? ' on' : '') + '" data-act="pbTrade" data-x="' + esc(t) + '">' + esc(t) + '</button>').join('') + '</div>' +
      '<div class="muted sm">Tap ★ to star a favorite. Put [brackets] in a name to fill in the blank. Give items the same set and a Good, Better or Best tier for a 3-option quote in one tap.</div>' +
      items.map(p => '<div class="card row"><button class="star' + (p.star ? ' on' : '') + '" data-act="pbStar" data-id="' + esc(p.id) + '">★</button><div class="grow" data-act="pbEdit" data-id="' + esc(p.id) + '"><b>' + esc(p.name) + '</b><div class="muted sm">' + esc([p.trade, p.set ? p.set + ' · ' + (p.tier || '') : '', p.desc].filter(Boolean).join(' · ')) + '</div></div><div class="amt">' + C.money(p.amt) + '</div></div>').join('');
  };
  APP.acts.pbTrade = d => { APP.pbTrade = d.x; APP.render(); };
  APP.acts.pbStar = d => { const p = APP.S.pricebook.find(x => x.id === d.id); p.star = !p.star; APP.save(); APP.render(); };
  APP.acts.pbEdit = function (ds) {
    const p = ds.id ? APP.S.pricebook.find(x => x.id === ds.id) : { id: '', trade: (APP.S.brands[0] || {}).trade || 'hvac', name: '', desc: '', amt: '', set: '', tier: '', deposit: '' };
    APP.sheet('<h3>' + (ds.id ? 'Edit item' : 'New item') + '</h3>' + [['name', 'Name'], ['desc', 'Description'], ['amt', 'Price $'], ['trade', 'Trade'], ['set', 'Set (for good/better/best)'], ['deposit', 'Deposit $']].map(([k, t]) => '<label>' + t + '<input data-pb="' + k + '" value="' + esc(p[k] == null ? '' : p[k]) + '"' + (k === 'amt' || k === 'deposit' ? ' inputmode="numeric"' : '') + '></label>').join('') +
      '<label>Tier<select data-pb="tier">' + ['', 'Good', 'Better', 'Best'].map(t => '<option' + (p.tier === t ? ' selected' : '') + '>' + t + '</option>').join('') + '</select></label><label>Kind<select data-pb="kind">' + [['', 'Charge or option'], ['diagnostic', 'Diagnostic / trip (goes on the invoice part)']].map(([v, t]) => '<option value="' + v + '"' + ((p.kind || '') === v ? ' selected' : '') + '>' + t + '</option>').join('') + '</select></label>' +
      '<div class="row gap mt"><button class="btn pri grow" data-act="pbSave" data-id="' + esc(p.id) + '">Save</button>' + (ds.id ? '<button class="btn" data-act="pbDel" data-id="' + esc(p.id) + '">Delete</button>' : '') + '</div>');
  };
  APP.acts.pbSave = function (ds) {
    let p = ds.id ? APP.S.pricebook.find(x => x.id === ds.id) : null; if (!p) { p = { id: C.uid('PB') }; APP.S.pricebook.push(p); }
    $$('.sheet-card [data-pb]').forEach(i => { p[i.dataset.pb] = (i.dataset.pb === 'amt' || i.dataset.pb === 'deposit') ? C.whole(i.value) : i.value.trim(); });
    APP.save(); APP.closeSheet(); APP.render();
  };
  APP.acts.pbDel = d => { if (!confirm('Delete this item?')) return; APP.S.pricebook = APP.S.pricebook.filter(x => x.id !== d.id); APP.save(); APP.closeSheet(); APP.render(); };

  // ---------- lead capture: per-trade request form link + QR, CSV import ----------
  APP.requestLink = function (b) {
    const sync = STORE.Hosted.cfg();
    const info = { n: b.name, p: b.phone, e: b.email || '', a: b.area || '', tr: b.trade, c: b.color || '', t: APP.S.tenant.id, u: sync && sync.url ? sync.url : '' };
    return location.origin + location.pathname.replace(/[^/]*$/, '') + 'request.html#r=' + b64(JSON.stringify(info));
  };
  APP.views.capture = function () {
    let h = '<button class="back" data-act="back" data-v="more">‹ More</button><h2>Get leads</h2><div class="muted sm">Share a request link or QR on your truck, flyers, Google profile or Facebook. Requests come to your phone as a text' + (STORE.Hosted.on() ? ' and land here as new leads' : '') + '. The new-lead timer starts when they land.</div>';
    APP.S.brands.forEach((b, i) => {
      const link = APP.requestLink(b);
      h += '<div class="card"><div class="k">' + esc(b.name) + ' · ' + esc(b.trade) + '</div><div class="qr" id="qr' + i + '"></div><input readonly value="' + esc(link) + '" class="mono"><div class="row gap"><button class="btn grow" data-act="copyLink" data-x="' + esc(link) + '">Copy link</button><a class="btn grow" href="' + esc(link) + '" target="_blank" rel="noopener">Open form</a></div></div>';
    });
    h += '<div class="card"><div class="k">Import leads from a CSV</div><div class="muted sm">Any spreadsheet with name, phone, email or address columns. Duplicates (same phone or email) are skipped.</div><input type="file" id="csvFile" accept=".csv,text/csv"><div id="csvOut"></div></div>';
    APP.after = () => {
      APP.S.brands.forEach((b, i) => { try { const q = qrcode(0, 'M'); q.addData(APP.requestLink(b)); q.make(); $('#qr' + i).innerHTML = q.createSvgTag({ cellSize: 4, margin: 2, scalable: true }); } catch (e) { $('#qr' + i).textContent = 'QR unavailable'; } });
      $('#csvFile').onchange = async e => { const f = e.target.files[0]; if (!f) return; APP.csvRows = C.csvLeads(await f.text()); const s = APP.csvSplit(APP.csvRows); $('#csvOut').innerHTML = '<div class="mt">' + s.add.length + ' new, ' + s.dup.length + ' already here.</div>' + (s.add.length ? '<button class="btn pri wide mt" data-act="csvGo">Add ' + s.add.length + ' leads</button>' : ''); };
    };
    return h;
  };
  APP.csvSplit = function (rows) {
    const ph = new Set(APP.leadsList().map(l => C.digits(l.phone)).filter(x => x.length === 10)), em = new Set(APP.leadsList().map(l => (l.email || '').toLowerCase()).filter(Boolean));
    const add = [], dup = [];
    rows.forEach(r => { const d = C.digits(r.phone), e = (r.email || '').toLowerCase(); if ((d.length === 10 && ph.has(d)) || (e && em.has(e))) dup.push(r); else { add.push(r); if (d) ph.add(d); if (e) em.add(e); } });
    return { add, dup };
  };
  APP.acts.csvGo = function () { const s = APP.csvSplit(APP.csvRows || []); s.add.forEach(r => APP.newLead({ name: r.name, phone: C.prettyPhone(r.phone), email: r.email, address: r.address, source: r.source, notes: r.notes, isNew: false })); APP.save(); APP.toast('Added ' + s.add.length + ' leads.'); APP.go('leads'); };
  APP.acts.copyLink = async d => { try { await navigator.clipboard.writeText(d.x); APP.toast('Link copied.'); } catch (e) { APP.toast('Copy failed. Press and hold the link.'); } };

  // ---------- forms: build one, or upload a PDF/photo and place fill-in fields on it ----------
  APP.views.forms = function () {
    return '<button class="back" data-act="back" data-v="more">‹ More</button><div class="bar"><h2 class="grow">Forms</h2></div><div class="row gap"><button class="btn pri grow" data-act="formNew">+ Build a form</button><label class="btn grow">Upload PDF or photo<input type="file" id="formUp" accept="application/pdf,image/*" class="hide"></label></div>' +
      '<div class="muted sm mt">Uploaded forms: tap the page to drop a field where the customer or you fill in. Fill it on the job and share it as a PDF.</div>' +
      ((APP.S.forms || []).map(f => '<div class="card row"><div class="grow" data-act="go" data-v="formfill" data-id="' + esc(f.id) + '"><b>' + esc(f.name) + '</b><div class="muted sm">' + (f.pages ? f.pages.length + ' page' + (f.pages.length > 1 ? 's' : '') + ' · ' : '') + f.fields.length + ' fields</div></div><button class="btn sm" data-act="formEdit" data-id="' + esc(f.id) + '">Edit</button></div>').join('') || '<div class="empty">No forms yet.</div>');
  };
  document.addEventListener('change', async e => {
    if (e.target.id !== 'formUp') return; const f = e.target.files[0]; if (!f) return;
    APP.toast('Reading ' + f.name + '...');
    try { const pages = await APP.fileToPages(f); const form = { id: C.uid('F'), name: f.name.replace(/\.[^.]+$/, ''), pages: [], fields: [], created: APP.now() };
      for (let i = 0; i < pages.length; i++) { const k = 'form:' + APP.S.tenant.id + ':' + form.id + ':' + i; await STORE.fput(k, pages[i].url); form.pages.push({ key: k, w: pages[i].w, h: pages[i].h }); }
      APP.S.forms.push(form); APP.save(); APP.formPage = 0; APP.go('formedit', form.id);
    } catch (err) { APP.toast('Could not read that file: ' + err.message); }
  });
  APP.fileToPages = async function (file) {
    if (/pdf/.test(file.type) || /\.pdf$/i.test(file.name)) {
      pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdfjs.worker.min.js';
      const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise, out = [];
      for (let i = 1; i <= Math.min(pdf.numPages, 10); i++) { const pg = await pdf.getPage(i), vp = pg.getViewport({ scale: 1.6 }), cv = document.createElement('canvas'); cv.width = vp.width; cv.height = vp.height; await pg.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise; out.push({ url: cv.toDataURL('image/jpeg', 0.85), w: vp.width, h: vp.height }); }
      return out;
    }
    const url = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); });
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const sc = Math.min(1, 1600 / Math.max(img.width, img.height)), cv = document.createElement('canvas'); cv.width = img.width * sc; cv.height = img.height * sc; cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
    return [{ url: cv.toDataURL('image/jpeg', 0.85), w: cv.width, h: cv.height }];
  };
  APP.acts.formNew = function () {
    const f = { id: C.uid('F'), name: 'New form', pages: null, fields: [{ id: 'f1', label: 'Customer name', type: 'text' }, { id: 'f2', label: 'Address', type: 'text' }, { id: 'f3', label: 'Work done', type: 'long' }, { id: 'f4', label: 'Customer signature', type: 'sign' }, { id: 'f5', label: 'Date', type: 'date' }], created: APP.now() };
    APP.S.forms.push(f); APP.save(); APP.go('formedit', f.id);
  };
  APP.acts.formEdit = d => APP.go('formedit', d.id);
  APP.views.formedit = function (id) {
    const f = (APP.S.forms || []).find(x => x.id === id); if (!f) return '<div class="empty">Not found.</div>';
    let h = '<button class="back" data-act="back" data-v="forms">‹ Forms</button><input id="fmName" class="h2in" value="' + esc(f.name) + '">';
    if (f.pages) {
      const pi = APP.formPage || 0;
      h += '<div class="muted sm">Tap the page where a field goes.</div>' + (f.pages.length > 1 ? '<div class="chips">' + f.pages.map((p, i) => '<button class="chip' + (i === pi ? ' on' : '') + '" data-act="fmPage" data-x="' + i + '">Page ' + (i + 1) + '</button>').join('') + '</div>' : '') +
        '<div class="fpage" id="fpage" data-id="' + esc(f.id) + '"><img id="fimg" alt="form page">' + f.fields.filter(x => x.page === pi).map(x => '<div class="fbox" style="left:' + (x.x * 100) + '%;top:' + (x.y * 100) + '%;width:' + (x.w * 100) + '%" data-act="fmField" data-id="' + esc(x.id) + '">' + esc(x.label) + '</div>').join('') + '</div>';
      APP.after = async () => { $('#fimg').src = await STORE.fget(f.pages[pi].key); $('#fpage').onclick = ev => { if (ev.target.closest('.fbox')) return; const r = ev.currentTarget.getBoundingClientRect(); APP.fmDrop(f, pi, (ev.clientX - r.left) / r.width, (ev.clientY - r.top) / r.height); }; };
    }
    h += '<h3 class="sec">Fields</h3>' + f.fields.map(x => '<div class="card row"><div class="grow" data-act="fmField" data-id="' + esc(x.id) + '"><b>' + esc(x.label) + '</b> <span class="muted sm">' + esc(x.type) + (f.pages ? ' · page ' + ((x.page || 0) + 1) : '') + '</span></div></div>').join('');
    if (!f.pages) h += '<button class="btn" data-act="fmAdd">+ Field</button>';
    h += '<div class="row gap mt"><button class="btn pri grow" data-act="go" data-v="formfill" data-id="' + esc(f.id) + '">Fill it out</button><button class="btn" data-act="fmDel" data-id="' + esc(f.id) + '">Delete form</button></div>';
    return h;
  };
  APP.tabOf.formedit = 'more';
  document.addEventListener('input', e => { if (e.target.id === 'fmName') { const f = APP.S.forms.find(x => x.id === APP.arg); f.name = e.target.value; clearTimeout(APP._fs); APP._fs = setTimeout(() => APP.save(), 300); } });
  APP.acts.fmPage = d => { APP.formPage = +d.x; APP.render(); };
  APP.fmDrop = function (f, page, x, y) {
    APP.fieldSheet(f, { id: C.uid('fd'), label: '', type: 'text', page, x: Math.max(0, Math.min(0.95, x)), y: Math.max(0, Math.min(0.97, y - 0.012)), w: 0.3 }, true);
  };
  APP.acts.fmAdd = () => { const f = APP.S.forms.find(x => x.id === APP.arg); APP.fieldSheet(f, { id: C.uid('fd'), label: '', type: 'text' }, true); };
  APP.acts.fmField = d => { const f = APP.S.forms.find(x => x.id === APP.arg); APP.fieldSheet(f, f.fields.find(x => x.id === d.id), false); };
  APP.fieldSheet = function (f, fd, isNew) {
    APP.sheet('<h3>' + (isNew ? 'New field' : 'Field') + '</h3><label>Label<input id="fdL" value="' + esc(fd.label) + '" placeholder="Customer name"></label><label>Type<select id="fdT">' + [['text', 'Text'], ['long', 'Long text'], ['date', 'Date'], ['check', 'Checkbox'], ['sign', 'Signature line'], ['money', 'Dollar amount']].map(([v, t]) => '<option value="' + v + '"' + (fd.type === v ? ' selected' : '') + '>' + t + '</option>').join('') + '</select></label>' +
      (fd.page != null ? '<label>Width<input id="fdW" type="range" min="5" max="90" value="' + Math.round((fd.w || 0.3) * 100) + '"></label>' : '') + '<div class="row gap mt"><button class="btn pri grow" id="fdOk">Save</button>' + (isNew ? '' : '<button class="btn" id="fdDel">Remove</button>') + '</div>', c => {
      $('#fdL').focus();
      $('#fdOk').onclick = () => { fd.label = $('#fdL').value.trim() || 'Field'; fd.type = $('#fdT').value; if ($('#fdW')) fd.w = +$('#fdW').value / 100; if (isNew) f.fields.push(fd); APP.save(); APP.closeSheet(); APP.render(); };
      if ($('#fdDel')) $('#fdDel').onclick = () => { f.fields = f.fields.filter(x => x !== fd); APP.save(); APP.closeSheet(); APP.render(); };
    });
  };
  APP.acts.fmDel = d => { if (!confirm('Delete this form?')) return; APP.S.forms = APP.S.forms.filter(x => x.id !== d.id); APP.save(); APP.go('forms'); };
  APP.views.formfill = function (id) {
    const f = (APP.S.forms || []).find(x => x.id === id); if (!f) return '<div class="empty">Not found.</div>';
    const inp = x => x.type === 'check' ? '<input type="checkbox" data-ff="' + esc(x.id) + '">' : x.type === 'long' ? '<textarea rows="3" data-ff="' + esc(x.id) + '"></textarea>' : '<input data-ff="' + esc(x.id) + '"' + (x.type === 'date' ? ' type="date"' : x.type === 'money' ? ' inputmode="numeric"' : '') + (x.type === 'sign' ? ' placeholder="Type full name to sign" class="sig"' : '') + '>';
    let h = '<button class="back" data-act="back" data-v="forms">‹ Forms</button><h2>' + esc(f.name) + '</h2><label>For lead<select id="ffLead"><option value="">(none)</option>' + APP.leadsList().sort((a, b) => (b.updated || 0) - (a.updated || 0)).slice(0, 200).map(l => '<option value="' + esc(l.id) + '">' + esc(l.name) + '</option>').join('') + '</select></label>';
    h += f.fields.map(x => '<label>' + esc(x.label) + (f.pages ? ' <span class="muted sm">p' + ((x.page || 0) + 1) + '</span>' : '') + inp(x) + '</label>').join('');
    h += '<div class="row gap mt"><button class="btn grow" data-act="ffPdf" data-id="' + esc(f.id) + '" data-x="preview">Preview PDF</button><button class="btn pri grow" data-act="ffPdf" data-id="' + esc(f.id) + '">Share PDF</button></div>';
    return h;
  };
  APP.formPdf = async function (f, vals) {
    const { jsPDF } = window.jspdf; let pdf;
    if (f.pages) {
      for (let i = 0; i < f.pages.length; i++) {
        const p = f.pages[i], w = 612, h = Math.round(612 * p.h / p.w);
        if (!pdf) pdf = new jsPDF({ unit: 'pt', format: [w, h] }); else pdf.addPage([w, h]);
        pdf.addImage(await STORE.fget(p.key), 'JPEG', 0, 0, w, h);
        pdf.setFont('helvetica', 'normal'); pdf.setTextColor(10, 40, 120);
        f.fields.filter(x => (x.page || 0) === i).forEach(x => { const v = vals[x.id]; if (v === '' || v == null || v === false) return; const fs = Math.max(8, Math.min(14, h * 0.016)); pdf.setFontSize(x.type === 'sign' ? fs + 2 : fs); if (x.type === 'sign') pdf.setFont('helvetica', 'oblique'); pdf.text(x.type === 'check' ? 'X' : x.type === 'money' ? C.money(v) : String(v), x.x * w + 2, x.y * h + fs, { maxWidth: x.w * w }); pdf.setFont('helvetica', 'normal'); });
      }
    } else {
      pdf = new jsPDF({ unit: 'pt', format: 'letter' }); let y = 60; const b = APP.S.brands[0] || {};
      pdf.setFont('helvetica', 'bold'); pdf.setFontSize(17); pdf.text(b.name || '', 50, y); y += 18; pdf.setFontSize(12); pdf.text(f.name, 50, y); y += 26;
      f.fields.forEach(x => { const v = vals[x.id]; pdf.setFont('helvetica', 'bold'); pdf.setFontSize(9); pdf.setTextColor(90); pdf.text(x.label, 50, y); y += 13; pdf.setTextColor(17); pdf.setFont('helvetica', x.type === 'sign' ? 'oblique' : 'normal'); pdf.setFontSize(11);
        const lines = pdf.splitTextToSize(x.type === 'check' ? (v ? 'Yes' : 'No') : x.type === 'money' ? C.money(v) : String(v || ' '), 510); pdf.text(lines, 50, y); y += lines.length * 14 + 4; pdf.setDrawColor(200); pdf.line(50, y - 10, 562, y - 10); y += 8; if (y > 730) { pdf.addPage(); y = 60; } });
    }
    return pdf.output('blob');
  };
  APP.acts.ffPdf = async function (ds) {
    const f = APP.S.forms.find(x => x.id === ds.id), vals = {}; $$('[data-ff]').forEach(i => { vals[i.dataset.ff] = i.type === 'checkbox' ? i.checked : i.value; });
    const blob = await APP.formPdf(f, vals), file = new File([blob], f.name.replace(/[^A-Za-z0-9]+/g, '-') + '.pdf', { type: 'application/pdf' }); APP.lastForm = { size: blob.size, name: file.name };
    if (ds.x === 'preview') { const u = URL.createObjectURL(blob); APP.sheet('<h3>Preview</h3><iframe class="pdfv" src="' + u + '"></iframe><a class="btn wide mt" href="' + u + '" target="_blank">Open full screen</a>'); return; }
    const lid = $('#ffLead').value, l = lid && APP.lead(lid); if (l) { l.log = l.log || []; l.log.push({ at: APP.now(), dir: 'note', ch: 'form', text: 'Form: ' + f.name + ' (PDF made)' }); APP.touch(l); APP.save(); }
    // the share sheet has to open from its own tap on iPhone, so the PDF is made first, then shared from this button
    APP._formFile = file;
    APP.sheet('<h3>Form PDF ready</h3><div class="muted sm">' + esc(file.name) + '</div><button class="btn pri wide mt" id="ffShare">Share PDF</button>', c => { $('#ffShare').onclick = () => { if (navigator.canShare && navigator.canShare({ files: [file] }) && !window.C3_TEST) navigator.share({ files: [file], title: f.name }).catch(() => {}); else { const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; if (!window.C3_TEST) a.click(); } APP.closeSheet(); }; });
    APP.toast('Form PDF ready.');
  };

  // ---------- data: export, import, old app, hosted sync ----------
  APP.views.data = function () {
    const s = APP.S, m = s.migration, sync = STORE.Hosted.cfg();
    let h = '<button class="back" data-act="back" data-v="more">‹ More</button><h2>Your data</h2><div class="card"><div class="k">On this phone</div><div>' + Object.keys(s.leads).length + ' leads · ' + Object.keys(s.docs).length + ' quotes and invoices · ' + s.pricebook.length + ' price book items · ' + (s.forms || []).length + ' forms</div><div class="muted sm">Your data stays on this phone. Only you see it.</div>' +
      '<div class="row gap mt"><button class="btn grow" data-act="exportData">Export backup (JSON)</button><button class="btn grow" data-act="exportCsv">Export CSV</button></div><div class="row gap mt"><label class="btn grow">Restore from backup<input type="file" id="impFile" accept=".json,application/json" class="hide"></label></div></div>';
    if (m) h += '<div class="card"><div class="k">Brought in from the old app</div><div class="muted sm">' + esc(C.stampOf(m.at)) + ' · ' + Object.entries(m.counts).map(([k, v]) => v + ' ' + k).join(', ') + '</div></div>';
    h += '<div class="card"><div class="k">Old app</div><div class="muted sm">' + (APP.oldConn() || APP.oldLocal() ? 'Found your old app on this phone. Pulling again only reads it; it never changes the old app.' : 'Old app not signed in on this phone.') + '</div>' + (APP.oldConn() || APP.oldLocal() ? '<button class="btn mt" data-act="reimport">Pull from old app again</button>' : '') + '</div>';
    h += '<div class="card"><div class="k">Sync across devices <span class="muted sm">(optional, ' + esc(s.settings.plans.hosted) + ' placeholder)</span></div>' +
      (sync && sync.url ? '<div>On · last pull ' + esc(sync.lastPull ? C.stampOf(sync.lastPull) : 'never') + '</div><div class="row gap mt"><button class="btn grow" data-act="syncNow">Sync now</button><button class="btn grow" data-act="restoreLink">Restore link for a new phone</button></div><button class="lnk" data-act="checkReplies">Check email replies</button>' :
        '<div class="muted sm">Off. Turn on to keep your shop backed up by us and restore on any phone with no setup.</div><label>Sync address<input id="syncUrl" placeholder="https://script.google.com/macros/s/.../exec"></label><button class="btn mt" data-act="syncOn">Turn on</button>') + '</div>';
    h += '<div class="card"><div class="k">Shops on this phone</div>' + STORE.tenants().map(t => '<div class="row"><span class="grow">' + esc(t) + (t === s.tenant.id ? ' (open)' : '') + '</span>' + (t !== s.tenant.id ? '<button class="btn sm" data-act="switchShop" data-x="' + esc(t) + '">Open</button>' : '') + '</div>').join('') + '<div class="muted sm">Each shop\'s data is kept apart.</div></div>';
    APP.after = () => { $('#impFile') && ($('#impFile').onchange = async e => { try { const ns = STORE.parseImport(await e.target.files[0].text()); if (!confirm('Replace this phone\'s copy of ' + ns.tenant.id + ' with the file?')) return; STORE.save(ns); STORE.open(ns.tenant.id); APP.S = ns; APP.ensure(); APP.go('money'); APP.toast('Restored.'); } catch (err) { APP.toast(err.message); } }); };
    return h;
  };
  APP.acts.exportData = function () { const blob = new Blob([STORE.exportJSON(APP.S)], { type: 'application/json' }), a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'keg-crm-' + APP.S.tenant.id + '-' + C.today(APP.now()) + '.json'; APP.lastExport = blob.size; if (!window.C3_TEST) { document.body.appendChild(a); a.click(); a.remove(); } APP.toast('Backup file saved.'); };
  APP.acts.switchShop = d => { const s = STORE.open(d.x); if (s) { APP.S = s; APP.ensure(); APP.go('money'); } };

  // the old app lives at the same address, so its sign-in and data are readable here (read-only)
  /* Same-origin old-app owner session (mtf_cfg). Read-only: never write mtf_cfg from v3, so a Knockout compare link cannot clobber Bee's sign-in. */
  APP.oldConn = function () { try { const c = JSON.parse(localStorage.getItem('mtf_cfg') || 'null'); return c && c.api && c.key ? { api: c.api, key: c.key, rep: c.rep || '' } : null; } catch (e) { return null; } };
  /* Local old-app data counts as a saved session only when it actually has leads. A new visitor who only peeked at the old app still gets fresh setup. */
  APP.oldLocal = function () { try { const raw = localStorage.getItem('mt_crm'); if (!raw) return false; const crm = JSON.parse(raw); const leads = crm && crm.leads; const n = leads ? (Array.isArray(leads) ? leads.length : Object.keys(leads).length) : 0; return n > 0; } catch (e) { return false; } };
  APP.unb64 = function (s) { return decodeURIComponent(escape(atob(String(s).replace(/-/g, '+').replace(/_/g, '/')))); };
  /* The old app's owner restore (#owner={a,k}) and setup (#setup={api,key,rep}) links. Wipe the hash as soon as it is read. */
  APP.parseOwnerHash = function (hash) {
    const h = String(hash || '');
    let m = /(?:#|&)owner=([A-Za-z0-9_\-]+)/.exec(h);
    if (m) { try { const j = JSON.parse(APP.unb64(m[1])); const api = j.a || j.api, key = j.k || j.key; if (api && key) return { api: api, key: key, rep: j.rep || '', kind: 'owner' }; } catch (e) { return null; } }
    m = /(?:#|&)setup=([A-Za-z0-9_\-]+)/.exec(h);
    if (m) { try { const j = JSON.parse(APP.unb64(m[1])); const api = j.api || j.a, key = j.key || j.k; if (api && key) return { api: api, key: key, rep: j.rep || '', kind: 'setup' }; } catch (e) { return null; } }
    return null;
  };
  APP.wipeHash = function () { try { history.replaceState(null, '', location.pathname + (location.search || '')); } catch (e) {} };
  APP.shopIdentity = function (data, conn) {
    const J = (x, d) => { try { return typeof x === 'string' ? (JSON.parse(x) || d) : (x || d); } catch (e) { return d; } };
    const shop = J(data && data.mtf_shop, {});
    const biz = J(data && data.mt_biz, {});
    const meRaw = J(data && data.mt_me, null);
    const packs = (biz && biz.packs) || {};
    const ko = !!(packs.plumbing && packs.plumbing.on) && !(packs.hvac && packs.hvac.on) && /knockout/i.test(String((shop && shop.name) || (biz && (biz.profiles && biz.profiles.plumbing && biz.profiles.plumbing.name) || biz.name) || ''));
    const name = (shop && shop.name) || (biz && biz.profiles && ((ko && biz.profiles.plumbing && biz.profiles.plumbing.name) || (biz.profiles.hvac && biz.profiles.hvac.name))) || (biz && biz.name) || '';
    let meName = '', mePhone = '', meEmail = '';
    if (meRaw && typeof meRaw === 'object' && !Array.isArray(meRaw)) { meName = meRaw.name || ''; mePhone = meRaw.phone || ''; meEmail = meRaw.email || ''; }
    const reps = (biz && biz.reps) || [];
    const rid = typeof meRaw === 'string' ? meRaw : (meRaw && meRaw.id) || '';
    const rep = reps.find(x => x && (x.id === rid || (conn && conn.rep && x.name === conn.rep))) || reps[0] || null;
    if (rep) { meName = meName || rep.name || ''; mePhone = mePhone || rep.phone || ''; meEmail = meEmail || rep.email || ''; }
    if (conn && conn.rep && !meName) meName = conn.rep;
    const tenant = ko || /knockout/i.test(name) ? 'knockout' : 'bees';
    return { tenant: tenant, shop: name, me: { name: meName, phone: mePhone, email: meEmail } };
  };
  APP.importOld = async function (silent, conn, opts) {
    opts = opts || {};
    let data = null, app = '';
    const c = conn || APP.oldConn();
    if (c) { try { const r = await fetch(c.api, { method: 'POST', body: JSON.stringify({ action: 'getProfile', key: c.key }), headers: { 'Content-Type': 'text/plain;charset=utf-8' } }); const j = await r.json(); if (j && j.ok && j.profile && j.profile.data) { data = j.profile.data; app = j.profile.app || ''; } } catch (e) {} }
    if (!data && !conn && APP.oldLocal()) { data = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (/^mtf?_/.test(k)) data[k] = localStorage.getItem(k); } app = 'local'; }
    if (!data && conn && opts.blank) data = { mtf_shop: JSON.stringify({ name: opts.blank }) };   // verified owner whose shop has no saved data yet: open it empty, same session
    if (!data) throw new Error('Old app not found');
    const ident = APP.shopIdentity(data, c);
    const tenant = opts.tenant || ident.tenant || (APP.S && !opts.asNew && APP.S.tenant.id) || 'bees';
    const r = C.migrate(data, { tenant: tenant, now: APP.now(), app: app });
    const s = r.state;
    if (APP.S && !opts.asNew && APP.S.tenant.id === tenant) { // re-pull: only adds leads and docs this phone does not have yet. Never overwrites v3 work.
      const keep = APP.S; let nl = 0, nd = 0;
      Object.values(s.leads).forEach(l => { if (!keep.leads[l.id]) { keep.leads[l.id] = l; nl++; } });
      // the server may have ended a quote (replaced, closed, void) or removed a queued text since this phone last pulled. Only those safe, one-way changes are copied.
      let ne = 0, ng = 0; const DEAD = ['superseded', 'closed', 'void'];
      Object.values(s.docs).forEach(d => { const k = keep.docs[d.id]; if (!k || (k.payments || []).length || k.won) return;
        if (DEAD.includes(d.status) && !DEAD.includes(k.status)) { k.status = d.status; if (d.supersededBy) k.supersededBy = d.supersededBy; if (d.closedReason) k.closedReason = d.closedReason; ne++; }
        if (!DEAD.includes(d.status) && DEAD.includes(k.status)) { k.status = d.status || 'sent'; if (d.supersededBy) k.supersededBy = d.supersededBy; else delete k.supersededBy; if (d.closedReason) k.closedReason = d.closedReason; else delete k.closedReason; ng++; }   // v3.0.9: a record fix can reopen a quote this phone had marked superseded
      });
      Object.values(s.leads).forEach(l => { const k = keep.leads[l.id]; if (!k) return; k.touches = k.touches || []; (l.touches || []).forEach(t => { const kt = k.touches.find(x => x.id === t.id); if (kt && t.removed && !kt.removed) { kt.removed = t.removed; kt.status = t.status || kt.status; ne++; } if (kt && !t.removed && !t.done && kt.removed && !kt.done) { delete kt.removed; if (kt.status === 'canceled-superseded') delete kt.status; if (t.date) kt.date = t.date; if (t.text) kt.text = t.text; ng++; } if (!kt && t.id && !t.removed && !t.done) { k.touches.push(Object.assign({}, t)); ng++; } if (kt && t.done && !kt.done) { kt.done = t.done; ng++; } }); });   // v3.0.9: new or restored queued one-tap texts land on this phone. v3.0.11: a server-retired touch (e.g. a payment request after payment) is marked done too.
      // v3.0.8: Gmail-logged outreach and posts, review asks marked by email, and server-corrected bot lines come in one way. Nothing here overwrites v3 work.
      const have = {}; keep.effortLedger = keep.effortLedger || []; keep.effortLedger.forEach(e => { have[e.id] = 1; });
      (s.effortLedger || []).forEach(e => { if (!have[e.id]) { keep.effortLedger.push(e); ng++; } });
      Object.values(s.leads).forEach(l => {
        const k = keep.leads[l.id]; if (!k) return; k.log = k.log || [];
        (l.log || []).forEach(x => {
          if (!x.legacyId) return; const kx = k.log.find(y => y.legacyId === x.legacyId);
          if (!kx) { if (x.gid || /^O-AUTO-/.test(x.legacyId)) { k.log.push(x); ng++; } }
          else { if (x.gid && !kx.gid) { kx.gid = x.gid; kx.ch = x.ch; ng++; } if (x.fixed && kx.dir !== x.dir) { kx.dir = x.dir; ng++; } }
        });
        k.log.sort((a, b) => a.at - b.at);
        Object.keys(l.asks || {}).forEach(key => { const a = l.asks[key]; if (a && (a.review === 'asked' || a.review === 'done') && !(k.asks && k.asks[key] && (k.asks[key].undone || k.asks[key].review !== 'not asked'))) { k.asks = k.asks || {}; k.asks[key] = a; ng++; } });   // an ask this phone undid on purpose stays undone
      });
      // v3.0.11: a payment, retired one-tap, or name fix recorded on the server lands on this phone one way. Never overwrites payments this phone already took, a touch this phone already marked done, or a text_as this phone already set.
      Object.values(s.docs).forEach(d => {
        const k = keep.docs[d.id]; if (!k || (k.payments || []).length) return;
        if (d.status === 'paid' && (d.payments || []).length) { k.payments = d.payments.map(p => Object.assign({}, p)); k.status = 'paid'; ng++; }
      });
      Object.values(s.leads).forEach(l => {
        const k = keep.leads[l.id]; if (!k) return;
        k.jobs = k.jobs || [];
        (l.jobs || []).forEach(j => {
          const kj = k.jobs.find(x => x.id === j.id);
          if (!kj) { k.jobs.push(Object.assign({}, j)); ng++; return; }
          const serverPaid = /paid/i.test(j.pay_status || '') || j.paid;
          const phonePaid = /paid/i.test(kj.pay_status || '') || kj.paid;
          if (serverPaid && !phonePaid) {
            kj.pay_status = j.pay_status || 'Paid';
            if (j.done != null) kj.done = j.done;
            if (j.next_done != null) kj.next_done = j.next_done;
            if (j.next_step) kj.next_step = j.next_step;
            if (j.next_date) kj.next_date = j.next_date;
            ng++;
          }
        });
        if (!k.text_as && (l.text_as || (l.name && l.name !== k.name))) {
          if (l.name) k.name = l.name;
          if (l.text_as) k.text_as = l.text_as;
          Object.values(keep.docs).forEach(d => { if (d.leadId === k.id && d.cust) d.cust.name = k.name; });
          ng++;
        }
      });
      Object.values(s.docs).forEach(d => { if (!keep.docs[d.id]) { const nb = keep.brands.find(x => x.trade === d.trade) || keep.brands[0]; d.brandId = nb.id; keep.docs[d.id] = d; nd++; } });
      keep.migration = Object.assign({}, s.migration, { added: { leads: nl, docs: nd, ended: ne, logged: ng } }); C.upgrade(keep); STORE.save(keep); APP.S = keep;
      if (!silent) APP.toast('Pulled again: ' + nl + ' new leads, ' + nd + ' new quotes or invoices.');
      return keep;
    }
    s.brands = window.SEED.brands().map(b => { const ex = s.brands.find(x => x.name === b.name); return Object.assign(b, ex ? { phone: ex.phone || b.phone } : {}, { id: b.id }); });
    Object.values(s.docs).forEach(d => { const nm = (r.state.brands.find(x => x.id === d.brandId) || {}).name; const nb = s.brands.find(x => x.name === nm) || s.brands.find(x => x.trade === d.trade) || s.brands[0]; d.brandId = nb.id; });
    s.tenant.id = tenant;
    s.tenant.name = ident.shop || (tenant === 'knockout' ? 'Knockout Plumbing' : "Bee's Service and AC");
    s.me = Object.assign({ name: '', phone: '', email: '' }, ident.me);
    if (c && c.api && c.key) { try { STORE.setMeta('owner:' + tenant, { api: c.api, key: c.key }); } catch (e) {} }
    STORE.save(s); STORE.open(s.tenant.id); APP.S = s; APP.ensure(); STORE.save(s);
    if (!silent) APP.toast('Brought in ' + r.counts.leads + ' leads and ' + r.counts.quotes + ' quotes.');
    else setTimeout(() => APP.toast('Welcome back. Your shop is loaded: ' + r.counts.leads + ' leads, ' + r.counts.quotes + ' quotes and ' + r.counts.invoices + ' invoices.'), 300);
    return s;
  };
  /* Open v3 from the old app's #owner= or #setup= link. Uses the existing key only (never newKey). Does not write the old app's mtf_cfg. */
  APP.restoreOwnerLink = async function (hash) {
    const c = APP.parseOwnerHash(hash);
    APP.wipeHash();
    if (!c) throw new Error('That link is not a valid owner restore link');
    return APP.importOld(true, c, { asNew: true });
  };
  function mergeLog(a, b) { const seen = new Set((a || []).map(e => e.at + e.dir + (e.text || '').slice(0, 20))); return (a || []).concat((b || []).filter(e => !seen.has(e.at + e.dir + (e.text || '').slice(0, 20)))).sort((x, y) => x.at - y.at); }
  APP.acts.reimport = async () => { try { await APP.importOld(false); APP.render(); } catch (e) { APP.toast(e.message); } };

  // hosted sync: a separate script of ours (not the old app's backend)
  APP.acts.syncOn = async function () {
    const url = $('#syncUrl').value.trim(); if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(url)) return APP.toast('Paste the sync address ending in /exec.');
    const sec = Array.from(crypto.getRandomValues(new Uint8Array(24))).map(x => x.toString(16).padStart(2, '0')).join('');
    STORE.setMeta('sync', { url, tenant: APP.S.tenant.id, secret: sec });
    try { const r = await STORE.Hosted.call({ action: 'hello' }); if (!r || !r.ok) throw new Error((r && r.error) || 'no answer'); await STORE.Hosted.push(APP.S); APP.toast('Sync is on.'); } catch (e) { STORE.setMeta('sync', null); APP.toast('Sync did not answer: ' + e.message); }
    APP.render();
  };
  APP.acts.syncNow = async () => { await APP.pullHosted(); try { await STORE.Hosted.push(APP.S); APP.toast('Synced.'); } catch (e) { APP.toast('Sync failed.'); } };
  APP.pullHosted = async function () {
    try {
      const r = await STORE.Hosted.pull(); if (r && r.ok && r.state) { APP.mergeIn(r.state); }
      const ib = await STORE.Hosted.inbox(); if (ib && ib.ok) (ib.items || []).forEach(x => { if (APP.S.inbox.some(y => y.id === x.id)) return; APP.S.inbox.push({ id: x.id }); APP.newLead({ name: x.name || '', phone: C.prettyPhone(x.phone || ''), email: x.email || '', address: x.address || '', need: x.need || '', source: 'Request form', trade: x.trade || 'hvac', created: x.at || APP.now() }); });
      const c = STORE.Hosted.cfg(); c.lastPull = APP.now(); STORE.setMeta('sync', c); STORE.save(APP.S); APP.render();
    } catch (e) {}
  };
  APP.acts.restoreLink = function () {
    const c = STORE.Hosted.cfg(); const link = location.origin + location.pathname + '#c3=' + b64(JSON.stringify({ u: c.url, t: c.tenant, s: c.secret }));
    APP.sheet('<h3>Restore link</h3><div class="muted sm">Open this on a new phone to bring the whole shop back with no setup. It is a key to your shop: keep it private.</div><button class="btn pri wide mt" data-act="copyLink" data-x="' + esc(link) + '">Copy restore link</button>');
  };
  APP.restoreFromLink = async function (hash) {
    const m = /#c3=([A-Za-z0-9_-]+)/.exec(hash); history.replaceState(null, '', location.pathname);
    const j = JSON.parse(unb64(m[1])); STORE.setMeta('sync', { url: j.u, tenant: j.t, secret: j.s });
    const r = await STORE.Hosted.pull(); if (!r || !r.ok || !r.state) throw new Error((r && r.error) || 'nothing saved yet');
    STORE.save(r.state); STORE.open(r.state.tenant.id);
  };
  APP.acts.checkReplies = async function () {
    const emails = APP.leadsList().map(l => l.email).filter(Boolean);
    try { const r = await STORE.Hosted.replies(emails, STORE.meta('replySince', APP.now() - 7 * 864e5)); if (!r || !r.ok) throw new Error((r && r.error) || 'no answer');
      let n = 0; (r.items || []).forEach(x => { const l = APP.leadsList().find(y => (y.email || '').toLowerCase() === String(x.from).toLowerCase()); if (!l || (l.log || []).some(e => e.mid === x.id)) return; l.log.push({ at: x.at, dir: 'in', ch: 'email', text: x.snippet, mid: x.id }); l.replyHandled = false; APP.touch(l); n++; });
      STORE.setMeta('replySince', APP.now()); APP.save(); APP.toast(n + ' new email repl' + (n === 1 ? 'y' : 'ies') + '.'); } catch (e) { APP.toast('Email replies need the sync script with Gmail allowed: ' + e.message); }
  };


  // ---------- pricing rules ----------
  APP.tabOf.rules = 'more'; APP.tabOf.templates = 'more';
  APP.views.rules = function () {
    const R = C.rules(APP.S), f = (k, t, v, sub) => '<label>' + t + (sub ? ' <span class="muted sm">' + sub + '</span>' : '') + '<input data-rl="' + k + '" value="' + esc(v) + '" inputmode="' + (/zone2|partners/.test(k) ? 'text' : 'numeric') + '"></label>';
    return '<button class="back" data-act="back" data-v="more">‹ More</button><h2>Pricing rules</h2><div class="card">' + f('labor', 'Labor $/hr', R.labor) + '<div class="row gap">' + f('heaterCheck.in', 'Heater check, in town', R.heaterCheck.in) + f('heaterCheck.out', 'Out of town', R.heaterCheck.out) + '</div><div class="row gap">' + f('noHeat.in', 'No-heat diagnostic, in town', R.noHeat.in) + f('noHeat.out', 'Out of town', R.noHeat.out) + '</div>' +
      f('cushionPct', 'Partner cushion %', R.cushionPct, 'added on top of the partner cost') + f('roundTo', 'Round prices up to the next $', R.roundTo, 'always lands on an even dollar') + f('zone2', 'Out-of-town cities (zone 2)', R.zone2.join(', ')) + f('partners', 'Partners', R.partners.join(', ')) + '</div>' +
      '<div class="card"><div class="k">Always on</div><div class="sm">Whole even dollars. Tips are kept apart and never credited to a quote or bill. New Era partner line only on options of $1,000 or more, never on Knockout.</div></div>' +
      '<div class="card"><div class="k">Try it</div><div class="row gap"><input id="rtCost" inputmode="numeric" placeholder="Partner cost $"><input id="rtHrs" inputmode="decimal" placeholder="Labor hours"></div><div id="rtOut" class="muted"></div></div>';
  };
  document.addEventListener('input', e => {
    if (APP.view !== 'rules') return; const t = e.target;
    if (t.id === 'rtCost' || t.id === 'rtHrs') { const c = C.whole($('#rtCost').value), h = Number($('#rtHrs').value) || 0; $('#rtOut').textContent = (c ? 'Partner ' + C.money(c) + ' -> customer ' + C.money(C.partnerPrice(APP.S, c)) + '. ' : '') + (h ? h + ' hr labor -> ' + C.money(C.laborPrice(APP.S, h)) : ''); return; }
    if (!t.dataset.rl) return; const R = APP.S.settings.rules = Object.assign(JSON.parse(JSON.stringify(C.RULES)), APP.S.settings.rules || {});
    const k = t.dataset.rl, v = t.value;
    if (k === 'zone2' || k === 'partners') R[k] = v.split(',').map(x => x.trim()).filter(Boolean);
    else if (k.includes('.')) { const [a, b] = k.split('.'); R[a] = Object.assign({}, R[a], { [b]: C.whole(v) }); } else R[k] = C.whole(v);
    clearTimeout(APP._rs); APP._rs = setTimeout(() => APP.save(), 300);
  });

  // ---------- templates (his voice; fields fill in from the lead and quote) ----------
  APP.views.templates = function () {
    const S = APP.S, T = S.settings.templates || {}, ex = Object.values(S.leads).find(l => l.name && l.phone) || { name: 'Ann Lee', need: 'No heat' };
    const exd = Object.values(S.docs).find(d => C.hasQuote(d) && d.options.length > 1);
    let h = '<button class="back" data-act="back" data-v="more">‹ More</button><h2>Message templates</h2><div class="muted sm">Fields: {first} {brand} {me_name} {options_short} {bal} {pay} {booking_day} {booking_time} {review_link} {need_part} {sig}. A sentence with a blank field is left out.</div>' +
      '<label>Bee\'s Google review link<input data-rv value="' + esc((S.settings.reviewLinks && S.settings.reviewLinks.hvac) || S.settings.reviewLink || '') + '" placeholder="https://g.page/r/..."></label>' +
      '<label>Knockout Google review link<input data-rvk value="' + esc((S.settings.reviewLinks && S.settings.reviewLinks.plumbing) || '') + '" placeholder="https://g.page/r/..."></label>' +
      '<div class="muted sm">Paste once from your Google Business Profile (Ask for reviews). It goes in the thank-you text. Leave it blank and the ask still goes out, just without a link.</div>';
    Object.keys(C.TEMPLATES).forEach(k => { h += '<div class="card"><div class="k">' + esc(C.TEMPLATE_NAMES[k]) + '</div><textarea rows="3" data-tp="' + k + '">' + esc(T[k] || C.TEMPLATES[k]) + '</textarea><div class="muted sm" data-tpx="' + k + '">' + esc(C.message(S, k, ex, /Send$/.test(k) ? exd : null)) + '</div></div>'; });
    const TT = S.settings.touchTexts || {}, lbl = ['Day 2', 'Day 5', 'Day 10', 'Day 21', 'Monthly'];
    ['quote', 'invoice'].forEach(kind => { h += '<h3 class="sec">Follow-up texts: ' + (kind === 'quote' ? 'open quotes' : 'amount due') + '</h3>'; lbl.forEach((t, i) => { h += '<div class="card"><div class="k">' + t + '</div><textarea rows="2" data-tt="' + kind + '" data-i="' + i + '">' + esc((TT[kind] || [])[i] || APP.defaultTouch(kind, i)) + '</textarea></div>'; }); });
    return h;
  };
  APP.defaultTouch = (kind, i) => window.C3_TOUCH[kind][i];
  document.addEventListener('input', e => {
    if (APP.view !== 'templates') return; const t = e.target, S = APP.S;
    if (t.dataset.rv != null) { S.settings.reviewLink = t.value.trim(); S.settings.reviewLinks = S.settings.reviewLinks || {}; S.settings.reviewLinks.hvac = t.value.trim(); }
    else if (t.dataset.rvk != null) { S.settings.reviewLinks = S.settings.reviewLinks || {}; S.settings.reviewLinks.plumbing = t.value.trim(); }
    else if (t.dataset.tp) { S.settings.templates = S.settings.templates || {}; S.settings.templates[t.dataset.tp] = t.value; const ex = Object.values(S.leads).find(l => l.name && l.phone) || { name: 'Ann Lee' }; const px = $('[data-tpx="' + t.dataset.tp + '"]'); if (px) px.textContent = C.message(S, t.dataset.tp, ex, null); }
    else if (t.dataset.tt) { S.settings.touchTexts = S.settings.touchTexts || {}; const a = S.settings.touchTexts[t.dataset.tt] = (S.settings.touchTexts[t.dataset.tt] || window.C3_TOUCH[t.dataset.tt].slice()); a[+t.dataset.i] = t.value; }
    else return; clearTimeout(APP._ts); APP._ts = setTimeout(() => APP.save(), 300);
  });

  // ---------- CSV export (leads, quotes and invoices, payments) ----------
  const csvCell = v => { v = v == null ? '' : String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  const csv = rows => rows.map(r => r.map(csvCell).join(',')).join('\n') + '\n';
  APP.csvExport = function () {
    const S = APP.S, L = Object.values(S.leads), D = Object.values(S.docs);
    const leads = [['id', 'name', 'phone', 'email', 'address', 'source', 'trade', 'stage', 'next_step', 'next_date', 'do_not_contact', 'created', 'last_reply', 'last_sent']].concat(L.map(l => [l.id, l.name, l.phone, l.email, l.address, l.source, l.trade, l.stage, l.nextStep, l.nextDate, l.dnc ? 'yes' : '', l.created ? C.stampOf(l.created) : '', C.lastIn(l) ? C.stampOf(C.lastIn(l)) : '', C.lastOut(l) ? C.stampOf(C.lastOut(l)) : '']));
    const docs = [['id', 'no', 'type', 'lead_id', 'customer', 'date', 'status', 'sent', 'option_or_line', 'description', 'amount', 'credit', 'total', 'balance']];
    D.forEach(d => { const base = [d.id, d.no, d.type, d.leadId, d.cust && d.cust.name, d.date, d.status, d.sentAt ? C.stampOf(d.sentAt) : ''];
      (d.charges || []).forEach(c => docs.push(base.concat(['charge: ' + c.name, c.desc || '', c.amt, '', '', ''])));
      (d.options || []).forEach(o => o.lines.forEach(l => docs.push(base.concat([o.key + ': ' + l.name, l.desc || '', l.amt, C.creditAmt(d) || '', C.optionTotal(d, o), '']))));
      docs.push(base.concat(['TOTAL', '', '', C.creditAmt(d) || '', C.hasInvoice(d) ? C.invoiceTotal(d) : C.openAmount(d), C.balance(d)])); });
    const pays = [['doc_no', 'customer', 'date', 'amount', 'tip', 'method', 'ref']]; D.forEach(d => (d.payments || []).filter(p => !p.test).forEach(p => pays.push([d.no, d.cust && d.cust.name, p.at ? C.stampOf(p.at) : '', p.amt, p.tip || 0, p.method, p.ref || ''])));
    return { leads: csv(leads), docs: csv(docs), payments: csv(pays) };
  };
  APP.acts.exportCsv = function () {
    const x = APP.csvExport(), day = C.today(APP.now()); APP.lastCsv = { leads: x.leads.split('\n').length - 2, docs: x.docs.split('\n').length - 2, payments: x.payments.split('\n').length - 2 };
    if (window.C3_TEST) { APP.lastCsvText = x; return APP.toast('3 CSV files saved.'); }
    Object.entries(x).forEach(([k, v], i) => setTimeout(() => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([v], { type: 'text/csv' })); a.download = 'keg-crm-' + k + '-' + day + '.csv'; document.body.appendChild(a); a.click(); a.remove(); }, i * 400));
    APP.toast('3 CSV files saved (leads, quotes and invoices, payments).');
  };

  // ---------- private add link (#add=...): adds leads and contact fixes to this phone's data only ----------
  APP.addFromLink = function (hash) {
    const m = /#add=([A-Za-z0-9_-]+)/.exec(hash); if (!m) return false; history.replaceState(null, '', location.pathname);
    let j; try { j = JSON.parse(unb64(m[1])); } catch (e) { APP.toast('That add link is broken.'); return false; }
    const S = APP.S, have = new Set(Object.values(S.leads).map(l => C.digits(l.phone)).filter(x => x.length === 10)); let added = 0, fixed = 0, skipped = 0;
    (j.leads || []).forEach(x => { const dg = C.digits(x.phone); if ((dg.length === 10 && have.has(dg)) || Object.values(S.leads).some(l => l.name && l.name.toLowerCase() === String(x.name || '').toLowerCase())) { skipped++; return; } const l = APP.newLead(Object.assign({}, x, { phone: C.prettyPhone(x.phone || ''), isNew: false, firstContactAt: 0 })); if (x.note) { l.log.push({ at: APP.now(), dir: 'note', ch: 'note', text: x.note }); } added++; if (dg) have.add(dg); });
    (j.patch || []).forEach(p => { const l = S.leads[p.id]; if (!l) return; const before = {}; Object.keys(p.set || {}).forEach(k => { before[k] = l[k] || ''; l[k] = k === 'phone' ? C.prettyPhone(p.set[k]) : p.set[k]; }); l.log = l.log || []; l.log.push({ at: APP.now(), dir: 'note', ch: 'edit', text: (p.note || 'Contact updated') + ' (was ' + Object.entries(before).map(([k, v]) => k + ' "' + v + '"').join(', ') + ')' }); l.v3edited = true; APP.touch(l); fixed++; });
    APP.save(); APP.toast('Added ' + added + ' leads' + (fixed ? ', updated ' + fixed + ' contacts' : '') + (skipped ? ', ' + skipped + ' already here' : '') + '.'); APP.lastAdd = { added, fixed, skipped }; return true;
  };

  /* Returning owner restore by emailed one-time code (v3.0.5). The phone or email only picks the shop; the code mailed to the owner email on file is the proof. */
  APP.restoreApi = 'https://script.google.com/macros/s/AKfycbyf_YH0HjBYbwKlV19zVDCvFrm76y4onhoaNMJOeec6YADUhcZMQAwnSBBlrz42GT-i-Q/exec';
  APP.restoreCall = async function (body) {
    const r = await fetch(APP.restoreApi, { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'text/plain;charset=utf-8' } });
    return r.json();
  };
  APP.restoreUI = function () {
    const box = $('#rsPanel'); if (!box || !$('#rsOpen')) return;
    let login = '';
    const msg = t => { const m = $('#rsMsg'); if (m) m.textContent = t || ''; };
    const stepLogin = () => {
      box.innerHTML = '<label>Business phone or owner email<input id="rsLogin" type="text" inputmode="email" autocomplete="username" autocapitalize="off" placeholder="(555) 123-4567 or you@email.com"></label><button class="btn pri wide mt" id="rsSend" type="button">Email me a code</button><div class="muted sm mt" id="rsMsg" role="status"></div>';
      $('#rsLogin').value = login;
      $('#rsSend').onclick = async () => {
        login = $('#rsLogin').value.trim(); if (!login) return msg('Type the business phone or the owner email.');
        $('#rsSend').disabled = true; msg('Sending...');
        try { const j = await APP.restoreCall({ action: 'ownerCodeRequest', login: login }); if (j && j.error === 'login') { $('#rsSend').disabled = false; return msg('That does not look like a phone number or an email.'); } if (j && j.error === 'busy') { $('#rsSend').disabled = false; return msg('Too many tries. Wait a few minutes and try again.'); } stepCode(); }
        catch (e) { $('#rsSend').disabled = false; msg('Could not reach the server. Check your connection and try again.'); }
      };
    };
    const stepCode = () => {
      box.innerHTML = '<div class="muted sm" id="rsSent">If it is on file, a code was sent to the owner email. It expires in 10 minutes.</div><label>6-digit code<input id="rsCode" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="6" autocomplete="one-time-code" placeholder="123456"></label><button class="btn pri wide mt" id="rsGo2" type="button">Get my shop back</button><div class="muted sm mt" id="rsMsg" role="status"></div><button class="lnk" id="rsBack" type="button">Use a different phone or email</button>';
      $('#rsBack').onclick = stepLogin;
      $('#rsGo2').onclick = async () => {
        const code = $('#rsCode').value.replace(/\D/g, ''); if (code.length !== 6) return msg('Type the 6-digit code from the email.');
        $('#rsGo2').disabled = true; msg('Checking...');
        try {
          const j = await APP.restoreCall({ action: 'ownerCodeVerify', login: login, code: code });
          if (!j || !j.ok || !j.key) { $('#rsGo2').disabled = false; return msg(j && j.error === 'busy' ? 'Too many tries. Wait a few minutes and try again.' : 'That code did not work or it expired. Check it, or go back and ask for a new one.'); }
          await APP.importOld(true, { api: APP.restoreApi, key: j.key }, { asNew: true, blank: (j.shop && j.shop.name) || 'My shop' });
          $('#tabs').classList.remove('hide'); APP.go('money');
        } catch (e) { $('#rsGo2').disabled = false; msg('Could not open the shop: ' + (e && e.message || 'try again') + '.'); }
      };
      $('#rsCode').focus();
    };
    $('#rsOpen').onclick = () => { if (box.classList.contains('hide')) { box.classList.remove('hide'); stepLogin(); $('#rsLogin').focus(); } else box.classList.add('hide'); };
  };

  // ---------- first run (a new shop; returning owners skip this) ----------
  APP.firstRun = function () {
    $('#main').innerHTML = '<div class="welcome"><div class="rsbox" id="rsBox"><button class="btn pri wide" id="rsOpen" type="button">Already have a shop? Get it back</button><div class="muted sm mt">We email a 6-digit code to the owner email on file. No link needed.</div><div id="rsPanel" class="hide"></div></div><h2>Set up your shop</h2><div class="muted">Takes 20 seconds. Your data stays on this phone.</div><label>Business name<input id="frName" placeholder="Your business"></label><label>Trade<select id="frTrade">' + ['hvac', 'plumbing', 'electrical', 'roofing', 'solar', 'landscaping', 'cleaning', 'pest', 'pool', 'handyman', 'general'].map(t => '<option>' + t + '</option>').join('') + '</select></label><label>Business phone<input id="frPhone" type="tel"></label><label>Your name<input id="frMe"></label><label>Your own cell (for test sends)<input id="frCell" type="tel"></label><button class="btn pri wide mt" id="frGo">Start</button>' +
      '<div class="muted sm mt">Coming back? Open your restore link, or <label class="lnk">restore from a backup file<input type="file" id="frFile" class="hide" accept=".json"></label>.</div>' +
      ((APP.oldConn() || APP.oldLocal()) ? '<button class="btn wide mt" id="frOld" type="button">Open my existing shop</button>' : '') + '</div>';
    $('#tabs').classList.add('hide');
    APP.restoreUI();
    if ($('#frOld')) $('#frOld').onclick = async () => { try { await APP.importOld(true); $('#tabs').classList.remove('hide'); APP.go('money'); } catch (e) { alert(e.message); } };
    $('#frGo').onclick = () => {
      const name = $('#frName').value.trim() || 'My shop', tr = $('#frTrade').value, id = name.toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 16) || 'shop';
      const s = C.blankState(id); s.tenant.name = name; s.me = { name: $('#frMe').value.trim(), phone: $('#frCell').value.trim(), email: '' };
      s.brands = [{ id: 'B-' + id, trade: tr, name, area: '', phone: $('#frPhone').value.trim(), email: '', partner: false }];
      s.pricebook = window.SEED.pricebook().filter(p => p.trade === tr && !/Goodman|inducer/i.test(p.name));
      STORE.save(s); STORE.open(id); APP.S = s; APP.ensure(); $('#tabs').classList.remove('hide'); APP.go('money');
    };
    $('#frFile').onchange = async e => { try { const s = STORE.parseImport(await e.target.files[0].text()); STORE.save(s); STORE.open(s.tenant.id); APP.S = s; APP.ensure(); $('#tabs').classList.remove('hide'); APP.go('money'); } catch (err) { alert(err.message); } };
  };
})();
