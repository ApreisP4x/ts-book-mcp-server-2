import { z } from 'zod';

/**
 * Base configuration for a book
 */
export const BookConfigSchema = z.object({
  title: z.string(),
  author: z.string(),
  domain: z.string(),
  description: z.string(),
  version: z.string().default('1.0')
});

export type BookConfig = z.infer<typeof BookConfigSchema>;

/**
 * Configuration for a workflow
 */
export const WorkflowConfigSchema = z.object({
  name: z.string(),
  description: z.string(),
  prompt: z.string()
});

export type WorkflowConfig = z.infer<typeof WorkflowConfigSchema>;

/**
 * Configuration for a tool
 */
export const ToolConfigSchema = z.object({
  enabled: z.boolean().default(true),
  config: z.record(z.any()).default({})
});

export type ToolConfig = z.infer<typeof ToolConfigSchema>;

/**
 * Complete book knowledge configuration
 */
export const BookKnowledgeConfigSchema = z.object({
  book: BookConfigSchema,
  workflows: z.array(WorkflowConfigSchema),
  custom_instructions: z.string().default(''),
  tools: z.record(ToolConfigSchema).default({})
});

export type BookKnowledgeConfig = z.infer<typeof BookKnowledgeConfigSchema>;

/**
 * Sequential thinking tool parameters
 */
export const SequentialThinkingSchema = z.object({
  thought: z.string(),
  thought_number: z.number().min(1),
  total_thoughts: z.number().min(1),
  next_thought_needed: z.boolean(),
  is_revision: z.boolean().optional(),
  revises_thought: z.number().min(1).optional(),
  branch_from_thought: z.number().min(1).optional(),
  branch_id: z.string().optional(),
  needs_more_thoughts: z.boolean().optional()
});

export type SequentialThinkingParams = z.infer<typeof SequentialThinkingSchema>;

/**
 * Think-as tool parameters
 */
export const ThinkAsSchema = z.object({
  step_number: z.number().min(1),
  total_steps: z.number().min(1),
  next_step_needed: z.boolean(),
  step_type: z.enum(['analyze_problem', 'identify_role', 'create_prompt', 'solve_as_role', 'validate_analysis', 'get_artefact']),
  content: z.string(),
  role_identified: z.string().optional(),
  role_prompt: z.string().optional(),
  problem_analysis: z.string().optional(),
  solution: z.string().optional(),
  new_perspective_relevant: z.boolean().optional(),
  is_revision: z.boolean().optional(),
  revises_step: z.number().min(1).optional(),
  branch_from_step: z.number().min(1).optional(),
  branch_id: z.string().optional()
});

export type ThinkAsParams = z.infer<typeof ThinkAsSchema>;

/**
 * YAML update operation
 */
export const YamlUpdateSchema = z.object({
  path: z.string(),
  operation: z.enum(['set', 'delete', 'push', 'merge']),
  value: z.any().optional()
});

export type YamlUpdateOperation = z.infer<typeof YamlUpdateSchema>;

/**
 * Tool response structure
 */
export interface ToolResponse {
  success: boolean;
  data?: any;
  error?: string;
  message?: string;
}

/**
 * Logging configuration
 */
export interface LoggingConfig {
  level: 'debug' | 'info' | 'warn' | 'error';
  colored: boolean;
  format: string;
}

/**
 * Server configuration
 */
export interface ServerConfig {
  host: string;
  port: number;
  name: string;
  version: string;
  logging: LoggingConfig;
}

// All types are defined above