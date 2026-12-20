import { getPool } from '../db/pool.js';
import { isTerminalContractState } from '../domain/ContractState.js';
import { ForbiddenError, NotFoundError, ValidationError } from '../domain/errors.js';

/**
 * Module C: Contract-Scoped Audit Chat
 *  - Bound strictly to contract_id (no global DMs)
 *  - Supports USER_TEXT, CODE_SNIPPET, external links (no file upload server), and SYSTEM_EVENT
 *  - Locked strictly to read-only on terminal states (Completed, Cancelled, Expired)
 */
export class ChatService {
  constructor(pool = null) {
    this.pool = pool;
  }

  #db() {
    return this.pool || getPool();
  }

  async #assertAccess(contractId, actor) {
    const { rows } = await this.#db().query(
      `SELECT id, requester_id, provider_id, status FROM contracts WHERE id = $1`,
      [contractId]
    );
    const contract = rows[0];
    if (!contract) throw new NotFoundError('Contract not found.');
    const allowed = actor.isAdmin || actor.id === contract.requester_id || actor.id === contract.provider_id;
    if (!allowed) throw new ForbiddenError('Only contract participants or admins can access this audit chat.');
    return contract;
  }

  async getMessages(contractId, actor, { after = null } = {}) {
    const contract = await this.#assertAccess(contractId, actor);
    const params = [contractId];
    let afterSql = '';
    if (after) {
      params.push(new Date(after));
      afterSql = 'AND m.created_at > $2';
    }
    const { rows } = await this.#db().query(
      `SELECT m.*, u.full_name AS sender_name, u.role AS sender_role
       FROM contract_messages m
       LEFT JOIN users u ON u.id = m.sender_id
       WHERE m.contract_id = $1 ${afterSql}
       ORDER BY m.created_at ASC, m.id ASC`,
      params
    );
    return {
      messages: rows,
      readOnly: isTerminalContractState(contract.status),
      status: contract.status,
    };
  }

  async postMessage(contractId, actor, { messageType = 'USER_TEXT', content = '', externalUrl = '' }) {
    const contract = await this.#assertAccess(contractId, actor);
    if (isTerminalContractState(contract.status)) {
      throw new ForbiddenError(`Audit chat is locked (read-only) because this contract is ${contract.status}.`);
    }
    if (!['USER_TEXT', 'CODE_SNIPPET'].includes(messageType)) {
      throw new ValidationError('Message type must be USER_TEXT or CODE_SNIPPET.');
    }
    const clean = String(content || '').trim();
    if (!clean) throw new ValidationError('Message content cannot be empty.', { content: 'Write a message.' });
    if (clean.length > 4000) throw new ValidationError('Message must be 4000 characters or less.');

    const cleanUrl = String(externalUrl || '').trim();
    if (cleanUrl && !/^https?:\/\/\S+$/i.test(cleanUrl)) {
      throw new ValidationError('External link must start with http:// or https://', { externalUrl: 'Invalid URL.' });
    }

    const { rows } = await this.#db().query(
      `INSERT INTO contract_messages (contract_id, sender_id, message_type, content, external_url)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [contractId, actor.id, messageType, clean, cleanUrl || null]
    );
    return { ...rows[0], sender_name: actor.fullName, sender_role: actor.role };
  }
}
