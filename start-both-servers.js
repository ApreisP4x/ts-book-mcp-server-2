#!/usr/bin/env node

/**
 * Process manager to run both OAuth and MCP servers in a single Railway service
 */

const { spawn } = require('child_process');
const path = require('path');

// Determine which server to run based on environment variable
const SERVER_TYPE = process.env.SERVER_TYPE || 'both';

function startServer(name, script, port) {
  console.log(`🚀 Starting ${name} on port ${port}...`);
  
  const server = spawn('node', [script], {
    stdio: 'inherit',
    env: {
      ...process.env,
      PORT: port
    }
  });

  server.on('close', (code) => {
    console.log(`❌ ${name} exited with code ${code}`);
    process.exit(code);
  });

  server.on('error', (error) => {
    console.error(`❌ ${name} error:`, error);
    process.exit(1);
  });

  return server;
}

function main() {
  console.log('🔧 MCP OAuth Server Process Manager');
  console.log(`📋 Server type: ${SERVER_TYPE}`);
  
  const processes = [];

  switch (SERVER_TYPE) {
    case 'oauth':
      processes.push(startServer('OAuth Server', 'dist/auth-server.js', process.env.PORT || 3001));
      break;
      
    case 'mcp':
      processes.push(startServer('MCP Server', 'dist/mcp-resource-server.js', process.env.PORT || 3000));
      break;
      
    case 'both':
    default:
      // In Railway, we need to run both on the same port or use port-based routing
      const mainPort = process.env.PORT || 3000;
      
      // Start OAuth server on a different port internally
      process.env.AUTH_SERVER_PORT = '3001';
      processes.push(startServer('OAuth Server', 'dist/auth-server.js', 3001));
      
      // Start MCP server on the main port
      setTimeout(() => {
        processes.push(startServer('MCP Server', 'dist/mcp-resource-server.js', mainPort));
      }, 2000); // Wait 2 seconds for OAuth server to start
      
      break;
  }

  // Graceful shutdown
  process.on('SIGTERM', () => {
    console.log('🛑 Received SIGTERM, shutting down gracefully...');
    processes.forEach(proc => proc.kill('SIGTERM'));
  });

  process.on('SIGINT', () => {
    console.log('🛑 Received SIGINT, shutting down gracefully...');
    processes.forEach(proc => proc.kill('SIGINT'));
  });
}

main();