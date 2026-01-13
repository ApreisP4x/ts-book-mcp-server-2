import axios from 'axios';
import { AuthInfo } from '@modelcontextprotocol/sdk/server/auth/types.js';
import { createLogger } from '../utils/logger';

const logger = createLogger('StytchSessionValidator');

interface StytchSessionResponse {
  status_code: number;
  request_id: string;
  session: {
    session_id: string;
    user_id: string;
    started_at: string;
    last_accessed_at: string;
    expires_at: string;
    attributes: {
      user_agent: string;
      ip_address: string;
    };
    custom_claims?: Record<string, any>;
  };
  session_token: string;
  session_jwt: string;
  user: {
    user_id: string;
    name?: {
      first_name?: string;
      last_name?: string;
    };
    emails?: Array<{
      email_id: string;
      email: string;
      verified: boolean;
    }>;
    created_at: string;
    status: string;
  };
}

interface StytchErrorResponse {
  status_code: number;
  request_id: string;
  error_type: string;
  error_message: string;
  error_url: string;
}

/**
 * Stytch Session Validator
 *
 * Handles refreshing expired JWTs by calling Stytch's session authentication API.
 * Stytch JWTs have a fixed 5-minute lifetime, but the underlying session can last
 * up to 366 days. This validator allows us to refresh expired JWTs transparently.
 */
export class StytchSessionValidator {
  private apiUrl: string;
  private projectId: string;
  private secret: string;
  private sessionDurationMinutes: number;

  constructor() {
    // Determine API URL based on environment
    const stytchProjectEnv = process.env['STYTCH_PROJECT_ENV'] || 'test';
    this.apiUrl = stytchProjectEnv === 'live'
      ? 'https://api.stytch.com'
      : 'https://test.stytch.com';

    // Get credentials from environment
    this.projectId = process.env['STYTCH_PROJECT_ID'] || '';
    this.secret = process.env['STYTCH_SECRET'] || '';

    // Session duration in minutes (default: 24 hours = 1440 minutes)
    this.sessionDurationMinutes = parseInt(process.env['SESSION_DURATION_MINUTES'] || '1440', 10);

    // Validate credentials at startup
    const missingVars: string[] = [];
    if (!this.projectId) missingVars.push('STYTCH_PROJECT_ID');
    if (!this.secret) missingVars.push('STYTCH_SECRET');

    if (missingVars.length > 0) {
      logger.error('CRITICAL: Stytch credentials not configured - JWT refresh will fail', {
        missingVariables: missingVars,
        configuredApiUrl: this.apiUrl
      });
    } else {
      logger.info('Stytch Session Validator initialized', {
        apiUrl: this.apiUrl,
        sessionDurationMinutes: this.sessionDurationMinutes,
        projectIdConfigured: true,
        secretConfigured: true
      });
    }
  }

  /**
   * Validate configuration at startup - call this early to catch misconfigurations
   * @throws Error if required credentials are missing
   */
  static validateConfiguration(): void {
    const projectId = process.env['STYTCH_PROJECT_ID'];
    const secret = process.env['STYTCH_SECRET'];

    const missingVars: string[] = [];
    if (!projectId) missingVars.push('STYTCH_PROJECT_ID');
    if (!secret) missingVars.push('STYTCH_SECRET');

    if (missingVars.length > 0) {
      throw new Error(`Stytch configuration incomplete. Missing: ${missingVars.join(', ')}`);
    }
  }

  /**
   * Get Basic Auth header for Stytch API
   */
  private getAuthHeader(): string {
    const credentials = Buffer.from(`${this.projectId}:${this.secret}`).toString('base64');
    return `Basic ${credentials}`;
  }

  /**
   * Refresh an expired JWT by calling Stytch's session authentication API
   *
   * @param expiredJwt - The expired JWT to refresh
   * @returns Fresh JWT and session info if successful
   * @throws Error if session is invalid or API call fails
   */
  async refreshExpiredJwt(expiredJwt: string): Promise<{
    freshJwt: string;
    authInfo: AuthInfo;
  }> {
    logger.info('Attempting to refresh expired JWT via Stytch API');

    try {
      const response = await axios.post<StytchSessionResponse>(
        `${this.apiUrl}/v1/sessions/authenticate`,
        {
          session_jwt: expiredJwt,
          session_duration_minutes: this.sessionDurationMinutes
        },
        {
          headers: {
            'Authorization': this.getAuthHeader(),
            'Content-Type': 'application/json'
          },
          timeout: 10000 // 10 second timeout
        }
      );

      const data = response.data;

      logger.info('Successfully refreshed JWT via Stytch API', {
        sessionId: data.session.session_id,
        userId: data.user.user_id,
        expiresAt: data.session.expires_at,
        newJwtPreview: data.session_jwt.substring(0, 20) + '...'
      });

      // Build AuthInfo from the session response
      const authInfo: AuthInfo = {
        token: data.session_jwt,
        clientId: data.user.user_id,
        scopes: this.extractScopesFromSession(data.session),
        expiresAt: Math.floor(new Date(data.session.expires_at).getTime() / 1000),
        extra: {
          sessionId: data.session.session_id,
          userId: data.user.user_id,
          userEmail: data.user.emails?.[0]?.email,
          sessionStartedAt: data.session.started_at,
          lastAccessedAt: data.session.last_accessed_at,
          refreshedAt: new Date().toISOString()
        }
      };

      return {
        freshJwt: data.session_jwt,
        authInfo
      };

    } catch (error) {
      if (axios.isAxiosError(error) && error.response) {
        const errorData = error.response.data as StytchErrorResponse;

        logger.error('Stytch API error while refreshing JWT', {
          statusCode: errorData.status_code,
          errorType: errorData.error_type,
          errorMessage: errorData.error_message,
          requestId: errorData.request_id
        });

        // Handle specific error cases
        if (error.response.status === 404) {
          throw new Error('Session not found or expired - user must re-authenticate');
        } else if (error.response.status === 401) {
          throw new Error('Invalid Stytch credentials - check STYTCH_PROJECT_ID and STYTCH_SECRET');
        } else {
          throw new Error(`Stytch API error: ${errorData.error_message}`);
        }
      }

      logger.error('Unexpected error refreshing JWT', {
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw new Error('Failed to refresh JWT - unexpected error');
    }
  }

  /**
   * Extract scopes from session custom claims
   */
  private extractScopesFromSession(session: StytchSessionResponse['session']): string[] {
    // Default to full MCP access for user convenience
    // Custom claims can override this if more restrictive access is needed
    const defaultScopes = ['mcp:access', 'mcp:tools'];

    // Check for custom scopes in session claims
    const customScopes = session.custom_claims?.['scopes'];
    if (customScopes) {
      if (Array.isArray(customScopes)) {
        return customScopes;
      } else if (typeof customScopes === 'string') {
        return customScopes.split(' ').filter(s => s.length > 0);
      }
    }

    return defaultScopes;
  }

  /**
   * Check if credentials are configured
   */
  isConfigured(): boolean {
    return !!(this.projectId && this.secret);
  }
}

// Singleton instance
let validatorInstance: StytchSessionValidator | null = null;

/**
 * Get or create the Stytch Session Validator instance
 */
export function getStytchSessionValidator(): StytchSessionValidator {
  if (!validatorInstance) {
    validatorInstance = new StytchSessionValidator();
  }
  return validatorInstance;
}
