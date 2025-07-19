import { randomUUID } from 'crypto';
import { OAuthRegisteredClientsStore } from '@modelcontextprotocol/sdk/server/auth/clients.js';
import { OAuthClientInformationFull } from '@modelcontextprotocol/sdk/shared/auth.js';
import { createLogger } from '../utils/logger';
import { PersistentClientStore } from './persistent-client-store';

const logger = createLogger('Auth0ClientStore');

/**
 * OAuth client store with optional persistence support
 * Uses in-memory storage with optional file-based persistence for Railway deployments
 */
export class Auth0ClientStore implements OAuthRegisteredClientsStore {
  private clients: Map<string, OAuthClientInformationFull> = new Map();
  private persistentStore: PersistentClientStore | null = null;
  private readonly enablePersistence: boolean;
  
  constructor() {
    // Check if persistence is enabled
    this.enablePersistence = process.env['ENABLE_PERSISTENT_STORAGE'] === 'true';
    
    if (this.enablePersistence) {
      try {
        // Initialize persistent store
        this.persistentStore = new PersistentClientStore();
        
        // Load existing clients from persistent storage
        const persistedClients = this.persistentStore.getAllClients();
        this.clients = persistedClients;
        
        logger.info('Loaded clients from persistent storage', {
          clientCount: this.clients.size,
          persistenceEnabled: true
        });
      } catch (error) {
        logger.error('Failed to initialize persistent storage, falling back to in-memory only:', error);
        this.persistentStore = null;
        this.enablePersistence = false;
      }
    } else {
      logger.info('Persistent storage disabled, using in-memory store only');
    }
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
    
    logger.debug('Client not found', { clientId });
    return undefined;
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
      
      // Persist to storage if enabled - FAIL REGISTRATION IF PERSISTENCE FAILS
      let persistenceSucceeded = false;
      if (this.persistentStore) {
        try {
          this.persistentStore.saveClient(clientId, clientInformation);
          persistenceSucceeded = true;
          
          logger.info('Client successfully persisted to volume', {
            clientId,
            storePath: process.env['CLIENT_STORE_PATH']
          });
        } catch (error) {
          logger.error('CRITICAL: Failed to persist client registration to volume:', error);
          
          // Remove from in-memory store since persistence failed
          this.clients.delete(clientId);
          
          // Throw error to fail the registration
          throw new Error(`Client registration failed: Unable to persist to volume - ${error instanceof Error ? error.message : String(error)}`);
        }
      } else {
        logger.warn('Persistent storage disabled - client will be lost on server restart');
      }
      
      logger.info('Successfully registered OAuth client', {
        clientId,
        clientName: clientInformation.client_name,
        grantTypes: clientInformation.grant_types,
        registeredScopes: clientInformation.scope,
        scopeCount: allScopes.length,
        persisted: persistenceSucceeded,
        persistentStorageEnabled: !!this.persistentStore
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
    
    // Persist to storage if enabled
    if (this.persistentStore) {
      try {
        this.persistentStore.updateClient(clientId, updatedClient);
      } catch (error) {
        logger.error('Failed to persist client update:', error);
        // Continue anyway - in-memory storage still works
      }
    }
    
    logger.info('Updated OAuth client', {
      clientId,
      updatedFields: Object.keys(clientMetadata),
      persisted: !!this.persistentStore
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
    
    // Remove from persistent storage if enabled
    if (this.persistentStore) {
      try {
        this.persistentStore.deleteClient(clientId);
      } catch (error) {
        logger.error('Failed to delete client from persistent storage:', error);
        // Continue anyway - in-memory deletion still works
      }
    }
    
    logger.info('Deleted OAuth client', { 
      clientId,
      persisted: !!this.persistentStore
    });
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
  getStats(): { 
    totalClients: number; 
    clientsByAuthMethod: Record<string, number>;
    persistenceEnabled: boolean;
    persistenceStats?: any;
  } {
    const clients = Array.from(this.clients.values());
    const clientsByAuthMethod: Record<string, number> = {};
    
    for (const client of clients) {
      const method = client.token_endpoint_auth_method || 'none';
      clientsByAuthMethod[method] = (clientsByAuthMethod[method] || 0) + 1;
    }
    
    const stats: any = {
      totalClients: clients.length,
      clientsByAuthMethod,
      persistenceEnabled: this.enablePersistence
    };
    
    // Add persistence stats if available
    if (this.persistentStore) {
      stats.persistenceStats = this.persistentStore.getStats();
    }
    
    return stats;
  }
  
  /**
   * Export all client data (for backup/debugging)
   */
  exportClients(): Record<string, OAuthClientInformationFull> {
    const exportData: Record<string, OAuthClientInformationFull> = {};
    this.clients.forEach((client, id) => {
      exportData[id] = client;
    });
    return exportData;
  }
  
  /**
   * Import client data (for restore/migration)
   */
  importClients(clientData: Record<string, OAuthClientInformationFull>, replace: boolean = false): void {
    if (replace) {
      this.clients.clear();
    }
    
    Object.entries(clientData).forEach(([clientId, client]) => {
      this.clients.set(clientId, client);
      if (this.persistentStore) {
        try {
          this.persistentStore.saveClient(clientId, client);
        } catch (error) {
          logger.error('Failed to persist imported client:', error);
        }
      }
    });
    
    logger.info('Imported clients', {
      imported: Object.keys(clientData).length,
      total: this.clients.size,
      replace,
      persisted: !!this.persistentStore
    });
  }
  
}