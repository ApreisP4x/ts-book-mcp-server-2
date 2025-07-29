/**
 * Main index file for all MCP tools
 * Tool definitions are in the ./definitions/ directory for easy management
 * Registration and orchestration files are at the root level
 */

// Core book tools
export { handleGetBookInfo, getBookInfoToolDefinition } from './definitions/get-book-info';
export { handleListWorkflows, getListWorkflowsToolDefinition } from './definitions/list-workflows';

// Thinking tools
export { handleSequentialThinking, getSequentialThinkingToolDefinition } from './definitions/sequential-thinking';
export { handleThinkAs, getThinkAsToolDescription, getThinkAsToolDefinition } from './definitions/think-as';

// Analysis tools
export { handleCheckBrainResponse, getCheckBrainResponseToolDefinition } from './definitions/check-brain-response';

// Workflow tools
export { handleWorkflowExecution, getWorkflowToolDefinitions } from './definitions/workflow-execution';

// Main registration function
export { registerAllTools } from './register-tools';