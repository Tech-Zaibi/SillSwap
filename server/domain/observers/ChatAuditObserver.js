/**
 * Observer Pattern:
 * ContractEventSubject notifies attached observers on contract state transitions.
 * ChatAuditObserver automatically writes immutable SYSTEM_EVENT rows into contract_messages.
 *
 * File: server/domain/observers/ChatAuditObserver.js
 */
export class ContractEventSubject {
  #observers = [];

  attach(observer) {
    this.#observers.push(observer);
  }

  async notify(tx, event) {
    for (const observer of this.#observers) {
      await observer.onContractTransition(tx, event);
    }
  }
}

export class ChatAuditObserver {
  async onContractTransition(tx, { contractId, message }) {
    await tx.query(
      `INSERT INTO contract_messages (contract_id, sender_id, message_type, content)
       VALUES ($1, NULL, 'SYSTEM_EVENT', $2)`,
      [contractId, message]
    );
  }
}
