import { handleAdminRoutes } from './admin/router';
import { storeTransaction, storeActivityLog } from './admin/storage';

interface Env {
  KV_STATE: KVNamespace;
  HASH_VERIFY_CODE: string;
  TELEGRAM_BOT_TOKEN?: string;
  TELEGRAM_CHAT_ID?: string;
  ADMIN_PASSWORD?: string;
  SESSION_SECRET?: string;
  CLOUDFLARE_API_TOKEN?: string;
  CLOUDFLARE_ACCOUNT_ID?: string;
  CLOUDFLARE_WORKER_NAME?: string;
}

interface TransactionData {
  potName: string;
  txnTitle: string;
  txnDesc: string;
  txnAmount: number;
}

interface DisplayTransaction {
  dispDate: string;
  item: TransactionData[];
}

interface TimoResponse {
  potName: string;
  txnHistories: DisplayTransaction[];
}

// Generate unique ID for a transaction
function getTxnId(txn: TransactionData): string {
  return `${txn.txnDesc.substring(0, 30)}:${txn.txnAmount}`;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    // Handle CORS
    if (request.method === "OPTIONS") {
      return new Response(null, {
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type",
        },
      });
    }

    // GET / - Health check
    if (url.pathname === "/" && request.method === "GET") {
      return new Response(JSON.stringify({
        status: "ok",
        service: "timocheck",
        timestamp: new Date().toISOString(),
      }), {
        headers: { "Content-Type": "application/json" },
      });
    }

    // POST /check - Manual trigger
    if (url.pathname === "/check" && request.method === "POST") {
      try {
        const result = await handleCheck(env);
        return new Response(JSON.stringify(result), {
          headers: { "Content-Type": "application/json" },
        });
      } catch (error) {
        return new Response(JSON.stringify({
          error: String(error),
        }), {
          status: 500,
          headers: { "Content-Type": "application/json" },
        });
      }
    }

    // GET /state - Get current state
    if (url.pathname === "/state" && request.method === "GET") {
      const seenTxns = await env.KV_STATE.get("seen_txns");
      return new Response(JSON.stringify({
        seen_txns: seenTxns,
        timestamp: new Date().toISOString(),
      }), {
        headers: { "Content-Type": "application/json" },
      });
    }

    // POST /reset - Reset state
    if (url.pathname === "/reset" && request.method === "POST") {
      await env.KV_STATE.delete("seen_txns");
      return new Response(JSON.stringify({
        status: "reset",
        message: "State cleared",
      }), {
        headers: { "Content-Type": "application/json" },
      });
    }

    // Admin routes
    if (url.pathname.startsWith('/admin')) {
      return handleAdminRoutes(request, env, handleCheck);
    }

    return new Response("Not Found", { status: 404 });
  },

  // Cron trigger
  async scheduled(controller: ScheduledController, env: Env): Promise<void> {
    console.log(`[Cron] Triggered at ${new Date().toISOString()}`);
    try {
      const result = await handleCheck(env);
      console.log(`[Cron] Result: ${JSON.stringify(result)}`);
    } catch (error) {
      console.error(`[Cron] Error: ${error}`);
    }
  },
} satisfies ExportedHandler<Env>;

// ============================================
// Handle Check Logic
// ============================================

export async function handleCheck(env: Env): Promise<{ new_transactions: number; transactions: TransactionData[] }> {
  // Fetch transactions from Timo API
  const { potName, histories: txnHistories } = await fetchTransactions(env);

  if (txnHistories.length === 0) {
    return { new_transactions: 0, transactions: [] };
  }

  // Log all groups for debugging
  console.log("[Timo] Available groups:");
  for (const group of txnHistories) {
    console.log(`  - ${group.dispDate}: ${group.item.length} transactions`);
  }

  // Get transactions from last 3 days
  const dayGroups = ["Hôm nay", "Hôm qua", "Ngày hôm trước"];
  const recentGroups = txnHistories.filter((g) => dayGroups.includes(g.dispDate));
  const recentTxns = recentGroups.flatMap((g) => g.item);

  // Log all groups
  console.log("[Timo] Available groups:");
  for (const group of txnHistories) {
    const isMonitored = dayGroups.includes(group.dispDate) ? " [MONITORED]" : "";
    console.log(`  - ${group.dispDate}: ${group.item.length} transactions${isMonitored}`);
  }

  // Use recent 3 days transactions
  const todayTxns = recentTxns;

  // Load seen transactions from KV
  const saved = await env.KV_STATE.get("seen_txns");
  const seenTxns: string[] = saved ? JSON.parse(saved) : [];

  // Find new transactions
  const newTxns: TransactionData[] = [];
  const updatedSeenTxns = new Set(seenTxns);

  for (const txn of todayTxns) {
    const txnId = getTxnId(txn);
    if (!updatedSeenTxns.has(txnId)) {
      newTxns.push(txn);
      updatedSeenTxns.add(txnId);
      console.log(`[Check] NEW: ${txn.txnDesc.substring(0, 40)}... (${txn.txnAmount})`);

      // Store transaction details in KV
      await storeTransaction(env, txnId, {
        amount: txn.txnAmount,
        description: txn.txnDesc,
        title: txn.txnTitle,
        timestamp: new Date().toISOString(),
        notified: false,
      });
    }
  }

  // Save updated seen set (keep last 50)
  const savedSeenTxns = Array.from(updatedSeenTxns).slice(-50);
  await env.KV_STATE.put("seen_txns", JSON.stringify(savedSeenTxns));

  console.log(`[Check] Total: ${todayTxns.length}, New: ${newTxns.length}`);

  // Send Telegram notification
  let notifiedCount = 0;
  if (newTxns.length > 0) {
    await sendTelegramNotifications(env, potName, newTxns);
    notifiedCount = newTxns.length;

    // Mark transactions as notified
    for (const txn of newTxns) {
      const txnId = getTxnId(txn);
      await storeTransaction(env, txnId, {
        amount: txn.txnAmount,
        description: txn.txnDesc,
        title: txn.txnTitle,
        timestamp: new Date().toISOString(),
        notified: true,
      });
    }
  }

  // Store activity log
  await storeActivityLog(env, {
    transactionsFound: todayTxns.length,
    newCount: newTxns.length,
  });

  return {
    new_transactions: newTxns.length,
    transactions: newTxns,
  };
}

// ============================================
// Timo API
// ============================================

async function fetchTransactions(env: Env): Promise<{ potName: string; histories: DisplayTransaction[] }> {
  const body = JSON.stringify({
    size: 100,
    xidIndex: 0,
    hashVerifyCode: env.HASH_VERIFY_CODE,
    lang: "VN",
  });

  const response = await fetch("https://app2.timo.vn/moneypots/public/txn", {
    method: "POST",
    headers: {
      accept: "application/json, text/plain",
      "content-type": "application/json; charset=UTF-8",
      origin: "https://share.timo.vn",
      referer: "https://share.timo.vn/",
      "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36",
    },
    body,
  });

  if (!response.ok) {
    throw new Error(`Timo API returned ${response.status}`);
  }

  const data = await response.json();
  return {
    potName: data.data?.potName || "Timo",
    histories: data.data?.txnHistories || [],
  };
}

// ============================================
// Telegram Notifications
// ============================================

async function sendTelegramNotifications(env: Env, potName: string, transactions: TransactionData[]): Promise<void> {
  const botToken = env.TELEGRAM_BOT_TOKEN;
  const chatId = env.TELEGRAM_CHAT_ID;

  if (!botToken || !chatId) {
    console.log("[Telegram] Not configured, skipping notification");
    return;
  }

  for (const tx of transactions) {
    const amount = Math.abs(tx.txnAmount).toLocaleString("vi-VN");
    const icon = tx.txnAmount >= 0 ? "📥" : "📤";
    const message = `
${icon} ${potName} - Giao dịch mới

💰 Số tiền: ${tx.txnAmount >= 0 ? "+" : "-"}${amount} VND
📋 Tiêu đề: ${tx.txnTitle}
📝 Mô tả: ${tx.txnDesc}
    `.trim();

    const tgUrl = `https://api.telegram.org/bot${botToken}/sendMessage`;
    await fetch(tgUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text: message,
        parse_mode: "HTML",
      }),
    });

    await new Promise(r => setTimeout(r, 100));
  }

  console.log(`[Telegram] Sent ${transactions.length} notification(s)`);
}
