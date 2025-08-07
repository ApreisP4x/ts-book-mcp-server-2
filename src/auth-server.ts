import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import morgan from 'morgan';
import dotenv from 'dotenv';
import path from 'path';
import { createLogger } from './utils/logger';
import { StytchAuthProvider } from './auth/stytch-provider';

// Load environment variables
dotenv.config();

const logger = createLogger('AuthServer');

/**
 * MCP OAuth Authorization Server with Stytch Integration
 */
class MCPAuthorizationServer {
  private app: express.Application;
  private port: number;
  private host: string;
  private baseUrl: string;
  private stytchProvider: StytchAuthProvider;

  constructor(port = 3001, host = '0.0.0.0') {
    this.port = port;
    this.host = host;
    
    // Use AUTH_SERVER_URL if provided (for Railway), otherwise construct from host:port
    if (process.env['AUTH_SERVER_URL']) {
      this.baseUrl = process.env['AUTH_SERVER_URL'];
    } else {
      this.baseUrl = `http://${host === '0.0.0.0' ? 'localhost' : host}:${port}`;
    }
    
    // Initialize Express app
    this.app = express();
    
    // Initialize Stytch provider
    try {
      const stytchConfig = StytchAuthProvider.createFromEnv();
      this.stytchProvider = new StytchAuthProvider(stytchConfig);
      logger.info('Stytch provider initialized successfully');
    } catch (error) {
      logger.error('Failed to initialize Stytch provider:', error);
      throw error;
    }
    
    this.setupMiddleware();
    this.setupRoutes();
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
          scriptSrc: ["'self'", "'unsafe-inline'", "https://js.stytch.com", "https://unpkg.com", "https://www.unpkg.com"],
          imgSrc: ["'self'", "data:", "https:"],
          connectSrc: ["'self'", "https:", "https://*.stytch.com"],
          fontSrc: ["'self'"],
          objectSrc: ["'none'"],
          mediaSrc: ["'self'"],
          frameSrc: ["'self'", "https://*.stytch.com"],
        },
      },
      crossOriginEmbedderPolicy: false,
    }));

    // CORS configuration for OAuth endpoints
    this.app.use(cors({
      origin: true, // Allow all origins for OAuth (required for dynamic clients)
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'Accept', 'mcp-protocol-version']
    }));

    // Compression
    this.app.use(compression());

    // Request logging
    this.app.use(morgan('combined', {
      stream: {
        write: (message) => logger.info(message.trim())
      }
    }));

    // Parse JSON and URL-encoded bodies
    this.app.use(express.json({ limit: '10mb' }));
    this.app.use(express.urlencoded({ extended: true, limit: '10mb' }));

    // Trust proxy for production deployment
    if (process.env['NODE_ENV'] === 'production') {
      this.app.set('trust proxy', 1);
    }
  }

  /**
   * Setup routes
   */
  private setupRoutes(): void {
    // Serve static files from public directory
    this.app.use('/public', express.static('public'));
    
    // Favicon routes
    this.app.get('/favicon.ico', (_req, res) => {
      const faviconPath = path.join(process.cwd(), 'public', 'favicon_io', 'favicon.ico');
      res.sendFile(faviconPath, (err) => {
        if (err) {
          logger.error('Error serving favicon:', err);
          res.status(404).send('Favicon not found');
        }
      });
    });

    // Health check endpoint
    this.app.get('/health', (_req, res) => {
      res.json({
        status: 'healthy',
        service: 'MCP OAuth Authorization Server',
        timestamp: new Date().toISOString(),
        version: '1.0.0',
        auth_provider: 'Stytch'
      });
    });

    // Root endpoint with server information
    this.app.get('/', (_req, res) => {
      res.json({
        service: 'MCP OAuth Authorization Server',
        version: '1.0.0',
        specification: 'MCP OAuth 2.1 (2025)',
        auth_provider: 'Stytch',
        features: [
          'Email Magic Links',
          'OAuth Social Login (Google, GitHub, Microsoft)',
          'Password Authentication',
          'Session Management',
          'PKCE Support',
          'Dynamic Client Registration'
        ],
        endpoints: {
          login: '/login',
          callback: '/auth/callback',
          exchange: '/auth/exchange',
          metadata: '/.well-known/oauth-authorization-server',
          health: '/health'
        }
      });
    });

    // OAuth authorization server metadata
    this.app.get('/.well-known/oauth-authorization-server', (_req, res) => {
      res.json({
        issuer: this.baseUrl,
        authorization_endpoint: `${this.baseUrl}/oauth/authorize`,
        token_endpoint: `${this.baseUrl}/oauth/token`,
        registration_endpoint: `${this.baseUrl}/oauth/register`,
        revocation_endpoint: `${this.baseUrl}/oauth/revoke`,
        introspection_endpoint: `${this.baseUrl}/oauth/introspect`,
        response_types_supported: ['code'],
        grant_types_supported: ['authorization_code', 'refresh_token'],
        code_challenge_methods_supported: ['S256'],
        scopes_supported: ['openid', 'profile', 'email', 'mcp:access', 'mcp:tools'],
        subject_types_supported: ['public'],
        id_token_signing_alg_values_supported: ['RS256'],
        service_documentation: `${this.baseUrl}/docs`,
        ui_locales_supported: ['en'],
        claims_supported: ['sub', 'email', 'email_verified', 'name']
      });
    });

    // Setup Stytch authentication routes
    this.stytchProvider.setupRoutes(this.app);

    // OAuth authorization endpoint
    this.app.get('/oauth/authorize', (req, res) => {
      const {
        client_id,
        redirect_uri,
        state,
        scope,
        code_challenge,
        code_challenge_method
      } = req.query;

      // Validate required parameters
      if (!client_id || !redirect_uri || !state) {
        res.status(400).json({
          error: 'invalid_request',
          error_description: 'Missing required parameters'
        });
        return;
      }

      // Redirect to Stytch login page with OAuth parameters
      const loginUrl = new URL('/login', this.baseUrl);
      loginUrl.searchParams.set('client_id', client_id as string);
      loginUrl.searchParams.set('redirect_uri', redirect_uri as string);
      loginUrl.searchParams.set('state', state as string);
      if (scope) loginUrl.searchParams.set('scope', scope as string);
      if (code_challenge) loginUrl.searchParams.set('code_challenge', code_challenge as string);
      if (code_challenge_method) loginUrl.searchParams.set('code_challenge_method', code_challenge_method as string);

      res.redirect(loginUrl.toString());
    });

    // OAuth token endpoint
    this.app.post('/oauth/token', async (req, res) => {
      try {
        const {
          grant_type,
          code,
          client_id,
          code_verifier
        } = req.body;

        logger.info('Token request received', {
          grant_type,
          client_id,
          has_code: !!code,
          has_code_verifier: !!code_verifier
        });

        if (grant_type !== 'authorization_code') {
          res.status(400).json({
            error: 'unsupported_grant_type',
            error_description: 'Only authorization_code grant type is supported'
          });
          return;
        }

        // TODO: Implement proper code validation and token generation
        // For now, return a mock token response
        res.json({
          access_token: `mcp_token_${Date.now()}_${Math.random().toString(36).substring(2, 15)}`,
          token_type: 'Bearer',
          expires_in: 3600,
          scope: 'mcp:access mcp:tools'
        });

      } catch (error) {
        logger.error('Token endpoint error:', error);
        res.status(500).json({
          error: 'server_error',
          error_description: 'Internal server error'
        });
      }
    });

    // OAuth client registration endpoint
    this.app.post('/oauth/register', async (req, res) => {
      try {
        const {
          client_name,
          redirect_uris,
          grant_types = ['authorization_code'],
          response_types = ['code'],
          scope = 'mcp:access mcp:tools'
        } = req.body;

        if (!client_name || !redirect_uris || !Array.isArray(redirect_uris)) {
          res.status(400).json({
            error: 'invalid_request',
            error_description: 'client_name and redirect_uris are required'
          });
          return;
        }

        // Generate client credentials
        const client_id = `mcp_client_${Date.now()}_${Math.random().toString(36).substring(2, 15)}`;
        const client_secret = `mcp_secret_${Date.now()}_${Math.random().toString(36).substring(2, 15)}`;

        const client = {
          client_id,
          client_secret,
          client_name,
          redirect_uris,
          grant_types,
          response_types,
          scope,
          client_id_issued_at: Math.floor(Date.now() / 1000),
          client_secret_expires_at: 0 // Never expires
        };

        // TODO: Store client in database
        logger.info('Client registered', { client_id, client_name });

        res.status(201).json(client);

      } catch (error) {
        logger.error('Client registration error:', error);
        res.status(500).json({
          error: 'server_error',
          error_description: 'Internal server error'
        });
      }
    });

    // Token introspection endpoint
    this.app.post('/oauth/introspect', async (req, res) => {
      try {
        const { token } = req.body;

        if (!token) {
          res.status(400).json({
            error: 'invalid_request',
            error_description: 'Token parameter is required'
          });
          return;
        }

        // TODO: Implement proper token introspection
        // For now, return a mock response
        res.json({
          active: true,
          scope: 'mcp:access mcp:tools',
          client_id: 'mcp_client_example',
          token_type: 'Bearer',
          exp: Math.floor(Date.now() / 1000) + 3600
        });

      } catch (error) {
        logger.error('Token introspection error:', error);
        res.json({ active: false });
      }
    });

    // Error handling middleware
    this.app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
      logger.error('Express error:', err);
      res.status(500).json({
        error: 'server_error',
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
   * Start the OAuth authorization server
   */
  async start(): Promise<void> {
    return new Promise((resolve, reject) => {
      try {
        const server = this.app.listen(this.port, this.host, () => {
          logger.info('🚀 MCP OAuth Authorization Server started successfully!');
          logger.info(`🌐 Server URL: ${this.baseUrl}`);
          logger.info(`🔐 Auth Provider: Stytch`);
          logger.info(`📋 Metadata: ${this.baseUrl}/.well-known/oauth-authorization-server`);
          logger.info(`🔑 Login: ${this.baseUrl}/login`);
          logger.info(`💚 Health Check: ${this.baseUrl}/health`);
          
          resolve();
        });

        // Graceful shutdown handling
        const gracefulShutdown = (signal: string) => {
          logger.info(`${signal} received, shutting down gracefully...`);
          server.close(() => {
            logger.info('OAuth Authorization Server closed');
            process.exit(0);
          });
        };

        process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
        process.on('SIGINT', () => gracefulShutdown('SIGINT'));

      } catch (error) {
        logger.error('Failed to start OAuth Authorization Server:', error);
        reject(error);
      }
    });
  }
}

/**
 * Main entry point
 */
async function main(): Promise<void> {
  try {
    const port = parseInt(process.env['PORT'] || process.env['AUTH_SERVER_PORT'] || '3001');
    const host = process.env['HOST'] || process.env['AUTH_SERVER_HOST'] || '0.0.0.0';

    logger.info('Starting MCP OAuth Authorization Server...');
    logger.info(`Configuration: ${host}:${port}`);

    const authServer = new MCPAuthorizationServer(port, host);
    await authServer.start();

  } catch (error) {
    logger.error('Failed to start OAuth Authorization Server:', error);
    process.exit(1);
  }
}

// Export for programmatic use
export { MCPAuthorizationServer };

// Run if this is the main module
if (require.main === module) {
  main().catch((error) => {
    console.error('Fatal error:', error);
    process.exit(1);
  });
}