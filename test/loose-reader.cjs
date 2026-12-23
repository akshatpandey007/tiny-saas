// The loose reader, on made-up emails from many banks. It isn't in the app yet.
// Each: sender, subject, text, and what it should read (or null: not a finished payment).
const { read, same } = require('./loose-reader.js'), assert = require('assert');
const got = Date.parse('2026-08-30T10:00:00Z');
const T = [
  // First set
['alerts@kotak.bank.in','Transaction alert','Dear Customer, Rs.450.00 has been sent from your Kotak Bank A/c XX1122 to swiggy@icici on 30-08-26. UPI Ref 624212345678. Not you? Call 18002740110',['out',450,'1122','swiggy@icici','624212345678']],
['noreply@idfcfirst.bank.in','Debit Alert','Your A/C XXXXXXX3344 has been debited by INR 5,000.00 on 30/08/2026 14:22 towards RENT PAYMENT. New balance is INR 72,345.10. Team IDFC FIRST Bank',['out',5000,'3344','RENT PAYMENT',null]],
['alerts@yes.bank.in','Card alert','INR 1,299.50 spent on your YES BANK Card ending with 5566 at DECATHLON SPORTS on 30-08-2026 at 06:12:11 pm. Avl Lmt INR 88,700.50.',['out',1299.5,'5566','DECATHLON SPORTS',null]],
['alerts@bankofbaroda.bank.in','BOB alert','Rs.2000.00 Dr. from A/C XXXXXX7788 and Cr. to grocer@ybl. Ref:624298765432. AvlBal:Rs15230.55(2026:08:30 09:10:11)',['out',2000,'7788','grocer@ybl','624298765432']],
['alerts@pnb.bank.in','PNB','Your account XX9900 is credited with Rs 45,000.00 on 30-08-2026 by NEFT from ACME TECH PVT LTD. Avl Bal Rs 61,200.00',['in',45000,'9900','ACME TECH PVT LTD',null]],
['alerts@indusind.bank.in','Transaction','The transaction on your IndusInd Bank Credit Card ending 1212 for INR 799.00 on 30-08-2026 05:15:00 pm at NETFLIX COM is Approved. Available Limit: INR 1,50,000.00.',['out',799,'1212','NETFLIX COM',null]],
['alerts@federal.bank.in','Fed','Dear Customer, Rs 120.00 debited from your A/c XX4545 on 30Aug2026 via UPI to METRO RAIL. Txn ID 624211112222. Bal Rs 900.10',['out',120,'4545','METRO RAIL','624211112222']],
['alerts@rbl.bank.in','RBL','A purchase of Rs 3,499 was made with your RBL Bank Credit Card 7878 at CROMA on Aug 30, 2026.',['out',3499,'7878','CROMA',null]],
['alerts@au.bank.in','Refund','A refund of INR 640.00 from MYNTRA has been credited to your AU Credit Card ending 3131 on 30/08/2026.',['refund',640,'3131','MYNTRA',null]],
['alerts@canara.bank.in','ATM','Cash of Rs.10,000 withdrawn from ATM at MG ROAD BLR using Debit Card XX2323 on 30/08/26. Available balance Rs.42,000.',['out',10000,'2323','MG ROAD BLR',null]],
['alerts@bajajfinserv.fin.in','Paid','Payment successful. Amount paid: ₹2,150.00. Paid to: Reliance Digital. Card number: XXXX 9191. Transaction ID: BFL240830991. Date: 30 Aug 2026',['out',2150,'9191','Reliance Digital','BFL240830991']],
['alerts@union.bank.in','Table','Transaction details | Account | XXXX6767 | Debit amount | INR 845.00 | Balance | INR 10,200.00 | Transaction date | 30-08-2026 | Merchant | KFC INDIA | Reference no | 98765432101 |',['out',845,'6767','KFC INDIA','98765432101']],
['alerts@kotak.bank.in','Bill','Your Kotak Credit Card XX1010 statement is ready. Total amount due Rs 12,000.00. Minimum due Rs 600.00. Due date 15-09-2026.',null],
['alerts@kotak.bank.in','Alert','Transaction of Rs 899.00 on Kotak Debit Card XX6655 at ZOMATO was declined due to insufficient balance.',null],
['alerts@yes.bank.in','Code','123456 is the OTP for transaction of INR 5,999.00 at FLIPKART on your YES BANK Card XX5566. Do not share it.',null],
['alerts@rbl.bank.in','Special','Spend Rs 5,000 on your RBL Card 7878 and get Rs 500 cashback till 30 Aug 2026.',null],
['alerts@pnb.bank.in','Mandate','Rs 1,499.00 will be debited from your account XX9900 on 02-09-2026 towards NETFLIX.',null],
['alerts@federal.bank.in','Low','Balance in your account XX4545 is Rs 90.10, below the minimum balance of Rs 5,000.',null],
['alerts@idfcfirst.bank.in','Thanks','We have received your payment of INR 9,000.00 towards your IDFC FIRST Bank Credit Card ending 3344 on 30/08/2026.',['card bill paid',9000,'3344',null,null]],
['alerts@pnb.co.fake.com','Alert','Rs 50,000 debited from A/c XX9900 to XYZ on 30-08-2026',null],
  // Second set
['alerts@idbi.bank.in','A/c alert','IDBI Bank: Your a/c no. XXXXXX4411 has been debited for Rs 3,200.00 by UPI towards BIGBASKET on 30-Aug-26. RRN 624233445566. Bal Rs 8,001.20',['out',3200,'4411','BIGBASKET','624233445566']],
['no-reply@sc.bank.in','Card used','Thank you for using your Standard Chartered Credit Card ending 8080. Amount INR 4,560.75 at TAJ HOTELS MUMBAI on 30/08/26. Your available credit limit is INR 95,000.',['out',4560.75,'8080','TAJ HOTELS MUMBAI',null]],
['alerts@citi.bank.in','Spend alert','Rs. 210.00 was charged to your card ending 2020 at CHAAYOS on 30-AUG-26. Limit available: Rs. 40,000.00',['out',210,'2020','CHAAYOS',null]],
['alerts@equitas.bank.in','IMPS','INR 12,000.00 transferred from your account ending 6161 to RAVI KUMAR on 30/08/2026 through IMPS. Reference number 624255667788.',['out',12000,'6161','RAVI KUMAR','624255667788']],
['alerts@indian.bank.in','Credit','Rs 750.00 credited to A/c XX3434 on 30-08-26 from ANITA SHAH by UPI. UPI Ref No 624200001111. Total balance Rs 5,310.00',['in',750,'3434','ANITA SHAH','624200001111']],
['alerts@bandhan.bank.in','Salary','Salary of INR 88,000.00 has been deposited in your account XX5151 on 30-08-2026.',['in',88000,'5151',null,null]],
['alerts@slice.bank.in','Payment','You paid ₹349 to Spotify India using your slice card XX7070 on 30 Aug 2026, 09:12 AM.',['out',349,'7070','Spotify India',null]],
['alerts@dbs.bank.in','Alert','Dear Customer, your DBS account no. ********1313 is debited INR 999.00 on 30-08-2026 for ACT BROADBAND. Current balance: INR 23,111.00.',['out',999,'1313','ACT BROADBAND',null]],
['alerts@hdfcbank.bank.in','Update','Rs.65.00 is debited from your account ending 9292 to VPA q123456@ybl TEA STALL on 30-08-26. Your UPI transaction reference number is 624266778899.',['out',65,'9292','VPA q123456@ybl TEA STALL','624266778899']],
['alerts@kvb.bank.in','Alert','Purchase | Card no: 5123 XXXX XXXX 6464 | Amount: Rs 2,799.00 | At: LIFESTYLE STORES | Date: 30/08/2026 | Available limit: Rs 1,20,000',['out',2799,'6464','LIFESTYLE STORES',null]],
['alerts@tmb.bank.in','Reversal','Your transaction of Rs 510.00 at INDIAN OIL on card XX4747 has been reversed on 30-08-2026.',['refund',510,'4747','INDIAN OIL',null]],
['alerts@csb.bank.in','NACH','ACH debit of Rs 7,500.00 from A/c XX8585 on 30-08-2026 for HOME LOAN EMI. Avl Bal: Rs 31,000.',['out',7500,'8585','HOME LOAN EMI',null]],
['alerts@idbi.bank.in','Alert','Your request to transfer Rs 9,000 from A/c XX4411 could not be processed on 30-08-2026.',null],
['alerts@sc.bank.in','Hello','Your EMI of Rs 4,000 for card ending 8080 is due on 05-09-2026.',null],
['alerts@citi.bank.in','More for you','Get up to Rs 1,500 off when you use your card ending 2020 at CHAAYOS.',null],
['alerts@equitas.bank.in','Limit','Your UPI limit for account ending 6161 has been changed to Rs 50,000 on 30-08-2026.',null],
['alerts@indian.bank.in','FD','Your fixed deposit of Rs 1,00,000 at 7.1% will mature on 10-09-2026.',null],
['alerts@slice.bank.in','Collect','RAVI has requested to collect Rs 400 from your account XX7070. Approve in the app.',null],
['alerts@dbs.bank.in','Bill payment','Thank you! Payment of INR 15,000.00 received for your DBS Credit Card ending 1414 on 30-08-2026.',['card bill paid',15000,'1414',null,null]],
['alerts@au.bank.in','Scheme','Loan of Rs 2,00,000 pre-approved for you. Charges of Rs 999 only.',null],
  // Third set
['alerts@kotak.bank.in','Kotak Credit Card','Hi, a spend of INR 1,120.00 was made on your Kotak Credit Card x3030 at BLUE TOKAI on 30-Aug-2026. Avl limit INR 60,000.',['out',1120,'3030','BLUE TOKAI',null]],
['alerts@yes.bank.in','UPI','Sent Rs.88.00 from YES BANK A/c X2121 to PAAN SHOP on 30/08/26 UPI:624277889900. Not you? SMS BLKUPI',['out',88,'2121','PAAN SHOP','624277889900']],
['alerts@hsbc.bank.in','Card alert','Your card ending 1717 has just been used. Merchant: IKEA INDIA. Amount: INR 7,450.00. Date: 30 August 2026. Remaining limit: INR 12,000.00.',['out',7450,'1717','IKEA INDIA',null]],
['alerts@axis.bank.in','Debit from account','INR 1500.00 was debited from your A/c no. XX8181 on 30-08-26 at 11:20:05 IST. Info - UPI/P2M/624288990011/PETROL BUNK.',['out',1500,'8181','PETROL BUNK','624288990011']],
['alerts@icici.bank.in','Alert','ICICI Bank Account XX2727 is credited with Rs 3,300.00 on 30-Aug-26 from SUNIL RAO. UPI Ref. no. 624299001122',['in',3300,'2727','SUNIL RAO','624299001122']],
['alerts@bankofindia.bank.in','BOI','BOI - Rs 640.00 debited A/cXX3737 and credited to DAIRY FARM via UPI Ref No 624211009988 on 30Aug26',['out',640,'3737','DAIRY FARM','624211009988']],
['alerts@sib.bank.in','EMI','Your loan EMI of Rs 6,200.00 has been debited from account XX4848 on 30-08-2026. Closing balance Rs 1,100.00',['out',6200,'4848',null,null]],
['alerts@uco.bank.in','Refund','Refund of Rs 299.00 has been credited to your debit card XX5858 from AJIO on 30-08-2026',['refund',299,'5858','AJIO',null]],
['alerts@onecard.fin.in','Swipe','₹2,020 spent at Cult Fit with your OneCard ending 6868 on 30 Aug at 7:15 PM. ₹45,000 left to spend.',['out',2020,'6868','Cult Fit',null]],
['alerts@jupiter.fin.in','Autopay','Autopay successful: ₹199 paid to Hotstar from account XX7979 on 30/08/2026. Txn ID: JP24X889123',['out',199,'7979','Hotstar','JP24X889123']],
['alerts@kotak.bank.in','Cheque','Cheque no 000123 for Rs 18,000.00 has been paid from your A/c XX1122 on 30-08-2026. Bal Rs 4,000.',['out',18000,'1122',null,null]],
['alerts@rbl.bank.in','Fee','Annual fee of Rs 499.00 has been charged to your RBL Card 7878 on 30-08-2026.',['out',499,'7878',null,null]],
['alerts@pnb.bank.in','Failed','UPI payment of Rs 220.00 to CHAI POINT from A/c XX9900 failed on 30-08-2026. Any amount debited will be refunded.',null],
['alerts@axis.bank.in','Points','You earned 200 points worth Rs 50 for spends on card ending 6262 in August.',null],
['alerts@hsbc.bank.in','Convert to EMI','Convert your purchase of INR 7,450.00 at IKEA INDIA on card ending 1717 into easy EMIs.',null],
['alerts@icici.bank.in','Balance','Available balance in account XX2727 is Rs 22,300.00 as on 30-08-2026.',null],
['alerts@sib.bank.in','Heads up','Rs 6,200.00 towards your loan will be deducted from account XX4848 on 05-09-2026.',null],
['alerts@jupiter.fin.in','New limit','We have increased the limit on your card ending 7979 to Rs 1,50,000.',null],
['alerts@onecard.fin.in','Bill paid','Woohoo! We received ₹5,500 towards your OneCard bill on 30 Aug 2026.',['card bill paid',5500,null,null,null]],
['alerts@uco.bank.in','Survey','Tell us about your transaction of Rs 299 and win Rs 10,000.',null],
  // Fourth set
['alerts@kotak.bank.in','POS','POS transaction of Rs 1,010.00 done at MORE SUPERMARKET with Debit Card XX1122 on 30/08/2026. Bal: Rs 9,000.00',['out',1010,'1122','MORE SUPERMARKET',null]],
['alerts@sbi.bank.in','YONO','Dear Customer, A/C XXXXX5252 debited by Rs500.0 on date 30Aug26 trf to MEENA DEVI Refno 624233110022. If not u? call 1800111109.',['out',500,'5252','MEENA DEVI','624233110022']],
['alerts@axis.bank.in','Card','Spent INR 356 Axis Bank Card no. XX6262 30-08-26 13:44:10 IST DOMINOS PIZZA Avl Limit: INR 71,000.',['out',356,'6262','DOMINOS PIZZA',null]],
['alerts@icici.bank.in','Card','INR 2,345.00 spent using ICICI Bank Card XX1818 on 30-Aug-26 on MYNTRA DESIGNS. Avl Limit: INR 1,00,655.00.',['out',2345,'1818','MYNTRA DESIGNS',null]],
['alerts@pnb.bank.in','ATM','Rs.3000 withdrawn from A/c XX9900 via ATM on 30-08-26. Avl bal Rs.8,200',['out',3000,'9900',null,null]],
['alerts@idfcfirst.bank.in','Credit','Your A/C XX3344 is credited by INR 25,000.00 on 30/08/26 by transfer from KIRAN SHAH. New balance INR 97,000.00',['in',25000,'3344','KIRAN SHAH',null]],
['alerts@federal.bank.in','Card','Hi, txn of INR 5,600 using Fed credit card 9393 at MAKEMYTRIP successful on 30-08-2026.',['out',5600,'9393','MAKEMYTRIP',null]],
['alerts@yes.bank.in','Bill','Electricity bill of Rs 1,840.00 paid to BESCOM from A/c XX2121 on 30 Aug 2026. Transaction reference: YB88812345',['out',1840,'2121','BESCOM','YB88812345']],
['alerts@bankofbaroda.bank.in','Cr','Rs.99.00 Credited to A/c ...7788 thru UPI/624200099887 by friend@okaxis. Total Bal:Rs.1500.00',['in',99,'7788',null,'624200099887']],
['alerts@navi.fin.in','Paid','Money sent! ₹75 to Raju Tea Stall. Debited from account ending 4141. 30 Aug 2026, 8:05 AM. UTR: 624201234567',['out',75,'4141','Raju Tea Stall','624201234567']],
['alerts@yes.bank.in','Autopay','AutoPay for NETFLIX of Rs 649.00 is scheduled for 02-09-2026 from A/c XX2121.',null],
['alerts@sbi.bank.in','Verify','Never share OTP. SBI never asks for card details of XX5252 by phone.',null],
['alerts@axis.bank.in','Offer','Shop for Rs 3,000 at MYNTRA with your card ending 6262 & save Rs 300.',null],
['alerts@federal.bank.in','Declined','Txn of INR 5,600 on credit card 9393 at MAKEMYTRIP was not completed.',null],
];
// Known gaps: these may be asked about or missed, but never counted wrongly.
const GAPS = ['Bill paid:onecard', 'Card:axis', 'Cr:bankofbaroda'];
for (const [from, subject, text, want] of T) {
  const g = read({ from, subject, text, got }), read_ = g && !g.unsure, gap = GAPS.includes(subject + ':' + from.split(/[@.]/)[1]);
  if (!want) { assert(!read_, 'not a payment: ' + text); continue; }
  if (read_) assert.deepEqual([g.kind, g.paise], [want[0], Math.round(want[1] * 100)], text);
  if (gap) continue;
  assert(read_, 'missed: ' + text);
  assert.deepEqual([g.last, g.ref || null, g.day], [want[2], want[4], '2026-08-30'], text);
  if (want[3]) assert.equal(g.shop, want[3], text);
}
const one = { from: 'alerts@made.bank.in' }, two = { from: 'cards@made.bank.in' }, p = { kind: 'out', cur: 'INR', paise: 29900, last: '1111', day: '2026-08-30' };
assert(same({ ...p, mail: one }, { ...p, mail: two }), 'two emails about one payment');
assert(!same({ ...p, mail: one }, { ...p, mail: one }), 'two equal payments stay two');
console.log('Loose reader: all checks passed');
