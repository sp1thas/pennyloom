# Pricing hypothesis survey (#43)

**Status:** survey pack and analysis plan. The survey has not been fielded yet; after it is sent,
paste the generated summary into [issue #43](https://github.com/sp1thas/pennyloom/issues/43) and
record the outcome there.

## Hypothesis

Pennyloom's self-hosted build stays free. A hosted version is worth about **€4–6 per household
per month**, with a later, higher tier for bank sync. This survey tests that hypothesis with the
people who joined the cloud waitlist. It is not a commitment to build the hosted version; the
go/no-go decision is [#44](https://github.com/sp1thas/pennyloom/issues/44).

## Who to ask

Send once to the **Cloud waitlist** group in MailerLite, to subscribers who confirmed double
opt-in. Do not buy or scrape other lists, and do not send to anyone who unsubscribed. The
invitation is short and the survey takes about two minutes.

## Invitation email

Subject: **Pennyloom hosted version: one quick question on price**

Body:

> Hi,
>
> Thanks for joining the Pennyloom hosted-version waitlist. We are still deciding whether to build
> it — and if so, what it should cost. One or two minutes from you would help a lot:
>
> **[Take the survey](SURVEY_LINK)**
>
> It asks what you would pay per household per month, what you need from a hosted version, and
> whether bank sync matters to you. Answers are only reported in aggregate; no email addresses or
> individual answers are posted publicly. You can leave the waitlist or ask us to delete your data
> at any time using the contact in the [waitlist privacy notice](https://sp1thas.github.io/pennyloom/waitlist/).
>
> Thank you,
> The Pennyloom author

Replace `SURVEY_LINK` with the public survey URL. MailerLite's unsubscribe footer and the existing
privacy notice cover the campaign; do not enable open/click tracking beyond what MailerLite sends
by default.

## Questions

Use the same price bands as the sign-up form. Keep the first two questions required and the rest
optional.

1. **What would you pay per household per month for a hosted Pennyloom?** (required, one answer)
   - Nothing: I would self-host → CSV value `0`
   - Less than €4 → `under-4`
   - €4 to €6 → `4-6`
   - €6 to €10 → `6-10`
   - More than €10 → `over-10`
2. **At €6 per month, would you sign up?** (required)
   - Yes → `yes`
   - Not sure → `unsure`
   - No → `no`
3. **If a later bank-sync tier existed, how much more per month would you pay for it?**
   - Nothing → `none`
   - Up to €2 → `under-2`
   - €2 to €4 → `2-4`
   - More than €4 → `over-4`
4. **What would you need from a hosted version?** (tick all that apply; map answers to
   semicolon-separated tokens)
   - Automatic statement import / bank sync → `bank-sync`
   - Mobile app → `mobile-app`
   - Multi-user household access → `multi-user`
   - Support / setup help → `support`
   - Keep data in the EU → `eu-data`
   - Only the same app without running a server → `hosted-app`
   - Other → `other`
5. **Anything that would stop you paying for it, or anything else we should know?** (optional, free
   text → `comment`)

Keep no email addresses in the responses CSV. If the survey tool exports emails, delete that
column before saving responses locally.

## Turning responses into the CSV the summariser reads

Save the local CSV (outside the repository; never commit real responses) with these exact header
columns:

```csv
price_per_month,at_6_eur,bank_sync,needs,comment
4-6,yes,2-4,bank-sync;hosted-app,Would pay if import is one click
```

Accepted values: `price_per_month` in `0|under-4|4-6|6-10|over-10`, `at_6_eur` in
`yes|no|unsure`, `bank_sync` in `none|under-2|2-4|over-4`; `needs` is separated by `;`, `|` or
`,`; `comment` is optional. Blank answers are allowed for optional fields.

Generate the aggregate summary:

```bash
npx tsx scripts/pricing-survey.ts /path/to/responses.csv
```

The script prints a Markdown summary with counts and shares only, never free-text comments.
Paste that summary into #43, then read a few comments for themes and quote them only as agreed
with the respondent if anything specific would identify them. The raw CSV stays on the owner's
machine.

## Pre-registered decision rule

The rule is fixed before fielding and implemented in `src/lib/cloud/pricing-survey.ts` (tested in
`src/lib/__tests__/pricing-survey.test.ts`):

- **Qualified** = answered the price question. If fewer than **15** qualified responses, the
  outcome is **insufficient** (directional only; do not reject the idea on a tiny sample).
- **Rejected** if paid share (€4 or more) is below **15%**, or "Nothing / self-host" is **50% or
  more**, or fewer than **10%** say yes at €6.
- **Adjust up** if the median band is €6–€10 or higher, or **25% or more** choose more than €10.
- **Confirmed** if at least **35%** would pay €4 or more and the median band is **€4–€6**.
- **Adjust down** otherwise (willingness clusters below €4, or paid share between 15% and 35%).
- **Bank-sync tier signal:** supported if at least **30%** of those answering the bank-sync
  question would pay at least €2 more per month.

Report the outcome and the full distribution in the issue; if the rule and the comments disagree,
say so rather than silently changing the rule.

## Fielding checklist (owner)

1. Create the survey in MailerLite (or an external form) with the questions above and the
   mapping to CSV values; make questions 1–2 required.
2. (Optional) If the waitlist form's optional price field is also wanted, create a MailerLite
   text field such as `cloud_price` and set the repository variable
   `MAILERLITE_PRICE_FIELD=cloud_price` as in `site/README.md`, then re-run the Site workflow.
3. Send the invitation above to the **Cloud waitlist** group from MailerLite. Wait for responses
   and send at most one reminder after a week while keeping the list small and respectful.
4. Export the responses locally, remove emails, map them to the CSV format above, and run
   `scripts/pricing-survey.ts`.
5. Paste the generated summary into #43, add the qualitative themes from the comments, state the
   outcome (confirmed, adjusted or rejected), and update the roadmap/issue as the owner decides.
   The PR for #43 should then say `Closes #43`; until the survey is sent and summarised, the PR
   stays open for #43.
