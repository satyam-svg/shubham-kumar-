import mongoose from "mongoose";

const walletSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      unique: true,
      index: true,
    },
    balancePaise: {
      type: Number,
      required: true,
      default: 0,
      validate: Number.isSafeInteger,
    },
  },
  { timestamps: true },
);

export const Wallet = mongoose.model("Wallet", walletSchema);
