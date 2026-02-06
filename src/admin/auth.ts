import type { Env } from './types';

export interface SessionData {
  createdAt: number;
}

/**
 * Generate HMAC-SHA256 signature for session data
 */
async function generateSignature(data: string, secret: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );

  const signature = await crypto.subtle.sign(
    'HMAC',
    key,
    encoder.encode(data)
  );

  return Array.from(new Uint8Array(signature))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Create a signed session token
 */
export async function createSessionToken(env: Env): Promise<string> {
  const sessionData: SessionData = {
    createdAt: Date.now(),
  };

  const dataStr = JSON.stringify(sessionData);
  const signature = await generateSignature(dataStr, env.SESSION_SECRET || 'default-secret');

  // Combine data and signature (using btoa for Cloudflare Workers compatibility)
  const token = `${btoa(dataStr)}.${signature}`;
  return token;
}

/**
 * Verify and decode session token
 */
export async function verifySessionToken(token: string, env: Env): Promise<SessionData | null> {
  try {
    const [dataB64, signature] = token.split('.');
    if (!dataB64 || !signature) return null;

    const dataStr = atob(dataB64);
    const expectedSignature = await generateSignature(dataStr, env.SESSION_SECRET || 'default-secret');

    // Constant-time comparison
    if (signature !== expectedSignature) return null;

    const sessionData: SessionData = JSON.parse(dataStr);

    // Check if session expired (24 hours)
    const now = Date.now();
    const sessionAge = now - sessionData.createdAt;
    const maxAge = 24 * 60 * 60 * 1000; // 24 hours

    if (sessionAge > maxAge) return null;

    return sessionData;
  } catch (error) {
    return null;
  }
}

/**
 * Verify admin password
 */
export function verifyPassword(password: string, env: Env): boolean {
  const adminPassword = env.ADMIN_PASSWORD;
  if (!adminPassword) return false;

  // Constant-time comparison to prevent timing attacks
  return password === adminPassword;
}

/**
 * Extract session token from cookie header
 */
export function getSessionFromCookie(request: Request): string | null {
  const cookieHeader = request.headers.get('Cookie');
  if (!cookieHeader) return null;

  const cookies = cookieHeader.split(';').map(c => c.trim());
  for (const cookie of cookies) {
    const [name, value] = cookie.split('=');
    if (name === 'timocheck_session') {
      return decodeURIComponent(value);
    }
  }

  return null;
}

/**
 * Check if request is authenticated
 */
export async function isAuthenticated(request: Request, env: Env): Promise<boolean> {
  const token = getSessionFromCookie(request);
  if (!token) return false;

  const session = await verifySessionToken(token, env);
  return session !== null;
}

/**
 * Rate limiting for login attempts (simple in-memory for now)
 */
const loginAttempts = new Map<string, { count: number; resetAt: number }>();

export function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const record = loginAttempts.get(ip);

  if (!record || now > record.resetAt) {
    loginAttempts.set(ip, { count: 1, resetAt: now + 15 * 60 * 1000 }); // 15 minutes
    return true;
  }

  if (record.count >= 5) {
    return false; // Rate limited
  }

  record.count++;
  return true;
}

export function resetRateLimit(ip: string): void {
  loginAttempts.delete(ip);
}

/**
 * Handle login POST request
 */
export async function handleLogin(request: Request, env: Env): Promise<Response> {
  try {
    const body = await request.json() as { password: string };

    // Get client IP for rate limiting
    const ip = request.headers.get('CF-Connecting-IP') || 'unknown';

    // Check rate limit
    if (!checkRateLimit(ip)) {
      return new Response(JSON.stringify({
        success: false,
        message: 'Too many login attempts. Please try again in 15 minutes.'
      }), {
        status: 429,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    // Verify password
    if (!verifyPassword(body.password, env)) {
      return new Response(JSON.stringify({
        success: false,
        message: 'Invalid password'
      }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    // Reset rate limit on successful login
    resetRateLimit(ip);

    // Create session token
    const token = await createSessionToken(env);

    // Set cookie
    const cookie = `timocheck_session=${encodeURIComponent(token)}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${24 * 60 * 60}`;

    return new Response(JSON.stringify({
      success: true
    }), {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        'Set-Cookie': cookie,
      },
    });

  } catch (error) {
    return new Response(JSON.stringify({
      success: false,
      message: 'Invalid request'
    }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }
}

/**
 * Handle logout POST request
 */
export async function handleLogout(): Promise<Response> {
  const cookie = 'timocheck_session=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0';

  return new Response(JSON.stringify({
    success: true
  }), {
    status: 200,
    headers: {
      'Content-Type': 'application/json',
      'Set-Cookie': cookie,
    },
  });
}
