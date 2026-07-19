import mongoose from "mongoose";

export const LEDGER_TYPE = Object.freeze({
  ADVANCE_CREDIT: "advance_credit",
  PAYOUT_DEBIT: "payout_debit",
  APPROVED_SETTLEMENT: "approved_settlement",
  REJECTED_ADJUSTMENT: "rejected_adjustment",
  PAYOUT_REVERSAL: "payout_reversal",
});

const ledgerEntrySchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    saleId: { type: mongoose.Schema.Types.ObjectId, ref: "Sale", default: null },
    payoutId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Payout",
      default: null,
    },
    type: { type: String, enum: Object.values(LEDGER_TYPE), required: true },
    amountPaise: {
      type: Number,
      required: true,
      validate: Number.isSafeInteger,
    },
    idempotencyKey: { type: String, required: true, unique: true },
    metadata: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { timestamps: true },
);

ledgerEntrySchema.index({ userId: 1, createdAt: -1 });

for (const method of ["updateOne", "updateMany", "findOneAndUpdate", "deleteOne", "deleteMany"]) {
  ledgerEntrySchema.pre(method, function preventLedgerMutation() {
    throw new Error("Ledger entries are immutable");
  });
}

export const LedgerEntry = mongoose.model("LedgerEntry", ledgerEntrySchema);
