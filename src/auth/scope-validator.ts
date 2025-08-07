import { AuthInfo } from '@modelcontextprotocol/sdk/server/auth/types.js';
import { createLogger } from '../utils/logger';

const logger = createLogger('ScopeValidator');

/**
 * OAuth scopes for the MCP server
 */
export const SCOPES = {
  ACCESS: 'mcp:access', // Basic access - only get_book_info tool
  TOOLS: 'mcp:tools'    // Full access - all tools
} as const;

/**
 * Check if the auth context has the required scope
 */
export function hasRequiredScope(
  oauthContext: AuthInfo | undefined,
  requiredScope: string
): boolean {
  // If no OAuth context, deny access
  if (!oauthContext) {
    logger.debug('No OAuth context provided, denying access');
    return false;
  }

  // Check if the required scope is present
  const hasScope = oauthContext.scopes?.includes(requiredScope) || false;
  
  logger.debug('Scope validation', {
    requiredScope,
    userScopes: oauthContext.scopes,
    hasScope,
    user: oauthContext.extra?.['sub'] || oauthContext.clientId
  });

  return hasScope;
}

/**
 * Validate scope and throw error if not authorized
 */
export function requireScope(
  oauthContext: AuthInfo | undefined,
  requiredScope: string,
  toolName: string
): void {
  if (!hasRequiredScope(oauthContext, requiredScope)) {
    const error = new Error(
      `Unauthorized: The '${toolName}' tool requires the '${requiredScope}' scope. ` +
      `Current scopes: ${oauthContext?.scopes?.join(', ') || 'none'}`
    );
    logger.warn('Scope validation failed', {
      toolName,
      requiredScope,
      userScopes: oauthContext?.scopes,
      user: oauthContext?.extra?.['sub'] || oauthContext?.clientId
    });
    throw error;
  }
}

/**
 * Check if user has at least one of the required scopes
 */
export function hasAnyScope(
  oauthContext: AuthInfo | undefined,
  requiredScopes: string[]
): boolean {
  if (!oauthContext) {
    return false;
  }
  
  return requiredScopes.some(scope => hasRequiredScope(oauthContext, scope));
}