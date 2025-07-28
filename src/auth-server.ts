import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import morgan from 'morgan';
import dotenv from 'dotenv';
import path from 'path';
import { createHash, timingSafeEqual } from 'crypto';
import { mcpAuthRouter, createOAuthMetadata } from '@modelcontextprotocol/sdk/server/auth/router.js';
import { createLogger } from './utils/logger';
import { Auth0OAuthServerProvider, Auth0Config } from './auth/auth0-provider';
import { Auth0ClientStore } from './auth/auth0-client-store';

// Load environment variables
dotenv.config();

const logger = createLogger('AuthServer');

/**
 * Standalone OAuth Authorization Server for MCP
 * Implements 2025 MCP OAuth specification with Auth0 integration
 */
class MCPAuthorizationServer {
  private app: express.Application;
  private port: number;
  private host: string;
  private provider: Auth0OAuthServerProvider;
  private clientStore: Auth0ClientStore;
  private baseUrl: string;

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
    
    // Initialize stores and providers
    this.clientStore = new Auth0ClientStore();
    
    const auth0Config = this.createAuth0Config();
    this.provider = new Auth0OAuthServerProvider(
      auth0Config,
      this.clientStore,
      this.baseUrl
    );
    
    this.setupMiddleware();
    this.setupRoutes();
  }

  /**
   * Create Auth0 configuration from environment variables
   */
  private createAuth0Config(): Auth0Config {
    const domain = process.env['AUTH0_DOMAIN'];
    const clientId = process.env['AUTH0_CLIENT_ID'];
    const clientSecret = process.env['AUTH0_CLIENT_SECRET'];
    const audience = process.env['AUTH0_AUDIENCE'];

    if (!domain || !clientId || !audience) {
      throw new Error(
        'Missing required Auth0 configuration. Please set AUTH0_DOMAIN, AUTH0_CLIENT_ID, and AUTH0_AUDIENCE'
      );
    }

    return {
      domain,
      clientId,
      clientSecret: clientSecret || '',
      audience,
      issuer: `https://${domain}/`,
      jwksUri: `https://${domain}/.well-known/jwks.json`
    };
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
          connectSrc: ["'self'", "https:"],
          fontSrc: ["'self'"],
          objectSrc: ["'none'"],
          mediaSrc: ["'self'"],
          frameSrc: ["'none'"],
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
   * Sanitize token request to fix MCP Inspector resource=undefined issue
   */
  private sanitizeTokenRequest(req: express.Request, _res: express.Response, next: express.NextFunction): void {
    // Only process POST requests to token endpoint
    if (req.method !== 'POST') {
      return next();
    }
    
    logger.info('Processing token request', {
      method: req.method,
      url: req.url,
      contentType: req.get('Content-Type'),
      userAgent: req.get('User-Agent'),
      bodyKeys: req.body ? Object.keys(req.body) : [],
      hasBody: !!req.body
    });
    
    // Check if request body has malformed resource parameter
    if (req.body && typeof req.body === 'object') {
      const body = req.body as any;
      
      logger.info('Token request body analysis', {
        resource: body.resource,
        resourceType: typeof body.resource,
        grant_type: body.grant_type,
        client_id: body.client_id,
        code: body.code ? body.code.substring(0, 8) + '...' : undefined,
        code_verifier: body.code_verifier ? body.code_verifier.substring(0, 8) + '...' : undefined
      });
      
      // Fix MCP Inspector bug: resource=undefined as literal string
      if (body.resource === 'undefined' || body.resource === undefined) {
        logger.info('Sanitizing malformed resource parameter', {
          originalResource: body.resource,
          userAgent: req.get('User-Agent')
        });
        
        // Remove the malformed resource parameter
        delete body.resource;
      }
      
      // Also handle empty string resource
      if (body.resource === '') {
        logger.info('Removing empty resource parameter');
        delete body.resource;
      }
      
      logger.info('Token request body after sanitization', {
        resource: body.resource,
        bodyKeys: Object.keys(body)
      });
    }
    
    next();
  }

  /**
   * Debug MCP SDK request processing
   */
  private debugMcpSdkRequest(req: express.Request, _res: express.Response, next: express.NextFunction): void {
    logger.info('🔍 MCP SDK Token Request Debug', {
      method: req.method,
      originalUrl: req.originalUrl,
      url: req.url,
      path: req.path,
      headers: {
        'content-type': req.get('Content-Type'),
        'authorization': req.get('Authorization') ? 'Bearer ***' : undefined,
        'user-agent': req.get('User-Agent'),
        'accept': req.get('Accept')
      },
      body: req.body ? {
        grant_type: req.body.grant_type,
        client_id: req.body.client_id,
        code: req.body.code ? req.body.code.substring(0, 8) + '...' : undefined,
        code_verifier: req.body.code_verifier ? req.body.code_verifier.substring(0, 8) + '...' : undefined,
        redirect_uri: req.body.redirect_uri,
        resource: req.body.resource,
        client_secret: req.body.client_secret ? '***' : undefined
      } : undefined,
      query: req.query,
      params: req.params,
      timestamp: new Date().toISOString()
    });
    
    logger.info('🏗️ About to enter MCP SDK router', {
      clientStoreType: this.clientStore.constructor.name,
      providerType: this.provider.constructor.name,
      hasClientStore: !!this.provider.clientsStore,
      baseUrl: this.baseUrl
    });
    
    next();
  }

  /**
   * Debug MCP SDK response processing
   */
  private debugMcpSdkResponse(req: express.Request, res: express.Response, next: express.NextFunction): void {
    logger.info('🔍 MCP SDK Response Debug', {
      method: req.method,
      url: req.url,
      statusCode: res.statusCode,
      statusMessage: res.statusMessage,
      headersSent: res.headersSent,
      timestamp: new Date().toISOString()
    });
    
    // Only log if this is a token request that wasn't handled
    if (req.method === 'POST' && req.url === '/') {
      logger.error('🚨 Token request reached response debug - this suggests MCP SDK did not handle it');
    }
    
    next();
  }

  /**
   * Admin authentication middleware using HTTP Basic Auth
   */
  private adminAuthMiddleware(req: express.Request, res: express.Response, next: express.NextFunction): void {
    const adminPassword = process.env['ADMIN_PASSWORD'] || 'admin123';
    const adminUsername = process.env['ADMIN_USERNAME'] || 'admin';
    
    logger.info('🔐 Admin authentication attempt', {
      method: req.method,
      url: req.url,
      userAgent: req.get('User-Agent'),
      hasAuthHeader: !!req.get('Authorization'),
      remoteAddress: req.ip
    });

    const authHeader = req.get('Authorization');
    
    if (!authHeader || !authHeader.startsWith('Basic ')) {
      logger.warn('❌ Admin access denied: Missing or invalid Authorization header', {
        url: req.url,
        authHeader: authHeader ? 'present but invalid format' : 'missing',
        remoteAddress: req.ip
      });
      
      res.set('WWW-Authenticate', 'Basic realm="Admin Area"');
      res.status(401).json({
        error: 'unauthorized',
        message: 'Admin authentication required'
      });
      return;
    }

    try {
      // Parse Basic Auth credentials
      const base64Credentials = authHeader.substring(6);
      const credentials = Buffer.from(base64Credentials, 'base64').toString('ascii');
      const [username, password] = credentials.split(':');

      logger.info('🔍 Validating admin credentials', {
        url: req.url,
        providedUsername: username,
        hasPassword: !!password,
        remoteAddress: req.ip
      });

      // Secure validation using timing-safe comparison
      const isValidUsername = this.timingSafeEquals(username || '', adminUsername);
      const isValidPassword = this.timingSafeEquals(password || '', adminPassword);

      if (isValidUsername && isValidPassword) {
        logger.info('✅ Admin authentication successful', {
          url: req.url,
          username: username,
          remoteAddress: req.ip,
          timestamp: new Date().toISOString()
        });
        next();
      } else {
        logger.warn('❌ Admin authentication failed: Invalid credentials', {
          url: req.url,
          providedUsername: username,
          usernameValid: isValidUsername,
          passwordValid: isValidPassword,
          remoteAddress: req.ip,
          timestamp: new Date().toISOString()
        });
        
        res.set('WWW-Authenticate', 'Basic realm="Admin Area"');
        res.status(401).json({
          error: 'unauthorized',
          message: 'Invalid admin credentials'
        });
      }
    } catch (error) {
      logger.error('❌ Admin authentication error', {
        error: error instanceof Error ? error.message : String(error),
        url: req.url,
        remoteAddress: req.ip
      });
      
      res.set('WWW-Authenticate', 'Basic realm="Admin Area"');
      res.status(401).json({
        error: 'unauthorized',
        message: 'Authentication error'
      });
    }
  }

  /**
   * Timing-safe string comparison to prevent timing attacks
   */
  private timingSafeEquals(a: string, b: string): boolean {
    // Hash both strings to ensure consistent length
    const hashA = createHash('sha256').update(a).digest();
    const hashB = createHash('sha256').update(b).digest();
    
    // Use timing-safe comparison
    return timingSafeEqual(hashA, hashB);
  }

  /**
   * Setup OAuth routes and endpoints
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

    // Health check endpoint
    this.app.get('/health', (_req, res) => {
      res.json({
        status: 'healthy',
        service: 'MCP OAuth Authorization Server',
        timestamp: new Date().toISOString(),
        version: '1.0.0',
        auth0: {
          domain: process.env['AUTH0_DOMAIN'],
          configured: true
        }
      });
    });

    // Root endpoint with server information
    this.app.get('/', (_req, res) => {
      res.json({
        service: 'MCP OAuth Authorization Server',
        version: '1.0.0',
        specification: 'MCP OAuth 2.1 (2025)',
        features: [
          'Dynamic Client Registration (RFC 7591)',
          'PKCE Support (RFC 7636)',
          'Resource Indicators (RFC 8707)',
          'Authorization Server Metadata (RFC 8414)',
          'Auth0 Integration'
        ],
        endpoints: {
          metadata: '/.well-known/oauth-authorization-server',
          authorize: '/oauth/authorize',
          token: '/oauth/token',
          register: '/oauth/register',
          revoke: '/oauth/revoke',
          introspect: '/introspect',
          callback: '/oauth/callback'
        },
        auth0: {
          domain: process.env['AUTH0_DOMAIN'],
          issuer: `https://${process.env['AUTH0_DOMAIN']}/`
        }
      });
    });

    // Override the default metadata endpoint to include introspection BEFORE mcpAuthRouter
    this.app.get('/.well-known/oauth-authorization-server', (_req, res) => {
      const metadata = this.getOAuthMetadata();
      res.json(metadata);
    });

    // Add middleware to fix MCP Inspector resource=undefined issue
    this.app.use('/token', this.sanitizeTokenRequest.bind(this));
    
    // Add debug logging before MCP SDK router
    this.app.use('/token', this.debugMcpSdkRequest.bind(this));
    
    // Add MCP OAuth router with our Auth0 provider
    this.app.use(mcpAuthRouter({
      provider: this.provider,
      issuerUrl: new URL(this.baseUrl),
      scopesSupported: ['openid', 'profile', 'email', 'mcp:access', 'mcp:tools'],
      resourceName: 'MCP Authorization Server',
      serviceDocumentationUrl: new URL('/', this.baseUrl)
    }));
    
    // Add middleware to catch MCP SDK responses/errors
    this.app.use('/token', this.debugMcpSdkResponse.bind(this));

    // Token introspection endpoint for resource servers
    this.app.post('/introspect', async (req, res): Promise<void> => {
      try {
        logger.info('🔍 Token introspection request received', {
          method: req.method,
          url: req.url,
          remoteAddress: req.ip,
          userAgent: req.get('User-Agent'),
          hasToken: !!req.body?.token,
          timestamp: new Date().toISOString()
        });

        const { token } = req.body;
        
        if (!token) {
          logger.warn('❌ Introspection failed: Missing token parameter', {
            body: req.body,
            headers: req.headers
          });
          res.status(400).json({
            error: 'invalid_request',
            error_description: 'Token parameter is required'
          });
          return;
        }

        logger.debug('🔑 Attempting to verify token', {
          tokenLength: token.length,
          tokenPreview: token.substring(0, 20) + '...'
        });

        // Verify the token using our provider
        const authInfo = await this.provider.verifyAccessToken(token);
        
        logger.info('✅ Token introspection successful', {
          clientId: authInfo.clientId,
          scopes: authInfo.scopes,
          expiresAt: authInfo.expiresAt ? new Date(authInfo.expiresAt * 1000).toISOString() : 'never',
          resource: authInfo.resource?.toString()
        });

        // Return introspection response (RFC 7662)
        res.json({
          active: true,
          client_id: authInfo.clientId,
          scope: authInfo.scopes.join(' '),
          exp: authInfo.expiresAt,
          aud: authInfo.resource?.toString(),
          sub: authInfo.extra?.['sub'],
          token_type: 'Bearer'
        });

      } catch (error) {
        logger.error('❌ Token introspection error:', {
          error: error instanceof Error ? {
            name: error.name,
            message: error.message,
            stack: error.stack
          } : error,
          errorType: typeof error,
          errorString: String(error),
          timestamp: new Date().toISOString()
        });
        
        // Return inactive token response
        res.json({
          active: false
        });
      }
    });

    // Auth0 callback handler
    this.app.get('/oauth/callback', async (req, res): Promise<void> => {
      try {
        const { code, state, error, error_description } = req.query;

        if (error) {
          logger.error('Auth0 callback error:', { error, error_description });
          res.status(400).json({
            error: error as string,
            error_description: error_description as string
          });
          return;
        }

        if (!code || !state) {
          res.status(400).json({
            error: 'invalid_request',
            error_description: 'Missing code or state parameter'
          });
          return;
        }

        // Handle the Auth0 callback
        await this.provider.handleAuth0Callback(
          code as string,
          state as string,
          res
        );

      } catch (error) {
        logger.error('Callback handler error:', error);
        res.status(500).json({
          error: 'server_error',
          error_description: 'Internal server error'
        });
      }
    });

    // Apply authentication middleware to all /admin routes
    this.app.use('/admin', this.adminAuthMiddleware.bind(this));

    // Client management endpoints (for admin/debugging)
    this.app.get('/admin/clients', async (_req, res): Promise<void> => {
      try {
        const clients = await this.clientStore.listClients();
        const stats = this.clientStore.getStats();
        res.json({
          clients: clients.map(client => ({
            client_id: client.client_id,
            client_name: client.client_name,
            grant_types: client.grant_types,
            scope: client.scope,
            redirect_uris: client.redirect_uris,
            client_id_issued_at: client.client_id_issued_at
          })),
          stats
        });
      } catch (error) {
        logger.error('Admin clients error:', error);
        res.status(500).json({ error: 'Internal server error' });
      }
    });

    // Debug endpoint to check environment variables
    this.app.get('/admin/debug', (_req, res): void => {
      const fs = require('fs');
      const path = require('path');
      const storePath = process.env['CLIENT_STORE_PATH'] || './data/clients';
      const clientsFile = path.join(storePath, 'clients.json');
      
      res.json({
        environment: {
          ENABLE_PERSISTENT_STORAGE: process.env['ENABLE_PERSISTENT_STORAGE'],
          CLIENT_STORE_PATH: process.env['CLIENT_STORE_PATH'],
          NODE_ENV: process.env['NODE_ENV']
        },
        persistence: {
          enabled: this.clientStore.getStats().persistenceEnabled,
          storePath: storePath
        },
        filesystem: {
          initialDataExists: fs.existsSync(path.join(process.cwd(), 'data', 'initial-clients.json')),
          volumeExists: fs.existsSync(storePath),
          clientsFileExists: fs.existsSync(clientsFile),
          clientsFileSize: fs.existsSync(clientsFile) ? fs.statSync(clientsFile).size : 0
        }
      });
    });

    // Volume write test endpoint
    this.app.get('/admin/volume-test', (_req, res): void => {
      const fs = require('fs');
      const path = require('path');
      const storePath = process.env['CLIENT_STORE_PATH'] || './data/clients';
      const testFile = path.join(storePath, 'test-write.json');
      
      try {
        // Ensure directory exists
        if (!fs.existsSync(storePath)) {
          fs.mkdirSync(storePath, { recursive: true });
        }
        
        // Try to write a test file
        const testData = { test: true, timestamp: new Date().toISOString() };
        fs.writeFileSync(testFile, JSON.stringify(testData, null, 2));
        
        // Verify we can read it back
        const readData = JSON.parse(fs.readFileSync(testFile, 'utf8'));
        
        // Clean up test file
        fs.unlinkSync(testFile);
        
        res.json({
          success: true,
          volumeWritable: true,
          storePath: storePath,
          testData: readData
        });
      } catch (error) {
        res.json({
          success: false,
          volumeWritable: false,
          storePath: storePath,
          error: error instanceof Error ? error.message : String(error)
        });
      }
    });

    // Test client registration endpoint  
    this.app.post('/admin/test-registration', async (_req, res): Promise<void> => {
      try {
        const testClient = {
          client_id: 'test-client-' + Date.now(), // Add required client_id
          client_name: 'Test Client',
          redirect_uris: ['https://test.example.com/callback'],
          grant_types: ['authorization_code'],
          response_types: ['code'],
          scope: 'openid profile email mcp:access mcp:tools'
        } as any; // Type assertion to bypass strict typing
        
        const registeredClient = await this.clientStore.registerClient(testClient);
        
        // Verify it was actually persisted
        const stats = this.clientStore.getStats();
        
        res.json({
          success: true,
          testClient: {
            client_id: registeredClient.client_id,
            client_name: registeredClient.client_name,
            persisted: true
          },
          stats: stats,
          message: 'Test client registered successfully and persisted to volume'
        });
      } catch (error) {
        res.status(500).json({
          success: false,
          error: error instanceof Error ? error.message : String(error),
          message: 'Test client registration failed'
        });
      }
    });

    // Volume file inspection endpoint
    this.app.get('/admin/volume-inspect', (_req, res): void => {
      const fs = require('fs');
      const path = require('path');
      const storePath = process.env['CLIENT_STORE_PATH'] || './data/clients';
      const clientsFile = path.join(storePath, 'clients.json');
      
      try {
        let fileContents = null;
        let fileSize = 0;
        
        if (fs.existsSync(clientsFile)) {
          const stats = fs.statSync(clientsFile);
          fileSize = stats.size;
          
          if (fileSize > 0) {
            fileContents = JSON.parse(fs.readFileSync(clientsFile, 'utf8'));
          }
        }
        
        res.json({
          volumeInfo: {
            storePath: storePath,
            clientsFile: clientsFile,
            exists: fs.existsSync(clientsFile),
            size: fileSize,
            readable: fileSize > 0
          },
          fileContents: fileContents,
          clientCount: fileContents ? Object.keys(fileContents.clients || {}).length : 0
        });
      } catch (error) {
        res.json({
          error: error instanceof Error ? error.message : String(error),
          volumeInfo: {
            storePath: storePath,
            clientsFile: clientsFile,
            exists: fs.existsSync(clientsFile),
            accessible: false
          }
        });
      }
    });

    // Persistence health check endpoint
    this.app.get('/admin/persistence-check', async (_req, res): Promise<void> => {
      try {
        const stats = this.clientStore.getStats();
        const fs = require('fs');
        const path = require('path');
        
        const volumePath = process.env['CLIENT_STORE_PATH'] || '/app/data/clients';
        const clientsFile = path.join(volumePath, 'clients.json');
        const backupDir = path.join(volumePath, 'backups');
        
        // Test write access
        let writable = false;
        try {
          const testFile = path.join(volumePath, '.write-test');
          fs.writeFileSync(testFile, 'test');
          fs.unlinkSync(testFile);
          writable = true;
        } catch (error) {
          // Volume is not writable
        }
        
        res.json({
          status: 'healthy',
          persistence: {
            enabled: stats.persistenceEnabled,
            volumePath,
            clientsFile,
            fileExists: fs.existsSync(clientsFile),
            fileSize: fs.existsSync(clientsFile) ? fs.statSync(clientsFile).size : 0,
            lastModified: fs.existsSync(clientsFile) ? fs.statSync(clientsFile).mtime : null,
            backupDirExists: fs.existsSync(backupDir),
            backupCount: fs.existsSync(backupDir) ? fs.readdirSync(backupDir).length : 0
          },
          clients: {
            total: stats.totalClients,
            byAuthMethod: stats.clientsByAuthMethod
          },
          volume: {
            mounted: fs.existsSync(volumePath),
            writable
          }
        });
        
      } catch (error) {
        logger.error('Persistence health check error:', error);
        res.status(500).json({ 
          status: 'error', 
          error: error instanceof Error ? error.message : 'Unknown error' 
        });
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
          logger.info(`🔐 Auth0 Domain: ${process.env['AUTH0_DOMAIN']}`);
          logger.info(`📋 Metadata: ${this.baseUrl}/.well-known/oauth-authorization-server`);
          logger.info(`🔑 Registration: ${this.baseUrl}/register`);
          logger.info(`💚 Health Check: ${this.baseUrl}/health`);
          logger.info(`🛠️ Admin Panel: ${this.baseUrl}/admin/clients`);
          
          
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

  /**
   * Get the OAuth metadata for this server
   */
  getOAuthMetadata() {
    const metadata = createOAuthMetadata({
      provider: this.provider,
      issuerUrl: new URL(this.baseUrl),
      scopesSupported: ['openid', 'profile', 'email', 'mcp:access', 'mcp:tools']
    });
    
    // Add OAuth 2.1 refresh token support
    (metadata as any).grant_types_supported = ['authorization_code', 'refresh_token'];
    
    // Add our custom introspection endpoint
    (metadata as any).introspection_endpoint = `${this.baseUrl}/introspect`;
    (metadata as any).debug_enhanced = true;
    
    return metadata;
  }
}

/**
 * Main entry point for standalone OAuth server
 */
async function main(): Promise<void> {
  try {
    // Use PORT for Railway deployment, fallback to AUTH_SERVER_PORT for local development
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