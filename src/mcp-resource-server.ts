import express from 'express';
import { randomUUID } from 'crypto';
import helmet from 'helmet';
import compression from 'compression';
import morgan from 'morgan';
import cors from 'cors';
import dotenv from 'dotenv';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { 
  mcpAuthMetadataRouter, 
  getOAuthProtectedResourceMetadataUrl 
} from '@modelcontextprotocol/sdk/server/auth/router.js';
import { requireBearerAuth } from '@modelcontextprotocol/sdk/server/auth/middleware/bearerAuth.js';
import { OAuthTokenVerifier } from '@modelcontextprotocol/sdk/server/auth/provider.js';
import { AuthInfo } from '@modelcontextprotocol/sdk/server/auth/types.js';
import { OAuthMetadata } from '@modelcontextprotocol/sdk/shared/auth.js';
import { BookKnowledgeConfig, ServerConfig } from './types/index';
import path from 'path';
import { YamlUtils } from './utils/yaml';
import { createLogger } from './utils/logger';
import { registerAllTools } from './tools';
import jwt from 'jsonwebtoken';
import jwksClient from 'jwks-rsa';

// Load environment variables
dotenv.config();

const logger = createLogger('MCPResourceServer');

/**
 * MCP Resource Server with OAuth 2.1 protection
 * Implements 2025 MCP specification for protected resources
 */
class MCPResourceServer {
  private server: Server;
  private config: BookKnowledgeConfig;
  private serverConfig: ServerConfig;
  private app: express.Application;
  private transport: StreamableHTTPServerTransport;
  private transports: Map<string, StreamableHTTPServerTransport> = new Map();
  private authMiddleware?: express.RequestHandler;
  private configPath: string;

  constructor(configPath: string, serverConfig?: Partial<ServerConfig>) {
    this.configPath = configPath;
    this.serverConfig = {
      host: '0.0.0.0',
      port: 3000,
      name: 'Book MCP Resource Server',
      version: '1.0.0',
      logging: {
        level: process.env['NODE_ENV'] === 'development' ? 'debug' : 'info',
        colored: true,
        format: '%(asctime)s [%(levelname)s] %(name)s: %(message)s'
      },
      ...serverConfig
    };

    logger.info(`Initializing MCP Resource Server with config: ${configPath}`);

    // Initialize Express app
    this.app = express();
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

    // Initialize base StreamableHTTP transport (for session management)
    this.transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: () => randomUUID(),
      onsessioninitialized: (sessionId: string) => {
        logger.debug(`Session initialized: ${sessionId}`);
        this.transports.set(sessionId, this.transport);
      }
    });
  }

  /**
   * Setup Express middleware
   */
  private setupMiddleware(): void {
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

    // CORS configuration
    this.app.use(cors({
      origin: true,
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'MCP-Session-ID', 'Last-Event-ID', 'mcp-protocol-version']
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
   * Setup Auth0 OAuth authentication middleware
   */
  private async setupOAuth(): Promise<void> {
    const auth0Domain = process.env['AUTH0_DOMAIN'];
    const auth0Audience = process.env['AUTH0_AUDIENCE'];
    const mcpServerUrl = process.env['MCP_SERVER_URL'] || `http://localhost:${this.serverConfig.port}/mcp`;
    
    if (!auth0Domain || !auth0Audience) {
      throw new Error('AUTH0_DOMAIN and AUTH0_AUDIENCE environment variables are required');
    }
    
    try {
      logger.info('Setting up Auth0 OAuth authentication...', {
        domain: auth0Domain,
        audience: auth0Audience
      });

      // Create Auth0 OAuth metadata
      const oauthMetadata: OAuthMetadata = {
        issuer: `https://${auth0Domain}/`,
        authorization_endpoint: `https://${auth0Domain}/authorize`,
        token_endpoint: `https://${auth0Domain}/oauth/token`,
        userinfo_endpoint: `https://${auth0Domain}/userinfo`,
        ['jwks_uri']: `https://${auth0Domain}/.well-known/jwks.json`,
        scopes_supported: ['openid', 'profile', 'email', 'mcp:access', 'mcp:tools'],
        response_types_supported: ['code'],
        response_modes_supported: ['query'],
        grant_types_supported: ['authorization_code', 'refresh_token'],
        subject_types_supported: ['public'],
        id_token_signing_alg_values_supported: ['RS256'],
        token_endpoint_auth_methods_supported: ['none', 'client_secret_post', 'client_secret_basic'],
        code_challenge_methods_supported: ['S256']
      };
      
      logger.info('Auth0 OAuth metadata configured', {
        issuer: oauthMetadata.issuer,
        authorizationEndpoint: oauthMetadata.authorization_endpoint,
        tokenEndpoint: oauthMetadata.token_endpoint,
        jwksUri: oauthMetadata['jwks_uri']
      });

      // Add OAuth metadata routes to advertise our protected resource
      this.app.use(mcpAuthMetadataRouter({
        oauthMetadata,
        resourceServerUrl: new URL(mcpServerUrl),
        scopesSupported: ['mcp:access', 'mcp:tools'],
        resourceName: 'TypeScript Book MCP Server',
        serviceDocumentationUrl: new URL('/', `http://localhost:${this.serverConfig.port}`)
      }));

      // Initialize JWKS client for Auth0 JWT verification
      const jwksClientInstance = jwksClient({
        jwksUri: `https://${auth0Domain}/.well-known/jwks.json`,
        requestHeaders: {},
        timeout: 30000,
        cache: true,
        rateLimit: true,
        jwksRequestsPerMinute: 5
      });

      // Create token verifier for Auth0 JWT verification
      const tokenVerifier: OAuthTokenVerifier = {
        async verifyAccessToken(token: string): Promise<AuthInfo> {
          try {
            logger.debug('🔍 Starting Auth0 JWT verification', {
              tokenPreview: token.substring(0, 20) + '...',
              timestamp: new Date().toISOString()
            });

            // Decode the JWT header to get the kid (key ID)
            const decoded = jwt.decode(token, { complete: true }) as any;
            
            if (!decoded || !decoded.header || !decoded.header.kid) {
              logger.error('❌ Invalid JWT: Missing header or kid');
              throw new Error('Invalid JWT format');
            }

            // Get the signing key from Auth0 JWKS
            const key = await jwksClientInstance.getSigningKey(decoded.header.kid);
            const signingKey = key.getPublicKey();

            // Verify the JWT signature and decode payload
            const payload = jwt.verify(token, signingKey, {
              audience: auth0Audience,
              issuer: `https://${auth0Domain}/`,
              algorithms: ['RS256']
            }) as any;
            
            logger.debug('📋 Auth0 JWT verified successfully', {
              sub: payload.sub,
              aud: payload.aud,
              azp: payload.azp,
              scope: payload.scope,
              exp: payload.exp,
              expiresAt: payload.exp ? new Date(payload.exp * 1000).toISOString() : 'no exp',
              currentTime: new Date().toISOString(),
              timeUntilExpiry: payload.exp ? payload.exp - Math.floor(Date.now() / 1000) : 'no exp'
            });

            // Convert JWT payload to AuthInfo
            const authInfo: AuthInfo = {
              token,
              clientId: payload.azp || payload.client_id || payload.sub,
              scopes: payload.scope ? payload.scope.split(' ') : [],
              expiresAt: payload.exp,
              extra: {
                sub: payload.sub,
                auth0_user_id: payload.sub,
                email: payload.email,
                email_verified: payload.email_verified,
                name: payload.name,
                picture: payload.picture
              }
            };
            
            // Add resource if present
            if (payload.aud && typeof payload.aud === 'string') {
              try {
                (authInfo as any).resource = new URL(payload.aud);
              } catch {
                // If audience is not a valid URL, skip setting resource
              }
            }

            logger.info('✅ Auth0 JWT verification successful', {
              clientId: authInfo.clientId,
              scopes: authInfo.scopes,
              expiresAt: authInfo.expiresAt ? new Date(authInfo.expiresAt * 1000).toISOString() : 'never',
              resource: authInfo.resource?.toString(),
              auth0UserId: authInfo.extra?.['auth0_user_id']
            });

            return authInfo;

          } catch (error) {
            logger.error('❌ Auth0 JWT verification error:', {
              error: error instanceof Error ? {
                name: error.name,
                message: error.message,
                stack: error.stack
              } : error,
              tokenPreview: token.substring(0, 20) + '...'
            });
            throw new Error('Invalid or expired Auth0 token');
          }
        }
      };

      // Create bearer auth middleware
      this.authMiddleware = requireBearerAuth({
        verifier: tokenVerifier,
        requiredScopes: [], // We'll check scopes per endpoint if needed
        resourceMetadataUrl: getOAuthProtectedResourceMetadataUrl(new URL(mcpServerUrl))
      });

      logger.info('Auth0 OAuth authentication middleware configured successfully');

    } catch (error) {
      logger.error('Failed to setup Auth0 OAuth:', error);
      throw error;
    }
  }

  /**
   * Setup MCP routes with OAuth protection
   */
  private setupRoutes(): void {
    // Serve static files from public directory
    this.app.use('/public', express.static('public'));
    
    // Favicon routes (with error handling)
    this.app.get('/favicon.ico', (req, res) => {
      logger.info('🔍 Favicon request received', { url: req.url, method: req.method });
      const faviconPath = path.join(process.cwd(), 'public', 'favicon_io', 'favicon.ico');
      logger.info('📁 Serving favicon from:', { path: faviconPath });
      
      res.sendFile(faviconPath, (err) => {
        if (err) {
          logger.error('❌ Error serving favicon:', err);
          res.status(404).send('Favicon not found');
        } else {
          logger.info('✅ Favicon served successfully');
        }
      });
    });
    
    // Additional favicon formats
    this.app.get('/favicon-16x16.png', (_req, res) => {
      logger.info('🔍 Favicon-16x16 request received');
      const faviconPath = path.join(process.cwd(), 'public', 'favicon_io', 'favicon-16x16.png');
      res.sendFile(faviconPath, (err) => {
        if (err) {
          logger.error('❌ Error serving favicon-16x16:', err);
          res.status(404).send('Favicon not found');
        }
      });
    });
    
    this.app.get('/favicon-32x32.png', (_req, res) => {
      logger.info('🔍 Favicon-32x32 request received');
      const faviconPath = path.join(process.cwd(), 'public', 'favicon_io', 'favicon-32x32.png');
      res.sendFile(faviconPath, (err) => {
        if (err) {
          logger.error('❌ Error serving favicon-32x32:', err);
          res.status(404).send('Favicon not found');
        }
      });
    });
    
    this.app.get('/apple-touch-icon.png', (_req, res) => {
      logger.info('🔍 Apple touch icon request received');
      const iconPath = path.join(process.cwd(), 'public', 'favicon_io', 'apple-touch-icon.png');
      res.sendFile(iconPath, (err) => {
        if (err) {
          logger.error('❌ Error serving apple-touch-icon:', err);
          res.status(404).send('Icon not found');
        }
      });
    });
    
    this.app.get('/site.webmanifest', (_req, res) => {
      logger.info('🔍 Web manifest request received');
      const manifestPath = path.join(process.cwd(), 'public', 'favicon_io', 'site.webmanifest');
      res.sendFile(manifestPath, (err) => {
        if (err) {
          logger.error('❌ Error serving web manifest:', err);
          res.status(404).send('Manifest not found');
        }
      });
    });

    // Public health check endpoint (no auth required)
    this.app.get('/health', (_req, res) => {
      res.json({
        status: 'healthy',
        service: this.serverConfig.name,
        version: this.serverConfig.version,
        timestamp: new Date().toISOString(),
        oauth: {
          enabled: !!this.authMiddleware,
          discoveryEndpoint: '/.well-known/oauth-protected-resource'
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
        message: 'TypeScript Book MCP Resource Server',
        version: this.serverConfig.version,
        specification: 'MCP OAuth 2.1 (2025)',
        oauth: {
          enabled: !!this.authMiddleware,
          protectedResourceMetadata: '/.well-known/oauth-protected-resource'
        },
        endpoints: {
          health: '/health',
          info: '/info',
          mcp: '/mcp',
          user: '/user'
        },
        book: this.config.book ? this.config.book.title : 'Not loaded'
      });
    });

    // Apply authentication middleware conditionally
    const applyAuth = (req: express.Request, res: express.Response, next: express.NextFunction) => {
      if (this.authMiddleware) {
        this.authMiddleware(req, res, next);
      } else {
        next();
      }
    };

    // Protected MCP endpoints
    this.app.post('/mcp', applyAuth, this.handleMCPRequest.bind(this));
    this.app.get('/mcp', applyAuth, this.handleMCPRequest.bind(this));
    this.app.delete('/mcp', applyAuth, this.handleMCPRequest.bind(this));

    // Protected user info endpoint
    this.app.get('/user', applyAuth, (req, res): void => {
      const authInfo = (req as any).auth as AuthInfo;
      
      if (!authInfo) {
        res.status(401).json({ error: 'Authentication required' });
        return;
      }

      res.json({
        authenticated: true,
        user: {
          clientId: authInfo.clientId,
          scopes: authInfo.scopes,
          expiresAt: authInfo.expiresAt,
          resource: authInfo.resource?.toString(),
          sub: authInfo.extra?.['sub']
        },
        server: {
          name: this.serverConfig.name,
          book: this.config.book?.title
        }
      });
    });

    // Error handling middleware
    this.app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
      logger.error('Express error:', err);
      res.status(500).json({
        error: 'internal_server_error',
        error_description: process.env['NODE_ENV'] === 'development' ? err.message : 'Internal server error'
      });
    });

    // 404 handler
    this.app.use((_req, res) => {
      res.status(404).json({
        error: 'not_found',
        error_description: 'Endpoint not found'
      });
    });
  }

  /**
   * Handle MCP requests through StreamableHTTP transport
   */
  private async handleMCPRequest(req: express.Request, res: express.Response): Promise<void> {
    try {
      const sessionId = req.headers['mcp-session-id'] as string;
      const authInfo = (req as any).auth as AuthInfo;

      if (authInfo) {
        logger.debug('Authenticated MCP request', {
          clientId: authInfo.clientId,
          scopes: authInfo.scopes,
          sessionId
        });
      }

      let transport: StreamableHTTPServerTransport;

      if (sessionId && this.transports.has(sessionId)) {
        // Reuse existing transport
        transport = this.transports.get(sessionId)!;
      } else {
        // Create new transport
        transport = new StreamableHTTPServerTransport({
          sessionIdGenerator: () => randomUUID(),
          onsessioninitialized: (newSessionId: string) => {
            logger.debug(`New session initialized: ${newSessionId}`);
            this.transports.set(newSessionId, transport);
          }
        });

        // Connect MCP server to transport if not already connected
        if (!sessionId) {
          await this.server.connect(transport);
        }
      }

      // Add auth context to request for tools to access
      (req as any).mcpAuth = authInfo;

      // Handle the request through the transport
      await transport.handleRequest(req as any, res, req.body);

    } catch (error) {
      logger.error('Error handling MCP request:', error);
      if (!res.headersSent) {
        res.status(500).json({
          error: 'internal_server_error',
          error_description: 'Failed to process MCP request'
        });
      }
    }
  }

  /**
   * Initialize the server with configuration and OAuth
   */
  async initialize(): Promise<void> {
    try {
      logger.info('🔧 Starting server initialization...');
      
      // Step 1: Load book configuration
      logger.info('📚 Loading book configuration...');
      this.config = await YamlUtils.loadBookConfig(this.configPath);
      
      logger.info(`✅ Loaded configuration for book: ${this.config.book.title} by ${this.config.book.author}`);
      logger.info(`📖 Book domain: ${this.config.book.domain}`);
      logger.info(`🛠️ Available workflows: ${this.config.workflows.length}`);
      
      // Step 2: Setup OAuth authentication
      if (process.env['ENABLE_OAUTH'] !== 'false') {
        logger.info('🔐 Setting up OAuth authentication...');
        try {
          await this.setupOAuth();
          logger.info('✅ OAuth authentication configured successfully');
        } catch (oauthError) {
          logger.error('❌ OAuth setup failed:', oauthError);
          throw oauthError;
        }
      } else {
        logger.warn('⚠️ OAuth authentication disabled');
      }
      
      // Step 3: Connect MCP server to base transport
      logger.info('🔗 Connecting MCP server to transport...');
      await this.server.connect(this.transport);
      logger.info('✅ MCP server connected to transport');
      
      // Step 4: Setup tools
      logger.info('🛠️ Setting up tools...');
      await this.setupTools();
      logger.info('✅ Tools setup completed');
      
      logger.info('🎉 MCP Resource Server initialized successfully');
      
    } catch (error) {
      logger.error('❌ Failed to initialize server:', error);
      logger.error('📋 Initialization error details:', {
        message: error instanceof Error ? error.message : 'Unknown error',
        stack: error instanceof Error ? error.stack : undefined,
        name: error instanceof Error ? error.name : 'Unknown'
      });
      throw error;
    }
  }

  /**
   * Setup all tools based on configuration
   */
  private async setupTools(): Promise<void> {
    logger.info('Setting up tools...');
    
    // Register all tools with OAuth context support
    registerAllTools(this.server, this.config, {
      supportsOAuth: !!this.authMiddleware,
      getOAuthContext: (transport: any) => {
        return (transport as any).mcpAuth;
      }
    });
    
    logger.info('All tools setup completed');
  }

  /**
   * Start the MCP resource server
   */
  async start(): Promise<void> {
    logger.info(`Starting ${this.serverConfig.name} v${this.serverConfig.version}`);
    
    try {
      // Initialize if not already done
      if (!this.config.book) {
        await this.initialize();
      }

      // Setup Express middleware and routes
      this.setupMiddleware();
      this.setupRoutes();

      // Start HTTP server with better error handling
      const httpServer = this.app.listen(this.serverConfig.port, this.serverConfig.host, () => {
        logger.info('🚀 MCP Resource Server started successfully!');
        logger.info(`📊 Book: ${this.config.book.title} by ${this.config.book.author}`);
        logger.info(`🌐 HTTP Server: http://${this.serverConfig.host}:${this.serverConfig.port}`);
        logger.info(`🔗 MCP Endpoint: http://${this.serverConfig.host}:${this.serverConfig.port}/mcp`);
        logger.info(`🔐 OAuth Protected: ${!!this.authMiddleware}`);
        logger.info(`📋 Resource Metadata: http://${this.serverConfig.host}:${this.serverConfig.port}/.well-known/oauth-protected-resource`);
        logger.info(`💚 Health Check: http://${this.serverConfig.host}:${this.serverConfig.port}/health`);
        logger.info(`📚 Available workflows: ${this.config.workflows.map((w: any) => w.name).join(', ')}`);
      });

      // Handle server errors
      httpServer.on('error', (error: any) => {
        if (error.code === 'EADDRINUSE') {
          logger.error(`❌ Port ${this.serverConfig.port} is already in use`);
          logger.error('💡 Try using a different port or kill the process using this port');
        } else if (error.code === 'EACCES') {
          logger.error(`❌ Permission denied to bind to port ${this.serverConfig.port}`);
          logger.error('💡 Try using a port number > 1024 or run with elevated privileges');
        } else {
          logger.error(`❌ Server error: ${error.message}`);
        }
        process.exit(1);
      });

      // Graceful shutdown handling
      const gracefulShutdown = (signal: string) => {
        logger.info(`${signal} received, shutting down gracefully...`);
        
        // Close all transports
        for (const [sessionId, transport] of this.transports) {
          try {
            transport.close();
            logger.debug(`Closed transport for session: ${sessionId}`);
          } catch (error) {
            logger.error(`Error closing transport for session ${sessionId}:`, error);
          }
        }
        
        httpServer.close(() => {
          logger.info('MCP Resource Server closed');
          process.exit(0);
        });
      };

      process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
      process.on('SIGINT', () => gracefulShutdown('SIGINT'));
      
    } catch (error) {
      logger.error('Failed to start MCP Resource Server:', error);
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
      oauth: {
        enabled: !!this.authMiddleware,
        protectedResourceMetadata: '/.well-known/oauth-protected-resource',
        authorizationServer: process.env['AUTH_SERVER_URL']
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
          .filter(([_, toolConfig]) => (toolConfig as any).enabled)
          .map(([toolName, _]) => toolName) : [],
      endpoints: {
        mcp: '/mcp',
        health: '/health',
        info: '/info',
        user: '/user',
        oauth_metadata: '/.well-known/oauth-protected-resource'
      }
    };
  }
}

/**
 * Main entry point for MCP resource server
 */
async function main(): Promise<void> {
  try {
    // Get config path from environment or use default
    const configPath = process.env['CONFIG_PATH'] || path.join(__dirname, '..', 'books', 'structure.yaml');
    
    // Railway provides PORT, fallback to 3000 for local development
    const port = parseInt(process.env['PORT'] || '3000');
    const host = process.env['HOST'] || '0.0.0.0';
    
    logger.info('🚀 Starting MCP Resource Server...');
    logger.info(`📁 Using configuration: ${configPath}`);
    logger.info(`🌐 Server will listen on: ${host}:${port}`);
    logger.info(`🔐 OAuth enabled: ${process.env['ENABLE_OAUTH'] !== 'false'}`);
    logger.info(`🏗️ Environment: ${process.env['NODE_ENV'] || 'development'}`);
    
    // Log all critical environment variables for debugging
    logger.info('🔧 Environment Variables:');
    logger.info(`  PORT: ${process.env['PORT'] || 'not set (using 3000)'}`);
    logger.info(`  HOST: ${process.env['HOST'] || 'not set (using 0.0.0.0)'}`);
    logger.info(`  NODE_ENV: ${process.env['NODE_ENV'] || 'not set (using development)'}`);
    logger.info(`  AUTH_SERVER_URL: ${process.env['AUTH_SERVER_URL'] || 'not set'}`);
    logger.info(`  MCP_SERVER_URL: ${process.env['MCP_SERVER_URL'] || 'not set'}`);
    logger.info(`  ENABLE_OAUTH: ${process.env['ENABLE_OAUTH'] || 'not set (default: true)'}`);
    
    // Check if config file exists
    try {
      const fs = require('fs');
      if (!fs.existsSync(configPath)) {
        logger.error(`❌ Configuration file not found: ${configPath}`);
        logger.info('📂 Available files in books directory:');
        try {
          const booksDir = path.join(__dirname, '..', 'books');
          const files = fs.readdirSync(booksDir);
          files.forEach((file: string) => logger.info(`  - ${file}`));
        } catch (dirError) {
          logger.error('❌ Could not read books directory:', dirError);
        }
        process.exit(1);
      }
      logger.info(`✅ Configuration file found: ${configPath}`);
    } catch (fsError) {
      logger.error('❌ Error checking configuration file:', fsError);
      process.exit(1);
    }
    
    // Validate port is valid
    if (isNaN(port) || port <= 0 || port > 65535) {
      logger.error(`❌ Invalid port number: ${port}`);
      process.exit(1);
    }
    
    // Create and start server
    const server = new MCPResourceServer(configPath, { host, port });
    await server.start();
    
  } catch (error) {
    logger.error('❌ Failed to start MCP Resource Server:', error);
    logger.error('📋 Error details:', {
      message: error instanceof Error ? error.message : 'Unknown error',
      stack: error instanceof Error ? error.stack : undefined,
      name: error instanceof Error ? error.name : 'Unknown'
    });
    process.exit(1);
  }
}

// Export for programmatic use
export { MCPResourceServer };

// Run if this is the main module
if (require.main === module) {
  main().catch((error) => {
    console.error('Fatal error:', error);
    process.exit(1);
  });
}