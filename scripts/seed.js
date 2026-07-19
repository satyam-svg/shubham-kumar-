import "dotenv/config";
import { Brand } from "../src/models/Brand.js";
import { User } from "../src/models/User.js";
import { Wallet } from "../src/models/Wallet.js";
import { connectDatabase, disconnectDatabase } from "../src/config/database.js";

await connectDatabase();

const brands = await Promise.all(
  ["brand_1", "brand_2", "brand_3"].map((name) =>
    Brand.findOneAndUpdate(
      { name },
      { $setOnInsert: { name } },
      { upsert: true, returnDocument: "after" },
    ),
  ),
);

let user = await User.findOne({ email: "john.doe@example.com" });
if (!user) {
  user = await User.create({ name: "John Doe", email: "john.doe@example.com" });
}
await Wallet.updateOne(
  { userId: user._id },
  { $setOnInsert: { balancePaise: 0 } },
  { upsert: true },
);

console.log(
  JSON.stringify(
    {
      user: { id: user._id, email: user.email },
      brands: brands.map((brand) => ({ id: brand._id, name: brand.name })),
    },
    null,
    2,
  ),
);
await disconnectDatabase();
