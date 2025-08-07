import * as stytch from 'stytch';
import { createLogger } from '../utils/logger';
import express from 'express';
import path from 'path';
import fs from 'fs';

const logger = createLogger('StytchProvider');

export interface StytchConfig {
  projectId: string;
  secret: string;
  publicToken: string;
  projectEnv: 'test' | 'live';
}

export class StytchAuthProvider {
  private client: stytch.Client;
  private config: StytchConfig;

  constructor(config: StytchConfig) {
    this.config = config;
    
    // Initialize Stytch client
    this.client = new stytch.Client({
      project_id: config.projectId,
      secret: config.secret,
      env: config.projectEnv === 'test' ? stytch.envs.test : stytch.envs.live
    });

    logger.info('Stytch client initialized', {
      projectId: config.projectId,
      environment: config.projectEnv
    });
  }

  /**
   * Create Stytch configuration from environment variables
   */
  static createFromEnv(): StytchConfig {
    const projectId = process.env['STYTCH_PROJECT_ID'];
    const secret = process.env['STYTCH_SECRET'];
    const publicToken = process.env['STYTCH_PUBLIC_TOKEN'];
    const projectEnv = (process.env['STYTCH_PROJECT_ENV'] || 'test') as 'test' | 'live';

    if (!projectId || !secret || !publicToken) {
      throw new Error(
        'Missing required Stytch configuration. Please set STYTCH_PROJECT_ID, STYTCH_SECRET, and STYTCH_PUBLIC_TOKEN'
      );
    }

    return {
      projectId,
      secret,
      publicToken,
      projectEnv
    };
  }

  /**
   * Setup Stytch authentication routes
   */
  setupRoutes(app: express.Application): void {
    // Serve the login page
    app.get('/login', (req, res) => {
      logger.info('Login page requested', {
        query: req.query,
        headers: {
          'user-agent': req.get('User-Agent'),
          'referer': req.get('Referer')
        }
      });

      // Read the login HTML template
      const loginPath = path.join(__dirname, 'pages', 'login.html');
      let loginHtml = fs.readFileSync(loginPath, 'utf8');

      // Replace the public token placeholder
      loginHtml = loginHtml.replace('<%= STYTCH_PUBLIC_TOKEN %>', this.config.publicToken);

      res.send(loginHtml);
    });

    // OAuth authorization endpoint - handles consent approval
    app.get('/oauth/authorize', async (req, res) => {
      logger.info('OAuth authorization endpoint hit', { query: req.query });

      const {
        redirect_uri,
        state,
        consent
      } = req.query;

      // If consent was denied, redirect with error
      if (consent !== 'approved') {
        const errorUrl = new URL(redirect_uri as string);
        errorUrl.searchParams.set('error', 'access_denied');
        errorUrl.searchParams.set('error_description', 'User denied consent');
        if (state) errorUrl.searchParams.set('state', state as string);
        
        logger.info('Consent denied, redirecting with error', { redirectUrl: errorUrl.toString() });
        res.redirect(errorUrl.toString());
        return;
      }

      try {
        // Generate authorization code (simplified for now)
        const authorizationCode = `auth_code_${Date.now()}_${Math.random().toString(36).substring(7)}`;
        
        // Store the code with associated data (in real implementation, use proper storage)
        // For now, we'll just generate a code and redirect
        
        const redirectUrl = new URL(redirect_uri as string);
        redirectUrl.searchParams.set('code', authorizationCode);
        if (state) redirectUrl.searchParams.set('state', state as string);
        
        logger.info('Consent approved, redirecting with authorization code', { 
          redirectUrl: redirectUrl.toString(),
          authorizationCode: authorizationCode.substring(0, 20) + '...'
        });
        
        res.redirect(redirectUrl.toString());
      } catch (error) {
        logger.error('Error processing authorization:', error);
        const errorUrl = new URL(redirect_uri as string);
        errorUrl.searchParams.set('error', 'server_error');
        errorUrl.searchParams.set('error_description', 'Internal server error');
        if (state) errorUrl.searchParams.set('state', state as string);
        res.redirect(errorUrl.toString());
      }
    });

    // Handle Stytch callback (simplified)
    app.get('/auth/callback', async (req, res) => {
      try {
        const { token, stytch_token_type } = req.query;

        logger.info('Stytch callback received', {
          tokenType: stytch_token_type,
          hasToken: !!token
        });

        if (!token || typeof token !== 'string') {
          throw new Error('Missing or invalid token');
        }

        // Authenticate the token based on type
        let authResponse;
        if (stytch_token_type === 'magic_links') {
          authResponse = await this.client.magicLinks.authenticate({
            token: token
          });
        } else if (stytch_token_type === 'oauth') {
          authResponse = await this.client.oauth.authenticate({
            token: token
          });
        } else {
          throw new Error(`Unsupported token type: ${stytch_token_type}`);
        }

        logger.info('Stytch authentication successful', {
          userId: authResponse.user_id
        });

        // Simple redirect to success page
        res.redirect('/auth/success');

      } catch (error) {
        logger.error('Stytch callback error:', error);
        res.redirect('/login?error=authentication_failed');
      }
    });

    // Session info endpoint (simplified)
    app.get('/auth/session', async (req, res) => {
      try {
        const sessionToken = req.headers.authorization?.replace('Bearer ', '');

        if (!sessionToken) {
          res.status(401).json({ error: 'No session token provided' });
          return;
        }

        const sessionInfo = await this.verifySession(sessionToken);
        
        if (sessionInfo.valid) {
          res.json({
            valid: true,
            userId: sessionInfo.userId,
            email: sessionInfo.email
          });
        } else {
          res.status(401).json({ error: 'Invalid session' });
        }

      } catch (error) {
        logger.error('Session info error:', error);
        res.status(401).json({ error: 'Invalid session' });
      }
    });

    // Success page after authentication
    app.get('/auth/success', (_req, res) => {
      res.send(`
        <!DOCTYPE html>
        <html>
        <head>
          <title>Authentication Successful</title>
          <style>
            body {
              font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
              display: flex;
              justify-content: center;
              align-items: center;
              min-height: 100vh;
              margin: 0;
              background-color: #f5f5f5;
            }
            .container {
              text-align: center;
              padding: 40px;
              background: white;
              border-radius: 12px;
              box-shadow: 0 4px 6px rgba(0,0,0,0.1);
            }
            h1 { color: #00cc66; }
            p { color: #666; margin-top: 10px; }
          </style>
        </head>
        <body>
          <div class="container">
            <h1>✓ Authentication Successful</h1>
            <p>You have been successfully authenticated. You may close this window.</p>
          </div>
        </body>
        </html>
      `);
    });
  }


  /**
   * Verify a Stytch session token
   */
  async verifySession(sessionToken: string): Promise<any> {
    try {
      const response = await this.client.sessions.authenticate({
        session_token: sessionToken
      });

      return {
        valid: true,
        userId: response.user.user_id,
        email: response.user.emails[0]?.email,
        session: response.session
      };
    } catch (error) {
      logger.error('Session verification failed:', error);
      return { valid: false };
    }
  }

  /**
   * Get user information from Stytch
   */
  async getUser(userId: string): Promise<any> {
    try {
      const response = await this.client.users.get({
        user_id: userId
      });

      return {
        id: response.user_id,
        email: response.emails[0]?.email,
        name: response.name,
        created_at: response.created_at,
        status: response.status
      };
    } catch (error) {
      logger.error('Failed to get user:', error);
      return null;
    }
  }
}