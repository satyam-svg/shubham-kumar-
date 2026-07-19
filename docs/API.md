# API Reference

Interactive OpenAPI documentation is available at `/api-docs` while the server is running. All application endpoints are prefixed with `/api/v1`.

## Public/application endpoints

| Method | Path | Purpose |
|---|---|---|
| GET | `/health` | Health check |
| POST | `/users` | Create a user and empty wallet |
| POST | `/sales` | Record a pending affiliate sale |
| GET | `/users/:id/sales` | List user sales; optional `status` query |
| GET | `/users/:id/wallet` | Read balance and withdrawable balance |
| GET | `/users/:id/ledger` | Read immutable ledger history |
| GET | `/users/:id/payouts` | List user payouts |
| POST | `/users/:id/withdrawals` | Create an idempotent withdrawal |

Withdrawal requests require an `Idempotency-Key` header.

## Admin endpoints

| Method | Path | Purpose |
|---|---|---|
| POST | `/brands` | Create a brand |
| POST | `/users/:id/advance-payouts` | Grant eligible advances for one user |
| POST | `/admin/jobs/advance-payouts` | Run the advance job for all users |
| POST | `/admin/sales/:id/reconcile` | Approve or reject a pending sale |

When `ADMIN_API_KEY` is configured, send it as `x-admin-api-key`.

## Provider webhook

`POST /webhooks/payment-provider`

```json
{
  "payoutId": "507f1f77bcf86cd799439011",
  "status": "failed",
  "failureReason": "Destination bank rejected transfer"
}
```

Accepted statuses are `processing`, `succeeded`, `failed`, `rejected`, and `cancelled`. Delivery of the same status more than once is idempotent.

## Amount convention

All request and response amounts use integer paise:

```json
{
  "earningPaise": 4050
}
```

This means ₹40.50. Rupee strings are returned only as display helpers on wallet responses.
