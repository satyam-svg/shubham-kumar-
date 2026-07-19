import mongoose from "mongoose";
import { Brand } from "../models/Brand.js";
import { LedgerEntry, LEDGER_TYPE } from "../models/LedgerEntry.js";
import { Sale, SALE_STATUS } from "../models/Sale.js";
import { User } from "../models/User.js";
import { Wallet } from "../models/Wallet.js";
import { AppError, notFound } from "../utils/errors.js";
import { assertPaise } from "../utils/money.js";
import { inTransaction } from "../utils/transaction.js";

export async function createSale(input) {
  assertPaise(input.earningPaise);
  const [user, brand] = await Promise.all([
    User.exists({ _id: input.userId }),
    Brand.exists({ _id: input.brandId }),
  ]);
  if (!user) throw notFound("User");
  if (!brand) throw notFound("Brand");

  try {
    return await Sale.create({
      externalReference: input.externalReference,
      userId: input.userId,
      brandId: input.brandId,
      earningPaise: input.earningPaise,
    });
  } catch (error) {
    if (error?.code === 11000) {
      throw new AppError(409, "DUPLICATE_SALE", "Sale reference already exists");
    }
    throw error;
  }
}

export async function listSales(userId, status) {
  const query = { userId };
  if (status) query.status = status;
  return Sale.find(query).sort({ createdAt: -1 }).lean();
}

export async function reconcileSale(saleId, newStatus) {
  if (![SALE_STATUS.APPROVED, SALE_STATUS.REJECTED].includes(newStatus)) {
    throw new AppError(
      400,
      "INVALID_SALE_STATUS",
      "Reconciliation status must be approved or rejected",
    );
  }

  return inTransaction(async (session) => {
    const sale = await Sale.findById(saleId).session(session);
    if (!sale) throw notFound("Sale");

    if (sale.status !== SALE_STATUS.PENDING) {
      if (sale.status === newStatus) return sale;
      throw new AppError(
        409,
        "INVALID_STATE_TRANSITION",
        `Sale is already ${sale.status}`,
      );
    }

    const adjustment =
      newStatus === SALE_STATUS.APPROVED
        ? sale.earningPaise - sale.advanceAmountPaise
        : -sale.advanceAmountPaise;

    await LedgerEntry.create(
      [
        {
          userId: sale.userId,
          saleId: sale._id,
          type:
            newStatus === SALE_STATUS.APPROVED
              ? LEDGER_TYPE.APPROVED_SETTLEMENT
              : LEDGER_TYPE.REJECTED_ADJUSTMENT,
          amountPaise: adjustment,
          idempotencyKey: `reconciliation:${sale._id}`,
          metadata: { finalStatus: newStatus },
        },
      ],
      { session },
    );

    const walletResult = await Wallet.updateOne(
      { userId: sale.userId },
      { $inc: { balancePaise: adjustment } },
      { session },
    );
    if (walletResult.matchedCount !== 1) throw notFound("Wallet");

    sale.status = newStatus;
    sale.finalAdjustmentPaise = adjustment;
    sale.reconciledAt = new Date();
    await sale.save({ session });
    return sale;
  });
}

export function isObjectId(value) {
  return mongoose.isValidObjectId(value);
}
