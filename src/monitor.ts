import { KVStorage } from "./timo";

export interface DisplayTransaction {
  dispDate: string;
  item: TransactionData[];
}

export interface TransactionData {
  txnTitle: string;
  txnDesc: string;
  txnAmount: number;
}

// Generate unique ID for a transaction
function getTxnId(txn: TransactionData): string {
  return `${txn.txnDesc.substring(0, 30)}:${txn.txnAmount}`;
}

export class Monitor {
  private storage: KVStorage | null;
  private onNewTransaction: (txn: TransactionData, dispDate: string) => void;
  private intervalMs: number;
  private seenTxns: Set<string> = new Set();
  private isRunning: boolean = false;

  constructor(
    storage: KVStorage | null,
    onNewTransaction: (txn: TransactionData, dispDate: string) => void,
    intervalSeconds: number
  ) {
    this.storage = storage;
    this.onNewTransaction = onNewTransaction;
    this.intervalMs = intervalSeconds * 1000;
  }

  async initialize(): Promise<void> {
    if (this.storage) {
      const saved = await this.storage.get("seen_txns");
      if (saved) {
        try {
          // File format: { "seen_txns": "[\"id1\",\"id2\"]" }
          const data = JSON.parse(saved);
          const txns = JSON.parse(data.seen_txns || "[]");
          this.seenTxns = new Set(txns);
          console.log(`[Monitor] Loaded ${this.seenTxns.size} seen transactions`);
        } catch (e) {
          console.log("[Monitor] Error loading saved transactions:", e);
        }
      }
    }
  }

  async check(): Promise<TransactionData[]> {
    try {
      const response = await fetch("https://app2.timo.vn/moneypots/public/txn", {
        method: "POST",
        headers: {
          accept: "application/json, text/plain",
          "content-type": "application/json; charset=UTF-8",
          origin: "https://share.timo.vn",
          referer: "https://share.timo.vn/",
          "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36",
        },
        body: JSON.stringify({
          size: 100,
          xidIndex: 0,
          hashVerifyCode: "e948214f8a75acd43fae3dd4868e4c8a9e09e6cfe0da4f3ec33dfcdcc2e5f86d9bfd438d448e6b10559e4203cbd8a98cce4e83dbf7e1e351ec441eabb933429f",
          lang: "VN",
        }),
      });

      const data = await response.json();
      const txnHistories: DisplayTransaction[] = data.data?.txnHistories || [];

      if (txnHistories.length === 0) {
        return [];
      }

      // Get today's transactions
      const todayGroup = txnHistories.find(g => g.dispDate === "Hôm nay");
      const todayTxns = todayGroup?.item || [];

      // Find only new transactions
      const newTxns: TransactionData[] = [];
      const allTxnIds: string[] = [];

      for (const txn of todayTxns) {
        const txnId = getTxnId(txn);
        allTxnIds.push(txnId);

        if (!this.seenTxns.has(txnId)) {
          newTxns.push(txn);
          this.seenTxns.add(txnId);
        }
      }

      // Save updated seen set
      if (this.storage && allTxnIds.length > 0) {
        // Only keep recent transactions (last 50) to avoid growing too large
        const recentTxns = Array.from(this.seenTxns).slice(-50);
        // Store as array directly
        await this.storage.put("seen_txns", JSON.stringify(recentTxns));
      }

      console.log(`[Monitor] Checked ${todayTxns.length} txns, ${newTxns.length} new`);
      return newTxns;
    } catch (error) {
      console.error("[Monitor] Check failed:", error);
      return [];
    }
  }

  async start(): Promise<void> {
    this.isRunning = true;
    console.log(`[Monitor] Starting with ${this.intervalMs / 1000}s interval`);

    while (this.isRunning) {
      const newTxns = await this.check();

      for (const txn of newTxns) {
        this.onNewTransaction(txn, "Hôm nay");
      }

      await this.sleep(this.intervalMs);
    }
  }

  stop(): void {
    this.isRunning = false;
  }

  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}
