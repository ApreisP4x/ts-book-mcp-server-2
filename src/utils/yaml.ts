import * as yaml from 'js-yaml';
import * as fs from 'fs';
import * as path from 'path';
import { BookKnowledgeConfig, BookKnowledgeConfigSchema, YamlUpdateOperation } from '../types';
import { createLogger } from './logger';

const logger = createLogger('YamlUtils');

/**
 * YAML utility class for reading, writing, and editing YAML files
 */
export class YamlUtils {
  /**
   * Read and parse a YAML file
   */
  static async readYamlFile<T = any>(filePath: string): Promise<T> {
    try {
      logger.debug(`Reading YAML file: ${filePath}`);
      const fileContent = await fs.promises.readFile(filePath, 'utf8');
      const data = yaml.load(fileContent) as T;
      logger.debug(`Successfully parsed YAML file: ${filePath}`);
      return data;
    } catch (error) {
      logger.error(`Failed to read YAML file ${filePath}:`, error);
      throw new Error(`Failed to read YAML file: ${error}`);
    }
  }

  /**
   * Write data to a YAML file
   */
  static async writeYamlFile(filePath: string, data: any, options?: yaml.DumpOptions): Promise<void> {
    try {
      logger.debug(`Writing YAML file: ${filePath}`);
      
      // Create directory if it doesn't exist
      const directory = path.dirname(filePath);
      await fs.promises.mkdir(directory, { recursive: true });
      
      const yamlContent = yaml.dump(data, {
        indent: 2,
        lineWidth: 120,
        noRefs: true,
        sortKeys: false,
        ...options
      });
      
      await fs.promises.writeFile(filePath, yamlContent, 'utf8');
      logger.debug(`Successfully wrote YAML file: ${filePath}`);
    } catch (error) {
      logger.error(`Failed to write YAML file ${filePath}:`, error);
      throw new Error(`Failed to write YAML file: ${error}`);
    }
  }

  /**
   * Load and validate a book configuration
   */
  static async loadBookConfig(filePath: string): Promise<BookKnowledgeConfig> {
    try {
      logger.info(`Loading book configuration from: ${filePath}`);
      const data = await this.readYamlFile(filePath);
      const config = BookKnowledgeConfigSchema.parse(data);
      logger.info(`Successfully loaded book configuration: ${config.book.title}`);
      return config;
    } catch (error) {
      logger.error(`Failed to load book configuration from ${filePath}:`, error);
      throw new Error(`Failed to load book configuration: ${error}`);
    }
  }

  /**
   * Save a book configuration
   */
  static async saveBookConfig(filePath: string, config: BookKnowledgeConfig): Promise<void> {
    try {
      logger.info(`Saving book configuration to: ${filePath}`);
      
      // Validate the configuration before saving
      const validatedConfig = BookKnowledgeConfigSchema.parse(config);
      
      await this.writeYamlFile(filePath, validatedConfig);
      logger.info(`Successfully saved book configuration: ${validatedConfig.book.title}`);
    } catch (error) {
      logger.error(`Failed to save book configuration to ${filePath}:`, error);
      throw new Error(`Failed to save book configuration: ${error}`);
    }
  }

  /**
   * Create a backup of a YAML file
   */
  static async createBackup(filePath: string): Promise<string> {
    try {
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
      const backupPath = `${filePath}.backup.${timestamp}`;
      
      logger.debug(`Creating backup: ${filePath} -> ${backupPath}`);
      await fs.promises.copyFile(filePath, backupPath);
      logger.debug(`Successfully created backup: ${backupPath}`);
      
      return backupPath;
    } catch (error) {
      logger.error(`Failed to create backup of ${filePath}:`, error);
      throw new Error(`Failed to create backup: ${error}`);
    }
  }

  /**
   * Apply updates to a YAML configuration
   */
  static async updateYamlConfig(
    filePath: string,
    updates: YamlUpdateOperation[],
    createBackup = true
  ): Promise<BookKnowledgeConfig> {
    try {
      logger.info(`Updating YAML configuration: ${filePath}`);
      
      // Create backup if requested
      if (createBackup) {
        await this.createBackup(filePath);
      }
      
      // Load current configuration
      const currentConfig = await this.loadBookConfig(filePath);
      let updatedConfig = { ...currentConfig };
      
      // Apply updates
      for (const update of updates) {
        updatedConfig = this.applyUpdate(updatedConfig, update);
      }
      
      // Save updated configuration
      await this.saveBookConfig(filePath, updatedConfig);
      
      logger.info(`Successfully updated YAML configuration: ${filePath}`);
      return updatedConfig;
    } catch (error) {
      logger.error(`Failed to update YAML configuration ${filePath}:`, error);
      throw new Error(`Failed to update YAML configuration: ${error}`);
    }
  }

  /**
   * Apply a single update operation
   */
  private static applyUpdate(config: BookKnowledgeConfig, update: YamlUpdateOperation): BookKnowledgeConfig {
    const { path: updatePath, operation, value } = update;
    const pathParts = updatePath.split('.');
    
    logger.debug(`Applying update: ${operation} at path ${updatePath}`);
    
    // Deep clone to avoid mutation
    const result = JSON.parse(JSON.stringify(config));
    
    switch (operation) {
      case 'set':
        this.setValueAtPath(result, pathParts, value);
        break;
      case 'delete':
        this.deleteValueAtPath(result, pathParts);
        break;
      case 'push':
        this.pushValueAtPath(result, pathParts, value);
        break;
      case 'merge':
        this.mergeValueAtPath(result, pathParts, value);
        break;
      default:
        throw new Error(`Unknown update operation: ${operation}`);
    }
    
    return result;
  }

  /**
   * Set a value at a specific path
   */
  private static setValueAtPath(obj: any, pathParts: string[], value: any): void {
    const lastKey = pathParts[pathParts.length - 1];
    const target = this.getTargetObject(obj, pathParts.slice(0, -1));
    
    if (target && lastKey) {
      target[lastKey] = value;
    }
  }

  /**
   * Delete a value at a specific path
   */
  private static deleteValueAtPath(obj: any, pathParts: string[]): void {
    const lastKey = pathParts[pathParts.length - 1];
    const target = this.getTargetObject(obj, pathParts.slice(0, -1));
    
    if (target && lastKey && target.hasOwnProperty(lastKey)) {
      delete target[lastKey];
    }
  }

  /**
   * Push a value to an array at a specific path
   */
  private static pushValueAtPath(obj: any, pathParts: string[], value: any): void {
    const target = this.getTargetObject(obj, pathParts);
    
    if (Array.isArray(target)) {
      target.push(value);
    } else {
      throw new Error(`Cannot push to non-array at path: ${pathParts.join('.')}`);
    }
  }

  /**
   * Merge a value (object) at a specific path
   */
  private static mergeValueAtPath(obj: any, pathParts: string[], value: any): void {
    const target = this.getTargetObject(obj, pathParts);
    
    if (typeof target === 'object' && target !== null && !Array.isArray(target)) {
      Object.assign(target, value);
    } else {
      throw new Error(`Cannot merge to non-object at path: ${pathParts.join('.')}`);
    }
  }

  /**
   * Get the target object at a specific path
   */
  private static getTargetObject(obj: any, pathParts: string[]): any {
    let current = obj;
    
    for (const part of pathParts) {
      if (current && typeof current === 'object' && current.hasOwnProperty(part)) {
        current = current[part];
      } else {
        // Create intermediate objects if they don't exist
        if (!current[part]) {
          current[part] = {};
        }
        current = current[part];
      }
    }
    
    return current;
  }

  /**
   * Validate YAML file exists
   */
  static async validateFileExists(filePath: string): Promise<boolean> {
    try {
      await fs.promises.access(filePath, fs.constants.F_OK);
      return true;
    } catch {
      return false;
    }
  }
}