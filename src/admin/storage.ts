import type { Env, StoredTransaction, ActivityLog, TransactionStats, SystemHealth } from './types';

/**
 * Store transaction details in KV
 */
export async function storeTransaction(
  env: Env,
  txHash: string,
  transaction: Omit<StoredTransaction, 'hash'>
): Promise<void> {
  const key = `txn:${txHash}`;
  const data: StoredTransaction = { hash: txHash, ...transaction };
  await env.KV_STATE.put(key, JSON.stringify(data));
}

/**
 * Get all stored transactions
 */
export async function getAllTransactions(env: Env, limit: number = 50): Promise<StoredTransaction[]> {
  const list = await env.KV_STATE.list({ prefix: 'txn:', limit });

  const transactions: StoredTransaction[] = [];
  for (const key of list.keys) {
    const data = await env.KV_STATE.get(key.name);
    if (data) {
      try {
        transactions.push(JSON.parse(data));
      } catch (e) {
        console.error(`Failed to parse transaction ${key.name}:`, e);
      }
    }
  }

  // Sort by timestamp descending
  transactions.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

  return transactions;
}

/**
 * Store activity log entry
 */
export async function storeActivityLog(
  env: Env,
  log: Omit<ActivityLog, 'timestamp'>
): Promise<void> {
  const timestamp = new Date().toISOString();
  const key = `log:${timestamp}`;
  const data: ActivityLog = { timestamp, ...log };

  await env.KV_STATE.put(key, JSON.stringify(data), {
    expirationTtl: 7 * 24 * 60 * 60, // 7 days
  });
}

/**
 * Get recent activity logs
 */
export async function getRecentLogs(env: Env, limit: number = 100): Promise<ActivityLog[]> {
  const list = await env.KV_STATE.list({ prefix: 'log:', limit });

  const logs: ActivityLog[] = [];
  for (const key of list.keys) {
    const data = await env.KV_STATE.get(key.name);
    if (data) {
      try {
        logs.push(JSON.parse(data));
      } catch (e) {
        console.error(`Failed to parse log ${key.name}:`, e);
      }
    }
  }

  // Sort by timestamp descending
  logs.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

  return logs;
}

/**
 * Calculate transaction statistics
 */
export async function getTransactionStats(env: Env): Promise<TransactionStats> {
  const transactions = await getAllTransactions(env);

  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const last24hStart = new Date(now.getTime() - 24 * 60 * 60 * 1000);

  // Count new today
  const newToday = transactions.filter(t => {
    const txDate = new Date(t.timestamp);
    return txDate >= todayStart;
  }).length;

  // Build 24-hour histogram
  const last24h = new Array(24).fill(0);
  transactions.forEach(t => {
    const txDate = new Date(t.timestamp);
    if (txDate >= last24hStart) {
      const hourIndex = Math.floor((now.getTime() - txDate.getTime()) / (60 * 60 * 1000));
      if (hourIndex >= 0 && hourIndex < 24) {
        last24h[23 - hourIndex]++; // Reverse order so latest is at end
      }
    }
  });

  // Calculate notification success rate
  const notifiedCount = transactions.filter(t => t.notified).length;
  const notificationSuccessRate = transactions.length > 0
    ? (notifiedCount / transactions.length) * 100
    : 100;

  return {
    totalTransactions: transactions.length,
    newToday,
    last24h,
    notificationSuccessRate: Math.round(notificationSuccessRate * 10) / 10,
  };
}

/**
 * Check system health
 */
export async function getSystemHealth(env: Env): Promise<SystemHealth> {
  const health: SystemHealth = {
    timoApi: 'healthy',
    telegram: 'not_configured',
    kvLatency: 0,
    lastCheck: null,
  };

  // Check KV latency
  const kvStart = Date.now();
  await env.KV_STATE.get('health_check');
  health.kvLatency = Date.now() - kvStart;

  // Check Timo API
  try {
    const response = await fetch('https://app2.timo.vn/moneypots/public/txn', {
      method: 'POST',
      headers: {
        'accept': 'application/json',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        size: 1,
        xidIndex: 0,
        hashVerifyCode: env.HASH_VERIFY_CODE,
        lang: 'VN',
      }),
    });

    if (response.ok) {
      health.timoApi = 'healthy';
    } else if (response.status >= 500) {
      health.timoApi = 'down';
    } else {
      health.timoApi = 'degraded';
    }
  } catch (error) {
    health.timoApi = 'down';
  }

  // Check Telegram
  if (env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID) {
    try {
      const response = await fetch(
        `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/getMe`
      );
      health.telegram = response.ok ? 'connected' : 'error';
    } catch (error) {
      health.telegram = 'error';
    }
  }

  // Get last check time from logs
  const logs = await getRecentLogs(env, 1);
  if (logs.length > 0) {
    health.lastCheck = logs[0].timestamp;
  }

  return health;
}

/**
 * Mask secret value (show only last 8 characters)
 */
export function maskSecret(secret: string): string {
  if (!secret) return '';
  if (secret.length <= 8) return '•'.repeat(secret.length);
  return '•'.repeat(secret.length - 8) + secret.slice(-8);
}
