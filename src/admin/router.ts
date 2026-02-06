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
  // Will be implemented in next task
  const html = '<h1>Dashboard - TODO</h1>';

  return new Response(html, {
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  });
}
