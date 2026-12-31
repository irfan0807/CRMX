/**
 * Logger Utility for SAP Integration
 */

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface LogEntry {
  timestamp: Date;
  level: LogLevel;
  message: string;
  context?: Record<string, any>;
  error?: Error;
}

export class Logger {
  private name: string;
  private level: LogLevel;
  private handlers: LogHandler[];

  constructor(name: string, level: LogLevel = 'info') {
    this.name = name;
    this.level = level;
    this.handlers = [new ConsoleLogHandler()];
  }

  addHandler(handler: LogHandler): void {
    this.handlers.push(handler);
  }

  debug(message: string, context?: Record<string, any>): void {
    this.log('debug', message, context);
  }

  info(message: string, context?: Record<string, any>): void {
    this.log('info', message, context);
  }

  warn(message: string, context?: Record<string, any>): void {
    this.log('warn', message, context);
  }

  error(message: string, error?: Error | any, context?: Record<string, any>): void {
    this.log('error', message, context, error instanceof Error ? error : new Error(String(error)));
  }

  private log(level: LogLevel, message: string, context?: Record<string, any>, error?: Error): void {
    if (!this.shouldLog(level)) return;

    const entry: LogEntry = {
      timestamp: new Date(),
      level,
      message: `[${this.name}] ${message}`,
      context,
      error,
    };

    this.handlers.forEach(handler => handler.handle(entry));
  }

  private shouldLog(level: LogLevel): boolean {
    const levels: LogLevel[] = ['debug', 'info', 'warn', 'error'];
    return levels.indexOf(level) >= levels.indexOf(this.level);
  }
}

export interface LogHandler {
  handle(entry: LogEntry): void;
}

export class ConsoleLogHandler implements LogHandler {
  handle(entry: LogEntry): void {
    const timestamp = entry.timestamp.toISOString();
    const prefix = `${timestamp} [${entry.level.toUpperCase()}]`;
    
    switch (entry.level) {
      case 'debug':
        console.debug(prefix, entry.message, entry.context || '');
        break;
      case 'info':
        console.info(prefix, entry.message, entry.context || '');
        break;
      case 'warn':
        console.warn(prefix, entry.message, entry.context || '');
        break;
      case 'error':
        console.error(prefix, entry.message, entry.context || '', entry.error || '');
        break;
    }
  }
}

export class DatabaseLogHandler implements LogHandler {
  private tableName: string;

  constructor(tableName: string = 'integration_logs') {
    this.tableName = tableName;
  }

  async handle(entry: LogEntry): Promise<void> {
    // In production, this would insert into a database
    // For now, we just format the entry
    const _logRecord = {
      timestamp: entry.timestamp,
      level: entry.level,
      message: entry.message,
      context: JSON.stringify(entry.context),
      error_message: entry.error?.message,
      error_stack: entry.error?.stack,
    };
    
    // Would execute: INSERT INTO ${this.tableName} ...
  }
}
