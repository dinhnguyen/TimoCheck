const API_URL = "https://app2.timo.vn/moneypots/public/txn";

export interface TimoApiResponse {
  code: number;
  data?: {
    txnHistories?: Array<{
      dispDate: string;
      item: TransactionData[];
    }>;
    content?: TransactionData[];
    totalElements?: number;
  };
  message?: string;
}

export interface TransactionData {
  id?: string;
  txnTitle: string;
  txnDesc: string;
  txnAmount: number;
  remainingAmount?: number;
  fromTimoBank?: boolean;
  transactionDate?: string;
  xidIndex?: number;
}

export class TimoClient {
  private cookies: string;
  private headers: Record<string, string>;

  constructor(cookies: string = "") {
    this.cookies = cookies;
    this.headers = {
      accept: "application/json, text/plain",
      "content-type": "application/json; charset=UTF-8",
      origin: "https://share.timo.vn",
      referer: "https://share.timo.vn/",
      "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36",
    };

    if (cookies) {
      this.headers.cookie = cookies;
      this.extractCustomHeaders();
    }
  }

  private extractCustomHeaders(): void {
    const contextIdMatch = this.cookies.match(/x-gofs-context-id=([^;]+)/);
    const deviceRegMatch = this.cookies.match(/x-timo-devicereg=([^;]+)/);

    if (contextIdMatch) {
      this.headers["x-gofs-context-id"] = contextIdMatch[1];
    }
    if (deviceRegMatch) {
      this.headers["x-timo-devicereg"] = deviceRegMatch[1];
    }
  }

  async getTransactions(xidIndex: number = 0, size: number = 10): Promise<TransactionData[]> {
    const body = JSON.stringify({
      size,
      xidIndex,
      hashVerifyCode: "e948214f8a75acd43fae3dd4868e4c8a9e09e6cfe0da4f3ec33dfcdcc2e5f86d9bfd438d448e6b10559e4203cbd8a98cce4e83dbf7e1e351ec441eabb933429f",
      lang: "VN",
    });

    try {
      const response = await fetch(API_URL, {
        method: "POST",
        headers: this.headers,
        body,
      });

      if (!response.ok) {
        throw new Error(`API returned ${response.status}: ${response.statusText}`);
      }

      const data: TimoApiResponse = await response.json();

      if (data.code !== 200) {
        throw new Error(`API error: ${data.message || "Unknown error"}`);
      }

      // Parse from new format: txnHistories[].item[]
      if (data.data?.txnHistories) {
        const allItems: TransactionData[] = [];
        for (const group of data.data.txnHistories) {
          if (group.item) {
            allItems.push(...group.item);
          }
        }
        return allItems;
      }

      // Fallback to old format
      return data.data?.content || [];
    } catch (error) {
      console.error("Failed to fetch transactions:", error);
      throw error;
    }
  }

  async getLatestTransactions(count: number = 10): Promise<TransactionData[]> {
    return this.getTransactions(0, count);
  }
}

export interface Transaction {
  id: string;
  amount: number;
  description: string;
  timestamp: string;
  type: "IN" | "OUT";
}

export function parseTransaction(data: TransactionData): Transaction {
  return {
    id: data.txnDesc.substring(0, 32).replace(/\s+/g, "-"),
    amount: data.txnAmount,
    description: data.txnTitle || data.txnDesc,
    timestamp: new Date().toISOString(),
    type: data.txnAmount >= 0 ? "IN" : "OUT",
  };
}
