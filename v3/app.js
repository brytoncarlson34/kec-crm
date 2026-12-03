/* KEG CRM v3 app shell: state, router, money board, leads, fast add, replies. */
(function () {
  'use strict';
  const C = window.C3;
  const $ = (s, el) => (el || document).querySelector(s), $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const APP = window.APP = { S: null, esc, $, $$, C, view: 'money', arg: null, acts: {}, now: () => (window.C3_NOW ? window.C3_NOW() : Date.now()) };

  // ---------- state ----------
  APP.save = function () { STORE.save(APP.S); APP.dirty = true; if (STORE.Hosted.on()) APP.queuePush(); };
  APP.queuePush = function () { clearTimeout(APP._pt); APP._pt = setTimeout(async () => { try { const r = await STORE.Hosted.push(APP.S); if (r && r.error === 'stale' && r.state) { APP.mergeIn(r.state); STORE.save(APP.S); await STORE.Hosted.push(APP.S); } } catch (e) {} }, 1500); };
  // per-record newest-wins merge (used by hosted sync)
  APP.mergeIn = function (other) {
    ['leads', 'docs'].forEach(k => { Object.values(other[k] || {}).forEach(r => { const mine = APP.S[k][r.id]; if (!mine || (r.updated || 0) > (mine.updated || 0)) APP.S[k][r.id] = r; }); });
    ['pricebook', 'forms'].forEach(k => { const ids = new Set((APP.S[k] || []).map(x => x.id)); (other[k] || []).forEach(x => { if (!ids.has(x.id)) APP.S[k].push(x); }); });
  };
  APP.touch = r => { r.updated = APP.now(); return r; };
  APP.lead = id => APP.S.leads[id];
  APP.doc = id => APP.S.docs[id];
  APP.leadsList = () => Object.values(APP.S.leads);
  APP.brand = d => C.brandOf(APP.S, d);

  // ---------- ui helpers ----------
  APP.toast = function (msg, undo) {
    const t = $('#toast'); t.innerHTML = esc(msg) + (undo ? ' <button class="lnk" id="undoBtn">Undo</button>' : ''); t.className = 'show';
    if (undo) $('#undoBtn').onclick = () => { undo(); t.className = ''; APP.render(); };
    clearTimeout(APP._tt); APP._tt = setTimeout(() => { t.className = ''; }, undo ? 6000 : 2600);
  };
  APP.sheet = function (html, onMount) {
    const s = $('#sheet'); s.innerHTML = '<div class="sheet-bg" data-act="closeSheet"></div><div class="sheet-card" role="dialog">' + html + '</div>'; s.className = 'open';
    document.body.classList.add('noscroll'); if (onMount) onMount($('.sheet-card', s));
  };
  APP.closeSheet = function () { const s = $('#sheet'); s.className = ''; s.innerHTML = ''; document.body.classList.remove('noscroll'); };
  APP.go = function (view, arg) { APP.view = view; APP.arg = arg == null ? null : arg; APP.closeSheet(); APP.render(); window.scrollTo(0, 0); try { history.replaceState(null, '', '#' + view + (arg ? '/' + encodeURIComponent(arg) : '')); } catch (e) {} };
  APP.views = {};
  APP.render = function () {
    if (!APP.S) return;
    const v = APP.views[APP.view] || APP.views.money;
    $('#main').innerHTML = v(APP.arg);
    $$('#tabs [data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === (APP.tabOf[APP.view] || APP.view)));
    if (APP.after) { const f = APP.after; APP.after = null; f(); }
    APP.tick();
  };
  APP.tabOf = { lead: 'leads', doc: 'docs', edit: 'docs', pricebook: 'more', capture: 'more', forms: 'more', formfill: 'more', settings: 'more', data: 'more' };
  // live timers (speed to lead, replies waiting)
  APP.tick = function () { $$('[data-since]').forEach(el => { const m = C.minsSince(+el.dataset.since, APP.now()); el.textContent = C.waitLabel(m); el.classList.toggle('hot', m >= (+el.dataset.hot || 5)); }); };
  setInterval(() => APP.tick(), 30000);

  // event delegation: data-act="name" [data-id] [data-x]
  document.addEventListener('click', e => {
    const el = e.target.closest('[data-act]'); if (!el) return;
    const f = APP.acts[el.dataset.act]; if (!f) return;
    e.preventDefault(); f(el.dataset, el, e);
  });
  APP.acts.closeSheet = () => APP.closeSheet();
  APP.acts.go = d => APP.go(d.v, d.id);

  // ---------- phone links: texts and calls go out from Bryton's own phone (no paid SMS) ----------
  APP.smsHref = (phone, body) => 'sms:' + (C.digits(phone) ? '+1' + C.digits(phone) : '') + (body ? '?&body=' + encodeURIComponent(body) : '');
  APP.telHref = phone => 'tel:+1' + C.digits(phone);
  APP.mailHref = (to, subj, body) => 'mailto:' + encodeURIComponent(to || '') + '?subject=' + encodeURIComponent(subj || '') + '&body=' + encodeURIComponent(body || '');
  APP.open = href => { APP.lastOpened = href; if (window.C3_TEST) return; const a = document.createElement('a'); a.href = href; a.target = href.startsWith('http') ? '_blank' : '_self'; document.body.appendChild(a); a.click(); a.remove(); };
  APP.logOut = function (lead, ch, text, extra) {
    if (!lead) return null; const e = Object.assign({ at: APP.now(), dir: 'out', ch, text: text || '' }, extra || {});
    lead.log = lead.log || []; lead.log.push(e); if (!e.test) { if (!lead.firstContactAt) lead.firstContactAt = e.at; lead.isNew = false; if (lead.stage === 'New') lead.stage = 'Contacted'; lead.replyHandled = false; }
    APP.touch(lead); return e;
  };

  // ---------- money board (home) ----------
  const rowAmt = r => r.range && r.range[0] !== r.range[1] ? C.money(r.range[0]) + ' to ' + C.money(r.range[1]) : C.money(r.amt);
  APP.views.money = function () {
    const b = C.board(APP.S, APP.now()), td = C.today(APP.now()), chase = C.chaseList(APP.S, APP.now());
    const tile = (k, v, sub, go) => '<div class="tile" data-act="jump" data-x="' + go + '"><div class="k">' + k + '</div><div class="tv">' + v + '</div><div class="muted sm">' + sub + '</div></div>';
    const callN = b.newLeads.length + b.toCall.length;
    let h = '<div class="hello"><b>' + esc(C.niceDay(td)) + '</b> <span class="muted">· ' + (b.dueToday.length ? b.dueToday.length + ' to text today' : 'nothing to text today') + '</span></div>';
    h += '<section class="tiles">' + tile('Money owed', C.money(b.owed), (b.open.concat(b.held).filter(r => r.doc && C.hasInvoice(r.doc) && C.balance(r.doc) > 0).length) + ' unpaid' + (b.jobs.length ? ' + ' + b.jobs.length + ' job' : ''), 'secText') +
      tile('Quotes to chase', C.money(b.quoted), b.quoteCount + ' open', 'secChase') + tile('Jobs booked', String(b.booked.length), b.booked[0] ? 'next ' + esc(C.niceDay(b.booked[0].booking.date)) : 'none ahead', 'secBooked') + tile('Leads to call', String(callN), b.replies.length ? b.replies.length + ' replied' : 'new and due', 'secCall') + '</section>';
    const ef = C.effortCount(APP.S, APP.now()), pct = Math.min(100, Math.round(100 * ef.n / (ef.target || 100)));
    const sched = (C.scheduleNotes(APP.S) || []).filter(n => n && n.date >= td);
    if (sched.length) h += sched.map(n => '<div class="card sched-note" id="sched-'+esc(n.date)+'"><b>' + esc(n.date === td ? 'Today' : C.niceDay(n.date)) + '</b><div class="muted">' + esc(n.text || '') + (n.all_day ? '' : esc(' ' + (n.start || '') + (n.end ? ' to ' + n.end : ''))) + '</div></div>').join('');
    h += '<div class="card efforts" id="effortsToday"><div class="row"><b>Efforts today</b><span class="tv grow" style="text-align:right">' + ef.n + ' / ' + ef.target + '</span></div><div class="ebar"><i style="width:' + pct + '%"></i></div><div class="row gap mt"><button class="btn sm" data-act="effortAdd" data-x="call">+ Call</button><button class="btn sm" data-act="effortAdd" data-x="post">+ Post</button></div></div>';
    h += '<div class="row gap"><button class="btn pri grow" data-act="newDoc" data-x="quote">+ Quote</button><button class="btn grow" data-act="newDoc" data-x="invoice">+ Invoice</button><button class="btn grow" data-act="fastAdd">+ Lead</button></div>';
    if (b.replies.length) h += '<h3 class="sec red" id="secCall">Replies waiting on you</h3>' + b.replies.map(r => '<div class="card row" data-act="go" data-v="lead" data-id="' + esc(r.lead.id) + '"><div class="grow"><b>' + esc(r.lead.name) + '</b><div class="muted clip">' + esc(lastInText(r.lead)) + '</div></div><span class="timer" data-since="' + r.at + '" data-hot="60">' + C.waitLabel(r.wait) + '</span></div>').join('');
    if (b.newLeads.length) h += '<h3 class="sec"' + (b.replies.length ? '' : ' id="secCall"') + '>New leads: reach out fast</h3>' + b.newLeads.map(r => '<div class="card"><div class="row"><div class="grow" data-act="go" data-v="lead" data-id="' + esc(r.lead.id) + '"><b>' + esc(r.lead.name || C.prettyPhone(r.lead.phone)) + '</b><div class="muted">' + esc(r.lead.source || '') + (r.lead.need ? ' · ' + esc(r.lead.need) : '') + '</div></div><span class="timer" data-since="' + r.lead.created + '" data-hot="5">' + C.waitLabel(r.wait) + '</span></div><div class="row gap mt">' + (r.lead.phone ? '<a class="btn sm grow" href="' + APP.telHref(r.lead.phone) + '" data-act="callLead" data-id="' + esc(r.lead.id) + '">Call</a><button class="btn sm pri grow" data-act="tplSend" data-k="newLead" data-id="' + esc(r.lead.id) + '">Text hello</button>' : '') + '</div></div>').join('');
    if (b.toCall.length) h += '<h3 class="sec">Calls due</h3>' + b.toCall.map(l => '<div class="card row" data-act="go" data-v="lead" data-id="' + esc(l.id) + '"><div class="grow"><b>' + esc(l.name) + '</b><div class="muted clip">' + esc(l.nextStep) + '</div></div>' + (l.phone ? '<a class="btn sm" href="' + APP.telHref(l.phone) + '" data-act="callLead" data-id="' + esc(l.id) + '">Call</a>' : '') + '</div>').join('');
    h += '<h3 class="sec" id="secText">Who to text today</h3>';
    h += b.dueToday.length ? b.dueToday.map(r => touchRow(r, td)).join('') : '<div class="empty">Nothing due today. Nice.</div>';
    if (b.drafts.length) h += '<h3 class="sec">Not sent yet</h3>' + b.drafts.map(r => '<div class="card row"><div class="grow" data-act="go" data-v="edit" data-id="' + esc(r.doc.id) + '"><b>' + esc((r.doc.cust && r.doc.cust.name) || 'No name') + '</b><div class="muted">' + esc(typeName(r.doc)) + ' ' + esc(r.doc.no || '') + '</div></div><div class="amt">' + C.money(r.amt) + '</div><button class="btn sm pri" data-act="send" data-id="' + esc(r.doc.id) + '">Send</button></div>').join('');
    if (b.held.length) h += '<h3 class="sec" id="secHeld">Held</h3>' + b.held.map(r => '<div class="card row" data-act="go" data-v="lead" data-id="' + esc((r.lead && r.lead.id) || '') + '"><div class="grow"><b>' + esc((r.lead && r.lead.name) || (r.doc.cust && r.doc.cust.name) || '') + '</b><div class="muted">' + esc(typeName(r.doc)) + ' ' + esc(r.doc.no || '') + '</div></div><span class="tag held">Held</span><div class="amt">' + C.money(r.amt) + '</div></div>').join('');
    if (chase.length) h += '<h3 class="sec" id="secChase">Who to chase (ranked)</h3>' + chase.slice(0, 8).map((x, i) => '<div class="card row" data-act="go" data-v="lead" data-id="' + esc(x.lead.id) + '"><span class="rank">' + (i + 1) + '</span><div class="grow"><b>' + esc(x.lead.name) + '</b><div class="muted sm">' + esc(x.why) + '</div></div><div class="amt">' + C.money(x.amt) + '</div></div>').join('');
    if (b.booked.length) h += '<h3 class="sec" id="secBooked">Jobs booked</h3>' + b.booked.map(r => '<div class="card row" data-act="go" data-v="lead" data-id="' + esc(r.lead.id) + '"><div class="grow"><b>' + esc(r.lead.name) + '</b><div class="muted">' + esc(C.niceDay(r.booking.date)) + (r.booking.time ? ' ' + esc(C.clock(r.booking.time)) : '') + (r.booking.what ? ' · ' + esc(r.booking.what) : '') + (r.booking.amount ? ' · ' + C.money(r.booking.amount) : '') + '</div></div></div>').join('');
    if (b.jobs.length) h += '<h3 class="sec">Jobs to collect</h3>' + b.jobs.map(r => '<div class="card row" data-act="go" data-v="lead" data-id="' + esc(r.lead.id) + '"><div class="grow"><b>' + esc(r.lead.name) + '</b><div class="muted">' + esc(r.job.type || 'Job') + (r.job.start ? ' · ' + esc(C.niceDay(String(r.job.start).slice(0, 10))) : '') + '</div></div><div class="amt">' + C.money(r.amt) + '</div></div>').join('');
    if (b.upcoming.length) h += '<h3 class="sec">Coming up</h3>' + b.upcoming.map(r => '<div class="card row" data-act="go" data-v="doc" data-id="' + esc(r.doc.id) + '"><div class="grow"><b>' + esc((r.lead && r.lead.name) || (r.doc.cust && r.doc.cust.name) || '') + '</b><div class="muted">' + esc(typeName(r.doc)) + ' ' + esc(r.doc.no) + ' · ' + (r.dnc ? 'Do not contact' : r.doc.ladderHold ? 'Follow-ups held' : r.next ? ((C.preferChannel(r.lead)==='email'?'Next email ':'Next text ') + esc(C.niceDay(r.next.date))) : 'No follow-up') + '</div></div><div class="amt">' + rowAmt(r) + '</div></div>').join('');
    h += '<div class="muted sm mt" id="openTotal" data-total="' + b.total + '">All open: ' + C.money(b.total) + '</div>';
    return h;
  };
  APP.acts.jump = d => { const el = document.getElementById(d.x); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); else APP.toast('Nothing there right now.'); };
  APP.acts.effortAdd = function (ds) { C.addEffort(APP.S, ds.x, APP.now()); APP.save(); APP.go('money'); APP.toast((ds.x === 'post' ? 'Post' : 'Call') + ' counted.'); };
  function lastInText(l) { const e = (l.log || []).filter(x => x.dir === 'in').pop(); return e ? e.text : ''; }
  function typeName(d) { return d.type === 'combo' ? 'Invoice + quote' : d.type === 'invoice' ? 'Invoice' : 'Quote'; }
  APP.typeName = typeName;
  function touchRow(r, td) {
    const l = r.lead, n = r.next, d = r.doc;
    const label = d ? typeName(d) + ' ' + esc(d.no) + ' · ' + (n.step >= 0 ? 'Day ' + n.day + ' text' : 'Queued text') + (n.overdue ? ' (was due ' + esc(C.niceDay(n.origDate)) + ')' : '') : 'Queued text';
    const ch = C.preferChannel(l), verb = ch === 'email' ? 'Email' : 'Text';
    return '<div class="card touch"><div class="row"><div class="grow" data-act="go" data-v="lead" data-id="' + esc(l.id) + '"><b>' + esc(l.name) + '</b><div class="muted">' + label + '</div></div>' + (d ? '<div class="amt">' + rowAmt(r) + '</div>' : '') + '</div>' +
      '<div class="tt">' + esc(n.text) + '</div><div class="row gap"><button class="btn pri grow" data-act="sendTouch" data-lead="' + esc(l.id) + '" data-doc="' + esc(n.docId) + '" data-step="' + n.step + '" data-cid="' + esc(n.customId) + '">' + verb + ' ' + esc(C.textWho(l)) + '</button>' +
      (d ? '<button class="btn" data-act="resend" data-id="' + esc(d.id) + '">Send PDF again</button>' : '') + '</div></div>';
  }
  // one tap: opens Messages with the text from Bryton's phone, logs it, marks the touch done
  APP.acts.sendTouch = function (ds) {
    const l = APP.lead(ds.lead); if (!l || l.dnc) return APP.toast('Do not contact.');
    if (C.leadHeld(l)) return APP.toast('This lead is on hold.');
    if (C.lastOutMsgDay(l) === C.today(APP.now())) return APP.toast('Already messaged today. Next one tomorrow.');
    const ag = C.leadAgenda(APP.S, l, APP.now()).find(it => it.docId === (ds.doc || '') && String(it.step) === ds.step && it.customId === (ds.cid || ''));
    if (!ag) return APP.toast('Nothing due.');
    const ch = C.preferChannel(l);
    if (ch === 'email') {
      const d0 = ag.docId ? APP.doc(ag.docId) : null;
      const subj = d0 ? (APP.typeName(d0) + ' ' + d0.no) : '';
      APP.lastMail = APP.mailHref(l.email, subj, ag.text);
      APP.open(APP.lastMail);
      if (d0 && window.DOCPDF && navigator.canShare && !window.C3_TEST) {
        try { const file = DOCPDF.file(APP.S, d0); navigator.share({ files: [file], text: ag.text, title: file.name.replace(/\.pdf$/, '') }); } catch (e) {}
      }
    } else APP.open(APP.smsHref(l.phone, ag.text));
    const d = ag.docId ? APP.doc(ag.docId) : null, at = APP.now();
    const before = JSON.stringify({ l, d });
    if (d && ag.step >= 0) { d.touches = d.touches || []; d.touches.push({ step: ag.step, date: C.today(at), at, text: ag.text }); APP.touch(d); }
    if (ag.customId) { const t = (l.touches || []).find(x => x.id === ag.customId); if (t) t.done = C.stampOf(at); }
    APP.logOut(l, 'touch', ag.text, { doc: ag.docId || '', step: ag.step });
    APP.save(); APP.render();
    APP.toast('Logged the text to ' + C.first(l.name) + '.', () => { const o = JSON.parse(before); APP.S.leads[l.id] = o.l; if (d) APP.S.docs[d.id] = o.d; APP.save(); });
  };
  APP.acts.callLead = function (ds, el) { const l = APP.lead(ds.id); APP.open(el.getAttribute('href')); APP.logOut(l, 'call', 'Called'); APP.save(); APP.render(); };

  // ---------- leads ----------
  APP.views.leads = function () {
    const q = (APP.leadQ || '').toLowerCase(), f = APP.leadF || 'active';
    let L = APP.leadsList();
    if (f === 'active') L = L.filter(l => !['Lost', 'Paid'].includes(l.stage) && !l.dnc);
    if (f === 'new') L = L.filter(l => l.stage === 'New');
    if (q) L = L.filter(l => [l.name, l.phone, l.email, l.address, l.source, l.need].join(' ').toLowerCase().includes(q) || (C.digits(q) && C.digits(l.phone).includes(C.digits(q))));
    L.sort((a, b) => (b.updated || 0) - (a.updated || 0));
    const chips = [['active', 'Active'], ['new', 'New'], ['all', 'All']].map(([k, t]) => '<button class="chip' + (f === k ? ' on' : '') + '" data-act="leadF" data-x="' + k + '">' + t + '</button>').join('');
    return '<div class="bar"><input id="leadQ" type="search" placeholder="Search name, phone, address" value="' + esc(APP.leadQ || '') + '"><button class="btn pri" data-act="fastAdd">+ Lead</button></div><div class="chips">' + chips + '<span class="muted sm">' + L.length + ' shown · ' + APP.leadsList().length + ' total</span></div>' +
      L.slice(0, 150).map(l => '<div class="card row" data-act="go" data-v="lead" data-id="' + esc(l.id) + '"><div class="grow"><b>' + esc(l.name || C.prettyPhone(l.phone) || 'No name') + '</b><div class="muted clip">' + esc([l.stage, l.nextStep].filter(Boolean).join(' · ')) + '</div></div>' + (l.dnc ? '<span class="tag red">DNC</span>' : l.hold ? '<span class="tag held">Held</span>' : '') + '</div>').join('') +
      (L.length > 150 ? '<div class="empty">Search to see more.</div>' : '');
  };
  APP.acts.leadF = d => { APP.leadF = d.x; APP.render(); };
  document.addEventListener('input', e => { if (e.target.id === 'leadQ') { APP.leadQ = e.target.value; const p = e.target.selectionStart; APP.render(); const i = $('#leadQ'); i.focus(); i.setSelectionRange(p, p); } });

  APP.views.lead = function (id) {
    const l = APP.lead(id); if (!l) return '<div class="empty">Lead not found.</div>';
    const docs = Object.values(APP.S.docs).filter(d => d.leadId === l.id).sort((a, b) => (b.created || 0) - (a.created || 0));
    const ag = C.leadAgenda(APP.S, l, APP.now());
    const waiting = C.awaitingReply(l, APP.now());
    const ch = C.preferChannel(l);
    let h = '<button class="back" data-act="go" data-v="leads">‹ Leads</button><h2>' + esc(l.name || 'No name') + (l.hold ? ' <span class="tag held">Held</span>' : '') + '</h2>';
    if (l.dnc) h += '<div class="banner red">Do not contact' + (l.dncReason ? ': ' + esc(l.dncReason) : '') + '. No texts or follow-ups.</div>';
    if (l.hold) h += '<div class="banner warn">Held' + (l.holdReason ? ': ' + esc(l.holdReason) : '. Follow-up texts are paused.') + ' <button class="lnk" data-act="toggleHold" data-id="' + esc(l.id) + '">Resume</button></div>';
    if (waiting) h += '<div class="banner warn">They replied <span class="timer" data-since="' + C.lastIn(l) + '" data-hot="60"></span> ago and are waiting on you. <button class="lnk" data-act="replyHandled" data-id="' + esc(l.id) + '">Mark handled</button></div>';
    h += '<div class="muted">' + esc([C.prettyPhone(l.phone), l.email, l.address].filter(Boolean).join(' · ')) + ' <button class="lnk" data-act="editLead" data-id="' + esc(l.id) + '">Edit</button></div><div class="muted sm">' + esc([l.stage, ch === 'text' ? '' : 'Prefers ' + ch, l.source, l.trade].filter(Boolean).join(' · ')) + '</div>';
    h += '<div class="row gap wrap mt">';
    if (!l.dnc && l.phone) h += '<a class="btn" href="' + APP.telHref(l.phone) + '" data-act="callLead" data-id="' + esc(l.id) + '">Call</a>';
    if (!l.dnc && ch === 'email' && l.email) h += '<button class="btn pri" data-act="emailLead" data-id="' + esc(l.id) + '">Email draft</button><button class="btn" data-act="tplPick" data-id="' + esc(l.id) + '">Messages</button>';
    else if (!l.dnc && l.phone) h += '<button class="btn" data-act="textLead" data-id="' + esc(l.id) + '">Text</button><button class="btn" data-act="tplPick" data-id="' + esc(l.id) + '">Messages</button>';
    if (!l.dnc && ch !== 'email' && l.email) h += '<button class="btn" data-act="emailLead" data-id="' + esc(l.id) + '">Email</button>';
    h += '<button class="btn pri" data-act="newDoc" data-x="quote" data-id="' + esc(l.id) + '">+ Quote</button><button class="btn" data-act="newDoc" data-x="invoice" data-id="' + esc(l.id) + '">+ Invoice</button><button class="btn" data-act="logReply" data-id="' + esc(l.id) + '">Log a reply</button></div>';
    const cs = C.cheatSheet(APP.S, l, APP.now());
    h += '<div class="card cheat mt" id="cheat"><div class="row"><div class="k grow">Call cheat sheet</div><button class="lnk" data-act="bigCheat" data-id="' + esc(l.id) + '">Big text</button></div><ul>' + cs.map(x => '<li><span class="ck">' + esc(x.k) + ':</span> ' + esc(x.v) + '</li>').join('') + '</ul></div>';
    h += '<div class="k mt">Log what happened</div><div class="chips">' + [['replied', 'Replied'], ['booked', 'Booked'], ['won', 'Won'], ['lost', 'Lost'], ['noanswer', 'No answer']].map(([k, t]) => '<button class="chip" data-act="outcome" data-x="' + k + '" data-id="' + esc(l.id) + '">' + t + '</button>').join('') + '</div>';
    if (l.booking && l.booking.date) h += '<div class="banner" id="bookedBanner">Booked ' + esc(C.niceDay(l.booking.date)) + (l.booking.time ? ' at ' + esc(C.clock(l.booking.time)) : '') + (l.booking.what ? ': ' + esc(l.booking.what) : '') + (l.booking.amount ? ' · ' + C.money(l.booking.amount) : '') + '</div>';
    h += '<div class="card mt"><div class="k">Next step</div><div>' + esc(l.nextStep || 'None set') + (l.nextDate ? ' <span class="muted">· ' + esc(C.niceDay(l.nextDate)) + '</span>' : '') + '</div><button class="lnk" data-act="editNext" data-id="' + esc(l.id) + '">Change</button></div>';
    if (ag.length) h += '<h3 class="sec">Follow-up ' + (ch === 'email' ? 'emails' : 'texts') + ' (you tap Send)</h3>' + ag.slice(0, 8).map(it => '<div class="card"><div class="row"><b class="grow">' + esc(C.niceDay(it.date)) + (it.date <= C.today(APP.now()) ? ' <span class="tag">due</span>' : '') + '</b><span class="muted sm">' + (it.step >= 0 ? 'Day ' + it.day : 'Queued') + '</span></div><div class="tt">' + esc(it.text) + '</div>' + (it.date <= C.today(APP.now()) ? '<button class="btn pri sm" data-act="sendTouch" data-lead="' + esc(l.id) + '" data-doc="' + esc(it.docId) + '" data-step="' + it.step + '" data-cid="' + esc(it.customId) + '">' + (ch === 'email' ? 'Email now' : 'Text now') + '</button>' : '') + '</div>').join('');
    if (docs.length) h += '<h3 class="sec">Quotes and invoices</h3>' + docs.map(d => APP.docRow(d)).join('');
    if ((l.jobs || []).length) h += '<h3 class="sec">Jobs</h3>' + l.jobs.map(j => '<div class="card"><b>' + esc(j.type || 'Job') + '</b> <span class="muted">' + esc(String(j.start || '').slice(0, 10)) + '</span><div class="muted">' + (j.amount ? C.money(j.amount) + ' · ' : '') + esc(j.pay_status || '') + '</div></div>').join('');
    h += '<h3 class="sec">Timeline</h3>' + ((l.log || []).slice().reverse().slice(0, 40).map(e => '<div class="tl ' + (e.dir === 'in' ? 'in' : '') + (e.test ? ' test' : '') + '"><span class="muted sm">' + esc(C.stampOf(e.at)) + ' · ' + (e.test ? 'TEST · ' : '') + (e.dir === 'in' ? 'Reply' : 'Sent') + ' · ' + esc(e.ch) + '</span><div>' + esc(e.text).slice(0, 400) + '</div></div>').join('') || '<div class="empty">No messages yet.</div>');
    if (l.notes) h += '<h3 class="sec">Notes</h3><div class="card pre">' + esc(l.notes).slice(0, 2000) + '</div>';
    h += '<div class="row gap mt"><button class="btn" data-act="editLead" data-id="' + esc(l.id) + '">Edit contact</button>' + (l.dnc ? '' : '<button class="btn" data-act="setDnc" data-id="' + esc(l.id) + '">Do not contact</button>') + '</div>';
    return h;
  };
  APP.docRow = function (d) {
    const open = C.openAmount(d), st = d.status === 'paid' ? 'Paid' : d.status === 'superseded' ? 'Replaced' : d.status === 'closed' ? 'Closed' : (d.hold || d.ladderHold) ? 'Held' : d.sentAt ? (C.hasInvoice(d) && C.balance(d) > 0 ? 'Unpaid' : 'Sent') : 'Draft';
    return '<div class="card row" data-act="go" data-v="doc" data-id="' + esc(d.id) + '"><div class="grow"><b>' + esc(typeName(d)) + ' ' + esc(d.no) + '</b><div class="muted">' + esc((d.cust && d.cust.name) || '') + ' · ' + esc(C.niceDay(d.date)) + (d.outcome && !d.won ? ' · ' + esc(d.outcome) : '') + '</div></div><span class="tag ' + (st === 'Paid' ? 'green' : st === 'Unpaid' ? 'red' : '') + '">' + st + '</span><div class="amt">' + (open ? C.money(open) : C.hasInvoice(d) ? C.money(C.invoiceTotal(d)) : '') + '</div></div>';
  };
  APP.acts.textLead = function (ds) {
    const l = APP.lead(ds.id);
    APP.sheet('<h3>Text ' + esc(C.first(l.name)) + '</h3><textarea id="txtBody" rows="4" placeholder="Message"></textarea><div class="muted sm">Opens Messages on your phone. You press send there.</div><div class="row gap mt"><button class="btn pri grow" data-act="textGo" data-id="' + esc(l.id) + '">Open Messages</button></div>');
  };
  APP.acts.textGo = function (ds) {
    const l = APP.lead(ds.id), t = $('#txtBody').value.trim();
    const ch = ds.ch || C.preferChannel(l);
    if (C.lastOutMsgDay(l) === C.today(APP.now()) && !confirm('You already messaged ' + C.first(l.name) + ' today. Send another anyway?')) return;
    if (ch === 'email') { APP.lastMail = APP.mailHref(l.email, ds.subj || '', t); APP.open(APP.lastMail); APP.logOut(l, 'email', t); }
    else { APP.open(APP.smsHref(l.phone, t)); APP.logOut(l, 'text', t); }
    APP.save(); APP.closeSheet(); APP.render();
  };
  APP.acts.emailLead = function (ds) {
    const l = APP.lead(ds.id); if (!l || l.dnc) return APP.toast('Do not contact.');
    const d = APP.latestDoc(l), subj = d ? (APP.typeName(d) + ' ' + d.no) : '';
    const t = C.message(APP.S, d ? (d.type === 'invoice' ? 'invoiceSend' : d.type === 'combo' ? 'comboSend' : 'quoteSend') : 'newLead', l, d);
    APP.sheet('<h3>Email ' + esc(C.first(l.name)) + '</h3><div class="muted sm">To ' + esc(l.email || 'no email on file') + (subj ? ' · ' + esc(subj) : '') + '</div><textarea id="txtBody" rows="5">' + esc(t) + '</textarea><div class="muted sm">Opens Mail with the draft. If a PDF is on this lead, use Share PDF on the quote to attach it.</div><div class="row gap mt"><button class="btn pri grow" data-act="textGo" data-id="' + esc(l.id) + '" data-ch="email" data-subj="' + esc(subj) + '">Open Mail</button>' + (d ? '<button class="btn grow" data-act="resend" data-id="' + esc(d.id) + '">Share PDF</button>' : '') + '</div>');
  };
  APP.acts.replyHandled = d => { const l = APP.lead(d.id); l.replyHandled = true; APP.touch(l); APP.save(); APP.render(); };
  APP.acts.editNext = function (ds) {
    const l = APP.lead(ds.id);
    APP.sheet('<h3>Next step</h3><input id="nsT" value="' + esc(l.nextStep) + '" placeholder="What happens next"><input id="nsD" type="date" value="' + esc(l.nextDate) + '"><button class="btn pri wide mt" data-act="saveNext" data-id="' + esc(l.id) + '">Save</button>');
  };
  APP.acts.saveNext = d => { const l = APP.lead(d.id); l.nextStep = $('#nsT').value.trim(); l.nextDate = $('#nsD').value; APP.touch(l); APP.save(); APP.closeSheet(); APP.render(); };
  APP.acts.editLead = function (ds) {
    const l = APP.lead(ds.id), ch = C.preferChannel(l);
    APP.sheet('<h3>Edit lead</h3>' + ['name', 'phone', 'email', 'address', 'source', 'need', 'altPhone', 'company'].map(k => '<label>' + k + '<input data-f="' + k + '" value="' + esc(l[k]) + '"></label>').join('') +
      '<label>Stage<select data-f="stage">' + ['New', 'Contacted', 'Estimate sent', 'Booked', 'Job done', 'Paid', 'Lost'].map(s => '<option' + (l.stage === s ? ' selected' : '') + '>' + s + '</option>').join('') + '</select></label>' +
      '<div class="k mt">Preferred channel</div><div class="chips" id="chPick">' + ['text', 'email', 'call'].map(c => '<button type="button" class="chip' + (ch === c ? ' on' : '') + '" data-act="setChan" data-x="' + c + '">' + c + '</button>').join('') + '</div>' +
      '<label class="row gap mt"><input type="checkbox" id="holdOn"' + (l.hold ? ' checked' : '') + '> Hold follow-ups</label>' +
      '<button class="btn pri wide mt" data-act="saveLead" data-id="' + esc(l.id) + '">Save</button>');
  };
  APP.acts.setChan = (d, el) => { $$('#chPick .chip').forEach(b => b.classList.remove('on')); el.classList.add('on'); };
  APP.acts.saveLead = d => { const l = APP.lead(d.id), before = {}; $$('.sheet-card [data-f]').forEach(i => { const v = i.value.trim(); if ((l[i.dataset.f] || '') !== v) before[i.dataset.f] = l[i.dataset.f] || ''; l[i.dataset.f] = i.dataset.f === 'phone' && C.digits(v).length === 10 ? C.prettyPhone(v) : v; });
    const chEl = $('#chPick .chip.on'), ch = chEl ? chEl.dataset.x : '';
    if (ch && ch !== (l.channel || '')) { before.channel = l.channel || ''; l.channel = ch; }
    const holdOn = !!( $('#holdOn') && $('#holdOn').checked );
    if (holdOn !== !!l.hold) { before.hold = l.hold ? 'yes' : 'no'; l.hold = holdOn; l.holdTouched = true; if (holdOn && !l.holdReason) l.holdReason = 'Held by you.'; }
    if (Object.keys(before).length) { l.log = l.log || []; l.log.push({ at: APP.now(), dir: 'note', ch: 'edit', text: 'Contact changed: ' + Object.keys(before).map(k => k + ' was "' + before[k] + '"').join(', ') }); }
    l.v3edited = true; APP.touch(l); APP.save(); APP.closeSheet(); APP.render(); };
  APP.acts.toggleHold = d => { const l = APP.lead(d.id); l.hold = !l.hold; l.holdTouched = true; if (l.hold && !l.holdReason) l.holdReason = 'Held by you.'; APP.touch(l); APP.save(); APP.render(); };
  APP.acts.setDnc = d => { const l = APP.lead(d.id), r = prompt('Do not contact. Reason?', 'Asked not to be contacted'); if (r == null) return; l.dnc = true; l.dncReason = r; APP.touch(l); APP.save(); APP.render(); };
  APP.acts.bigCheat = function (ds) { const l = APP.lead(ds.id); APP.sheet('<div class="big-cheat"><h3>' + esc(l.name) + '</h3><div class="card cheat"><ul>' + C.cheatSheet(APP.S, l, APP.now()).map(x => '<li><span class="ck">' + esc(x.k) + ':</span> ' + esc(x.v) + '</li>').join('') + '</ul></div></div>'); };
  // outcomes: replied, booked, won, lost, no answer. Each one is logged on the lead so nothing sits open.
  APP.acts.outcome = function (ds) {
    const l = APP.lead(ds.id), k = ds.x, at = APP.now();
    const log = (t, extra) => { l.log = l.log || []; l.log.push(Object.assign({ at, dir: 'note', ch: 'outcome', text: t, outcome: k }, extra || {})); l.outcome = k; APP.touch(l); };
    if (k === 'replied') return APP.acts.logReply({ id: l.id });
    if (k === 'booked') return APP.sheet('<h3>Book ' + esc(C.first(l.name)) + '</h3><label>Day<input id="bkD" type="date" value="' + C.addDays(C.today(at), 1) + '"></label><label>Time<input id="bkT" type="time" value="09:00"></label><label>What<input id="bkW" placeholder="Furnace repair" value="' + esc(l.need || '') + '"></label><button class="btn pri wide mt" data-act="bookSave" data-id="' + esc(l.id) + '">Save + booking text</button>');
    if (k === 'won') { log('Won'); l.stage = 'Booked'; const q = Object.values(APP.S.docs).filter(d => d.leadId === l.id && C.hasQuote(d) && C.isOpen(d) && d.sentAt).pop(); APP.save(); if (q) { APP.go('doc', q.id); APP.acts.pickOpt({ id: q.id }); } else APP.render(); return; }
    if (k === 'lost') { const r = prompt('Lost. Why? (price, went with someone else, no answer...)', 'Price'); if (r == null) return; log('Lost: ' + r); l.stage = 'Lost'; l.lostReason = r; Object.values(APP.S.docs).filter(d => d.leadId === l.id && C.isOpen(d)).forEach(d => { if (C.hasQuote(d) && !C.hasInvoice(d)) { d.status = 'closed'; d.closedReason = 'Lost: ' + r; APP.touch(d); } }); APP.save(); APP.render(); return APP.toast('Logged as lost. Its quote follow-ups stopped.'); }
    if (k === 'noanswer') { log('Called, no answer'); APP.logOut(l, 'call', 'Called, no answer'); APP.save(); APP.render(); return APP.toast('Logged. Try a text: Messages > Missed call.'); }
  };
  APP.acts.bookSave = function (ds) { const l = APP.lead(ds.id); const date = $('#bkD').value, time = $('#bkT').value;
    const warn = C.scheduleWarn(APP.S, date, time); if (warn && !confirm('This day has a conflict: ' + warn + '\nBook it anyway?')) return;
    l.booking = { date, time, what: $('#bkW').value.trim() }; l.stage = 'Booked'; l.log = l.log || []; l.log.push({ at: APP.now(), dir: 'note', ch: 'outcome', text: 'Booked ' + C.niceDay(l.booking.date) + ' ' + C.clock(l.booking.time), outcome: 'booked' }); l.outcome = 'booked'; l.replyHandled = true; APP.touch(l); APP.save(); APP.acts.tplSend({ id: l.id, k: 'booking' }); };
  // messages: every template, filled from the lead and its latest quote or invoice
  APP.latestDoc = l => Object.values(APP.S.docs).filter(d => d.leadId === l.id && d.status !== 'superseded').sort((a, b) => (b.sentAt || b.created || 0) - (a.sentAt || a.created || 0))[0] || null;
  APP.acts.tplPick = function (ds) {
    const l = APP.lead(ds.id), d = APP.latestDoc(l);
    const keys = ['newLead', 'missedCall', 'booking', 'onTheWay', 'thankYou'].concat(d ? [d.type === 'invoice' ? 'invoiceSend' : d.type === 'combo' ? 'comboSend' : 'quoteSend'] : []);
    APP.sheet('<h3>Message ' + esc(C.first(l.name)) + '</h3><div class="muted sm">Filled in for you. Tap one to open ' + (C.preferChannel(l) === 'email' ? 'Mail' : 'Messages') + '.</div>' + keys.map(k => '<div class="card" data-act="tplSend" data-k="' + k + '" data-id="' + esc(l.id) + '"><div class="k">' + esc(C.TEMPLATE_NAMES[k]) + '</div><div>' + esc(C.message(APP.S, k, l, /Send$/.test(k) ? d : null)) + '</div></div>').join(''));
  };
  APP.acts.tplSend = function (ds) {
    const l = APP.lead(ds.id); if (!l || l.dnc) return APP.toast('Do not contact.'); const d = /Send$/.test(ds.k) ? APP.latestDoc(l) : null;
    const t = C.message(APP.S, ds.k, l, d);
    const ch = C.preferChannel(l); APP.sheet('<h3>' + esc(C.TEMPLATE_NAMES[ds.k]) + '</h3><textarea id="txtBody" rows="5">' + esc(t) + '</textarea><div class="muted sm">Opens ' + (ch === 'email' ? 'Mail' : 'Messages') + ' on your phone. You press send there.</div><button class="btn pri wide mt" data-act="textGo" data-id="' + esc(l.id) + '" data-k="' + esc(ds.k) + '" data-ch="' + ch + '">' + (ch === 'email' ? 'Open Mail' : 'Open Messages') + '</button>');
  };

  // ---------- replies (paste a reply; email replies come from the sync script when it is on) ----------
  APP.acts.logReply = function (ds) {
    const l = ds.id ? APP.lead(ds.id) : null;
    APP.sheet('<h3>Log a reply' + (l ? ' from ' + esc(C.first(l.name)) : '') + '</h3>' + (l ? '' : '<input id="rpWho" placeholder="Their phone or name">') +
      '<textarea id="rpTxt" rows="4" placeholder="Paste what they said"></textarea><div class="chips">' + ['text', 'email', 'call', 'other'].map((c, i) => '<button class="chip' + (i ? '' : ' on') + '" data-act="rpCh" data-x="' + c + '">' + c + '</button>').join('') + '</div>' +
      '<button class="btn pri wide mt" data-act="saveReply" data-id="' + esc(l ? l.id : '') + '">Save to lead</button>');
  };
  APP.acts.rpCh = (d, el) => { $$('.sheet-card [data-act=rpCh]').forEach(b => b.classList.remove('on')); el.classList.add('on'); };
  APP.acts.saveReply = function (ds) {
    let l = ds.id ? APP.lead(ds.id) : null; const txt = $('#rpTxt').value.trim(); if (!txt) return;
    if (!l) { const w = $('#rpWho').value.trim(), dg = C.digits(w); l = APP.leadsList().find(x => (dg.length >= 7 && C.digits(x.phone) === dg) || (w && x.name.toLowerCase() === w.toLowerCase())); if (!l) { l = APP.newLead({ name: dg ? '' : w, phone: dg ? w : '', source: 'Reply' }); } }
    const ch = ($('.sheet-card [data-act=rpCh].on') || {}).dataset.x || 'text';
    l.log = l.log || []; l.log.push({ at: APP.now(), dir: 'in', ch, text: txt }); l.replyHandled = false; APP.touch(l); APP.save(); APP.go('lead', l.id); APP.toast('Reply saved on ' + (l.name || 'the lead') + '.');
  };

  // ---------- fast add: name, phone, address + source ----------
  APP.newLead = function (o) {
    const now = APP.now(), id = C.uid('L');
    const l = Object.assign({ id, name: '', phone: '', email: '', address: '', source: '', trade: (APP.S.brands[0] && APP.S.brands[0].trade) || 'hvac', stage: 'New', notes: '', need: '', created: now, updated: now, nextStep: '', nextDate: '', dnc: false, touches: [], jobs: [], log: [], isNew: true }, o || {});
    APP.S.leads[l.id] = l; return l;
  };
  const SOURCES = ['Referral', 'Google', 'Facebook', 'Nextdoor', 'Repeat', 'Yard sign', 'Other'];
  APP.acts.fastAdd = function () {
    APP.sheet('<h3>New lead or job</h3><input id="faName" placeholder="Name" autocomplete="off"><input id="faPhone" type="tel" inputmode="tel" placeholder="Phone"><input id="faAddr" placeholder="Address" autocomplete="off">' +
      '<div class="chips" id="faSrc">' + SOURCES.map(s => '<button class="chip" data-act="faSrc" data-x="' + s + '">' + s + '</button>').join('') + '</div><input id="faRef" class="hide" placeholder="Referred by (name)">' +
      '<div class="row gap mt"><button class="btn pri grow" data-act="faSave">Save lead</button><button class="btn grow" data-act="faSave" data-x="quote">Save + quote</button></div>', c => $('#faName', c).focus());
  };
  APP.acts.faSrc = (d, el) => { $$('#faSrc .chip').forEach(b => b.classList.remove('on')); el.classList.add('on'); $('#faRef').classList.toggle('hide', d.x !== 'Referral'); if (d.x === 'Referral') $('#faRef').focus(); };
  APP.acts.faSave = function (ds) {
    const name = $('#faName').value.trim(), phone = $('#faPhone').value.trim(), addr = $('#faAddr').value.trim();
    if (!name && !phone) return APP.toast('Add a name or phone.');
    const src = ($('#faSrc .chip.on') || {}).dataset ? ($('#faSrc .chip.on') ? $('#faSrc .chip.on').dataset.x : '') : '';
    const ref = $('#faRef').value.trim();
    const dup = C.digits(phone).length === 10 && APP.leadsList().find(x => C.digits(x.phone) === C.digits(phone));
    if (dup && !confirm(dup.name + ' already has this phone. Add anyway?')) { APP.go('lead', dup.id); return; }
    const l = APP.newLead({ name, phone: C.prettyPhone(phone), address: addr, source: src === 'Referral' && ref ? 'Referral: ' + ref : src || 'Other', referredBy: ref || '' });
    APP.save(); APP.toast('Saved ' + (name || phone) + '.');
    if (ds.x === 'quote') APP.acts.newDoc({ x: 'quote', id: l.id }); else APP.go('lead', l.id);
  };
  APP.acts.plus = function () {
    APP.sheet('<h3>Add</h3><div class="grid2"><button class="btn big" data-act="fastAdd">Lead or job</button><button class="btn big pri" data-act="newDoc" data-x="quote">Quote</button><button class="btn big" data-act="newDoc" data-x="invoice">Invoice</button><button class="btn big" data-act="newDoc" data-x="combo">Invoice + quote</button><button class="btn big" data-act="logReply">Paste a reply</button><button class="btn big" data-act="go" data-v="capture">Get leads</button></div>');
  };

  // ---------- docs list ----------
  APP.views.docs = function () {
    const f = APP.docF || 'open'; let D = Object.values(APP.S.docs);
    if (f === 'open') D = D.filter(d => C.isOpen(d) || (!d.sentAt && d.status === 'draft'));
    if (f === 'paid') D = D.filter(d => d.status === 'paid' || C.paidAmt(d) > 0);
    D.sort((a, b) => (b.updated || b.created || 0) - (a.updated || a.created || 0));
    return '<div class="bar"><h2 class="grow">Quotes and invoices</h2><button class="btn pri" data-act="plus">+ New</button></div><div class="chips">' + [['open', 'Open'], ['paid', 'Paid'], ['all', 'All']].map(([k, t]) => '<button class="chip' + (f === k ? ' on' : '') + '" data-act="docF" data-x="' + k + '">' + t + '</button>').join('') + '</div>' +
      (D.map(APP.docRow).join('') || '<div class="empty">None yet.</div>');
  };
  APP.acts.docF = d => { APP.docF = d.x; APP.render(); };

  // ---------- boot ----------
  APP.boot = async function () {
    const t = STORE.current() || (STORE.tenants()[0] || '');
    let s = t ? STORE.load(t) : null;
    const h = location.hash;
    if (/#c3=/.test(h)) { try { await APP.restoreFromLink(h); s = STORE.load(STORE.current()); } catch (e) { APP.toast('That restore link did not work: ' + e.message); } }
    // Private owner/setup links from the old app. New visitors with no hash and no saved session still see setup.
    if (!s && /(?:#|&)(?:owner|setup)=/.test(h)) { try { s = await APP.restoreOwnerLink(h); } catch (e) { APP.toast('That restore link did not work: ' + e.message); } }
    if (!s && (APP.oldConn() || APP.oldLocal())) { try { s = await APP.importOld(true); } catch (e) { console.warn(e); } }
    if (!s) { APP.S = null; APP.firstRun(); return; }
    APP.S = s; APP.ensure(); STORE.open(s.tenant.id);
    if (/#add=/.test(location.hash)) APP.addFromLink(location.hash);
    const m = /^#(\w+)(?:\/(.+))?$/.exec(location.hash || ''); if (m && APP.views[m[1]]) { APP.view = m[1]; APP.arg = m[2] ? decodeURIComponent(m[2]) : null; }
    APP.render();
    if (STORE.Hosted.on()) APP.pullHosted();
  };
  APP.ensure = function () {
    const s = APP.S; s.pricebook = s.pricebook && s.pricebook.length ? s.pricebook : (window.SEED ? window.SEED.pricebook() : []);
    s.forms = s.forms || []; s.inbox = s.inbox || []; s.settings = Object.assign({ plan: 'local', plans: { local: '$49/mo', hosted: '$99/mo' } }, s.settings || {});
    if (!s.brands.length && window.SEED) s.brands = window.SEED.brands();
    s.brands.forEach(b => { if (b.partner == null) b.partner = b.trade === 'hvac' && !/knockout/i.test(b.name); if (/knockout/i.test(b.name)) b.partner = false; });
    if (!s.me.name) s.me.name = 'Bryton';
    const ver = s.appVer; C.upgrade(s); if (s.appVer !== ver) STORE.save(s);
  };
  window.addEventListener('DOMContentLoaded', () => { APP.boot(); if ('serviceWorker' in navigator && !window.C3_TEST && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {}); });
})();
window.addEventListener('hashchange', () => { if (/#add=/.test(location.hash) && window.APP.S) { window.APP.addFromLink(location.hash); window.APP.render(); } });
