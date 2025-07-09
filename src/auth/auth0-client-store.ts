import { randomUUID } from 'crypto';
import { OAuthRegisteredClientsStore } from '@modelcontextprotocol/sdk/server/auth/clients.js';
import { OAuthClientInformationFull } from '@modelcontextprotocol/sdk/shared/auth.js';
import { createLogger } from '../utils/logger';
import { ClientApprovalStore } from './client-approval-store';

const logger = createLogger('Auth0ClientStore');

/**
 * In-memory client store for OAuth dynamic registration
 * In production, this should use a persistent database
 */
export class Auth0ClientStore implements OAuthRegisteredClientsStore {
  private clients: Map<string, OAuthClientInformationFull> = new Map();
  private clientApprovalStore: ClientApprovalStore;
  
  constructor() {
    this.clientApprovalStore = new ClientApprovalStore();
  }

  /**
   * Retrieve client information by client ID
   * If client is not found but is approved, register it dynamically
   */
  async getClient(clientId: string): Promise<OAuthClientInformationFull | undefined> {
    let client = this.clients.get(clientId);
    
    if (client) {
      logger.debug('Retrieved existing client', { 
        clientId: client.client_id,
        clientName: client.client_name 
      });
      return client;
    }
    
    // Check if client is pre-approved (e.g., Claude Desktop fallback client)
    if (this.clientApprovalStore.isClientApproved(clientId)) {
      logger.info('Client not found but is approved, registering dynamically', { clientId });
      
      // Register the approved client on-the-fly
      client = await this.registerApprovedClient(clientId);
      return client;
    }
    
    logger.debug('Client not found and not approved', { clientId });
    return undefined;
  }

  /**
   * Register an approved client with default configuration
   * Used for pre-approved clients like Claude Desktop's fallback client
   */
  private async registerApprovedClient(clientId: string): Promise<OAuthClientInformationFull> {
    const issuedAt = Math.floor(Date.now() / 1000);
    const clientName = this.getClientNameForId(clientId);
    const redirectUris = this.getDefaultRedirectUris(clientId);
    
    const requiredScopes = ['openid', 'profile', 'email', 'mcp:access', 'mcp:tools'];
    const finalScopeString = requiredScopes.join(' ');
    
    const clientInformation: OAuthClientInformationFull = {
      client_id: clientId,
      // Don't generate client_secret for public clients (token_endpoint_auth_method: 'none')
      client_secret: undefined,
      client_id_issued_at: issuedAt,
      client_secret_expires_at: 0, // Never expires
      client_name: clientName,
      redirect_uris: redirectUris,
      token_endpoint_auth_method: 'none',
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      scope: finalScopeString
    };
    
    // Store the registered client
    this.clients.set(clientId, clientInformation);
    
    logger.info('Successfully registered approved client', {
      clientId,
      clientName,
      redirectUris,
      scopeCount: requiredScopes.length,
      authMethod: clientInformation.token_endpoint_auth_method,
      hasClientSecret: !!clientInformation.client_secret,
      isPublicClient: clientInformation.token_endpoint_auth_method === 'none'
    });
    
    return clientInformation;
  }
  
  /**
   * Get a human-readable name for known client IDs
   */
  private getClientNameForId(clientId: string): string {
    if (clientId === '1047602d-a3b1-4ca4-be04-3269fe20b06c') {
      return 'Claude Desktop';
    }
    return `MCP Client ${clientId.substring(0, 8)}`;
  }
  
  /**
   * Get default redirect URIs for known client IDs
   */
  private getDefaultRedirectUris(clientId: string): string[] {
    if (clientId === '1047602d-a3b1-4ca4-be04-3269fe20b06c') {
      // Claude Desktop uses this specific callback URI
      return [
        'https://claude.ai/api/mcp/auth_callback'
      ];
    }
    return ['http://localhost:3000/callback'];
  }
  
  /**
   * Register a new client with dynamic registration
   * Implements RFC 7591 OAuth 2.0 Dynamic Client Registration Protocol
   */
  async registerClient(
    clientMetadata: OAuthClientInformationFull
  ): Promise<OAuthClientInformationFull> {
    try {
      logger.info('Registering new OAuth client', {
        clientName: clientMetadata.client_name,
        redirectUris: clientMetadata.redirect_uris,
        requestedScopes: clientMetadata.scope
      });

      // Generate client credentials
      const clientId = randomUUID();
      const clientSecret = randomUUID(); // Optional for public clients
      const issuedAt = Math.floor(Date.now() / 1000);
      
      // Validate redirect URIs (2025 MCP spec requirements)
      this.validateRedirectUris(clientMetadata.redirect_uris);
      
      // Build scope string with required OpenID scopes for Auth0
      const requiredScopes = ['openid', 'profile', 'email', 'mcp:access', 'mcp:tools'];
      const clientRequestedScopes = clientMetadata.scope ? 
        clientMetadata.scope.split(' ').filter(s => s.trim()) : [];
      
      // Merge required scopes with client-requested scopes (remove duplicates)
      const allScopes = [...new Set([...requiredScopes, ...clientRequestedScopes])];
      const finalScopeString = allScopes.join(' ');
      
      logger.info('Scope handling for client registration', {
        requiredScopes,
        clientRequestedScopes,
        finalScopes: allScopes,
        finalScopeString
      });
      
      // Build complete client information
      const clientInformation: OAuthClientInformationFull = {
        ...clientMetadata,
        client_id: clientId,
        client_secret: clientSecret,
        client_id_issued_at: issuedAt,
        client_secret_expires_at: 0, // Never expires in demo
        
        // Ensure required defaults
        token_endpoint_auth_method: clientMetadata.token_endpoint_auth_method || 'none',
        grant_types: clientMetadata.grant_types || ['authorization_code', 'refresh_token'],
        response_types: clientMetadata.response_types || ['code'],
        scope: finalScopeString
      };

      // Store the client
      this.clients.set(clientId, clientInformation);
      
      logger.info('Successfully registered OAuth client', {
        clientId,
        clientName: clientInformation.client_name,
        grantTypes: clientInformation.grant_types,
        registeredScopes: clientInformation.scope,
        scopeCount: allScopes.length
      });

      return clientInformation;

    } catch (error) {
      logger.error('Client registration failed:', error);
      throw error;
    }
  }

  /**
   * Validate redirect URIs according to MCP 2025 spec requirements
   */
  private validateRedirectUris(redirectUris: string[]): void {
    if (!redirectUris || redirectUris.length === 0) {
      throw new Error('At least one redirect URI is required');
    }

    for (const uri of redirectUris) {
      try {
        const url = new URL(uri);
        
        // MCP 2025 spec: redirect URIs must be localhost or HTTPS
        const isLocalhost = url.hostname === 'localhost' || 
                          url.hostname === '127.0.0.1' || 
                          url.hostname === '[::1]';
        
        const isHttps = url.protocol === 'https:';
        const isHttp = url.protocol === 'http:';
        
        if (!isLocalhost && !isHttps) {
          throw new Error(`Redirect URI must be localhost or HTTPS: ${uri}`);
        }
        
        if (!isLocalhost && isHttp) {
          throw new Error(`HTTP redirect URIs only allowed for localhost: ${uri}`);
        }
        
        // Additional security checks
        if (url.pathname.includes('..')) {
          throw new Error(`Redirect URI contains invalid path traversal: ${uri}`);
        }
        
      } catch (error) {
        if (error instanceof TypeError) {
          throw new Error(`Invalid redirect URI format: ${uri}`);
        }
        throw error;
      }
    }
  }

  /**
   * Update client information (for future implementation)
   */
  async updateClient(
    clientId: string, 
    clientMetadata: Partial<OAuthClientInformationFull>
  ): Promise<OAuthClientInformationFull> {
    const existingClient = await this.getClient(clientId);
    
    if (!existingClient) {
      throw new Error('Client not found');
    }

    const updatedClient: OAuthClientInformationFull = {
      ...existingClient,
      ...clientMetadata,
      client_id: clientId, // Ensure client_id cannot be changed
    };

    // Validate redirect URIs if they're being updated
    if (clientMetadata.redirect_uris) {
      this.validateRedirectUris(clientMetadata.redirect_uris);
    }

    this.clients.set(clientId, updatedClient);
    
    logger.info('Updated OAuth client', {
      clientId,
      updatedFields: Object.keys(clientMetadata)
    });

    return updatedClient;
  }

  /**
   * Delete a client registration (for future implementation)
   */
  async deleteClient(clientId: string): Promise<void> {
    const client = await this.getClient(clientId);
    
    if (!client) {
      throw new Error('Client not found');
    }

    this.clients.delete(clientId);
    
    logger.info('Deleted OAuth client', { clientId });
  }

  /**
   * List all registered clients (for admin/debugging purposes)
   */
  async listClients(): Promise<OAuthClientInformationFull[]> {
    return Array.from(this.clients.values());
  }

  /**
   * Get client statistics
   */
  getStats(): { totalClients: number; clientsByAuthMethod: Record<string, number> } {
    const clients = Array.from(this.clients.values());
    const clientsByAuthMethod: Record<string, number> = {};
    
    for (const client of clients) {
      const method = client.token_endpoint_auth_method || 'none';
      clientsByAuthMethod[method] = (clientsByAuthMethod[method] || 0) + 1;
    }
    
    return {
      totalClients: clients.length,
      clientsByAuthMethod
    };
  }
  
  /**
   * Check if a client is approved
   */
  isClientApproved(clientId: string): boolean {
    return this.clientApprovalStore.isClientApproved(clientId);
  }
  
  /**
   * Approve a client
   */
  approveClient(clientId: string): void {
    this.clientApprovalStore.approveClient(clientId);
  }
  
  /**
   * Get client approval statistics
   */
  getApprovalStats(): { totalApproved: number; approvedClients: string[] } {
    return this.clientApprovalStore.getStats();
  }
}