export interface Env {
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

export interface StoredTransaction {
  hash: string;
  amount: number;
  description: string;
  title: string;
  timestamp: string;
  notified: boolean;
}

export interface ActivityLog {
  timestamp: string;
  transactionsFound: number;
  newCount: number;
  errors?: string[];
}

export interface TransactionStats {
  totalTransactions: number;
  newToday: number;
  last24h: number[]; // 24 hourly counts
  notificationSuccessRate: number;
}

export interface SystemHealth {
  timoApi: 'healthy' | 'degraded' | 'down';
  telegram: 'connected' | 'error' | 'not_configured';
  kvLatency: number;
  lastCheck: string | null;
}
