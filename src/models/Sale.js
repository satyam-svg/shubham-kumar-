import mongoose from "mongoose";

export const SALE_STATUS = Object.freeze({
  PENDING: "pending",
  APPROVED: "approved",
  REJECTED: "rejected",
});

export const ADVANCE_STATUS = Object.freeze({
  NOT_GRANTED: "not_granted",
  GRANTED: "granted",
  TRANSFERRED: "transferred",
  RECOVERABLE: "recoverable",
});

const saleSchema = new mongoose.Schema(
  {
    externalReference: { type: String, required: true, unique: true, trim: true },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    brandId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Brand",
      required: true,
      index: true,
    },
    status: {
      type: String,
      enum: Object.values(SALE_STATUS),
      default: SALE_STATUS.PENDING,
      required: true,
    },
    earningPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: Number.isSafeInteger,
    },
    advanceAmountPaise: {
      type: Number,
      default: 0,
      min: 0,
      validate: Number.isSafeInteger,
    },
    advanceStatus: {
      type: String,
      enum: Object.values(ADVANCE_STATUS),
      default: ADVANCE_STATUS.NOT_GRANTED,
      required: true,
    },
    advanceGrantedAt: { type: Date, default: null },
    finalAdjustmentPaise: {
      type: Number,
      default: null,
      validate: {
        validator: (value) => value === null || Number.isSafeInteger(value),
        message: "Final adjustment must be integer paise",
      },
    },
    reconciledAt: { type: Date, default: null },
  },
  { timestamps: true },
);

saleSchema.index({ userId: 1, status: 1 });
saleSchema.index({ status: 1, advanceStatus: 1 });

export const Sale = mongoose.model("Sale", saleSchema);
