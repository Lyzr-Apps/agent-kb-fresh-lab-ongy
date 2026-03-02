'use client'

import React, { useState, useRef, useEffect, useCallback } from 'react'
import { callAIAgent } from '@/lib/aiAgent'
import { KnowledgeBaseUpload } from '@/components/KnowledgeBaseUpload'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTrigger, DialogTitle } from '@/components/ui/dialog'
import { cn } from '@/lib/utils'
import { Send, FileUp, ChevronDown, ChevronUp, RefreshCw, Database, Bot, User, Loader2 } from 'lucide-react'

const AGENT_ID = '69a55044197f493b18f1ab25'
const RAG_ID = '69a5503800c2d274880f8d97'

const THEME_VARS = {
  '--background': '0 0% 4%',
  '--foreground': '0 0% 95%',
  '--card': '0 0% 6%',
  '--card-foreground': '0 0% 95%',
  '--primary': '0 0% 95%',
  '--primary-foreground': '0 0% 9%',
  '--secondary': '0 0% 12%',
  '--muted': '0 0% 15%',
  '--muted-foreground': '0 0% 60%',
  '--accent': '0 0% 18%',
  '--border': '0 0% 15%',
  '--input': '0 0% 20%',
  '--ring': '0 0% 60%',
} as React.CSSProperties

interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  sources?: string[]
  timestamp: Date
  error?: boolean
}

// --- ErrorBoundary ---
class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; error: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props)
    this.state = { hasError: false, error: '' }
  }
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error: error.message }
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-background text-foreground">
          <div className="text-center p-8 max-w-md">
            <h2 className="text-xl font-semibold mb-2">Something went wrong</h2>
            <p className="text-muted-foreground mb-4 text-sm">{this.state.error}</p>
            <button
              onClick={() => this.setState({ hasError: false, error: '' })}
              className="px-4 py-2 bg-primary text-primary-foreground rounded-sm text-sm"
            >
              Try again
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

// --- Markdown renderer ---
function formatInline(text: string) {
  const parts = text.split(/\*\*(.*?)\*\*/g)
  if (parts.length === 1) return text
  return parts.map((part, i) =>
    i % 2 === 1 ? (
      <strong key={i} className="font-semibold">
        {part}
      </strong>
    ) : (
      part
    )
  )
}

function renderMarkdown(text: string) {
  if (!text) return null
  return (
    <div className="space-y-1.5">
      {text.split('\n').map((line, i) => {
        if (line.startsWith('### '))
          return (
            <h4 key={i} className="font-semibold text-sm mt-3 mb-1 text-foreground">
              {line.slice(4)}
            </h4>
          )
        if (line.startsWith('## '))
          return (
            <h3 key={i} className="font-semibold text-base mt-3 mb-1 text-foreground">
              {line.slice(3)}
            </h3>
          )
        if (line.startsWith('# '))
          return (
            <h2 key={i} className="font-bold text-lg mt-4 mb-2 text-foreground">
              {line.slice(2)}
            </h2>
          )
        if (line.startsWith('- ') || line.startsWith('* '))
          return (
            <li key={i} className="ml-4 list-disc text-sm leading-relaxed">
              {formatInline(line.slice(2))}
            </li>
          )
        if (/^\d+\.\s/.test(line))
          return (
            <li key={i} className="ml-4 list-decimal text-sm leading-relaxed">
              {formatInline(line.replace(/^\d+\.\s/, ''))}
            </li>
          )
        if (!line.trim()) return <div key={i} className="h-1" />
        return (
          <p key={i} className="text-sm leading-relaxed">
            {formatInline(line)}
          </p>
        )
      })}
    </div>
  )
}

// --- Typing indicator ---
function TypingIndicator() {
  return (
    <div className="flex items-start gap-3 px-4 py-3">
      <div className="w-7 h-7 rounded-sm bg-secondary flex items-center justify-center flex-shrink-0 mt-0.5">
        <Bot className="w-4 h-4 text-muted-foreground" />
      </div>
      <div className="bg-secondary rounded-sm px-4 py-3">
        <div className="flex items-center gap-1.5">
          <span className="w-1.5 h-1.5 rounded-full bg-muted-foreground animate-bounce" style={{ animationDelay: '0ms' }} />
          <span className="w-1.5 h-1.5 rounded-full bg-muted-foreground animate-bounce" style={{ animationDelay: '150ms' }} />
          <span className="w-1.5 h-1.5 rounded-full bg-muted-foreground animate-bounce" style={{ animationDelay: '300ms' }} />
        </div>
      </div>
    </div>
  )
}

// --- Source references ---
function SourceReferences({ sources }: { sources: string[] }) {
  const [expanded, setExpanded] = useState(false)
  if (!Array.isArray(sources) || sources.length === 0) return null
  return (
    <div className="mt-2">
      <button
        onClick={() => setExpanded(!expanded)}
        className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors tracking-wide"
      >
        <Database className="w-3 h-3" />
        <span>{sources.length} source{sources.length !== 1 ? 's' : ''}</span>
        {expanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
      </button>
      {expanded && (
        <div className="mt-2 space-y-1.5 pl-1">
          {sources.map((source, idx) => (
            <div key={idx} className="text-xs text-muted-foreground border-l border-border pl-3 py-1 leading-relaxed">
              {source}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

// --- Chat message bubble ---
function ChatBubble({ message }: { message: ChatMessage }) {
  const isUser = message.role === 'user'
  const [ts, setTs] = useState('')

  useEffect(() => {
    setTs(
      new Date(message.timestamp).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      })
    )
  }, [message.timestamp])

  return (
    <div className={cn('flex items-start gap-3 px-4 py-3', isUser ? 'flex-row-reverse' : 'flex-row')}>
      <div className={cn('w-7 h-7 rounded-sm flex items-center justify-center flex-shrink-0 mt-0.5', isUser ? 'bg-primary' : 'bg-secondary')}>
        {isUser ? (
          <User className="w-4 h-4 text-primary-foreground" />
        ) : (
          <Bot className="w-4 h-4 text-muted-foreground" />
        )}
      </div>
      <div className={cn('max-w-[75%] space-y-1', isUser ? 'items-end' : 'items-start')}>
        <div className={cn('rounded-sm px-4 py-3', isUser ? 'bg-primary text-primary-foreground' : 'bg-secondary text-secondary-foreground', message.error && 'border border-destructive')}>
          {message.error ? (
            <p className="text-sm text-destructive-foreground">{message.content}</p>
          ) : isUser ? (
            <p className="text-sm leading-relaxed whitespace-pre-wrap">{message.content}</p>
          ) : (
            renderMarkdown(message.content)
          )}
        </div>
        {!isUser && Array.isArray(message.sources) && message.sources.length > 0 && (
          <SourceReferences sources={message.sources} />
        )}
        <span className={cn('text-[10px] text-muted-foreground tracking-wide block', isUser ? 'text-right' : 'text-left')}>
          {ts}
        </span>
      </div>
    </div>
  )
}

// --- Sample data ---
const SAMPLE_MESSAGES: ChatMessage[] = [
  {
    id: 'sample-1',
    role: 'user',
    content: 'What are the key features of the product?',
    timestamp: new Date(Date.now() - 120000),
  },
  {
    id: 'sample-2',
    role: 'assistant',
    content: '## Key Features\n\nBased on the documentation, here are the main features:\n\n1. **Real-time collaboration** - Multiple users can work simultaneously on the same document\n2. **Advanced analytics** - Built-in dashboards with customizable metrics\n3. **API integration** - RESTful APIs for seamless third-party connections\n\n### Additional Highlights\n\n- Automated workflow management\n- Role-based access control\n- End-to-end encryption for data security',
    sources: [
      'product-overview.pdf - Section 2: Core Features',
      'release-notes-v3.docx - Feature Summary',
    ],
    timestamp: new Date(Date.now() - 100000),
  },
  {
    id: 'sample-3',
    role: 'user',
    content: 'How does the API authentication work?',
    timestamp: new Date(Date.now() - 80000),
  },
  {
    id: 'sample-4',
    role: 'assistant',
    content: 'The API uses **OAuth 2.0** for authentication. Here is how it works:\n\n1. Register your application to obtain a client ID and secret\n2. Request an access token using the `/auth/token` endpoint\n3. Include the token in the `Authorization` header as `Bearer <token>`\n\nTokens expire after **1 hour** and can be refreshed using the refresh token flow.\n\n- Rate limit: 1000 requests per minute\n- All endpoints require HTTPS',
    sources: [
      'api-documentation.pdf - Authentication Guide',
      'security-whitepaper.pdf - Section 4.2',
      'developer-quickstart.txt - Step 3: Authentication',
    ],
    timestamp: new Date(Date.now() - 60000),
  },
]

// --- Main page ---
export default function Page() {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content: 'Hi! Ask me anything about your documents.',
      timestamp: new Date(),
    },
  ])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [useSample, setUseSample] = useState(false)
  const [activeAgentId, setActiveAgentId] = useState<string | null>(null)
  const [sessionId] = useState(() => {
    if (typeof window !== 'undefined' && window.crypto?.randomUUID) {
      return window.crypto.randomUUID()
    }
    return 'session-' + Math.random().toString(36).substring(2, 15)
  })
  const scrollRef = useRef<HTMLDivElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  const displayMessages = useSample ? SAMPLE_MESSAGES : messages

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight
    }
  }, [displayMessages, loading])

  const handleSend = useCallback(async () => {
    const trimmed = input.trim()
    if (!trimmed || loading) return

    const userMsg: ChatMessage = {
      id: 'msg-' + Date.now(),
      role: 'user',
      content: trimmed,
      timestamp: new Date(),
    }

    setMessages(prev => [...prev, userMsg])
    setInput('')
    setLoading(true)
    setActiveAgentId(AGENT_ID)

    if (textareaRef.current) {
      textareaRef.current.style.height = '28px'
    }

    try {
      const result = await callAIAgent(trimmed, AGENT_ID, { session_id: sessionId })

      if (result.success) {
        const agentResult = result?.response?.result
        let parsed = agentResult
        if (typeof agentResult === 'string') {
          try {
            parsed = JSON.parse(agentResult)
          } catch {
            parsed = { answer: agentResult, sources: [] }
          }
        }

        const answer = parsed?.answer || parsed?.text || parsed?.message || ''
        const sources = Array.isArray(parsed?.sources) ? parsed.sources : []

        const assistantMsg: ChatMessage = {
          id: 'msg-' + Date.now() + '-r',
          role: 'assistant',
          content: answer || 'I could not find an answer in the knowledge base.',
          sources,
          timestamp: new Date(),
        }
        setMessages(prev => [...prev, assistantMsg])
      } else {
        const errorMsg: ChatMessage = {
          id: 'msg-' + Date.now() + '-e',
          role: 'assistant',
          content: 'Something went wrong. Please try again.',
          timestamp: new Date(),
          error: true,
        }
        setMessages(prev => [...prev, errorMsg])
      }
    } catch {
      const errorMsg: ChatMessage = {
        id: 'msg-' + Date.now() + '-ex',
        role: 'assistant',
        content: 'A network error occurred. Please check your connection and try again.',
        timestamp: new Date(),
        error: true,
      }
      setMessages(prev => [...prev, errorMsg])
    } finally {
      setLoading(false)
      setActiveAgentId(null)
    }
  }, [input, loading, sessionId])

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSend()
    }
  }

  const handleRetry = useCallback(() => {
    const lastUserIdx = [...messages].reverse().findIndex(m => m.role === 'user')
    if (lastUserIdx === -1) return
    const lastUser = messages[messages.length - 1 - lastUserIdx]
    setMessages(prev => prev.filter(m => !m.error))
    setInput(lastUser?.content ?? '')
  }, [messages])

  const handleTextareaChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInput(e.target.value)
    const el = e.target
    el.style.height = '28px'
    el.style.height = Math.min(el.scrollHeight, 160) + 'px'
  }

  const lastMessage = displayMessages[displayMessages.length - 1]
  const showRetry = lastMessage?.error === true

  return (
    <ErrorBoundary>
      <div style={THEME_VARS} className="h-screen bg-background text-foreground flex flex-col font-sans">
        {/* Header */}
        <header className="h-12 border-b border-border flex items-center justify-between px-4 flex-shrink-0 bg-card">
          <div className="flex items-center gap-2">
            <Database className="w-4 h-4 text-muted-foreground" />
            <h1 className="text-sm font-medium tracking-wide">Knowledge Base</h1>
          </div>
          <div className="flex items-center gap-3">
            {/* Sample data toggle */}
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <span className="text-xs text-muted-foreground tracking-wide">Sample Data</span>
              <button
                role="switch"
                aria-checked={useSample}
                onClick={() => setUseSample(!useSample)}
                className={cn('relative inline-flex h-5 w-9 items-center rounded-full transition-colors', useSample ? 'bg-foreground' : 'bg-muted')}
              >
                <span className={cn('inline-block h-3.5 w-3.5 transform rounded-full bg-background transition-transform', useSample ? 'translate-x-[18px]' : 'translate-x-[3px]')} />
              </button>
            </label>
            {/* Upload dialog */}
            <Dialog>
              <DialogTrigger asChild>
                <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-foreground">
                  <FileUp className="w-4 h-4" />
                </Button>
              </DialogTrigger>
              <DialogContent className="max-w-lg bg-card border-border">
                <DialogTitle className="text-sm font-medium tracking-wide">Upload Documents</DialogTitle>
                <KnowledgeBaseUpload ragId={RAG_ID} />
              </DialogContent>
            </Dialog>
          </div>
        </header>

        {/* Chat area */}
        <div ref={scrollRef} className="flex-1 overflow-y-auto">
          <div className="max-w-2xl mx-auto py-4">
            {displayMessages.map(msg => (
              <ChatBubble key={msg.id} message={msg} />
            ))}
            {loading && <TypingIndicator />}
            {showRetry && !useSample && (
              <div className="flex justify-center py-2">
                <button
                  onClick={handleRetry}
                  className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Retry</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Input bar */}
        <div className="border-t border-border flex-shrink-0 bg-card">
          <div className="max-w-2xl mx-auto px-4 py-3">
            <div className="flex items-end gap-2 bg-secondary rounded-sm border border-border px-3 py-2">
              <textarea
                ref={textareaRef}
                value={input}
                onChange={handleTextareaChange}
                onKeyDown={handleKeyDown}
                placeholder="Ask a question..."
                rows={1}
                disabled={useSample}
                className="flex-1 bg-transparent text-sm text-foreground placeholder:text-muted-foreground resize-none outline-none leading-relaxed min-h-[28px] max-h-[160px] py-1"
                style={{ height: '28px' }}
              />
              <Button
                variant="ghost"
                size="icon"
                onClick={handleSend}
                disabled={!input.trim() || loading || useSample}
                className="h-8 w-8 text-muted-foreground hover:text-foreground flex-shrink-0"
              >
                {loading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
              </Button>
            </div>
            <p className="text-[10px] text-muted-foreground mt-1.5 text-center tracking-wide">
              Shift+Enter for new line
            </p>
          </div>
        </div>

        {/* Agent status */}
        <div className="border-t border-border px-4 py-2 flex-shrink-0 bg-card">
          <div className="max-w-2xl mx-auto flex items-center gap-3">
            <div className="flex items-center gap-2">
              <div className={cn('w-1.5 h-1.5 rounded-full', activeAgentId ? 'bg-green-500 animate-pulse' : 'bg-muted-foreground')} />
              <span className="text-[10px] text-muted-foreground tracking-wide font-mono">
                KB Chat Agent
              </span>
            </div>
            <span className="text-[10px] text-muted-foreground tracking-wide">
              {activeAgentId ? 'Processing...' : 'Ready'}
            </span>
          </div>
        </div>
      </div>
    </ErrorBoundary>
  )
}
