import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import express from 'express';
import cors from 'cors';
import path from 'path';
import { BookKnowledgeConfig, ServerConfig } from './types';
import { YamlUtils } from './utils/yaml';
import { createLogger } from './utils/logger';
import { registerAllTools } from './tools/simple-tools';

const logger = createLogger('HTTPBookMCPServer');

/**
 * HTTP version of the BookMCPServer for remote deployment
 */
export class HTTPBookMCPServer {
  private server: Server;
  private config: BookKnowledgeConfig;
  private serverConfig: ServerConfig;
  private app: express.Application;

  constructor(configPath: string, serverConfig?: Partial<ServerConfig>) {
    this.serverConfig = {
      host: '0.0.0.0',
      port: 3000,
      name: 'Book MCP Server (HTTP)',
      version: '1.0.0',
      logging: {
        level: process.env['NODE_ENV'] === 'development' ? 'debug' : 'info',
        colored: true,
        format: '%(asctime)s [%(levelname)s] %(name)s: %(message)s'
      },
      ...serverConfig
    };

    logger.info(`Initializing HTTP BookMCPServer with config: ${configPath}`);

    // Initialize Express app
    this.app = express();
    this.setupExpress();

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
   * Setup Express middleware and routes
   */
  private setupExpress(): void {
    // Enable CORS for all origins (configure as needed for production)
    this.app.use(cors({
      origin: true,
      credentials: true
    }));

    // Parse JSON bodies
    this.app.use(express.json({ limit: '10mb' }));

    // Health check endpoint
    this.app.get('/health', (_req, res) => {
      res.json({
        status: 'healthy',
        server: this.serverConfig.name,
        version: this.serverConfig.version,
        timestamp: new Date().toISOString(),
        book: this.config.book ? {
          title: this.config.book.title,
          author: this.config.book.author,
          domain: this.config.book.domain
        } : null
      });
    });

    // Info endpoint
    this.app.get('/info', (_req, res) => {
      res.json(this.getServerInfo());
    });

    // Serve static files for documentation
    this.app.use('/docs', express.static('docs'));
    
    // Root endpoint with basic info
    this.app.get('/', (_req, res) => {
      res.json({
        message: 'TypeScript Book MCP Server',
        version: this.serverConfig.version,
        endpoints: {
          health: '/health',
          info: '/info',
          mcp: '/mcp',
          docs: '/docs'
        },
        book: this.config.book ? this.config.book.title : 'Not loaded'
      });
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
      
      // Setup tools
      await this.setupTools();
      
      logger.info('HTTP BookMCPServer initialized successfully');
    } catch (error) {
      logger.error('Failed to initialize server:', error);
      throw error;
    }
  }

  /**
   * Setup all tools based on configuration
   */
  private async setupTools(): Promise<void> {
    logger.info('Setting up tools...');
    registerAllTools(this.server, this.config);
    logger.info('All tools setup completed');
  }

  /**
   * Start the HTTP server
   */
  async start(): Promise<void> {
    logger.info(`Starting ${this.serverConfig.name} v${this.serverConfig.version}`);
    
    try {
      // Initialize if not already done
      if (!this.config.book) {
        await this.initialize();
      }

      // Setup SSE transport for MCP over HTTP
      // Note: Placeholder for future Streamable HTTP transport
      // The actual MCP integration will be added when Streamable HTTP is available
      logger.warn('⚠️  Streamable HTTP transport not yet available in SDK v0.6.1');
      logger.info('ℹ️  Server running without MCP transport - use production-server.ts for full MCP support');
      
      // Start HTTP server
      const httpServer = this.app.listen(this.serverConfig.port, this.serverConfig.host, () => {
        logger.info(`🚀 Server started successfully!`);
        logger.info(`📊 Book: ${this.config.book.title} by ${this.config.book.author}`);
        logger.info(`🌐 HTTP Server: http://${this.serverConfig.host}:${this.serverConfig.port}`);
        logger.info(`🔗 MCP Endpoint: http://${this.serverConfig.host}:${this.serverConfig.port}/mcp`);
        logger.info(`💚 Health Check: http://${this.serverConfig.host}:${this.serverConfig.port}/health`);
        logger.info(`📚 Available workflows: ${this.config.workflows.map(w => w.name).join(', ')}`);
      });

      // Graceful shutdown handling
      process.on('SIGTERM', () => {
        logger.info('SIGTERM received, shutting down gracefully...');
        httpServer.close(() => {
          logger.info('HTTP server closed');
          process.exit(0);
        });
      });

      process.on('SIGINT', () => {
        logger.info('SIGINT received, shutting down gracefully...');
        httpServer.close(() => {
          logger.info('HTTP server closed');
          process.exit(0);
        });
      });
      
    } catch (error) {
      logger.error('Failed to start server:', error);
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
      transport: 'http-sse',
      host: this.serverConfig.host,
      port: this.serverConfig.port,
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
        info: '/info'
      }
    };
  }
}

/**
 * Main entry point for HTTP server
 */
async function main(): Promise<void> {
  try {
    // Get config path from environment or use default
    const configPath = process.env['CONFIG_PATH'] || path.join(__dirname, '..', 'books', 'structure.yaml');
    const port = parseInt(process.env['PORT'] || '3000');
    const host = process.env['HOST'] || '0.0.0.0';
    
    logger.info('Starting Book MCP HTTP Server...');
    logger.info(`Using configuration: ${configPath}`);
    logger.info(`Server will listen on: ${host}:${port}`);
    
    // Create and start server
    const server = new HTTPBookMCPServer(configPath, { host, port });
    await server.start();
    
  } catch (error) {
    logger.error('Failed to start HTTP server:', error);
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