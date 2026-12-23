// The expenses app's reader, on made-up emails from many banks. Runs without a browser.
// Each: sender, subject, text, and what it should read (or null: not a finished payment).
const { read, same, bankOf } = require('../public/reader.js'), assert = require('assert');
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
  // Fifth set
['alerts@hsbc.bank.in','Card','You have made a payment of INR 2,750.00 with HSBC Credit Card xx1717 at NYKAA on 30/08/26. Available limit INR 9,000.00',['out',2750,'1717','NYKAA',null]],
['alerts@kotak.bank.in','Debit','Rs 1,234.50 has been debited from account XX1122 on 30-08-2026 for payment to TATA POWER. If you did not do this, call 18002740110 immediately.',['out',1234.5,'1122','TATA POWER',null]],
['alerts@axis.bank.in','NEFT','INR 40,000.00 has been debited from A/c no. XX8181 on 30-08-2026 at 09:30:11 IST. Info: NEFT/AXN624200/LANDLORD.',['out',40000,'8181',null,null]],
['alerts@icici.bank.in','Card refund','Dear Customer, refund of INR 1,999.00 from AMAZON has been credited to your ICICI Bank Credit Card XX1818 on 30-Aug-26.',['refund',1999,'1818','AMAZON',null]],
['alerts@sbi.bank.in','Alert','Dear Customer, Your A/C XXXXX5252 has a credit by Transfer of Rs 1,500.00 on 30/08/26. Avl Bal Rs 8,000.00.',['in',1500,'5252',null,null]],
['alerts@yes.bank.in','Spend','Hi! Your YES BANK Credit Card ending 5566 was used at THIRD WAVE COFFEE for INR 380.00 on 30 Aug 2026. Current outstanding: INR 12,380.00.',['out',380,'5566','THIRD WAVE COFFEE',null]],
['alerts@federal.bank.in','UPI','Rs 55.00 paid to NANDINI MILK via UPI from A/c XX4545. Date 30-08-2026 07:12. UPI Ref 624299887766.',['out',55,'4545','NANDINI MILK','624299887766']],
['alerts@idfcfirst.bank.in','FASTag','INR 135.00 has been deducted from your FASTag wallet XX6060 at KIADB TOLL on 30-08-2026.',['out',135,'6060','KIADB TOLL',null]],
['alerts@au.bank.in','Standing instruction','Your standing instruction of INR 499.00 for DISNEY HOTSTAR has been executed on AU Credit Card 3131 on 30/08/2026.',['out',499,'3131',null,null]],
['alerts@rbl.bank.in','Card bill','Thank you for the payment of Rs 7,000.00 towards your RBL Credit Card XX7878 received on 30-08-2026.',['card bill',7000,'7878',null,null]],
['alerts@bankofbaroda.bank.in','UPI','Dear BOB user, your account XX7788 is debited for INR 260.00 on 30-08-26 and credited to auto.rides@ybl (UPI Ref no 624277665544).',['out',260,'7788',null,'624277665544']],
['alerts@indusind.bank.in','Forex','USD 9.99 spent on your IndusInd Bank Card ending 1212 at NOTION LABS on 30-08-2026. Available limit INR 1,40,000.',['out',9.99,'1212','NOTION LABS',null]],
['alerts@hsbc.bank.in','EMI','Your recent purchase of INR 9,000 on card xx1717 is eligible for EMI. Pay just INR 800 a month.',null],
['alerts@icici.bank.in','Update','Your credit limit on card XX1818 is now INR 3,00,000.',null],
['alerts@sbi.bank.in','Security','You tried to pay Rs 900 from A/C XXXXX5252 but the payment did not go through.',null],
['alerts@yes.bank.in','Bill','Your YES BANK Credit Card ending 5566 bill of INR 12,380.00 is generated. Pay by 18-09-2026.',null],
['alerts@axis.bank.in','UPI Lite','You can now load up to INR 5,000 in UPI Lite from A/c XX8181.',null],
['alerts@federal.bank.in','Lien','An amount of Rs 2,000 has been blocked in your A/c XX4545 for an IPO application on 30-08-2026.',null],
  // Sixth set
['alerts@hdfcbank.bank.in','Alert','Rs.349.00 is debited from your HDFC Bank Credit Card ending 4455 towards SPOTIFY INDIA on 30 Aug, 2026 at 09:14:22.',['out',349,'4455','SPOTIFY INDIA',null]],
['alerts@canara.bank.in','Txn','An amount of INR 410.00 has been DEBITED to your account XXX901 on 30/08/2026 towards RAM MEDICALS. Total Avail.bal INR 5,120.00. - Canara Bank',['out',410,'901','RAM MEDICALS',null]],
['alerts@unionbank.bank.in','Txn','A/c *3321 Debited for Rs:150.00 on 30-08-2026 13:22:10 by Mob Bk ref no 624212340987 Avl Bal Rs:2210.50.',['out',150,'3321',null,'624212340987']],
['alerts@sc.bank.in','Purchase','Your Standard Chartered card ending 9911 has been charged INR 5,999.00 by CROMA on 30 August 2026.',['out',5999,'9911','CROMA',null]],
['alerts@bandhan.bank.in','Credit','INR 60,000.00 deposited to A/c XX0098 towards SALARY AUG on 30-AUG-2026. Bal INR 74,500.00',['in',60000,'0098',null,null]],
['alerts@amex.bank.in','Charge','Card Member, a charge of INR 3,250.00 was approved on your card ending 71002 at TAJ CAFE on 30/08/2026.',['out',3250,'1002','TAJ CAFE',null]],
['alerts@slice.fin.in','Paid','You paid ₹42.50 to Metro Card Recharge. From slice account 5511. 30 Aug 2026, 6:30 PM. Ref: 624211223344',['out',42.5,'5511','Metro Card Recharge','624211223344']],
['alerts@bankofindia.bank.in','Return','Rs 799.00 reversed to your card XX3737 on 30-08-2026 for cancelled order at FLIPKART.',['refund',799,'3737','FLIPKART',null]],
['alerts@iob.bank.in','ATM','Your a/c XX8765 is debited by Rs.2,000.00 at ATM CHENNAI on 30-Aug-2026. Charges if any will be extra. Bal: Rs.900.00',['out',2000,'8765',null,null]],
['alerts@dbs.bank.in','Card payment','We confirm receipt of INR 12,000.00 as payment to your DBS Credit Card ending 4040 on 30-08-2026.',['card bill',12000,'4040',null,null]],
['alerts@tmb.bank.in','UPI','UPI txn successful. Rs 320 to SRI KRISHNA SWEETS from A/c XX2468 on 30-08-2026. UTR 624298761234',['out',320,'2468','SRI KRISHNA SWEETS','624298761234']],
['alerts@hdfcbank.bank.in','Mandate','Your e-mandate for Rs 349.00 with SPOTIFY is set up on card ending 4455. The first debit is on 30-09-2026.',null],
['alerts@canara.bank.in','FD','Open a fixed deposit of INR 10,000 from account XXX901 and earn 7.1%.',null],
['alerts@sc.bank.in','Blocked','We blocked a purchase of INR 5,999.00 on your card ending 9911 because it looked unusual.',null],
['alerts@amex.bank.in','Bill','Your card ending 71002: total INR 22,000.00, minimum INR 1,100.00, payable by 15/09/2026.',null],
['alerts@slice.fin.in','Collect','Metro Shop requests ₹500 from slice account 5511. Approve in the app.',null],
['alerts@iob.bank.in','Loan','Congratulations! Loan of Rs.5,00,000 is approved for a/c XX8765. Apply now.',null],
['alerts@dbs.bank.in','Reward','Spend INR 25,000 on card ending 4040 this month and get INR 1,000 back.',null],
  // Seventh set
['alerts@kotak.bank.in','Transaction','Your transaction of Rs.899.00 at DECATHLON using Kotak Bank Debit Card XX1122 on 30/08/2026 15:10:11 was successful.',['out',899,'1122','DECATHLON',null]],
['alerts@axis.bank.in','UPI','Rs 73 debited from A/c no. XX8181 by UPI to KAVERI JUICE CENTRE. Date: 30/08/26. UPI Ref: 624200112233.',['out',73,'8181','KAVERI JUICE CENTRE','624200112233']],
['alerts@bob.bank.in','Card','ALERT: INR 1,650.00 is spent on your BOBCARD ending 6677 at PVR CINEMAS on 30-08-2026. Available credit limit is INR 88,350.',['out',1650,'6677','PVR CINEMAS',null]],
['alerts@sbicard.com','Alert','Rs.2,410.00 spent on your SBI Credit Card ending 5150 at BIGBASKET on 30/08/26. Trxn. not done by you? Report at https://x.y',['out',2410,'5150','BIGBASKET',null]],
['alerts@federalbank.co.in','Txn','Hi Customer, your txn of ₹640.25 at IRCTC on your Scapia Federal credit card ending in 2020 on 30-08-2026 was successful.',['out',640.25,'2020','IRCTC',null]],
['alerts@pnb.bank.in','Credit','Ac XX9900 credited with Rs.850.00 on 30-08-2026 from GEETA NAIR UPI ref 624200998877. Aval Bal 9050.00',['in',850,'9900','GEETA NAIR','624200998877']],
['alerts@hdfcbank.bank.in','Card bill','Dear Customer, payment of Rs. 8,200.00 was received towards your HDFC Bank Credit Card ending 4455 on 30-08-2026.',['card bill',8200,'4455',null,null]],
['alerts@icici.bank.in','NEFT','Rs 15,000.00 transferred from A/c XX2727 to RENT ACCOUNT LANDLORD on 30-Aug-26 via NEFT. Ref no ICIN62420011.',['out',15000,'2727','RENT ACCOUNT LANDLORD','ICIN62420011']],
['alerts@yes.bank.in','Reversal','A reversal of INR 1,200.00 has been posted to your card ending 5566 from GOIBIBO on 30-08-2026.',['refund',1200,'5566','GOIBIBO',null]],
['alerts@idbi.bank.in','ECS','IDBI Bank A/c NN55123 debited INR 1,112.00 towards LIC PREMIUM on 30-08-2026. Bal INR 4,300.00 (incl. of chq in clg)',['out',1112,'5123','LIC PREMIUM',null]],
['alerts@equitas.fin.in','EMI paid','We have received your EMI of Rs 4,100.00 for loan account 88120045 on 30-08-2026.',['out',4100,'0045',null,null]],
['alerts@axis.bank.in','AutoPay','Reminder: Rs 199 will be debited from A/c no. XX8181 for JIOCINEMA on 01-09-2026.',null],
['alerts@hdfcbank.bank.in','Declined','Dear Customer, your transaction of Rs. 899 at DECATHLON on card ending 4455 has been declined due to incorrect PIN.',null],
['alerts@icici.bank.in','OTP','123456 is the code to pay INR 2,000.00 at BOOKMYSHOW with card XX1818. Do not share it.',null],
['alerts@sbicard.com','Statement','Your SBI Card ending 5150 statement is ready. Total Amount Due Rs. 9,000. Minimum Rs. 450.',null],
['alerts@bob.bank.in','Offer','Flat 10% off up to INR 1,500 at CROMA on BOBCARD ending 6677.',null],
['alerts@pnb.bank.in','KYC','Update KYC for A/c XX9900 before 31-08-2026 to avoid charges of Rs 100.',null],
['alerts@yes.bank.in','Limit','You used 80% of your INR 1,00,000 limit on card ending 5566.',null],
];
// Known gaps: these are asked about, or the shop is missing. They are never counted wrongly.
const ASKED = ['EMI paid:equitas'], NO_SHOP = ['Card:axis'];
let counted = 0, asked = 0;
for (const [from, subject, text, want] of T) {
  const g = read({ from, subject, text, got }), key = subject + ':' + from.split(/[@.]/)[1];
  if (g.is === 'ask') asked++;
  if (!want) { assert.notEqual(g.is, 'payment', 'not a payment: ' + text); assert(g.is === 'skip' || ASKED.includes(key), 'asked for nothing: ' + g.why + ': ' + text); continue; }
  if (ASKED.includes(key)) { assert.equal(g.is, 'ask', text); continue; }
  assert.equal(g.is, 'payment', g.why + ': ' + text); counted++;
  assert.deepEqual([g.kind, g.paise, g.last, g.ref, g.day], [want[0].replace(' paid', ''), Math.round(want[1] * 100), want[2], want[4], '2026-08-30'], text);
  if (want[3] && !NO_SHOP.includes(key)) assert.equal(g.shop, want[3], text);
}

// The same emails in every month: a month's name must never look like another word ("may be charged").
const NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
NAMES.forEach((name, i) => {
  const mm = String(i + 1).padStart(2, '0'), like = (m, full) => { const word = full ? name : name.slice(0, 3); return m === m.toUpperCase() ? word.toUpperCase() : word; };
  for (const [from, subject, text, want] of T) if (want && !ASKED.includes(subject + ':' + from.split(/[@.]/)[1])) {
    const moved = text.replace(/\b(?:30(?:th)?[- ]?(?=Aug)|(?<=Aug )30\b)/gi, m => m.replace('30', '28')).replace(/Aug(ust)?/gi, like).replace(/30([-\/])08/g, `28$1${mm}`).replace('2026:08:30', `2026:${mm}:28`);
    const g = read({ from, subject, text: moved, got: Date.UTC(2026, i, 28, 10) });
    assert.deepEqual([g.is, g.paise, g.day], ['payment', Math.round(want[1] * 100), `2026-${mm}-28`], moved);
  }
});

// Trying to fool it. Each: what is tried, sender, subject, text, and the answer.
const pay = 'Rs 500.00 debited from A/c XX1111 to X SHOP on 30-08-2026', at = shop => `INR 500 spent on Card XX1111 at ${shop} on 30-08-2026`, bank = 'alerts@made.bank.in';
for (const [name, from, subject, text, is, more] of [
  ['a sender that only looks like a bank', 'alerts@evilbank.in', '', pay, 'skip'],
  ['bank.in in the middle of another address', 'a@bank.in.evil.com', '', pay, 'skip'],
  ['a name ending in sbicard.com', 'a@mysbicard.com', '', pay, 'skip'],
  ['failure said far away', bank, '', pay + '. ' + 'Thank you for banking with us. '.repeat(20) + 'This transaction was declined.', 'ask'],
  ['advice about failures', bank, '', pay + '. If a transaction failed, money returns in 3 days.', 'payment', { paise: 50000 }],
  ['advice about OTPs', bank, '', pay + '. We never ask for your OTP or PIN.', 'payment', { paise: 50000 }],
  ['advice about refunds', bank, '', at('CAFE') + '. For refund queries call us.', 'payment', { kind: 'out' }],
  ['a shop called refund', bank, '', at('REFUND CAFE'), 'payment', { kind: 'out', shop: 'REFUND CAFE' }],
  ['a shop called overdue', bank, '', at('OVERDUE BOOKS'), 'ask'],
  ['a shop with a dot', bank, '', at('Dr. Made Labs'), 'payment', { shop: 'Dr. Made Labs' }],
  ['balance the same as the payment', bank, '', 'A/c XX1111 debited Rs 1 on 30-08-2026. Bal Rs 1', 'payment', { paise: 100 }],
  ['cashback on a payment', bank, '', at('CAFE') + '. You got cashback of INR 45.', 'payment', { kind: 'out', paise: 50000 }],
  ['a fee after a payment', bank, '', 'Rs 5000.00 withdrawn from A/c XX1111 on 30-08-2026. Fee of Rs 23.60 charged.', 'ask'],
  ['dollars and rupees', bank, '', 'USD 20.00 spent on Card XX1111 at CAFE on 30-08-2026. Equivalent INR 1,750.00.', 'ask'],
  ['two payments in one email', bank, '', 'Rs 100 debited from A/c XX1111 to TEA. Rs 200 debited from A/c XX1111 to BOOKS on 30-08-2026', 'ask'],
  ['two accounts', bank, '', 'A/c XX1111 debited for Rs 700.00 on 30-08-26 and A/c XX2222 credited.', 'payment', { kind: 'out', last: '1111' }],
  ['a phone number is not a card', bank, '', 'INR 900 spent on 30-08-2026 at CAFE. Lost card? call 18001234', 'ask'],
  ['an email that comes late', bank, '', at('CAFE').replace('30-08', '20-08'), 'payment', { day: '2026-08-20' }],
  ['lakhs', bank, '', pay.replace('500.00', '1,23,456.78'), 'payment', { paise: 12345678 }],
  ['a card bill paid from an account', bank, '', pay.replace('X SHOP', 'CREDIT CARD BILL PAYMENT'), 'payment', { kind: 'card bill' }],
  ['money still to be taken', bank, '', 'Rs 500 will be debited from A/c XX1111 on 01-09-2026', 'skip'],
  ['an alert without an amount', bank, 'Credit Card Transaction Alert', 'Dear Customer, see the app.', 'ask'],
  ['nothing at all', bank, '', '', 'skip'],
]) {
  const g = read({ from, subject, text, got });
  assert.equal(g.is, is, name + ': ' + JSON.stringify(g));
  for (const k in more) assert.equal(g[k], more[k], name + ': ' + k);
}
// One payment told by two addresses of a bank. The same shop can be written in two ways.
const p = { from: 'Made card 1111', cur: 'INR', paise: 29900, day: '2026-08-30', sender: 'alerts@made.bank.in', raw: 'STREAMTV COM' }, other = { ...p, sender: 'cards@made.bank.in', raw: 'Streamtv' };
assert(same(p, other), 'two emails about one payment');
assert(!same(p, { ...p }), 'two equal payments stay two');
for (const [k, v] of Object.entries({ from: 'Made card 2222', paise: 100, day: '2026-08-29', raw: 'BOOKS', sender: undefined })) assert(!same(p, { ...other, [k]: v }), 'not the same payment: ' + k);

// The details an app needs besides the ones above.
const one = (from, text, subject = '') => read({ from, subject, text, got });
assert.equal(one('alerts@hdfcbank.net', at('CAFE')).bank, 'HDFC', 'HDFC\u2019s old address');
assert.equal(one('information@hdfcbank.net', at('CAFE')).is, 'skip'); assert.equal(one('alerts@xhdfcbank.net', at('CAFE')).is, 'skip');
for (const [from, name] of [['a@alerts.sbi.bank.in', 'SBI'], ['a@sbicard.com', 'SBI'], ['a@mail.hsbc.bank.in', 'HSBC'], ['a@kotak.bank.in', 'Kotak'], ['a@federal.bank.in', 'Federal'], ['scapiacards@federalbank.co.in', 'Scapia'], ['a@federalbank.co.in', 'Federal']]) assert.equal(bankOf(from, ''), name, from);
const timed = t => { const g = one(bank, at('CAFE') + ' ' + t); return [g.time, g.exact]; };
assert.deepEqual([timed('at 18:05:07'), timed('at 06:05 PM'), timed('')], [['18:05:07', true], ['18:05:00', false], [null, false]]);
assert.equal(one(bank, 'Your payment using your Credit Card ending in 1111 has been successfully processed. Amount \u20b9112.50 Merchant The Made Cafe').shop, 'The Made Cafe');
assert.equal(one(bank, at('THE MADE CAFE')).shop, 'THE MADE CAFE');
const waived = one(bank, 'A fuel surcharge waiver of \u20b94.50 has been credited to your Credit Card ending in 1111 on 30-08-2026 at 05:17 PM.');
assert.deepEqual([waived.kind, waived.shop, waived.paise], ['refund', 'fuel surcharge waiver', 450]);
const mandate = one('a@sbicard.com', 'Transaction of Rs.1,131.00 at MADE INSURER against E-mandate (SiHub ID - AbCdEF12345) registered by you at merchant has been debited to your SBI Credit Card ending 1111 on 30-08-26.');
assert.deepEqual([mandate.kind, mandate.paise, mandate.shop, mandate.ref], ['out', 113100, 'MADE INSURER', null], 'the mandate\u2019s number is the same every month, so it is not the payment\u2019s');
assert.equal(one('emandates@sbicard.com', 'Your e-Mandate set at merchant with SBI Credit Card ending 1111 has been registered. Merchant: Made Insurer e-Mandate Limit Amount (INR): 1133.00 Also, please note that you have authorised debit of INR. 2.00 from your account towards the first Trxn. against this e-Mandate.', 'Registration Success: e-Mandate').is, 'skip', 'its alert comes separately');
console.log(`Reader: ${T.length} emails, ${counted} payments read, ${asked} asked about, 0 wrong. All checks passed.`);
