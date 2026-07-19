import mongoose from "mongoose";

export const PAYOUT_TYPE = Object.freeze({
  ADVANCE: "advance",
  WITHDRAWAL: "withdrawal",
});

export const PAYOUT_STATUS = Object.freeze({
  INITIATED: "initiated",
  PROCESSING: "processing",
  SUCCEEDED: "succeeded",
  FAILED: "failed",
  REJECTED: "rejected",
  CANCELLED: "cancelled",
});

const payoutSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    type: { type: String, enum: Object.values(PAYOUT_TYPE), required: true },
    status: {
      type: String,
      enum: Object.values(PAYOUT_STATUS),
      default: PAYOUT_STATUS.INITIATED,
      required: true,
    },
    amountPaise: {
      type: Number,
      required: true,
      min: 1,
      validate: Number.isSafeInteger,
    },
    idempotencyKey: { type: String, required: true, unique: true },
    providerReference: { type: String, default: null },
    failureReason: { type: String, default: null },
    completedAt: { type: Date, default: null },
    reversedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

payoutSchema.index(
  { providerReference: 1 },
  { unique: true, partialFilterExpression: { providerReference: { $type: "string" } } },
);
payoutSchema.index({ userId: 1, type: 1, createdAt: -1 });

export const Payout = mongoose.model("Payout", payoutSchema);
