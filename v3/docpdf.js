/* One clean page per document: quote, invoice, invoice + quote, receipt. Every charge is its own line:
   name, description, amount right-aligned. Credits only when real. Total last. Whole dollars. */
(function () {
  'use strict';
  const C = window.C3; const APP_STATE = s => s;
  const W = 612, H = 792, M = 50, R = W - M;
  function title(d, kind) {
    if (kind === 'receipt') return 'RECEIPT';
    return d.type === 'combo' ? 'INVOICE AND QUOTE' : d.type === 'invoice' ? 'INVOICE' : 'QUOTE';
  }
  function ascii(s) { return String(s == null ? '' : s).replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\u2013\u2014]/g, '-').replace(/\u2026/g, '...').replace(/[^\x09\x0a\x0d\x20-\x7e\xa0-\xff]/g, ''); }
  function build(state, d, kind) {
    const { jsPDF } = window.jspdf; const pdf = new jsPDF({ unit: 'pt', format: 'letter' });
    const b = C.brandOf(state, d); let y = M + 10;
    const font = (sz, st) => { pdf.setFont('helvetica', st || 'normal'); pdf.setFontSize(sz); };
    const gray = v => pdf.setTextColor(v, v, v); const black = () => pdf.setTextColor(17, 17, 17);
    const text = (s, x, yy, o) => pdf.text(ascii(s), x, yy, o);
    const wrap = (s, w) => pdf.splitTextToSize(ascii(s), w);
    const need = h => { if (y + h > H - M) { pdf.addPage(); y = M + 10; } };
    const rule = (w) => { pdf.setDrawColor(17); pdf.setLineWidth(w || 1.5); pdf.line(M, y, R, y); };
    const thin = () => { pdf.setDrawColor(215); pdf.setLineWidth(0.6); pdf.line(M, y, R, y); };
    const section = s => { need(40); y += 8; font(10.5, 'bold'); black(); text(s, M, y); y += 6; rule(); y += 16; };
    // a charge line: bold name, small description under it, amount right
    function line(name, desc, amt, o) {
      o = o || {}; font(10, o.bold === false ? 'normal' : 'bold'); const nl = wrap(name, R - M - 110); const dl = desc ? (font(8.5), wrap(desc, R - M - 110)) : [];
      need(14 * nl.length + 11 * dl.length + 8);
      font(10, o.bold === false ? 'normal' : 'bold'); black(); nl.forEach((t, i) => text(t, M + (o.indent || 0), y + i * 13));
      font(10, o.amtBold ? 'bold' : 'normal'); if (amt != null) text(amt, R, y, { align: 'right' });
      y += 13 * nl.length; if (dl.length) { font(8.5); gray(90); dl.forEach(t => { text(t, M + (o.indent || 0), y - 1); y += 11; }); black(); }
      y += 4;
    }
    function totalRow(label, amt, big) { need(22); y += 2; thin(); y += 14; font(big ? 11.5 : 10.5, 'bold'); black(); text(label, M, y); text(amt, R, y, { align: 'right' }); y += 8; }

    // header
    font(19, 'bold'); black(); text(b.name || 'Your business', M, y);
    font(10, 'bold'); text(title(d, kind), R, y - 6, { align: 'right' });
    y += 15; font(8.5); gray(70); text([b.area, C.prettyPhone(b.phone), b.email].filter(Boolean).join('  |  '), M, y);
    let ry = y - 9 + 4; font(8.5); gray(40);
    const meta = [(kind === 'receipt' ? 'Receipt for #' : (d.type === 'invoice' ? 'Invoice #: ' : d.type === 'combo' ? 'No.: ' : 'Quote #: ')) + (d.no || ''),
      (kind === 'receipt' ? 'Date: ' + C.longDay(C.today()) : 'Date: ' + C.longDay(d.date))];
    if (kind !== 'receipt' && C.hasQuote(d) && d.validUntil) meta.push('Valid through ' + C.longDay(d.validUntil));
    meta.forEach(t => { text(t, R, ry, { align: 'right' }); ry += 11; });
    y = Math.max(y, ry) + 10; black();

    // prepared for
    section(kind === 'receipt' ? 'Received from' : C.hasQuote(d) ? 'Prepared for' : 'Bill to');
    font(10); [d.cust && d.cust.name, d.cust && d.cust.address, d.cust && C.prettyPhone(d.cust.phone), d.cust && d.cust.email].filter(Boolean).forEach(t => { text(t, M, y); y += 13; });
    if (d.found && kind !== 'receipt') {
      section('What We Found'); font(9.5); const fl = wrap(d.found, R - M - 20); need(fl.length * 12 + 14);
      pdf.setDrawColor(200); pdf.setLineWidth(0.8); pdf.rect(M, y - 10, R - M, fl.length * 12 + 10); fl.forEach((t, i) => text(t, M + 10, y + 2 + i * 12)); y += fl.length * 12 + 12;
    }
    // invoice part
    if (C.hasInvoice(d)) {
      section(d.type === 'combo' ? "Today's Work (Invoice)" : 'Charges');
      (d.charges || []).forEach(c => line(c.name, c.desc, C.money(c.amt)));
      if (d.type === 'invoice' && C.creditAmt(d)) line(d.credit.label || 'Credit', d.credit.note || '', C.money(-C.creditAmt(d)), { bold: false });
      totalRow('Total', C.money(C.invoiceTotal(d)), true);
      const pays = C.realPayments(d);
      if (pays.length) {
        y += 6; pays.forEach(p => line('Paid ' + (p.method || '') + (p.at ? ' on ' + C.niceDay(C.dayOf(p.at)) : ''), p.ref ? 'Ref ' + p.ref : '', C.money(-p.amt), { bold: false }));
        totalRow(C.balance(d) > 0 ? 'Balance due' : 'Paid in full', C.money(C.balance(d)), true);
        const tip = C.tipAmt(d); if (tip) { y += 4; line('Tip, thank you!', 'Kept separate. Not applied to the bill.', C.money(tip), { bold: false }); }
      } else if (kind !== 'receipt') { y += 2; font(9); gray(60); text('Balance due: ' + C.money(C.balance(d)), R, y + 4, { align: 'right' }); black(); y += 14; }
    }
    // quote part: one compact block per option with its own "I choose" box. Lines, credit, total. Then one signature line.
    if (C.hasQuote(d) && kind !== 'receipt' && (d.options || []).length) {
      const multi = d.options.length > 1; section(multi ? 'Your Options' : 'Quote');
      const cr = C.creditAmt(d), X = M + 20;
      d.options.forEach((o, i) => {
        const single = o.lines.length === 1;
        need(56);
        // choose box
        pdf.setDrawColor(17); pdf.setLineWidth(0.9); pdf.rect(M, y - 9, 11, 11);
        font(10.5, 'bold'); black();
        const label = (multi ? o.key + '. ' : '') + (o.name || (single ? o.lines[0].name : 'Option ' + o.key));
        const tl = wrap(label, R - X - (single ? 80 : 10) - (o.rec ? 84 : 0)); tl.forEach((t, j) => text(t, X, y + j * 13));
        if (o.rec) { const tw = pdf.getTextWidth(tl[tl.length - 1]); const bx = X + tw + 8, by = y + (tl.length - 1) * 13 - 8;
          pdf.setFillColor(17); pdf.rect(bx, by, 74, 11, 'F'); font(6.5, 'bold'); pdf.setTextColor(255); text('RECOMMENDED', bx + 37, by + 8, { align: 'center' }); black(); }
        if (single) { font(10); text(C.money(o.lines[0].amt), R, y, { align: 'right' }); }
        y += tl.length * 13;
        const dsc = single ? (o.lines[0].desc || o.desc) : o.desc;
        if (dsc && dsc !== label) { font(8.5); gray(90); wrap(dsc, R - X - 90).forEach(t => { text(t, X, y - 1); y += 11; }); black(); }
        if (!single) { y += 2; o.lines.forEach(l => line(l.name, l.desc, C.money(l.amt), { bold: false, indent: 20 })); y -= 2; }
        if (cr && !o.noCredit) { font(9.5); gray(50); text(d.credit.label || 'Credit', X, y + 2); text(C.money(-cr), R, y + 2, { align: 'right' }); black(); y += 13; }
        if (cr || !single) { font(10.5, 'bold'); text((multi ? 'Option ' + o.key + ' total' : 'Total'), X, y + 2); text(C.money(C.optionTotal(d, o)), R, y + 2, { align: 'right' }); y += 13; }
        if (o.deposit) { font(8.5); gray(70); text(C.money(o.deposit) + ' deposit to start', X, y + 1); y += 11; black(); }
        y += 5; thin(); y += 14;
      });
      font(9); black();
      const notes = [];
      if (cr && d.credit.note) notes.push(d.credit.note);
      if (d.depositNote) notes.push(d.depositNote);
      if ((d.addons || []).length) notes.push('Optional add-ons: ' + d.addons.map(a => a.name + ' ' + C.money(a.amt) + (a.desc ? ' (' + a.desc.replace(/\.$/, '') + ')' : '')).join(', ') + '.');
      (d.notes || []).concat(notes).forEach(n => { const nl = wrap(n, R - M); need(nl.length * 12 + 4); nl.forEach(t => { text(t, M, y); y += 12; }); y += 2; });
      if (d.warranty) { const nl = wrap('Warranty: ' + d.warranty, R - M); nl.forEach(t => { text(t, M, y); y += 12; }); }
      const pl = C.partnerLine(APP_STATE(state), d); if (pl) { y += 2; font(8.5); gray(60); text(pl, M, y); y += 12; black(); }
      need(64); y += 10; pdf.setDrawColor(17); pdf.setLineWidth(1.2); pdf.rect(M, y, R - M, 50);
      font(8.5); gray(60); text(multi ? 'Check the box next to the option you choose, then sign.' : 'Sign to approve.', M + 12, y + 14);
      font(7.5); text('Signature', M + 12, y + 44); text('Date', R - 170, y + 44); black();
      pdf.setLineWidth(0.6); pdf.setDrawColor(150); pdf.line(M + 52, y + 42, R - 190, y + 42); pdf.line(R - 148, y + 42, R - 12, y + 42); y += 58;
    }
    if (kind !== 'receipt' && d.pay && !(d.notes || []).some(n => n.trim() === d.pay.trim())) { y += 8; font(8.5); gray(60); text('How to pay: ' + d.pay, M, y); black(); y += 12; }
    if (kind === 'receipt') { y += 16; font(10, 'bold'); text('Thank you for your business!', M, y); }
    // footer: page numbers
    const n = pdf.getNumberOfPages(); for (let i = 1; i <= n; i++) { pdf.setPage(i); font(7.5); gray(140); text((b.name || '') + (d.no ? '  |  ' + d.no : '') + (n > 1 ? '  |  page ' + i + ' of ' + n : ''), W / 2, H - 24, { align: 'center' }); }
    return pdf;
  }
  function fileName(state, d, kind) {
    const b = C.brandOf(state, d), who = String((d.cust && d.cust.name) || '').split(/\s+/)[0] || 'Customer';
    return ((b.name || 'Doc').replace(/[^A-Za-z0-9]+/g, '-') + '-' + (kind === 'receipt' ? 'Receipt' : d.type === 'combo' ? 'Invoice-and-Quote' : d.type === 'invoice' ? 'Invoice' : 'Quote') + '-' + (d.no || '') + '-' + who).replace(/-+/g, '-') + '.pdf';
  }
  window.DOCPDF = {
    blob(state, d, kind) { return build(state, d, kind).output('blob'); },
    file(state, d, kind) { const bl = this.blob(state, d, kind); return new File([bl], fileName(state, d, kind), { type: 'application/pdf' }); },
    fileName, build
  };
})();
