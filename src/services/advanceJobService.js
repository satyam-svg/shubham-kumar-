import { Payout } from "../models/Payout.js";
import { ADVANCE_STATUS, Sale, SALE_STATUS } from "../models/Sale.js";
import { paymentProvider } from "../providers/mockPaymentProvider.js";
import {
  createAdvancePayout,
  markPayoutProcessing,
} from "./payoutService.js";

export async function initiateWithProvider(payout) {
  const providerResult = await paymentProvider.initiate({
    payoutId: payout._id.toString(),
    amountPaise: payout.amountPaise,
    idempotencyKey: payout.idempotencyKey,
  });
  return markPayoutProcessing(payout._id, providerResult.providerReference);
}

export async function runAdvancePayoutJob() {
  const userIds = await Sale.distinct("userId", {
    status: SALE_STATUS.PENDING,
    advanceStatus: ADVANCE_STATUS.NOT_GRANTED,
    earningPaise: { $gte: 10 },
  });
  const results = [];

  for (const userId of userIds) {
    try {
      const payout = await createAdvancePayout(userId);
      results.push(await initiateWithProvider(payout));
    } catch (error) {
      results.push({
        userId,
        error: error.code ?? error.message,
      });
    }
  }
  return results;
}

export async function getPayout(payoutId) {
  return Payout.findById(payoutId).lean();
}
