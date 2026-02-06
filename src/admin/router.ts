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
  // Will be implemented in next task
  const html = '<h1>Login Page - TODO</h1>';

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
