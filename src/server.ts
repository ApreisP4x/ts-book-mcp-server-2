import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import path from 'path';
import { BookKnowledgeConfig, ServerConfig } from './types';
import { YamlUtils } from './utils/yaml';
import { createLogger } from './utils/logger';
import { registerAllTools } from './tools/simple-tools';

const logger = createLogger('BookMCPServer');

/**
 * Main BookMCPServer class
 */
export class BookMCPServer {
  private server: Server;
  private config: BookKnowledgeConfig;
  private serverConfig: ServerConfig;

  constructor(configPath: string, serverConfig?: Partial<ServerConfig>) {
    // Setup server configuration
    this.serverConfig = {
      host: 'localhost',
      port: 3000,
      name: 'Book MCP Server',
      version: '1.0.0',
      logging: {
        level: process.env['NODE_ENV'] === 'development' ? 'debug' : 'info',
        colored: true,
        format: '%(asctime)s [%(levelname)s] %(name)s: %(message)s'
      },
      ...serverConfig
    };

    logger.info(`Initializing BookMCPServer with config: ${configPath}`);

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

    this.config = {} as BookKnowledgeConfig; // Will be loaded in init
    this.configPath = configPath;
  }

  private configPath: string;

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
      
      logger.info('BookMCPServer initialized successfully');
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

    // Register all tools with the server
    registerAllTools(this.server, this.config);

    logger.info('All tools setup completed');
  }


  /**
   * Start the server
   */
  async start(): Promise<void> {
    logger.info(`Starting ${this.serverConfig.name} v${this.serverConfig.version}`);
    
    try {
      // Initialize if not already done
      if (!this.config.book) {
        await this.initialize();
      }


      // Start the server with stdio transport
      const transport = new StdioServerTransport();
      await this.server.connect(transport);
      
      logger.info(`Server started successfully for book: ${this.config.book.title}`);
      logger.info(`Available workflows: ${this.config.workflows.map(w => w.name).join(', ')}`);
      
    } catch (error) {
      logger.error('Failed to start server:', error);
      throw error;
    }
  }

  /**
   * Stop the server
   */
  async stop(): Promise<void> {
    logger.info('Stopping server...');
    
    try {
      await this.server.close();
      logger.info('Server stopped successfully');
    } catch (error) {
      logger.error('Error stopping server:', error);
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
          .map(([toolName, _]) => toolName) : []
    };
  }

  /**
   * Reload configuration
   */
  async reloadConfig(): Promise<void> {
    logger.info('Reloading configuration...');
    
    try {
      const newConfig = await YamlUtils.loadBookConfig(this.configPath);
      this.config = newConfig;
      
      // Re-setup tools with new configuration
      await this.setupTools();
      
      logger.info(`Configuration reloaded for book: ${this.config.book.title}`);
    } catch (error) {
      logger.error('Failed to reload configuration:', error);
      throw error;
    }
  }
}

/**
 * Main entry point
 */
async function main(): Promise<void> {
  try {
    // Get config path from environment or use default
    const configPath = process.env['CONFIG_PATH'] || path.join(__dirname, '..', 'books', 'structure.yaml');
    
    logger.info('Starting Book MCP Server...');
    logger.info(`Using configuration: ${configPath}`);
    
    // Create and start server
    const server = new BookMCPServer(configPath);
    
    // Handle graceful shutdown
    process.on('SIGINT', async () => {
      logger.info('Received SIGINT, shutting down gracefully...');
      await server.stop();
      process.exit(0);
    });

    process.on('SIGTERM', async () => {
      logger.info('Received SIGTERM, shutting down gracefully...');
      await server.stop();
      process.exit(0);
    });

    // Start the server
    await server.start();
    
  } catch (error) {
    logger.error('Failed to start server:', error);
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