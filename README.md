# TypeScript Book MCP Server

A powerful TypeScript implementation of a Model Context Protocol (MCP) server that dynamically generates tools from book configurations and provides advanced YAML editing capabilities.

## 🌟 Features

### Core Functionality
- **Dynamic Tool Generation**: Automatically creates MCP tools from YAML book configurations
- **YAML File Management**: Read, update, validate, and backup YAML configurations with structured operations
- **Book Configuration System**: Organize knowledge from books into workflows and methodologies
- **TypeScript Native**: Full TypeScript implementation with strong typing and excellent developer experience

### Advanced Tools
- **Sequential Thinking**: Dynamic problem-solving through structured thought processes
- **Think-As Tool**: Adopt expert perspectives for domain-specific analysis
- **Core Book Tools**: Get book information, list workflows, and execute methodologies

### Enhanced YAML Editing (New Feature)
- **Safe Updates**: Structured update operations with automatic backups
- **Schema Validation**: Validate YAML files against expected book configuration schema
- **Version Control**: Track changes with timestamped backups
- **Path-Based Operations**: Update specific values using dot-notation paths

## 🚀 Quick Start

### Local Development

```bash
# Clone or navigate to the project directory
cd ts-book-mcp-server

# Install dependencies
npm install

# Build the project
npm run build

# Start the server (stdio transport)
npm start

# OR start HTTP server
npm run start:http
```

### Development Mode

```bash
# Run in development mode with auto-restart (stdio)
npm run dev

# Run HTTP server in development mode
npm run dev:http

# Watch for changes and rebuild
npm run watch
```

### 🐳 Docker Deployment

```bash
# Build and run with Docker Compose
docker-compose up --build

# Run in background
docker-compose up -d --build

# View logs
docker-compose logs -f book-mcp-server

# Health check
curl http://localhost:3000/health
```

For remote deployment, see [deploy.md](deploy.md).

## 📋 Available Tools

### YAML Management Tools

#### `read_yaml_config`
Read and parse a YAML configuration file.

```json
{
  "file_path": "books/structure.yaml"
}
```

#### `update_yaml_config`
Update a YAML configuration with structured operations.

```json
{
  "file_path": "books/structure.yaml",
  "updates": [
    {
      "path": "book.title",
      "operation": "set",
      "value": "New Book Title"
    },
    {
      "path": "workflows",
      "operation": "push",
      "value": {
        "name": "New Workflow",
        "description": "A new workflow",
        "prompt": "Workflow instructions..."
      }
    }
  ],
  "create_backup": true
}
```

**Update Operations:**
- `set`: Replace a value at the specified path
- `delete`: Remove a value at the specified path
- `push`: Add a value to an array at the specified path
- `merge`: Merge an object with the existing object at the path

#### `validate_yaml_structure`
Validate a YAML file against the expected book configuration schema.

```json
{
  "file_path": "books/structure.yaml"
}
```

#### `backup_yaml_config`
Create a timestamped backup of a YAML configuration file.

```json
{
  "file_path": "books/structure.yaml"
}
```

#### `list_yaml_backups`
List all backup files for a YAML configuration.

```json
{
  "file_path": "books/structure.yaml"
}
```

### Core Book Tools

#### `get_book_info`
Returns comprehensive information about the activated book.

#### `list_workflows`
Lists all available workflows defined in the book configuration.

#### Dynamic Workflow Tools
Each workflow defined in the YAML configuration automatically becomes a callable tool with the workflow's name (converted to snake_case).

### Thinking Tools

#### `sequential_thinking`
Dynamic problem-solving through structured thought processes.

```json
{
  "thought": "Current thinking step",
  "thought_number": 1,
  "total_thoughts": 5,
  "next_thought_needed": true,
  "is_revision": false
}
```

#### `think_as`
Adopt expert perspectives for domain-specific analysis.

```json
{
  "step_number": 1,
  "total_steps": 5,
  "next_step_needed": true,
  "step_type": "analyze_problem",
  "content": "Problem analysis content",
  "role_identified": "Software Architect"
}
```

## 📖 Book Configuration

Books are configured using YAML files with the following structure:

```yaml
book:
  title: "Getting Things Done"
  author: "David Allen"
  domain: "productivity"
  description: "Productivity and personal organization management method"
  version: "1.0"

workflows:
  - name: "Getting Things Done"
    description: "Collect all tasks and ideas in a reliable external system"
    prompt: |
      <ROLE>
      You are an expert Getting Things Done (GTD) coach...
      </ROLE>
      # ... detailed prompt content

tools:
  sequential_thinking:
    enabled: true
    config: {}
  think_as:
    enabled: true
    config: {}

custom_instructions: ""
```

### Configuration Schema

- **book**: Metadata about the book (title, author, domain, description, version)
- **workflows**: Array of executable methodologies with detailed prompts
- **tools**: Configuration for optional tools (enabled/disabled and their configs)
- **custom_instructions**: Additional instructions specific to this book

## 🛠 Development

### Project Structure

```
ts-book-mcp-server/
├── src/
│   ├── types/           # TypeScript interfaces and schemas
│   ├── utils/           # Utility functions (logger, YAML handling)
│   ├── tools/           # MCP tool implementations
│   └── server.ts        # Main server implementation
├── books/               # Book configuration files
├── docs/                # Documentation
├── dist/                # Compiled JavaScript (generated)
└── package.json
```

### Key Components

#### Types (`src/types/index.ts`)
- Zod schemas for runtime validation
- TypeScript interfaces for all configurations
- Strong typing for tool parameters

#### YAML Utils (`src/utils/yaml.ts`)
- Safe YAML reading and writing
- Configuration validation
- Backup management
- Structured update operations

#### Logger (`src/utils/logger.ts`)
- Colored console logging
- Configurable log levels
- Structured log formatting

#### Tools (`src/tools/`)
- Modular tool implementations
- Consistent error handling
- Full TypeScript typing

### Scripts

```bash
# Build the project
npm run build

# Start production server
npm start

# Development mode with auto-restart
npm run dev

# Watch mode for continuous building
npm run watch

# Run tests
npm test

# Lint code
npm run lint

# Fix linting issues
npm run lint:fix
```

## 🔧 Configuration

### Environment Variables

- `CONFIG_PATH`: Path to the book configuration YAML file (default: `books/structure.yaml`)
- `NODE_ENV`: Environment mode (`development` or `production`)
- `AUTH0_DOMAIN`: Your Auth0 domain (e.g., `your-domain.auth0.com`)
- `AUTH0_AUDIENCE`: Auth0 API identifier for your MCP server
- `MCP_SERVER_URL`: URL where your MCP server is deployed (for metadata)

### Auth0 OAuth 2.1 Setup

This server uses Auth0 as the OAuth 2.1 authorization server. You'll need to configure an Auth0 Application to secure your MCP resources.

#### 1. Create Auth0 Application

1. Log in to your [Auth0 Dashboard](https://manage.auth0.com)
2. Navigate to **Applications** → **Create Application**
3. Choose **Machine to Machine Applications** or **Single Page Application** based on your client type
4. Configure the following settings:

**Application Settings:**
```
Application Type: Single Page Application (for web clients)
Token Endpoint Authentication Method: None (for public clients)
Allowed Callback URLs: https://your-client-domain.com/callback
Allowed Web Origins: https://your-client-domain.com
Allowed Origins (CORS): https://your-client-domain.com
```

**Advanced Settings → Grant Types:**
- ✅ Authorization Code
- ✅ Refresh Token
- ✅ Implicit (if needed for your client)

#### 2. Configure Auth0 API

1. Navigate to **APIs** → **Create API**
2. Set up your API:
```
Name: MCP Book Server API
Identifier: https://your-mcp-server.com/api (this becomes AUTH0_AUDIENCE)
Signing Algorithm: RS256
```

3. Configure **Scopes**:
```
mcp:access - Access MCP tools and resources
mcp:tools - Execute MCP tool operations
```

#### 3. Environment Configuration

Set the following environment variables:

```bash
# Auth0 Configuration
AUTH0_DOMAIN="your-domain.auth0.com"
AUTH0_AUDIENCE="https://your-mcp-server.com/api"

# Server Configuration
MCP_SERVER_URL="https://your-mcp-server.com/mcp"
ENABLE_OAUTH="true"
```

#### 4. OAuth 2.1 Flow

Clients now authenticate directly with Auth0:

1. **Authorization Request**: Client redirects to `https://your-domain.auth0.com/authorize`
2. **User Authentication**: User authenticates with Auth0
3. **Authorization Code**: Auth0 redirects back with authorization code
4. **Token Exchange**: Client exchanges code for Auth0 access token
5. **Resource Access**: Client uses Auth0 token to access MCP server

**Example Authorization URL:**
```
https://your-domain.auth0.com/authorize?
  response_type=code&
  client_id=YOUR_CLIENT_ID&
  redirect_uri=https://your-app.com/callback&
  scope=openid profile email mcp:access mcp:tools&
  audience=https://your-mcp-server.com/api&
  code_challenge=YOUR_PKCE_CHALLENGE&
  code_challenge_method=S256&
  state=YOUR_STATE
```

#### 5. Client Integration

Your OAuth clients should:
- Use PKCE (Proof Key for Code Exchange) for security
- Request appropriate scopes (`mcp:access`, `mcp:tools`)
- Include the `audience` parameter matching your `AUTH0_AUDIENCE`
- Send Auth0 access tokens in the `Authorization: Bearer` header

#### 6. Testing OAuth Setup

Test your configuration:

```bash
# Check OAuth metadata
curl https://your-mcp-server.com/.well-known/oauth-protected-resource

# Verify health endpoint
curl https://your-mcp-server.com/health

# Test authenticated request (with valid Auth0 token)
curl -H "Authorization: Bearer YOUR_AUTH0_TOKEN" \
     https://your-mcp-server.com/mcp
```

### MCP Server Configuration

The server can be configured programmatically:

```typescript
import { BookMCPServer } from './src/server';

const server = new BookMCPServer('path/to/config.yaml', {
  name: 'Custom Book Server',
  version: '2.0.0',
  logging: {
    level: 'debug',
    colored: true
  }
});

await server.start();
```

## 📚 Usage Examples

### Reading Book Configuration

```bash
# Use read_yaml_config tool
{
  "tool": "read_yaml_config",
  "arguments": {
    "file_path": "books/structure.yaml"
  }
}
```

### Updating Book Title

```bash
# Use update_yaml_config tool
{
  "tool": "update_yaml_config",
  "arguments": {
    "file_path": "books/structure.yaml",
    "updates": [
      {
        "path": "book.title",
        "operation": "set",
        "value": "Updated Book Title"
      }
    ]
  }
}
```

### Adding a New Workflow

```bash
# Use update_yaml_config tool
{
  "tool": "update_yaml_config",
  "arguments": {
    "file_path": "books/structure.yaml",
    "updates": [
      {
        "path": "workflows",
        "operation": "push",
        "value": {
          "name": "Daily Review",
          "description": "Conduct a daily review of tasks and priorities",
          "prompt": "You are a productivity coach helping with daily reviews..."
        }
      }
    ]
  }
}
```

### Enabling/Disabling Tools

```bash
# Enable a tool
{
  "tool": "update_yaml_config",
  "arguments": {
    "file_path": "books/structure.yaml",
    "updates": [
      {
        "path": "tools.sequential_thinking.enabled",
        "operation": "set",
        "value": true
      }
    ]
  }
}
```

## 🔒 Safety Features

### Automatic Backups
- All YAML updates create timestamped backups by default
- Backups can be listed and managed through tools
- Backup creation can be disabled for specific operations

### Schema Validation
- All configurations are validated against Zod schemas
- Invalid configurations are rejected with detailed error messages
- Type safety prevents runtime errors

### Error Handling
- Comprehensive error logging
- Graceful failure recovery
- Detailed error messages for debugging

## 🎯 Comparison with Python Version

### Improvements
- **Strong Typing**: Full TypeScript support with compile-time type checking
- **YAML Editing**: New structured editing capabilities with safe operations
- **Better Architecture**: Modular design with clear separation of concerns
- **Enhanced Validation**: Runtime schema validation with Zod
- **Improved Logging**: Colored, structured logging system

### Maintained Features
- **Dynamic Tool Generation**: Same workflow-based tool creation
- **Thinking Tools**: Identical sequential thinking and think-as functionality
- **Core Tools**: Same book info and workflow listing capabilities
- **Configuration System**: Compatible YAML configuration format

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes with proper TypeScript typing
4. Add tests for new functionality
5. Submit a pull request

## 📄 License

MIT License - see LICENSE file for details.

## 🐛 Troubleshooting

### Common Issues

**Server won't start**
- Check that the configuration file exists and is valid YAML
- Verify all required dependencies are installed
- Check the logs for specific error messages

**Tool not found**
- Ensure the tool is enabled in the configuration
- Check that the tool name matches the expected format
- Verify the server was restarted after configuration changes

**YAML validation errors**
- Use the `validate_yaml_structure` tool to check configuration
- Ensure required fields are present
- Check for syntax errors in the YAML file

### Debug Mode

Run the server in debug mode for verbose logging:

```bash
NODE_ENV=development npm run dev
```

This will provide detailed logs about tool registration, configuration loading, and request handling.