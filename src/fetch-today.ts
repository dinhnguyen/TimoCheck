#!/usr/bin/env node
import { TimoClient } from "./timo.js";
import { loadConfig } from "./config.js";

function formatCurrency(amount: number): string {
  return Math.abs(amount).toLocaleString("vi-VN");
}

async function main() {
  console.log("=".repeat(60));
  console.log("  Timo Transaction Fetcher - Last 3 Days");
  console.log("=".repeat(60));
  console.log("");

  const config = loadConfig();
  console.log("[Config] Loaded\n");

  const client = new TimoClient(config.timo.cookies);

  // Fetch with dispDate info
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
  const txnHistories = data.data?.txnHistories || [];

  // Get last 3 days
  const last3Days = txnHistories.slice(0, 3);

  let grandTotalIn = 0;
  let grandTotalOut = 0;

  for (const dayGroup of last3Days) {
    console.log("=".repeat(60));
    console.log(`  ${dayGroup.dispDate}`);
    console.log("=".repeat(60));

    let dayIn = 0, dayOut = 0;

    for (const tx of dayGroup.item) {
      const icon = tx.txnAmount >= 0 ? "📥" : "📤";
      const color = tx.txnAmount >= 0 ? "\x1b[32m" : "\x1b[31m";
      console.log(`${icon} ${color}${tx.txnAmount >= 0 ? "+" : "-"}${formatCurrency(tx.txnAmount)} VND\x1b[0m`);
      console.log(`   ${tx.txnTitle || tx.txnDesc}`);

      if (tx.txnAmount >= 0) dayIn += tx.txnAmount;
      else dayOut += Math.abs(tx.txnAmount);
    }

    console.log(`\n  Day: IN ${formatCurrency(dayIn)} | OUT ${formatCurrency(dayOut)} | Net ${formatCurrency(dayIn - dayOut)}`);

    grandTotalIn += dayIn;
    grandTotalOut += dayOut;
    console.log("");
  }

  console.log("=".repeat(60));
  console.log("  SUMMARY");
  console.log("=".repeat(60));
  console.log(`  Total IN:  ${formatCurrency(grandTotalIn)} VND`);
  console.log(`  Total OUT: ${formatCurrency(grandTotalOut)} VND`);
  console.log(`  Net:       ${formatCurrency(grandTotalIn - grandTotalOut)} VND`);
  console.log("=".repeat(60));
}

main().catch(console.error);
