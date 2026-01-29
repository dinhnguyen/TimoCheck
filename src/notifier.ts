interface TransactionData {
  txnTitle: string;
  txnDesc: string;
  txnAmount: number;
}

export class CLINotifier {
  private colors = {
    green: "\x1b[32m",
    red: "\x1b[31m",
    yellow: "\x1b[33m",
    blue: "\x1b[34m",
    reset: "\x1b[0m",
    bold: "\x1b[1m",
  };

  notify(txn: TransactionData, dispDate: string): void {
    const timestamp = new Date().toLocaleString("vi-VN");
    const amountColor = txn.txnAmount >= 0 ? this.colors.green : this.colors.red;
    const typeIcon = txn.txnAmount >= 0 ? "📥" : "📤";
    const formattedAmount = this.formatCurrency(Math.abs(txn.txnAmount));

    console.log("");
    console.log(`${this.colors.bold}${this.colors.blue}[${timestamp}]${this.colors.reset} New transaction!`);
    console.log(`  ${amountColor}${typeIcon}+${formattedAmount} VND${this.colors.reset}`);
    console.log(`  ${this.colors.yellow}Title:${this.colors.reset} ${txn.txnTitle}`);
    console.log(`  ${this.colors.yellow}Desc:${this.colors.reset} ${txn.txnDesc}`);
    console.log("");
  }

  private formatCurrency(amount: number): string {
    return amount.toLocaleString("vi-VN");
  }

  log(message: string): void {
    console.log(message);
  }
}
