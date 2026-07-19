import "dotenv/config";
import { connectDatabase, disconnectDatabase } from "../src/config/database.js";
import { runAdvancePayoutJob } from "../src/services/advanceJobService.js";

await connectDatabase();
const results = await runAdvancePayoutJob();
console.log(JSON.stringify(results, null, 2));
await disconnectDatabase();
