import { Brand } from "../models/Brand.js";
import { User } from "../models/User.js";
import { Wallet } from "../models/Wallet.js";
import { AppError, notFound } from "../utils/errors.js";
import { inTransaction } from "../utils/transaction.js";

export async function createUser(input) {
  return inTransaction(async (session) => {
    const [user] = await User.create([input], { session });
    await Wallet.create([{ userId: user._id, balancePaise: 0 }], { session });
    return user;
  });
}

export async function createBrand(input) {
  return Brand.create(input);
}

export async function getWallet(userId) {
  const wallet = await Wallet.findOne({ userId }).lean();
  if (!wallet) throw notFound("Wallet");
  return {
    ...wallet,
    withdrawableBalancePaise: Math.max(wallet.balancePaise, 0),
    balanceRupees: (wallet.balancePaise / 100).toFixed(2),
  };
}

export function translateDuplicateKey(error, resource) {
  if (error?.code === 11000) {
    throw new AppError(409, "DUPLICATE_RESOURCE", `${resource} already exists`);
  }
  throw error;
}
