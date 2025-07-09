import { createLogger } from '../utils/logger';

const logger = createLogger('ClientApprovalStore');

/**
 * In-memory client approval store
 * Tracks which clients have been approved for OAuth access
 * In production, this should use a persistent database
 */
export class ClientApprovalStore {
  private approvedClients: Set<string> = new Set();
  
  constructor() {
    // Pre-approve Claude Desktop's fallback client ID
    this.preApproveKnownClients();
  }
  
  /**
   * Pre-approve known MCP clients
   */
  private preApproveKnownClients(): void {
    // Claude Desktop's fallback client ID
    const claudeDesktopClientId = '1047602d-a3b1-4ca4-be04-3269fe20b06c';
    this.approvedClients.add(claudeDesktopClientId);
    
    logger.info('Pre-approved known clients', {
      claudeDesktopClientId,
      totalApproved: this.approvedClients.size
    });
  }
  
  /**
   * Check if a client ID is already approved
   */
  isClientApproved(clientId: string): boolean {
    const approved = this.approvedClients.has(clientId);
    
    logger.debug('Client approval check', {
      clientId,
      approved,
      totalApproved: this.approvedClients.size
    });
    
    return approved;
  }
  
  /**
   * Approve a client ID
   */
  approveClient(clientId: string): void {
    this.approvedClients.add(clientId);
    
    logger.info('Client approved', {
      clientId,
      totalApproved: this.approvedClients.size
    });
  }
  
  /**
   * Revoke approval for a client ID
   */
  revokeClientApproval(clientId: string): void {
    const removed = this.approvedClients.delete(clientId);
    
    logger.info('Client approval revoked', {
      clientId,
      removed,
      totalApproved: this.approvedClients.size
    });
  }
  
  /**
   * Get all approved client IDs
   */
  getApprovedClients(): string[] {
    return Array.from(this.approvedClients);
  }
  
  /**
   * Get approval statistics
   */
  getStats(): { totalApproved: number; approvedClients: string[] } {
    return {
      totalApproved: this.approvedClients.size,
      approvedClients: this.getApprovedClients()
    };
  }
}