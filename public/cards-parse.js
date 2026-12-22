// Reads credit card statements and bank SMS. No page or network access, so test/cards-parse.cjs runs it directly.
// Money is always a whole number of paise. Dates are always 'YYYY-MM-DD'.
const CardsParse = (() => {
  const MONTHS = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
  const MON = '(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*';
  const pad = n => String(n).padStart(2, '0');
  const iso = (y, m, d) => {
    y = +y; m = +m; d = +d;
    if (y < 100) y += 2000;
    const t = new Date(Date.UTC(y, m - 1, d));
    return y >= 2000 && y < 2100 && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? `${y}-${pad(m)}-${pad(d)}` : null;
  };
  const month = s => MONTHS.indexOf(s.slice(0, 3).toLowerCase()) + 1;
  const DATES = [
    [/(?<!\d)(\d{4})-(\d{2})-(\d{2})(?!\d)/i, m => iso(m[1], m[2], m[3])],
    [/(?<!\d)(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})(?!\d)/i, m => iso(m[3], m[2], m[1])],
    [new RegExp(`(?<!\\d)(\\d{1,2})[ -]?${MON}[ ,'-]*(\\d{4}|\\d{2})(?!\\d)`, 'i'), m => iso(m[3], month(m[2]), m[1])],
    [new RegExp(`\\b${MON} (\\d{1,2}),? (\\d{4})(?!\\d)`, 'i'), m => iso(m[3], month(m[1]), m[2])],
  ];
  // The first date in the text: { date, at, end }.
  function findDate(s) {
    let best = null;
    for (const [re, make] of DATES) {
      const m = re.exec(s), date = m && make(m);
      if (date && (!best || m.index < best.at)) best = { date, at: m.index, end: m.index + m[0].length };
    }
    return best;
  }
  // "December 12" on a statement that prints no year: the latest such day that isn't after the statement.
  function findShortDate(s, before) {
    const m = new RegExp(`^${MON} (\\d{1,2})(?=\\s)`, 'i').exec(s) || new RegExp(`^(\\d{1,2}) ${MON}(?=\\s)`, 'i').exec(s);
    if (!m) return null;
    const [mo, d] = /^\d/.test(m[1]) ? [month(m[2]), m[1]] : [month(m[1]), m[2]];
    const y = +before.slice(0, 4), a = iso(y, mo, d), date = a && a <= before ? a : iso(y - 1, mo, d);
    return date && { date, at: 0, end: m[0].length };
  }

  const paise = s => Math.round(parseFloat(s.replace(/,/g, '')) * 100);
  const tidy = s => {
    s = s.trim().replace(/^[\s|:\-–]*(\d{1,2}:\d{2}(:\d{2})?)?[\s|:\-–]*/, '').replace(/^\d{8,}\s+/, '')
      .replace(/\s+[+-]\s*\d+$/, '').replace(/\s+\d{1,4}$/, '').replace(/\s+/g, ' ').replace(/[\s,|:-]+$/, '').trim();
    return s === s.toUpperCase() ? s.toLowerCase().replace(/(^|[\s,*/.&(-])([a-z])/g, (_, a, b) => a + b.toUpperCase()) : s;
  };

  const CATS = [
    ['Fees & EMI', /\bemi\b|interest|finance charge|late (payment )?fee|annual fee|joining fee|\bi?gst\b|surcharge|markup|processing fee/i],
    ['Food', /swiggy(?! ?instamart)|zomato|restaurant|cafe|coffee|starbucks|domino|pizza|mcdonald|kfc|burger|eatclub|dining|bakery|barbeque|chaayos/i],
    ['Groceries', /instamart|blinkit|grofers|zepto|bigbasket|big basket|dmart|jiomart|grocer|supermarket|reliance (fresh|smart)|milk|spencer|nature.?s basket/i],
    ['Fuel', /fuel|petrol|indian ?oil|\biocl?\b|\bhpcl?\b|\bbpcl?\b|hindustan petro|bharat petro|\bshell\b|filling station/i],
    ['Travel', /uber|\bola\b|olacabs|rapido|irctc|makemytrip|\bmmt\b|goibibo|cleartrip|ixigo|indigo|air india|vistara|akasa|airline|hotel|\boyo\b|airbnb|booking\.com|agoda|redbus|metro|fastag|yatra/i],
    ['Bills', /airtel|\bjio\b|vodafone|\bvi\b|bsnl|electric|bescom|tata power|adani|water board|broadband|\bact fiber|\bgas\b|insurance|\blic\b|policybazaar|recharge|\brent\b|nobroker/i],
    ['Health', /pharm|apollo|\b1mg\b|netmeds|hospital|clinic|medic|practo|cult\.?fit|\bgym\b|diagnos|dental/i],
    ['Fun', /netflix|spotify|hotstar|prime video|youtube|bookmyshow|\bpvr\b|inox|steam|playstation|sonyliv|apple\.com|google play|cinema/i],
    ['Shopping', /amazon|flipkart|myntra|ajio|nykaa|meesho|tata ?cliq|croma|reliance|decathlon|ikea|zara|\bh ?& ?m\b|lifestyle|shoppers stop|westside|uniqlo|lenskart|apple|store|mart\b/i],
  ];
  const categories = [...CATS.map(c => c[0]), 'Other'];
  const categorise = text => CATS.find(c => c[1].test(text))?.[0] ?? 'Other';

  const PAYMENT = /\bpayment|pymt|\bpaid\b|thank ?you|bppy|bbps|auto ?pay|auto ?debit|\bneft\b|\bimps\b|\brtgs\b|\bcred\b|net ?banking/i;
  const BANKS = [['HDFC', /hdfc/gi], ['ICICI', /icici/gi], ['SBI Card', /sbi ?card|state bank/gi], ['Axis', /axis bank/gi], ['Amex', /american express/gi],
    ['Kotak', /kotak/gi], ['IDFC First', /idfc/gi], ['IndusInd', /indusind/gi], ['YES Bank', /yes bank/gi], ['RBL', /\brbl\b/gi], ['HSBC', /hsbc/gi],
    ['AU', /au small finance|\bau bank/gi], ['Federal', /federal bank/gi], ['Standard Chartered', /standard chartered/gi], ['OneCard', /onecard|one card/gi], ['BOBCARD', /bobcard|bob financial|bank of baroda/gi]];
  function bankOf(text) {
    const n = BANKS.map(([name, re]) => [name, (text.match(re) || []).length]).sort((a, b) => b[1] - a[1])[0];
    return n[1] ? n[0] : '';
  }

  // ---- Statements ----
  // PDF text pieces ({ str, x, y, w, size, page }) -> lines of segments, top to bottom.
  // Words close together make one segment; a wide gap means another column.
  function toLines(items) {
    const lines = [];
    for (const it of items.filter(i => i.str.trim()).sort((a, b) => a.page - b.page || b.y - a.y || a.x - b.x)) {
      const last = lines[lines.length - 1];
      if (last && last.page === it.page && Math.abs(last.y - it.y) < Math.max(2, it.size * .35)) last.items.push(it);
      else lines.push({ page: it.page, y: it.y, items: [it] });
    }
    return lines.map(l => {
      const segs = [];
      for (const it of l.items.sort((a, b) => a.x - b.x)) {
        const s = segs[segs.length - 1], gap = s ? it.x - s.end : 0;
        if (s && gap < it.size * .9) { s.text += (gap > it.size * .12 && !/\s$/.test(s.text) ? ' ' : '') + it.str; s.end = it.x + it.w; }
        else segs.push({ x: it.x, end: it.x + it.w, text: it.str });
      }
      for (const s of segs) s.text = s.text.replace(/\s+/g, ' ').trim();
      return { page: l.page, segs, text: segs.map(s => s.text).join(' ') };
    });
  }

  const CUR = '(?:₹|`|Rs\\.?|INR|C)';   // the rupee sign often comes out of a PDF as "C" or "`"
  const VALUE = new RegExp(`^(${CUR})?\\s*(-)?\\s*(\\d[\\d,]*)(\\.\\d{1,2})?\\s*(cr|dr)?\\.?$`, 'i');
  const asMoney = s => {
    const m = VALUE.exec(s.replace(/^[\s:()=₹`]+(?=[\d(₹`RIC])/i, '').trim());
    if (!m || !(m[1] || m[4] || m[3].includes(','))) return null;
    const v = paise(m[3] + (m[4] || ''));
    return m[2] || /cr/i.test(m[5] || '') ? -v : v;
  };
  const asDate = s => findDate(s)?.date ?? null;
  const asPeriodEnd = s => { const a = findDate(s), b = a && findDate(s.slice(a.end)); return b ? b.date : null; };

  // The value printed after a label: in the same piece, else to its right, else under it.
  function valueOf(lines, label, read, not) {
    for (let i = 0; i < lines.length; i++) for (const [n, seg] of lines[i].segs.entries()) {
      const m = seg.text.length < 90 && label.exec(seg.text);
      if (!m || not?.test(seg.text)) continue;
      const right = lines[i].segs[n + 1];
      const near = read(seg.text.slice(m.index + m[0].length).replace(/^\s*\([^)]*\)/, '')) ?? (right ? read(right.text) : null);
      if (near !== null) return near;
      const mid = (seg.x + seg.end) / 2;
      for (const below of lines.slice(i + 1, i + 5)) {
        if (below.page !== lines[i].page) break;
        const hit = below.segs.map(s => ({ v: read(s.text), far: Math.min(Math.abs(s.x - seg.x), Math.abs((s.x + s.end) / 2 - mid), Math.abs(s.end - seg.end)) }))
          .filter(h => h.v !== null && h.far < 70).sort((a, b) => a.far - b.far)[0];
        if (hit) return hit.v;
      }
    }
    return null;
  }

  function readTx(line, next, statementDate) {
    const s = line.replace(/^[^\w]+/, '');
    const d = findDate(s.slice(0, 24)), when = d && d.at < 5 ? d : statementDate && findShortDate(s, statementDate);
    if (!when || (statementDate && when.date > statementDate)) return null;
    let rest = s.slice(when.end);
    const posted = findDate(rest.slice(0, 16));
    if (posted && posted.at < 4) rest = rest.slice(posted.end);
    const all = [...rest.matchAll(new RegExp(`(?:(?<=\\s)([+-])\\s*)?(?:(?<=[\\s+-])${CUR}\\s*)?(?<![\\d.,])(\\d[\\d,]*\\.\\d{2})(?!\\d)(?:\\s*(cr|dr)\\b|\\s*([CD])(?=\\W*$))?`, 'gi'))];
    const last = all[all.length - 1];
    if (!last || !/^\D{0,4}$/.test(rest.slice(last.index + last[0].length))) return null;
    // With a cashback column after it, the amount is the first one marked Dr or Cr.
    const a = all.find(m => m[3]) || last, mark = (a[3] || a[4] || '').toLowerCase();
    const text = tidy(rest.slice(0, a.index)), amount = paise(a[2]);
    if (!amount || (text.match(/[a-z]/gi) || []).length < 2) return null;
    const credit = mark.startsWith('c') || (!mark && !!a[1]) || /^cr$/i.test(next?.trim() ?? '');
    return { date: when.date, text, amount, kind: !credit ? 'spend' : PAYMENT.test(text) ? 'payment' : 'refund' };
  }

  function statement(items) {
    const lines = toLines(items), text = lines.map(l => l.text).join('\n');
    const total = valueOf(lines, /total\s+(amount|payment)?\s*(due|dues|outstanding)\b(?! date)|closing balance/i, asMoney, /minimum/i);
    const min = valueOf(lines, /min(imum|\.)?\s+(amount|payment)?\s*dues?\b(?! date)/i, asMoney);
    const due = valueOf(lines, /due date|(pay|due) by\b/i, asDate);
    const limit = valueOf(lines, /credit limit/i, asMoney, /available|cash limit/i);
    let date = valueOf(lines, /(statement|bill|billing)\s+(generation\s+)?date/i, asDate) ?? valueOf(lines, /(statement|billing) (period|cycle)/i, asPeriodEnd);
    const txs = lines.map((l, i) => readTx(l.text, lines[i + 1]?.text, date)).filter(Boolean);
    if (!date && txs.length) date = txs.map(t => t.date).sort().pop();
    // A masked card number: "4355 84** **** 1234". Some banks print only the last two digits.
    const number = [...text.matchAll(/(?<!\w)[\dX*•]{2,}(?:[ -]?[\dX*•]{2,})*(?!\w)/gi)].map(m => m[0].replace(/[ -]/g, ''))
      .map(n => n.length >= 8 && /[X*•]{2}/i.test(n) && /\d+$/.exec(n)?.[0].slice(-4)).find(n => n && n.length > 1);
    return { bank: bankOf(lines.filter(l => l.page === 1).map(l => l.text).join('\n')) || bankOf(text), last4: number || '', total, min, due, date, limit, txs, empty: !text.trim() };
  }

  // ---- SMS ----
  const AMOUNT = /(?:Rs\.?|INR|₹)\s*(\d[\d,]*(?:\.\d{1,2})?)/i;
  const VERB = /\bspent\b|\bpurchase\b|\bused (for|at)\b|\btransaction of\b|\bpayment\b.*\b(received|credited)\b|\breceived\b.*\bpayment\b|\brefund|\brevers|\bcredited\b/i;
  function sms(text, today) {
    const parts = [];
    for (const line of text.split(/\r?\n/)) {
      if (AMOUNT.test(line) && VERB.test(line)) parts.push(line); else if (parts.length) parts[parts.length - 1] += ' ' + line;
    }
    const out = [];
    for (const raw of parts) {
      const s = raw.replace(/\s+/g, ' ').trim();
      if (!/card/i.test(s) || /declin|\bfailed\b|unsuccessful|\botp (is|for)\b|is (your |the )?otp/i.test(s)) continue;
      const kind = /refund|revers/i.test(s) ? 'refund' : /payment\b.*(received|credited)|received\b.*payment|credited/i.test(s) ? 'payment' : 'spend';
      const stop = '(?=\\s+on\\b|\\.\\s|\\.?$|[\\s.;]+(?:avl|avbl|available|not you|if not)\\b)';
      const shop = new RegExp(`\\bat\\s+(.+?)${stop}`, 'i').exec(s) || new RegExp(`\\bon\\s+\\d{1,2}[-/ ]\\w{2,3}[-/ ]\\d{2,4}\\s+(?:on|at)\\s+(.+?)${stop}`, 'i').exec(s) || new RegExp(`\\bIST\\s+(.+?)${stop}`, 'i').exec(s);
      const amount = paise(AMOUNT.exec(s)[1]);
      if (!amount) continue;
      out.push({ date: asDate(s) ?? today, text: kind === 'payment' ? 'Payment received' : shop ? tidy(shop[1]) : kind === 'refund' ? 'Refund' : 'Card spend', amount, kind,
        last4: /card\D{0,25}?(\d{4})(?!\d)/i.exec(s)?.[1] ?? '', bank: bankOf(s) });
    }
    return out;
  }

  // Marks the new transactions that are already saved, by setting `same` to the saved one. Each saved one is used once,
  // so two equal purchases on one day stay two. A bank may post up to 3 days after an SMS or a payment.
  function matchSaved(fresh, saved) {
    const used = new Set(), days = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) / 864e5;
    for (const slack of [0, 3]) for (const t of fresh) {
      if (t.same) continue;
      const hit = saved.filter(o => !used.has(o.id) && o.cardId === t.cardId && o.amount === t.amount && o.kind === t.kind && days(o.date, t.date) <= (o.bill ? 0 : slack))
        .sort((a, b) => days(a.date, t.date) - days(b.date, t.date))[0];
      if (hit) { t.same = hit.id; used.add(hit.id); }
    }
    return fresh;
  }

  // ---- Balances ----
  // After a statement: anything dated later, or on the same day but not printed on it.
  function balance(card, bills, txs) {
    const bill = bills.filter(b => b.cardId === card.id).sort((a, b) => a.date < b.date ? 1 : -1)[0] ?? null;
    let spent = 0, refunds = 0, paid = 0;
    for (const t of txs) {
      if (t.cardId !== card.id || (bill && (t.date < bill.date || (t.date === bill.date && t.bill === bill.id)))) continue;
      if (t.kind === 'spend') spent += t.amount; else if (t.kind === 'refund') refunds += t.amount; else paid += t.amount;
    }
    return { bill, paid, unbilled: spent - refunds, owed: (bill?.total ?? 0) + spent - refunds - paid,
      // Banks don't count a refund as a payment towards the bill, so neither does this.
      left: bill ? Math.max(0, bill.total - paid) : 0, minLeft: bill ? Math.max(0, bill.min - paid) : 0 };
  }

  return { statement, sms, matchSaved, balance, categorise, categories, paise };
})();
if (typeof module !== 'undefined') module.exports = CardsParse;
