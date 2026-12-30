# Plugin Party — username Lightning tip spec

Status: ready for implementation
Scope: tip from one Wavelength wallet to another by username
Out of scope: on-chain tips, custodial balances, a static Lightning address, phone push
Repo: https://github.com/avbuildasaur/plugin-party
SDK: @lightninglabs/wavelength-web and wavelength-react 0.2.1
Baseline: main

This spec is the contract. Do not redesign the rest of the app. Preserve current wallet create, unlock, restore, and quote-then-confirm send. Lightning is the only tip path.

## Honest constraint

Wavelength has no reusable receive address for Lightning. `receive()` must run inside the recipient's own browser wallet and returns a one-time BOLT-11 invoice. The app cannot mint that invoice for them, and it cannot store an address that anyone can pay later.

So this is realistic:

- Sender types a username and an amount in dollars.
- If the recipient has Plugin Party open and the wallet unlocked, their tab creates the invoice with no button press. The sender sees who, dollars, fee, and "this cannot be undone," then confirms with the wallet password. No address, no QR.
- If the recipient is not here, nothing is sent. The status says so.

This is not realistic, and must not be faked:

- A tip that completes while the recipient's tab is closed.
- Associating a username with a stored wallet address and paying that.
- Either person doing literally nothing, including not having the app open.

The tab limit stays. A note in the wallet says to leave the tab open. That is a status, not a paragraph about sweeps.

## Ship in this order

1. TIP-01 presence and tip request table.
2. TIP-02 username tip screen, dollars first.
3. TIP-03 auto-invoice on the recipient, pay on the sender.
4. TIP-04 hide on-chain from the tip path. Advanced only.
5. TIP-05 error sentences, min and max, tab status.
6. TIP-06 tests.

Do not ship TIP-03 before TIP-01. A tip with no presence check will sit forever.

## TIP-01 — Presence and tip requests

Priority: P0
Depends on: none

A user is "here" only while their wallet is unlocked and this tab has heartbeated in the last 20 seconds.

Add:

```sql
create table if not exists public.wallet_presence (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  last_seen timestamptz not null default now()
);

create table if not exists public.tip_requests (
  id uuid primary key default gen_random_uuid(),
  from_id uuid not null references public.profiles (id) on delete cascade,
  to_id uuid not null references public.profiles (id) on delete cascade,
  amount_sat integer not null check (amount_sat >= 100 and amount_sat <= 50000),
  status text not null default 'waiting' check (status in ('waiting', 'invoice_ready', 'paying', 'sent', 'failed', 'expired')),
  invoice text,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '10 minutes',
  check (from_id <> to_id)
);
```

Rules:
- Presence: the sender and the recipient may update only their own row.
- Tip request: sender inserts. Recipient may set invoice and move waiting to invoice_ready. Sender may move invoice_ready to paying, sent, or failed. Either may mark expired.
- Invoice is visible only to from_id and to_id.
- Enable realtime on tip_requests.
- Heartbeat every 15 seconds while the wallet phase is ready. Stop on lock or tab hide.

Acceptance:
- A second user cannot write the first user's presence.
- A tip request is not readable by anyone except the two parties.
- last_seen older than 20 seconds means not here.

## TIP-02 — Username tip screen

Priority: P0
Depends on: TIP-01

Entry points: the existing Tip button, and a "Tip a producer" field on the wallet page.

Screen, in this order, one column:
- Username. Resolve with the existing search_profiles. Show the display name when it matches one person. If none, "No producer with that name." If they have never created a wallet, "They haven't set up a wallet yet."
- Amount in dollars. Sats underneath, smaller, as "about N sats."
- Use a live BTC price if a fetch succeeds. If it fails, use the existing BTC_USD constant and label it "approximate."
- Reject under 100 sats or over 50,000 sats before any invoice is created. Say it in dollars: "Minimum is about $X. Maximum is about $Y."
- If they are not here: "Dave isn't on Plugin Party right now. Nothing was sent. Ask them to open My Wallet and leave the tab open, then try again."
- Do not show an address, a QR, or an invoice string.

Acceptance:
- Typing a real username shows that person.
- An amount under the floor never creates a tip request.
- An offline recipient never creates a payable invoice.

## TIP-03 — Auto-invoice and pay

Priority: P0
Depends on: TIP-02

When the recipient is here:
1. Sender inserts a tip_request in waiting.
2. Recipient's open wallet sees it, calls receive({ amountSat, memo: "Tip from {sender name}" }), writes the invoice, sets invoice_ready. No button on the recipient side.
3. Sender's wallet calls prepareSend({ invoice }). Show one confirm screen: who, dollars, sats in small type, fee in dollars and sats, and the line "This cannot be undone."
4. If the wallet is locked, the only extra field is the wallet password. Unlock, then the same confirm screen.
5. Confirm calls sendPrepared. One in-flight send. Ignore a second click.
6. On success, status sent. Recipient's activity moving to complete is received. Sender sees "Sent." Recipient sees "Received from {name}."
7. Invoice expires or quote expires: status expired, "That tip expired. Nothing left your wallet. Try again."

Do not cache the invoice in localStorage. Do not log it.

Acceptance:
- With both wallets unlocked, a tip completes with no address and no QR.
- Recipient never presses a receive button.
- Sender confirms once, with the password only if the wallet was locked.
- A second click does not send twice.
- An expired quote does not send.

## TIP-04 — Lightning only on the tip path

Priority: P0
Depends on: none

The tip path does not offer an on-chain address. Remove the bc1 address from the tip modal.

On My Wallet, the default view is balance, username tip, and the tab status. Boarding address, on-chain send, and sweep move under a closed "Advanced" disclosure. Do not delete those functions. Existing receive-address publishing can stay behind Advanced so current profiles do not break.

Acceptance:
- Tip modal has no address and no QR.
- A producer who never opens Advanced never sees boarding, VTXO, or sweep.
- Advanced still works for someone who already uses the on-chain address.

## TIP-05 — Status, limits, and error sentences

Priority: P0
Depends on: TIP-03

Wallet status line, always visible once the wallet exists:
- "Leave this tab open to send or receive. Closing it pauses the wallet."

Payment status a producer sees, and the one action:
- received: "Received from Dave."
- on the way: "On the way. Leave this tab open."
- failed: the mapped sentence, and "Try again."
- not here: "Dave isn't on Plugin Party right now. Nothing was sent."

Map Wavelength errors to one sentence. Never show the raw SDK message.
- not enough confirmed balance: "Not enough in the wallet yet."
- quote expired: "That quote expired. Review it again. Nothing was sent."
- invoice expired or receive failed: "Dave's wallet didn't answer in time. Nothing was sent."
- network or fetch failure: "Couldn't reach the bitcoin network. Try again."
- wrong password: "That password didn't unlock the wallet."
- above cap: "That's above the maximum for one tip."
- not mainnet: "This wallet is not on mainnet. No tip was sent."

Acceptance:
- The tab line is visible on My Wallet.
- A forced network error shows the mapped sentence, not the SDK text.
- An under-floor amount is rejected on the tip screen, before send.

## TIP-06 — Tests

Priority: P1
Depends on: TIP-03

Add tests that do not need a live wallet:
- Username resolves to one profile, or to none.
- Amount under 100 sats and over 50,000 sats is rejected.
- Quote older than expiresAtUnix is rejected.
- A second confirm while one send is in flight is ignored.
- A non-mainnet wallet cannot publish or send.
- Error mapper returns the producer sentence for each case above.

Acceptance:
- Those tests run in CI and fail the build if the checks regress.

## Files to touch

- supabase/schema.sql
- src/components/tip-button.tsx
- src/components/wave-setup.tsx
- src/components/wave-spend.tsx
- src/lib/remote.ts
- a new src/lib/tip-request.ts
- a new src/lib/wave-errors.ts

Do not put a service role key in the client. Do not log invoices, seeds, or passwords.

## Must keep working

- Wallet create, the seed check, unlock, and restore.
- Quote-then-confirm for any send that remains under Advanced.
- Mainnet gate. No signet address or invoice is published or paid.
- Existing Tip button still opens. It now starts the username flow instead of a QR.
- Job board, sounds, and sign-in are unchanged.

## Gaps that remain

- The recipient must have My Wallet open and unlocked. A closed tab cannot receive. The status says so. Do not build a workaround that holds their money.
- There is still no static Lightning address behind a username. Do not store a bc1 and call it Lightning.
- Dollars are an estimate. The confirm screen is the amount that will actually send.
- A tip dies after 10 minutes if the recipient never appears. Nothing is taken from the sender in that case.
- This does not fix the wallet dying when the tab closes. It only tells the truth about it.

## Done when

- Two test accounts, both with My Wallet open and unlocked, can tip by username.
- The sender sees who, a dollar amount, a fee, and "This cannot be undone," and confirms with the wallet password if locked.
- The recipient presses nothing and sees "Received."
- No address or QR appears on that path.
- If the recipient's tab is closed, nothing is sent and the sender is told they aren't here.
- The tab warning is visible.
- An under-floor amount is rejected before send.
- Raw Wavelength errors do not reach the screen.
