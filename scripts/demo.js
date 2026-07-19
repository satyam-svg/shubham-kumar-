import "dotenv/config";
import crypto from "node:crypto";
import { connectDatabase, disconnectDatabase } from "../src/config/database.js";
import { Brand } from "../src/models/Brand.js";
import { Sale } from "../src/models/Sale.js";
import { createUser, getWallet } from "../src/services/catalogService.js";
import {
  createAdvancePayout,
  updatePayoutStatus,
} from "../src/services/payoutService.js";
import { createSale, reconcileSale } from "../src/services/saleService.js";

await connectDatabase();
const suffix = crypto.randomUUID().slice(0, 8);
const user = await createUser({
  name: "John Doe Demo",
  email: `john.${suffix}@example.com`,
});
const brand = await Brand.findOneAndUpdate(
  { name: "brand_1" },
  { $setOnInsert: { name: "brand_1" } },
  { upsert: true, returnDocument: "after" },
);

const sales = [];
for (let index = 1; index <= 3; index += 1) {
  sales.push(
    await createSale({
      externalReference: `DEMO-${suffix}-${index}`,
      userId: user._id.toString(),
      brandId: brand._id.toString(),
      earningPaise: 4000,
    }),
  );
}

const advance = await createAdvancePayout(
  user._id,
  `demo-advance:${suffix}`,
);
await updatePayoutStatus(advance._id, "succeeded");
await reconcileSale(sales[0]._id, "rejected");
await reconcileSale(sales[1]._id, "approved");
await reconcileSale(sales[2]._id, "approved");

const wallet = await getWallet(user._id);
const reconciledSales = await Sale.find({ userId: user._id }).lean();

console.log(
  JSON.stringify(
    {
      advancePaidPaise: advance.amountPaise,
      adjustmentsPaise: reconciledSales.map(
        (sale) => sale.finalAdjustmentPaise,
      ),
      finalPayoutPaise: wallet.balancePaise,
      expectedFinalPayoutPaise: 6800,
      result: wallet.balancePaise === 6800 ? "PASS" : "FAIL",
    },
    null,
    2,
  ),
);
await disconnectDatabase();
