import app from "./app";
import { loadConfig } from "./lib/config.js";
import { logger } from "./lib/logger";
import { startBatchScheduler } from "./lib/intelligence.js";
import { initOfferwallRates } from "./lib/offerwallRates.js";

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

(async () => {
  await loadConfig();
  await initOfferwallRates();

  app.listen(port, (err) => {
    if (err) {
      logger.error({ err }, "Error listening on port");
      process.exit(1);
    }

    logger.info({ port }, "Server listening");

    // Start AI batch intelligence scheduler (hourly Gemini analysis of all users)
    startBatchScheduler();
  });
})();
