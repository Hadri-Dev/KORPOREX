# Action items

Things waiting on a person: a decision, an approval, or a step only a human can take. Problems in the site itself are in [known-issues.md](known-issues.md). What was done and when is in [progress.md](progress.md).

Newest first inside each group. When an item is done, move it to "Done" with the date and one line on the outcome.

## Open

### Owner

- **Ask Zoho to issue a stronger email signing key (DKIM, 2048-bit).** Customers say they do not receive Korporex emails, and the current key is the older 1024-bit kind. Zoho will give a new DNS record to add. Since 2026-12-23. See progress 2026-12-23 "Email: plain-text version on every site email; DMARC reports turned on".
- **Replace contact@korporex.com wherever it is still used.** korporex.com no longer works, so anything sent to that address fails. Since 2026-12-23. See progress 2026-12-23 "Email: plain-text version on every site email; DMARC reports turned on".
- **Watch the first federal annual return order.** The $12 government fee is now charged at checkout with no tax on it, and this has not been tried with a real payment. Since 2026-12-18. See progress 2026-12-18 "Annual returns: Company Key, and the federal $12 fee at checkout".
- **Decide how K-Books should record the $12 federal filing fee.** Today it would be counted as Korporex revenue, although it is passed on to the government. Since 2026-12-18. See progress 2026-12-18 "Annual returns: Company Key, and the federal $12 fee at checkout".
- **Confirm that two Stripe payments were your own tests.** A $676.87 payment refunded the same day and a $40.00 payment in the company's name on 2026-05-25 sit in the 2026 sales list. Since 2026-12-15. See progress 2026-12-15 "K-Books: Stripe tax check on the owner's 2026 export".
- **Look up in Stripe the billing country of three orders that were charged no tax.** Two of the three large incorporation orders and the October NUANS order ($39.99) are not confirmed as foreign customers. The accountant will need this. Since 2026-12-15. See "Foreign customers are taxed inconsistently (0% vs 13%) depending on the product".
- **Compare the K-Books Stripe totals for one month with the Stripe dashboard.** The amounts K-Books reads from Stripe have not been checked against Stripe's own figures. Since 2026-12-13. See progress 2026-12-13 "K-Books: totals and Excel export under Check Stripe".
- **Download the K-Books full backup every month and keep it on your PC.** The books are stored in the United States. The copy on your PC in Ontario is what meets the CRA rule to keep records in Canada. Since 2026-12-12. See "K-Books: the books are stored in the United States; the copy in Canada is the owner's backup".
- **Enter the starting balances in K-Books in early January 2027.** They come from the QuickBooks balance sheet at 2026-12-31. Until then the K-Books balance sheet is wrong. Since 2026-12-12. See "K-Books: starting balances are not entered yet; no entry type for dividends or salary".
- **Export the full QuickBooks Online history before cancelling it.** General ledger, bank register and filed GST/HST returns. Do not cancel until the starting balances are in and the K-Books items marked high are closed. Since 2026-12-12. See progress 2026-12-12 "K-Books: starting balances and a full backup download".
- **Confirm three NUANS points from the member portal.** Which report NUANS sells for Newfoundland and Labrador, Nunavut and Yukon; what to charge for an inquiry report; and whether to call the report a "reservation". Since 2026-12-09. See "NUANS report type unconfirmed for Newfoundland and Labrador, Nunavut, Yukon; inquiry price; "not a reservation" wording".
- **Place one live trademark search order.** No real payment has gone through this order page yet. Check that the [PENDING] and [PAID] emails read correctly. Since 2026-12-04. See progress 2026-12-04 (later 2) "Trademark search pushed live, billing verified".
- **Ask CGI whether the $12 weekly trademark surveillance charge is per mark or per portfolio.** A monitoring service cannot be priced until this is known. Since 2026-12-04. See "Trademark surveillance billing unit is unconfirmed, so the product cannot be priced".
- **Check whether a combined trademark order is billed to Korporex as one $12 charge or two.** It changes the profit on the $49 report, not the price. Since 2026-12-04. See progress 2026-12-04 (later) "Trademark search order page built, not launched".
- **Decide what the extra-provincial page should say.** The page still offers registration in any province, but the form takes Ontario only. Is Ontario only permanent or temporary? Since 2026-11-27. See "Extra-provincial page copy still offers every province; the form is Ontario only".
- **Decide whether every corporation must name an agent for service on the extra-provincial form.** The form requires one today, which may block Canadian corporations that do not need one. Since 2026-11-27. See "Extra-provincial form requires an agent for service for every corporation".
- **Decide whether the two Annual Resolution services are retired.** They are off the services list, but their pages are still live, can still be ordered, and are linked from four guides. Since 2026-11-27. See progress 2026-11-27 "Annual Resolution (Ontario + Federal) removed from the services page".
- **Check the first real extra-provincial order.** Confirm the uploaded PDFs arrive with the [PENDING] email, and look at step 2 of the form on the live site. Since 2026-11-27. See progress 2026-11-27 "Extra-provincial form: Ontario only, plus the details the Ontario filing needs".
- **Finish the setup steps for business (monthly-billed) accounts.** Run file 0008 in the Supabase SQL editor, add BUSINESS_SESSION_SECRET in Vercel, and add the events invoice.paid and invoice.payment_failed to the Stripe webhook. The log does not say these were done. Since 2026-11-23. See progress 2026-11-23 (later) "Business (monthly-billed) accounts: real implementation".
- **Decide whether to hide the legal consultation page from Google.** It is no longer promoted on the site, but Google can still send visitors straight to it. Since 2026-11-20. See "`/legal-consultation` is in the sitemap and indexable but nothing links to it".
- **Approve changing the Nova Scotia tax rate from 15% to 14%.** The rate has been 14% since 2025-04-01, so Nova Scotia customers are charged 1% too much. Past orders then need to be listed for the accountant. Since 2026-11-18. See "Nova Scotia is charged 15% HST; the rate has been 14% since 2025-04-01".
- **Say how government fees are collected today for the six services that call them "billed separately".** Nothing on the site collects them (amendment, amalgamation, continuance, dissolve, revive, extra-provincial). Since 2026-11-18. See "Seven services advertise government fees "billed separately", but no code ever collects them".
- **Decide whether to keep the 7-day and final renewal reminders, and the "Copy me on reminders" option.** Unpaid customers get both reminders after the 30-day one. Since 2026-11-16. See progress 2026-11-16 "Office Renewals: removed the weekly owner digest; internal emails now say they are internal".
- **Check the next [PENDING] or [PAID] email for its plain-text version.** Open "Show original" on it. The text version was added to help emails stay out of spam and has not been seen on a live email. Since 2026-12-23. See progress 2026-12-23 "Email: plain-text version on every site email; DMARC reports turned on".
- **Try the new search and tabs on the live Orders page.** They were tested with made-up orders only. Also see that recent paid orders show a source. Since 2026-12-23. See progress 2026-12-23 "Admin Orders: green "Find an order" panel and pill tabs".
- **Attach a real PDF (over 5 MB) and a Word file to a client on the live Office Renewals page.** Open both and delete one. File storage there has never run for real. Since 2026-12-08. See "Client file attachments on Office Renewals are not yet tested against live storage".
- **Decide whether to sell name inquiry and trade name reports as add-ons to an order.** Raised when the trademark search was built. Since 2026-12-04. See progress 2026-12-04 (later) "Trademark search order page built, not launched".
- **Delete the switched-off Claude scheduled task for the NAICS check (optional).** It failed its test and a GitHub job does the check instead. The link is in the entry. Since 2026-11-29. See progress 2026-11-29 (night) "Monthly NAICS check against the list Ontario uses".
- **Use a tagged link in outreach emails.** Untagged links show as "direct" on orders, so the result of an outreach batch cannot be seen. The suggested link is in the entry. Since 2026-11-27. See progress 2026-11-27 "Every order now carries an explicit traffic source (no more blank attribution)".
- **Run file 0007 in the Supabase SQL editor (optional).** It removes a leftover setting from the deleted weekly digest. Nothing breaks if it is not run. Since 2026-11-16. See progress 2026-11-16 "Office Renewals: removed the weekly owner digest; internal emails now say they are internal".
- **Add a second Stripe webhook address at korporex.ca, then remove the korporex.vercel.app one.** Appearance only. Payments work either way. Since 2026-04-23. See "Stripe webhook endpoint still uses Vercel's `.vercel.app` alias".
- **Add the Google Maps key to the Preview setting in Vercel.** Without it, address autofill does not work on preview copies of the site. Since 2026-04-23. See "`NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` not set for Vercel Preview scope".

### Accountant

- **Ask what to do with the $3.99 of QST collected from Quebec customers.** It was collected from May to December 2026 with no QST registration. Months before May 2026 have not been looked at. Since 2026-12-13. See "QST collected from Quebec customers before 2026-12-13 has nowhere to go".
- **Ask how dividends and owner salary should be recorded.** K-Books has no entry type for either yet. Since 2026-12-12. See "K-Books: starting balances are not entered yet; no entry type for dividends or salary".
- **Send the first K-Books Excel package for review.** The expense categories and their tax treatment were chosen without the accountant, including any category you added. Since 2026-12-12. See "K-Books: accountant review items".
- **Ask whether customers outside Canada should be charged GST/HST.** The site charges 0% on some products and 13% on others. Four untaxed orders in 2026 could mean about $668 not collected. Since 2026-11-18. See "Foreign customers are taxed inconsistently (0% vs 13%) depending on the product".
- **Ask whether government filing fees should be a separate line with no tax.** HST is charged on them inside the price today, while the site says they are not taxable. Since 2026-11-18. See "Government filing fees sit inside fully taxed prices, while the site tells customers they are not taxable".
- **Ask who the seller of the legal consultation is: Korporex or the lawyer.** It decides whose revenue and HST it is. The site also charges 13% in every province and collects no address. Since 2026-11-18. See "Legal consultation: flat 13% HST for every province, no address collected, and unclear who the supplier is".
- **Ask whether the Corporation Profile Report ($19.99) should carry tax.** It is sold with no tax in any province. If tax applies, it is still owed on past sales. Since 2026-11-18. See "Corporation Profile Report is charged with no tax in any province".
- **Ask how to spread registered office fees over the 12 months, and which province's tax applies.** The yearly fee is paid up front, and the tracker starts the year from checkout, not from filing. Since 2026-11-18. See "Registered-office deferred revenue: the tracker dates the term from checkout, not from filing".
- **Ask whether the CRA Quick Method suits Korporex.** It may not be allowed because of the resold legal consultation. Since 2026-11-18. See progress 2026-11-18 (latest) "Leaving QuickBooks: feasibility answer (no code changed, paused by owner)".

### Lawyer

- **Have a lawyer review the Terms of Service and Privacy Policy.** Both are complete drafts that no lawyer has reviewed (liability cap, Ontario law, registered office clauses). Since 2026-04-23. See "Terms of Service and Privacy Policy are living drafts pending legal review".

### Check whether still open

- **Confirm that a customer's Stripe receipt shows the GST/HST number.** Known issues still lists it as missing, but the 2026-11-18 branding entry says you added the tax ID in Stripe. Nobody has recorded looking at a real receipt. Since 2026-11-18. See "No GST/HST registration number on any customer receipt".
- **Confirm the ChatGPT Business Hub claim was verified.** You had to click Verify by 2026-11-28, and no later entry says whether it happened. Since 2026-11-27. See progress 2026-11-27 (evening) "DNS TXT record for the ChatGPT Business Hub claim".
- **Refresh the trademark page's share picture on LinkedIn and Facebook.** Both were showing an old picture on 2026-12-06 and 2026-12-08. They may have updated on their own since. Since 2026-12-06. See progress 2026-12-08 (night) "Trademark search also says "Express delivery"".
- **Confirm what Korporex pays for a NUANS report.** The known issue asks for the real cost. On 2026-12-04 you said Korporex is a Nuans member paying the ISED fee schedule, which may already answer it. Since 2026-11-18. See "First-name NUANS price ($40) is below Ontario pass-through cost".
- **Settle a fixed Toronto-area registered office address.** The entry calls the current way (address filled in by hand on each order) deliberate, so this may not be an open decision at all. Since 2026-04-23. See "Registered-office add-on (Toronto/GTA tier) assigns the actual GTA address operationally per filing".
- **Update the Bing Places, Yelp and Google Business Profile listings with the phone number.** Two entries name this as coming work but do not say who does it or whether it was done. Since 2026-12-04. See progress 2026-12-04 "Phone number added to the footer and the Organization schema".

## Done

(none yet)
