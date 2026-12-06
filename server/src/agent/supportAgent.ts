import {
  Agent,
  MemorySession,
  OpenAIChatCompletionsModel,
  Runner,
  setTracingDisabled,
  tool,
  type RunContext,
} from '@openai/agents';
import mongoose from 'mongoose';
import OpenAI from 'openai';
import { z } from 'zod';
import { User } from '../models/User.js';

const GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/openai/';
const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';
const SESSION_TTL_MS = 60 * 60 * 1000;
const MAX_SESSIONS = 500;

// Disable OpenAI platform tracing since requests are routed to Google Gemini.
setTracingDisabled(true);

export interface ChatAgentContext {
  userId: string | null;
  isAuthenticated: boolean;
  userName: string | null;
  userEmail: string | null;
  userRole: string | null;
  walletBalancePkr: number | null;
  requestIp: string;
  currentPage: string;
}

interface FAQEntry {
  id: string;
  topic: string;
  keywords: string[];
  answer: string;
}

const SUPPORT_FAQ: FAQEntry[] = [
  {
    id: 'signup-requirements',
    topic: 'Account Registration & Password Rules',
    keywords: ['signup', 'register', 'create', 'account', 'password', 'rules', 'length', 'name'],
    answer:
      'To create an account on the Sign Up page, provide your full name (at least 2 characters), a valid unique email address, and a password of at least 8 characters. Passwords are hashed with bcrypt before being stored in MongoDB.',
  },
  {
    id: 'login-telemetry',
    topic: 'First Login, Last Login & IP Address Tracking',
    keywords: ['first', 'last', 'login', 'time', 'timestamp', 'ip', 'address', 'tracking', 'telemetry', 'dashboard'],
    answer:
      'Every account tracks firstLoggedInAt, lastLoggedInAt, and lastLoginIp in MongoDB. Your first login timestamp is captured the first time you authenticate and stays fixed, while lastLoggedInAt and lastLoginIp update on every subsequent login and are displayed on your Dashboard.',
  },
  {
    id: 'sessions-cookies',
    topic: 'Sessions, Cookies & Signing Out',
    keywords: ['session', 'cookie', 'jwt', 'logout', 'sign out', 'stay logged in', 'expire'],
    answer:
      'Authentication uses a signed JWT stored in an HTTP-only cookie (auth_token) valid for 7 days. Clicking Sign out on the Dashboard clears that cookie immediately.',
  },
  {
    id: 'troubleshooting-login',
    topic: 'Troubleshooting Login Errors',
    keywords: ['error', 'invalid', 'cannot', 'failed', 'forgot', 'duplicate', 'already exists', '401', '503'],
    answer:
      'If you see "Invalid email or password", verify your email spelling and password. You can ask the assistant to check whether your email is registered. If the server reports a 503 database error, verify that MONGODB_URI is configured and connected.',
  },
];

const sessionStore = new Map<
  string,
  { session: MemorySession; updatedAt: number }
>();

function pruneSessions(): void {
  const now = Date.now();
  for (const [key, entry] of sessionStore.entries()) {
    if (now - entry.updatedAt > SESSION_TTL_MS) {
      sessionStore.delete(key);
    }
  }
  while (sessionStore.size > MAX_SESSIONS) {
    const oldestKey = sessionStore.keys().next().value;
    if (!oldestKey) break;
    sessionStore.delete(oldestKey);
  }
}

export function getOrCreateChatSession(sessionKey: string): MemorySession {
  pruneSessions();
  const existing = sessionStore.get(sessionKey);
  if (existing) {
    existing.updatedAt = Date.now();
    return existing.session;
  }

  const session = new MemorySession({ sessionId: sessionKey });
  sessionStore.set(sessionKey, { session, updatedAt: Date.now() });
  return session;
}

export async function clearChatSession(sessionKey: string): Promise<void> {
  const existing = sessionStore.get(sessionKey);
  if (existing) {
    await existing.session.clearSession();
    sessionStore.delete(sessionKey);
  }
}

const getAccountProfileTool = tool<
  z.ZodObject<{ reason: z.ZodString }>,
  ChatAgentContext
>({
  name: 'get_account_profile',
  description:
    'Look up the currently signed-in customer profile and login telemetry (name, email, firstLoggedInAt, lastLoggedInAt, lastLoginIp) from MongoDB.',
  parameters: z.object({
    reason: z
      .string()
      .describe('Short reason for retrieving the customer account profile.'),
  }),
  async execute(_input, runContext?: RunContext<ChatAgentContext>) {
    const ctx = runContext?.context;
    if (!ctx?.isAuthenticated || !ctx.userId) {
      return JSON.stringify({
        authenticated: false,
        currentRequestIp: ctx?.requestIp ?? 'unknown',
        message: 'The visitor is not currently signed in.',
      });
    }

    if (mongoose.connection.readyState !== 1) {
      return JSON.stringify({
        authenticated: true,
        error: 'Database is currently disconnected.',
      });
    }

    const user = await User.findById(ctx.userId);
    if (!user) {
      return JSON.stringify({
        authenticated: false,
        message: 'No matching user record was found in MongoDB.',
      });
    }

    return JSON.stringify({
      authenticated: true,
      name: user.name,
      email: user.email,
      createdAt: user.createdAt.toISOString(),
      firstLoggedInAt: user.firstLoggedInAt
        ? user.firstLoggedInAt.toISOString()
        : null,
      lastLoggedInAt: user.lastLoggedInAt
        ? user.lastLoggedInAt.toISOString()
        : null,
      lastLoginIp: user.lastLoginIp,
      currentRequestIp: ctx.requestIp,
    });
  },
});

const checkEmailRegistrationTool = tool<
  z.ZodObject<{ email: z.ZodString }>,
  ChatAgentContext
>({
  name: 'check_email_registration',
  description:
    'Check whether an email address already has a registered account in MongoDB without exposing sensitive user data.',
  parameters: z.object({
    email: z
      .string()
      .describe('The email address to check for registration status.'),
  }),
  async execute(input) {
    const normalizedEmail = input.email.trim().toLowerCase();
    if (!normalizedEmail.includes('@')) {
      return JSON.stringify({
        validEmail: false,
        message: 'Provided text is not a valid email address.',
      });
    }

    if (mongoose.connection.readyState !== 1) {
      return JSON.stringify({
        error: 'Database is currently disconnected.',
      });
    }

    const exists = await User.exists({ email: normalizedEmail });
    return JSON.stringify({
      email: normalizedEmail,
      registered: Boolean(exists),
    });
  },
});

const searchSupportFaqTool = tool<
  z.ZodObject<{ query: z.ZodString }>,
  ChatAgentContext
>({
  name: 'search_support_faq',
  description:
    'Search the AuthPortal help knowledge base for rules about signup, password requirements, login tracking, IP logging, cookies, and troubleshooting.',
  parameters: z.object({
    query: z
      .string()
      .describe('Keywords or question to search in the support FAQ.'),
  }),
  async execute(input) {
    const terms = input.query
      .toLowerCase()
      .split(/\s+/)
      .filter((t) => t.length > 1);

    const scored = SUPPORT_FAQ.map((entry) => {
      const haystack = `${entry.topic} ${entry.keywords.join(' ')} ${entry.answer}`.toLowerCase();
      const score = terms.reduce(
        (acc, term) => (haystack.includes(term) ? acc + 1 : acc),
        0
      );
      return { entry, score };
    })
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score)
      .map((item) => ({
        topic: item.entry.topic,
        answer: item.entry.answer,
      }));

    return JSON.stringify({
      matches:
        scored.length > 0
          ? scored
          : SUPPORT_FAQ.map((e) => ({ topic: e.topic, answer: e.answer })),
    });
  },
});

const getSystemStatusTool = tool<
  z.ZodObject<{ reason: z.ZodString }>,
  ChatAgentContext
>({
  name: 'get_system_status',
  description:
    'Check live backend health, MongoDB connection status, current server time, and the caller IP address.',
  parameters: z.object({
    reason: z
      .string()
      .describe('Short reason for checking system status.'),
  }),
  async execute(_input, runContext?: RunContext<ChatAgentContext>) {
    return JSON.stringify({
      serverStatus: 'online',
      databaseStatus:
        mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
      serverTimeUtc: new Date().toISOString(),
      callerIp: runContext?.context?.requestIp ?? 'unknown',
      currentPage: runContext?.context?.currentPage ?? 'unknown',
    });
  },
});

function buildGeminiModel(): OpenAIChatCompletionsModel {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in server/.env.');
  }

  const modelName = process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
  const geminiClient = new OpenAI({
    apiKey,
    baseURL: GEMINI_BASE_URL,
  });

  return new OpenAIChatCompletionsModel(geminiClient, modelName);
}

function createSupportAgent(model: OpenAIChatCompletionsModel) {
  return new Agent<ChatAgentContext>({
    name: 'AuthPortal Support Assistant',
    model,
    instructions: (runContext: RunContext<ChatAgentContext>) => {
      const ctx = runContext.context;
      const authSummary = ctx.isAuthenticated
        ? `The customer is SIGNED IN as "${ctx.userName}" (${ctx.userEmail}), role: ${ctx.userRole}, wallet: Rs. ${ctx.walletBalancePkr ?? 0}.`
        : 'The customer is a GUEST (not signed in yet).';

      return [
        'You are the friendly, concise customer support AI assistant for AuthPortal.',
        authSummary,
        `Current frontend route: ${ctx.currentPage}.`,
        `Current request IP: ${ctx.requestIp}.`,
        '',
        'Guidelines:',
        '- Use `get_account_profile` whenever a signed-in customer asks about their account details, first login time, last login time, or login IP.',
        '- Use `check_email_registration` when a user asks whether an email address is already registered or helps troubleshoot signup/login.',
        '- Use `search_support_faq` when asked about password rules, how login tracking works, cookies, or troubleshooting.',
        '- Use `get_system_status` when asked about server/database connectivity, current time, or their current IP.',
        '- Never invent timestamps, IP addresses, or account records—always call the appropriate tool first.',
        '- Keep answers clear, accurate, and concise.',
      ].join('\n');
    },
    tools: [
      getAccountProfileTool,
      checkEmailRegistrationTool,
      searchSupportFaqTool,
      getSystemStatusTool,
    ],
  });
}

export interface RunChatResult {
  reply: string;
  toolsUsed: string[];
}

export async function runSupportChat(params: {
  message: string;
  sessionKey: string;
  context: ChatAgentContext;
}): Promise<RunChatResult> {
  const model = buildGeminiModel();
  const agent = createSupportAgent(model);
  const runner = new Runner();
  const session = getOrCreateChatSession(params.sessionKey);

  const result = await runner.run(agent, params.message, {
    context: params.context,
    session,
    maxTurns: 6,
  });

  const toolsUsed = new Set<string>();
  for (const item of result.newItems) {
    if (item.type === 'tool_call_item' && 'rawItem' in item) {
      const raw = item.rawItem as { name?: unknown };
      if (typeof raw.name === 'string' && raw.name.length > 0) {
        toolsUsed.add(raw.name);
      }
    }
  }

  const reply =
    typeof result.finalOutput === 'string' && result.finalOutput.trim().length > 0
      ? result.finalOutput.trim()
      : 'I could not generate a response. Please try again.';

  return {
    reply,
    toolsUsed: Array.from(toolsUsed),
  };
}
