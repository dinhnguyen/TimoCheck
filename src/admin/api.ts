import type { Env } from './types';
import {
  getAllTransactions,
  getTransactionStats,
  getSystemHealth,
  maskSecret
} from './storage';

/**
 * GET /admin/api/config - Get current configuration
 */
export async function handleGetConfig(env: Env): Promise<Response> {
  const config = {
    hashVerifyCode: maskSecret(env.HASH_VERIFY_CODE || ''),
    telegramBotToken: maskSecret(env.TELEGRAM_BOT_TOKEN || ''),
    telegramChatId: env.TELEGRAM_CHAT_ID || '',
    cloudflareApiToken: env.CLOUDFLARE_API_TOKEN ? '••••••configured' : 'not_set',
  };

  return new Response(JSON.stringify(config), {
    headers: { 'Content-Type': 'application/json' },
  });
}

/**
 * POST /admin/api/config - Update configuration secret
 */
export async function handleUpdateConfig(request: Request, env: Env): Promise<Response> {
  try {
    const body = await request.json() as { field: string; value: string };

    if (!body.field || !body.value) {
      return new Response(JSON.stringify({
        success: false,
        message: 'Missing field or value'
      }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    // Validate field name
    const allowedFields = ['HASH_VERIFY_CODE', 'TELEGRAM_BOT_TOKEN', 'TELEGRAM_CHAT_ID'];
    if (!allowedFields.includes(body.field)) {
      return new Response(JSON.stringify({
        success: false,
        message: 'Invalid field name'
      }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    // Check if Cloudflare API token is configured
    if (!env.CLOUDFLARE_API_TOKEN || !env.CLOUDFLARE_ACCOUNT_ID || !env.CLOUDFLARE_WORKER_NAME) {
      return new Response(JSON.stringify({
        success: false,
        message: 'Cloudflare API not configured. Set CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID, and CLOUDFLARE_WORKER_NAME.'
      }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    // Update secret via Cloudflare API
    const url = `https://api.cloudflare.com/client/v4/accounts/${env.CLOUDFLARE_ACCOUNT_ID}/workers/scripts/${env.CLOUDFLARE_WORKER_NAME}/secrets`;

    const response = await fetch(url, {
      method: 'PUT',
      headers: {
        'Authorization': `Bearer ${env.CLOUDFLARE_API_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: body.field,
        text: body.value,
        type: 'secret_text',
      }),
    });

    if (!response.ok) {
      const error = await response.text();
      return new Response(JSON.stringify({
        success: false,
        message: `Cloudflare API error: ${error}`
      }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    // Validate the new value
    let validated = false;
    if (body.field === 'HASH_VERIFY_CODE') {
      validated = await validateTimoApiKey(body.value);
    } else if (body.field === 'TELEGRAM_BOT_TOKEN') {
      validated = await validateTelegramToken(body.value);
    } else {
      validated = true; // TELEGRAM_CHAT_ID doesn't need validation
    }

    return new Response(JSON.stringify({
      success: true,
      validated,
      message: `${body.field} updated successfully${validated ? ' and validated' : ''}`
    }), {
      headers: { 'Content-Type': 'application/json' },
    });

  } catch (error) {
    return new Response(JSON.stringify({
      success: false,
      message: String(error)
    }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
}

/**
 * GET /admin/api/stats - Get transaction statistics
 */
export async function handleGetStats(env: Env): Promise<Response> {
  try {
    const stats = await getTransactionStats(env);
    const health = await getSystemHealth(env);

    const response = {
      ...stats,
      systemHealth: health,
    };

    return new Response(JSON.stringify(response), {
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (error) {
    return new Response(JSON.stringify({
      error: String(error)
    }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
}

/**
 * GET /admin/api/transactions - Get recent transactions
 */
export async function handleGetTransactions(env: Env): Promise<Response> {
  try {
    const transactions = await getAllTransactions(env, 50);

    return new Response(JSON.stringify({
      transactions,
      total: transactions.length,
    }), {
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (error) {
    return new Response(JSON.stringify({
      error: String(error)
    }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
}

/**
 * POST /admin/api/trigger - Manually trigger transaction check
 */
export async function handleTrigger(
  env: Env,
  checkFn: (env: Env) => Promise<any>
): Promise<Response> {
  try {
    const result = await checkFn(env);
    return new Response(JSON.stringify({
      success: true,
      result
    }), {
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (error) {
    return new Response(JSON.stringify({
      error: String(error)
    }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
}

/**
 * POST /admin/api/test-telegram - Send test Telegram message
 */
export async function handleTestTelegram(env: Env): Promise<Response> {
  try {
    if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) {
      return new Response(JSON.stringify({
        success: false,
        message: 'Telegram not configured'
      }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const message = '🧪 Test message from TimoCheck Dashboard';
    const url = `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`;

    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: env.TELEGRAM_CHAT_ID,
        text: message,
      }),
    });

    if (!response.ok) {
      const error = await response.text();
      return new Response(JSON.stringify({
        success: false,
        message: `Telegram API error: ${error}`
      }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({
      success: true,
      message: 'Test message sent successfully'
    }), {
      headers: { 'Content-Type': 'application/json' },
    });

  } catch (error) {
    return new Response(JSON.stringify({
      success: false,
      message: String(error)
    }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
}

/**
 * Helper: Validate Timo API key
 */
async function validateTimoApiKey(hashVerifyCode: string): Promise<boolean> {
  try {
    const response = await fetch('https://app2.timo.vn/moneypots/public/txn', {
      method: 'POST',
      headers: {
        'accept': 'application/json',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        size: 1,
        xidIndex: 0,
        hashVerifyCode,
        lang: 'VN',
      }),
    });

    return response.ok;
  } catch (error) {
    return false;
  }
}

/**
 * Helper: Validate Telegram bot token
 */
async function validateTelegramToken(token: string): Promise<boolean> {
  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/getMe`);
    return response.ok;
  } catch (error) {
    return false;
  }
}
