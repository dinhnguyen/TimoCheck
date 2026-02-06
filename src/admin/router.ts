import type { Env } from './types';
import { isAuthenticated, handleLogin, handleLogout } from './auth';
import {
  handleGetConfig,
  handleUpdateConfig,
  handleGetStats,
  handleGetTransactions,
  handleTrigger,
  handleTestTelegram,
} from './api';

/**
 * Route admin requests
 */
export async function handleAdminRoutes(
  request: Request,
  env: Env,
  handleCheck: (env: Env) => Promise<any>
): Promise<Response> {
  const url = new URL(request.url);

  // Login endpoint (no auth required)
  if (url.pathname === '/admin/login' && request.method === 'POST') {
    return handleLogin(request, env);
  }

  // Logout endpoint
  if (url.pathname === '/admin/logout' && request.method === 'POST') {
    return handleLogout();
  }

  // Check authentication for all other admin routes
  const authenticated = await isAuthenticated(request, env);

  // Serve login page if not authenticated
  if (url.pathname === '/admin' && !authenticated) {
    return serveLoginPage();
  }

  // Serve dashboard if authenticated
  if (url.pathname === '/admin' && authenticated) {
    return serveDashboard();
  }

  // API routes require authentication
  if (!authenticated) {
    return new Response(JSON.stringify({
      error: 'Unauthorized'
    }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  // API endpoints
  if (url.pathname === '/admin/api/config' && request.method === 'GET') {
    return handleGetConfig(env);
  }

  if (url.pathname === '/admin/api/config' && request.method === 'POST') {
    return handleUpdateConfig(request, env);
  }

  if (url.pathname === '/admin/api/stats' && request.method === 'GET') {
    return handleGetStats(env);
  }

  if (url.pathname === '/admin/api/transactions' && request.method === 'GET') {
    return handleGetTransactions(env);
  }

  if (url.pathname === '/admin/api/trigger' && request.method === 'POST') {
    return handleTrigger(env, handleCheck);
  }

  if (url.pathname === '/admin/api/test-telegram' && request.method === 'POST') {
    return handleTestTelegram(env);
  }

  return new Response('Not Found', { status: 404 });
}

/**
 * Serve login page
 */
function serveLoginPage(): Response {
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
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  });
}

/**
 * Serve dashboard
 */
function serveDashboard(): Response {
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
          <span id="lastCheck" class="text-sm text-gray-600">—</span>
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
        <p id="totalTxns" class="text-3xl font-bold text-gray-800">—</p>
      </div>

      <!-- New Today -->
      <div class="bg-white rounded-lg shadow p-6">
        <div class="flex items-center justify-between mb-2">
          <h3 class="text-sm font-medium text-gray-600">New Today</h3>
          <svg class="w-5 h-5 text-green-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4"></path>
          </svg>
        </div>
        <p id="newToday" class="text-3xl font-bold text-gray-800">—</p>
      </div>

      <!-- Last 24h Chart -->
      <div class="bg-white rounded-lg shadow p-6 col-span-2">
        <h3 class="text-sm font-medium text-gray-600 mb-4">Last 24h Activity</h3>
        <div style="height: 200px;">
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
              <span id="timoStatus" class="text-sm font-medium">—</span>
            </div>
            <div class="flex items-center justify-between">
              <span class="text-sm text-gray-600">Telegram</span>
              <span id="telegramStatus" class="text-sm font-medium">—</span>
            </div>
            <div class="flex items-center justify-between">
              <span class="text-sm text-gray-600">KV Latency</span>
              <span id="kvLatency" class="text-sm font-medium">—</span>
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
                  <p id="cfApiStatus" class="text-sm text-gray-600">—</p>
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
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  });
}
