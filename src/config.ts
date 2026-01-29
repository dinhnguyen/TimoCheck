import * as fs from "fs";
import * as path from "path";
import yaml from "js-yaml";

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

export interface Transaction {
  id: string;
  amount: number;
  description: string;
  timestamp: string;
  type: "IN" | "OUT";
}

let cachedConfig: Config | null = null;

export function loadConfig(configPath?: string): Config {
  if (cachedConfig) {
    return cachedConfig;
  }

  const filePath = configPath || path.join(process.cwd(), "config.yaml");

  if (!fs.existsSync(filePath)) {
    throw new Error(`Config file not found: ${filePath}`);
  }

  const fileContent = fs.readFileSync(filePath, "utf-8");
  const config = yaml.load(fileContent) as Config;

  // cookies is optional
  if (!config.monitor?.interval_seconds) {
    config.monitor = { interval_seconds: 60 };
  }

  cachedConfig = config;
  return config;
}

export function getEnv(name: string, defaultValue: string = ""): string {
  return process.env[name] || defaultValue;
}

export function getEnvNumber(name: string, defaultValue: number): number {
  const value = process.env[name];
  if (value === undefined) return defaultValue;
  const parsed = parseInt(value, 10);
  return isNaN(parsed) ? defaultValue : parsed;
}
