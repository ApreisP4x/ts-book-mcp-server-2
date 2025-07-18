#!/usr/bin/env ts-node

/**
 * CLI utility for managing OAuth client data
 * Usage: ts-node src/utils/client-data-cli.ts [command] [options]
 */

import * as fs from 'fs';
import { PersistentClientStore } from '../auth/persistent-client-store';

// Set up environment for CLI usage
process.env['DISABLE_LOGGING_COLORS'] = 'false';

const commands = {
  export: exportData,
  import: importData,
  stats: showStats,
  backup: createBackup,
  list: listClients,
  help: showHelp
};

function showHelp() {
  console.log(`
OAuth Client Data Management CLI

Usage: ts-node src/utils/client-data-cli.ts [command] [options]

Commands:
  export <file>     Export all client data to a JSON file
  import <file>     Import client data from a JSON file
  stats             Show client store statistics
  backup            Create a manual backup of client data
  list              List all registered clients
  help              Show this help message

Options:
  --replace         Replace existing data when importing (default: merge)
  --path <path>     Custom client store path (default: ./data/clients)

Examples:
  ts-node src/utils/client-data-cli.ts export clients-backup.json
  ts-node src/utils/client-data-cli.ts import clients-backup.json --replace
  ts-node src/utils/client-data-cli.ts stats --path /data/clients
`);
}

async function exportData(args: string[]) {
  const filename = args[0];
  if (!filename) {
    console.error('Error: Please specify an export filename');
    process.exit(1);
  }

  try {
    const store = new PersistentClientStore(getStorePath(args));
    const data = store.exportData();
    
    fs.writeFileSync(filename, JSON.stringify(data, null, 2));
    console.log(`✅ Exported ${data.metadata.totalClients} clients to ${filename}`);
  } catch (error) {
    console.error('❌ Export failed:', error);
    process.exit(1);
  }
}

async function importData(args: string[]) {
  const filename = args[0];
  if (!filename) {
    console.error('Error: Please specify an import filename');
    process.exit(1);
  }

  if (!fs.existsSync(filename)) {
    console.error(`Error: File not found: ${filename}`);
    process.exit(1);
  }

  try {
    const store = new PersistentClientStore(getStorePath(args));
    const fileContent = fs.readFileSync(filename, 'utf8');
    const data = JSON.parse(fileContent);
    
    const replace = args.includes('--replace');
    store.importData(data, replace);
    
    const stats = store.getStats();
    console.log(`✅ Import completed. Total clients: ${stats.totalClients}`);
    console.log(`   Mode: ${replace ? 'Replace' : 'Merge'}`);
  } catch (error) {
    console.error('❌ Import failed:', error);
    process.exit(1);
  }
}

async function showStats(args: string[]) {
  try {
    const store = new PersistentClientStore(getStorePath(args));
    const stats = store.getStats();
    
    console.log('\n📊 Client Store Statistics:');
    console.log(`   Total Clients: ${stats.totalClients}`);
    console.log(`   Last Updated: ${stats.lastUpdated}`);
    console.log(`   Storage Size: ${formatBytes(stats.storageSize)}`);
    console.log(`   Backup Count: ${stats.backupCount}`);
    console.log(`   Store Path: ${getStorePath(args)}`);
  } catch (error) {
    console.error('❌ Failed to get stats:', error);
    process.exit(1);
  }
}

async function createBackup(args: string[]) {
  try {
    const store = new PersistentClientStore(getStorePath(args));
    const stats = store.getStats();
    
    // Force a save and create backup
    store.flush();
    
    console.log(`✅ Backup created for ${stats.totalClients} clients`);
    console.log(`   Backup location: ${getStorePath(args)}/backups/`);
  } catch (error) {
    console.error('❌ Backup failed:', error);
    process.exit(1);
  }
}

async function listClients(args: string[]) {
  try {
    const store = new PersistentClientStore(getStorePath(args));
    const clients = store.getAllClients();
    
    console.log(`\n📋 Registered Clients (${clients.size} total):\n`);
    
    clients.forEach((client, clientId) => {
      console.log(`Client ID: ${clientId}`);
      console.log(`  Name: ${client.client_name || 'N/A'}`);
      console.log(`  Grant Types: ${(client.grant_types || []).join(', ')}`);
      console.log(`  Redirect URIs: ${(client.redirect_uris || []).join(', ')}`);
      console.log(`  Created: ${new Date(client.client_id_issued_at! * 1000).toISOString()}`);
      console.log('');
    });
  } catch (error) {
    console.error('❌ Failed to list clients:', error);
    process.exit(1);
  }
}

function getStorePath(args: string[]): string {
  const pathIndex = args.indexOf('--path');
  if (pathIndex !== -1 && pathIndex + 1 < args.length) {
    const nextArg = args[pathIndex + 1];
    if (nextArg) {
      return nextArg;
    }
  }
  return process.env['CLIENT_STORE_PATH'] || './data/clients';
}

function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 Bytes';
  const k = 1024;
  const sizes = ['Bytes', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

// Main execution
const command = process.argv[2];
const args = process.argv.slice(3);

if (!command || !commands[command as keyof typeof commands]) {
  showHelp();
  process.exit(command ? 1 : 0);
}

commands[command as keyof typeof commands](args);