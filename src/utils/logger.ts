import { LoggingConfig } from '../types';

/**
 * ANSI color codes for colored logging
 */
const COLORS = {
  DEBUG: '\x1b[36m',    // Cyan
  INFO: '\x1b[32m',     // Green
  WARN: '\x1b[33m',     // Yellow
  ERROR: '\x1b[31m',    // Red
  CRITICAL: '\x1b[35m', // Magenta
  RESET: '\x1b[0m'
} as const;

/**
 * Log levels
 */
const LOG_LEVELS = {
  debug: 0,
  info: 1,
  warn: 2,
  error: 3
} as const;

/**
 * Logger class with colored output support
 */
export class Logger {
  private config: LoggingConfig;
  private name: string;

  constructor(name: string, config: LoggingConfig) {
    this.name = name;
    this.config = config;
  }

  private formatMessage(level: keyof typeof LOG_LEVELS, message: string, ...args: any[]): string {
    const timestamp = new Date().toISOString().replace('T', ' ').slice(0, 19);
    const levelStr = level.toUpperCase();
    const coloredLevel = this.config.colored ? 
      `${COLORS[levelStr as keyof typeof COLORS]}${levelStr}${COLORS.RESET}` : 
      levelStr;
    
    const formattedMessage = args.length > 0 ? 
      `${message} ${args.map(arg => typeof arg === 'object' ? JSON.stringify(arg) : String(arg)).join(' ')}` : 
      message;

    return `${timestamp} [${coloredLevel}] ${this.name}: ${formattedMessage}`;
  }

  private shouldLog(level: keyof typeof LOG_LEVELS): boolean {
    return LOG_LEVELS[level] >= LOG_LEVELS[this.config.level];
  }

  debug(message: string, ...args: any[]): void {
    if (this.shouldLog('debug')) {
      console.log(this.formatMessage('debug', message, ...args));
    }
  }

  info(message: string, ...args: any[]): void {
    if (this.shouldLog('info')) {
      console.log(this.formatMessage('info', message, ...args));
    }
  }

  warn(message: string, ...args: any[]): void {
    if (this.shouldLog('warn')) {
      console.warn(this.formatMessage('warn', message, ...args));
    }
  }

  error(message: string, ...args: any[]): void {
    if (this.shouldLog('error')) {
      console.error(this.formatMessage('error', message, ...args));
    }
  }
}

/**
 * Create a logger instance
 */
export function createLogger(name: string, config?: Partial<LoggingConfig>): Logger {
  const isDebugLogging = process.env['DEBUG_LOGGING'] === 'true';
  const defaultConfig: LoggingConfig = {
    level: isDebugLogging ? 'debug' : (process.env['NODE_ENV'] === 'development' ? 'debug' : 'info'),
    colored: process.env['DISABLE_LOGGING_COLORS'] !== 'true',
    format: '%(asctime)s [%(levelname)s] %(name)s: %(message)s'
  };

  const finalConfig = { ...defaultConfig, ...config };
  return new Logger(name, finalConfig);
}

/**
 * Default logger instance
 */
export const logger = createLogger('BookMCPServer');