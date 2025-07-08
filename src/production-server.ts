import 'dotenv/config';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import morgan from 'morgan';
import { RateLimiterMemory } from 'rate-limiter-flexible';
import { v4 as uuidv4 } from 'uuid';
import path from 'path';
import { BookKnowledgeConfig, ServerConfig } from './types';
import { YamlUtils } from './utils/yaml';
import { createLogger } from './utils/logger';
import { registerAllTools } from './tools/simple-tools';

const logger = createLogger('ProductionMCPServer');

/**
 * Production-ready MCP Server with HTTP transport, security, and monitoring
 */
export class ProductionMCPServer {
  private server: Server;
  private config: BookKnowledgeConfig;
  private serverConfig: ServerConfig;
  private app: express.Application;
  private rateLimiter!: RateLimiterMemory;

  constructor(configPath: string, serverConfig?: Partial<ServerConfig>) {
    this.serverConfig = {
      host: process.env['HOST'] || '0.0.0.0',
      port: parseInt(process.env['PORT'] || '3000'),
      name: 'Production Book MCP Server',
      version: '1.0.0',
      logging: {
        level: process.env['NODE_ENV'] === 'development' ? 'debug' : 'info',
        colored: process.env['NODE_ENV'] === 'development',
        format: process.env['NODE_ENV'] === 'development' 
          ? '%(asctime)s [%(levelname)s] %(name)s: %(message)s'
          : 'json'
      },
      ...serverConfig
    };

    logger.info(`🚀 Initializing Production MCP Server`);
    logger.info(`📊 Environment: ${process.env['NODE_ENV'] || 'development'}`);
    logger.info(`🔧 Config: ${configPath}`);

    // Initialize Express app with security
    this.app = express();
    this.setupSecurity();
    this.setupMiddleware();
    this.setupRateLimiting();

    // Initialize MCP server
    this.server = new Server(
      {
        name: this.serverConfig.name,
        version: this.serverConfig.version
      },
      {
        capabilities: {
          tools: {}
        }
      }
    );

    this.config = {} as BookKnowledgeConfig;
    this.configPath = configPath;
  }

  private configPath: string;

  /**
   * Setup security middleware
   */
  private setupSecurity(): void {
    // Helmet for security headers
    this.app.use(helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          scriptSrc: ["'self'"],
          imgSrc: ["'self'", "data:", "https:"],
          connectSrc: ["'self'"],
          fontSrc: ["'self'"],
          objectSrc: ["'none'"],
          mediaSrc: ["'self'"],
          frameSrc: ["'none'"],
        },
      },
      crossOriginEmbedderPolicy: false, // Disable for HTTP streaming compatibility
    }));

    // CORS configuration
    const corsOptions = {
      origin: process.env['NODE_ENV'] === 'production' 
        ? process.env['ALLOWED_ORIGINS']?.split(',') || false
        : true,
      credentials: true,
      methods: ['GET', 'POST', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'Accept', 'Cache-Control'],
    };
    
    this.app.use(cors(corsOptions));
  }

  /**
   * Setup middleware stack
   */
  private setupMiddleware(): void {
    // Compression
    this.app.use(compression({
      filter: (req, res) => {
        if (req.headers['x-no-compression']) {
          return false;
        }
        return compression.filter(req, res);
      }
    }));

    // Request logging
    const logFormat = process.env['NODE_ENV'] === 'production' 
      ? 'combined' 
      : 'dev';
    
    this.app.use(morgan(logFormat, {
      stream: {
        write: (message: string) => {
          logger.info(message.trim());
        }
      }
    }));

    // Body parsing
    this.app.use(express.json({ 
      limit: '10mb',
      strict: true
    }));
    
    this.app.use(express.urlencoded({ 
      extended: false,
      limit: '10mb'
    }));

    // Request ID middleware
    this.app.use((req, res, next) => {
      req.id = uuidv4();
      res.setHeader('X-Request-ID', req.id);
      next();
    });
  }

  /**
   * Setup rate limiting
   */
  private setupRateLimiting(): void {
    this.rateLimiter = new RateLimiterMemory({
      points: parseInt(process.env['RATE_LIMIT_POINTS'] || '100'), // Number of requests
      duration: parseInt(process.env['RATE_LIMIT_DURATION'] || '60'), // Per 60 seconds
      blockDuration: parseInt(process.env['RATE_LIMIT_BLOCK_DURATION'] || '60'), // Block for 60 seconds
    });

    this.app.use(async (req, res, next) => {
      try {
        const key = req.ip || req.connection.remoteAddress || 'unknown';
        await this.rateLimiter.consume(key);
        next();
      } catch (rejRes: any) {
        const secs = Math.round((rejRes?.msBeforeNext || 60000) / 1000) || 1;
        res.set('Retry-After', String(secs));
        res.status(429).json({
          error: 'Too Many Requests',
          message: `Rate limit exceeded. Try again in ${secs} seconds.`,
          retryAfter: secs
        });
      }
    });
  }

  /**
   * Setup MCP endpoints with Streamable HTTP transport
   */
  private setupMCPEndpoints(): void {
    // Create Streamable HTTP transport with session management
    const isProduction = process.env['NODE_ENV'] === 'production';
    const allowedOrigins = isProduction ? process.env['ALLOWED_ORIGINS']?.split(',') : undefined;
    const allowedHosts = isProduction ? process.env['ALLOWED_HOSTS']?.split(',') : undefined;
    
    const transportOptions: any = {
      sessionIdGenerator: undefined,
      enableDnsRebindingProtection: isProduction
    };

    if (allowedOrigins) {
      transportOptions.allowedOrigins = allowedOrigins;
    }
    if (allowedHosts) {
      transportOptions.allowedHosts = allowedHosts;
    }

    const transport = new StreamableHTTPServerTransport(transportOptions);

    // Connect the MCP server to the transport
    this.server.connect(transport).catch((error) => {
      logger.error('❌ Failed to connect MCP server to transport:', error);
    });

    // Handle all MCP requests (GET, POST, DELETE) on the /mcp endpoint
    this.app.all('/mcp', async (req, res) => {
      try {
        logger.debug(`📨 MCP ${req.method} request from ${req.ip}`);
        
        // Handle the request using the Streamable HTTP transport
        await transport.handleRequest(req, res, req.body);
        
      } catch (error) {
        logger.error('❌ Failed to handle MCP request:', error);
        
        // Only send response if headers haven't been sent
        if (!res.headersSent) {
          res.status(500).json({
            error: 'Failed to process MCP request',
            message: error instanceof Error ? error.message : 'Unknown error',
            timestamp: new Date().toISOString(),
            requestId: req.id
          });
        }
      }
    });

    logger.info('🔧 MCP Streamable HTTP endpoint configured (stateless mode)');
  }

  /**
   * Setup application routes
   */
  private setupRoutes(): void {
    // Health check endpoint
    this.app.get('/health', (_req, res) => {
      const healthData = {
        status: 'healthy',
        timestamp: new Date().toISOString(),
        uptime: process.uptime(),
        version: this.serverConfig.version,
        environment: process.env['NODE_ENV'] || 'development',
        book: this.config.book ? {
          title: this.config.book.title,
          author: this.config.book.author,
          domain: this.config.book.domain,
          workflows: this.config.workflows.length
        } : null,
        memory: process.memoryUsage(),
        requestId: _req.id
      };

      res.json(healthData);
    });

    // Readiness check (for Kubernetes)
    this.app.get('/ready', (_req, res) => {
      if (this.config.book) {
        res.json({ status: 'ready', timestamp: new Date().toISOString() });
      } else {
        res.status(503).json({ 
          status: 'not ready', 
          message: 'Configuration not loaded',
          timestamp: new Date().toISOString() 
        });
      }
    });

    // Server info endpoint
    this.app.get('/info', (_req, res) => {
      res.json(this.getServerInfo());
    });

    // Metrics endpoint (basic)
    this.app.get('/metrics', (_req, res) => {
      const metrics = {
        uptime: process.uptime(),
        memory: process.memoryUsage(),
        cpu: process.cpuUsage(),
        version: this.serverConfig.version,
        environment: process.env['NODE_ENV'] || 'development',
        timestamp: new Date().toISOString()
      };
      res.json(metrics);
    });

    // Root endpoint
    this.app.get('/', (_req, res) => {
      res.json({
        name: this.serverConfig.name,
        version: this.serverConfig.version,
        message: 'Production Book MCP Server',
        book: this.config.book ? this.config.book.title : 'Not loaded',
        endpoints: {
          health: '/health',
          ready: '/ready',
          info: '/info',
          metrics: '/metrics',
          mcp: '/mcp'
        },
        documentation: 'https://modelcontextprotocol.io',
        timestamp: new Date().toISOString()
      });
    });

    // 404 handler
    this.app.use('*', (req, res) => {
      res.status(404).json({
        error: 'Not Found',
        message: `Route ${req.originalUrl} not found`,
        timestamp: new Date().toISOString(),
        requestId: req.id
      });
    });

    // Global error handler
    this.app.use((err: Error, req: express.Request, res: express.Response, _next: express.NextFunction) => {
      logger.error('Unhandled error:', {
        error: err.message,
        stack: err.stack,
        requestId: req.id,
        url: req.url,
        method: req.method
      });

      const isDev = process.env['NODE_ENV'] === 'development';
      
      res.status(500).json({
        error: 'Internal Server Error',
        message: isDev ? err.message : 'Something went wrong',
        ...(isDev && { stack: err.stack }),
        timestamp: new Date().toISOString(),
        requestId: req.id
      });
    });
  }

  /**
   * Initialize the server with configuration
   */
  async initialize(): Promise<void> {
    try {
      logger.info('📚 Loading book configuration...');
      this.config = await YamlUtils.loadBookConfig(this.configPath);
      
      logger.info(`✅ Loaded: ${this.config.book.title} by ${this.config.book.author}`);
      
      // Setup tools
      await this.setupTools();
      
      // Setup MCP endpoints first (before routes with 404 handler)
      this.setupMCPEndpoints();
      
      // Setup routes
      this.setupRoutes();
      
      logger.info('🎯 Production MCP Server initialized successfully');
    } catch (error) {
      logger.error('❌ Failed to initialize server:', error);
      throw error;
    }
  }

  /**
   * Setup all tools based on configuration
   */
  private async setupTools(): Promise<void> {
    logger.info('🔧 Setting up tools...');
    registerAllTools(this.server, this.config);
    
    const enabledTools = Object.entries(this.config.tools || {})
      .filter(([_, toolConfig]) => toolConfig.enabled)
      .map(([toolName, _]) => toolName);
    
    logger.info(`🛠️  Enabled tools: ${enabledTools.join(', ')}`);
    logger.info(`📋 Workflows: ${this.config.workflows.length}`);
  }

  /**
   * Start the production server
   */
  async start(): Promise<void> {
    logger.info(`🚀 Starting ${this.serverConfig.name} v${this.serverConfig.version}`);
    
    try {
      // Initialize if not already done
      if (!this.config.book) {
        await this.initialize();
      }
      
      // Start HTTP server
      const httpServer = this.app.listen(this.serverConfig.port, this.serverConfig.host, () => {
        logger.info('🌟 Server started successfully!');
        logger.info(`🌐 HTTP Server: http://${this.serverConfig.host}:${this.serverConfig.port}`);
        logger.info(`🔗 MCP Endpoint: http://${this.serverConfig.host}:${this.serverConfig.port}/mcp`);
        logger.info(`💚 Health Check: http://${this.serverConfig.host}:${this.serverConfig.port}/health`);
        logger.info(`📊 Book: ${this.config.book.title} by ${this.config.book.author}`);
        logger.info(`🛠️  Workflows: ${this.config.workflows.map(w => w.name).join(', ')}`);
        logger.info(`🔒 Security: ${process.env['NODE_ENV'] === 'production' ? 'Production' : 'Development'} mode`);
      });

      // Configure server timeouts
      httpServer.timeout = 30000; // 30 seconds
      httpServer.keepAliveTimeout = 65000; // 65 seconds (should be > load balancer timeout)
      httpServer.headersTimeout = 66000; // 66 seconds

      // Graceful shutdown handling
      const shutdown = (signal: string) => {
        logger.info(`📟 ${signal} received, shutting down gracefully...`);
        
        httpServer.close((err) => {
          if (err) {
            logger.error('❌ Error during server shutdown:', err);
            process.exit(1);
          }
          
          logger.info('✅ HTTP server closed');
          logger.info('👋 Goodbye!');
          process.exit(0);
        });

        // Force shutdown after 10 seconds
        setTimeout(() => {
          logger.error('⏰ Forced shutdown after 10 seconds');
          process.exit(1);
        }, 10000);
      };

      process.on('SIGTERM', () => shutdown('SIGTERM'));
      process.on('SIGINT', () => shutdown('SIGINT'));

      // Handle uncaught exceptions
      process.on('uncaughtException', (err) => {
        logger.error('💥 Uncaught Exception:', err);
        process.exit(1);
      });

      process.on('unhandledRejection', (reason, promise) => {
        logger.error('💥 Unhandled Rejection at:', promise, 'reason:', reason);
        process.exit(1);
      });
      
    } catch (error) {
      logger.error('❌ Failed to start server:', error);
      throw error;
    }
  }

  /**
   * Get comprehensive server information
   */
  getServerInfo(): any {
    return {
      server: {
        name: this.serverConfig.name,
        version: this.serverConfig.version,
        environment: process.env['NODE_ENV'] || 'development',
        transport: 'streamable-http',
        host: this.serverConfig.host,
        port: this.serverConfig.port,
        uptime: process.uptime(),
        timestamp: new Date().toISOString()
      },
      book: this.config.book ? {
        title: this.config.book.title,
        author: this.config.book.author,
        domain: this.config.book.domain,
        version: this.config.book.version,
        description: this.config.book.description
      } : null,
      workflows: {
        count: this.config.workflows ? this.config.workflows.length : 0,
        list: this.config.workflows ? this.config.workflows.map(w => ({
          name: w.name,
          description: w.description,
          tool_name: w.name.toLowerCase().replace(/\s+/g, '_')
        })) : []
      },
      tools: {
        enabled: this.config.tools ? 
          Object.entries(this.config.tools)
            .filter(([_, toolConfig]) => toolConfig.enabled)
            .map(([toolName, _]) => toolName) : [],
        total: Object.keys(this.config.tools || {}).length
      },
      endpoints: {
        mcp: '/mcp',
        health: '/health',
        ready: '/ready',
        info: '/info',
        metrics: '/metrics'
      },
      features: {
        yaml_editing: true,
        automatic_backups: true,
        structured_logging: true,
        rate_limiting: true,
        security_headers: true,
        compression: true,
        monitoring: true
      }
    };
  }
}

/**
 * Main entry point for production server
 */
async function main(): Promise<void> {
  try {
    // Validate required environment variables
    const requiredEnvVars = ['NODE_ENV'];
    const missingEnvVars = requiredEnvVars.filter(envVar => !process.env[envVar]);
    
    if (missingEnvVars.length > 0) {
      logger.warn(`⚠️  Missing environment variables: ${missingEnvVars.join(', ')}`);
      logger.info('🔧 Using default values...');
    }

    // Get config path from environment or use default
    const configPath = process.env['CONFIG_PATH'] || path.join(__dirname, '..', 'books', 'structure.yaml');
    
    logger.info('🎬 Starting Production Book MCP Server...');
    logger.info(`📁 Configuration: ${configPath}`);
    logger.info(`🌍 Environment: ${process.env['NODE_ENV'] || 'development'}`);
    logger.info(`🏠 Host: ${process.env['HOST'] || '0.0.0.0'}`);
    logger.info(`🚪 Port: ${process.env['PORT'] || '3000'}`);
    
    // Create and start server
    const server = new ProductionMCPServer(configPath);
    await server.start();
    
  } catch (error) {
    logger.error('💥 Failed to start production server:', error);
    process.exit(1);
  }
}

// Extend Express Request interface to include id
declare global {
  namespace Express {
    interface Request {
      id?: string;
    }
  }
}

// Run if this is the main module
if (require.main === module) {
  main().catch((error) => {
    console.error('💥 Fatal error:', error);
    process.exit(1);
  });
}

