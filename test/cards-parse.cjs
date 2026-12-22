// Tests of statement and SMS reading. The layouts are made up, modelled on common Indian bank formats.
const assert = require('node:assert/strict');
const P = require('../public/cards-parse.js');

// Each row: [text, x, text, x, ...]
const items = rows => rows.flatMap((r, i) => {
  const out = [];
  for (let k = 0; k < r.length; k += 2) out.push({ str: r[k], x: r[k + 1], y: 800 - i * 14, w: r[k].length * 5, size: 10, page: 1 });
  return out;
});
const spend = (date, text, amount) => ({ date, text, amount, kind: 'spend' });

// Labels in a header row, values below; Dr/Cr marks and a cashback column.
let s = P.statement(items([
  ['Axis Bank Credit Card Statement', 40], ['Card No: 435584******1234', 40],
  ['Total Payment Due', 40, 'Minimum Payment Due', 160, 'Statement Period', 290, 'Payment Due Date', 420],
  ['12,345.50 Dr', 45, '1,000.00 Dr', 165, '13/11/2026 - 12/12/2026', 280, '01/01/2027', 425],
  ['Credit Limit', 40, 'Available Credit Limit', 160], ['2,00,000.00', 40, '1,50,000.00', 160],
  ['20/11/2026', 40, 'SWIGGY,BANGALORE', 110, 'RESTAURANTS', 260, '450.00 Dr', 400, '4.50 Cr', 480],
  ['25/11/2026', 40, 'BBPS PAYMENT RECEIVED', 110, '9,000.00 Cr', 400],
  ['26/11/2026', 40, 'AMAZON REFUND', 110, '199.00 Cr', 400],
  ['If you miss the due date a fee of Rs. 500.00 applies', 40],
]));
assert.deepEqual({ ...s, txs: 0 }, { bank: 'Axis', last4: '1234', total: 1234550, min: 100000, due: '2027-01-01', date: '2026-12-12', limit: 20000000, txs: 0, empty: false });
assert.deepEqual(s.txs, [spend('2026-11-20', 'Swiggy,Bangalore Restaurants', 45000),
  { date: '2026-11-25', text: 'Bbps Payment Received', amount: 900000, kind: 'payment' }, { date: '2026-11-26', text: 'Amazon Refund', amount: 19900, kind: 'refund' }]);

// Times, reward points, a rupee sign read as "C", and "+" for credits.
s = P.statement(items([
  ['HDFC Bank Credit Card', 40], ['Statement Date : 05 Dec, 2026', 40], ['TOTAL AMOUNT DUE', 40, 'MINIMUM DUE', 200, 'DUE DATE', 330],
  ['C5,000.00', 40, 'C250.00', 200, '25 Dec, 2026', 330],
  ['01/12/2026| 14:32', 40, 'ZEPTO MARKETPLACE', 150, '+ 12', 300, 'C 640.00', 400],
  ['02/12/2026| 09:00', 40, 'CREDIT CARD PAYMENT', 150, '+ C 3,000.00', 400],
  ['25/12/2026', 40, '5,000.00', 200],
]));
assert.deepEqual([s.total, s.min, s.due, s.date], [500000, 25000, '2026-12-25', '2026-12-05']);
assert.deepEqual(s.txs, [spend('2026-12-01', 'Zepto Marketplace', 64000), { date: '2026-12-02', text: 'Credit Card Payment', amount: 300000, kind: 'payment' }]);

// Reference numbers, single-letter marks, foreign currency, and a total in credit.
s = P.statement(items([
  ['SBI Card', 40, 'XXXX XXXX XXXX XX56', 200], ['Statement Date', 40, '10 Jan 2027', 200], ['Total Amount Due', 40, '120.00 CR', 200], ['Payment Due Date', 40, '30 Jan 2027', 200],
  ['28 Dec 26', 40, 'OPENAI USD 20.00', 120, '1,780.00 D', 400], ['02 Jan 27', 40, '12345678901 UBER INDIA', 120, '15', 330, '250.00', 400], ['03 Jan 27', 40, 'PAYMENT THANK YOU', 120, '2,150.00 C', 400],
]));
assert.deepEqual([s.bank, s.last4, s.total, s.due], ['SBI Card', '56', -12000, '2027-01-30']);
assert.deepEqual(s.txs.map(t => [t.date, t.amount, t.kind]), [['2026-12-28', 178000, 'spend'], ['2027-01-02', 25000, 'spend'], ['2027-01-03', 215000, 'payment']]);
assert.equal(s.txs[1].text, 'Uber India');

// No year on the transactions; CR printed on the next line.
s = P.statement(items([['American Express', 40], ['Statement Date', 40, 'January 5, 2027', 200], ['December 20', 40, 'TAJ HOTELS', 120, '8,000.00', 400], ['January 2', 40, 'PAYMENT RECEIVED', 120, '100.00', 400], ['CR', 430]]));
assert.deepEqual(s.txs.map(t => [t.date, t.kind]), [['2026-12-20', 'spend'], ['2027-01-02', 'payment']]);

const m = P.sms(`Spent Rs.500
On HDFC Bank Card 1234
At SWIGGY
On 2026-12-12:14:22:10
Not You? Call 18002586161

INR 1,234.50 spent using ICICI Bank Card XX5678 on 11-Dec-26 on AMAZON PAY. Avl Limit: INR 90,000.00. If not you, call 1800
Rs.99.00 spent on your SBI Credit Card ending 4321 at NETFLIX.COM on 10/12/26. Not you? Call
Spent INR 700 Axis Bank Card no. XX1111 09-12-26 10:20:30 IST UBER Avl Limit: INR 100000
Payment of Rs 5,000.00 has been received on your ICICI Bank Credit Card XX5678 on 08-DEC-26.
Rs 900 spent on Card XX1234 at XYZ was declined
Rs 100 debited from a/c 9999 for UPI`, '2026-12-22');
assert.deepEqual(m.map(t => [t.date, t.text, t.amount, t.kind, t.last4]), [
  ['2026-12-12', 'Swiggy', 50000, 'spend', '1234'], ['2026-12-11', 'Amazon Pay', 123450, 'spend', '5678'], ['2026-12-10', 'Netflix.Com', 9900, 'spend', '4321'],
  ['2026-12-09', 'Uber', 70000, 'spend', '1111'], ['2026-12-08', 'Payment received', 500000, 'payment', '5678']]);

// Already saved: one saved purchase explains only one of two equal ones; an SMS matches a later posting date.
const tx = (id, date, amount, kind = 'spend', bill) => ({ id, cardId: 'a', date, amount, kind, bill });
assert.deepEqual(P.matchSaved([tx(0, '2026-12-03', 100), tx(0, '2026-12-03', 100), tx(0, '2026-12-05', 200)], [tx('p', '2026-12-03', 100), tx('q', '2026-12-04', 200)]).map(t => t.same), ['p', undefined, 'q']);

// Balance: what is printed on the statement isn't counted again; a same-day payment that isn't printed on it is.
const bills = [{ id: 'old', cardId: 'a', date: '2026-11-10', total: 9, min: 1 }, { id: 'b', cardId: 'a', date: '2026-12-10', total: 1000, min: 100 }];
const b = P.balance({ id: 'a' }, bills, [tx(1, '2026-12-01', 1000, 'spend', 'b'), tx(2, '2026-12-10', 50, 'spend', 'b'), tx(3, '2026-12-10', 400, 'payment'), tx(4, '2026-12-15', 300), tx(5, '2026-12-16', 20, 'refund')]);
assert.deepEqual({ ...b, bill: b.bill.id }, { bill: 'b', paid: 400, unbilled: 280, owed: 880, left: 600, minLeft: 0 });
assert.deepEqual(['SWIGGY INSTAMART', 'Swiggy', 'Uber', 'Xyz'].map(P.categorise), ['Groceries', 'Food', 'Travel', 'Other']);
console.log('Card statement reading: all checks passed');
