import crypto from "node:crypto";
import { LedgerEntry, LEDGER_TYPE } from "../models/LedgerEntry.js";
import {
  Payout,
  PAYOUT_STATUS,
  PAYOUT_TYPE,
} from "../models/Payout.js";
import { PayoutAllocation } from "../models/PayoutAllocation.js";
import { ADVANCE_STATUS, Sale, SALE_STATUS } from "../models/Sale.js";
import { Wallet } from "../models/Wallet.js";
import { AppError, notFound } from "../utils/errors.js";
import { assertPaise, calculateAdvance } from "../utils/money.js";
import { inTransaction } from "../utils/transaction.js";

const FAILURE_STATUSES = [
  PAYOUT_STATUS.FAILED,
  PAYOUT_STATUS.REJECTED,
  PAYOUT_STATUS.CANCELLED,
];
const FINAL_STATUSES = [PAYOUT_STATUS.SUCCEEDED, ...FAILURE_STATUSES];

export async function createAdvancePayout(
  userId,
  idempotencyKey = `advance:${userId}:${crypto.randomUUID()}`,
) {
  return inTransaction(async (session) => {
    const existing = await Payout.findOne({ idempotencyKey }).session(session);
    if (existing) return existing;

    const sales = await Sale.find({
      userId,
      status: SALE_STATUS.PENDING,
      advanceStatus: ADVANCE_STATUS.NOT_GRANTED,
      earningPaise: { $gte: 10 },
    }).session(session);

    if (sales.length === 0) {
      throw new AppError(
        409,
        "NO_ELIGIBLE_SALES",
        "No pending sales are eligible for an advance",
      );
    }

    const allocations = sales.map((sale) => ({
      sale,
      amountPaise: calculateAdvance(sale.earningPaise),
    }));
    const total = allocations.reduce((sum, item) => sum + item.amountPaise, 0);

    const [payout] = await Payout.create(
      [
        {
          userId,
          type: PAYOUT_TYPE.ADVANCE,
          amountPaise: total,
          idempotencyKey,
        },
      ],
      { session },
    );

    await PayoutAllocation.insertMany(
      allocations.map(({ sale, amountPaise }) => ({
        payoutId: payout._id,
        saleId: sale._id,
        type: "advance",
        amountPaise,
      })),
      { session },
    );

    for (const { sale, amountPaise } of allocations) {
      sale.advanceAmountPaise = amountPaise;
      sale.advanceStatus = ADVANCE_STATUS.GRANTED;
      sale.advanceGrantedAt = new Date();
      await sale.save({ session });
    }

    await LedgerEntry.insertMany(
      [
        {
          userId,
          payoutId: payout._id,
          type: LEDGER_TYPE.ADVANCE_CREDIT,
          amountPaise: total,
          idempotencyKey: `advance-credit:${payout._id}`,
        },
        {
          userId,
          payoutId: payout._id,
          type: LEDGER_TYPE.PAYOUT_DEBIT,
          amountPaise: -total,
          idempotencyKey: `payout-debit:${payout._id}`,
        },
      ],
      { session },
    );

    const wallet = await Wallet.findOne({ userId }).session(session);
    if (!wallet) throw notFound("Wallet");
    return payout;
  });
}

export async function createWithdrawal(userId, amountPaise, idempotencyKey) {
  assertPaise(amountPaise, { allowZero: false });
  if (!idempotencyKey) {
    throw new AppError(400, "IDEMPOTENCY_KEY_REQUIRED", "Idempotency-Key is required");
  }

  return inTransaction(async (session) => {
    const existing = await Payout.findOne({ idempotencyKey }).session(session);
    if (existing) {
      if (
        existing.userId.toString() !== userId.toString() ||
        existing.amountPaise !== amountPaise
      ) {
        throw new AppError(
          409,
          "IDEMPOTENCY_KEY_REUSED",
          "Idempotency key was used for a different request",
        );
      }
      return existing;
    }

    const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const recent = await Payout.findOne({
      userId,
      type: PAYOUT_TYPE.WITHDRAWAL,
      status: {
        $in: [
          PAYOUT_STATUS.INITIATED,
          PAYOUT_STATUS.PROCESSING,
          PAYOUT_STATUS.SUCCEEDED,
        ],
      },
      createdAt: { $gt: cutoff },
    })
      .sort({ createdAt: -1 })
      .session(session);
    if (recent) {
      throw new AppError(
        429,
        "WITHDRAWAL_COOLDOWN",
        "Only one withdrawal is allowed every 24 hours",
        {
          nextAllowedAt: new Date(
            recent.createdAt.getTime() + 24 * 60 * 60 * 1000,
          ),
        },
      );
    }

    const wallet = await Wallet.findOneAndUpdate(
      { userId, balancePaise: { $gte: amountPaise } },
      { $inc: { balancePaise: -amountPaise } },
      { returnDocument: "after", session },
    );
    if (!wallet) {
      throw new AppError(
        409,
        "INSUFFICIENT_BALANCE",
        "Withdrawable balance is insufficient",
      );
    }

    const [payout] = await Payout.create(
      [
        {
          userId,
          type: PAYOUT_TYPE.WITHDRAWAL,
          amountPaise,
          idempotencyKey,
        },
      ],
      { session },
    );
    await LedgerEntry.create(
      [
        {
          userId,
          payoutId: payout._id,
          type: LEDGER_TYPE.PAYOUT_DEBIT,
          amountPaise: -amountPaise,
          idempotencyKey: `payout-debit:${payout._id}`,
        },
      ],
      { session },
    );
    return payout;
  });
}

export async function markPayoutProcessing(payoutId, providerReference) {
  const payout = await Payout.findOneAndUpdate(
    { _id: payoutId, status: PAYOUT_STATUS.INITIATED },
    { $set: { status: PAYOUT_STATUS.PROCESSING, providerReference } },
    { returnDocument: "after" },
  );
  if (!payout) throw notFound("Initiated payout");
  return payout;
}

export async function updatePayoutStatus(
  payoutId,
  newStatus,
  failureReason = null,
) {
  if (![PAYOUT_STATUS.PROCESSING, ...FINAL_STATUSES].includes(newStatus)) {
    throw new AppError(400, "INVALID_PAYOUT_STATUS", "Unsupported payout status");
  }

  return inTransaction(async (session) => {
    const payout = await Payout.findById(payoutId).session(session);
    if (!payout) throw notFound("Payout");
    if (payout.status === newStatus) return payout;
    if (FINAL_STATUSES.includes(payout.status)) {
      throw new AppError(
        409,
        "INVALID_STATE_TRANSITION",
        `Payout is already ${payout.status}`,
      );
    }

    payout.status = newStatus;
    payout.failureReason = failureReason;

    if (FINAL_STATUSES.includes(newStatus)) {
      payout.completedAt = new Date();
    }

    const allocations =
      payout.type === PAYOUT_TYPE.ADVANCE
        ? await PayoutAllocation.find({ payoutId: payout._id }).session(session)
        : [];
    const saleIds = allocations.map((allocation) => allocation.saleId);

    if (newStatus === PAYOUT_STATUS.SUCCEEDED && saleIds.length > 0) {
      await Sale.updateMany(
        { _id: { $in: saleIds } },
        { $set: { advanceStatus: ADVANCE_STATUS.TRANSFERRED } },
        { session },
      );
    }

    if (FAILURE_STATUSES.includes(newStatus) && !payout.reversedAt) {
      await LedgerEntry.create(
        [
          {
            userId: payout.userId,
            payoutId: payout._id,
            type: LEDGER_TYPE.PAYOUT_REVERSAL,
            amountPaise: payout.amountPaise,
            idempotencyKey: `payout-reversal:${payout._id}`,
            metadata: { reason: failureReason, status: newStatus },
          },
        ],
        { session },
      );
      await Wallet.updateOne(
        { userId: payout.userId },
        { $inc: { balancePaise: payout.amountPaise } },
        { session },
      );
      payout.reversedAt = new Date();

      if (saleIds.length > 0) {
        await Sale.updateMany(
          { _id: { $in: saleIds } },
          { $set: { advanceStatus: ADVANCE_STATUS.RECOVERABLE } },
          { session },
        );
      }
    }

    await payout.save({ session });
    return payout;
  });
}

export async function listPayouts(userId) {
  return Payout.find({ userId }).sort({ createdAt: -1 }).lean();
}
