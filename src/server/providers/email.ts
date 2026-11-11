import { readDevOutbox, writeDevOutbox } from './dev-outbox-store'

export interface EmailMessage {
  to: string
  subject: string
  text: string
  html?: string
}

export interface EmailSendResult {
  messageId: string
  acceptedAt: string
}

export interface EmailProvider {
  send(message: EmailMessage): Promise<EmailSendResult>
}

export interface RecordedOutboxEmail extends EmailMessage {
  id: string
  sentAt: string
}

/**
 * Development-only email outbox backed by memory + data/dev-outbox.json
 * so verification and password-reset links can be inspected at /dev/outbox.
 */
export class DevOutboxEmailProvider implements EmailProvider {
  private readonly outbox: RecordedOutboxEmail[] = []

  async send(message: EmailMessage): Promise<EmailSendResult> {
    const sentAt = new Date().toISOString()
    const id = `dev-email-${crypto.randomUUID()}`
    const record: RecordedOutboxEmail = { ...message, id, sentAt }
    this.outbox.push(record)
    if (this.outbox.length > 100) {
      this.outbox.shift()
    }
    if (process.env.NODE_ENV !== 'production') {
      const persisted = readDevOutbox()
      persisted.emails.unshift(record)
      persisted.emails = persisted.emails.slice(0, 100)
      writeDevOutbox(persisted)
    }
    return { messageId: id, acceptedAt: sentAt }
  }

  listOutbox(): readonly RecordedOutboxEmail[] {
    if (process.env.NODE_ENV !== 'production') {
      return readDevOutbox().emails
    }
    return this.outbox
  }

  clear(): void {
    this.outbox.length = 0
    if (process.env.NODE_ENV !== 'production') {
      const persisted = readDevOutbox()
      persisted.emails = []
      writeDevOutbox(persisted)
    }
  }
}

export const emailProvider = new DevOutboxEmailProvider()
