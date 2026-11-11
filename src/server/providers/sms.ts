import { readDevOutbox, writeDevOutbox } from './dev-outbox-store'

export interface SmsMessage {
  to: string
  body: string
}

export interface SmsSendResult {
  messageId: string
  acceptedAt: string
}

export interface SmsProvider {
  send(message: SmsMessage): Promise<SmsSendResult>
}

export interface RecordedOutboxSms extends SmsMessage {
  id: string
  sentAt: string
}

/**
 * Development-only simulated SMS outbox backed by memory + data/dev-outbox.json.
 * Phone OTPs are simulated locally and never transmitted via an external SMS gateway.
 */
export class DevOutboxSmsProvider implements SmsProvider {
  private readonly outbox: RecordedOutboxSms[] = []

  async send(message: SmsMessage): Promise<SmsSendResult> {
    const sentAt = new Date().toISOString()
    const id = `dev-sms-${crypto.randomUUID()}`
    const record: RecordedOutboxSms = { ...message, id, sentAt }
    this.outbox.push(record)
    if (this.outbox.length > 100) {
      this.outbox.shift()
    }
    if (process.env.NODE_ENV !== 'production') {
      const persisted = readDevOutbox()
      persisted.sms.unshift(record)
      persisted.sms = persisted.sms.slice(0, 100)
      writeDevOutbox(persisted)
    }
    return { messageId: id, acceptedAt: sentAt }
  }

  listOutbox(): readonly RecordedOutboxSms[] {
    if (process.env.NODE_ENV !== 'production') {
      return readDevOutbox().sms
    }
    return this.outbox
  }

  clear(): void {
    this.outbox.length = 0
    if (process.env.NODE_ENV !== 'production') {
      const persisted = readDevOutbox()
      persisted.sms = []
      writeDevOutbox(persisted)
    }
  }
}

export const smsProvider = new DevOutboxSmsProvider()
