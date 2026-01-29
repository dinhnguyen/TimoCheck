export interface Transaction {
  id: string;
  amount: number;
  description: string;
  timestamp: string;
  type: "IN" | "OUT";
}

export interface Config {
  timo: {
    cookies: string;
  };
  monitor: {
    interval_seconds: number;
  };
  telegram?: {
    bot_token?: string;
    chat_id?: string;
  };
}

export interface KVStorage {
  get(key: string): Promise<string | null>;
  put(key: string, value: string): Promise<void>;
}
