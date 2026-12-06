import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Bot,
  Loader2,
  MessageSquare,
  RotateCcw,
  Send,
  User as UserIcon,
  Wrench,
} from 'lucide-react';
import { useLocation } from 'react-router-dom';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/context/AuthContext';
import { resetChatSessionApi, sendChatMessageApi } from '@/lib/api';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  toolsUsed?: string[];
}

const WELCOME_MESSAGE: ChatMessage = {
  id: 'welcome',
  role: 'assistant',
  text: 'Hi! I am the AuthPortal AI support assistant. Ask me about your login history, IP address, registration status, or account rules.',
};

const QUICK_PROMPTS_AUTH = [
  'When did I first and last log in?',
  'What IP address am I logging in from?',
  'How does login tracking work?',
];

const QUICK_PROMPTS_GUEST = [
  'What are the password rules for signup?',
  'How does IP and login time tracking work?',
  'Check server and database status',
];

function createSessionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `sess-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function ChatAssistantDialog() {
  const { user } = useAuth();
  const location = useLocation();

  const [open, setOpen] = useState(false);
  const [sessionId, setSessionId] = useState<string>(() => createSessionId());
  const [messages, setMessages] = useState<ChatMessage[]>([WELCOME_MESSAGE]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending, open]);

  async function submitPrompt(promptText: string) {
    const trimmed = promptText.trim();
    if (!trimmed || sending) return;

    setError(null);
    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      text: trimmed,
    };

    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setSending(true);

    try {
      const data = await sendChatMessageApi({
        message: trimmed,
        sessionId,
        currentPage: location.pathname,
      });

      setMessages((prev) => [
        ...prev,
        {
          id: `assistant-${Date.now()}`,
          role: 'assistant',
          text: data.reply,
          toolsUsed: data.toolsUsed,
        },
      ]);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not reach the AI assistant.'
      );
    } finally {
      setSending(false);
    }
  }

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    void submitPrompt(input);
  }

  async function handleReset() {
    setError(null);
    const oldSessionId = sessionId;
    const nextSessionId = createSessionId();
    setSessionId(nextSessionId);
    setMessages([WELCOME_MESSAGE]);
    try {
      await resetChatSessionApi(oldSessionId);
    } catch {
      // Ignore reset network errors when starting a fresh local session.
    }
  }

  const quickPrompts = user ? QUICK_PROMPTS_AUTH : QUICK_PROMPTS_GUEST;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          size="lg"
          className="fixed bottom-5 right-5 z-40 rounded-full shadow-lg"
        >
          <MessageSquare className="h-4 w-4" />
          AI Support
        </Button>
      </DialogTrigger>

      <DialogContent className="flex h-[min(640px,85vh)] max-w-xl flex-col gap-0 p-0">
        <DialogHeader className="border-b px-5 py-4 pr-12">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-md bg-zinc-900 text-zinc-50">
                <Bot className="h-4 w-4" />
              </div>
              <div className="text-left">
                <DialogTitle className="text-base">
                  Customer Support AI
                </DialogTitle>
                <DialogDescription className="text-xs">
                  Powered by OpenAI Agents SDK &amp; Gemini
                </DialogDescription>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Badge variant="secondary" className="text-[11px]">
                {user ? `Context: ${user.name}` : 'Guest context'}
              </Badge>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                onClick={handleReset}
                title="Reset conversation"
                aria-label="Reset conversation"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        </DialogHeader>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex items-start gap-2.5 ${
                msg.role === 'user' ? 'flex-row-reverse' : ''
              }`}
            >
              <div
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border ${
                  msg.role === 'user'
                    ? 'bg-zinc-900 text-zinc-50 border-zinc-900'
                    : 'bg-zinc-100 text-zinc-800 border-zinc-200'
                }`}
              >
                {msg.role === 'user' ? (
                  <UserIcon className="h-3.5 w-3.5" />
                ) : (
                  <Bot className="h-3.5 w-3.5" />
                )}
              </div>

              <div
                className={`max-w-[82%] space-y-1.5 ${
                  msg.role === 'user' ? 'items-end text-right' : 'items-start'
                }`}
              >
                <div
                  className={`rounded-xl px-3.5 py-2.5 text-sm whitespace-pre-wrap leading-relaxed ${
                    msg.role === 'user'
                      ? 'bg-zinc-900 text-zinc-50'
                      : 'bg-zinc-100 text-zinc-900'
                  }`}
                >
                  {msg.text}
                </div>

                {msg.toolsUsed && msg.toolsUsed.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Wrench className="h-3 w-3 text-muted-foreground" />
                    {msg.toolsUsed.map((toolName) => (
                      <Badge
                        key={toolName}
                        variant="outline"
                        className="font-mono text-[10px] font-normal"
                      >
                        {toolName}
                      </Badge>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))}

          {sending && (
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Thinking and checking tools...
            </div>
          )}

          {messages.length === 1 && !sending && (
            <div className="space-y-2 pt-2">
              <p className="text-xs font-medium text-muted-foreground">
                Try asking:
              </p>
              <div className="flex flex-wrap gap-2">
                {quickPrompts.map((prompt) => (
                  <Button
                    key={prompt}
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-auto whitespace-normal py-1.5 text-left text-xs"
                    onClick={() => void submitPrompt(prompt)}
                  >
                    {prompt}
                  </Button>
                ))}
              </div>
            </div>
          )}

          {error && (
            <Alert variant="destructive">
              <AlertCircle className="h-4 w-4" />
              <AlertDescription className="text-xs">{error}</AlertDescription>
            </Alert>
          )}

          <div ref={scrollEndRef} />
        </div>

        <form
          onSubmit={handleSubmit}
          className="flex items-center gap-2 border-t bg-background px-4 py-3"
        >
          <Input
            placeholder="Ask a question about your account or app..."
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={sending}
            maxLength={2000}
          />
          <Button
            type="submit"
            size="icon"
            disabled={sending || input.trim().length === 0}
            aria-label="Send message"
          >
            {sending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
