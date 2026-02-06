// src/admin/auth.ts
async function generateSignature(data, secret) {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(data)
  );
  return Array.from(new Uint8Array(signature)).map((b) => b.toString(16).padStart(2, "0")).join("");
}
async function createSessionToken(env) {
  const sessionData = {
    createdAt: Date.now()
  };
  const dataStr = JSON.stringify(sessionData);
  const signature = await generateSignature(dataStr, env.SESSION_SECRET || "default-secret");
  const token = `${btoa(dataStr)}.${signature}`;
  return token;
}
async function verifySessionToken(token, env) {
  try {
    const [dataB64, signature] = token.split(".");
    if (!dataB64 || !signature)
      return null;
    const dataStr = atob(dataB64);
    const expectedSignature = await generateSignature(dataStr, env.SESSION_SECRET || "default-secret");
    if (signature !== expectedSignature)
      return null;
    const sessionData = JSON.parse(dataStr);
    const now = Date.now();
    const sessionAge = now - sessionData.createdAt;
    const maxAge = 24 * 60 * 60 * 1e3;
    if (sessionAge > maxAge)
      return null;
    return sessionData;
  } catch (error) {
    return null;
  }
}
function verifyPassword(password, env) {
  const adminPassword = env.ADMIN_PASSWORD;
  if (!adminPassword)
    return false;
  return password === adminPassword;
}
function getSessionFromCookie(request) {
  const cookieHeader = request.headers.get("Cookie");
  if (!cookieHeader)
    return null;
  const cookies = cookieHeader.split(";").map((c) => c.trim());
  for (const cookie of cookies) {
    const [name, value] = cookie.split("=");
    if (name === "timocheck_session") {
      return decodeURIComponent(value);
    }
  }
  return null;
}
async function isAuthenticated(request, env) {
  const token = getSessionFromCookie(request);
  if (!token)
    return false;
  const session = await verifySessionToken(token, env);
  return session !== null;
}
var loginAttempts = /* @__PURE__ */ new Map();
function checkRateLimit(ip) {
  const now = Date.now();
  const record = loginAttempts.get(ip);
  if (!record || now > record.resetAt) {
    loginAttempts.set(ip, { count: 1, resetAt: now + 15 * 60 * 1e3 });
    return true;
  }
  if (record.count >= 5) {
    return false;
  }
  record.count++;
  return true;
}
function resetRateLimit(ip) {
  loginAttempts.delete(ip);
}
async function handleLogin(request, env) {
  try {
    const body = await request.json();
    const ip = request.headers.get("CF-Connecting-IP") || "unknown";
    if (!checkRateLimit(ip)) {
      return new Response(JSON.stringify({
        success: false,
        message: "Too many login attempts. Please try again in 15 minutes."
      }), {
        status: 429,
        headers: { "Content-Type": "application/json" }
      });
    }
    if (!verifyPassword(body.password, env)) {
      return new Response(JSON.stringify({
        success: false,
        message: "Invalid password"
      }), {
        status: 401,
        headers: { "Content-Type": "application/json" }
      });
    }
    resetRateLimit(ip);
    const token = await createSessionToken(env);
    const cookie = `timocheck_session=${encodeURIComponent(token)}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${24 * 60 * 60}`;
    return new Response(JSON.stringify({
      success: true
    }), {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Set-Cookie": cookie
      }
    });
  } catch (error) {
    return new Response(JSON.stringify({
      success: false,
      message: "Invalid request"
    }), {
      status: 400,
      headers: { "Content-Type": "application/json" }
    });
  }
}
async function handleLogout() {
  const cookie = "timocheck_session=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0";
  return new Response(JSON.stringify({
    success: true
  }), {
    status: 200,
    headers: {
      "Content-Type": "application/json",
      "Set-Cookie": cookie
    }
  });
}

// src/admin/storage.ts
async function storeTransaction(env, txHash, transaction) {
  const key = `txn:${txHash}`;
  const data = { hash: txHash, ...transaction };
  await env.KV_STATE.put(key, JSON.stringify(data));
}
async function getAllTransactions(env, limit = 50) {
  const list = await env.KV_STATE.list({ prefix: "txn:", limit });
  const transactions = [];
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
  transactions.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  return transactions;
}
async function storeActivityLog(env, log) {
  const timestamp = (/* @__PURE__ */ new Date()).toISOString();
  const key = `log:${timestamp}`;
  const data = { timestamp, ...log };
  await env.KV_STATE.put(key, JSON.stringify(data), {
    expirationTtl: 7 * 24 * 60 * 60
    // 7 days
  });
}
async function getRecentLogs(env, limit = 100) {
  const list = await env.KV_STATE.list({ prefix: "log:", limit });
  const logs = [];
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
  logs.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  return logs;
}
async function getTransactionStats(env) {
  const transactions = await getAllTransactions(env);
  const now = /* @__PURE__ */ new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const last24hStart = new Date(now.getTime() - 24 * 60 * 60 * 1e3);
  const newToday = transactions.filter((t) => {
    const txDate = new Date(t.timestamp);
    return txDate >= todayStart;
  }).length;
  const last24h = new Array(24).fill(0);
  transactions.forEach((t) => {
    const txDate = new Date(t.timestamp);
    if (txDate >= last24hStart) {
      const hourIndex = Math.floor((now.getTime() - txDate.getTime()) / (60 * 60 * 1e3));
      if (hourIndex >= 0 && hourIndex < 24) {
        last24h[23 - hourIndex]++;
      }
    }
  });
  const notifiedCount = transactions.filter((t) => t.notified).length;
  const notificationSuccessRate = transactions.length > 0 ? notifiedCount / transactions.length * 100 : 100;
  return {
    totalTransactions: transactions.length,
    newToday,
    last24h,
    notificationSuccessRate: Math.round(notificationSuccessRate * 10) / 10
  };
}
async function getSystemHealth(env) {
  const health = {
    timoApi: "healthy",
    telegram: "not_configured",
    kvLatency: 0,
    lastCheck: null
  };
  const kvStart = Date.now();
  await env.KV_STATE.get("health_check");
  health.kvLatency = Date.now() - kvStart;
  try {
    const response = await fetch("https://app2.timo.vn/moneypots/public/txn", {
      method: "POST",
      headers: {
        "accept": "application/json",
        "content-type": "application/json"
      },
      body: JSON.stringify({
        size: 1,
        xidIndex: 0,
        hashVerifyCode: env.HASH_VERIFY_CODE,
        lang: "VN"
      })
    });
    if (response.ok) {
      health.timoApi = "healthy";
    } else if (response.status >= 500) {
      health.timoApi = "down";
    } else {
      health.timoApi = "degraded";
    }
  } catch (error) {
    health.timoApi = "down";
  }
  if (env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID) {
    try {
      const response = await fetch(
        `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/getMe`
      );
      health.telegram = response.ok ? "connected" : "error";
    } catch (error) {
      health.telegram = "error";
    }
  }
  const logs = await getRecentLogs(env, 1);
  if (logs.length > 0) {
    health.lastCheck = logs[0].timestamp;
  }
  return health;
}
function maskSecret(secret) {
  if (!secret)
    return "";
  if (secret.length <= 8)
    return "\u2022".repeat(secret.length);
  return "\u2022".repeat(secret.length - 8) + secret.slice(-8);
}

// src/admin/api.ts
async function handleGetConfig(env) {
  const config = {
    hashVerifyCode: maskSecret(env.HASH_VERIFY_CODE || ""),
    telegramBotToken: maskSecret(env.TELEGRAM_BOT_TOKEN || ""),
    telegramChatId: env.TELEGRAM_CHAT_ID || "",
    cloudflareApiToken: env.CLOUDFLARE_API_TOKEN ? "\u2022\u2022\u2022\u2022\u2022\u2022configured" : "not_set"
  };
  return new Response(JSON.stringify(config), {
    headers: { "Content-Type": "application/json" }
  });
}
async function handleUpdateConfig(request, env) {
  try {
    const body = await request.json();
    if (!body.field || !body.value) {
      return new Response(JSON.stringify({
        success: false,
        message: "Missing field or value"
      }), {
        status: 400,
        headers: { "Content-Type": "application/json" }
      });
    }
    const allowedFields = ["HASH_VERIFY_CODE", "TELEGRAM_BOT_TOKEN", "TELEGRAM_CHAT_ID"];
    if (!allowedFields.includes(body.field)) {
      return new Response(JSON.stringify({
        success: false,
        message: "Invalid field name"
      }), {
        status: 400,
        headers: { "Content-Type": "application/json" }
      });
    }
    if (!env.CLOUDFLARE_API_TOKEN || !env.CLOUDFLARE_ACCOUNT_ID || !env.CLOUDFLARE_WORKER_NAME) {
      return new Response(JSON.stringify({
        success: false,
        message: "Cloudflare API not configured. Set CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID, and CLOUDFLARE_WORKER_NAME."
      }), {
        status: 500,
        headers: { "Content-Type": "application/json" }
      });
    }
    const url = `https://api.cloudflare.com/client/v4/accounts/${env.CLOUDFLARE_ACCOUNT_ID}/workers/scripts/${env.CLOUDFLARE_WORKER_NAME}/secrets`;
    const response = await fetch(url, {
      method: "PUT",
      headers: {
        "Authorization": `Bearer ${env.CLOUDFLARE_API_TOKEN}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        name: body.field,
        text: body.value,
        type: "secret_text"
      })
    });
    if (!response.ok) {
      const error = await response.text();
      return new Response(JSON.stringify({
        success: false,
        message: `Cloudflare API error: ${error}`
      }), {
        status: 500,
        headers: { "Content-Type": "application/json" }
      });
    }
    let validated = false;
    if (body.field === "HASH_VERIFY_CODE") {
      validated = await validateTimoApiKey(body.value);
    } else if (body.field === "TELEGRAM_BOT_TOKEN") {
      validated = await validateTelegramToken(body.value);
    } else {
      validated = true;
    }
    return new Response(JSON.stringify({
      success: true,
      validated,
      message: `${body.field} updated successfully${validated ? " and validated" : ""}`
    }), {
      headers: { "Content-Type": "application/json" }
    });
  } catch (error) {
    return new Response(JSON.stringify({
      success: false,
      message: String(error)
    }), {
      status: 500,
      headers: { "Content-Type": "application/json" }
    });
  }
}
async function handleGetStats(env) {
  try {
    const stats = await getTransactionStats(env);
    const health = await getSystemHealth(env);
    const response = {
      ...stats,
      systemHealth: health
    };
    return new Response(JSON.stringify(response), {
      headers: { "Content-Type": "application/json" }
    });
  } catch (error) {
    return new Response(JSON.stringify({
      error: String(error)
    }), {
      status: 500,
      headers: { "Content-Type": "application/json" }
    });
  }
}
async function handleGetTransactions(env) {
  try {
    const transactions = await getAllTransactions(env, 50);
    return new Response(JSON.stringify({
      transactions,
      total: transactions.length
    }), {
      headers: { "Content-Type": "application/json" }
    });
  } catch (error) {
    return new Response(JSON.stringify({
      error: String(error)
    }), {
      status: 500,
      headers: { "Content-Type": "application/json" }
    });
  }
}
async function handleTrigger(env, checkFn) {
  try {
    const result = await checkFn(env);
    return new Response(JSON.stringify({
      success: true,
      result
    }), {
      headers: { "Content-Type": "application/json" }
    });
  } catch (error) {
    return new Response(JSON.stringify({
      error: String(error)
    }), {
      status: 500,
      headers: { "Content-Type": "application/json" }
    });
  }
}
async function handleTestTelegram(env) {
  try {
    if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) {
      return new Response(JSON.stringify({
        success: false,
        message: "Telegram not configured"
      }), {
        status: 400,
        headers: { "Content-Type": "application/json" }
      });
    }
    const message = "\u{1F9EA} Test message from TimoCheck Dashboard";
    const url = `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`;
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: env.TELEGRAM_CHAT_ID,
        text: message
      })
    });
    if (!response.ok) {
      const error = await response.text();
      return new Response(JSON.stringify({
        success: false,
        message: `Telegram API error: ${error}`
      }), {
        status: 500,
        headers: { "Content-Type": "application/json" }
      });
    }
    return new Response(JSON.stringify({
      success: true,
      message: "Test message sent successfully"
    }), {
      headers: { "Content-Type": "application/json" }
    });
  } catch (error) {
    return new Response(JSON.stringify({
      success: false,
      message: String(error)
    }), {
      status: 500,
      headers: { "Content-Type": "application/json" }
    });
  }
}
async function validateTimoApiKey(hashVerifyCode) {
  try {
    const response = await fetch("https://app2.timo.vn/moneypots/public/txn", {
      method: "POST",
      headers: {
        "accept": "application/json",
        "content-type": "application/json"
      },
      body: JSON.stringify({
        size: 1,
        xidIndex: 0,
        hashVerifyCode,
        lang: "VN"
      })
    });
    return response.ok;
  } catch (error) {
    return false;
  }
}
async function validateTelegramToken(token) {
  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/getMe`);
    return response.ok;
  } catch (error) {
    return false;
  }
}

// src/admin/router.ts
async function handleAdminRoutes(request, env, handleCheck2) {
  const url = new URL(request.url);
  if (url.pathname === "/admin/login" && request.method === "POST") {
    return handleLogin(request, env);
  }
  if (url.pathname === "/admin/logout" && request.method === "POST") {
    return handleLogout();
  }
  const authenticated = await isAuthenticated(request, env);
  if (url.pathname === "/admin" && !authenticated) {
    return serveLoginPage();
  }
  if (url.pathname === "/admin" && authenticated) {
    return serveDashboard();
  }
  if (!authenticated) {
    return new Response(JSON.stringify({
      error: "Unauthorized"
    }), {
      status: 401,
      headers: { "Content-Type": "application/json" }
    });
  }
  if (url.pathname === "/admin/api/config" && request.method === "GET") {
    return handleGetConfig(env);
  }
  if (url.pathname === "/admin/api/config" && request.method === "POST") {
    return handleUpdateConfig(request, env);
  }
  if (url.pathname === "/admin/api/stats" && request.method === "GET") {
    return handleGetStats(env);
  }
  if (url.pathname === "/admin/api/transactions" && request.method === "GET") {
    return handleGetTransactions(env);
  }
  if (url.pathname === "/admin/api/trigger" && request.method === "POST") {
    return handleTrigger(env, handleCheck2);
  }
  if (url.pathname === "/admin/api/test-telegram" && request.method === "POST") {
    return handleTestTelegram(env);
  }
  return new Response("Not Found", { status: 404 });
}
function serveLoginPage() {
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>TimoCheck - Admin Login</title>
  <script src="https://cdn.tailwindcss.com"></script>
</head>
<body class="bg-gray-50 min-h-screen flex items-center justify-center">
  <div class="max-w-md w-full">
    <div class="bg-white shadow-lg rounded-lg p-8">
      <div class="text-center mb-8">
        <h1 class="text-3xl font-bold text-gray-800">TimoCheck</h1>
        <p class="text-gray-600 mt-2">Admin Dashboard</p>
      </div>

      <form id="loginForm" class="space-y-6">
        <div>
          <label for="password" class="block text-sm font-medium text-gray-700 mb-2">
            Password
          </label>
          <input
            type="password"
            id="password"
            name="password"
            required
            class="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            placeholder="Enter admin password"
          />
        </div>

        <div id="error" class="hidden p-3 bg-red-50 border border-red-200 rounded-lg">
          <p class="text-sm text-red-600"></p>
        </div>

        <button
          type="submit"
          class="w-full bg-blue-600 hover:bg-blue-700 text-white font-medium py-2 px-4 rounded-lg transition-colors"
        >
          Login
        </button>
      </form>
    </div>
  </div>

  <script>
    const form = document.getElementById('loginForm');
    const errorDiv = document.getElementById('error');
    const errorText = errorDiv.querySelector('p');

    form.addEventListener('submit', async (e) => {
      e.preventDefault();

      const password = document.getElementById('password').value;
      errorDiv.classList.add('hidden');

      try {
        const response = await fetch('/admin/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ password }),
        });

        const data = await response.json();

        if (data.success) {
          window.location.href = '/admin';
        } else {
          errorText.textContent = data.message || 'Login failed';
          errorDiv.classList.remove('hidden');
        }
      } catch (error) {
        errorText.textContent = 'Network error. Please try again.';
        errorDiv.classList.remove('hidden');
      }
    });
  </script>
</body>
</html>`;
  return new Response(html, {
    headers: { "Content-Type": "text/html; charset=utf-8" }
  });
}
function serveDashboard() {
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>TimoCheck - Dashboard</title>
  <script src="https://cdn.tailwindcss.com"></script>
  <script src="https://cdn.jsdelivr.net/npm/chart.js@4.4.0/dist/chart.umd.min.js"></script>
</head>
<body class="bg-gray-50 min-h-screen">
  <!-- Header -->
  <header class="bg-white shadow-sm">
    <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
      <div class="flex items-center justify-between">
        <div class="flex items-center space-x-4">
          <h1 class="text-2xl font-bold text-gray-800">TimoCheck Dashboard</h1>
          <div id="systemStatus" class="flex items-center space-x-2">
            <span class="w-3 h-3 rounded-full bg-gray-300"></span>
            <span class="text-sm text-gray-600">Loading...</span>
          </div>
        </div>
        <div class="flex items-center space-x-4">
          <span id="lastCheck" class="text-sm text-gray-600">\u2014</span>
          <button
            onclick="logout()"
            class="px-4 py-2 text-sm font-medium text-gray-700 hover:text-gray-900"
          >
            Logout
          </button>
        </div>
      </div>
    </div>
  </header>

  <!-- Main Content -->
  <main class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
    <!-- Key Metrics -->
    <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
      <!-- Total Transactions -->
      <div class="bg-white rounded-lg shadow p-6">
        <div class="flex items-center justify-between mb-2">
          <h3 class="text-sm font-medium text-gray-600">Total Transactions</h3>
          <svg class="w-5 h-5 text-blue-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z"></path>
          </svg>
        </div>
        <p id="totalTxns" class="text-3xl font-bold text-gray-800">\u2014</p>
      </div>

      <!-- New Today -->
      <div class="bg-white rounded-lg shadow p-6">
        <div class="flex items-center justify-between mb-2">
          <h3 class="text-sm font-medium text-gray-600">New Today</h3>
          <svg class="w-5 h-5 text-green-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4"></path>
          </svg>
        </div>
        <p id="newToday" class="text-3xl font-bold text-gray-800">\u2014</p>
      </div>

      <!-- Last 24h Chart -->
      <div class="bg-white rounded-lg shadow p-6 col-span-2">
        <h3 class="text-sm font-medium text-gray-600 mb-4">Last 24h Activity</h3>
        <div style="height: 100px;">
          <canvas id="activityChart"></canvas>
        </div>
      </div>
    </div>

    <!-- Two Column Layout -->
    <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <!-- Recent Transactions (Left - 2 cols) -->
      <div class="lg:col-span-2">
        <div class="bg-white rounded-lg shadow">
          <div class="px-6 py-4 border-b border-gray-200">
            <h2 class="text-lg font-semibold text-gray-800">Recent Transactions</h2>
          </div>
          <div class="divide-y divide-gray-200 max-h-96 overflow-y-auto" id="transactionsList">
            <div class="px-6 py-4 text-center text-gray-500">Loading...</div>
          </div>
        </div>
      </div>

      <!-- Right Column -->
      <div class="space-y-6">
        <!-- System Health -->
        <div class="bg-white rounded-lg shadow">
          <div class="px-6 py-4 border-b border-gray-200">
            <h2 class="text-lg font-semibold text-gray-800">System Health</h2>
          </div>
          <div class="p-6 space-y-4">
            <div class="flex items-center justify-between">
              <span class="text-sm text-gray-600">Timo API</span>
              <span id="timoStatus" class="text-sm font-medium">\u2014</span>
            </div>
            <div class="flex items-center justify-between">
              <span class="text-sm text-gray-600">Telegram</span>
              <span id="telegramStatus" class="text-sm font-medium">\u2014</span>
            </div>
            <div class="flex items-center justify-between">
              <span class="text-sm text-gray-600">KV Latency</span>
              <span id="kvLatency" class="text-sm font-medium">\u2014</span>
            </div>
          </div>
        </div>

        <!-- Quick Actions -->
        <div class="bg-white rounded-lg shadow">
          <div class="px-6 py-4 border-b border-gray-200">
            <h2 class="text-lg font-semibold text-gray-800">Quick Actions</h2>
          </div>
          <div class="p-6 space-y-3">
            <button
              onclick="triggerCheck()"
              class="w-full px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-medium transition-colors"
            >
              Check Now
            </button>
            <button
              onclick="testTelegram()"
              class="w-full px-4 py-2 bg-green-600 hover:bg-green-700 text-white rounded-lg font-medium transition-colors"
            >
              Test Telegram
            </button>
            <button
              onclick="resetState()"
              class="w-full px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg font-medium transition-colors"
            >
              Reset State
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- Configuration Panel -->
    <div class="mt-8">
      <div class="bg-white rounded-lg shadow">
        <div class="px-6 py-4 border-b border-gray-200">
          <h2 class="text-lg font-semibold text-gray-800">Configuration</h2>
        </div>
        <div class="p-6">
          <div class="border-b border-gray-200">
            <nav class="-mb-px flex space-x-8">
              <button
                onclick="switchTab('timo')"
                id="tab-timo"
                class="tab-btn py-2 px-1 border-b-2 border-blue-500 font-medium text-sm text-blue-600"
              >
                Timo Settings
              </button>
              <button
                onclick="switchTab('telegram')"
                id="tab-telegram"
                class="tab-btn py-2 px-1 border-b-2 border-transparent font-medium text-sm text-gray-500 hover:text-gray-700"
              >
                Telegram Settings
              </button>
              <button
                onclick="switchTab('advanced')"
                id="tab-advanced"
                class="tab-btn py-2 px-1 border-b-2 border-transparent font-medium text-sm text-gray-500 hover:text-gray-700"
              >
                Advanced
              </button>
            </nav>
          </div>

          <!-- Tab Content -->
          <div class="mt-6">
            <!-- Timo Tab -->
            <div id="content-timo" class="tab-content">
              <div class="space-y-4">
                <div>
                  <label class="block text-sm font-medium text-gray-700 mb-2">HASH_VERIFY_CODE</label>
                  <div class="flex space-x-2">
                    <input
                      type="password"
                      id="hashVerifyCode"
                      readonly
                      class="flex-1 px-3 py-2 border border-gray-300 rounded-lg bg-gray-50"
                    />
                    <button
                      onclick="revealSecret('hashVerifyCode')"
                      class="px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-50"
                    >
                      Reveal
                    </button>
                    <button
                      onclick="updateSecret('HASH_VERIFY_CODE')"
                      class="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700"
                    >
                      Update
                    </button>
                  </div>
                  <p class="mt-1 text-xs text-gray-500">
                    Get this from Timo app DevTools (see README)
                  </p>
                </div>
              </div>
            </div>

            <!-- Telegram Tab -->
            <div id="content-telegram" class="tab-content hidden">
              <div class="space-y-4">
                <div>
                  <label class="block text-sm font-medium text-gray-700 mb-2">Bot Token</label>
                  <div class="flex space-x-2">
                    <input
                      type="password"
                      id="telegramBotToken"
                      readonly
                      class="flex-1 px-3 py-2 border border-gray-300 rounded-lg bg-gray-50"
                    />
                    <button
                      onclick="revealSecret('telegramBotToken')"
                      class="px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-50"
                    >
                      Reveal
                    </button>
                    <button
                      onclick="updateSecret('TELEGRAM_BOT_TOKEN')"
                      class="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700"
                    >
                      Update
                    </button>
                  </div>
                </div>
                <div>
                  <label class="block text-sm font-medium text-gray-700 mb-2">Chat ID</label>
                  <div class="flex space-x-2">
                    <input
                      type="text"
                      id="telegramChatId"
                      readonly
                      class="flex-1 px-3 py-2 border border-gray-300 rounded-lg bg-gray-50"
                    />
                    <button
                      onclick="updateSecret('TELEGRAM_CHAT_ID')"
                      class="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700"
                    >
                      Update
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <!-- Advanced Tab -->
            <div id="content-advanced" class="tab-content hidden">
              <div class="space-y-4">
                <div>
                  <label class="block text-sm font-medium text-gray-700 mb-2">Cloudflare API</label>
                  <p id="cfApiStatus" class="text-sm text-gray-600">\u2014</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </main>

  <script>
    // Global state
    let chartInstance = null;
    const state = {
      config: {},
      stats: {},
      transactions: []
    };

    // Initialize dashboard
    async function init() {
      await Promise.all([
        loadConfig(),
        loadStats(),
        loadTransactions()
      ]);
      initChart();

      // Refresh every 30 seconds
      setInterval(() => {
        loadStats();
        loadTransactions();
      }, 30000);
    }

    // Load configuration
    async function loadConfig() {
      try {
        const res = await fetch('/admin/api/config');
        state.config = await res.json();

        document.getElementById('hashVerifyCode').value = state.config.hashVerifyCode;
        document.getElementById('telegramBotToken').value = state.config.telegramBotToken;
        document.getElementById('telegramChatId').value = state.config.telegramChatId;
        document.getElementById('cfApiStatus').textContent = state.config.cloudflareApiToken;
      } catch (error) {
        console.error('Failed to load config:', error);
      }
    }

    // Load stats
    async function loadStats() {
      try {
        const res = await fetch('/admin/api/stats');
        state.stats = await res.json();

        document.getElementById('totalTxns').textContent = state.stats.totalTransactions || 0;
        document.getElementById('newToday').textContent = state.stats.newToday || 0;

        // System health
        updateSystemStatus(state.stats.systemHealth);

        // Update chart
        if (chartInstance && state.stats.last24h) {
          chartInstance.data.datasets[0].data = state.stats.last24h;
          chartInstance.update();
        }
      } catch (error) {
        console.error('Failed to load stats:', error);
      }
    }

    // Load transactions
    async function loadTransactions() {
      try {
        const res = await fetch('/admin/api/transactions');
        const data = await res.json();
        state.transactions = data.transactions || [];

        renderTransactions();
      } catch (error) {
        console.error('Failed to load transactions:', error);
      }
    }

    // Render transactions list
    function renderTransactions() {
      const list = document.getElementById('transactionsList');

      if (state.transactions.length === 0) {
        list.innerHTML = '<div class="px-6 py-4 text-center text-gray-500">No transactions yet</div>';
        return;
      }

      list.innerHTML = state.transactions.map(tx => {
        const amount = Math.abs(tx.amount).toLocaleString('vi-VN');
        const sign = tx.amount >= 0 ? '+' : '-';
        const timeAgo = formatTimeAgo(new Date(tx.timestamp));

        return \`
          <div class="px-6 py-4">
            <div class="flex items-center justify-between">
              <div class="flex-1">
                <p class="text-sm font-medium text-gray-800">\${tx.description}</p>
                <p class="text-xs text-gray-500 mt-1">\${timeAgo}</p>
              </div>
              <div class="text-right">
                <p class="text-sm font-semibold \${tx.amount >= 0 ? 'text-green-600' : 'text-red-600'}">
                  \${sign}\${amount} VND
                </p>
              </div>
            </div>
          </div>
        \`;
      }).join('');
    }

    // Format time ago
    function formatTimeAgo(date) {
      const seconds = Math.floor((new Date() - date) / 1000);

      if (seconds < 60) return 'just now';
      if (seconds < 3600) return \`\${Math.floor(seconds / 60)}m ago\`;
      if (seconds < 86400) return \`\${Math.floor(seconds / 3600)}h ago\`;
      return \`\${Math.floor(seconds / 86400)}d ago\`;
    }

    // Update system status
    function updateSystemStatus(health) {
      if (!health) return;

      // Header status
      const statusEl = document.getElementById('systemStatus');
      const isHealthy = health.timoApi === 'healthy' && health.telegram !== 'error';
      statusEl.innerHTML = \`
        <span class="w-3 h-3 rounded-full \${isHealthy ? 'bg-green-500' : 'bg-yellow-500'}"></span>
        <span class="text-sm text-gray-600">\${isHealthy ? 'Healthy' : 'Degraded'}</span>
      \`;

      // Timo API status
      const timoStatus = document.getElementById('timoStatus');
      timoStatus.textContent = health.timoApi;
      timoStatus.className = \`text-sm font-medium \${
        health.timoApi === 'healthy' ? 'text-green-600' : 'text-red-600'
      }\`;

      // Telegram status
      const tgStatus = document.getElementById('telegramStatus');
      tgStatus.textContent = health.telegram;
      tgStatus.className = \`text-sm font-medium \${
        health.telegram === 'connected' ? 'text-green-600' :
        health.telegram === 'not_configured' ? 'text-gray-500' : 'text-red-600'
      }\`;

      // KV latency
      document.getElementById('kvLatency').textContent = \`\${health.kvLatency}ms\`;

      // Last check
      if (health.lastCheck) {
        document.getElementById('lastCheck').textContent = \`Last check: \${formatTimeAgo(new Date(health.lastCheck))}\`;
      }
    }

    // Initialize chart
    function initChart() {
      const ctx = document.getElementById('activityChart').getContext('2d');
      chartInstance = new Chart(ctx, {
        type: 'line',
        data: {
          labels: Array.from({ length: 24 }, (_, i) => \`\${i}h\`),
          datasets: [{
            label: 'Transactions',
            data: state.stats.last24h || Array(24).fill(0),
            borderColor: 'rgb(59, 130, 246)',
            backgroundColor: 'rgba(59, 130, 246, 0.1)',
            tension: 0.4,
            fill: true
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { display: false }
          },
          scales: {
            y: { beginAtZero: true, ticks: { precision: 0 } }
          }
        }
      });
    }

    // Tab switching
    function switchTab(tab) {
      document.querySelectorAll('.tab-btn').forEach(btn => {
        btn.classList.remove('border-blue-500', 'text-blue-600');
        btn.classList.add('border-transparent', 'text-gray-500');
      });
      document.querySelectorAll('.tab-content').forEach(content => {
        content.classList.add('hidden');
      });

      document.getElementById(\`tab-\${tab}\`).classList.add('border-blue-500', 'text-blue-600');
      document.getElementById(\`tab-\${tab}\`).classList.remove('border-transparent', 'text-gray-500');
      document.getElementById(\`content-\${tab}\`).classList.remove('hidden');
    }

    // Reveal secret
    function revealSecret(fieldId) {
      const field = document.getElementById(fieldId);
      field.type = field.type === 'password' ? 'text' : 'password';
    }

    // Update secret
    async function updateSecret(fieldName) {
      const newValue = prompt(\`Enter new value for \${fieldName}:\`);
      if (!newValue) return;

      try {
        const res = await fetch('/admin/api/config', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ field: fieldName, value: newValue })
        });

        const data = await res.json();
        if (data.success) {
          alert(\`\${fieldName} updated successfully!\`);
          await loadConfig();
        } else {
          alert(\`Error: \${data.message}\`);
        }
      } catch (error) {
        alert('Network error');
      }
    }

    // Quick actions
    async function triggerCheck() {
      try {
        const res = await fetch('/admin/api/trigger', { method: 'POST' });
        const data = await res.json();
        alert(data.success ? 'Check triggered!' : 'Error: ' + data.error);
        await loadStats();
        await loadTransactions();
      } catch (error) {
        alert('Network error');
      }
    }

    async function testTelegram() {
      try {
        const res = await fetch('/admin/api/test-telegram', { method: 'POST' });
        const data = await res.json();
        alert(data.success ? 'Test message sent!' : 'Error: ' + data.message);
      } catch (error) {
        alert('Network error');
      }
    }

    async function resetState() {
      if (!confirm('Are you sure you want to reset all state? This will clear all transaction history.')) return;

      try {
        const res = await fetch('/reset', { method: 'POST' });
        alert('State reset successfully');
        await loadStats();
        await loadTransactions();
      } catch (error) {
        alert('Network error');
      }
    }

    async function logout() {
      try {
        await fetch('/admin/logout', { method: 'POST' });
        window.location.href = '/admin';
      } catch (error) {
        alert('Logout failed');
      }
    }

    // Start
    init();
  </script>
</body>
</html>`;
  return new Response(html, {
    headers: { "Content-Type": "text/html; charset=utf-8" }
  });
}

// src/worker.ts
function getTxnId(txn) {
  return `${txn.txnDesc.substring(0, 30)}:${txn.txnAmount}`;
}
var worker_default = {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "OPTIONS") {
      return new Response(null, {
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type"
        }
      });
    }
    if (url.pathname === "/" && request.method === "GET") {
      return new Response(JSON.stringify({
        status: "ok",
        service: "timocheck",
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      }), {
        headers: { "Content-Type": "application/json" }
      });
    }
    if (url.pathname === "/check" && request.method === "POST") {
      try {
        const result = await handleCheck(env);
        return new Response(JSON.stringify(result), {
          headers: { "Content-Type": "application/json" }
        });
      } catch (error) {
        return new Response(JSON.stringify({
          error: String(error)
        }), {
          status: 500,
          headers: { "Content-Type": "application/json" }
        });
      }
    }
    if (url.pathname === "/state" && request.method === "GET") {
      const seenTxns = await env.KV_STATE.get("seen_txns");
      return new Response(JSON.stringify({
        seen_txns: seenTxns,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      }), {
        headers: { "Content-Type": "application/json" }
      });
    }
    if (url.pathname === "/reset" && request.method === "POST") {
      await env.KV_STATE.delete("seen_txns");
      return new Response(JSON.stringify({
        status: "reset",
        message: "State cleared"
      }), {
        headers: { "Content-Type": "application/json" }
      });
    }
    if (url.pathname.startsWith("/admin")) {
      return handleAdminRoutes(request, env, handleCheck);
    }
    return new Response("Not Found", { status: 404 });
  },
  // Cron trigger
  async scheduled(controller, env) {
    console.log(`[Cron] Triggered at ${(/* @__PURE__ */ new Date()).toISOString()}`);
    try {
      const result = await handleCheck(env);
      console.log(`[Cron] Result: ${JSON.stringify(result)}`);
    } catch (error) {
      console.error(`[Cron] Error: ${error}`);
    }
  }
};
async function handleCheck(env) {
  const { potName, histories: txnHistories } = await fetchTransactions(env);
  if (txnHistories.length === 0) {
    return { new_transactions: 0, transactions: [] };
  }
  console.log("[Timo] Available groups:");
  for (const group of txnHistories) {
    console.log(`  - ${group.dispDate}: ${group.item.length} transactions`);
  }
  const dayGroups = ["H\xF4m nay", "H\xF4m qua", "Ng\xE0y h\xF4m tr\u01B0\u1EDBc"];
  const recentGroups = txnHistories.filter((g) => dayGroups.includes(g.dispDate));
  const recentTxns = recentGroups.flatMap((g) => g.item);
  console.log("[Timo] Available groups:");
  for (const group of txnHistories) {
    const isMonitored = dayGroups.includes(group.dispDate) ? " [MONITORED]" : "";
    console.log(`  - ${group.dispDate}: ${group.item.length} transactions${isMonitored}`);
  }
  const todayTxns = recentTxns;
  const saved = await env.KV_STATE.get("seen_txns");
  const seenTxns = saved ? JSON.parse(saved) : [];
  const newTxns = [];
  const updatedSeenTxns = new Set(seenTxns);
  for (const txn of todayTxns) {
    const txnId = getTxnId(txn);
    if (!updatedSeenTxns.has(txnId)) {
      newTxns.push(txn);
      updatedSeenTxns.add(txnId);
      console.log(`[Check] NEW: ${txn.txnDesc.substring(0, 40)}... (${txn.txnAmount})`);
      await storeTransaction(env, txnId, {
        amount: txn.txnAmount,
        description: txn.txnDesc,
        title: txn.txnTitle,
        timestamp: (/* @__PURE__ */ new Date()).toISOString(),
        notified: false
      });
    }
  }
  const savedSeenTxns = Array.from(updatedSeenTxns).slice(-50);
  await env.KV_STATE.put("seen_txns", JSON.stringify(savedSeenTxns));
  console.log(`[Check] Total: ${todayTxns.length}, New: ${newTxns.length}`);
  let notifiedCount = 0;
  if (newTxns.length > 0) {
    await sendTelegramNotifications(env, potName, newTxns);
    notifiedCount = newTxns.length;
    for (const txn of newTxns) {
      const txnId = getTxnId(txn);
      await storeTransaction(env, txnId, {
        amount: txn.txnAmount,
        description: txn.txnDesc,
        title: txn.txnTitle,
        timestamp: (/* @__PURE__ */ new Date()).toISOString(),
        notified: true
      });
    }
  }
  await storeActivityLog(env, {
    transactionsFound: todayTxns.length,
    newCount: newTxns.length
  });
  return {
    new_transactions: newTxns.length,
    transactions: newTxns
  };
}
async function fetchTransactions(env) {
  const body = JSON.stringify({
    size: 100,
    xidIndex: 0,
    hashVerifyCode: env.HASH_VERIFY_CODE,
    lang: "VN"
  });
  const response = await fetch("https://app2.timo.vn/moneypots/public/txn", {
    method: "POST",
    headers: {
      accept: "application/json, text/plain",
      "content-type": "application/json; charset=UTF-8",
      origin: "https://share.timo.vn",
      referer: "https://share.timo.vn/",
      "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36"
    },
    body
  });
  if (!response.ok) {
    throw new Error(`Timo API returned ${response.status}`);
  }
  const data = await response.json();
  return {
    potName: data.data?.potName || "Timo",
    histories: data.data?.txnHistories || []
  };
}
async function sendTelegramNotifications(env, potName, transactions) {
  const botToken = env.TELEGRAM_BOT_TOKEN;
  const chatId = env.TELEGRAM_CHAT_ID;
  if (!botToken || !chatId) {
    console.log("[Telegram] Not configured, skipping notification");
    return;
  }
  for (const tx of transactions) {
    const amount = Math.abs(tx.txnAmount).toLocaleString("vi-VN");
    const icon = tx.txnAmount >= 0 ? "\u{1F4E5}" : "\u{1F4E4}";
    const message = `
${icon} ${potName} - Giao d\u1ECBch m\u1EDBi

\u{1F4B0} S\u1ED1 ti\u1EC1n: ${tx.txnAmount >= 0 ? "+" : "-"}${amount} VND
\u{1F4CB} Ti\xEAu \u0111\u1EC1: ${tx.txnTitle}
\u{1F4DD} M\xF4 t\u1EA3: ${tx.txnDesc}
    `.trim();
    const tgUrl = `https://api.telegram.org/bot${botToken}/sendMessage`;
    await fetch(tgUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text: message,
        parse_mode: "HTML"
      })
    });
    await new Promise((r) => setTimeout(r, 100));
  }
  console.log(`[Telegram] Sent ${transactions.length} notification(s)`);
}
export {
  worker_default as default,
  handleCheck
};
