import { loadConfig, getEnvNumber } from "./config";
import { Monitor } from "./monitor";
import { CLINotifier } from "./notifier";

// ============================================
// Local File Storage for Checkpoint
// ============================================
class LocalKVStorage {
  private filePath: string;

  constructor(filePath: string = ".timo_state") {
    this.filePath = filePath;
  }

  async get(key: string): Promise<string | null> {
    try {
      const { existsSync, readFileSync } = await import("fs");
      if (!existsSync(this.filePath)) return null;
      const content = readFileSync(this.filePath, "utf-8");
      const data = JSON.parse(content);
      return data[key] || null;
    } catch {
      return null;
    }
  }

  async put(key: string, value: string): Promise<void> {
    try {
      const { existsSync, readFileSync, writeFileSync } = await import("fs");
      let data: Record<string, string> = {};

      if (existsSync(this.filePath)) {
        try {
          data = JSON.parse(readFileSync(this.filePath, "utf-8"));
        } catch {
          data = {};
        }
      }

      data[key] = value;
      writeFileSync(this.filePath, JSON.stringify(data, null, 2));
    } catch (error) {
      console.error("Failed to save state:", error);
    }
  }
}

// ============================================
// Main Application
// ============================================
async function main() {
  console.log("=".repeat(50));
  console.log("  Timo Transaction Monitor");
  console.log("=".repeat(50));
  console.log("");

  // Load configuration
  let config;
  try {
    config = loadConfig();
    console.log("[Config] Loaded from config.yaml");
  } catch (error) {
    console.error("[Config] Error:", error);
    process.exit(1);
  }

  // Create notifier
  const notifier = new CLINotifier();

  // Create storage (file-based for local)
  const storage = new LocalKVStorage();

  // Get interval from config or env
  const intervalSeconds = getEnvNumber("CHECK_INTERVAL", config.monitor.interval_seconds);

  // Create monitor
  const monitor = new Monitor(
    storage,
    (txn, dispDate) => {
      notifier.notify(txn, dispDate);
    },
    intervalSeconds
  );

  // Initialize and start
  await monitor.initialize();

  console.log(`[Monitor] Checking every ${intervalSeconds} seconds`);
  console.log("");
  console.log("Press Ctrl+C to stop");
  console.log("");

  // Handle Ctrl+C
  process.on("SIGINT", () => {
    console.log("\n[Monitor] Stopping...");
    monitor.stop();
    process.exit(0);
  });

  // Run once immediately
  console.log("[Monitor] Running initial check...");
  await monitor.check();

  console.log("");
  console.log("[Monitor] Starting background monitoring...");
  console.log("");

  // Start continuous monitoring
  await monitor.start();
}

// Run if executed directly
main().catch(console.error);
