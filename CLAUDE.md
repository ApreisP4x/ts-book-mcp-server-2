# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Essential Commands

### Development
- `npm run dev` - Start development server with stdio transport
- `npm run dev:http` - Start HTTP development server on port 3000
- `npm run dev:production` - Start production development server
- `npm run watch` - Watch mode for continuous TypeScript compilation

### Build & Production
- `npm run build` - Compile TypeScript to JavaScript in dist/
- `npm start` - Start production server (stdio transport)
- `npm run start:http` - Start HTTP production server
- `npm run start:production` - Start production server with security features

### Code Quality
- `npm run lint` - Lint TypeScript files in src/ directory
- `npm run lint:fix` - Auto-fix linting issues
- `npm test` - Run Jest tests

## Architecture Overview

This is a **Model Context Protocol (MCP) server** that dynamically generates tools from book knowledge configurations. The server implements a dual-transport architecture supporting both stdio and HTTP protocols.

### Core Architecture Components

**Dynamic Tool System**: The server reads YAML book configurations and automatically generates MCP tools for each workflow defined in the configuration. Each workflow becomes a callable tool with snake_case naming.

**Transport Layer**: 
- `src/server.ts` - Main MCP server with stdio transport
- `src/http-server.ts` - HTTP wrapper for web integration  
- `src/production-server.ts` - Production HTTP server with security middleware

**Configuration-Driven Design**: All functionality is driven by YAML files in `books/` directory. The server loads a primary configuration (default: `books/structure.yaml`) and creates tools based on the workflows defined within.

### Key Type System

**BookKnowledgeConfig** (`src/types/index.ts`): Main configuration interface with Zod validation
- `book`: Metadata (title, author, domain, description, version)
- `workflows`: Array of executable methodologies with prompts
- `tools`: Configuration for optional tools (sequential_thinking, think_as)
- `custom_instructions`: Additional book-specific guidance

**YAML Operations**: Structured update system with operations: set, delete, push, merge

### Tool Categories

1. **Core Book Tools**: `get_book_info`, `list_workflows`
2. **Dynamic Workflow Tools**: Auto-generated from YAML workflows 
3. **YAML Management**: `read_yaml_config`, `update_yaml_config`, `validate_yaml_structure`, `backup_yaml_config`, `list_yaml_backups`
4. **Thinking Tools**: `sequential_thinking`, `think_as` (when enabled)

### Configuration Management

**Primary Config**: Environment variable `CONFIG_PATH` (default: `./books/structure.yaml`)

**Validation**: All configurations validated against Zod schemas with runtime type checking

**Backup System**: Automatic timestamped backups for all YAML updates with `create_backup` flag

### Server Modes

**Development**: Detailed logging, colored output, auto-restart capabilities
**Production**: Security middleware (helmet, rate limiting, CORS), health checks, optimized logging

The server automatically detects enabled tools from the YAML configuration and registers only those tools, ensuring a clean and focused tool interface for each book configuration.