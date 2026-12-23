'use strict';
// Reads any bank's email by the words around each number, not by the bank or the layout.
const OK_FROM = /(?:[@.]bank\.in|[@.]fin\.in|\.bank\.in|\.fin\.in|[@.]sbicard\.com|[@.]federalbank\.co\.in)$/i;
const MON = ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'], two = n => String(n).padStart(2, '0');
const clean = t => t.replace(/<https?:[^>]*>|https?:\/\/\S+/g, ' ').replace(/[*|]/g, ' ').replace(/[\s\u00a0\u200b-\u200f\ufeff\u034f]+/g, ' ').trim();
const CUR = '₹|Rs\\.?|INR|USD|EUR|GBP|THB|AED|SGD|JPY|MYR|IDR|VND|LKR|AUD|CAD|CHF|HKD|NPR';
const MONEY = new RegExp(`(?<![A-Za-z])(${CUR}) ?([\\d,]*\\d(?:\\.\\d{1,2})?)(?![\\d,]*\\d|%| ?(?:lakh|lac|crore|cr\\b))|(?<![\\d.,/-])(\\d[\\d,]*(?:\\.\\d{1,2})?) ?(INR|rupees)\\b`, 'gi');
// What the words near an amount say about it.
const OUT = /\b(?:spent|debited|debit(?=\s+(?:by|of|for|from|amount))|dr\b(?=\.? )|withdrawn|charged|paid|purchase|a spend of|spend (?:of|at)|just been used|used (?:for|at)|using your|fee of|transaction (?:of|amount|on)|txn (?:of|amount)|payment of|payment was|sent|transferred|successfully processed)\b/gi;
const IN = /\b(?:credited|credit (?:by|of|amount)|has a credit|received credits?|received (?:a |your |the )?payment|payment received|repayment|received from|deposited|salary)\b/gi;
const BACK = /\b(?:reversed|reversal|refund(?:ed)?|cashback of)\b/gi;
const REST = /(?:bal(?:ance)?|limit|due|outstanding|minimum|worth|up ?to|above|below|less than|exceed(?:s|ing)?|max(?:imum)?\.?(?: discount)?|save|off|joining fee|charges|points|cover|starting|just|only|win|get|earn|reward|voucher)\W*(?:(?:available|remaining|is|was|of|on your card is|amount|a\/c|now|@)\W*){0,3}$/i;
const NOT_DONE = /\b(?:declined|failed|unsuccessful|could not be|not (?:been )?(?:processed|completed)|will be (?:debited|processed|charged|deducted|discontinued)|is due|due (?:on|date|by)|due amount|upcoming|scheduled|one.?time.?password|\botp\b(?! to anyone)|to authori[sz]e|request(?:ed)? to|overdue|last statement|statement for|reminder|convert your|or less|pre-debit|insufficient)\b/i;
const near = (re, text, at, back, on) => { let best = 0; re.lastIndex = 0; const from = Math.max(0, at - back), part = text.slice(from, at + on); for (let m; (m = re.exec(part));) { const d = Math.abs(from + m.index - at); best = Math.max(best, 6 - d / 40); } return best; };

function day(text, at, got) {
  const g = new Date(got + 5.5 * 36e5), all = [];
  const add = (i, y, m, d) => { y = +y; if (y < 100) y += 2000; if (m < 1 || m > 12 || d < 1 || d > 31) return; const gap = (g - Date.UTC(y, m - 1, d)) / 864e5; if (gap > -1.1 && gap < 6) all.push({ i, day: `${y}-${two(m)}-${two(d)}`, gap, dist: Math.abs(i - at) }); };
  for (const m of text.matchAll(/\b(\d{1,2})[-\/. ](\d{1,2})[-\/. ](\d{4}|\d\d)\b/g)) add(m.index, m[3], +m[2], +m[1]);
  for (const m of text.matchAll(/\b(\d{4})-(\d\d)-(\d\d)\b/g)) add(m.index, m[1], +m[2], +m[3]);
  for (const m of text.matchAll(/\b(\d{1,2})(?:st|nd|rd|th)?[- ,\/]*([A-Za-z]{3})[a-z]*[- ,'\/]*(\d{4}|\d\d)\b/g)) add(m.index, m[3], MON.indexOf(m[2].toLowerCase()) + 1, +m[1]);
  for (const m of text.matchAll(/\b([A-Za-z]{3})[a-z]* (\d{1,2}),? ?(\d{4})\b/g)) add(m.index, m[3], MON.indexOf(m[1].toLowerCase()) + 1, +m[2]);
  return all.sort((a, b) => a.dist - b.dist)[0] || null;
}
function clock(text, at) {
  const m = [...text.matchAll(/\b(\d{1,2}):(\d\d)(?::(\d\d))? ?([AP]M)?\b/gi)].filter(m => Math.abs(m.index - at) < 220).sort((a, b) => Math.abs(a.index - at) - Math.abs(b.index - at))[0];
  if (!m) return null; let h = +m[1] % 24; if (/pm/i.test(m[4]) && h < 12) h += 12; if (/am/i.test(m[4]) && h === 12) h = 0; return `${two(h)}:${m[2]}:${m[3] || '00'}`;
}
function source(text, at) {
  const all = [...text.matchAll(/\b(credit card|debit card|card|a\/c(?=x|\b)|acct?\b|account\b|wallet\b|onecard\b)((?:(?!₹|\bRs\b|INR)[^.\d]|\b[Nn]o\.){0,32}?)((?:[Xx*\d]{4}[ -]){2,3}\d{4}|[Xx*]*\d{3,})(?![\d:\/])/gi)].map(m => ({ d: Math.abs(m.index - at), kind: /card/i.test(m[1]) ? 'card' : 'account', last: m[3].replace(/\D/g, '').slice(-4) }));
  return all.sort((a, b) => a.d - b.d).find(s => s.d < 260) || null;
}
const END = / (?:by (?:UPI|IMPS|NEFT|RTGS|card)|on (?:card|your)|Reference|RRN)\b| (?:on|dated|at) (?=\d|[A-Z][a-z]{2} \d)|(?<=[a-z\d)]|[A-Z]{2})[.;](?= |$)| (?:Date|Time|Ref|UTR|RRN|UMRN|Info|Available|Avl|Your|Not you|Need help|If (?:you|not)|SiHub|Txn|Trxn|with|via|using|through|from (?:your|[Aa]\/[Cc]|account)|successful|[Rr]efno|has been|has a|is|was|Axis Bank|To |Auth|Location|City)\b| - |[|(]/;
function shop(text, at, end, out) {
  const path = text.slice(at).match(/\b[A-Z]{2,5}(?:\/[A-Z\d]{2,4})?\/\d{9,}\/(?:\d\d:\d\d:\d\d\/)?([^\/]*?[A-Za-z]{2}[^\/]*?)(?=\/|\.? (?:Avail|Avl|Not|If|Bal)|\.?$)/); if (path) return path[1].trim();
  const all = [], add = (m, pts) => { const from = m.index + m[0].length, raw = text.slice(from, from + 90), cut = raw.search(END), s = (cut < 0 ? raw.slice(0, 40) : raw.slice(0, cut)).replace(/^[\s:.,-]+|[\s:.,-]+$/g, ''); if (/[A-Za-z]{2}/.test(s) && !/^more\b/.test(s) && !/^(?:your?|the|our|a|an|any|merchant|this|bank|us|report|support|customer care|using|mode|banking|UPI|IMPS|NEFT|NACH mandate)\b|^(?:₹|rs\.?|inr) ?\d/i.test(s) && !(pts < 9 && /^(?:[a-z]+ |\d)/.test(s))) all.push({ s, pts: pts - Math.abs(from - at) / 60 }); };
  for (const m of text.matchAll(/(?<!available )\b(?:merchant(?: name)?|payee|beneficiary|paid to|info|merchant details|on account of|at(?= ?:)|to(?= ?:))\b ?[:.\-]? ?/gi)) add(m, 9);
  for (const m of text.matchAll(/\b(?:at|to|towards|by|in favou?r of|for) /g)) if (m.index > at - 90) add(m, m[0] === 'for ' ? 3 : m[0] === 'by ' ? 4 : 6);
  if (!out) for (const m of text.matchAll(/\bfrom /g)) add(m, 6);
  for (const m of text.matchAll(/ on (?=[A-Z]{3})(?!\w{3} \d)/g)) if (m.index > at) add(m, 4);
  return all.sort((a, b) => b.pts - a.pts).find(x => x.pts > 0)?.s || null;
}
function refOf(text, at) {
  const slash = text.match(/\b[A-Z]{2,5}(?:\/[A-Z\d]{2,4})?\/(\d{9,})\//); if (slash) return slash[1];
  const m = [...text.matchAll(/\b(?:ref(?:erence|no)?|utr|rrn|umrn|upi(?= ?:)|(?:trxn|txn|transaction)\.? ?(?:id|ref))\b(?:erence)?[. ]*(?:no|number|id)?[.:# ]*(?:is )?([A-Z]{0,6}\d[A-Z\d]{5,})\b/gi)].sort((a, b) => Math.abs(a.index - at) - Math.abs(b.index - at))[0];
  return m ? m[1] : null;
}
// Returns null (not a payment), { unsure: why }, or the payment.
function read(mail) {
  const from = mail.from.toLowerCase(); if (!OK_FROM.test(from)) return null;
  const text = clean(mail.text), subject = clean(mail.subject || '');
  if (/\botp\b|one.?time.?password|declin|failed|\bdue\b|overdue|statement|reminder|pre-?debit|upcoming|offer/i.test(subject)) return null;
  const all = [...text.matchAll(MONEY)].map(m => {
    const at = m.index, value = Math.round(parseFloat((m[2] || m[3]).replaceAll(',', '')) * 100), before = text.slice(Math.max(0, at - 48), at), after = text.slice(at + m[0].length, at + m[0].length + 40);
    const out = near(OUT, text, at, 200, 90), inn = near(IN, text, at, 90, 90), back = near(BACK, text, at, 130, 70);
    let pts = Math.max(out, inn, back); if (REST.test(before)) pts -= 9; if (/^ ?(?:or (?:less|more|above)|off|cashback|and above|left\b|remaining|available|\*)/i.test(after)) pts -= 9; if (/(?:amount|transaction of|payment of) ?:? ?$/i.test(before)) pts += 2;
    if (new RegExp('(?:₹|Rs\\.?|INR) ?' + (m[2] || m[3]).replace('.', '\\.') + '(?!\\d)', 'i').test(subject)) pts += 2;
    if (/received[^.]{0,25}$/i.test(before) && !/from\b/i.test(after) || /^ ?(?:has been |was |is )?received\b/i.test(after)) return { at, end: at + m[0].length, value, cur: 'INR', pts, out: 0, inn: 6, back: 0 };
    return { at, end: at + m[0].length, value, cur: /^(?:₹|rs\.?|inr|rupees)$/i.test(m[1] || m[4]) ? 'INR' : (m[1] || m[4]).toUpperCase(), pts, out, inn, back };
  }).filter((a, i, l) => a.value > 0 && !/^(?:₹|rs\.?|inr) ?0\d/i.test(text.slice(a.at, a.end))).sort((a, b) => b.pts - a.pts);
  const top = all[0]; if (!top) return null;
  // Too few clues to be sure, but it has a card or account and says something was done: ask, never drop it silently.
  if (top.pts < 3) return top.pts > -3 && source(text, top.at) && /\b(?:successful(?:ly)?|done|completed|made|approved|processed|transaction)\b/i.test(text) && !NOT_DONE.test(text) ? { unsure: 'unclear words', value: top.value } : null;
  const around = text.slice(Math.max(0, top.at - 170), top.end + 170);
  if (NOT_DONE.test(around.replace(/available [^.]*?outstanding|amount due:? ?\S+ [\d,.]+|never share.*|do not share.*/gi, ''))) return null;
  const rival = all.find(a => a.value !== top.value); if (rival && top.pts - rival.pts < 2) return { unsure: 'two amounts' };
  const src = source(text, top.at), d = day(text, top.at, mail.got);
  const kind = top.back > 0 && top.back >= Math.max(top.out, top.inn) - 3 ? 'refund' : top.inn > top.out ? (src?.kind === 'card' || /credit card/i.test(around) ? 'card bill paid' : 'in') : 'out';
  if (!src && kind !== 'card bill paid') return { unsure: 'no card or account', value: top.value };
  return { kind, cur: top.cur, paise: top.value, src: src?.kind || 'card', last: src?.last || null, day: d?.day || new Date(mail.got + 5.5 * 36e5).toISOString().slice(0, 10), time: clock(text, top.at), shop: kind === 'card bill paid' ? null : shop(text, top.at, top.end, kind === 'out'), ref: refOf(text, top.at) };
}
// A bank can send two emails about one payment, in different words. Same bank, card, amount and day, but from
// different senders or in a different wording: one payment. Two alerts of the same wording are two payments.
function same(a, b) {
  const bank = m => m.from.toLowerCase().split('@')[1].split('.').slice(-3).join('.');
  return bank(a.mail) === bank(b.mail) && a.last === b.last && a.paise === b.paise && a.cur === b.cur && a.kind === b.kind && a.day === b.day && a.mail.from !== b.mail.from;
}
module.exports = { read, same, clean, OK_FROM };
