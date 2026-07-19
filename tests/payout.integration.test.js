import mongoose from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { Brand } from "../src/models/Brand.js";
import { LedgerEntry } from "../src/models/LedgerEntry.js";
import { PayoutAllocation } from "../src/models/PayoutAllocation.js";
import { Sale } from "../src/models/Sale.js";
import { createUser, getWallet } from "../src/services/catalogService.js";
import {
  createAdvancePayout,
  createWithdrawal,
  updatePayoutStatus,
} from "../src/services/payoutService.js";
import { createSale, reconcileSale } from "../src/services/saleService.js";

let replSet;
let user;
let brand;

beforeAll(async () => {
  replSet = await MongoMemoryReplSet.create({
    replSet: { count: 1, storageEngine: "wiredTiger" },
  });
  await mongoose.connect(replSet.getUri());
});

afterAll(async () => {
  await mongoose.disconnect();
  await replSet.stop();
});

beforeEach(async () => {
  await mongoose.connection.dropDatabase();
  user = await createUser({ name: "John Doe", email: "john@example.com" });
  brand = await Brand.create({ name: "brand_1" });
});

async function addSale(reference, earningPaise = 4000) {
  return createSale({
    externalReference: reference,
    userId: user._id.toString(),
    brandId: brand._id.toString(),
    earningPaise,
  });
}

describe("advance payout and reconciliation", () => {
  test("implements the assignment's ₹68 final payout example", async () => {
    const sales = await Promise.all([
      addSale("ORDER-1"),
      addSale("ORDER-2"),
      addSale("ORDER-3"),
    ]);

    const advance = await createAdvancePayout(user._id, "advance:example");
    expect(advance.amountPaise).toBe(1200);
    expect(await PayoutAllocation.countDocuments()).toBe(3);

    await expect(
      createAdvancePayout(user._id, "advance:second-job"),
    ).rejects.toMatchObject({ code: "NO_ELIGIBLE_SALES" });

    await updatePayoutStatus(advance._id, "succeeded");
    await reconcileSale(sales[0]._id, "rejected");
    await reconcileSale(sales[1]._id, "approved");
    await reconcileSale(sales[2]._id, "approved");

    const wallet = await getWallet(user._id);
    expect(wallet.balancePaise).toBe(6800);

    const updated = await Sale.find({ userId: user._id }).sort({
      externalReference: 1,
    });
    expect(updated.map((sale) => sale.finalAdjustmentPaise)).toEqual([
      -400, 3600, 3600,
    ]);

    await reconcileSale(sales[1]._id, "approved");
    expect((await getWallet(user._id)).balancePaise).toBe(6800);
    expect(
      await LedgerEntry.countDocuments({
        idempotencyKey: `reconciliation:${sales[1]._id}`,
      }),
    ).toBe(1);
  });

  test("pays full earning when an approved sale had no advance", async () => {
    const sale = await addSale("NO-ADVANCE", 5000);
    await reconcileSale(sale._id, "approved");
    expect((await getWallet(user._id)).balancePaise).toBe(5000);
  });

  test("tracks rejected advance as a negative balance", async () => {
    const sale = await addSale("REJECTED");
    const advance = await createAdvancePayout(user._id, "advance:rejected");
    await updatePayoutStatus(advance._id, "succeeded");
    await reconcileSale(sale._id, "rejected");

    const wallet = await getWallet(user._id);
    expect(wallet.balancePaise).toBe(-400);
    expect(wallet.withdrawableBalancePaise).toBe(0);
  });
});

describe("withdrawal and failed payout recovery", () => {
  async function fundWallet(amountPaise = 10000) {
    const sale = await addSale(`FUND-${amountPaise}`, amountPaise);
    await reconcileSale(sale._id, "approved");
  }

  test("restores a failed payout exactly once and permits retry", async () => {
    await fundWallet();
    const payout = await createWithdrawal(user._id, 5000, "withdrawal:one");
    expect((await getWallet(user._id)).balancePaise).toBe(5000);

    await updatePayoutStatus(payout._id, "failed", "bank rejected transfer");
    expect((await getWallet(user._id)).balancePaise).toBe(10000);

    await updatePayoutStatus(payout._id, "failed", "duplicate webhook");
    expect((await getWallet(user._id)).balancePaise).toBe(10000);
    expect(
      await LedgerEntry.countDocuments({
        idempotencyKey: `payout-reversal:${payout._id}`,
      }),
    ).toBe(1);

    await expect(
      createWithdrawal(user._id, 5000, "withdrawal:retry"),
    ).resolves.toMatchObject({ amountPaise: 5000 });
  });

  test("blocks a second active withdrawal during the 24-hour window", async () => {
    await fundWallet();
    await createWithdrawal(user._id, 2000, "withdrawal:first");

    await expect(
      createWithdrawal(user._id, 2000, "withdrawal:second"),
    ).rejects.toMatchObject({ code: "WITHDRAWAL_COOLDOWN", statusCode: 429 });
  });

  test("returns the same payout for an idempotent retry", async () => {
    await fundWallet();
    const first = await createWithdrawal(user._id, 2000, "withdrawal:stable");
    const retry = await createWithdrawal(user._id, 2000, "withdrawal:stable");

    expect(retry._id.toString()).toBe(first._id.toString());
    expect((await getWallet(user._id)).balancePaise).toBe(8000);
  });
});
