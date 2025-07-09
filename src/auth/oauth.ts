import { Request, Response } from 'express';
import crypto from 'crypto';
import { 
  AuthorizationRequestSchema,
  TokenRequestSchema,
  RefreshTokenRequestSchema,
  AccessToken,
  OAuthError,
  OAuthErrorType,
  OAuthServerConfig 
} from '../types/auth';
import { createLogger } from '../utils/logger';

const logger = createLogger('OAuth Server');

// In-memory storage for authorization codes and clients
// In production, use a proper database
const authorizationCodes = new Map<string, {
  client_id: string;
  redirect_uri: string;
  code_challenge: string;
  code_challenge_method: string;
  scope?: string | undefined;
  state?: string | undefined;
  resource?: string | undefined;
  expires_at: number;
  user_id?: string | undefined;
}>();

const refreshTokens = new Map<string, {
  client_id: string;
  user_id: string;
  scope?: string | undefined;
  resource?: string | undefined;
  expires_at: number;
}>();

/**
 * Generate secure random string
 */
function generateRandomString(length: number): string {
  return crypto.randomBytes(length).toString('base64url');
}

/**
 * Verify PKCE code challenge
 */
function verifyCodeChallenge(verifier: string, challenge: string, method: string): boolean {
  if (method !== 'S256') {
    return false;
  }
  
  const hash = crypto.createHash('sha256').update(verifier).digest('base64url');
  return hash === challenge;
}

/**
 * Create OAuth error response
 */
function createOAuthError(
  errorType: string,
  description?: string,
  uri?: string,
  state?: string
): OAuthError {
  return {
    error: errorType,
    error_description: description,
    error_uri: uri,
    state,
  };
}

/**
 * OAuth Authorization Endpoint
 * Handles authorization code flow with PKCE
 */
export function createAuthorizationEndpoint(config: OAuthServerConfig) {
  return async (req: Request, res: Response): Promise<any> => {
    try {
      // Validate request parameters
      const validationResult = AuthorizationRequestSchema.safeParse(req.query);
      if (!validationResult.success) {
        logger.error('Invalid authorization request:', validationResult.error);
        return res.status(400).json(createOAuthError(
          OAuthErrorType.INVALID_REQUEST,
          'Invalid request parameters'
        ));
      }

      const params = validationResult.data;
      
      // Generate authorization code
      const authCode = generateRandomString(32);
      const expiresAt = Date.now() + (10 * 60 * 1000); // 10 minutes
      
      // Store authorization code
      authorizationCodes.set(authCode, {
        client_id: params.client_id,
        redirect_uri: params.redirect_uri,
        code_challenge: params.code_challenge,
        code_challenge_method: params.code_challenge_method,
        scope: params.scope,
        state: params.state,
        resource: params.resource,
        expires_at: expiresAt,
      });

      // Clean up expired codes
      for (const [code, data] of authorizationCodes) {
        if (data.expires_at < Date.now()) {
          authorizationCodes.delete(code);
        }
      }

      logger.info('Authorization code generated', { 
        client_id: params.client_id,
        scope: params.scope,
        resource: params.resource 
      });

      // In a real implementation, you would:
      // 1. Show user consent screen
      // 2. Authenticate user with Auth0
      // 3. Get user consent
      // 4. Redirect with authorization code
      
      // For this implementation, we'll redirect directly to Auth0
      const auth0AuthUrl = new URL(`https://${config.auth0.domain}/authorize`);
      auth0AuthUrl.searchParams.set('response_type', 'code');
      auth0AuthUrl.searchParams.set('client_id', config.auth0.clientId);
      auth0AuthUrl.searchParams.set('redirect_uri', `${config.baseUrl}/oauth/callback`);
      auth0AuthUrl.searchParams.set('scope', params.scope || 'openid profile email');
      auth0AuthUrl.searchParams.set('audience', params.resource || config.auth0.audience);
      auth0AuthUrl.searchParams.set('state', authCode); // Use our auth code as state
      
      res.redirect(auth0AuthUrl.toString());
    } catch (error) {
      logger.error('Authorization endpoint error:', error);
      res.status(500).json(createOAuthError(
        OAuthErrorType.SERVER_ERROR,
        'Internal server error'
      ));
    }
  };
}

/**
 * OAuth Token Endpoint
 * Handles token exchange
 */
export function createTokenEndpoint(config: OAuthServerConfig) {
  return async (req: Request, res: Response): Promise<any> => {
    try {
      // Validate request parameters
      const validationResult = TokenRequestSchema.safeParse(req.body);
      if (!validationResult.success) {
        logger.error('Invalid token request:', validationResult.error);
        return res.status(400).json(createOAuthError(
          OAuthErrorType.INVALID_REQUEST,
          'Invalid request parameters'
        ));
      }

      const params = validationResult.data;
      
      // Retrieve authorization code data
      const authData = authorizationCodes.get(params.code);
      if (!authData) {
        logger.error('Invalid authorization code:', params.code);
        return res.status(400).json(createOAuthError(
          OAuthErrorType.INVALID_GRANT,
          'Invalid authorization code'
        ));
      }

      // Check if code is expired
      if (authData.expires_at < Date.now()) {
        authorizationCodes.delete(params.code);
        logger.error('Expired authorization code:', params.code);
        return res.status(400).json(createOAuthError(
          OAuthErrorType.INVALID_GRANT,
          'Authorization code expired'
        ));
      }

      // Validate client_id
      if (authData.client_id !== params.client_id) {
        logger.error('Client ID mismatch:', { 
          expected: authData.client_id, 
          provided: params.client_id 
        });
        return res.status(400).json(createOAuthError(
          OAuthErrorType.INVALID_CLIENT,
          'Invalid client'
        ));
      }

      // Validate redirect_uri
      if (authData.redirect_uri !== params.redirect_uri) {
        logger.error('Redirect URI mismatch:', { 
          expected: authData.redirect_uri, 
          provided: params.redirect_uri 
        });
        return res.status(400).json(createOAuthError(
          OAuthErrorType.INVALID_GRANT,
          'Invalid redirect URI'
        ));
      }

      // Verify PKCE code challenge
      if (!verifyCodeChallenge(params.code_verifier, authData.code_challenge, authData.code_challenge_method)) {
        logger.error('PKCE verification failed');
        return res.status(400).json(createOAuthError(
          OAuthErrorType.INVALID_GRANT,
          'Invalid code verifier'
        ));
      }

      // Generate access token (in production, get from Auth0)
      const accessToken = generateRandomString(32);
      const refreshToken = generateRandomString(32);
      const expiresIn = config.tokenLifetime;
      
      // Store refresh token
      refreshTokens.set(refreshToken, {
        client_id: params.client_id,
        user_id: 'user_id', // Would be from Auth0 response
        scope: authData.scope,
        resource: authData.resource,
        expires_at: Date.now() + config.refreshTokenLifetime * 1000,
      });

      // Clean up authorization code
      authorizationCodes.delete(params.code);

      const tokenResponse: AccessToken = {
        access_token: accessToken,
        token_type: 'Bearer',
        expires_in: expiresIn,
        refresh_token: refreshToken,
        scope: authData.scope,
        resource: authData.resource,
      };

      logger.info('Access token issued', { 
        client_id: params.client_id,
        scope: authData.scope,
        resource: authData.resource 
      });

      res.json(tokenResponse);
    } catch (error) {
      logger.error('Token endpoint error:', error);
      res.status(500).json(createOAuthError(
        OAuthErrorType.SERVER_ERROR,
        'Internal server error'
      ));
    }
  };
}

/**
 * OAuth Refresh Token Endpoint
 */
export function createRefreshTokenEndpoint(config: OAuthServerConfig) {
  return async (req: Request, res: Response): Promise<any> => {
    try {
      const validationResult = RefreshTokenRequestSchema.safeParse(req.body);
      if (!validationResult.success) {
        logger.error('Invalid refresh token request:', validationResult.error);
        return res.status(400).json(createOAuthError(
          OAuthErrorType.INVALID_REQUEST,
          'Invalid request parameters'
        ));
      }

      const params = validationResult.data;
      
      // Retrieve refresh token data
      const refreshData = refreshTokens.get(params.refresh_token);
      if (!refreshData) {
        logger.error('Invalid refresh token');
        return res.status(400).json(createOAuthError(
          OAuthErrorType.INVALID_GRANT,
          'Invalid refresh token'
        ));
      }

      // Check if token is expired
      if (refreshData.expires_at < Date.now()) {
        refreshTokens.delete(params.refresh_token);
        logger.error('Expired refresh token');
        return res.status(400).json(createOAuthError(
          OAuthErrorType.INVALID_GRANT,
          'Refresh token expired'
        ));
      }

      // Validate client_id
      if (refreshData.client_id !== params.client_id) {
        logger.error('Client ID mismatch for refresh token');
        return res.status(400).json(createOAuthError(
          OAuthErrorType.INVALID_CLIENT,
          'Invalid client'
        ));
      }

      // Generate new access token
      const accessToken = generateRandomString(32);
      const newRefreshToken = generateRandomString(32);
      const expiresIn = config.tokenLifetime;
      
      // Update refresh token
      refreshTokens.delete(params.refresh_token);
      refreshTokens.set(newRefreshToken, {
        ...refreshData,
        expires_at: Date.now() + config.refreshTokenLifetime * 1000,
      });

      const tokenResponse: AccessToken = {
        access_token: accessToken,
        token_type: 'Bearer',
        expires_in: expiresIn,
        refresh_token: newRefreshToken,
        scope: params.scope || refreshData.scope,
        resource: params.resource || refreshData.resource,
      };

      logger.info('Access token refreshed', { 
        client_id: params.client_id,
        scope: tokenResponse.scope,
        resource: tokenResponse.resource 
      });

      res.json(tokenResponse);
    } catch (error) {
      logger.error('Refresh token endpoint error:', error);
      res.status(500).json(createOAuthError(
        OAuthErrorType.SERVER_ERROR,
        'Internal server error'
      ));
    }
  };
}

/**
 * OAuth Callback Endpoint
 * Handles Auth0 callback
 */
export function createCallbackEndpoint(_config: OAuthServerConfig) {
  return async (req: Request, res: Response): Promise<any> => {
    try {
      const { code, state, error } = req.query;
      
      if (error) {
        logger.error('Auth0 callback error:', error);
        return res.status(400).json(createOAuthError(
          error as string,
          req.query['error_description'] as string
        ));
      }

      if (!code || !state) {
        logger.error('Missing code or state in callback');
        return res.status(400).json(createOAuthError(
          OAuthErrorType.INVALID_REQUEST,
          'Missing code or state parameter'
        ));
      }

      // Retrieve our authorization code data using state
      const authData = authorizationCodes.get(state as string);
      if (!authData) {
        logger.error('Invalid state in callback:', state);
        return res.status(400).json(createOAuthError(
          OAuthErrorType.INVALID_REQUEST,
          'Invalid state parameter'
        ));
      }

      // Exchange Auth0 code for tokens
      // In production, make actual call to Auth0 token endpoint
      
      // For now, redirect back to client with our authorization code
      const redirectUrl = new URL(authData.redirect_uri);
      redirectUrl.searchParams.set('code', state as string);
      if (authData.state) {
        redirectUrl.searchParams.set('state', authData.state);
      }

      logger.info('Auth0 callback successful, redirecting to client');
      res.redirect(redirectUrl.toString());
    } catch (error) {
      logger.error('Callback endpoint error:', error);
      res.status(500).json(createOAuthError(
        OAuthErrorType.SERVER_ERROR,
        'Internal server error'
      ));
    }
  };
}

/**
 * OAuth Revocation Endpoint
 */
export function createRevocationEndpoint(_config: OAuthServerConfig) {
  return async (req: Request, res: Response): Promise<any> => {
    try {
      const { token, token_type_hint } = req.body;
      
      if (!token) {
        return res.status(400).json(createOAuthError(
          OAuthErrorType.INVALID_REQUEST,
          'Missing token parameter'
        ));
      }

      // Revoke refresh token if it exists
      if (token_type_hint === 'refresh_token' || !token_type_hint) {
        if (refreshTokens.has(token)) {
          refreshTokens.delete(token);
          logger.info('Refresh token revoked');
        }
      }

      // Always return 200 per OAuth spec
      res.status(200).send();
    } catch (error) {
      logger.error('Revocation endpoint error:', error);
      res.status(500).json(createOAuthError(
        OAuthErrorType.SERVER_ERROR,
        'Internal server error'
      ));
    }
  };
}