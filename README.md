# User Payout Management System

Production-oriented low-level design and working Node.js implementation for affiliate sale advances, reconciliation, withdrawals, and failed payout recovery.

## Features

- Every sale starts as `pending`.
- One 10% advance entitlement per eligible pending sale.
- Idempotent advance jobs backed by a unique database constraint.
- Approved settlement: `earning - advance`.
- Rejected adjustment: `-advance`.
- One active/successful withdrawal per user every 24 hours.
- Failed, rejected, or cancelled payouts are restored exactly once.
- Integer-paise money representation, immutable ledger, and MongoDB transactions.
- Mock payment provider, Swagger UI, seed/demo scripts, and Jest tests.

## Technology

JavaScript, Node.js, Express, MongoDB, Mongoose, Zod, Jest, Supertest, Swagger/OpenAPI, Pino, ESLint, and Prettier.

## Architecture

```mermaid
flowchart LR
    C[User / Admin / Job] --> API[Express REST API]
    API --> V[Zod validation]
    V --> S[Domain services]
    S --> DB[(MongoDB replica set)]
    S --> P[Payment provider]
    P --> W[Webhook]
    W --> S
```

The code is a modular monolith. Controllers/routes only handle HTTP concerns; services own business rules and transaction boundaries. See [docs/LLD.md](docs/LLD.md) for the full design.

## Requirements

- Node.js 20+
- MongoDB Atlas, or a local MongoDB replica set

MongoDB transactions do **not** work on a standalone local `mongod`. Atlas provides a replica set by default. Tests start an in-memory replica set automatically.

## Setup

```bash
npm install
cp .env.example .env
```

Set `MONGODB_URI` and `ADMIN_API_KEY` in `.env`, then:

```bash
npm run seed
npm run dev
```

- API: `http://localhost:3000/api/v1`
- Swagger UI: `http://localhost:3000/api-docs`

## Commands

```bash
npm run dev            # development server
npm start              # production-style server
npm run seed           # create John Doe and three brands
npm run advance-job    # process all eligible pending sales
npm run demo           # prove the assignment's ₹68 example
npm test               # unit and integration tests
npm run test:coverage
npm run lint
```

## Assignment example

Three pending sales each earn ₹40. The advance job allocates ₹4 to each sale and transfers ₹12.

| Sale | Result | Earning | Advance | Final adjustment |
|---|---|---:|---:|---:|
| 1 | Rejected | ₹40 | ₹4 | -₹4 |
| 2 | Approved | ₹40 | ₹4 | ₹36 |
| 3 | Approved | ₹40 | ₹4 | ₹36 |

Final payout: `-₹4 + ₹36 + ₹36 = ₹68`.

The user receives ₹80 overall: ₹12 advance plus ₹68 final payout, equal to the two approved ₹40 sales.

## Main API flow

1. `POST /users` creates a user and wallet.
2. `POST /brands` creates a brand.
3. `POST /sales` records a pending sale.
4. `POST /admin/jobs/advance-payouts` grants one advance per eligible sale.
5. `POST /webhooks/payment-provider` confirms payout success or failure.
6. `POST /admin/sales/:id/reconcile` approves or rejects a sale.
7. `GET /users/:id/wallet` returns balance and withdrawable balance.
8. `POST /users/:id/withdrawals` requests a withdrawal.
9. A failed payout webhook restores the reserved amount exactly once.

Admin endpoints accept `x-admin-api-key`. Withdrawal requests require an `Idempotency-Key`.

## Example requests

Create a pending sale:

```bash
curl -X POST http://localhost:3000/api/v1/sales \
  -H "Content-Type: application/json" \
  -d '{
    "externalReference": "ORDER-1001",
    "userId": "<user-id>",
    "brandId": "<brand-id>",
    "earningPaise": 4000
  }'
```

Reconcile it:

```bash
curl -X POST http://localhost:3000/api/v1/admin/sales/<sale-id>/reconcile \
  -H "Content-Type: application/json" \
  -H "x-admin-api-key: <your-key>" \
  -d '{"status":"approved"}'
```

Withdraw:

```bash
curl -X POST http://localhost:3000/api/v1/users/<user-id>/withdrawals \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: withdrawal-001" \
  -d '{"amountPaise":6800}'
```

Simulate provider failure:

```bash
curl -X POST http://localhost:3000/api/v1/webhooks/payment-provider \
  -H "Content-Type: application/json" \
  -d '{
    "payoutId": "<payout-id>",
    "status": "failed",
    "failureReason": "Bank rejected transfer"
  }'
```

## Important decisions

- **Integer paise:** avoids floating-point errors.
- **Ledger plus cached wallet:** the ledger is the immutable audit trail; the wallet supports fast balance checks.
- **Transactions:** sale, payout, wallet, allocation, and ledger changes commit together.
- **Unique indexes:** enforce one advance allocation per sale and one financial effect per idempotency key.
- **Negative balances:** rejected advances become user liabilities and offset future earnings; only `max(balance, 0)` is withdrawable.
- **Provider calls after commit:** avoids holding database transactions open during network calls.
- **Failed withdrawal retry:** failed/rejected/cancelled withdrawals are reversed and excluded from the 24-hour cooldown.

## Project layout

```text
src/
  config/       database and OpenAPI configuration
  middleware/   validation, authentication, error handling
  models/       Mongoose schemas and indexes
  providers/    mock payment-provider boundary
  routes/       REST endpoints
  services/     business rules and transactions
  utils/        errors, money, transaction helper
scripts/        seed, demo, and advance-job runners
tests/          unit, API, and replica-set integration tests
docs/           LLD and API details
```

## Production improvements

- Verify provider webhook signatures and store webhook event IDs.
- Use an outbox pattern and queue for reliable provider dispatch.
- Add authentication/RBAC instead of the assignment-level admin API key.
- Reconcile unknown provider timeouts by querying the provider.
- Add metrics, tracing, alerting, pagination, and ledger reconciliation jobs.
# shubham-kumar-
