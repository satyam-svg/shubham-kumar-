import mongoose from "mongoose";

const payoutAllocationSchema = new mongoose.Schema(
  {
    payoutId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Payout",
      required: true,
      index: true,
    },
    saleId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Sale",
      required: true,
    },
    type: { type: String, enum: ["advance"], required: true },
    amountPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: Number.isSafeInteger,
    },
  },
  { timestamps: true },
);

payoutAllocationSchema.index({ saleId: 1, type: 1 }, { unique: true });

export const PayoutAllocation = mongoose.model(
  "PayoutAllocation",
  payoutAllocationSchema,
);
