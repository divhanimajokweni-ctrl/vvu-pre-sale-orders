# What we keep — and what we never keep

## Single ID
Your WhatsApp number is the single primary ID for pilot membership, payments,
and entitlements. One phone = one customer. If a number changes, the row is
migrated — never duplicated.

## Payments
Every payment requires an idempotency key (phone + payment reference + amount)
and a signed WORM receipt before any entitlement activates. Fail-closed: if
there is no receipt, the entitlement shows ABSENT — never marked as paid.
Duplicate payment notifications return the first receipt.

## Clickwrap
Document downloads log time and IP against the clickwrap agreement shown
before download. That click is the record of agreement to the NDA terms.

## What we never do
- No selling of data.
- No email/name matching — phone only.
- No fabricated payment states.
