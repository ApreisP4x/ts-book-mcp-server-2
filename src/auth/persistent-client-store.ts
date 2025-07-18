import * as fs from 'fs';
import * as path from 'path';
import { OAuthClientInformationFull } from '@modelcontextprotocol/sdk/shared/auth.js';
import { createLogger } from '../utils/logger';

const logger = createLogger('PersistentClientStore');

interface ClientStoreData {
  version: string;
  clients: Record<string, OAuthClientInformationFull>;
  metadata: {
    lastUpdated: string;
    totalClients: number;
  };
}

export class PersistentClientStore {
  private storePath: string;
  private clientsFile: string;
  private backupDir: string;
  private data: ClientStoreData;
  private saveDebounceTimer: NodeJS.Timeout | null = null;
  private readonly SAVE_DEBOUNCE_MS = 1000; // Debounce saves by 1 second
  private readonly MAX_BACKUPS = 10;
  private readonly BACKUP_INTERVAL_MS = 3600000; // 1 hour

  constructor(basePath: string = process.env['CLIENT_STORE_PATH'] || './data/clients') {
    this.storePath = basePath;
    this.clientsFile = path.join(this.storePath, 'clients.json');
    this.backupDir = path.join(this.storePath, 'backups');
    
    // Initialize with empty data
    this.data = {
      version: '1.0',
      clients: {},
      metadata: {
        lastUpdated: new Date().toISOString(),
        totalClients: 0
      }
    };

    this.initialize();
  }

  /**
   * Initialize the persistent store
   */
  private initialize(): void {
    try {
      // Create directories if they don't exist
      this.ensureDirectories();
      
      // Load existing data if available
      this.loadData();
      
      // Start periodic backup
      this.startPeriodicBackup();
      
      logger.info('Persistent client store initialized', {
        storePath: this.storePath,
        totalClients: this.data.metadata.totalClients
      });
    } catch (error) {
      logger.error('Failed to initialize persistent store:', error);
      throw new Error('Failed to initialize persistent client store');
    }
  }

  /**
   * Ensure required directories exist
   */
  private ensureDirectories(): void {
    if (!fs.existsSync(this.storePath)) {
      fs.mkdirSync(this.storePath, { recursive: true });
      logger.info('Created store directory:', this.storePath);
    }
    
    if (!fs.existsSync(this.backupDir)) {
      fs.mkdirSync(this.backupDir, { recursive: true });
      logger.info('Created backup directory:', this.backupDir);
    }
  }

  /**
   * Load data from disk
   */
  private loadData(): void {
    if (!fs.existsSync(this.clientsFile)) {
      logger.info('No existing client data found, creating initial clients');
      
      // Create initial clients directly in code
      this.createInitialClients();
      this.saveData(); // Persist the initial data
      return;
    }

    try {
      const fileContent = fs.readFileSync(this.clientsFile, 'utf8');
      const loadedData = JSON.parse(fileContent) as ClientStoreData;
      
      // Validate loaded data
      if (this.validateData(loadedData)) {
        this.data = loadedData;
        logger.info('Loaded client data from disk', {
          totalClients: this.data.metadata.totalClients,
          lastUpdated: this.data.metadata.lastUpdated
        });
      } else {
        logger.warn('Invalid data format, creating backup and starting fresh');
        this.createBackup('corrupted');
        this.saveData();
      }
    } catch (error) {
      logger.error('Failed to load client data:', error);
      // Create backup of corrupted file
      if (fs.existsSync(this.clientsFile)) {
        this.createBackup('error');
      }
      this.saveData(); // Start fresh
    }
  }

  /**
   * Create initial OAuth clients on first startup
   */
  private createInitialClients(): void {
    const initialClients = {
      'b417c0cf-3784-4830-b88f-b7a06d3b6cd1': {
        client_id: 'b417c0cf-3784-4830-b88f-b7a06d3b6cd1',
        client_secret: 'original-secret-1',
        client_name: 'claudeai',
        grant_types: ['authorization_code', 'refresh_token'],
        response_types: ['code'],
        scope: 'openid profile email mcp:access mcp:tools',
        redirect_uris: ['https://claude.ai/api/mcp/auth_callback'],
        client_id_issued_at: 1752659050,
        client_secret_expires_at: 0,
        token_endpoint_auth_method: 'client_secret_post'
      },
      '94e4d77f-bc13-45dc-902b-31c5e2101def': {
        client_id: '94e4d77f-bc13-45dc-902b-31c5e2101def',
        client_secret: 'original-secret-2',
        client_name: 'claudeai',
        grant_types: ['authorization_code', 'refresh_token'],
        response_types: ['code'],
        scope: 'openid profile email mcp:access mcp:tools',
        redirect_uris: ['https://claude.ai/api/mcp/auth_callback'],
        client_id_issued_at: 1752666454,
        client_secret_expires_at: 0,
        token_endpoint_auth_method: 'client_secret_post'
      }
    };

    this.data.clients = initialClients;
    this.data.metadata.totalClients = Object.keys(initialClients).length;
    
    logger.info('Created initial OAuth clients', {
      totalClients: this.data.metadata.totalClients,
      clientIds: Object.keys(initialClients)
    });
  }

  /**
   * Validate loaded data structure
   */
  private validateData(data: any): data is ClientStoreData {
    return (
      data &&
      typeof data === 'object' &&
      data.version === '1.0' &&
      typeof data.clients === 'object' &&
      typeof data.metadata === 'object' &&
      typeof data.metadata.lastUpdated === 'string' &&
      typeof data.metadata.totalClients === 'number'
    );
  }

  /**
   * Save data to disk with debouncing
   */
  private saveData(): void {
    // Clear existing timer
    if (this.saveDebounceTimer) {
      clearTimeout(this.saveDebounceTimer);
    }

    // Set new timer
    this.saveDebounceTimer = setTimeout(() => {
      this.saveDataImmediate();
    }, this.SAVE_DEBOUNCE_MS);
  }

  /**
   * Save data immediately (bypasses debouncing)
   */
  private saveDataImmediate(): void {
    try {
      // Update metadata
      this.data.metadata.lastUpdated = new Date().toISOString();
      this.data.metadata.totalClients = Object.keys(this.data.clients).length;

      // Write to temporary file first
      const tempFile = `${this.clientsFile}.tmp`;
      fs.writeFileSync(tempFile, JSON.stringify(this.data, null, 2), 'utf8');
      
      // Atomic rename
      fs.renameSync(tempFile, this.clientsFile);
      
      logger.debug('Saved client data to disk', {
        totalClients: this.data.metadata.totalClients
      });
    } catch (error) {
      logger.error('Failed to save client data:', error);
      throw new Error('Failed to persist client data');
    }
  }

  /**
   * Create a backup of current data
   */
  private createBackup(suffix: string = 'auto'): void {
    try {
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
      const backupFile = path.join(this.backupDir, `clients-${timestamp}-${suffix}.json`);
      
      if (fs.existsSync(this.clientsFile)) {
        fs.copyFileSync(this.clientsFile, backupFile);
        logger.info('Created backup:', backupFile);
        
        // Clean old backups
        this.cleanOldBackups();
      }
    } catch (error) {
      logger.error('Failed to create backup:', error);
      // Don't throw - backups are non-critical
    }
  }

  /**
   * Clean old backup files
   */
  private cleanOldBackups(): void {
    try {
      const backups = fs.readdirSync(this.backupDir)
        .filter(file => file.startsWith('clients-') && file.endsWith('.json'))
        .map(file => ({
          name: file,
          path: path.join(this.backupDir, file),
          time: fs.statSync(path.join(this.backupDir, file)).mtime.getTime()
        }))
        .sort((a, b) => b.time - a.time); // Newest first

      // Keep only MAX_BACKUPS
      if (backups.length > this.MAX_BACKUPS) {
        const toDelete = backups.slice(this.MAX_BACKUPS);
        toDelete.forEach(backup => {
          fs.unlinkSync(backup.path);
          logger.debug('Deleted old backup:', backup.name);
        });
      }
    } catch (error) {
      logger.error('Failed to clean old backups:', error);
    }
  }

  /**
   * Start periodic backup process
   */
  private startPeriodicBackup(): void {
    setInterval(() => {
      this.createBackup('periodic');
    }, this.BACKUP_INTERVAL_MS);
  }

  /**
   * Get all clients
   */
  getAllClients(): Map<string, OAuthClientInformationFull> {
    return new Map(Object.entries(this.data.clients));
  }

  /**
   * Get a client by ID
   */
  getClient(clientId: string): OAuthClientInformationFull | undefined {
    return this.data.clients[clientId];
  }

  /**
   * Save a client
   */
  saveClient(clientId: string, client: OAuthClientInformationFull): void {
    this.data.clients[clientId] = client;
    this.saveData();
    
    logger.info('Persisted client registration', {
      clientId,
      clientName: client.client_name
    });
  }

  /**
   * Delete a client
   */
  deleteClient(clientId: string): boolean {
    if (this.data.clients[clientId]) {
      delete this.data.clients[clientId];
      this.saveData();
      logger.info('Deleted client from persistent store', { clientId });
      return true;
    }
    return false;
  }

  /**
   * Update a client
   */
  updateClient(clientId: string, client: OAuthClientInformationFull): boolean {
    if (this.data.clients[clientId]) {
      this.data.clients[clientId] = client;
      this.saveData();
      logger.info('Updated client in persistent store', { clientId });
      return true;
    }
    return false;
  }

  /**
   * Export all client data
   */
  exportData(): ClientStoreData {
    return JSON.parse(JSON.stringify(this.data)); // Deep copy
  }

  /**
   * Import client data (merge with existing)
   */
  importData(importData: ClientStoreData, replace: boolean = false): void {
    if (!this.validateData(importData)) {
      throw new Error('Invalid import data format');
    }

    // Create backup before import
    this.createBackup('pre-import');

    if (replace) {
      this.data = importData;
    } else {
      // Merge clients
      Object.assign(this.data.clients, importData.clients);
    }

    this.saveDataImmediate();
    
    logger.info('Imported client data', {
      imported: Object.keys(importData.clients).length,
      total: Object.keys(this.data.clients).length,
      replace
    });
  }

  /**
   * Get store statistics
   */
  getStats(): {
    totalClients: number;
    lastUpdated: string;
    storageSize: number;
    backupCount: number;
  } {
    let storageSize = 0;
    let backupCount = 0;

    try {
      if (fs.existsSync(this.clientsFile)) {
        storageSize = fs.statSync(this.clientsFile).size;
      }
      
      if (fs.existsSync(this.backupDir)) {
        backupCount = fs.readdirSync(this.backupDir)
          .filter(file => file.startsWith('clients-') && file.endsWith('.json'))
          .length;
      }
    } catch (error) {
      logger.error('Failed to get storage stats:', error);
    }

    return {
      totalClients: Object.keys(this.data.clients).length,
      lastUpdated: this.data.metadata.lastUpdated,
      storageSize,
      backupCount
    };
  }

  /**
   * Force save any pending changes
   */
  flush(): void {
    if (this.saveDebounceTimer) {
      clearTimeout(this.saveDebounceTimer);
      this.saveDataImmediate();
    }
  }
}