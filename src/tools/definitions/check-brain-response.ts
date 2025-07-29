/**
 * =======================
 * CHECK BRAIN RESPONSE TOOL
 * =======================
 * Analyzes how the primitive 'crocodile brain' will respond to text/communication.
 * Predicts whether messages will be allowed to PASS, be SIMPLIFIED, or be BLOCKED entirely.
 */

import { AuthInfo } from '@modelcontextprotocol/sdk/server/auth/types.js';
import { ToolResponse } from '../../types';
import { createLogger } from '../../utils/logger';

const logger = createLogger('CheckBrainResponse');

// Core data interfaces
interface CrocodileAnalysisData {
  text: string;
  audience?: string | undefined;
  intent?: 'sales' | 'teaching' | 'problem_solving' | 'informational' | 'other' | undefined;
  relationship?: 'new' | 'existing' | 'trusted' | undefined;
  analysis_depth: 'quick' | 'standard' | 'comprehensive';
}

interface TriggerItem {
  text: string;
  trigger_type: string;
  impact: 'high' | 'medium' | 'low';
  explanation: string;
  location: [number, number];
}

interface BrainPathway {
  crocodile_reaction: string;
  limbic_enrichment: string;
  neocortex_validation: string;
}

interface Recommendations {
  immediate: string[];
  strategic: string[];
}

interface SentenceAnalysis {
  sentence: string;
  response: 'PASS' | 'SIMPLIFY' | 'BLOCK';
  triggers: string[];
  suggestion: string | null;
}

interface CrocodileAnalysisResult {
  overall_response: 'PASS' | 'SIMPLIFY' | 'BLOCK';
  confidence: number;
  triggers: {
    positive: TriggerItem[];
    negative: TriggerItem[];
    simplification: TriggerItem[];
  };
  brain_pathway: BrainPathway;
  recommendations: Recommendations;
  sentence_analysis?: SentenceAnalysis[];
  status: 'success' | 'failed';
  error?: string;
}

/**
 * Main crocodile brain analysis function
 */
async function checkBrainResponse(
  text: string,
  audience?: string,
  intent?: string,
  relationship?: string,
  analysis_depth: string = 'standard'
): Promise<CrocodileAnalysisResult> {
  try {
    logger.debug('Starting crocodile brain analysis', {
      textLength: text.length,
      audience,
      intent,
      relationship,
      analysis_depth
    });

    const analysisData: CrocodileAnalysisData = {
      text,
      analysis_depth: analysis_depth as CrocodileAnalysisData['analysis_depth']
    };

    if (audience) {
      analysisData.audience = audience;
    }
    if (intent) {
      analysisData.intent = intent as CrocodileAnalysisData['intent'];
    }
    if (relationship) {
      analysisData.relationship = relationship as CrocodileAnalysisData['relationship'];
    }

    const result = await performCrocodileAnalysis(analysisData);
    
    logger.debug('Crocodile brain analysis completed', {
      overall_response: result.overall_response,
      confidence: result.confidence,
      trigger_counts: {
        positive: result.triggers.positive.length,
        negative: result.triggers.negative.length,
        simplification: result.triggers.simplification.length
      }
    });

    return result;

  } catch (error) {
    logger.error('Crocodile brain analysis failed:', error);
    return {
      overall_response: 'BLOCK',
      confidence: 0,
      triggers: { positive: [], negative: [], simplification: [] },
      brain_pathway: {
        crocodile_reaction: 'Analysis error occurred',
        limbic_enrichment: 'Uncertainty and confusion',
        neocortex_validation: 'Unable to process due to technical error'
      },
      recommendations: {
        immediate: ['Fix technical issue and retry analysis'],
        strategic: []
      },
      status: 'failed',
      error: error instanceof Error ? error.message : 'Unknown error'
    };
  }
}

/**
 * Main analysis function that processes text for crocodile brain triggers
 */
async function performCrocodileAnalysis(data: CrocodileAnalysisData): Promise<CrocodileAnalysisResult> {
  // Detect triggers
  const positiveTriggcers = detectPositiveTriggers(data.text);
  const negativeTriggers = detectNegativeTriggers(data.text);
  const simplificationTriggers = detectSimplificationTriggers(data.text);

  // Calculate overall response
  const overallResponse = calculateOverallResponse(
    positiveTriggcers,
    negativeTriggers,
    simplificationTriggers
  );

  // Calculate confidence
  const confidence = calculateConfidence(
    positiveTriggcers,
    negativeTriggers,
    simplificationTriggers,
    data
  );

  // Generate brain pathway
  const brainPathway = generateBrainPathway(
    overallResponse,
    positiveTriggcers,
    negativeTriggers,
    data.text
  );

  // Generate recommendations
  const recommendations = generateRecommendations(
    positiveTriggcers,
    negativeTriggers,
    simplificationTriggers,
    data
  );

  // Build result
  const result: CrocodileAnalysisResult = {
    overall_response: overallResponse,
    confidence,
    triggers: {
      positive: positiveTriggcers,
      negative: negativeTriggers,
      simplification: simplificationTriggers
    },
    brain_pathway: brainPathway,
    recommendations,
    status: 'success'
  };

  // Add sentence analysis for comprehensive depth
  if (data.analysis_depth === 'comprehensive') {
    result.sentence_analysis = analyzeSentences(
      data.text,
      positiveTriggcers,
      negativeTriggers,
      simplificationTriggers
    );
  }

  return result;
}

/**
 * Detect positive triggers using string pattern matching
 */
function detectPositiveTriggers(text: string): TriggerItem[] {
  const triggers: TriggerItem[] = [];
  const textLower = text.toLowerCase();

  // Problem recognition patterns
  const problemWords = ['struggle', 'challenge', 'problem', 'pain', 'frustrat', 'difficult', 'hard time'];
  for (const word of problemWords) {
    const pos = textLower.indexOf(word);
    if (pos !== -1) {
      triggers.push({
        text: text.slice(pos, pos + word.length),
        trigger_type: 'problem_recognition',
        impact: 'high',
        explanation: 'Acknowledges a pain point the reader likely experiences',
        location: [pos, pos + word.length]
      });
    }
  }

  // Helping language
  const helpingWords = ['help', 'assist', 'support', 'solve', 'fix', 'improve', 'easier'];
  for (const word of helpingWords) {
    const pos = textLower.indexOf(word);
    if (pos !== -1) {
      triggers.push({
        text: text.slice(pos, pos + word.length),
        trigger_type: 'helping_language',
        impact: 'high',
        explanation: 'Positions as helping rather than selling',
        location: [pos, pos + word.length]
      });
    }
  }

  // Concrete benefits (look for numbers with %)
  if (text.includes('%')) {
    const percentageRegex = /(\d+(?:\.\d+)?%)/g;
    let match: RegExpExecArray | null;
    while ((match = percentageRegex.exec(text)) !== null) {
      const pos = match.index || 0;
      const matchText = match[1] || '';
      triggers.push({
        text: matchText,
        trigger_type: 'concrete_benefit',
        impact: 'high',
        explanation: 'Specific, measurable outcomes appeal to survival instincts',
        location: [pos, pos + matchText.length]
      });
    }
  }

  // Simple language
  const simpleWords = ['simple', 'easy', 'quick', 'fast', 'straightforward'];
  for (const word of simpleWords) {
    const pos = textLower.indexOf(word);
    if (pos !== -1) {
      triggers.push({
        text: text.slice(pos, pos + word.length),
        trigger_type: 'simplicity',
        impact: 'medium',
        explanation: 'Promises low cognitive load',
        location: [pos, pos + word.length]
      });
    }
  }

  // Social proof
  const socialPatterns = ['other companies', 'other people', 'others have', 'customer said', 'they found'];
  for (const pattern of socialPatterns) {
    const pos = textLower.indexOf(pattern);
    if (pos !== -1) {
      triggers.push({
        text: text.slice(pos, pos + pattern.length),
        trigger_type: 'social_proof',
        impact: 'medium',
        explanation: 'Shows others have safely benefited',
        location: [pos, pos + pattern.length]
      });
    }
  }

  return triggers;
}

/**
 * Detect negative triggers using string pattern matching with context awareness
 */
function detectNegativeTriggers(text: string): TriggerItem[] {
  const triggers: TriggerItem[] = [];
  const textLower = text.toLowerCase();

  // Sales/taking language - with context awareness
  const salesWords = ['buy', 'purchase', 'invest', 'pay', 'cost', 'price'];
  for (const word of salesWords) {
    const pos = textLower.indexOf(word);
    if (pos !== -1) {
      triggers.push({
        text: text.slice(pos, pos + word.length),
        trigger_type: 'sales_language',
        impact: 'high',
        explanation: 'Triggers resource protection instincts',
        location: [pos, pos + word.length]
      });
    }
  }

  // Budget - context-sensitive detection
  const budgetPos = textLower.indexOf('budget');
  if (budgetPos !== -1) {
    // Check context - if it's about solving budget problems, it's positive, not negative
    const contextBefore = textLower.slice(Math.max(0, budgetPos - 20), budgetPos);
    const contextAfter = textLower.slice(budgetPos, Math.min(textLower.length, budgetPos + 30));
    
    const isProblemContext = contextBefore.includes('solve') || contextBefore.includes('help') || 
                           contextAfter.includes('challenge') || contextAfter.includes('problem') ||
                           contextAfter.includes('management');
    
    // Only treat as sales language if it's NOT in a problem-solving context
    if (!isProblemContext) {
      triggers.push({
        text: text.slice(budgetPos, budgetPos + 6),
        trigger_type: 'sales_language',
        impact: 'high',
        explanation: 'Triggers resource protection instincts',
        location: [budgetPos, budgetPos + 6]
      });
    }
  }

  // Time threats
  const timePatterns = ['schedule a call', 'book time', 'schedule a meeting', 'book a demo'];
  for (const pattern of timePatterns) {
    const pos = textLower.indexOf(pattern);
    if (pos !== -1) {
      triggers.push({
        text: text.slice(pos, pos + pattern.length),
        trigger_type: 'time_threat',
        impact: 'high',
        explanation: 'Perceived as taking valuable time',
        location: [pos, pos + pattern.length]
      });
    }
  }

  // Business jargon
  const jargonWords = ['solution', 'leverage', 'synerg', 'optimize', 'revolutionize', 'transform'];
  for (const word of jargonWords) {
    const pos = textLower.indexOf(word);
    if (pos !== -1) {
      triggers.push({
        text: text.slice(pos, pos + word.length),
        trigger_type: 'business_jargon',
        impact: 'medium',
        explanation: 'Abstract language that requires processing',
        location: [pos, pos + word.length]
      });
    }
  }

  // Complexity
  const complexWords = ['implement', 'integrate', 'deploy', 'configure', 'setup'];
  for (const word of complexWords) {
    const pos = textLower.indexOf(word);
    if (pos !== -1) {
      triggers.push({
        text: text.slice(pos, pos + word.length),
        trigger_type: 'complexity',
        impact: 'medium',
        explanation: 'Implies difficult or time-consuming process',
        location: [pos, pos + word.length]
      });
    }
  }

  // Pressure
  const pressureWords = ['must', 'need to', 'should', 'have to', 'required'];
  for (const phrase of pressureWords) {
    const pos = textLower.indexOf(phrase);
    if (pos !== -1) {
      triggers.push({
        text: text.slice(pos, pos + phrase.length),
        trigger_type: 'pressure',
        impact: 'high',
        explanation: 'Creates feeling of being controlled',
        location: [pos, pos + phrase.length]
      });
    }
  }

  // Superiority claims
  const superiorWords = ['expert', 'leader', 'best', 'premium', 'superior'];
  for (const word of superiorWords) {
    const pos = textLower.indexOf(word);
    if (pos !== -1) {
      triggers.push({
        text: text.slice(pos, pos + word.length),
        trigger_type: 'superiority_claim',
        impact: 'medium',
        explanation: 'Triggers skepticism and defensive response',
        location: [pos, pos + word.length]
      });
    }
  }

  return triggers;
}

/**
 * Detect simplification triggers using string pattern matching
 */
function detectSimplificationTriggers(text: string): TriggerItem[] {
  const triggers: TriggerItem[] = [];
  const textLower = text.toLowerCase();

  // Technical terms
  const techWords = ['api', 'sdk', 'framework', 'architecture', 'infrastructure'];
  for (const word of techWords) {
    const pos = textLower.indexOf(word);
    if (pos !== -1) {
      triggers.push({
        text: text.slice(pos, pos + word.length),
        trigger_type: 'technical_term',
        impact: 'high',
        explanation: 'Requires technical knowledge to understand',
        location: [pos, pos + word.length]
      });
    }
  }

  // Process complexity
  const processWords = ['process', 'procedure', 'methodology', 'workflow', 'pipeline'];
  for (const word of processWords) {
    const pos = textLower.indexOf(word);
    if (pos !== -1) {
      triggers.push({
        text: text.slice(pos, pos + word.length),
        trigger_type: 'process_complexity',
        impact: 'medium',
        explanation: 'Multi-step concepts need simplification',
        location: [pos, pos + word.length]
      });
    }
  }

  // Abstract benefits
  const abstractWords = ['efficiency', 'productivity', 'scalability', 'flexibility'];
  for (const word of abstractWords) {
    const pos = textLower.indexOf(word);
    if (pos !== -1) {
      triggers.push({
        text: text.slice(pos, pos + word.length),
        trigger_type: 'abstract_benefit',
        impact: 'medium',
        explanation: 'Needs concrete examples to be meaningful',
        location: [pos, pos + word.length]
      });
    }
  }

  return triggers;
}

/**
 * Calculate the overall crocodile brain response with improved scoring balance
 */
function calculateOverallResponse(
  positive: TriggerItem[],
  negative: TriggerItem[],
  simplification: TriggerItem[]
): 'PASS' | 'SIMPLIFY' | 'BLOCK' {
  // Calculate weighted scores
  const positiveScore = positive.reduce((sum, t) => {
    return sum + (t.impact === 'high' ? 3 : t.impact === 'medium' ? 2 : 1);
  }, 0);
  
  const negativeScore = negative.reduce((sum, t) => {
    return sum + (t.impact === 'high' ? 3 : t.impact === 'medium' ? 2 : 1);
  }, 0);
  
  const simplificationScore = simplification.reduce((sum, t) => {
    return sum + (t.impact === 'high' ? 3 : t.impact === 'medium' ? 2 : 1);
  }, 0);

  // Count trigger types for context-aware decisions
  const hasHighImpactSales = negative.some(t => t.impact === 'high' && 
    (t.trigger_type === 'sales_language' || t.trigger_type === 'time_threat' || t.trigger_type === 'pressure'));
  const hasTechnicalTriggers = simplification.some(t => t.trigger_type === 'technical_term');
  const hasStrongPositive = positive.some(t => t.impact === 'high');

  // Technical content with simplification needs should SIMPLIFY, not BLOCK
  if (hasTechnicalTriggers && simplificationScore >= 2) {
    return 'SIMPLIFY';
  }

  // Only BLOCK for genuinely threatening content (sales pressure + insufficient positive)
  if (hasHighImpactSales && negativeScore > positiveScore * 2 && !hasStrongPositive) {
    return 'BLOCK';
  }

  // SIMPLIFY if content is complex but not threatening
  if (simplificationScore > positiveScore * 0.8 || 
      (simplification.length >= 2 && negativeScore <= positiveScore)) {
    return 'SIMPLIFY';
  }

  // PASS if positive signals outweigh negative concerns
  if (positiveScore > negativeScore || hasStrongPositive) {
    return 'PASS';
  }

  // Default to SIMPLIFY for ambiguous content (safer than blocking)
  return 'SIMPLIFY';
}

/**
 * Calculate confidence score for the analysis
 */
function calculateConfidence(
  positive: TriggerItem[],
  negative: TriggerItem[],
  simplification: TriggerItem[],
  data: CrocodileAnalysisData
): number {
  const totalTriggers = positive.length + negative.length + simplification.length;

  // Base confidence on trigger detection
  let confidence = Math.min(70 + (totalTriggers * 5), 95);

  // Adjust based on context availability
  if (data.audience || data.intent || data.relationship) {
    confidence = Math.min(confidence + 5, 100);
  }

  // Reduce confidence if triggers are conflicting
  const hasConflict = positive.length > 0 && negative.length > 0;
  if (hasConflict) {
    confidence = Math.max(confidence - 10, 50);
  }

  return Math.round(confidence);
}

/**
 * Generate the brain pathway narrative
 */
function generateBrainPathway(
  response: 'PASS' | 'SIMPLIFY' | 'BLOCK',
  positive: TriggerItem[],
  negative: TriggerItem[],
  _text: string
): BrainPathway {
  if (response === 'BLOCK') {
    const crocodileReaction = `Threat detected! The crocodile brain immediately activates defensive mechanisms. ${
      negative.length > 0 ? negative[0]?.explanation || 'Perceived danger to resources or status.' : 'Perceived danger to resources or status.'
    }`;
    const limbicEnrichment = "Emotions of distrust, annoyance, or fear are triggered. The message feels 'wrong' or 'pushy'.";
    const neocortexValidation = "Logical brain confirms the rejection: 'This is not in my best interest.'";
    
    return {
      crocodile_reaction: crocodileReaction,
      limbic_enrichment: limbicEnrichment,
      neocortex_validation: neocortexValidation
    };
  } else if (response === 'SIMPLIFY') {
    return {
      crocodile_reaction: "Information seems potentially useful but too complex. The crocodile brain strips away details to find core value.",
      limbic_enrichment: "Mild interest mixed with confusion. The emotional system seeks clarity.",
      neocortex_validation: "Logical brain attempts to reconstruct meaning from simplified concepts, may miss important nuances."
    };
  } else { // PASS
    const crocodileReaction = `Safe and valuable information detected. ${
      positive.length > 0 ? positive[0]?.explanation || 'The message addresses survival needs or opportunities.' : 'The message addresses survival needs or opportunities.'
    }`;
    const limbicEnrichment = "Positive emotions engaged - curiosity, hope, or excitement. This 'feels right'.";
    const neocortexValidation = "Logical brain validates the positive assessment and prepares for action.";
    
    return {
      crocodile_reaction: crocodileReaction,
      limbic_enrichment: limbicEnrichment,
      neocortex_validation: neocortexValidation
    };
  }
}

/**
 * Generate actionable recommendations
 */
function generateRecommendations(
  positive: TriggerItem[],
  negative: TriggerItem[],
  simplification: TriggerItem[],
  data: CrocodileAnalysisData
): Recommendations {
  const immediate: string[] = [];
  const strategic: string[] = [];

  // Address high-impact negative triggers first
  for (const trigger of negative) {
    if (trigger.impact === 'high') {
      if (trigger.trigger_type === 'sales_language') {
        immediate.push(`Replace '${trigger.text}' with helping-focused language`);
      } else if (trigger.trigger_type === 'time_threat') {
        immediate.push(`Reframe '${trigger.text}' as sharing valuable insights`);
      } else if (trigger.trigger_type === 'pressure') {
        immediate.push(`Remove '${trigger.text}' and use inviting language instead`);
      }
    }
  }

  // Address simplification needs
  if (simplification.length > 2) {
    strategic.push("Break complex concepts into smaller, digestible pieces");
    strategic.push("Use analogies or stories to make abstract concepts concrete");
  }

  // Context-specific recommendations
  if (data.intent === 'sales' && data.relationship === 'new') {
    strategic.push("Lead with a specific problem you solve, not your solution");
    strategic.push("Share a brief success story before making any request");
  }

  // General strategic recommendations
  if (negative.length > positive.length) {
    strategic.push("Shift focus from 'what you want' to 'how you help'");
    strategic.push("Add more emotional engagement through relatable examples");
  }

  return {
    immediate,
    strategic
  };
}

/**
 * Analyze text sentence by sentence
 */
function analyzeSentences(
  text: string,
  _positive: TriggerItem[],
  negative: TriggerItem[],
  simplification: TriggerItem[]
): SentenceAnalysis[] {
  // Simple sentence splitting
  const sentences: string[] = [];
  let current = '';
  
  for (const char of text) {
    current += char;
    if (char === '.' || char === '!' || char === '?') {
      const sentence = current.trim();
      if (sentence) {
        sentences.push(sentence);
      }
      current = '';
    }
  }
  
  // Add remaining text if any
  if (current.trim()) {
    sentences.push(current.trim());
  }

  const results: SentenceAnalysis[] = [];
  for (const sentence of sentences) {
    const sentenceLower = sentence.toLowerCase();
    const sentenceTriggers: string[] = [];
    let response: 'PASS' | 'SIMPLIFY' | 'BLOCK' = 'PASS';

    // Check which triggers appear in this sentence
    const hasNegative = negative.some(trigger => sentenceLower.includes(trigger.text.toLowerCase()));
    const hasSimplification = simplification.some(trigger => sentenceLower.includes(trigger.text.toLowerCase()));

    if (hasNegative) {
      response = 'BLOCK';
      sentenceTriggers.push(...negative
        .filter(t => sentenceLower.includes(t.text.toLowerCase()))
        .map(t => t.trigger_type)
      );
    } else if (hasSimplification) {
      response = 'SIMPLIFY';
      sentenceTriggers.push(...simplification
        .filter(t => sentenceLower.includes(t.text.toLowerCase()))
        .map(t => t.trigger_type)
      );
    }

    // Generate suggestion if needed
    let suggestion: string | null = null;
    if (response === 'BLOCK') {
      suggestion = "Rewrite focusing on how this helps the reader, not what you want";
    } else if (response === 'SIMPLIFY') {
      suggestion = "Break this into simpler concepts or use an analogy";
    }

    results.push({
      sentence,
      response,
      triggers: sentenceTriggers,
      suggestion
    });
  }

  return results;
}

/**
 * Handle check_brain_response tool execution
 * Analyzes how the primitive 'crocodile brain' will respond to text/communication
 */
export async function handleCheckBrainResponse(
  args: any, 
  oauthContext?: AuthInfo
): Promise<{
  content: Array<{
    type: 'text';
    text: string;
  }>;
}> {
  try {
    logger.debug('Executing crocodile brain response analysis', {
      hasText: !!args.text,
      textLength: args.text?.length || 0,
      hasOAuth: !!oauthContext,
      user: oauthContext?.extra?.['sub'] || oauthContext?.clientId || 'anonymous'
    });

    // Validate required parameters
    if (!args.text || typeof args.text !== 'string') {
      throw new Error('Text parameter is required and must be a string');
    }

    // Call the crocodile thinking analysis
    const analysisResult = await checkBrainResponse(
      args.text,
      args.audience,
      args.intent,
      args.relationship,
      args.analysis_depth || 'standard'
    );

    const response: ToolResponse = {
      success: true,
      data: {
        analysis: analysisResult,
        ...(oauthContext && {
          user_context: {
            authenticated: true,
            user_id: oauthContext.extra?.['sub'] || oauthContext.clientId,
            clientId: oauthContext.clientId,
            scopes: oauthContext.scopes,
          }
        })
      },
      message: `Crocodile brain analysis completed. Response: ${analysisResult.overall_response} (${analysisResult.confidence}% confidence)${oauthContext ? ` for user ${oauthContext.extra?.['email'] || oauthContext.extra?.['sub'] || oauthContext.clientId}` : ''}`
    };

    logger.debug('Crocodile brain analysis completed successfully', {
      overall_response: analysisResult.overall_response,
      confidence: analysisResult.confidence,
      trigger_counts: {
        positive: analysisResult.triggers.positive.length,
        negative: analysisResult.triggers.negative.length,
        simplification: analysisResult.triggers.simplification.length
      }
    });

    return {
      content: [{
        type: 'text' as const,
        text: JSON.stringify(response, null, 2)
      }]
    };

  } catch (error) {
    logger.error('Crocodile brain analysis failed:', error);
    
    const errorResponse: ToolResponse = {
      success: false,
      data: {},
      message: `Crocodile brain analysis failed: ${error instanceof Error ? error.message : 'Unknown error'}`
    };

    return {
      content: [{
        type: 'text' as const,
        text: JSON.stringify(errorResponse, null, 2)
      }]
    };
  }
}

/**
 * Get the tool definition for check_brain_response
 */
export function getCheckBrainResponseToolDefinition() {
  return {
    name: 'check_brain_response',
    description: 'Analyzes how the primitive \'crocodile brain\' will respond to text/communication. Predicts whether messages will be allowed to PASS, be SIMPLIFIED, or be BLOCKED entirely.',
    inputSchema: {
      type: 'object',
      properties: {
        text: { 
          type: 'string', 
          description: 'The text or conversation to analyze for crocodile brain triggers' 
        },
        audience: { 
          type: 'string', 
          description: 'Target audience description (optional)' 
        },
        intent: { 
          type: 'string', 
          enum: ['sales', 'teaching', 'problem_solving', 'informational', 'other'],
          description: 'Intent of the communication (optional)' 
        },
        relationship: { 
          type: 'string', 
          enum: ['new', 'existing', 'trusted'],
          description: 'Relationship level with audience (optional)' 
        },
        analysis_depth: { 
          type: 'string', 
          enum: ['quick', 'standard', 'comprehensive'],
          description: 'Level of analysis detail' 
        }
      },
      required: ['text']
    }
  };
}