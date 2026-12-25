import app from "./app";
import { logger } from "./lib/logger";
import { initializeUsageStore } from "./lib/usage-store";
import { initializeAccountStore } from "./lib/account-store";
import { initializeShareStore } from "./lib/share-store";
import { initializeWeeklyCounts } from "./lib/weekly-counts";
import { scheduleRetentionCleanup } from "./lib/retention";
import { privateHash } from "./lib/auth";

const rawPort = process.env["PORT"];

if (!rawPort) {
  throw new Error(
    "PORT environment variable is required but was not provided.",
  );
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

if (!process.env.GOOGLE_CLIENT_ID) throw new Error("GOOGLE_CLIENT_ID is required");
privateHash("startup", "configuration-check");
await initializeUsageStore();
await initializeAccountStore();
await initializeShareStore();
await initializeWeeklyCounts();
scheduleRetentionCleanup();

app.listen(port, (err) => {
  if (err) {
    logger.error({ err }, "Error listening on port");
    process.exit(1);
  }

  logger.info({ port }, "Server listening");
});
