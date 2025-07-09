import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import express from 'express';
import helmet from 'helmet';
import compression from 'compression';
import morgan from 'morgan';
import path from 'path';
import dotenv from 'dotenv';
import { BookKnowledgeConfig, ServerConfig } from './types';
import { AuthInfo } from '@modelcontextprotocol/sdk/server/auth/types.js';
import { YamlUtils } from './utils/yaml';
import { createLogger } from './utils/logger';
import { registerAllTools } from './tools/simple-tools';
import { randomUUID } from 'crypto';

// Load environment variables
dotenv.config();

const logger = createLogger('OAuthHTTPBookMCPServer');

/**
 * OAuth-enabled HTTP version of the BookMCPServer
 */
export class OAuthHTTPBookMCPServer {
  private server: Server;
  private config: BookKnowledgeConfig;
  private serverConfig: ServerConfig;
  private app: express.Application;
  private transport: StreamableHTTPServerTransport;

  constructor(configPath: string, serverConfig?: Partial<ServerConfig>) {
    this.serverConfig = {
      host: '0.0.0.0',
      port: 3000,
      name: 'Book MCP Server (OAuth HTTP)',
      version: '1.0.0',
      logging: {
        level: process.env['NODE_ENV'] === 'development' ? 'debug' : 'info',
        colored: true,
        format: '%(asctime)s [%(levelname)s] %(name)s: %(message)s'
      },
      ...serverConfig
    };

    logger.info(`Initializing OAuth HTTP BookMCPServer with config: ${configPath}`);

    // Initialize Express app
    this.app = express();
    this.configPath = configPath;
    this.config = {} as BookKnowledgeConfig;
    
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

    // Initialize StreamableHTTP transport
    this.transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: () => randomUUID(),
    });
  }

  private configPath: string;

  /**
   * Setup Express middleware and routes
   */
  private setupExpress(): void {
    // Security middleware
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
      crossOriginEmbedderPolicy: false,
    }));

    // Compression
    this.app.use(compression());

    // Request logging
    this.app.use(morgan('combined', {
      stream: {
        write: (message) => logger.info(message.trim())
      }
    }));

    // Parse JSON bodies
    this.app.use(express.json({ limit: '10mb' }));
    this.app.use(express.urlencoded({ extended: true, limit: '10mb' }));

    // Trust proxy for production deployment
    if (process.env['NODE_ENV'] === 'production') {
      this.app.set('trust proxy', 1);
    }
  }

  /**
   * Setup OAuth-protected routes
   */
  private setupOAuthRoutes(): void {
    // Public health check (no auth required)
    this.app.get('/health', (_req, res) => {
      res.json({
        status: 'healthy',
        server: this.serverConfig.name,
        version: this.serverConfig.version,
        timestamp: new Date().toISOString(),
        auth: {
          enabled: true,
          method: 'bearer_token',
        },
        book: this.config.book ? {
          title: this.config.book.title,
          author: this.config.book.author,
          domain: this.config.book.domain
        } : null
      });
    });

    // Public info endpoint (no auth required)
    this.app.get('/info', (_req, res) => {
      res.json(this.getServerInfo());
    });

    // Public root endpoint
    this.app.get('/', (_req, res) => {
      res.json({
        message: 'TypeScript Book MCP Server with StreamableHTTP',
        version: this.serverConfig.version,
        auth: {
          enabled: true,
          method: 'bearer_token',
        },
        endpoints: {
          health: '/health',
          info: '/info',
          mcp: '/mcp',
          docs: '/docs'
        },
        book: this.config.book ? this.config.book.title : 'Not loaded'
      });
    });

    // Protected MCP Streamable HTTP endpoint
    this.app.use('/mcp', (req, res, next): void => {
      // Add bearer token validation middleware here
      // For now, we'll set up a basic auth check
      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        res.status(401).json({ error: 'Missing or invalid authorization header' });
        return;
      }
      
      // Extract token and add auth info to request
      const token = authHeader.substring(7);
      // TODO: Validate token with Auth0 and set req.auth
      (req as any).auth = {
        token,
        clientId: 'placeholder',
        scopes: ['mcp:access'],
      } as AuthInfo;
      
      next();
    });
    
    // Handle MCP requests through StreamableHTTP transport
    this.app.all('/mcp', async (req, res) => {
      try {
        await this.transport.handleRequest(req as any, res, req.body);
      } catch (error) {
        logger.error('Error handling MCP request:', error);
        if (!res.headersSent) {
          res.status(500).json({ error: 'Internal server error' });
        }
      }
    });

    // Protected user info endpoint
    this.app.get('/user', (req, res): void => {
      const authInfo = (req as any).auth as AuthInfo;
      if (!authInfo) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      res.json({
        auth: {
          clientId: authInfo.clientId,
          scopes: authInfo.scopes,
          token: authInfo.token.substring(0, 10) + '...',
          expiresAt: authInfo.expiresAt,
          resource: authInfo.resource?.toString(),
        },
      });
    });

    // Serve static files for documentation and testing
    this.app.use('/docs', express.static(path.join(__dirname, '..', 'docs')));
    this.app.use('/test', express.static(path.join(__dirname, '..')));

    // Error handling middleware
    this.app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
      logger.error('Express error:', err);
      res.status(500).json({ 
        error: 'Internal server error',
        message: process.env['NODE_ENV'] === 'development' ? err.message : 'An error occurred'
      });
    });

    // 404 handler
    this.app.use((_req, res) => {
      res.status(404).json({ error: 'Not found' });
    });
  }

  /**
   * Initialize the server with configuration
   */
  async initialize(): Promise<void> {
    try {
      logger.info('Loading book configuration...');
      this.config = await YamlUtils.loadBookConfig(this.configPath);
      
      logger.info(`Loaded configuration for book: ${this.config.book.title} by ${this.config.book.author}`);
      
      // Connect MCP server to transport
      await this.server.connect(this.transport);
      
      // Setup tools
      await this.setupTools();
      
      logger.info('OAuth HTTP BookMCPServer initialized successfully');
    } catch (error) {
      logger.error('Failed to initialize server:', error);
      throw error;
    }
  }

  /**
   * Setup all tools based on configuration with OAuth context
   */
  private async setupTools(): Promise<void> {
    logger.info('Setting up tools with OAuth context...');
    
    // Register all tools
    registerAllTools(this.server, this.config);
    
    logger.info('All tools with OAuth context setup completed');
  }

  /**
   * Start the OAuth-enabled HTTP server
   */
  async start(): Promise<void> {
    logger.info(`Starting ${this.serverConfig.name} v${this.serverConfig.version}`);
    
    try {
      // Initialize if not already done
      if (!this.config.book) {
        await this.initialize();
      }

      // Setup Express middleware and routes
      this.setupExpress();
      this.setupOAuthRoutes();

      // Start HTTP server
      const httpServer = this.app.listen(this.serverConfig.port, this.serverConfig.host, () => {
        logger.info(`🚀 MCP Server with StreamableHTTP started successfully!`);
        logger.info(`📊 Book: ${this.config.book.title} by ${this.config.book.author}`);
        logger.info(`🌐 HTTP Server: http://${this.serverConfig.host}:${this.serverConfig.port}`);
        logger.info(`🔗 MCP Endpoint: http://${this.serverConfig.host}:${this.serverConfig.port}/mcp`);
        logger.info(`💚 Health Check: http://${this.serverConfig.host}:${this.serverConfig.port}/health`);
        logger.info(`📚 Available workflows: ${this.config.workflows.map(w => w.name).join(', ')}`);
      });

      // Graceful shutdown handling
      const gracefulShutdown = (signal: string) => {
        logger.info(`${signal} received, shutting down gracefully...`);
        httpServer.close(() => {
          logger.info('HTTP server closed');
          process.exit(0);
        });
      };

      process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
      process.on('SIGINT', () => gracefulShutdown('SIGINT'));
      
    } catch (error) {
      logger.error('Failed to start OAuth server:', error);
      throw error;
    }
  }

  /**
   * Get server information
   */
  getServerInfo(): any {
    return {
      name: this.serverConfig.name,
      version: this.serverConfig.version,
      transport: 'streamable-http',
      host: this.serverConfig.host,
      port: this.serverConfig.port,
      auth: {
        enabled: true,
        method: 'bearer_token',
      },
      book: this.config.book ? {
        title: this.config.book.title,
        author: this.config.book.author,
        domain: this.config.book.domain,
        version: this.config.book.version
      } : null,
      workflows_count: this.config.workflows ? this.config.workflows.length : 0,
      enabled_tools: this.config.tools ? 
        Object.entries(this.config.tools)
          .filter(([_, toolConfig]) => toolConfig.enabled)
          .map(([toolName, _]) => toolName) : [],
      endpoints: {
        mcp: '/mcp',
        health: '/health',
        info: '/info',
        user: '/user'
      }
    };
  }
}

/**
 * Main entry point for OAuth HTTP server
 */
async function main(): Promise<void> {
  try {
    // Get config path from environment or use default
    const configPath = process.env['CONFIG_PATH'] || path.join(__dirname, '..', 'books', 'structure.yaml');
    const port = parseInt(process.env['PORT'] || '3000');
    const host = process.env['HOST'] || '0.0.0.0';
    
    logger.info('Starting OAuth-enabled Book MCP HTTP Server...');
    logger.info(`Using configuration: ${configPath}`);
    logger.info(`Server will listen on: ${host}:${port}`);
    
    // Create and start server
    const server = new OAuthHTTPBookMCPServer(configPath, { host, port });
    await server.start();
    
  } catch (error) {
    logger.error('Failed to start OAuth HTTP server:', error);
    process.exit(1);
  }
}

// Run if this is the main module
if (require.main === module) {
  main().catch((error) => {
    console.error('Fatal error:', error);
    process.exit(1);
  });
}