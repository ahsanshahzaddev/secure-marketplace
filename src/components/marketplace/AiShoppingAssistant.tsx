'use client'

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { Bot, RotateCcw, Send, Sparkles, X } from 'lucide-react'
import { Button, Card } from '@/components/ui'
import { postJson } from '@/lib/api-client'
import { cn } from '@/lib/cn'
import {
  AI_ASSISTANT_MAX_HISTORY_ITEMS,
  AI_ASSISTANT_MAX_MESSAGE_LENGTH,
} from '@/lib/validation/public'

interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
}

const SUGGESTED_QUESTIONS = [
  'Summarize this listing.',
  'What should I check before buying?',
  'What questions should I ask the seller?',
  'Is this product suitable for my needs?',
  'What information is missing from this listing?',
] as const

export function AiShoppingAssistant({
  listingId,
  listingTitle,
}: {
  listingId: number
  listingTitle: string
}) {
  const [open, setOpen] = useState(false)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const scrollEndRef = useRef<HTMLDivElement | null>(null)
  const nextIdRef = useRef(0)

  function createMessageId(prefix: 'user' | 'ai'): string {
    nextIdRef.current += 1
    return `${prefix}-${nextIdRef.current}`
  }

  useEffect(() => {
    if (open) {
      scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    }
  }, [open, messages, sending])

  async function sendQuestion(rawText: string) {
    const trimmed = rawText.trim()
    if (!trimmed || sending) return
    if (trimmed.length > AI_ASSISTANT_MAX_MESSAGE_LENGTH) {
      setError(`Questions must be at most ${AI_ASSISTANT_MAX_MESSAGE_LENGTH} characters.`)
      return
    }

    setError(null)
    const historyToSend = messages.slice(-AI_ASSISTANT_MAX_HISTORY_ITEMS).map((m) => ({
      role: m.role,
      content: m.content,
    }))

    const userMsg: ChatMessage = {
      id: createMessageId('user'),
      role: 'user',
      content: trimmed,
    }

    setMessages((prev) => [...prev, userMsg])
    setDraft('')
    setSending(true)

    const res = await postJson<{ reply?: string }>('/api/listings/public/ai-assistant', {
      listingId,
      message: trimmed,
      history: historyToSend,
    })

    setSending(false)

    if (!res.ok || !res.data?.reply) {
      setError(res.message ?? 'Could not get a response right now. Please try again.')
      return
    }

    const assistantMsg: ChatMessage = {
      id: createMessageId('ai'),
      role: 'assistant',
      content: res.data.reply,
    }
    setMessages((prev) => [...prev, assistantMsg])
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault()
    void sendQuestion(draft)
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      void sendQuestion(draft)
    }
  }

  function handleClear() {
    if (sending) return
    setMessages([])
    setError(null)
    setDraft('')
  }

  if (!open) {
    return (
      <Card className="border-sky-200 bg-sky-50/50 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#0f4c81] text-white">
              <Sparkles className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="space-y-0.5">
              <p className="text-sm font-semibold text-slate-900">AI Shopping Assistant</p>
              <p className="text-xs text-slate-600">
                Ask questions about this listing, spot missing details, or get meetup inspection
                tips.
              </p>
            </div>
          </div>
          <Button type="button" size="sm" onClick={() => setOpen(true)}>
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            Ask AI
          </Button>
        </div>
      </Card>
    )
  }

  return (
    <Card className="overflow-hidden border-sky-200">
      <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-sky-50/70 px-4 py-3">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#0f4c81] text-white">
            <Bot className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <p className="text-sm font-semibold text-slate-900">AI Shopping Assistant</p>
            <p className="text-[11px] text-slate-600">
              Grounded in public listing details only
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1">
          {messages.length > 0 ? (
            <button
              type="button"
              onClick={handleClear}
              disabled={sending}
              className="inline-flex h-8 items-center gap-1 rounded-lg px-2 text-xs font-medium text-slate-600 hover:bg-white hover:text-slate-900 disabled:opacity-50 cursor-pointer"
              title="Start a new conversation"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Clear
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close AI Shopping Assistant"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-white hover:text-slate-900 cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div
        role="log"
        aria-live="polite"
        aria-label="AI Shopping Assistant conversation"
        className="max-h-96 space-y-3 overflow-y-auto bg-slate-50/60 p-4"
      >
        <div className="max-w-[90%] rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs leading-relaxed text-slate-700 shadow-xs">
          <p className="font-medium text-slate-900">
            Hi! I can help you evaluate &ldquo;{listingTitle}&rdquo;.
          </p>
          <p className="mt-1">
            Ask me to summarize the listing, highlight missing details, suggest questions for the
            seller, or recommend what to check before buying.
          </p>
        </div>

        {messages.length === 0 ? (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {SUGGESTED_QUESTIONS.map((q) => (
              <button
                key={q}
                type="button"
                disabled={sending}
                onClick={() => void sendQuestion(q)}
                className="rounded-full border border-sky-200 bg-white px-3 py-1.5 text-left text-xs font-medium text-[#0f4c81] transition-colors hover:border-[#0f4c81]/40 hover:bg-sky-50 disabled:opacity-50 cursor-pointer"
              >
                {q}
              </button>
            ))}
          </div>
        ) : null}

        {messages.map((msg) => (
          <div
            key={msg.id}
            className={cn('flex', msg.role === 'user' ? 'justify-end' : 'justify-start')}
          >
            <div
              className={cn(
                'max-w-[88%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed shadow-xs',
                msg.role === 'user'
                  ? 'bg-[#0f4c81] text-white'
                  : 'border border-slate-200 bg-white text-slate-800',
              )}
            >
              <p className="whitespace-pre-wrap break-words">{msg.content}</p>
            </div>
          </div>
        ))}

        {sending ? (
          <div className="flex justify-start">
            <div className="inline-flex items-center gap-2 rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs text-slate-600 shadow-xs">
              <span className="h-2 w-2 animate-pulse rounded-full bg-[#0f4c81]" />
              Thinking about this listing...
            </div>
          </div>
        ) : null}

        <div ref={scrollEndRef} />
      </div>

      <div className="border-t border-slate-200 bg-white p-3.5">
        {error ? (
          <div
            role="alert"
            className="mb-2.5 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
          >
            {error}
          </div>
        ) : null}

        <form onSubmit={handleSubmit} className="space-y-2">
          <div className="flex items-end gap-2">
            <label htmlFor="ai-shopping-assistant-input" className="sr-only">
              Ask a question about this listing
            </label>
            <textarea
              id="ai-shopping-assistant-input"
              rows={2}
              maxLength={AI_ASSISTANT_MAX_MESSAGE_LENGTH}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={sending}
              placeholder="Ask about specs, condition, missing details, or what to check..."
              className="block w-full resize-none rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0f4c81] focus:outline-none disabled:bg-slate-50"
            />
            <Button
              type="submit"
              size="sm"
              loading={sending}
              disabled={!draft.trim() || sending}
              aria-label="Send question to AI Shopping Assistant"
              className="h-10 shrink-0 px-3.5"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
              Send
            </Button>
          </div>
          <div className="flex items-center justify-between text-[11px] text-slate-500">
            <span>AI advice only — always inspect items in person before buying.</span>
            <span>
              {draft.length}/{AI_ASSISTANT_MAX_MESSAGE_LENGTH}
            </span>
          </div>
        </form>
      </div>
    </Card>
  )
}
