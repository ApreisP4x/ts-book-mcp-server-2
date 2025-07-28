import * as fs from 'fs';
import * as path from 'path';
import { OAuthClientInformationFull } from '@modelcontextprotocol/sdk/shared/auth.js';
import { createLogger } from '../utils/logger';
import { StoredRefreshToken } from './auth0-provider';

const logger = createLogger('PersistentClientStore');

interface ClientStoreData {
  version: string;
  clients: Record<string, OAuthClientInformationFull>;
  metadata: {
    lastUpdated: string;
    totalClients: number;
  };
}

interface RefreshTokenStoreData {
  version: string;
  refreshTokens: Record<string, StoredRefreshToken>;
  metadata: {
    lastUpdated: string;
    totalTokens: number;
  };
}

export class PersistentClientStore {
  private storePath: string;
  private clientsFile: string;
  private refreshTokensFile: string;
  private backupDir: string;
  private data: ClientStoreData;
  private refreshTokenData: RefreshTokenStoreData;
  private saveDebounceTimer: NodeJS.Timeout | null = null;
  private refreshTokenSaveDebounceTimer: NodeJS.Timeout | null = null;
  private readonly SAVE_DEBOUNCE_MS = 1000; // Debounce saves by 1 second
  private readonly MAX_BACKUPS = 10;
  private readonly BACKUP_INTERVAL_MS = 3600000; // 1 hour

  constructor(basePath: string = process.env['CLIENT_STORE_PATH'] || './data/clients') {
    this.storePath = basePath;
    this.clientsFile = path.join(this.storePath, 'clients.json');
    this.refreshTokensFile = path.join(this.storePath, 'refresh_tokens.json');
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

    this.refreshTokenData = {
      version: '1.0',
      refreshTokens: {},
      metadata: {
        lastUpdated: new Date().toISOString(),
        totalTokens: 0
      }
    };

    this.initialize();
  }

  /**
   * Initialize the persistent store
   */
  private initialize(): void {
    try {
      logger.info('🚀 Starting persistent store initialization', {
        storePath: this.storePath,
        clientsFile: this.clientsFile,
        backupDir: this.backupDir,
        processWorkingDir: process.cwd(),
        environment: process.env['NODE_ENV']
      });

      // Create directories if they don't exist
      this.ensureDirectories();
      
      // Load existing data if available
      this.loadData();
      this.loadRefreshTokenData();
      
      // Start periodic backup
      this.startPeriodicBackup();
      
      logger.info('✅ Persistent client store initialized successfully', {
        storePath: this.storePath,
        totalClients: this.data.metadata.totalClients,
        totalRefreshTokens: this.refreshTokenData.metadata.totalTokens,
        clientsFileExists: fs.existsSync(this.clientsFile),
        refreshTokensFileExists: fs.existsSync(this.refreshTokensFile),
        clientsFileSize: fs.existsSync(this.clientsFile) ? fs.statSync(this.clientsFile).size : 0
      });
    } catch (error) {
      logger.error('❌ CRITICAL: Failed to initialize persistent store', {
        error: error instanceof Error ? error.message : String(error),
        stack: error instanceof Error ? error.stack : undefined,
        storePath: this.storePath,
        clientsFile: this.clientsFile,
        workingDirectory: process.cwd(),
        processUid: process.getuid?.(),
        processGid: process.getgid?.()
      });
      throw new Error(`Failed to initialize persistent client store: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Ensure required directories exist
   */
  private ensureDirectories(): void {
    try {
      logger.info('📁 Checking/creating directories', {
        storePath: this.storePath,
        backupDir: this.backupDir,
        storePathExists: fs.existsSync(this.storePath),
        backupDirExists: fs.existsSync(this.backupDir)
      });

      if (!fs.existsSync(this.storePath)) {
        logger.info('📁 Creating store directory', { path: this.storePath });
        fs.mkdirSync(this.storePath, { recursive: true });
        
        // Verify creation and permissions
        const stats = fs.statSync(this.storePath);
        logger.info('✅ Store directory created successfully', {
          path: this.storePath,
          isDirectory: stats.isDirectory(),
          mode: stats.mode.toString(8),
          uid: stats.uid,
          gid: stats.gid
        });
      } else {
        const stats = fs.statSync(this.storePath);
        logger.info('📁 Store directory exists', {
          path: this.storePath,
          isDirectory: stats.isDirectory(),
          mode: stats.mode.toString(8),
          uid: stats.uid,
          gid: stats.gid
        });
      }
      
      if (!fs.existsSync(this.backupDir)) {
        logger.info('📁 Creating backup directory', { path: this.backupDir });
        fs.mkdirSync(this.backupDir, { recursive: true });
        
        const stats = fs.statSync(this.backupDir);
        logger.info('✅ Backup directory created successfully', {
          path: this.backupDir,
          isDirectory: stats.isDirectory(),
          mode: stats.mode.toString(8)
        });
      }

      // Test write permissions
      this.testDirectoryPermissions();

    } catch (error) {
      logger.error('❌ CRITICAL: Failed to create directories', {
        error: error instanceof Error ? error.message : String(error),
        stack: error instanceof Error ? error.stack : undefined,
        storePath: this.storePath,
        backupDir: this.backupDir,
        processUid: process.getuid?.(),
        processGid: process.getgid?.()
      });
      throw error;
    }
  }

  /**
   * Test directory write permissions
   */
  private testDirectoryPermissions(): void {
    try {
      const testFile = path.join(this.storePath, '.write-test');
      logger.info('🔒 Testing directory write permissions', { testFile });
      
      fs.writeFileSync(testFile, 'test');
      fs.unlinkSync(testFile);
      
      logger.info('✅ Directory write permissions confirmed', { storePath: this.storePath });
    } catch (error) {
      logger.error('❌ CRITICAL: Directory not writable', {
        error: error instanceof Error ? error.message : String(error),
        storePath: this.storePath,
        testFile: path.join(this.storePath, '.write-test')
      });
      throw new Error(`Store directory is not writable: ${this.storePath}`);
    }
  }

  /**
   * Load data from disk
   */
  private loadData(): void {
    try {
      logger.info('📂 Loading client data from volume', {
        clientsFile: this.clientsFile,
        fileExists: fs.existsSync(this.clientsFile),
        storePath: this.storePath,
        storePathExists: fs.existsSync(this.storePath)
      });

      if (!fs.existsSync(this.clientsFile)) {
        logger.info('📄 No existing client data found, creating initial empty store', {
          clientsFile: this.clientsFile,
          storePath: this.storePath,
          storePathExists: fs.existsSync(this.storePath),
          willCreateInitialFile: true
        });
        
        // Start with empty store - no pre-populated clients
        this.saveData(); // Create initial empty file
        
        logger.info('✅ Initial empty store file created', {
          clientsFile: this.clientsFile,
          newFileExists: fs.existsSync(this.clientsFile),
          newFileSize: fs.existsSync(this.clientsFile) ? fs.statSync(this.clientsFile).size : 0
        });
        return;
      }

      const stats = fs.statSync(this.clientsFile);
      logger.info('📊 Client data file found', {
        clientsFile: this.clientsFile,
        fileSize: stats.size,
        lastModified: stats.mtime.toISOString(),
        isFile: stats.isFile(),
        permissions: stats.mode.toString(8)
      });

      const fileContent = fs.readFileSync(this.clientsFile, 'utf8');
      logger.info('📖 Successfully read client data file', {
        contentLength: fileContent.length,
        firstChars: fileContent.substring(0, 100)
      });

      const loadedData = JSON.parse(fileContent) as ClientStoreData;
      logger.info('✅ Successfully parsed JSON data', {
        version: loadedData.version,
        clientCount: Object.keys(loadedData.clients || {}).length,
        lastUpdated: loadedData.metadata?.lastUpdated,
        hasMetadata: !!loadedData.metadata
      });
      
      // Validate loaded data
      if (this.validateData(loadedData)) {
        this.data = loadedData;
        logger.info('✅ Client data loaded and validated successfully', {
          totalClients: this.data.metadata.totalClients,
          lastUpdated: this.data.metadata.lastUpdated,
          clientIds: Object.keys(this.data.clients),
          dataStructureValid: true
        });
      } else {
        logger.error('❌ CRITICAL: Invalid data format detected', {
          loadedData: JSON.stringify(loadedData, null, 2),
          clientsFile: this.clientsFile,
          action: 'creating_backup_and_starting_fresh'
        });
        
        this.createBackup('corrupted');
        this.saveData();
        
        logger.warn('⚠️ Started fresh after corrupted data, backup created');
      }
    } catch (error) {
      logger.error('❌ CRITICAL: Failed to load client data from volume', {
        error: error instanceof Error ? error.message : String(error),
        stack: error instanceof Error ? error.stack : undefined,
        clientsFile: this.clientsFile,
        fileExists: fs.existsSync(this.clientsFile),
        fileSize: fs.existsSync(this.clientsFile) ? fs.statSync(this.clientsFile).size : 0,
        storePath: this.storePath,
        storePathExists: fs.existsSync(this.storePath),
        errorType: error instanceof Error ? error.constructor.name : typeof error
      });
      
      // Create backup of corrupted file if it exists
      if (fs.existsSync(this.clientsFile)) {
        try {
          this.createBackup('error');
          logger.info('📦 Created backup of corrupted file before starting fresh');
        } catch (backupError) {
          logger.error('❌ Failed to create backup of corrupted file', {
            backupError: backupError instanceof Error ? backupError.message : String(backupError)
          });
        }
      }
      
      // Start fresh with empty data
      this.saveData();
      
      logger.warn('⚠️ Started fresh after load error, attempting to save empty data');
    }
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
      logger.info('💾 Starting immediate save to volume', {
        storePath: this.storePath,
        clientsFile: this.clientsFile,
        currentClientCount: Object.keys(this.data.clients).length,
        dataStructure: {
          version: this.data.version,
          clientIds: Object.keys(this.data.clients)
        }
      });

      // Update metadata
      this.data.metadata.lastUpdated = new Date().toISOString();
      this.data.metadata.totalClients = Object.keys(this.data.clients).length;

      logger.info('📝 Metadata updated for save', {
        lastUpdated: this.data.metadata.lastUpdated,
        totalClients: this.data.metadata.totalClients
      });

      // Write to temporary file first (atomic operation)
      const tempFile = `${this.clientsFile}.tmp`;
      logger.info('✍️ Writing to temporary file', {
        tempFile,
        originalFile: this.clientsFile,
        jsonDataLength: JSON.stringify(this.data).length
      });

      const jsonContent = JSON.stringify(this.data, null, 2);
      fs.writeFileSync(tempFile, jsonContent, 'utf8');
      
      // Verify temporary file was written correctly
      const tempStats = fs.statSync(tempFile);
      logger.info('✅ Temporary file written successfully', {
        tempFile,
        fileSize: tempStats.size,
        isFile: tempStats.isFile(),
        expectedSize: jsonContent.length
      });

      // Verify we can read the temp file back
      const verifyContent = fs.readFileSync(tempFile, 'utf8');
      const verifyData = JSON.parse(verifyContent);
      logger.info('🔍 Temporary file verification successful', {
        tempFile,
        clientCountInFile: Object.keys(verifyData.clients || {}).length,
        dataIntegrity: verifyData.version === this.data.version
      });
      
      // Atomic rename from temp to final file
      logger.info('🔄 Performing atomic rename', {
        from: tempFile,
        to: this.clientsFile
      });
      
      fs.renameSync(tempFile, this.clientsFile);
      
      // Verify final file
      const finalStats = fs.statSync(this.clientsFile);
      logger.info('✅ Client data saved to volume successfully', {
        clientsFile: this.clientsFile,
        totalClients: this.data.metadata.totalClients,
        fileSize: finalStats.size,
        lastUpdated: this.data.metadata.lastUpdated,
        volumePath: this.storePath,
        clientIds: Object.keys(this.data.clients)
      });

      // Final verification - read back and parse the saved file
      try {
        const savedContent = fs.readFileSync(this.clientsFile, 'utf8');
        const savedData = JSON.parse(savedContent);
        logger.info('🎯 Final verification successful', {
          savedClientCount: Object.keys(savedData.clients || {}).length,
          originalClientCount: Object.keys(this.data.clients).length,
          dataIntegrityCheck: savedData.version === this.data.version
        });
      } catch (verifyError) {
        logger.error('❌ CRITICAL: Final verification failed', {
          verifyError: verifyError instanceof Error ? verifyError.message : String(verifyError),
          clientsFile: this.clientsFile
        });
        throw new Error('Save verification failed - file may be corrupted');
      }

    } catch (error) {
      logger.error('❌ CRITICAL: Failed to save client data to volume', {
        error: error instanceof Error ? error.message : String(error),
        stack: error instanceof Error ? error.stack : undefined,
        clientsFile: this.clientsFile,
        tempFile: `${this.clientsFile}.tmp`,
        storePath: this.storePath,
        currentClientCount: Object.keys(this.data.clients).length,
        clientIds: Object.keys(this.data.clients),
        storePathExists: fs.existsSync(this.storePath),
        storePathWritable: (() => {
          try {
            const testFile = `${this.storePath}/.write-test-${Date.now()}`;
            fs.writeFileSync(testFile, 'test');
            fs.unlinkSync(testFile);
            return true;
          } catch {
            return false;
          }
        })(),
        errorType: error instanceof Error ? error.constructor.name : typeof error,
        processUid: process.getuid?.(),
        processGid: process.getgid?.()
      });
      
      // Clean up temp file if it exists
      const tempFile = `${this.clientsFile}.tmp`;
      if (fs.existsSync(tempFile)) {
        try {
          fs.unlinkSync(tempFile);
          logger.info('🧹 Cleaned up temporary file after error');
        } catch (cleanupError) {
          logger.error('❌ Failed to clean up temporary file', {
            tempFile,
            cleanupError: cleanupError instanceof Error ? cleanupError.message : String(cleanupError)
          });
        }
      }
      
      throw new Error(`Failed to persist client data to volume: ${error instanceof Error ? error.message : String(error)}`);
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
    logger.info('Starting client persistence to volume', {
      clientId,
      clientName: client.client_name,
      storePath: this.storePath,
      clientsFile: this.clientsFile,
      currentClientCount: Object.keys(this.data.clients).length
    });
    
    // Add client to in-memory data
    this.data.clients[clientId] = client;
    
    logger.info('Client added to in-memory data, triggering volume save', {
      clientId,
      newClientCount: Object.keys(this.data.clients).length,
      dataStructure: {
        version: this.data.version,
        clientIds: Object.keys(this.data.clients),
        totalClients: Object.keys(this.data.clients).length
      }
    });
    
    // Save to volume (this will throw error if it fails)
    this.saveData();
    
    logger.info('✅ Client successfully persisted to volume', {
      clientId,
      clientName: client.client_name,
      totalClientsInVolume: Object.keys(this.data.clients).length,
      volumeFile: this.clientsFile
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
    if (this.refreshTokenSaveDebounceTimer) {
      clearTimeout(this.refreshTokenSaveDebounceTimer);
      this.saveRefreshTokenDataImmediate();
    }
  }

  // ===== REFRESH TOKEN METHODS =====

  /**
   * Load refresh token data from disk
   */
  private loadRefreshTokenData(): void {
    try {
      logger.info('📂 Loading refresh token data from volume', {
        refreshTokensFile: this.refreshTokensFile,
        fileExists: fs.existsSync(this.refreshTokensFile),
        storePath: this.storePath
      });

      if (!fs.existsSync(this.refreshTokensFile)) {
        logger.info('📄 No existing refresh token data found, creating initial empty store', {
          refreshTokensFile: this.refreshTokensFile,
          action: 'creating_new_file'
        });
        this.saveRefreshTokenData();
        return;
      }

      const fileContent = fs.readFileSync(this.refreshTokensFile, 'utf8');
      const loadedData = JSON.parse(fileContent) as RefreshTokenStoreData;
      
      // Validate loaded data
      if (this.validateRefreshTokenData(loadedData)) {
        this.refreshTokenData = loadedData;
        logger.info('✅ Refresh token data loaded successfully', {
          totalTokens: this.refreshTokenData.metadata.totalTokens,
          lastUpdated: this.refreshTokenData.metadata.lastUpdated
        });
      } else {
        logger.error('❌ Invalid refresh token data format, starting fresh');
        this.saveRefreshTokenData();
      }
    } catch (error) {
      logger.error('❌ Failed to load refresh token data', error);
      this.saveRefreshTokenData();
    }
  }

  /**
   * Validate refresh token data structure
   */
  private validateRefreshTokenData(data: any): data is RefreshTokenStoreData {
    return (
      data &&
      typeof data.version === 'string' &&
      typeof data.refreshTokens === 'object' &&
      data.metadata &&
      typeof data.metadata.lastUpdated === 'string' &&
      typeof data.metadata.totalTokens === 'number'
    );
  }

  /**
   * Save refresh token data with debouncing
   */
  private saveRefreshTokenData(): void {
    if (this.refreshTokenSaveDebounceTimer) {
      clearTimeout(this.refreshTokenSaveDebounceTimer);
    }

    this.refreshTokenSaveDebounceTimer = setTimeout(() => {
      this.saveRefreshTokenDataImmediate();
    }, this.SAVE_DEBOUNCE_MS);
  }

  /**
   * Save refresh token data immediately
   */
  private saveRefreshTokenDataImmediate(): void {
    try {
      // Update metadata
      this.refreshTokenData.metadata.lastUpdated = new Date().toISOString();
      this.refreshTokenData.metadata.totalTokens = Object.keys(this.refreshTokenData.refreshTokens).length;

      const jsonData = JSON.stringify(this.refreshTokenData, null, 2);
      const tempFile = this.refreshTokensFile + '.tmp';

      // Write to temp file first
      fs.writeFileSync(tempFile, jsonData, 'utf8');
      
      // Atomic rename
      fs.renameSync(tempFile, this.refreshTokensFile);

      logger.debug('💾 Refresh token data saved successfully', {
        totalTokens: this.refreshTokenData.metadata.totalTokens,
        fileSize: jsonData.length
      });
    } catch (error) {
      logger.error('❌ Failed to save refresh token data', error);
      throw new Error(`Failed to persist refresh token data: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  // Public methods for refresh token management

  /**
   * Save a refresh token
   */
  saveRefreshToken(token: string, tokenData: StoredRefreshToken): void {
    this.refreshTokenData.refreshTokens[token] = tokenData;
    this.saveRefreshTokenData();
    
    logger.info('💾 Refresh token saved to persistent store', {
      tokenPreview: token.substring(0, 8) + '...',
      clientId: tokenData.clientId,
      expiresAt: new Date(tokenData.expiresAt * 1000).toISOString(),
      rotationCount: tokenData.rotationCount
    });
  }

  /**
   * Get a refresh token
   */
  getRefreshToken(token: string): StoredRefreshToken | undefined {
    return this.refreshTokenData.refreshTokens[token];
  }

  /**
   * Delete a refresh token
   */
  deleteRefreshToken(token: string): boolean {
    if (this.refreshTokenData.refreshTokens[token]) {
      delete this.refreshTokenData.refreshTokens[token];
      this.saveRefreshTokenData();
      logger.info('🗑️ Refresh token deleted from persistent store', {
        tokenPreview: token.substring(0, 8) + '...'
      });
      return true;
    }
    return false;
  }

  /**
   * Get all refresh tokens for a client
   */
  getRefreshTokensForClient(clientId: string): Map<string, StoredRefreshToken> {
    const clientTokens = new Map<string, StoredRefreshToken>();
    for (const [token, data] of Object.entries(this.refreshTokenData.refreshTokens)) {
      if (data.clientId === clientId) {
        clientTokens.set(token, data);
      }
    }
    return clientTokens;
  }

  /**
   * Clean expired refresh tokens
   */
  cleanExpiredRefreshTokens(): number {
    const currentTime = Math.floor(Date.now() / 1000);
    let cleanedCount = 0;

    for (const [token, data] of Object.entries(this.refreshTokenData.refreshTokens)) {
      if (currentTime > data.expiresAt) {
        delete this.refreshTokenData.refreshTokens[token];
        cleanedCount++;
      }
    }

    if (cleanedCount > 0) {
      this.saveRefreshTokenData();
      logger.info('🧹 Cleaned expired refresh tokens', {
        cleanedCount,
        remainingTokens: Object.keys(this.refreshTokenData.refreshTokens).length
      });
    }

    return cleanedCount;
  }
}