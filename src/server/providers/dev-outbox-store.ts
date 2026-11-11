import fs from 'node:fs'
import path from 'node:path'

export interface DevOutboxStoreData {
  emails: Array<{
    id: string
    to: string
    subject: string
    text: string
    html?: string
    sentAt: string
  }>
  sms: Array<{
    id: string
    to: string
    body: string
    sentAt: string
  }>
}

function getOutboxPath(): string {
  return path.resolve(/*turbopackIgnore: true*/ process.cwd(), 'data', 'dev-outbox.json')
}

export function readDevOutbox(): DevOutboxStoreData {
  if (process.env.NODE_ENV === 'production') {
    return { emails: [], sms: [] }
  }
  const filePath = getOutboxPath()
  try {
    if (!fs.existsSync(filePath)) {
      return { emails: [], sms: [] }
    }
    const raw = fs.readFileSync(filePath, 'utf8')
    const parsed = JSON.parse(raw) as Partial<DevOutboxStoreData>
    return {
      emails: Array.isArray(parsed.emails) ? parsed.emails : [],
      sms: Array.isArray(parsed.sms) ? parsed.sms : [],
    }
  } catch {
    return { emails: [], sms: [] }
  }
}

export function writeDevOutbox(data: DevOutboxStoreData): void {
  if (process.env.NODE_ENV === 'production') return
  const filePath = getOutboxPath()
  fs.mkdirSync(path.dirname(filePath), { recursive: true })
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), { mode: 0o600 })
}

export function clearDevOutbox(): void {
  if (process.env.NODE_ENV === 'production') return
  writeDevOutbox({ emails: [], sms: [] })
}
