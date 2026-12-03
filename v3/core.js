/* KEG CRM v3 core: pure logic (money, dates, ladder, board, migration). No DOM. Runs in the browser and in node tests. */
(function (root) {
  'use strict';
  const TZ = 'America/Los_Angeles';
  const LADDER = [2, 5, 10, 21];          // then every 30 days
  const MONTHLY = 30, MAX_STEPS = 16;
  const NEW_ERA = 'With partner New Era AC Service & Repair, CSLB #1037286 (C-20)';

  // ---------- dates (PT calendar days as YYYY-MM-DD) ----------
  function ptParts(ms) {
    const f = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    const o = {}; f.formatToParts(new Date(ms)).forEach(p => { o[p.type] = p.value; }); return o;
  }
  function dayOf(ms) { const p = ptParts(ms); return p.year + '-' + p.month + '-' + p.day; }
  function stampOf(ms) { const p = ptParts(ms); return p.year + '-' + p.month + '-' + p.day + ' ' + p.hour + ':' + p.minute; }
  function today(now) { return dayOf(now == null ? Date.now() : now); }
  function addDays(day, n) { const d = new Date(day + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
  function diffDays(a, b) { return Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5); }
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  function niceDay(day) { if (!day) return ''; const d = new Date(day + 'T12:00:00Z'); return DOW[d.getUTCDay()] + ' ' + MON[d.getUTCMonth()] + ' ' + d.getUTCDate(); }
  function longDay(day) { if (!day) return ''; const d = new Date(day + 'T12:00:00Z'); return MONTHS[d.getUTCMonth()] + ' ' + d.getUTCDate() + ', ' + d.getUTCFullYear(); }
  // old app stamps 'YYYY-MM-DD HH:MM' are PT wall time; turn into ms (good enough: PST/PDT guess by month)
  function ptStampToMs(s) {
    const m = /^(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}):(\d{2}))?/.exec(String(s || '')); if (!m) return 0;
    const mo = +m[1].slice(5, 7), off = (mo >= 4 && mo <= 10) ? 7 : 8;
    return Date.parse(m[1] + 'T' + (m[2] || '12') + ':' + (m[3] || '00') + ':00Z') + off * 36e5;
  }

  // ---------- money: whole dollars only ----------
  function whole(n) { n = Number(String(n == null ? '' : n).replace(/[$,\s]/g, '')); return isFinite(n) ? Math.round(n) : 0; }
  function money(n) { n = whole(n); return (n < 0 ? '-$' : '$') + Math.abs(n).toLocaleString('en-US'); }
  function sum(a, f) { return (a || []).reduce((s, x) => s + whole(f ? f(x) : x), 0); }

  // ---------- documents ----------
  // doc: {type:'quote'|'invoice'|'combo', charges:[{name,desc,amt}], options:[{key,name,desc,lines:[{name,desc,amt}],deposit,rec,tier}],
  //       credit:{label,amt}, addons:[{name,desc,amt}], payments:[{amt,tip,method,test}] }
  function hasQuote(d) { return d.type === 'quote' || d.type === 'combo'; }
  function hasInvoice(d) { return d.type === 'invoice' || d.type === 'combo'; }
  function creditAmt(d) { return d.credit && whole(d.credit.amt) > 0 ? whole(d.credit.amt) : 0; }
  function optionPrice(o) { return sum(o.lines, l => l.amt); }
  function optionTotal(d, o) { return optionPrice(o) - (o.noCredit ? 0 : creditAmt(d)); }
  function invoiceTotal(d) { return sum(d.charges, c => c.amt) - (d.type === 'invoice' ? creditAmt(d) : 0); }
  function realPayments(d) { return (d.payments || []).filter(p => !p.test && !p.void); }
  function paidAmt(d) { return sum(realPayments(d), p => p.amt); }      // tips are never in amt
  function tipAmt(d) { return sum(realPayments(d), p => p.tip); }
  function balance(d) { return hasInvoice(d) ? Math.max(0, invoiceTotal(d) - paidAmt(d)) : 0; }
  function brandOf(state, d) { return (state.brands || []).find(b => b.id === d.brandId) || (state.brands || [])[0] || {}; }
  function isKnockout(brand) { return /knockout/i.test(brand.name || '') || brand.partner === false && brand.trade === 'plumbing'; }
  // New Era line: only on options whose balance is $1,000 or more, never on Knockout, only when the brand uses the partner
  function partnerOptions(state, d) {
    const b = brandOf(state, d); if (!b.partner || isKnockout(b) || !hasQuote(d)) return [];
    return (d.options || []).filter(o => optionTotal(d, o) >= 1000).map(o => o.key);
  }
  function partnerLine(state, d) {
    const ks = partnerOptions(state, d), all = (d.options || []).length;
    if (!ks.length) return '';
    if (ks.length === all) return NEW_ERA;
    return (ks.length === 1 ? 'Option ' + ks[0] : 'Options ' + ks.slice(0, -1).join(', ') + ' and ' + ks[ks.length - 1]) + ': ' + NEW_ERA.charAt(0).toLowerCase() + NEW_ERA.slice(1);
  }
  function optionRange(d) {
    const t = (d.options || []).map(o => optionTotal(d, o)); if (!t.length) return [0, 0];
    return [Math.min.apply(null, t), Math.max.apply(null, t)];
  }
  // what the money board counts for a doc
  function openAmount(d) {
    if (['closed', 'superseded', 'void', 'draft-deleted'].includes(d.status)) return 0;
    if (hasInvoice(d) && balance(d) > 0) return balance(d) + (d.type === 'combo' && !d.won ? 0 : 0);
    if (hasQuote(d) && !d.won && d.status !== 'won') { const r = (d.options || []).find(o => o.rec) || (d.options || [])[0]; return r ? optionTotal(d, r) : 0; }
    return 0;
  }
  function isOpen(d) { return openAmount(d) > 0; }
  function isSent(d) { return !!d.sentAt; }
  function sentDay(d) { return d.sentAt ? dayOf(d.sentAt) : ''; }
  /* v3.0.4: a later lead.ladder.start (copied from the old app's ladder_start) moves the auto ladder so monthly steps stay on that cadence after custom one-tap touches are done. Never earlier than the doc's own send day. */
  function ladderOrigin(lead, d) {
    const sd = sentDay(d);
    const ls = String((lead && lead.ladder && lead.ladder.start) || (lead && lead.ladder_start) || '').slice(0, 10);
    if (sd && ls) return ls > sd ? ls : sd;
    return ls || sd || '';
  }

  // ---------- ladder ----------
  function stepDays(i) { return i < LADDER.length ? LADDER[i] : LADDER[LADDER.length - 1] + MONTHLY * (i - LADDER.length + 1); }
  function ladderDates(start) { const out = []; for (let i = 0; i < MAX_STEPS; i++) out.push({ step: i, day: stepDays(i), date: addDays(start, stepDays(i)) }); return out; }
  function first(n) { return String(n || '').trim().split(/\s+/)[0] || 'there'; }
  // a name like "Maria Lopez's son" is the whole name on send/text button labels; also show the phone's last 4. first() stays first-word for message bodies.
  const REL_WORD = /^(son|daughter|wife|husband|mom|dad|mother|father|brother|sister|kid|child|parent|partner|friend|grandson|granddaughter|nephew|niece|cousin|grandchild)$/i;
  function shortName(n) {
    n = String(n || '').replace(/^Demo:\s*/, '').trim();
    if (!n) return '';
    const parts = n.split(/\s+/);
    const i = parts.findIndex(w => /'s$/i.test(w));
    if (i >= 0 && i + 1 < parts.length && REL_WORD.test(String(parts[i + 1] || '').replace(/[^A-Za-z]/g, ''))) return n;
    return parts[0] || '';
  }
  function textWho(l) {
    if (!l) return '';
    const n = shortName(l.text_as || l.name || (l.cust && l.cust.name) || '');
    const d = digits(l.phone || (l.cust && l.cust.phone) || '');
    const last4 = d && d.length >= 4 ? d.slice(-4) : '';
    return n && last4 ? n + ' \u00b7 ' + last4 : n;
  }
  // v3.0.10: a queued one-tap can go to a supplier/partner number instead of the lead
  function touchRecipient(t) {
    if (!t) return null;
    const phone = digits(t.phone || t.to_phone || t.toPhone || '');
    const to = String(t.to || t.to_name || t.toName || '').trim();
    if (!phone) return null;
    return { phone: phone, to: to };
  }
  function whoLabel(name, phone) {
    const n = String(name || '').trim();
    const d = digits(phone);
    const last4 = d && d.length >= 4 ? d.slice(-4) : '';
    return n && last4 ? n + ' \u00b7 ' + last4 : n;
  }
  function fill(t, ctx) { return String(t || '').replace(/\{(\w+)\}/g, (m, k) => ctx[k] != null && ctx[k] !== '' ? ctx[k] : '').replace(/\s+([.,!?])/g, '$1').replace(/ {2,}/g, ' ').trim(); }
  const TOUCH = {
    quote: [
      'Hi {first}, just checking in on the quote. Happy to answer any questions, and no rush. {me}',
      'Hi {first}, wanted to make sure the quote came through okay. Want me to walk you through the options? {me}',
      'Hi {first}, the quote is good through {valid}. If anything changed or you want a different option, just text me. {me}',
      'Hi {first}, checking back on your quote. No pressure at all, I am here when you are ready. {me}',
      'Hi {first}, just a friendly check-in from {brand}. If you still need help, I am a text away. {me}'
    ],
    invoice: [
      'Hi {first}, thank you again! Friendly reminder the invoice for {bal} is open. Zelle, Venmo or cash all work. {me}',
      'Hi {first}, just checking in on the {bal} invoice. Let me know if you have any questions. {me}',
      'Hi {first}, a quick reminder that {bal} is still open on your invoice. Thank you! {me}',
      'Hi {first}, checking back on the open {bal}. If something is off on the bill, just text me and I will fix it. {me}',
      'Hi {first}, friendly monthly reminder from {brand}: {bal} is still open. Thank you! {me}'
    ]
  };
  function touchText(state, d, lead, step) {
    const b = brandOf(state, d), kind = hasInvoice(d) && balance(d) > 0 ? 'invoice' : 'quote';
    const arr = (state.settings && state.settings.touchTexts && state.settings.touchTexts[kind]) || TOUCH[kind];
    const ctx = { first: first((lead && lead.name) || (d.cust && d.cust.name)), me: '- ' + ((state.me && state.me.name) || ''), brand: b.name || '',
      valid: d.validUntil ? MON[+d.validUntil.slice(5, 7) - 1] + ' ' + (+d.validUntil.slice(8, 10)) : 'a couple of weeks', bal: money(balance(d)), no: d.no || '' };
    if (!ctx.me || ctx.me === '- ') ctx.me = '';
    return fill(arr[Math.min(step, arr.length - 1)], ctx);
  }
  function lastOutTextDay(lead) {
    let best = ''; (lead && lead.log || []).forEach(e => { if (e.dir === 'out' && !e.test && (e.ch === 'text' || e.ch === 'touch' || e.ch === 'sms')) { const d = dayOf(e.at); if (d > best) best = d; } }); return best;
  }
  // one outbound text or email per lead per day (calls do not count)
  function lastOutMsgDay(lead) {
    let best = ''; (lead && lead.log || []).forEach(e => { if (e.dir === 'out' && !e.test && /^(text|touch|sms|email|mail)$/i.test(e.ch || '')) { const d = dayOf(e.at); if (d > best) best = d; } }); return best;
  }
  function isDead(d) { return !d || ['closed', 'superseded', 'void', 'draft-deleted'].includes(d.status) || !!d.supersededBy && d.status === 'superseded'; }
  function leadHeld(l) { return !!(l && (l.hold === true || /^(y|yes|true|1|on)$/i.test(String(l.hold == null ? '' : l.hold).trim()))); }
  function docHeld(d) { return !!(d && (d.hold || d.ladderHold)); }
  function isChasing(d, l) { return !!(d && isSent(d) && isOpen(d) && !isDead(d) && !leadHeld(l) && !docHeld(d)); }
  function jobWhen(j) {
    const s = String((j && j.start) || '');
    const tm = /[ T](\d{2}:\d{2})/.exec(s);
    return { date: s.slice(0, 10), time: (tm && tm[1]) || (j && j.time) || '' };
  }
  function bookingsAhead(l, now) {
    const td = today(now), out = [];
    if (!l || l.dnc) return out;
    const seen = {};
    const add = (date, time, what, amount, jobId) => {
      if (!date || date < td) return;
      const k = date + '|' + (time || '') + '|' + (jobId || what || '');
      if (seen[k]) return; seen[k] = 1;
      out.push({ date, time: time || '', what: what || '', amount: whole(amount), jobId: jobId || '' });
    };
    const bj = l.booking && l.booking.jobId && (l.jobs || []).find(j => j && j.id === l.booking.jobId);
    const bookingDone = !!(bj && (bj.done || bj.canceled || (/^paid/i.test(String(bj.pay_status || '')) && l.booking.date <= td)));
    if (l.booking && l.booking.date && !bookingDone) add(l.booking.date, l.booking.time, l.booking.what, l.booking.amount, l.booking.jobId);
    (l.jobs || []).forEach(j => {
      if (!j || j.done || j.canceled) return;
      const w = jobWhen(j); if (/^paid/i.test(String(j.pay_status || '')) && w.date <= td) return;   // done and paid today: it is Completed, not Booked
      if (l.booking && l.booking.date === w.date && (!l.booking.jobId || l.booking.jobId === j.id) && !bookingDone) return;
      add(w.date, w.time, j.type || j.note || '', j.amount, j.id);
    });
    out.sort((a, b) => (a.date + (a.time || '')) < (b.date + (b.time || '')) ? -1 : 1);
    return out;
  }
  function awaitingReply(l, now) {
    if (!l || l.replyHandled || l.dnc) return false;
    if (bookingsAhead(l, now).length) return false;
    const li = lastIn(l); return !!(li && li > lastOut(l));
  }
  function nameKey(n) { return String(n || '').toLowerCase().replace(/[^a-z\s]/g, ' ').split(/\s+/).filter(w => w.length > 1).join(' '); }
  function preferChannel(l) {
    const c = String((l && (l.channel || l.prefer)) || '').toLowerCase();
    if (c === 'email' || c === 'mail') return 'email';
    if (c === 'call' || c === 'phone') return 'call';
    if (c === 'text' || c === 'sms') return 'text';
    return inferChannel(l);
  }
  function inferChannel(l) {
    if (!l) return 'text';
    const n = { text: 0, email: 0, call: 0 };
    (l.log || []).forEach(e => {
      const ch = String(e.ch || '').toLowerCase();
      if (/^(text|sms|imessage|touch)$/.test(ch)) n.text++;
      else if (/^(email|mail)$/.test(ch)) n.email++;
      else if (/^(call|phone)$/.test(ch)) n.call++;
    });
    const blob = [l.notes, l.nextStep, l.next_step, l.need].join(' ');
    if (/\bno texts?\b|\bemail only\b|\blandline\b/i.test(blob) && (n.email || l.email)) return 'email';
    if (n.email >= n.text && n.email >= n.call && n.email > 0) return 'email';
    if (n.call > n.text && n.call > n.email) return 'call';
    return 'text';
  }
  function isOldHeld(l) {
    if (!l) return false;
    if (l.hold === true || /^(y|yes|true|1|on)$/i.test(String(l.hold == null ? '' : l.hold).trim())) return true;
    if (/(^|[;,\s])[\w-]*(hold|held|paused?)(?=[;,\s]|$)/i.test(String(l.tags || ''))) return true;
    if (/\b(on hold|hold|held|paused?)\b/i.test(String(l.next_step || l.nextStep || ''))) return true;
    return false;
  }
  function quoteFamily(no) { const m = /^([A-Za-z]+)-/.exec(no || ''); return m ? m[1].toUpperCase() : ''; }
  function quoteRev(no) { const m = /-([0-9]+)/.exec(no || ''); return m ? +m[1] : 0; }
  // every follow-up the lead could get: doc ladder steps + lead custom touches. One per day per lead.
  function leadAgenda(state, lead, now) {
    const td = today(now), items = [];
    if (!lead || lead.dnc || leadHeld(lead)) return [];
    const allCustom = (lead.touches || []).filter(t => !t.removed && !t.done);
    const customs = allCustom.filter(t => !touchRecipient(t));
    const used = new Set();
    const lastCustom = customs.reduce((m, t) => t && t.date && (!m || t.date > m) ? t.date : m, '');
    const docs = Object.values(state.docs || {}).filter(d => d.leadId === lead.id && isSent(d) && isOpen(d) && !isDead(d) && !docHeld(d));
    docs.sort((a, b) => openAmount(b) - openAmount(a));
    docs.forEach(d => {
      const done = (d.touches || []).filter(t => !t.test), maxDone = done.reduce((m, t) => Math.max(m, t.step), -1);
      const steps = ladderDates(ladderOrigin(lead, d)).filter(s => s.step > maxDone);
      // missed steps collapse into the latest one that is due (no backlog of texts)
      const past = steps.filter(s => s.date <= td), fut = steps.filter(s => s.date > td);
      // queued custom one-tap touches are the plan: do not also invent a due-today auto text, and skip auto days on or before the last custom date unless a custom lands that day.
      // a custom that is due today (or overdue) must stay on this quote's card - do not drop past auto steps that have a custom on that day (v3.0.3).
      const dueMatched = past.filter(s => customs.some(t => t.date === s.date && !used.has(t.id)));
      const keep = ((!customs.length && past.length) ? [past[past.length - 1]] : dueMatched).concat(fut.slice(0, 10));
      keep.forEach(s => {
        const c = customs.find(t => t.date === s.date && !used.has(t.id));
        if (customs.length && !c) return;
        if (c) used.add(c.id);
        items.push({ leadId: lead.id, docId: d.id, step: s.step, day: s.day, date: s.date, origDate: s.date, text: c ? c.text : touchText(state, d, lead, s.step), customId: c ? c.id : '', amt: openAmount(d), kind: 'ladder' });
      });
    });
    // leftover customs (dates that are not auto-ladder days) still belong on the lead's open sent quote, so the Coming up / due-today card can show "Next text …"
    const primary = docs[0];
    customs.filter(t => !used.has(t.id)).forEach(t => items.push({ leadId: lead.id, docId: primary ? primary.id : '', step: -1, date: t.date, origDate: t.date, text: t.text, customId: t.id, amt: primary ? openAmount(primary) : 0, kind: 'custom' }));
    // a one-tap to a supplier/partner is not a customer follow-up: keep it off the quote card
    allCustom.filter(t => touchRecipient(t) && !used.has(t.id)).forEach(t => {
      const rec = touchRecipient(t);
      items.push({ leadId: lead.id, docId: '', step: -1, date: t.date, origDate: t.date, text: t.text, customId: t.id, amt: 0, kind: 'custom', phone: rec.phone, to: rec.to });
    });
    // never two texts a day: a lead already texted today moves to tomorrow; same-day items spread to the next free day
    // a text to a different recipient does not consume the customer's day and is not deferred if the customer was already messaged
    const texted = lastOutMsgDay(lead);
    items.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : (b.kind === 'custom') - (a.kind === 'custom') || b.amt - a.amt);
    // a due (past) item counts as today
    items.forEach(it => { if (it.date < td) { it.overdue = diffDays(it.date, td); it.date = td; } });
    const taken = new Set(); if (texted === td) taken.add(td);
    items.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : (b.kind === 'custom') - (a.kind === 'custom') || b.amt - a.amt);
    items.forEach(it => { if (it.phone) return; let d = it.date; while (taken.has(d)) d = addDays(d, 1); if (d !== it.date) it.moved = true; it.date = d; taken.add(d); });
    items.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
    return items;
  }
  function nextTouchFor(state, d, now) {
    const lead = (state.leads || {})[d.leadId]; if (!lead) return null;
    return leadAgenda(state, lead, now).find(it => it.docId === d.id) || null;
  }

  // ---------- board ----------
  function minsSince(ms, now) { return Math.max(0, Math.round(((now == null ? Date.now() : now) - ms) / 60000)); }
  function waitLabel(m) { return m < 60 ? m + 'm' : m < 60 * 48 ? Math.floor(m / 60) + 'h ' + (m % 60) + 'm' : Math.floor(m / 1440) + 'd'; }
  function lastIn(lead) { return (lead.log || []).filter(e => e.dir === 'in').reduce((m, e) => Math.max(m, e.at), 0); }
  function lastOut(lead) { return (lead.log || []).filter(e => e.dir === 'out' && !e.test).reduce((m, e) => Math.max(m, e.at), 0); }
  function board(state, now) {
    now = now == null ? Date.now() : now; const td = today(now);
    const leads = state.leads || {}, docs = Object.values(state.docs || {});
    const out = { total: 0, dueToday: [], upcoming: [], drafts: [], replies: [], newLeads: [], jobs: [], open: [], held: [], booked: [] };
    docs.forEach(d => {
      const lead = leads[d.leadId];
      const liveDraft = d.status === 'draft' && !d.sentAt && !isDead(d) && !leadHeld(lead) && !docHeld(d) && (optionPrice((d.options || [])[0] || {}) > 0 || sum(d.charges, c => c.amt) > 0);
      if (liveDraft) out.drafts.push({ doc: d, amt: hasInvoice(d) ? invoiceTotal(d) : (openAmount(d) || optionPrice((d.options || [])[0] || {}) || invoiceTotal(d)), lead });
      if (isDead(d) || !isOpen(d)) return;
      const amt = openAmount(d);
      const held = leadHeld(lead) || docHeld(d);
      const nt = held ? null : nextTouchFor(state, d, now);
      const row = { doc: d, lead, amt, next: nt, range: hasQuote(d) && !hasInvoice(d) ? optionRange(d) : null, dnc: lead && lead.dnc, held };
      if (held) { out.held.push(row); if (isSent(d) || hasInvoice(d)) out.total += amt; return; }
      if (!isSent(d)) return;
      out.total += amt;
      out.open.push(row);
      if (nt && nt.date <= td) out.dueToday.push(row); else out.upcoming.push(row);
    });
    Object.values(leads).forEach(l => {
      (l.jobs || []).forEach(j => {
        if (!(j.amount && !j.paid && !/paid/i.test(j.pay_status || '') && !j.invoiceDoc)) return;
        const start = String(j.start || '').slice(0, 10);
        if (start && start > td) return; // a future job is booked, not yet to collect
        out.jobs.push({ lead: l, job: j, amt: whole(j.amount) }); out.total += whole(j.amount);
      });
      const li = lastIn(l); if (awaitingReply(l, now)) out.replies.push({ lead: l, at: li, wait: minsSince(li, now) });
      if (!l.firstContactAt && l.created && !l.dnc && (l.stage === 'New' || !l.stage) && minsSince(l.created, now) < 60 * 24 * 14 && l.isNew) out.newLeads.push({ lead: l, wait: minsSince(l.created, now) });
      leadAgenda(state, l, now).filter(it => it.kind === 'custom' && it.date <= td && !it.docId).forEach(it => out.dueToday.push({ doc: null, lead: l, amt: 0, next: it }));
      bookingsAhead(l, now).forEach(bk => out.booked.push({ lead: l, booking: bk, id: l.id, name: l.name }));
    });
    out.booked.sort((a, b) => (a.booking.date + (a.booking.time || '')) < (b.booking.date + (b.booking.time || '')) ? -1 : 1);
    // v3.0.6: one current quote per customer (the newest sent one; older open quotes are superseded), verbal-yes quotes become committed jobs, paid-diagnostic quotes wait on the customer.
    out.committed = []; out.awaiting = []; out.superseded = [];
    const byLead = {}, gone = new Set();
    out.open.concat(out.held).forEach(r => { if (r.doc && r.lead && hasQuote(r.doc) && !hasInvoice(r.doc) && isSent(r.doc)) (byLead[r.lead.id + '|' + tradeOf(state, r.doc)] = byLead[r.lead.id + '|' + tradeOf(state, r.doc)] || []).push(r); });
    Object.values(byLead).forEach(rows => {
      rows.sort((a, b) => (b.doc.sentAt || b.doc.created || 0) - (a.doc.sentAt || a.doc.created || 0));
      rows.slice(1).forEach(r => { gone.add(r); out.superseded.push(r); out.total -= r.amt; });
    });
    const keepRow = r => !gone.has(r);
    ['open', 'held', 'dueToday', 'upcoming'].forEach(k => { out[k] = out[k].filter(keepRow); });
    const moved = new Set();
    out.open.concat(out.held).forEach(r => {
      if (!r.doc || !r.lead || !hasQuote(r.doc) || hasInvoice(r.doc)) return;
      const c = leadCommit(state, r.lead, now);
      if (c && c.doc.id === r.doc.id) { moved.add(r); out.committed.push(Object.assign(r, { commit: c })); return; }
      if (out.held.includes(r) && !leadHeld(r.lead) && !r.lead.dnc && paidDiagnostic(state, r.lead)) { moved.add(r); out.awaiting.push(Object.assign(r, { status: statusLine(state, r.lead, now) })); }
    });
    ['open', 'held', 'dueToday', 'upcoming'].forEach(k => { out[k] = out[k].filter(r => !moved.has(r)); });
    out.toCall = Object.values(leads).filter(l => !l.dnc && !leadHeld(l) && l.nextDate && l.nextDate <= td && !['Lost', 'Paid'].includes(l.stage) && /\b(call|ring)\b/i.test(l.nextStep || '') && !/find (a |the )?phone/i.test(l.nextStep || ''));
    // money owed includes held unpaid invoices (real money); quotes to chase do not include held or replaced quotes
    out.owed = docs.filter(d => hasInvoice(d) && !isDead(d) && balance(d) > 0).reduce((s2, d) => s2 + balance(d), 0) + out.jobs.reduce((s2, r) => s2 + r.amt, 0);
    out.quoted = out.open.concat(out.awaiting).filter(r => !(hasInvoice(r.doc) && balance(r.doc) > 0)).reduce((s2, r) => s2 + r.amt, 0);
    out.quoteCount = out.open.concat(out.awaiting).filter(r => !(hasInvoice(r.doc) && balance(r.doc) > 0)).length;
    out.replies.sort((a, b) => b.wait - a.wait); out.newLeads.sort((a, b) => b.wait - a.wait);
    const owedFirst = r => r.doc && hasInvoice(r.doc) && balance(r.doc) > 0 ? 0 : r.doc ? 1 : 2; out.dueToday.sort((a, b) => owedFirst(a) - owedFirst(b) || b.amt - a.amt); out.upcoming.sort((a, b) => (a.next ? a.next.date : '9') < (b.next ? b.next.date : '9') ? -1 : 1);
    return out;
  }

  // ---------- phone helpers ----------
  function digits(p) { return String(p || '').replace(/\D/g, '').slice(-10); }
  function prettyPhone(p) { const d = digits(p); return d.length === 10 ? '(' + d.slice(0, 3) + ') ' + d.slice(3, 6) + '-' + d.slice(6) : String(p || ''); }
  function isMe(state, p) { const m = digits(state.me && state.me.phone); return !!m && digits(p) === m; }
  function uid(p) { return (p || 'x') + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

  // ---------- migration from the old app (v2.x profile.data) ----------
  function J(s, dflt) { try { return typeof s === 'string' ? JSON.parse(s) : (s == null ? dflt : s); } catch (e) { return dflt; } }
  function ledgerIn(raw) { const x = J(raw, null), a = x && Array.isArray(x.entries) ? x.entries : []; return a.filter(e => e && e.id && e.at).map(e => ({ id: String(e.id), kind: e.kind === 'post' ? 'post' : 'email', at: +e.at, day: e.day || dayOf(+e.at), leadId: e.lead_id || '', platform: e.platform || '', url: e.url || '', to: e.to || '', subject: e.subject || '' })); }
  function migrate(profileData, opts) {
    opts = opts || {}; const d = profileData || {};
    const crm = J(d.mt_crm, {}) || {}, quotes = J(d.mt_quotes, []) || [], biz = J(d.mt_biz, {}) || {};
    const leadsIn = Array.isArray(crm.leads) ? crm.leads : Object.values(crm.leads || {});
    const st = blankState(opts.tenant || 'bees');
    st.settings = st.settings || {};
    if (crm.schedule_notes) st.settings.scheduleNotes = crm.schedule_notes;
    const rv = J(d.mt_review_link, {});
    if (rv && typeof rv === 'object' && !Array.isArray(rv)) {
      st.settings.reviewLinks = st.settings.reviewLinks || {};
      Object.keys(rv).forEach(k => { if (rv[k]) st.settings.reviewLinks[k] = String(rv[k]).trim(); });
      if (rv.hvac && !st.settings.reviewLink) st.settings.reviewLink = String(rv.hvac).trim();
    }
    st.importedAt = opts.now || Date.now(); st.importedFrom = 'v2 ' + (opts.app || '');
    st.effortLedger = ledgerIn(d.mt_efforts);
    const counts = { leads: 0, quotes: 0, invoices: 0, outreach: 0, touches: 0, ladders: 0, dnc: 0, jobs: 0, payouts: 0 };
    leadsIn.forEach(l => {
      const created = ptStampToMs(l.created) || ptStampToMs(l.updated) || st.importedAt;
      const n = {
        id: l.id, name: l.name || '', text_as: l.text_as || '', phone: l.phone || '', email: l.email || '', address: [l.address, l.city].filter(Boolean).join(', '),
        source: l.source || '', trade: l.pack || 'hvac', stage: l.stage || 'New', notes: l.notes || '', need: l.need || '',
        created, updated: l.updatedAt || ptStampToMs(l.updated) || created, nextStep: l.next_step || '', nextDate: l.next_date || '',
        dnc: !!l.do_not_contact, dncReason: l.dnc_reason || '', asks: (l.asks && typeof l.asks === 'object') ? JSON.parse(JSON.stringify(l.asks)) : undefined, touches: (l.touches || []).map(t => Object.assign({}, t)),
        jobs: (l.jobs || []).map(j => Object.assign({}, j)), log: [], legacy: l,
        ladder: l.ladder_start ? { start: l.ladder_start, paused: l.ladder_paused || '' } : null,
        firstContactAt: 1, isNew: false,
        hold: isOldHeld(l), holdReason: isOldHeld(l) ? 'Brought over from the old app.' : '',
        holdOffers: Array.isArray(l.hold_offers) ? l.hold_offers.slice() : [],
        channel: l.channel || l.prefer || ''
      };
      if (n.dnc) counts.dnc++; if (n.ladder) counts.ladders++; counts.touches += n.touches.length; counts.jobs += n.jobs.length;
      st.leads[n.id] = n; counts.leads++;
    });
    // outreach log -> lead timeline (in/out)
    const outr = Array.isArray(crm.outreach) ? crm.outreach : Object.values(crm.outreach || {});
    outr.forEach(o => {
      const l = st.leads[o.lead_id]; if (!l) return;
      l.log.push({ at: ptStampToMs(o.sent_pt) || 0, dir: o.direction === 'in' ? 'in' : 'out', ch: o.channel || 'other', text: o.message || '', note: o.result || '', legacyId: o.id, gid: o.gmail_id || '', fixed: o.fixed ? 1 : 0 });
      counts.outreach++;
    });
    Object.values(st.leads).forEach(l => {
      l.log.sort((a, b) => a.at - b.at);
      // the old app logged replies on the lead as ladder_paused "reply from X": count that as an open reply
      if (l.ladder && /reply/i.test(l.ladder.paused || '')) { const at = ptStampToMs(l.ladder.paused); if (at && !l.log.some(e => e.dir === 'in' && Math.abs(e.at - at) < 6e4)) l.log.push({ at, dir: 'in', ch: 'email', text: l.ladder.paused, note: 'from old app' }); }
    });
    // brands
    const seenBrand = {};
    function brandFor(q) {
      const b = q.biz || {}, name = b.name || (q.pack === 'plumbing' ? 'Knockout Plumbing' : "Bee's Service and AC");
      if (seenBrand[name]) return seenBrand[name];
      const ex = st.brands.find(x => x.name === name);
      if (ex) { seenBrand[name] = ex.id; if (b.phone && !ex.phone) ex.phone = b.phone; return ex.id; }
      const id = 'B-' + name.toLowerCase().replace(/[^a-z]+/g, '').slice(0, 10);
      st.brands.push({ id, trade: q.pack || 'hvac', name, area: b.area || '', phone: b.phone || '', email: '', color: b.color || '#1f5f8b', partner: !/knockout/i.test(name) && (q.pack || 'hvac') === 'hvac' });
      seenBrand[name] = id; return id;
    }
    quotes.forEach(q => {
      let lead = st.leads[q.leadId];
      const doc = {
        id: 'D-' + q.id, no: q.no, type: 'quote', leadId: q.leadId || '', brandId: brandFor(q), trade: q.pack || 'hvac',
        date: q.date || '', validUntil: q.valid_until || (q.date && q.holdDays ? addDays(q.date, q.holdDays) : ''),
        cust: Object.assign({}, q.cust || {}), found: q.found || '', charges: [],
        credit: whole(q.credit) > 0 && !q.noCredit ? { label: q.creditLabel || 'Credit', amt: whole(q.credit), note: q.credit_note || '' } : null,
        options: (q.options || []).map((o, i) => ({ key: String.fromCharCode(65 + i), name: o.name || '', desc: o.desc || '', rec: !!o.rec, deposit: whole(o.deposit),
          lines: [{ name: o.name || 'Option ' + String.fromCharCode(65 + i), desc: o.desc || '', amt: whole(o.price) + (o.upgrade ? whole(o.upgradeAmt) : 0) }], note: o.note_after || '' })),
        addons: (q.addons || []).map(a => ({ name: a.name, desc: a.desc || '', amt: whole(a.price) })),
        notes: (q.notes || []).slice(), pay: q.pay || '', warranty: q.warranty || '', depositNote: q.depositNote || '',
        status: q.superseded || q.closed ? (q.superseded ? 'superseded' : 'closed') : q.won ? 'won' : q.sent ? 'sent' : 'draft',
        won: !!q.won, outcome: q.outcome || '', chosen: q.chosen || '', sentAt: q.sent ? (q.sentAt || ptStampToMs(q.date)) : 0,
        ladderHold: q.ladder_hold || '', supersededBy: q.superseded_by || '', created: q.created || 0, updated: q.updated || 0,
        sends: q.sent ? [{ at: q.sentAt || ptStampToMs(q.date), to: (q.cust && q.cust.phone) || '', via: 'text', test: false, note: 'from old app' + (q.sent_note ? ': ' + q.sent_note : '') }] : [],
        touches: [], payments: [], legacy: q
      };
      if (!lead) lead = findLeadByCust(st, q.cust || {});
      if (lead) { doc.leadId = lead.id; if (!doc.cust.name) doc.cust.name = lead.name; }
      if (q.ladder_hold) { doc.hold = true; doc.ladderHold = q.ladder_hold; }
      if (q.superseded_by) { doc.supersededBy = q.superseded_by; if (!q.won) doc.status = 'superseded'; }
      st.docs[doc.id] = doc; counts.quotes++;
    });
    (crm.docs || []).forEach(x => {
      const items = x.items && x.items.length ? x.items.map(i => ({ name: i.name, desc: i.desc || '', amt: whole(i.price) })) : [{ name: x.title || 'Invoice', desc: '', amt: whole(x.total) }];
      const lead = st.leads[x.lead_id];
      const doc = {
        id: 'D-' + x.id, no: x.no || x.id, type: 'invoice', leadId: x.lead_id || '', brandId: x.brand ? brandFor({ biz: { name: x.brand }, pack: x.pack }) : (st.brands[0] && st.brands[0].id),
        trade: x.pack || 'hvac', date: String(x.ts || '').slice(0, 10), cust: lead ? { name: lead.name, phone: lead.phone, address: lead.address, email: lead.email } : {},
        charges: items, credit: null, options: [], addons: [], notes: [],
        status: x.paid ? 'paid' : x.sent_ts ? 'sent' : 'draft', sentAt: x.sent_ts ? ptStampToMs(x.sent_ts) : 0,
        // the old send log is kept exactly as it was (held logs stay held: shown, not changed, not re-counted as a TEST)
        sends: x.sent_ts ? [{ at: ptStampToMs(x.sent_ts), to: '', via: x.sent_via || 'text', test: false, n: x.sent_n || 1, note: 'from old app (kept as is)' }] : [],
        payments: x.paid ? [{ id: 'P-' + x.id, at: ptStampToMs(x.paid_ts) || 0, amt: whole(x.received_amt) - whole(x.tip) || whole(x.total), tip: whole(x.tip), method: x.paid_via || '', ref: x.payment_ref || '', note: 'from old app' }] : [],
        touches: [], job: x.job || '', legacy: x
      };
      st.docs[doc.id] = doc; counts.invoices++;
      // a job whose invoice is migrated is counted by the invoice, not twice
      if (lead && x.job) (lead.jobs || []).forEach(j => { if (j.id === x.job) j.invoiceDoc = doc.id; });
    });
    st.payouts = J(d.mt_payouts, []) || []; counts.payouts = (Array.isArray(st.payouts) ? st.payouts : Object.keys(st.payouts)).length;
    st.legacyBiz = { packs: biz.packs || {}, reps: biz.reps || [] };
    st.counters = { quote: 0, invoice: whole(J(d.mtf_invno, 0)) || 0, seq: J(d.mt_quote_seq, {}) || {} };
    upgrade(st);
    st.migration = { at: st.importedAt, counts };
    return { state: st, counts };
  }

  function findLeadByCust(state, cust) {
    cust = cust || {};
    const dig = digits(cust.phone);
    if (dig.length === 10) {
      const hit = Object.values(state.leads || {}).filter(l => digits(l.phone) === dig);
      if (hit.length === 1) return hit[0];
    }
    const key = nameKey(cust.name);
    if (key) {
      const hit = Object.values(state.leads || {}).filter(l => nameKey(l.name) === key);
      if (hit.length === 1) return hit[0];
    }
    return null;
  }

  // idempotent repair for a migrated or already-saved v3 shop (safe to run on every boot)
  function upgrade(state) {
    if (!state || !state.leads) return state;
    Object.values(state.docs || {}).forEach(d => {
      if (d.leadId && state.leads[d.leadId]) return;
      const lead = findLeadByCust(state, d.cust || {});
      if (lead) d.leadId = lead.id;
    });
    Object.values(state.docs || {}).forEach(d => {
      // a known first-send still waiting on the owner: hold that lead's follow-ups (do not re-hold if they already took it off)
      if (d.no === 'KN-20261128-KATH' && d.status !== 'paid') {
        const l = state.leads[d.leadId];
        if (l && !l.holdTouched) {
          l.hold = true;
          l.holdReason = l.holdReason || 'Follow-ups paused: the first send is still waiting on you.';
        }
      }
      if (d.ladderHold && d.hold == null) d.hold = true;
      if (d.supersededBy && d.status !== 'won' && d.status !== 'paid' && d.status !== 'superseded') d.status = 'superseded';
    });
    Object.values(state.leads || {}).forEach(l => {
      const raw = l.legacy || l;
      if (!l.holdTouched && l.hold == null && isOldHeld(raw)) { l.hold = true; l.holdReason = l.holdReason || 'Brought over from the old app.'; }
      if (Array.isArray(raw.hold_offers) && !l.holdOffers) l.holdOffers = raw.hold_offers.slice();
      if (!l.channel) l.channel = inferChannel(l);
      // a future job on the lead is a booking
      if ((!l.booking || !l.booking.date) && (l.jobs || []).length) {
        const js = (l.jobs || []).filter(j => j && !j.done && !j.canceled && String(j.start || '').slice(0, 10));
        js.sort((a, b) => String(a.start) < String(b.start) ? -1 : 1);
        if (js[0]) {
          const w = jobWhen(js[0]);
          l.booking = { date: w.date, time: w.time, what: js[0].type || '', amount: js[0].amount, jobId: js[0].id };
        }
      }
    });
    // unsent older same-family quotes are replaced by a later sent one on the same lead
    const by = {};
    Object.values(state.docs || {}).forEach(d => {
      if (!(d.type === 'quote' || d.type === 'combo') || !d.leadId) return;
      const fam = quoteFamily(d.no); if (!fam) return;
      (by[d.leadId + ':' + fam] = by[d.leadId + ':' + fam] || []).push(d);
    });
    Object.values(by).forEach(list => {
      const later = list.filter(d => d.sentAt || d.status === 'sent' || d.status === 'won').sort((a, b) => quoteRev(b.no) - quoteRev(a.no) || (b.sentAt || 0) - (a.sentAt || 0) || String(b.no).localeCompare(String(a.no)));
      if (!later.length) return;
      const cur = later[0];
      list.forEach(d => {
        if (d.id === cur.id || d.status === 'won' || d.status === 'paid') return;
        const olderUnsent = !d.sentAt && quoteRev(d.no) < quoteRev(cur.no);
        const flagged = !!(d.supersededBy || d.status === 'superseded' || d.status === 'closed' || (d.legacy && (d.legacy.superseded_by || d.legacy.superseded || d.legacy.closed)));
        if (!(olderUnsent || flagged)) return;
        if (d.status !== 'superseded') d.status = 'superseded';
        d.supersededBy = d.supersededBy || cur.no;
      });
    });
    state.appVer = '3.0.4';
    return state;
  }

  function blankState(tenant) {
    return {
      v: 3, tenant: { id: tenant || 'shop', name: '' }, me: { name: '', phone: '', email: '' },
      brands: [], leads: {}, docs: {}, pricebook: [], forms: [], inbox: [], payouts: [],
      settings: { plan: 'local', plans: { local: '$49/mo', hosted: '$99/mo' }, requestTrades: ['hvac', 'plumbing'] },
      counters: { quote: 0, invoice: 0 }, updated: Date.now()
    };
  }
  function nextNo(state, type, brand) {
    state.counters = state.counters || {}; const k = type === 'invoice' ? 'invoice' : 'quote';
    state.counters[k] = (state.counters[k] || 0) + 1;
    const pre = (brand && brand.prefix) || ((brand && brand.name) || 'Q').replace(/[^A-Za-z]/g, '').slice(0, 2).toUpperCase();
    return pre + (type === 'invoice' ? '-I' : '-Q') + String(1000 + state.counters[k]).slice(1);
  }

  // ---------- CSV (lead import) ----------
  function parseCSV(text) {
    const rows = []; let row = [], f = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
      else if (c === '"') q = true; else if (c === ',') { row.push(f); f = ''; } else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(f); rows.push(row); row = []; f = ''; } else f += c;
    }
    if (f !== '' || row.length) { row.push(f); rows.push(row); }
    return rows.filter(r => r.some(x => String(x).trim() !== ''));
  }
  function csvLeads(text) {
    const rows = parseCSV(text); if (!rows.length) return [];
    const h = rows[0].map(x => x.trim().toLowerCase());
    const col = re => h.findIndex(x => re.test(x));
    const ci = { name: col(/^(full ?)?name|customer|contact/), first: col(/^first/), last: col(/^last/), phone: col(/phone|mobile|cell/), email: col(/e-?mail/), address: col(/address|street/), city: col(/^city/), source: col(/source|how/), notes: col(/note|need|message/) };
    return rows.slice(1).map(r => {
      const g = k => ci[k] >= 0 ? String(r[ci[k]] || '').trim() : '';
      const name = g('name') || [g('first'), g('last')].filter(Boolean).join(' ');
      return { name, phone: g('phone'), email: g('email'), address: [g('address'), g('city')].filter(Boolean).join(', '), source: g('source') || 'CSV import', notes: g('notes') };
    }).filter(x => x.name || x.phone || x.email);
  }


  // ---------- pricing rules (Bryton's numbers; editable in More > Pricing rules) ----------
  const RULES = { labor: 150, heaterCheck: { in: 99, out: 129 }, noHeat: { in: 129, out: 169 }, cushionPct: 20, roundTo: 10,
    zone2: ['Tehachapi', 'Stallion Springs', 'Bear Valley Springs', 'Golden Hills', 'Taft', 'Maricopa'], partners: ['New Era (Julian)'] };
  function rules(state) { return Object.assign({}, RULES, (state && state.settings && state.settings.rules) || {}); }
  function zoneOf(state, addrOrLead) {
    const o = addrOrLead || {}; if (o.zone === 2 || o.zone === 1) return o.zone;
    const t = (typeof o === 'string' ? o : [o.address, o.city].join(' ')).toLowerCase();
    return rules(state).zone2.some(c => c && t.includes(String(c).toLowerCase())) ? 2 : 1;
  }
  // clean even numbers: round up to the rule step (default $10), always an even whole dollar
  function roundClean(n, to) { to = whole(to) || 10; n = Math.ceil(Number(n || 0) / to) * to; return n % 2 ? n + 1 : n; }
  function laborPrice(state, hours) { return roundClean(rules(state).labor * Number(hours || 0), rules(state).roundTo); }
  function partnerPrice(state, cost, pct) { pct = pct == null || pct === '' ? rules(state).cushionPct : Number(pct); return roundClean(whole(cost) * (1 + pct / 100), rules(state).roundTo); }
  function zonePrice(item, zone) { return zone === 2 && whole(item.amt2) ? whole(item.amt2) : whole(item.amt); }

  // ---------- price suggestions: price book + past quotes and invoices (on the phone, no AI) ----------
  function norm(s) { return String(s || '').toLowerCase().replace(/\[[^\]]*\]/g, ' ').replace(/[^a-z0-9 ]+/g, ' ').replace(/\b(the|a|an|and|plus|with|new|only|of|for|to)\b/g, ' ').replace(/\s+/g, ' ').trim(); }
  function sim(a, b) { const A = new Set(norm(a).split(' ').filter(Boolean)), B = new Set(norm(b).split(' ').filter(Boolean)); if (!A.size || !B.size) return 0; let n = 0; A.forEach(x => { if (B.has(x)) n++; }); return n / Math.max(A.size, B.size); }
  // every word of what you typed (not numbers) is in the past line
  function covers(q, line) { const Q = norm(q).split(' ').filter(w => w && !/^\d+$/.test(w)), L = new Set(norm(line).split(' ')); return Q.length >= 2 && Q.every(w => L.has(w)); }
  function median(a) { const s = a.slice().sort((x, y) => x - y); return s.length ? s[Math.floor((s.length - 1) / 2)] : 0; }
  function priceSuggest(state, name, zone) {
    if (!norm(name) || norm(name).length < 3) return null;
    const book = (state.pricebook || []).map(p => ({ p, s: sim(name, p.name) })).filter(x => x.s >= 0.5).sort((a, b) => b.s - a.s)[0];
    const past = [];
    Object.values(state.docs || {}).forEach(d => {
      if (d.status === 'draft' && !d.sentAt) return;
      (d.charges || []).concat(...(d.options || []).map(o => o.lines || [])).forEach(l => { if (whole(l.amt) > 0 && (sim(name, l.name) >= 0.6 || covers(name, l.name))) past.push(whole(l.amt)); });
    });
    if (!book && !past.length) return null;
    return { book: book ? zonePrice(book.p, zone) : 0, bookName: book ? book.p.name : '', past: past.length ? median(past) : 0, pastN: past.length, low: past.length ? Math.min.apply(null, past) : 0, high: past.length ? Math.max.apply(null, past) : 0 };
  }

  // ---------- message templates in Bryton's voice (short, plain words). Fields fill from the lead and the quote. ----------
  const TEMPLATES = {
    quoteSend: 'Hi {first}, here is your quote from {brand}. {options_short} Any questions, just text me. {sig}',
    invoiceSend: 'Hi {first}, here is your invoice for {bal}. {pay} Thank you! {sig}',
    comboSend: 'Hi {first}, here is your invoice for today and your options for the rest. {options_short} Happy to go over it. {sig}',
    booking: 'Hi {first}, you are booked for {booking_day} at {booking_time}. I will text when I am on the way. {sig}',
    thankYou: 'Thanks again {first}, I appreciate you! If you have a minute, a quick review really helps: {review_link} {sig}',
    missedCall: 'Hi {first}, this is {me_name} with {brand}. Sorry I missed your call. What is going on? I can usually come out same day.',
    newLead: 'Hi {first}, {me_name} with {brand} here. Got your request{need_part}. When is a good time to take a look?',
    onTheWay: 'Hi {first}, {me_name} here, on my way now. See you in about {eta} minutes.'
  };
  const TEMPLATE_NAMES = { quoteSend: 'First quote send', invoiceSend: 'Invoice send', comboSend: 'Invoice + quote send', booking: 'Booking', thankYou: 'Thank-you + review', missedCall: 'Missed call', newLead: 'New lead reply', onTheWay: 'On my way' };
  function tpl(state, key) { const t = state.settings && state.settings.templates || {}; return t[key] || TEMPLATES[key] || ''; }
  // fill: a sentence whose field is blank (like {review_link}) is dropped
  function fillDrop(t, ctx) {
    const hasSig = /\{sig\}/.test(t || ''); t = String(t || '').replace(/\s*\{sig\}\s*/g, ' ').trim();
    return (String(t).replace(/([.!?])\s+/g, '$1\u0001').split('\u0001').filter(sen => { const ks = sen.match(/\{(\w+)\}/g) || []; return ks.every(k => { const v = ctx[k.slice(1, -1)]; return v != null && v !== ''; }) || ks.every(k => ['sig', 'need_part', 'options_short', 'pay'].includes(k.slice(1, -1))); }).join(' ')
      .replace(/\{(\w+)\}/g, (m, k) => ctx[k] != null ? ctx[k] : '').replace(/:\s*$/, '.') + (hasSig && ctx.sig ? ' ' + ctx.sig : '')).replace(/\s+([.,!?])/g, '$1').replace(/ {2,}/g, ' ').trim();
  }
  function msgCtx(state, lead, d) {
    lead = lead || {}; const b = d ? brandOf(state, d) : ((state.brands || []).find(x => x.trade === lead.trade) || (state.brands || [])[0] || {});
    const me = (state.me && state.me.name) || '';
    const ctx = { first: first(lead.name || (d && d.cust && d.cust.name)), name: lead.name || '', brand: b.name || '', me_name: me, sig: me ? '- ' + me : '', trade: lead.trade || '',
      need_part: lead.need ? ' about ' + String(lead.need).toLowerCase().replace(/[.]+$/, '') : '', review_link: (b.review || (state.settings && state.settings.reviewLink) || ''), eta: '20',
      booking_day: lead.booking && lead.booking.date ? niceDay(lead.booking.date) : '', booking_time: lead.booking && lead.booking.time ? clock(lead.booking.time) : '', pay: '', bal: '', options_short: '', valid: '' };
    if (d) {
      ctx.bal = money(balance(d) || invoiceTotal(d)); ctx.pay = d.pay || ''; ctx.no = d.no || '';
      ctx.valid = d.validUntil ? MON[+d.validUntil.slice(5, 7) - 1] + ' ' + (+d.validUntil.slice(8, 10)) : '';
      if (hasQuote(d) && (d.options || []).length) {
        const cr = creditAmt(d);
        ctx.options_short = d.options.length > 1 ? d.options.map(o => o.key + ' ' + money(optionTotal(d, o))).join(', ') + (cr ? ' after your ' + money(cr) + ' credit.' : '.') : 'Total ' + money(optionTotal(d, d.options[0])) + (cr ? ' after your ' + money(cr) + ' credit.' : '.');
      }
    }
    return ctx;
  }
  function clock(t) { const m = /^(\d{1,2}):(\d{2})/.exec(t || ''); if (!m) return t || ''; let h = +m[1]; const ap = h >= 12 ? 'pm' : 'am'; h = h % 12 || 12; return h + (m[2] === '00' ? '' : ':' + m[2]) + ap; }
  function message(state, key, lead, d) { return fillDrop(tpl(state, key), msgCtx(state, lead, d)); }

  // ---------- ranked chase list: open dollars, age and last reply ----------
  function chaseList(state, now) {
    now = now == null ? Date.now() : now; const td = today(now), by = {};
    const newest = {};
    Object.values(state.docs || {}).forEach(d => { if (hasQuote(d) && !hasInvoice(d) && isSent(d) && isOpen(d) && !isDead(d)) { const k = d.leadId + '|' + tradeOf(state, d), cur = newest[k]; if (!cur || (d.sentAt || d.created || 0) > (cur.sentAt || cur.created || 0)) newest[k] = d; } });
    Object.values(state.docs || {}).forEach(d => {
      const l = (state.leads || {})[d.leadId]; if (!l || l.dnc) return;
      const isQ = hasQuote(d) && !hasInvoice(d);
      if (isQ && newest[d.leadId + '|' + tradeOf(state, d)] !== d) return;   // v3.0.6: only the newest open quote counts per customer
      const cm = isQ ? leadCommit(state, l, now) : null; if (cm && cm.doc.id === d.id) return;   // said yes: lives under Jobs booked
      const waiting = isQ && isSent(d) && isOpen(d) && !isDead(d) && !leadHeld(l) && paidDiagnostic(state, l);
      if (!isChasing(d, l) && !waiting) return;
      const x = by[l.id] = by[l.id] || { lead: l, amt: 0, owed: 0, quoted: 0, docs: [], oldest: now };
      const a = openAmount(d); x.amt += a; if (hasInvoice(d) && balance(d) > 0) x.owed += a; else x.quoted += a; x.docs.push(d); x.oldest = Math.min(x.oldest, d.sentAt);
    });
    return Object.values(by).map(x => {
      const l = x.lead, li = lastIn(l), lo = lastOut(l), age = Math.max(0, diffDays(dayOf(x.oldest), td));
      const booked = bookingsAhead(l, now)[0];
      const replied = awaitingReply(l, now), quietDays = lo ? diffDays(dayOf(lo), td) : age;
      let score = Math.log10(x.amt + 10) * 20 + (x.owed ? 25 : 0) + Math.min(age, 45) * 0.8 + (replied ? 30 : 0) + Math.min(quietDays, 14) * 1.5 - (lastOutMsgDay(l) === td ? 60 : 0);
      const why = [statusLine(state, l, now) && !x.owed ? statusLine(state, l, now) : '', (x.owed ? money(x.owed) + ' owed' : '') , (x.quoted ? money(x.quoted) + ' quoted' : ''), 'sent ' + (age === 0 ? 'today' : age + 'd ago'), booked ? 'booked ' + niceDay(booked.date) : (replied ? 'they replied, your move' : (li ? 'last reply ' + diffDays(dayOf(li), td) + 'd ago' : 'no reply yet'))].filter(Boolean).join(' · ');
      return Object.assign(x, { score: Math.round(score), age, replied: !!replied, booked: !!booked, why });
    }).sort((a, b) => b.score - a.score);
  }

  // ---------- call cheat sheet: 3-5 bullets readable mid-call ----------
  function cheatSheet(state, l, now) {
    if (!l) return [];
    const docs = Object.values(state.docs || {}).filter(d => d.leadId === l.id && d.status !== 'superseded').sort((a, b) => (b.sentAt || b.created || 0) - (a.sentAt || a.created || 0));
    const out = [], z = zoneOf(state, l) === 2 ? 'out of town' : '';
    const parts = String(l.address || '').split(',').map(x => x.trim()).filter(Boolean), city = parts.length >= 2 ? parts[1] : parts[0] || '';
    out.push({ k: 'Who', v: [l.name, city, z, l.source].filter(Boolean).map(s => String(s).trim()).join(' · ') });
    const q = docs.find(d => hasQuote(d) && (d.options || []).length && isOpen(d)) || docs.find(d => hasQuote(d) && (d.options || []).length);
    const what = (q && isOpen(q) && q.found) || l.need || (q && q.found) || (docs[0] && docs[0].found) || '';
    if (what) out.push({ k: 'Problem', v: String(what).slice(0, 140) });
    if (q) out.push({ k: 'Options', v: q.options.map(o => o.key + ' ' + String(o.name).split(/[,(]/)[0].trim() + ' ' + money(optionTotal(q, o)) + (o.rec ? ' (rec)' : '')).join(' · ') + (creditAmt(q) ? ' · after ' + money(creditAmt(q)) + ' credit' : '') + (q.validUntil ? ' · good thru ' + niceDay(q.validUntil) : '') });
    const owed = docs.filter(d => hasInvoice(d) && balance(d) > 0).reduce((s, d) => s + balance(d), 0);
    if (owed) out.push({ k: 'Owes', v: money(owed) });
    const li = (l.log || []).filter(e => e.dir === 'in').pop();
    const nxt = l.nextStep ? l.nextStep + (l.nextDate ? ' (' + niceDay(l.nextDate) + ')' : '') : (leadAgenda(state, l, now)[0] ? 'Text on ' + niceDay(leadAgenda(state, l, now)[0].date) : '');
    if (li) out.push({ k: 'Last said', v: '"' + String(li.text).slice(0, 110) + '" ' + niceDay(dayOf(li.at)) });
    if (nxt) out.push({ k: 'Next', v: nxt });
    return out.slice(0, 5);
  }


  // Default quote starts with 3 tiers including a premium top option. Users can still delete a tier.
  // Problem this solves: higher average ticket.
  const GBB_TIERS = [{ key: 'A', name: 'Good', rec: false }, { key: 'B', name: 'Better', rec: true }, { key: 'C', name: 'Premium', rec: false }];
  function defaultQuoteOptions() {
    return GBB_TIERS.map(t => ({ key: t.key, name: t.name, desc: '', lines: [], deposit: 0, rec: t.rec }));
  }

  // When a job is marked paid, queue a one-tap review and referral ask (Bryton taps Send; nothing auto-sends).
  // Problem this solves: paid customers turn into reviews and referrals, which are new booked jobs.
  function reviewTouchOpen(lead) {
    return (lead && lead.touches || []).some(t => t && !t.done && !t.removed && (t.kind === 'review' || /review/i.test(t.text || '')));
  }
  function textBusyOn(lead, day) {
    if (lastOutTextDay(lead) === day) return true;
    return (lead.touches || []).some(t => t && !t.done && !t.removed && t.date === day && !/^(email|mail)$/i.test(t.channel || t.ch || 'text'));
  }
  function reviewLinkOf(state, trade) {
    trade = String(trade || 'hvac').toLowerCase();
    const links = (state && state.settings && state.settings.reviewLinks) || {};
    const brand = ((state && state.brands) || []).find(b => String(b.trade).toLowerCase() === trade);
    return String((brand && brand.review) || links[trade] || (state && state.settings && state.settings.reviewLink) || '').trim();
  }
  function smsHref(phone, body) {
    const d = digits(phone);
    return 'sms:' + (d ? '+1' + d : '') + (body ? '&body=' + encodeURIComponent(body) : '');
  }
  function reviewAsk(state, lead, item) {
    const trade = String((item && item.trade) || leadTrade(lead) || 'hvac').toLowerCase();
    const isKo = trade === 'plumbing' || /knockout/i.test((item && (item.brand || item.what)) || '');
    const brand = isKo ? (brandName(state, 'plumbing') || 'Knockout Plumbing') : (brandName(state, trade) || "Bee's Service and AC");
    const firstName = first(lead && lead.name) || 'there';
    const me = first((state && state.me && state.me.name) || 'Bryton');
    const link = reviewLinkOf(state, isKo ? 'plumbing' : (trade || 'hvac'));
    const referral = isKo ? 'If you know someone who needs a plumber, send them my way.' : 'If you know someone who needs a heater or AC, send them my way.';
    let body = 'Thanks again ' + firstName + ', I appreciate you having ' + brand + ' out.';
    body += link ? ' If you have a minute, a quick review really helps: ' + link : ' If you have a minute, a quick Google review really helps.';
    body += ' ' + referral + ' - ' + me;
    body = body.replace(/With partner New Era[^.]*\.?/gi, '').replace(/\s+/g, ' ').trim();
    return { body, link, brand, trade: isKo ? 'plumbing' : trade, missing: !link, href: smsHref(lead && lead.phone, body) };
  }
  function reviewAskText(state, lead, item) { return reviewAsk(state, lead, item).body; }
  function markAsked(lead, key, now, text) {
    if (!lead || !key) return null;
    lead.asks = lead.asks || {};
    const at = now == null ? Date.now() : now;
    lead.asks[key] = Object.assign({}, lead.asks[key], { review: 'asked', referral: 'asked', at, via: 'text' });
    const e = { at, dir: 'out', ch: 'text', text: text || 'Review and referral ask', kind: 'review', askKey: key };
    lead.log = (lead.log || []).concat([e]);
    (lead.touches || []).forEach(t => { if (t && !t.done && !t.removed && (t.kind === 'review' || /review/i.test(t.text || ''))) t.done = true; });
    return e;
  }
  function undoAsked(lead, key) {
    if (!lead || !key) return;
    if (lead.asks && lead.asks[key]) { lead.asks[key] = { review: 'not asked', referral: 'not asked', undone: true }; }
    lead.log = (lead.log || []).filter(e => !(e && e.askKey === key && e.kind === 'review'));
  }
  function queueReviewTouch(state, lead, now) {
    if (!lead || lead.dnc || lead.do_not_contact) return null;
    if (reviewTouchOpen(lead)) return null;
    let ch = preferChannel(lead);
    if (ch !== 'email') ch = 'text';
    if (ch === 'email' && !(lead.email || '').trim()) ch = (lead.phone ? 'text' : '');
    if (ch === 'text' && !(lead.phone || '').trim()) ch = (lead.email ? 'email' : '');
    if (!ch) return null;
    const td = today(now);
    let date = td;
    if (ch === 'text' && textBusyOn(lead, date)) date = addDays(date, 1);
    if (ch === 'text' && textBusyOn(lead, date)) return null;
    const t = { id: uid('FT'), date, channel: ch, text: reviewAskText(state, lead), kind: 'review', by: 'auto: after paid', created: stampOf(now || Date.now()) };
    lead.touches = (lead.touches || []).concat([t]);
    const step = (ch === 'email' ? 'Email' : 'Text') + ' a review and referral ask';
    if (!lead.nextDate || lead.nextDate > date) { lead.nextDate = date; lead.nextStep = step; }
    if (!lead.next_date || lead.next_date > date) { lead.next_date = date; lead.next_step = step; }
    return t;
  }

  // Efforts today: texts, emails and calls logged or sent that day, plus posts. Target 100.
  // Problem this solves: keeps daily outreach volume up, which drives booked jobs.
  const EFFORT_TARGET = 100;
  function effortBucket(state, now) {
    state.settings = state.settings || {};
    const td = today(now);
    let e = state.settings.efforts;
    if (!e || e.date !== td) e = state.settings.efforts = { date: td, calls: 0, posts: 0 };
    return e;
  }
  function logIsEffort(x, td) {
    if (!x || x.test) return false;
    const day = dayOf(x.at || x.ts || x.when || 0);
    if (day !== td) return false;
    if (/^(in|inbound)$/i.test(x.dir || '')) return false;
    const ch = String(x.ch || x.channel || x.kind || '').toLowerCase();
    return /^(text|sms|email|mail|call|phone|post)$/.test(ch);
  }
  // v3.0.8: one pure count for any day. Logged sends and calls on lead logs, plus the effort ledger (Gmail outreach emails with no lead, and posts),
  // plus the manual taps for that day. A ledger email that is already a line on a lead log is counted once, from the log.
  function effortDay(state, day) {
    let sent = 0, posts = 0, other = 0;
    const gids = {};
    Object.values(state.leads || {}).forEach(l => {
      (l.log || []).forEach(x => { if (x && x.gid) gids[x.gid] = 1; if (logIsEffort(x, day)) { if (/^post$/i.test(String(x.ch || x.channel || x.kind || ''))) posts++; else sent++; } });
    });
    Object.values(state.docs || {}).forEach(d => { (d.sends || []).forEach(x => { if (logIsEffort(x, day)) sent++; }); });
    (state.effortLedger || []).forEach(e => { if (e.day !== day) return; if (e.kind === 'post') posts++; else if (!gids[e.id]) other++; });
    const m = state.settings && state.settings.efforts && state.settings.efforts.date === day ? state.settings.efforts : null;
    const calls = m ? (m.calls || 0) : 0, mposts = m ? (m.posts || 0) : 0;
    return { n: sent + other + posts + calls + mposts, sent: sent + other, posts: posts + mposts, calls, target: EFFORT_TARGET, date: day };
  }
  function effortCount(state, now) {
    const td = today(now); effortBucket(state, now);
    return effortDay(state, td);
  }
  function addEffort(state, kind, now) {
    const e = effortBucket(state, now);
    const k = String(kind || '').toLowerCase() === 'post' ? 'posts' : 'calls';
    e[k] = (e[k] || 0) + 1;
    return effortCount(state, now);
  }

  // Shop day notes (no native time-off feature). Shown on Today and used as a booking warning.
  function scheduleNotes(state) {
    const s = state || {};
    return (s.settings && s.settings.scheduleNotes) || s.schedule_notes || [];
  }
  function scheduleWarn(state, date, time) {
    return scheduleNotes(state).filter(n => n && n.date === date).map(n => {
      const win = n.all_day ? 'all day' : ((n.start || '') + (n.end ? ' to ' + n.end : ''));
      return (n.text || 'Busy') + (win ? ' (' + win + ')' : '');
    }).join(' ');
  }
  // ---------- v3.0.6: one place per customer, commitments, work calendar, call kits, completed ----------
  const COMMIT_RE = /verbal yes|said yes|confirmed (he|she|they)|committed|pending funds|funds (in |mid)|won\b/i;
  const DIAG_RE = /inspect|diagnos|heater check|furnace check|safety check|tune.?up|system check|service call/i;
  function leadQuotes(state, lead) {   // open, sent quotes (not invoices) for one customer, newest first
    return Object.values(state.docs || {}).filter(d => d.leadId === lead.id && hasQuote(d) && !hasInvoice(d) && isSent(d) && isOpen(d) && !isDead(d))
      .sort((a, b) => (b.sentAt || b.created || 0) - (a.sentAt || a.created || 0));
  }
  // said yes, waiting on timing or money: an explicit lead.commit, or a quote whose hold note records a verbal yes / funds date
  function leadCommit(state, lead, now) {
    if (!lead || lead.dnc) return null;
    const qs = leadQuotes(state, lead), td = today(now);
    const c = lead.commit && lead.commit.state ? lead.commit : null;
    let doc = null;
    if (c && c.docId) doc = qs.find(d => d.id === c.docId) || null;
    if (!doc) doc = qs.find(d => COMMIT_RE.test(String(d.ladderHold || '')) || (c && !c.docId)) || null;
    if (!doc) return null;
    const note = (c && c.note) || String(doc.ladderHold || '');
    const date = (c && c.date) || '';
    const checkIn = lead.nextDate && lead.nextDate >= td ? lead.nextDate : '';
    const mid = /mid[- ]?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\w*/i.exec(note);
    const when = date ? 'starts ' + niceDay(date) : (mid ? 'funds ' + mid[0].toLowerCase().replace('mid-', 'mid ').replace('mid', 'mid') : 'timing not set');
    return { doc, amt: openAmount(doc), note, date, checkIn, label: 'Won, ' + when, state: (c && c.state) || 'won-pending-funds' };
  }
  function paidDiagnostic(state, lead) {
    const docs = Object.values(state.docs || {}).filter(d => d.leadId === lead.id && hasInvoice(d) && !isDead(d) && paidAmt(d) > 0 && balance(d) === 0);
    const byDoc = docs.find(d => DIAG_RE.test((d.charges || []).map(c => c.name || c.desc || '').join(' ') + ' ' + (d.found || '')));
    if (byDoc) return true;
    return (lead.jobs || []).some(j => j && (j.done || /paid/i.test(j.pay_status || '')) && /paid/i.test(j.pay_status || '') && DIAG_RE.test(j.type || ''));
  }
  function statusLine(state, lead, now) {
    if (!lead) return '';
    if (lead.statusLine) return lead.statusLine;
    const c = leadCommit(state, lead, now); if (c) return c.label;
    if (leadQuotes(state, lead).length && paidDiagnostic(state, lead)) return 'Diagnostic paid, awaiting repair confirmation';
    return '';
  }


  // ---------- v3.0.6 pipeline: one record per customer and trade, in exactly one stage ----------
  const STAGES = ['new', 'contacted', 'quoted', 'committed', 'booked', 'completed'];
  const STAGE_NAME = { new: 'New lead', contacted: 'Contacted', quoted: 'Quoted', committed: 'Committed', booked: 'Booked', completed: 'Completed' };
  function tradeOf(state, d) { const br = brandOf(state, d); return String(br.trade || d.trade || d.pack || 'hvac').toLowerCase(); }
  function leadTrade(l) { return String(l.trade || (l.legacy && l.legacy.pack) || 'hvac').toLowerCase(); }
  function brandName(state, trade) { const b = (state.brands || []).find(x => String(x.trade).toLowerCase() === trade); return b ? b.name : trade; }
  function pipeline(state, now) {
    now = now == null ? Date.now() : now;
    const b = board(state, now), td = today(now), pairs = {};
    const P = (l, trade) => { trade = trade || leadTrade(l); const k = l.id + '|' + trade; return pairs[k] = pairs[k] || { key: k, lead: l, leadId: l.id, trade, brand: brandName(state, trade), stage: '', section: '', tasks: [], amt: 0, f: {} }; };
    const jobTrade = (l, id) => { const j = (l.jobs || []).find(x => x && x.id === id); return j && j.pack ? String(j.pack).toLowerCase() : leadTrade(l); };
    const qrows = b.open.concat(b.awaiting, b.held).filter(r => r.doc && r.lead && hasQuote(r.doc) && !hasInvoice(r.doc));
    qrows.forEach(r => { const p = P(r.lead, tradeOf(state, r.doc)); if (!p.f.q || (r.doc.sentAt || 0) > (p.f.q.doc.sentAt || 0)) p.f.q = r; p.f.status = statusLine(state, r.lead, now); });
    b.dueToday.forEach(r => { if (!r.lead) return; if (r.doc && r.doc.id) { const p = P(r.lead, tradeOf(state, r.doc)); if (p.f.q && p.f.q.doc.id === r.doc.id) p.f.due = r; else if (!hasQuote(r.doc) || hasInvoice(r.doc)) p.f.due = p.f.due || r; } else if (r.next && touchRecipient(r.next)) { const rec = touchRecipient(r.next); const p = P(r.lead, 'to:' + rec.phone); p.brand = rec.to || 'Supplier'; p.f.textDue = r; } else P(r.lead).f.textDue = r; });
    b.upcoming.forEach(r => { if (r.lead && r.doc) { const p = P(r.lead, tradeOf(state, r.doc)); if (p.f.q && p.f.q.doc.id === r.doc.id) p.f.up = r; } });
    b.committed.forEach(r => { const p = P(r.lead, tradeOf(state, r.doc)); p.f.commit = r; });
    b.drafts.forEach(r => { if (r.lead) P(r.lead, tradeOf(state, r.doc)).f.draft = r; });
    b.open.concat(b.held).forEach(r => { if (r.doc && r.lead && hasInvoice(r.doc) && balance(r.doc) > 0) P(r.lead, tradeOf(state, r.doc)).f.owed = r; });
    b.booked.forEach(r => { P(r.lead, r.booking.jobId ? jobTrade(r.lead, r.booking.jobId) : leadTrade(r.lead)).f.booking = r; });
    b.jobs.forEach(r => { P(r.lead, jobTrade(r.lead, r.job.id)).f.collect = r; });
    b.replies.forEach(r => { if (!leadCommit(state, r.lead, now)) P(r.lead).f.reply = r; });   // a recorded yes means their last message is answered
    b.newLeads.forEach(r => { P(r.lead).f.newLead = r; });
    b.toCall.forEach(l => { P(l).f.call = true; });
    const done = completed(state, now);
    done.items.forEach(it => { const l = state.leads[it.leadId]; if (l && !l.dnc) P(l, it.trade || leadTrade(l)).f.paid = (P(l, it.trade || leadTrade(l)).f.paid || 0) + it.amt; });
    // a lead with a booking row can sit in several pairs only if it truly has several trades; a stray pair made only by a reply, call or text flag joins the trade it already has
    Object.values(pairs).forEach(p => {
      const f = p.f, l = p.lead;
      if (l.dnc) { p.stage = ''; return; }
      const flagsOnly = !f.q && !f.commit && !f.draft && !f.owed && !f.booking && !f.collect && !f.paid;
      if (flagsOnly) { const alt = Object.values(pairs).find(o => o !== p && o.lead === l && (o.f.q || o.f.commit || o.f.booking || o.f.collect || o.f.owed || o.f.paid)); if (alt) { if (f.textDue && f.textDue.next && f.textDue.next.phone) return; ['reply', 'newLead', 'call', 'textDue'].forEach(k => { if (f[k] && !alt.f[k]) alt.f[k] = f[k]; }); p.drop = true; return; } }
    });
    Object.keys(pairs).forEach(k => { if (pairs[k].drop) delete pairs[k]; });
    Object.values(pairs).forEach(p => {
      const f = p.f, l = p.lead;
      if (l.dnc) return;
      if (f.booking || f.collect || f.owed) { p.stage = 'booked'; p.amt = f.booking ? f.booking.booking.amount || 0 : f.collect ? f.collect.amt : f.owed.amt; }
      else if (f.commit) { p.stage = 'committed'; p.amt = f.commit.amt; }
      else if (f.q) { p.stage = 'quoted'; p.amt = f.q.amt; }
      else if (f.paid && !f.draft && !f.reply && !f.call && !f.textDue) p.stage = 'completed';
      else if (f.newLead && !f.draft) p.stage = 'new';
      else p.stage = (l.stage === 'New' || !l.stage) && !f.draft && !l.firstContactAt && !(l.log && l.log.length) ? 'new' : (f.paid && !f.draft ? 'completed' : 'contacted');
      // next-step tasks only: what moves this customer to the next stage
      const t = p.tasks;
      if (f.reply) t.push('Reply to their message');
      if (p.stage === 'new') t.push('Call or text to make first contact');
      if (f.call) t.push((l.nextStep || 'Call').replace(/\s+/g, ' ').slice(0, 70));
      if (f.textDue && !f.call) t.push('Send today\'s text');
      if (f.draft) t.push('Send the ' + String(typeName_(f.draft.doc)).toLowerCase() + ' ' + (f.draft.doc.no || ''));
      if (f.q && p.stage === 'quoted') t.push(f.due ? 'Text due today' : f.up && f.up.next ? 'Next text ' + niceDay(f.up.next.date) : 'Chase for a decision');
      if (f.q && p.stage !== 'quoted' && p.stage !== 'committed') t.push('Also chase ' + (f.q.doc.no || 'the quote') + ' ' + money(f.q.amt));
      if (f.commit) t.push(f.commit.commit.checkIn ? 'Check in ' + niceDay(f.commit.commit.checkIn) : 'Check in on timing');
      if (f.booking) t.push('Do the job ' + niceDay(f.booking.booking.date) + (f.booking.booking.time ? ' ' + clock(f.booking.booking.time) : ''));
      if (f.collect) t.push('Collect ' + money(f.collect.amt));
      if (f.owed && !f.collect) t.push('Collect ' + money(f.owed.amt) + ' owed');
      if (p.stage === 'completed') t.push('Ask for the review and referral');
      p.section = l.hold === true || leadHeld(l) ? (p.stage === 'completed' ? '' : 'held')
        : f.reply ? 'replies'
        : p.stage === 'new' ? (f.newLead ? 'new' : '')
        : p.stage === 'contacted' ? (f.call ? 'calls' : f.textDue ? 'text' : f.draft ? 'drafts' : '')
        : p.stage === 'quoted' ? 'quoted'
        : p.stage === 'committed' ? 'won'
        : p.stage === 'booked' ? ((f.booking && !f.collect) ? 'booked' : 'collect')
        : (f.textDue ? 'text' : ''); // v3.0.11: a staged review (or any due one-tap) on a just-paid job still belongs in Who to text today
      if (p.section === 'collect' && f.booking) p.section = 'booked';
    });
    return { pairs: Object.values(pairs), board: b, completed: done };
  }
  function typeName_(d) { return d.type === 'combo' ? 'Invoice + quote' : d.type === 'invoice' ? 'Invoice' : 'Quote'; }

  // ---- work calendar: blocked time + standing limits + conflict checker ----
  const STANDING = { noBefore: '09:00', oneCar: true, defaultMins: 120, gapMins: 30 };
  function limits(state) { return Object.assign({}, STANDING, (state && state.settings && state.settings.limits) || {}); }
  function toMin(t) { const m = /^(\d{1,2}):(\d{2})/.exec(t || ''); return m ? +m[1] * 60 + +m[2] : null; }
  function blocks(state) { return scheduleNotes(state).filter(n => n && n.date); }
  function scheduled(state) {   // every dated job on the calendar, from bookings and job records
    const out = [], seen = {};
    Object.values((state && state.leads) || {}).forEach(l => {
      if (!l || l.dnc) return;
      const add = (date, time, mins, what, id) => { if (!date) return; const k = l.id + '|' + date + '|' + (time || '') + '|' + (id || what); if (seen[k]) return; seen[k] = 1; out.push({ leadId: l.id, name: l.name, date, time: time || '', mins: whole(mins), what: what || '', id: id || '' }); };
      if (l.booking && l.booking.date) add(l.booking.date, l.booking.time, l.booking.mins, l.booking.what, l.booking.jobId || 'booking');
      (l.jobs || []).forEach(j => { if (!j || j.canceled) return; const w = jobWhen(j); if (w.date) add(w.date, w.time, j.mins, j.type || j.note, j.id); });
    });
    return out;
  }
  function conflicts(state, q) {   // q: { date, time, mins, leadId (own booking is skipped) }
    const L = limits(state), out = [], date = q.date, t0 = toMin(q.time), mins = whole(q.mins) || L.defaultMins;
    if (!date) return out;
    if (t0 != null && L.noBefore && t0 < toMin(L.noBefore)) out.push({ kind: 'limit', text: 'No work before ' + clock(L.noBefore) + ' (school run). Earliest start is ' + clock(L.noBefore) + '.' });
    blocks(state).filter(n => n.date === date).forEach(n => {
      const s = toMin(n.start), e = toMin(n.end);
      if (n.all_day || (s == null && e == null)) out.push({ kind: 'block', text: 'Blocked time that day: ' + (n.text || 'busy') + ' (all day).' });
      else if (t0 == null) out.push({ kind: 'block', text: 'Blocked time that day: ' + (n.text || 'busy') + ' (' + clock(n.start || '') + ' to ' + clock(n.end || '') + '). Pick a time outside it.' });
      else { const bs = s == null ? 0 : s, be = e == null ? 1440 : e; if (t0 < be && t0 + mins > bs) out.push({ kind: 'block', text: 'Overlaps blocked time: ' + (n.text || 'busy') + ' (' + clock(n.start || '') + ' to ' + clock(n.end || '') + ').' }); }
    });
    scheduled(state).filter(j => j.date === date && j.leadId !== q.leadId).forEach(j => {
      const s = toMin(j.time), jm = j.mins || L.defaultMins;
      if (t0 == null || s == null) out.push({ kind: 'job', text: 'Already booked that day: ' + j.name + (j.time ? ' at ' + clock(j.time) : ' (no time set)') + '.' });
      else if (t0 < s + jm + (L.oneCar ? L.gapMins : 0) && s < t0 + mins + (L.oneCar ? L.gapMins : 0)) out.push({ kind: 'job', text: (t0 < s + jm && s < t0 + mins ? 'Double-booked with ' : 'Too tight to drive between jobs (one truck, ' + L.gapMins + ' min gap) with ') + j.name + ' at ' + clock(j.time) + '.' });
    });
    return out;
  }
  function weekStrip(state, now, n) {
    const td = today(now), days = [], jobs = scheduled(state);
    for (let i = 0; i < (n || 7); i++) {
      const d = addDays(td, i), dow = new Date(d + 'T12:00:00Z').getUTCDay();
      if (dow === 0 && i > 0) continue;
      const js = jobs.filter(j => j.date === d && !(state.leads[j.leadId] && state.leads[j.leadId].dnc)).sort((a, b) => (a.time || '99') < (b.time || '99') ? -1 : 1);
      days.push({ date: d, jobs: js, blocked: blocks(state).some(b => b.date === d && (b.all_day || !b.start)), partial: blocks(state).some(b => b.date === d && !b.all_day && b.start) });
    }
    return days;
  }

  // ---- call kits: who / why / offer (premium first) / ask, by lead type ----
  function bizDaysAfter(day, n) { let d = day; while (n > 0) { d = addDays(d, 1); const w = new Date(d + 'T12:00:00Z').getUTCDay(); if (w !== 0 && w !== 6) n--; } return d; }
  function leadKind(l) {
    const t = [l.tags, l.source, l.notes, l.segment, l.customer_type].concat([l.legacy && l.legacy.tags, l.legacy && l.legacy.segment, l.legacy && l.legacy.customer_type]).join(' ');
    if (/bounce/i.test(t)) return 'bounce';
    if (/B2B|property|realty|real estate|rental|broker|mobile home|inspect/i.test(t + ' ' + (l.name || ''))) return 'pm';
    if (/past (bee|customer)|past_customer|zelle history/i.test(t)) return 'past';
    return 'lead';
  }
  const KIT = { bounce: 'Bounce revival', pm: 'Property managers and realtors', past: 'Past customers', lead: 'New lead' };
  // Display-only: strip file paths, file names, batch ids, raw status strings and anything cut off mid-word. Stored notes stay as they are.
  function sanitizeDisplay(s) {
    let t = String(s || '');
    t = t.replace(/https?:\/\/\S+/gi, ' ');
    t = t.replace(/(?:file:\/\/)?(?:\/[\w.+-]+)+\.\w{1,8}/gi, ' ');
    t = t.replace(/\b[\w.-]+\.(csv|md|txt|json|log|html|js|pdf)\b/gi, ' ');
    t = t.replace(/\bbatch[-_][\w.-]+/gi, ' ');
    t = t.replace(/\bStatus:\s*[^.\n]*/gi, ' ');
    t = t.replace(/\bUrgency:\s*\w+/gi, ' ');
    t = t.replace(/\(\s*[,;]*\s*\)/g, ' ');
    t = t.replace(/\s+/g, ' ').trim();
    t = t.replace(/\s+\S*[-\u2013\u2014/]$/, '');
    return t;
  }
  function cityOf(l) {
    if (l && l.city) return String(l.city).trim();
    const parts = String((l && (l.address || l.area)) || '').split(',').map(x => x.trim()).filter(Boolean);
    if (!parts.length) return '';
    if (parts.length >= 3) return parts[parts.length - 2].replace(/\s+[A-Z]{2}\s+\d{5}.*$/, '').trim();
    if (parts.length === 2) {
      if (/^[A-Z]{2}\b/.test(parts[1]) || /california/i.test(parts[1])) return parts[0];
      return parts[1].replace(/\s+[A-Z]{2}\s*\d*.*$/, '').trim();
    }
    return /\d/.test(parts[0]) ? '' : parts[0];
  }
  function lastTouchText(l) {
    const outs = (l.log || []).filter(e => e.dir === 'out' && !e.test);
    const ins = (l.log || []).filter(e => e.dir === 'in');
    const lastO = outs.reduce((m, e) => (!m || e.at > m.at) ? e : m, null);
    const lastI = ins.reduce((m, e) => (!m || e.at > m.at) ? e : m, null);
    if (lastI && (!lastO || lastI.at > lastO.at)) return 'They replied ' + niceDay(dayOf(lastI.at));
    if (lastO) {
      const ch = String(lastO.ch || lastO.channel || '') + ' ' + String(lastO.text || '');
      const verb = /email|e-?mail/i.test(ch) ? 'Emailed' : /call|phone|vm|voice/i.test(ch) ? 'Called' : /text|sms/i.test(ch) ? 'Texted' : 'We reached out';
      return verb + ' ' + niceDay(dayOf(lastO.at));
    }
    const m = /emailed (\d{4}-\d{2}-\d{2})/i.exec(l.notes || '');
    if (m) return 'Emailed ' + niceDay(m[1]);
    if (/bounce/i.test(l.notes || l.tags || l.source || '')) return 'Email bounced (Dec 1 sweep)';
    return 'No contact logged yet';
  }
  function shortNeed(l) {
    const n = String((l && l.notes) || '');
    let need = '';
    const m = /Need:\s*([^.\n]+)/i.exec(n);
    if (m) need = m[1];
    else if (l && l.need && !/^(other|n\/?a|none|unknown|-)$/i.test(String(l.need).trim())) need = String(l.need).replace(/^Vendor pitch:\s*/i, '');
    need = sanitizeDisplay(need);
    if (need.indexOf('/') >= 0) need = need.split('/')[0].trim();
    if (need.length > 72) need = need.slice(0, 72).replace(/\s+\S*$/, '').replace(/[,;:]$/, '');
    return need;
  }
  function callInfo(l) { return { phone: (l && l.phone) || '', city: cityOf(l), last: lastTouchText(l), need: shortNeed(l) }; }
  function callBrief(state, l) {
    const kind = leadKind(l), n = String(l.notes || ''), nm = String(l.name || '');
    const parts = String(l.address || '').split(',').map(x => x.trim()).filter(Boolean);
    const area = parts.length >= 2 ? parts[parts.length >= 3 ? 1 : 0] : parts[0] || '';
    let who = (/Ask for (?:manager )?([A-Z][\w]+(?: \([^)]+\))?)/.exec(n) || /Contact: ([A-Z]\w+)/.exec(n) || /manager per reviews: ([A-Z][a-z]+ [A-Z][a-z]+)/.exec(n) || [])[1] || '';
    const hrs = (/(Office (?:Mon|Mon-)[^.\n]*|Mon-(?:Fri|Thu)[^.\n]*\d(?:am|pm)[^.\n]*)/.exec(n) || [])[1] || '';
    const rec = (state.settings && state.settings.callKits) || {};
    const first = String(l.name || '').split(/[,(]/)[0].trim();
    const b = [];
    const sales = {
      bounce: { why: 'Our email to them bounced. Calling so we have a live contact.', offer: 'Priority no-heat vendor: same-day response if they call by noon, arrival text to you and the tenant, written price first. Heater check $99, no-heat diagnostic $129, repairs $150/hr.', ask: 'Who handles HVAC calls? Can I email the one-page offer, and can we take your next no-heat call?' },
      pm: { why: 'Pitching us as their go-to HVAC vendor for rentals.', offer: 'Priority no-heat vendor: same-day response if they call by noon, arrival text, written price first. Heater check $99, diagnostic $129, repairs $150/hr.', ask: 'Can we take your next no-heat call or a first service call?' },
      past: { why: 'Past customer. Check in and offer the Keeper plan.', offer: (l.best_fit_tier || (l.legacy && l.legacy.best_fit_tier) ? 'Keeper plan, top tier first, then step down to ' + (l.best_fit_tier || l.legacy.best_fit_tier) + (l.offer_price || (l.legacy && l.legacy.offer_price) ? ' (' + (l.offer_price || l.legacy.offer_price) + ')' : '') + '.' : 'Keeper plan, top tier first, then step down.'), ask: 'Want a tune-up on the calendar this month?' },
      lead: { why: l.need ? 'They asked about: ' + String(l.need).slice(0, 80) : 'New lead. Reach out fast.', offer: 'Lead with the premium option, then the better and good options.', ask: 'Can I get you on the calendar for a visit?' }
    }[kind];
    b.push({ k: 'Who', v: [first, area, who ? 'Ask for ' + who : '', hrs].filter(Boolean).join(' · ') });
    b.push({ k: 'Why', v: rec[kind] && rec[kind].why || sales.why });
    b.push({ k: 'Offer', v: rec[kind] && rec[kind].offer || sales.offer });
    b.push({ k: 'Ask', v: rec[kind] && rec[kind].ask || sales.ask });
    const info = callInfo(l);
    info.company = nm; info.contact = who; info.address = info.city; info.source = ''; info.notes = '';
    return { kind, kit: KIT[kind], bullets: b, info };
  }
  const OUTCOMES = { noanswer: 'No answer', voicemail: 'Left voicemail', interested: 'Interested (book)', notinterested: 'Not interested', dnc: 'Do not contact' };
  function callOutcome(state, lead, kind, now) {   // logs the call and sets the next step. Sends nothing.
    const td = today(now), at = now == null ? Date.now() : now;
    lead.log = lead.log || [];
    const say = { noanswer: 'Called, no answer', voicemail: 'Called, left voicemail', interested: 'Called: interested, book the visit', notinterested: 'Called: not interested', dnc: 'Called: asked not to be contacted (do not contact)' }[kind];
    if (!say) return null;
    lead.log.push({ at, dir: 'out', ch: 'call', text: say, outcome: kind });
    lead.updated = at; lead.firstContactAt = lead.firstContactAt || at; lead.isNew = false;
    if (kind === 'noanswer') { lead.nextStep = 'Call again after 9am on a weekday'; lead.nextDate = bizDaysAfter(td, 1); }
    else if (kind === 'voicemail') { lead.nextStep = 'Call again after 9am on a weekday (left voicemail ' + niceDay(td) + ')'; lead.nextDate = bizDaysAfter(td, 3); }
    else if (kind === 'interested') { lead.stage = 'Interested'; lead.nextStep = 'Interested: book the first visit'; lead.nextDate = td; }
    else if (kind === 'notinterested') { lead.stage = 'Lost'; lead.lostReason = 'Not interested (call)'; lead.nextStep = ''; lead.nextDate = ''; }
    else if (kind === 'dnc') { lead.dnc = true; lead.dncReason = 'Asked not to be contacted (call ' + niceDay(td) + ')'; lead.nextStep = ''; lead.nextDate = ''; }
    return say;
  }

  // ---- completed: paid jobs, with review and referral ask status (nothing is sent from here) ----
  const ASKS = ['not asked', 'asked', 'done'];
  function askStatus(lead, key, which, paidAt) {
    const a = lead && lead.asks && lead.asks[key] && lead.asks[key][which];
    if (a) return a;
    const re = which === 'review' ? /review/i : /referr/i;
    const hit = (lead && lead.log || []).some(e => e.dir === 'out' && !e.test && e.at >= (paidAt || 0) && re.test(e.text || ''));
    return hit ? 'asked' : 'not asked';
  }
  function askMeta(lead, key) {
    const a = lead && lead.asks && lead.asks[key];
    if (a && a.at) return { at: a.at, via: a.via || 'text' };
    const e = (lead && lead.log || []).find(x => x.askKey === key && x.kind === 'review');
    return e ? { at: e.at, via: e.ch === 'email' ? 'email' : 'text' } : null;
  }
  function shortDay(day) { if (!day) return ''; const d = new Date(day + 'T12:00:00Z'); return MON[d.getUTCMonth()] + ' ' + d.getUTCDate(); }
  function completed(state, now) {
    const items = [], seenDoc = {}, leads = (state && state.leads) || {};
    Object.values(leads).forEach(l => (l.jobs || []).forEach(j => {
      if (!j || j.canceled || !/paid/i.test(j.pay_status || '') && !j.paid) return;
      const inv = (j.invoiceDoc && state.docs[j.invoiceDoc]) || (j.invoice && Object.values(state.docs || {}).find(x => x.no === j.invoice && x.leadId === l.id)) || null; if (inv) seenDoc[inv.id] = 1;
      const pays = inv ? realPayments(inv) : [], last = pays.reduce((m, p) => Math.max(m, p.at || 0), 0);
      const w = jobWhen(j), date = (last ? dayOf(last) : '') || w.date || '';
      items.push({ trade: j.pack ? String(j.pack).toLowerCase() : leadTrade(l), key: j.id, leadId: l.id, name: l.name, what: j.type || 'Job', date, amt: whole(j.amount) || (inv ? paidAmt(inv) : 0), method: (pays[0] && pays[0].method) || '', no: j.invoice || (inv && inv.no) || '', paidAt: last });
    }));
    Object.values((state && state.docs) || {}).forEach(d => {
      if (seenDoc[d.id] || !hasInvoice(d) || isDead(d) || d.status !== 'paid' && balance(d) > 0 || paidAmt(d) <= 0) return;
      const pays = realPayments(d), last = pays.reduce((m, p) => Math.max(m, p.at || 0), 0), l = leads[d.leadId];
      items.push({ trade: tradeOf(state, d), key: d.id, leadId: d.leadId, name: (l && l.name) || (d.cust && d.cust.name) || '', what: ((d.charges || []).map(c => c.name || c.desc).filter(x => x && !/^invoice$/i.test(x))[0]) || d.found || 'Invoice ' + d.no, date: last ? dayOf(last) : '', amt: paidAmt(d), method: (pays[0] && pays[0].method) || '', no: d.no, paidAt: last });
    });
    items.forEach(it => { const l = leads[it.leadId]; it.review = askStatus(l, it.key, 'review', it.paidAt); it.referral = askStatus(l, it.key, 'referral', it.paidAt); const m = (it.review !== 'not asked' || it.referral !== 'not asked') ? askMeta(l, it.key) : null; it.asked = it.review !== 'not asked' || it.referral !== 'not asked'; it.askAt = m ? m.at : 0; it.askVia = m ? m.via : ''; it.askLabel = it.asked ? 'Asked' + (m && m.at ? ' ' + shortDay(dayOf(m.at)) : '') + (m && m.via ? ' by ' + m.via : '') : ''; });
    items.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
    const td = today(now), ym = td.slice(0, 7);
    return { items, count: items.length, total: items.reduce((s, x) => s + x.amt, 0), month: items.filter(x => (x.date || '').slice(0, 7) === ym).reduce((s, x) => s + x.amt, 0), monthCount: items.filter(x => (x.date || '').slice(0, 7) === ym).length };
  }
  const API = { TZ, LADDER, NEW_ERA, dayOf, stampOf, today, addDays, diffDays, niceDay, longDay, ptStampToMs, whole, money, sum,
    hasQuote, hasInvoice, creditAmt, optionPrice, optionTotal, invoiceTotal, paidAmt, tipAmt, balance, brandOf, isKnockout, partnerOptions, partnerLine,
    optionRange, openAmount, isOpen, isSent, sentDay, ladderOrigin, stepDays, ladderDates, touchText, leadAgenda, nextTouchFor, lastOutTextDay, lastOutMsgDay, board, minsSince, waitLabel,
    lastIn, lastOut, RULES, rules, zoneOf, roundClean, laborPrice, partnerPrice, zonePrice, priceSuggest, sim, TEMPLATES, TEMPLATE_NAMES, tpl, fillDrop, msgCtx, message, clock, chaseList, cheatSheet, digits, prettyPhone, isMe, uid, migrate, blankState, nextNo, parseCSV, csvLeads, fill, first, realPayments,
    leadHeld, docHeld, isDead, isChasing, isOldHeld, preferChannel, inferChannel, awaitingReply, bookingsAhead, jobWhen, upgrade, nameKey, quoteFamily, quoteRev, findLeadByCust, shortName, textWho, touchRecipient, whoLabel, defaultQuoteOptions, GBB_TIERS, queueReviewTouch, reviewTouchOpen, reviewAskText, reviewAsk, reviewLinkOf, markAsked, undoAsked, smsHref, effortCount, effortDay, addEffort, askMeta, shortDay, effortBucket, EFFORT_TARGET, scheduleNotes, scheduleWarn,
    pipeline, STAGES, STAGE_NAME, tradeOf, leadTrade, leadQuotes, leadCommit, paidDiagnostic, statusLine, limits, blocks, scheduled, conflicts, weekStrip, callBrief, callInfo, sanitizeDisplay, cityOf, shortNeed, lastTouchText, callOutcome, OUTCOMES, leadKind, bizDaysAfter, completed, ASKS };
  API.TOUCH = TOUCH;
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else { root.C3 = API; root.C3_TOUCH = TOUCH; }
})(typeof self !== 'undefined' ? self : this);
