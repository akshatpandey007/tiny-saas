// Reads a payment out of any bank's email. It knows no bank and no layout, only the words banks use around a number.
//
// read(mail) always answers one of three things, and always says why:
//   { is: 'payment', kind, cur, paise, bank, src, last, day, time, exact, shop, ref }   exact: the bank gave the second
//   { is: 'ask',  why }   looks like a payment, but something is unclear: show it to the owner, don't count it
//   { is: 'skip', why }   not a finished payment
//
// The steps, in order:
//   1. Is the sender a bank?                     trusted()
//   2. Cut the email into plain sentences.       plain(), sentences()
//   3. Find every amount and give it points.     amounts()
//   4. Is the payment finished?                  blocked()
//   5. Money out, money in, refund or card bill? kindOf()
//   6. Card or account, date, time, shop, ID.    source(), dayOf(), timeOf(), shopOf(), refOf()
const Reader = (() => {
'use strict';

// ---------- 1. Who sent it ----------
// Only banks can get .bank.in, and only finance companies .fin.in. The next two are the owner's cards that use neither.
// HDFC sent its alerts from the .net address until March 2026. Its other .net mail is adverts, so only that one counts.
// The $ matters: "bank.in.evil.com" ends in evil.com. The [@.] matters: "evilbank.in" is not "bank.in".
const TRUSTED = /[@.](?:bank\.in|fin\.in|sbicard\.com|federalbank\.co\.in)$|^alerts@hdfcbank\.net$/i;
const trusted = from => TRUSTED.test(from.trim());
// The bank's name, from the address: "alerts@hdfcbank.bank.in" is HDFC. Unknown banks get theirs from the same place.
const NAMES = { icici: 'ICICI', hsbc: 'HSBC', hdfc: 'HDFC', sbi: 'SBI', sbicard: 'SBI', dcb: 'DCB', idfcfirst: 'IDFC First', idbi: 'IDBI', indusind: 'IndusInd', bankofbaroda: 'Bank of Baroda', bankofindia: 'Bank of India' };
function bankOf(from, text) {
  const word = from.trim().toLowerCase().replace(/\.(?:bank\.in|fin\.in|co\.in|com|net)$/, '').split(/[@.]/).pop().replace(/(?<=.)bank$/, '');
  if (word === 'federal' && /scapia/i.test(from + text)) return 'Scapia';   // Federal Bank runs the Scapia card
  return NAMES[word] || (word.length < 4 ? word.toUpperCase() : word[0].toUpperCase() + word.slice(1));
}

// ---------- 2. Plain text ----------
const plain = text => text
  .replace(/<https?:[^>]*>|https?:\/\/\S+/g, ' ')              // links
  .replace(/[*|]/g, ' ')                                        // bold marks and table lines
  .replace(/[\s\u00a0\u200b-\u200f\ufeff\u034f]+/g, ' ').trim(); // all kinds of space, some of them invisible

// Ends a sentence at . ! ? before a capital letter, but not after "Rs." or "No.", which are not endings.
function sentences(text) {
  const list = [];
  let start = 0;
  for (const m of text.matchAll(/[.!?](?= +(?:[A-Z₹]|\d+[.)] ))/g)) {
    if (/\b(?:Rs|No|Ref|Trxn|Txn|Dr|Cr|Mr|Ms|Mrs|Avl|Bal|Acct|Pvt|Ltd|a\/c)$/i.test(text.slice(start, m.index))) continue;
    list.push({ at: start, end: m.index + 1, text: text.slice(start, m.index + 1) });
    start = m.index + 1;
  }
  list.push({ at: start, end: text.length, text: text.slice(start) });
  return list;
}
// Advice, warnings and adverts. They say "failed", "OTP" or "refund" about payments in general, not about this one.
// "May" counts only before such a verb: alone it is the month.
const GENERAL = /\b(?:(?:if|in case|any|never|do not|don't|please|may (?:be|not|have|also|still|apply|take|call|write|contact|visit|vary|result|incur|attract|cause|lead|need)|might|queries|tips?|exclusive|offer|convert|to report|to know|unauthori[sz]ed|eligible|you can|pay just)\b|spend (?=₹|rs|inr))/i;

// ---------- 3. The amount ----------
const RUPEE = '₹|Rs[.:]?|INR';
const FOREIGN = 'US\\$|\\$|€|£|USD|EUR|GBP|THB|AED|SGD|JPY|MYR|IDR|VND|LKR|AUD|CAD|CHF|HKD|NPR|KRW|CNY|TWD|PHP|SAR|QAR|OMR|BHD|KWD|NZD|ZAR|SEK|NOK|DKK|TRY|MVR|BDT|BTN|KHR|LAK|GEL|EGP|ILS|MOP';
const SYMBOLS = { 'US$': 'USD', $: 'USD', '€': 'EUR', '£': 'GBP' };
const MONEY = new RegExp(`(?<![A-Za-z])(${RUPEE}|${FOREIGN}) ?(\\d[\\d,]*(?:\\.\\d{1,2})?)(?!\\d|%| ?(?:lakh|lac|crore|cr\\b))|(?<![\\d.,/-])(\\d[\\d,]*(?:\\.\\d{1,2})?) ?(INR|rupees)\\b`, 'gi');

// Words that say money moved. DONE words are enough on their own; MAYBE words also appear in OTPs and declined payments.
const DONE_OUT = 'spent|debited|deducted|withdrawn|charged|paid|sent|transferred|a spend of|used (?:for|at)|using your|just been used|successfully processed|dr(?=\\.? )';
const MAYBE_OUT = 'purchase|standing instruction of|charge of|successful[.!]?|debit(?= (?:by|of|for|from|amount))|transaction (?:of|amount|on)|txn (?:of|amount)|payment of|fee of|spend (?:of|at)';
const MONEY_IN = 'credited|credit (?:by|of|amount)|received credits?|received (?:a |your |the )?payment|payment received|repayment|received from|receipt of|deposited|salary|cr(?=\\.? )';
const MONEY_BACK = '(?<! at )(?:reversed|reversal|refund(?:ed)?)';   // "at REFUND CAFE" is a shop
const words = list => new RegExp(`\\b(?:${list})(?![a-z])`, 'gi');
const OUT = words(DONE_OUT + '|' + MAYBE_OUT), IN = words(MONEY_IN), BACK = words(MONEY_BACK);
const MOVED = words(`${DONE_OUT}|${MONEY_IN}|${MONEY_BACK}`);
// Says it is finished in some other way. The last ones are for emails laid out as a list: "Amount: ... Merchant: ...".
const FINISHED = words('successful(?:ly)?|done|completed|made|approved|processed|executed|received|receipt|debit|used|merchant(?: name)?|at ?:|transaction (?:amount|details|date)');

// An amount right after one of these is not the payment: "Avl Bal Rs 900", "limit is INR 5,000", "save Rs 300".
const OTHER_BEFORE = /(?:\b|avl|total)(?:bal(?:ance)?|limit|lmt|due|outstanding|minimum|min|worth|up ?to|above|below|less than|exceed(?:s|ing)?|max(?:imum)?(?: discount)?|save|joining fee|charges|points|cover|starting|just|only|win|get|earn|reward|voucher)\W*(?:(?:available|remaining|is|was|of|on your card is|amount|a\/c|now|@)\W*){0,3}$/i;
const OTHER_AFTER = /^ ?(?:or (?:less|more|above)|off\b|and above|left\b|remaining|available)/i;

// 6 points for a money word right next to the amount, 1 point less for every 40 letters between them.
function closeness(re, text, at, before, after) {
  const from = Math.max(0, at - before);
  let best = 0;
  for (const m of text.slice(from, at + after).matchAll(re)) best = Math.max(best, 6 - Math.abs(from + m.index - at) / 40);
  return best;
}
function amounts(text, subject, parts) {
  const list = [];
  // Words in advice and adverts must not give points to anything, so they are blanked out (same length: places stay right).
  const facts = parts.map(s => GENERAL.test(s.text) ? ' '.repeat(s.text.length) : s.text).join('');
  for (const m of text.matchAll(MONEY)) {
    const at = m.index, end = at + m[0].length, digits = m[2] || m[3], code = (m[1] || m[4]).toUpperCase();
    const paise = Math.round(parseFloat(digits.replaceAll(',', '')) * 100);
    if (!(paise > 0) || /^0\d/.test(digits)) continue;          // "RS001234567" is a voucher number
    const before = text.slice(Math.max(0, at - 48), at), after = text.slice(end, end + 40);
    let out = closeness(OUT, facts, at, 200, 90), into = closeness(IN, facts, at, 90, 90), back = closeness(BACK, facts, at, 130, 70);
    // "We have received payment of X" and "payment of X received": the word payment would look like money out.
    if (/^ ?towards your [^.]{0,40}card\b/i.test(after + text.slice(end + 40, end + 60)) && /\breceived|thank you for/i.test(text.slice(Math.max(0, at - 60), end + 120)) && !/\bdebited\b/i.test(text.slice(Math.max(0, at - 60), end + 120))) { out = 0; into = 6; }
    if ((/\breceived[^.]{0,25}$/i.test(before) && !/\bfrom\b/i.test(after)) || /^ ?(?:has been |was |is )?received\b/i.test(after)) { out = 0; into = 6; }
    let points = Math.max(out, into, back);
    if (/(?:amount|transaction of|payment of) ?:? ?$/i.test(before)) points += 2;
    if (new RegExp(`(?<![\\d,.])${digits.replaceAll('.', '\\.')}(?![\\d,]|\\.\\d)`).test(subject)) points += 2;   // also in the subject
    if (OTHER_BEFORE.test(before) || OTHER_AFTER.test(after)) points -= 9;
    if (/\bcashback\W*(?:of|is)?\W*$/i.test(before) || /^ ?cashback/i.test(after)) points -= 5;
    list.push({ at, end, paise, cur: new RegExp(`^(?:${RUPEE}|rupees)$`, 'i').test(code) ? 'INR' : SYMBOLS[code] || code, points, out, into, back });
  }
  return list.sort((a, b) => b.points - a.points);
}

// ---------- 4. Is it finished? ----------
const NOT_YET = /\b(?:declined|failed|unsuccessful|could not be|not (?:been )?(?:processed|completed)|will be (?:auto-?)?(?:debited|processed|charged|deducted|discontinued)|(?:is|payment) due|due (?:on|date|by|amount)|upcoming|scheduled|one.?time.?password|otp|authori[sz]e|request(?:ed)? to|overdue|last statement|statement|reminder|pre-?debit|insufficient|or less|discontinu\w+|blocked|did not go through|set ?up)\b/i;
// The first sentence that says so about this payment, if any. General advice doesn't count.
const blocked = (list, subject) => [{ text: subject }, ...list].find(s => NOT_YET.test(s.text) && !GENERAL.test(s.text))?.text.match(NOT_YET)[0].toLowerCase();

// ---------- 5. What kind ----------
const CARD_BILL = /credit card (?:bill|payment)|card bill|bill ?desk.*card|^cred(?: club)?$/i;
function kindOf(top, onCard) {
  if (top.back && top.back >= Math.max(top.out, top.into) - 3) return 'refund';
  if (top.into > top.out) return onCard ? 'card bill' : 'in';    // paying a card's bill is not spending: its payments were counted already
  return 'out';
}

// ---------- 6. The details ----------
// Picks what is nearest to the amount. Something in the amount's own sentence beats anything outside it.
const nearest = (list, top, own) => list.map(x => ({ ...x, far: Math.abs(x.at - top.at) + (x.at >= own.at && x.at < own.end ? 0 : 200) })).sort((a, b) => a.far - b.far)[0];

// "Card ending 1234", "A/c no. XX1234", "account 1234 XXXX XXXX 5678". Between the word and the digits there may be
// no other number, no amount and no phone call. Eight plain digits are a phone number, not a card.
const SOURCE = /(credit card|debit card|card|a\/c(?![a-wyz])|acc?t?\b|account\b|wallet\b)((?:(?!₹|\bRs\b|INR|\bcall\b|\bsms\b)[^.?!\d]|\bno\.|\.{2,}){0,32}?)((?:[X*\d]{4}[ -]){2,3}\d{4}|[X*]+\d{3,}|\d{3,6}(?!\d)|\d{9,18})(?![\d:\/])/gi;
function source(text, top, own) {
  const s = nearest([...text.matchAll(SOURCE)].map(m => ({ at: m.index, kind: /card/i.test(m[1]) ? 'card' : 'account', last: m[3].replace(/\D/g, '').slice(-4) })), top, own);
  return s && s.far < 460 ? s : null;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const two = n => String(n).padStart(2, '0');
const india = ms => new Date(ms + 5.5 * 36e5);                   // banks write Indian time
// The payment's date, if the email gives one. A date after the email arrived can't be the payment's. Up to 45 days
// before is believed in the amount's own sentence, elsewhere only 5: it may be a statement or an offer.
function dayOf(text, top, own, got) {
  const today = india(got), list = [];
  const add = (m, y, month, d) => {
    y = y ? (+y < 100 ? 2000 + +y : +y) : today.getUTCFullYear();
    const age = (today - Date.UTC(y, month - 1, d)) / 864e5, inside = m.index >= own.at && m.index < own.end;
    if (month >= 1 && month <= 12 && d >= 1 && d <= 31 && age > 0 && age < (inside ? 46 : 6)) list.push({ at: m.index, day: `${y}-${two(month)}-${two(d)}` });
  };
  const month = name => MONTHS.indexOf(name.toLowerCase()) + 1;
  for (const m of text.matchAll(/\b(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{4}|\d\d)\b/g)) add(m, m[3], +m[2], +m[1]);                         // 30/08/26
  for (const m of text.matchAll(/\b(\d{4})-(\d\d)-(\d\d)\b/g)) add(m, m[1], +m[2], +m[3]);                                               // 2026-08-30
  for (const m of text.matchAll(/\b(\d{1,2})(?:st|nd|rd|th)?[- ,\/]*([A-Z]{3})[a-z]*(?:[- ,'\/]*(\d{4}|\d\d)\b(?!:)|\b)/gi)) add(m, m[3], month(m[2]), +m[1]);   // 30 Aug 2026, 30Aug26, 30 Aug
  for (const m of text.matchAll(/\b([A-Z]{3})[a-z]* (\d{1,2}),? ?(\d{4})\b/gi)) add(m, m[3], month(m[1]), +m[2]);                        // Aug 30, 2026
  return nearest(list, top, own)?.day || null;
}
function timeOf(text, top, own) {
  const t = nearest([...text.matchAll(/(?<![\d:])(\d{1,2}):(\d\d)(?::(\d\d))? ?([AP]M)?(?![\d:])/gi)].filter(m => +m[1] < 24 && +m[2] < 60).map(m => ({ at: m.index, m })), top, own);
  if (!t || t.far > 420) return null;
  let h = +t.m[1];
  if (/pm/i.test(t.m[4]) && h < 12) h += 12;
  if (/am/i.test(t.m[4]) && h === 12) h = 0;
  return { time: `${two(h)}:${t.m[2]}:${t.m[3] || '00'}`, exact: !!t.m[3] };
}

// Some banks pack it all together: "UPI/P2M/624288990011/SHOP" or "VS/624288990011/18:30:00/SHOP/CITY".
const PACKED = /\b[A-Z]{2,5}(?:\/[A-Z\d]{2,4})?\/(\d{9,})(?:\/\d\d:\d\d:\d\d)?(?:\/([^\/]*?[A-Za-z]{2}[^\/]*?)(?=\/|\.? (?:Avail|Avl|Not|If|Bal)|\.?$))?/;
// Where a shop's name stops.
const STOP = new RegExp([
  ' (?:on|dated|at) (?=\\d|[A-Z][a-z]{2} \\d)', ' on (?:card|your)\\b', ' by (?:UPI|IMPS|NEFT|RTGS|card)\\b', ' (?:for|of) (?:₹|Rs|INR)', ' from (?:your|a\\/c|account)\\b', ' against (?:your|E-?mandate|mandate)\\b',
  '(?<=[a-z\\d)]|[A-Z]{2})(?<!\\b(?:Dr|Mr|Ms|Mrs|St))[.;](?= |$)', ' - ', '[(]',
  ' (?:Date|Time|UPI|Ref|Refno|Reference|UTR|RRN|UMRN|Info|Available|Avl|Your|Not you|Need help|If you|If not|SiHub|Txn|Trxn|with|via|using|through|successful|has been|has a|is|was|for payment|Axis Bank|To|Auth|Location|City)\\b',
].join('|').replace('a\\/c', '[Aa]\\/[Cc]'));
const NOT_A_SHOP = /^(?:your?|the|our|a|an|any|merchant|this|bank|us|report|support|customer care|using|mode|banking|UPI|IMPS|NEFT|NACH mandate)\b|^(?:₹|rs[.:]?|inr) ?\d/i;
function shopOf(text, top, kind) {
  const packed = text.slice(top.at).match(PACKED);
  if (packed?.[2]) return packed[2].trim();
  const list = [];
  const add = (m, points, label) => {
    const from = m.index + m[0].length, rest = text.slice(from, from + 90), stop = rest.search(STOP);
    const name = rest.slice(0, stop < 0 ? 40 : stop).replace(/^[\s:.,-]+|[\s:.,-]+$/g, '');
    const the = /^THE [A-Z]{2}/.test(name) || (label && /^The [A-Z]/.test(name));   // "The Made Cafe" is a shop, "the bank" isn't
    if (!/[A-Za-z]{2}/.test(name) || (!the && NOT_A_SHOP.test(name))) return;
    if (label && !/[:.-]/.test(m[0]) && /^[a-z][^@]*$/.test(name)) return;   // "at merchant has been debited": a sentence, not a label
    if (!label && /^(?:[a-z]+ |\d|more\b)/.test(name)) return;    // "to inform you that", "at 11:20": ordinary words, not a name
    list.push({ name, points: points - Math.abs(from - top.at) / 60 });
  };
  for (const m of text.matchAll(/(?<!available )\b(?:merchant(?: name)?|payee|beneficiary|paid to|info|on account of|at(?= ?:)|to(?= ?:))\b ?[:.\-]? ?/gi)) add(m, 9, true);
  for (const m of text.matchAll(/\b(at|to|towards|by|in favou?r of|for) /g)) if (m.index > top.at - 90) add(m, { for: 3, by: 4 }[m[1]] || 6);
  for (const m of text.matchAll(/ on (?=[A-Z]{3})(?!\w{3} \d)/g)) if (m.index > top.at) add(m, 4);
  if (kind !== 'out') for (const m of text.matchAll(/\bfrom /g)) add(m, 6);
  return list.sort((a, b) => b.points - a.points).find(x => x.points > 0)?.name || null;
}
function refOf(text, top, own) {
  const packed = text.match(PACKED);
  if (packed) return packed[1];
  return nearest([...text.matchAll(/\b(?:ref(?:erence|no)?|utr|rrn|upi(?= ?:)|(?:trxn|txn|transaction)\.? ?(?:id|ref))\b(?:erence)?[. ]*(?:no|number|id)?[.:# ]*(?:is )?([A-Z]{0,6}\d[A-Z\d]{5,})\b/gi)].map(m => ({ at: m.index, ref: m[1] })), top, own)?.ref || null;
}

// ---------- All together ----------
const skip = why => ({ is: 'skip', why }), ask = (why, more) => ({ is: 'ask', why, ...more });

function read(mail) {
  if (!trusted(mail.from)) return skip('not from a bank');
  const text = plain(mail.text), subject = plain(mail.subject || ''), list = sentences(text);
  const [top, ...others] = amounts(text, subject, list);
  // An alert whose amount can't be found may be a payment in a form this reader doesn't know. Never drop it silently.
  if (!top) return /\b(?:transaction alert|debit(?:ed)?(?! card|\/)|credit(?:ed)?(?! card| limit)|spent|txn)\b/i.test(subject) && !NOT_YET.test(subject) ? ask('an alert without an amount') : skip('no amount');
  const own = list.find(s => top.at >= s.at && top.at < s.end), src = source(text, top, own), value = { cur: top.cur, paise: top.paise };

  // "will be debited" holds the word debited, so those phrases go before looking for a finished one.
  const facts = list.filter(s => !GENERAL.test(s.text)).map(s => s.text.replace(/\bwill be \S+/gi, '')).join(' ');
  const moved = facts.search(MOVED) >= 0, done = moved || facts.search(FINISHED) >= 0;
  const no = blocked(list, subject);
  if (no) return moved && src && top.points >= 3 ? ask(`says both paid and "${no}"`, value) : skip(`says "${no}"`);
  if (top.points < 3) {
    // Not enough clues to count it. Ask if its sentence still sounds finished; "purchase" alone doesn't, adverts use it.
    const maybe = GENERAL.test(own.text) ? /\b(?:debited|credited|spent|withdrawn|charged|paid)\b/i : /\b(?:successful(?:ly)?|done|completed|made|processed|transaction|cashback)\b/i;
    return src && top.points > -3 && maybe.test(own.text) ? ask('unclear words', value) : skip('no payment words near an amount');
  }
  if (!done) return src ? ask('doesn\u2019t say it is finished', value) : skip('doesn\u2019t say it is finished, and no card or account');
  const rival = others.find(a => a.paise !== top.paise || a.cur !== top.cur);
  if (rival && top.points - rival.points < 2) return ask('two possible amounts', value);

  let kind = kindOf(top, src?.kind === 'card' || /credit card|card bill/i.test(own.text));
  // A fee given back, or cashback, lowers what is owed like a refund does. It isn't the owner paying the bill.
  const gift = kind === 'card bill' && own.text.match(/\b(?:(?!an? |the )[a-z]+ ){0,2}waiver\b|\bcashback\b/i)?.[0];
  if (gift) kind = 'refund';
  const shop = gift || shopOf(text, top, kind);
  if (kind === 'out' && CARD_BILL.test(shop || '')) kind = 'card bill';
  if (!src && kind !== 'card bill') return ask('no card or account', value);
  const when = timeOf(text, top, own);
  return {
    is: 'payment', kind, ...value, bank: bankOf(mail.from, text), src: src?.kind || 'card', last: src?.last || null,
    day: dayOf(text, top, own, mail.got) || india(mail.got).toISOString().slice(0, 10), time: when?.time || null, exact: !!when?.exact,
    shop: kind === 'card bill' ? null : shop, ref: refOf(text, top, own),
  };
}

// A bank can send two emails about one payment, from two of its addresses. Same card, amount, kind and day, but a
// different sender: one payment, if the shop's name fits. Two emails from one address are two payments: two ₹20 teas
// on one day are both real.
const start = shop => (shop || '').toLowerCase().replace(/[^a-z\d]/g, '').slice(0, 5);
const same = (a, b) => ['from', 'paise', 'cur', 'day'].every(k => a[k] === b[k]) && !!a.sender && !!b.sender && a.sender !== b.sender && start(a.raw) === start(b.raw);
return { read, same, trusted, plain, sentences, bankOf };
})();
if (typeof module !== 'undefined') module.exports = Reader;
