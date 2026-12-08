# Roadmap: automating the Lyon Lifts workflow

Goal: stay inside the app. Every inbound signal (Andrew's emails, carrier replies, calls, call notes) goes through one pipeline that turns it into updates on a request or a carrier. People approve; they do not retype. A human still signs off on quotes, money and booking.

## Phase 1: Andrew's emails create requests
- [ ] Edge function `ingest-email` behind a shared-secret token. Outlook rule or Power Automate flow sends Andrew's emails to it.
- [ ] Claude parses machine, origin, destination, dimensions, ready date, 1/3, 2/3 or 3/3, and Andrew's reference.
- [ ] Creates the request with the real received date and priority. Replies in the same thread attach to the existing request as notes or status changes.
- [ ] Inbox for one-click approval at first; switch to auto-create after a dozen correct parses. Flag uncertain parses "check me".
- [ ] Speed clock on Sourcing cards (time since received, nothing sent).
- Needs: `ANTHROPIC_API_KEY` Supabase secret; Microsoft 365 or a forwarding address.

## Phase 2: calls log themselves
- [ ] Route RingCentral call-note emails through the same pipeline. Match by phone number; unknown numbers create a prospect and queue a SAFER check.
- [ ] Embedded RingCentral softphone with click-to-call.
- [ ] After-call form (ramps yes/no, rate, truck availability) writes evidence directly.
- [ ] Tag load-board posts with the request number so inbound calls match requests.
- Needs: RingCentral admin access; confirm plan features.

## Phase 3: bulk email outreach
- [ ] Ranked carrier shortlist per request (qualified, lane, last touch, price and response history).
- [ ] Templated bulk send from Leonard's mailbox, throttled, with a suppression list and unsubscribe link. Stamp each carrier "touched" per request.
- [ ] Replies come back through Phase 1; rate and ramp answers are extracted.
- [ ] Sending a quote moves the card to Quote sent; choosing a carrier moves it to Booked.
- Care: Canada's anti-spam law (consent or qualifying implied basis; verify with a lawyer). Send from a subdomain to protect shipmtx.com deliverability.

## Phase 4: call campaigns
- [ ] Call queue per request with script, disposition buttons and one-click next call (power dialer).
- [ ] Check whether RingCentral supports true auto-dialing on this plan; otherwise a separate tool.

## Phase 5: load-board posting
- [ ] Check Load Link / DAT API access. If none, a "copy post" panel for one-click pasting. Do not automate the website.

## Also
- [ ] Rate confirmation generator with Lyon's terms; sending it upgrades carrier evidence to tier 1.
- [ ] Blind-shipment guard (warn before seller or delivery details leave).
- [ ] Border and document checklist; block Delivered until complete. Modelled on the won-load flow seen on R0046: Matrix sends SCAC, PARS and POE; Lyon submits the customs broker's ITN intake form (BorderBuddy) with EPA tag, certificate of origin, commercial invoice and spec plate, and cc's the broker; Matrix then owes Lyon and the broker the planned pickup, border-crossing and delivery times (crossing time matters most).
- [ ] Won-load prompt: when a request moves to Booked, offer one click to draft the schedule email (pickup, crossing, delivery) to Andrew and the customs broker, and show a reminder on the card until it is sent.
- [ ] Pricing assistant from past loads.
- [ ] Driver check-call texts into the tracking log.
- [ ] Automatic status updates to Andrew.
- [ ] Scorecards: quote-to-book time, win rate, margin, carrier on-time and document record.
- [ ] Truck availability notes feed the shortlist.
- [ ] Duplicate detection on carriers.
