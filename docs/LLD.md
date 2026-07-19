# Low-Level Design

## 1. Scope and assumptions

The system records affiliate sales, grants a 10% advance for pending sales, settles approved/rejected sales, lets users withdraw available funds, and restores failed payouts.

Assumptions:

- One currency (INR) is used; all persisted amounts are integer paise.
- `pending -> approved|rejected` is the only normal sale transition.
- An advance is an entitlement allocated once. If its transfer fails, the amount becomes recoverable in the wallet rather than being granted again by the job.
- Negative wallet balances are liabilities. They cannot be withdrawn and are offset by future approved earnings.
- Failed/rejected/cancelled withdrawals are reversed and do not count against the 24-hour limit.
- The payment provider is asynchronous. A network timeout is treated as unknown/processing, not failure.

## 2. Components

```mermaid
flowchart TB
    subgraph HTTP
      R[Express routes]
      M[Auth / validation / error middleware]
    end
    subgraph Domain
      SS[Sale service]
      PS[Payout service]
      JS[Advance job service]
    end
    subgraph Persistence
      Sales[(sales)]
      Wallets[(wallets)]
      Payouts[(payouts)]
      Allocations[(payoutAllocations)]
      Ledger[(ledgerEntries)]
    end
    Provider[Payment provider]

    R --> M
    M --> SS
    M --> PS
    M --> JS
    SS --> Sales
    SS --> Wallets
    SS --> Ledger
    PS --> Payouts
    PS --> Allocations
    PS --> Wallets
    PS --> Ledger
    JS --> Provider
```

## 3. Data model

```mermaid
erDiagram
    USER ||--|| WALLET : owns
    USER ||--o{ SALE : earns
    BRAND ||--o{ SALE : attributes
    USER ||--o{ PAYOUT : receives
    USER ||--o{ LEDGER_ENTRY : owns
    PAYOUT ||--o{ PAYOUT_ALLOCATION : contains
    SALE ||--o| PAYOUT_ALLOCATION : advance
    SALE ||--o{ LEDGER_ENTRY : settles
    PAYOUT ||--o{ LEDGER_ENTRY : moves
```

### User

- `_id`
- `name`
- `email` (unique)
- timestamps

### Brand

- `_id`
- `name` (unique)
- timestamps

### Sale

- `externalReference` (unique)
- `userId`, `brandId`
- `status`: pending, approved, rejected
- `earningPaise`
- `advanceAmountPaise`
- `advanceStatus`: not_granted, granted, transferred, recoverable
- `advanceGrantedAt`
- `finalAdjustmentPaise`, `reconciledAt`

Indexes:

- unique `externalReference`
- `{ userId, status }`
- `{ status, advanceStatus }`

### Wallet

- unique `userId`
- `balancePaise`

The wallet is a transactionally maintained balance projection. The ledger remains the audit source.

### Payout

- `userId`
- `type`: advance, withdrawal
- `status`: initiated, processing, succeeded, failed, rejected, cancelled
- `amountPaise`
- unique `idempotencyKey`
- unique non-null `providerReference`
- `failureReason`, `completedAt`, `reversedAt`

### PayoutAllocation

- `payoutId`
- `saleId`
- `type`: advance
- `amountPaise`

The unique `{ saleId, type }` index is the hard guarantee that a sale receives one advance entitlement.

### LedgerEntry

- `userId`
- optional `saleId`, `payoutId`
- `type`
- signed `amountPaise`
- unique `idempotencyKey`
- metadata and timestamp

Ledger entries cannot be edited or deleted through the model. Corrections use compensating entries.

## 4. State machines

```mermaid
stateDiagram-v2
    [*] --> Pending
    Pending --> Approved
    Pending --> Rejected
```

```mermaid
stateDiagram-v2
    [*] --> Initiated
    Initiated --> Processing
    Initiated --> Succeeded
    Initiated --> Failed
    Initiated --> Rejected
    Initiated --> Cancelled
    Processing --> Succeeded
    Processing --> Failed
    Processing --> Rejected
    Processing --> Cancelled
```

Final payout statuses are immutable. Repeated delivery of the same final status is a successful no-op.

## 5. Advance workflow

```mermaid
sequenceDiagram
    participant J as Advance Job
    participant D as MongoDB
    participant P as Provider
    participant W as Webhook

    J->>D: Begin transaction
    J->>D: Find pending + not_granted sales
    J->>D: Create payout and unique allocations
    J->>D: Write +advance and -payout ledger entries
    J->>D: Mark sales granted
    J->>D: Commit
    J->>P: Initiate payout with idempotency key
    P-->>J: processing + provider reference
    P->>W: succeeded / failed
    W->>D: Apply final status transactionally
```

For each sale:

```text
advancePaise = floor(earningPaise * 10 / 100)
```

The advance credit and external payout debit net to zero in the wallet. On transfer failure, a reversal credits the amount back to the wallet.

## 6. Reconciliation

The transaction reads a pending sale and calculates:

```text
approved adjustment = earningPaise - advanceAmountPaise
rejected adjustment = -advanceAmountPaise
```

It then writes one uniquely keyed ledger entry, increments the wallet, and changes the sale state. A retry with the same final state returns the existing result; a different final state returns conflict.

Example:

```text
3 x ₹40 pending
advance = 3 x ₹4 = ₹12
rejected adjustment = -₹4
approved adjustments = ₹36 + ₹36
final wallet = ₹68
```

## 7. Withdrawal and cooldown

The withdrawal transaction:

1. Returns an existing payout if the idempotency key matches the same request.
2. Rejects an active/succeeded withdrawal newer than 24 hours.
3. Atomically changes the wallet only when `balancePaise >= amountPaise`.
4. Creates the payout and debit ledger entry.
5. Commits before contacting the provider.

The wallet write creates contention between concurrent requests. On a transaction retry, the cooldown and balance are evaluated again.

## 8. Failed payout recovery

For failed, rejected, or cancelled status:

1. Lock/read the payout in a transaction.
2. If `reversedAt` exists, return without changing money.
3. Insert `payout-reversal:{payoutId}` ledger entry.
4. Increment wallet by the payout amount.
5. Set final status, `completedAt`, and `reversedAt`.
6. For an advance, mark allocated sales `recoverable`.

Both `reversedAt` and the unique ledger idempotency key protect against duplicate webhooks.

## 9. Consistency and concurrency

- MongoDB transactions guarantee all-or-nothing multi-document updates.
- Unique indexes are the final concurrency guard, not application-level checks.
- Conditional wallet updates prevent overdrafts.
- Provider idempotency keys prevent duplicate external transfers.
- External calls never occur inside database transactions.
- A provider timeout remains processing until a webhook or provider query resolves it.

## 10. Error handling

Errors use a stable envelope:

```json
{
  "error": {
    "code": "WITHDRAWAL_COOLDOWN",
    "message": "Only one withdrawal is allowed every 24 hours",
    "details": {
      "nextAllowedAt": "2026-07-20T10:00:00.000Z"
    }
  }
}
```

Important HTTP statuses:

- `400`: invalid input or identifier
- `401`: invalid admin API key
- `404`: missing resource
- `409`: duplicate, invalid transition, or insufficient balance
- `429`: withdrawal cooldown

## 11. Trade-offs

### MongoDB versus relational storage

MongoDB fits the requested stack and supports ACID transactions on replica sets. A relational database would make financial constraints and reporting more natural, but the immutable ledger, transactions, and unique indexes preserve the key invariants here.

### Cached wallet versus ledger-only balance

Summing ledger entries on every withdrawal is auditable but expensive. The wallet is a fast projection updated in the same transaction. A production reconciliation task should periodically compare wallet balances with ledger sums.

### Modular monolith versus microservices

A modular monolith keeps local transactions and deployment simple for this scope. Services can later be separated around sales, ledger, and provider boundaries if volume or team ownership requires it.

### Synchronous dispatch versus outbox

This implementation commits payout intent, then calls the provider. Production should use a transactional outbox and queue to guarantee eventual dispatch after process crashes.

## 12. Security and production extensions

- Replace API-key admin auth with authenticated users and RBAC.
- Verify signed provider webhooks and persist unique provider event IDs.
- Encrypt sensitive provider/account data.
- Add request tracing, audit actors, metrics, and alerts.
- Add pagination and retention policies.
- Add an outbox, dead-letter queue, provider status reconciliation, and scheduled ledger checks.
