import crypto from "node:crypto";

/**
 * A deterministic boundary for a real Razorpay/Stripe integration.
 * Final status is intentionally delivered through the webhook endpoint.
 */
export class MockPaymentProvider {
  async initiate({ payoutId, amountPaise, idempotencyKey }) {
    return {
      payoutId,
      amountPaise,
      idempotencyKey,
      providerReference: `mock_${crypto.randomUUID()}`,
      status: "processing",
    };
  }
}

export const paymentProvider = new MockPaymentProvider();
