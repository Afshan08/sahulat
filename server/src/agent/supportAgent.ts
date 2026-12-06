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
import {
  Booking,
  BookingHistory,
  CustomerRequest,
  Policy,
  Provider,
  Service,
  User,
} from '../models/index.js';

const GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/openai/';
const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';
const SESSION_TTL_MS = 60 * 60 * 1000;
const MAX_SESSIONS = 500;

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

const FALLBACK_FAQ = [
  {
    topic: 'Account Registration & Password Rules',
    answer:
      'Sign up with your name, unique email, and a password of at least 8 characters. Admin registration requires a valid invite code.',
  },
  {
    topic: 'Booking Lifecycle & Tracking Numbers',
    answer:
      'Bookings get a unique ID like SH-2026-0001 and move strictly through Requested -> Accepted -> On the way -> In Progress -> Completed (or Cancelled). Every change is permanently logged in bookingHistory.',
  },
  {
    topic: 'Sahulat Wallet & Idempotent Payments',
    answer:
      'Customers start with Rs. 10,000 in their Sahulat Wallet. Payments use unique idempotency keys so retries never charge twice.',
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
    'Look up the signed-in user profile, role, Sahulat Wallet balance, and login telemetry from MongoDB.',
  parameters: z.object({
    reason: z
      .string()
      .describe('Short reason for retrieving the user account profile.'),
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
      role: user.role,
      walletBalancePkr: user.walletBalancePkr,
      area: user.area,
      city: user.city,
      firstLoggedInAt: user.firstLoggedInAt?.toISOString() ?? null,
      lastLoggedInAt: user.lastLoggedInAt?.toISOString() ?? null,
      lastLoginIp: user.lastLoginIp,
      currentRequestIp: ctx.requestIp,
    });
  },
});

const listAvailableServicesTool = tool<
  z.ZodObject<{ category: z.ZodString }>,
  ChatAgentContext
>({
  name: 'list_available_services',
  description:
    'List active Sahulat services and PKR price ranges from MongoDB. Pass "all" for all categories or a specific category like "Plumbing".',
  parameters: z.object({
    category: z
      .string()
      .describe('Service category filter or "all" to list all active services.'),
  }),
  async execute(input) {
    if (mongoose.connection.readyState !== 1) {
      return JSON.stringify({ error: 'Database is currently disconnected.' });
    }

    const filter: Record<string, unknown> = { isActive: true };
    if (input.category.trim().toLowerCase() !== 'all') {
      filter.category = { $regex: input.category.trim(), $options: 'i' };
    }

    const services = await Service.find(filter)
      .select('category serviceName minPricePkr maxPricePkr description')
      .sort({ category: 1, serviceName: 1 })
      .limit(20);

    return JSON.stringify({ services });
  },
});

const lookupBookingTool = tool<
  z.ZodObject<{ trackingNumber: z.ZodString }>,
  ChatAgentContext
>({
  name: 'lookup_booking',
  description:
    'Look up a Sahulat booking by tracking number (e.g. SH-2026-0001) and its status history, respecting user ownership and role.',
  parameters: z.object({
    trackingNumber: z
      .string()
      .describe('Booking tracking number such as SH-2026-0001.'),
  }),
  async execute(input, runContext?: RunContext<ChatAgentContext>) {
    const ctx = runContext?.context;
    if (!ctx?.isAuthenticated || !ctx.userId) {
      return JSON.stringify({
        error: 'Please sign in to look up booking details.',
      });
    }

    if (mongoose.connection.readyState !== 1) {
      return JSON.stringify({ error: 'Database is currently disconnected.' });
    }

    const booking = await Booking.findOne({
      trackingNumber: input.trackingNumber.trim().toUpperCase(),
    })
      .populate('serviceId', 'category serviceName')
      .populate('providerId', 'providerName userId contactPhone');

    if (!booking) {
      return JSON.stringify({ found: false, message: 'Booking not found.' });
    }

    if (ctx.userRole === 'customer' && booking.customerId.toString() !== ctx.userId) {
      return JSON.stringify({
        error: 'Access denied: you can only view your own bookings.',
      });
    }

    if (ctx.userRole === 'provider') {
      const myProvider = await Provider.findOne({ userId: ctx.userId });
      if (!myProvider || booking.providerId._id.toString() !== myProvider._id.toString()) {
        return JSON.stringify({
          error: 'Access denied: this booking is not assigned to you.',
        });
      }
    }

    const history = await BookingHistory.find({ bookingId: booking._id })
      .select('oldStatus newStatus note changedAt')
      .sort({ changedAt: 1 });

    return JSON.stringify({
      found: true,
      trackingNumber: booking.trackingNumber,
      status: booking.status,
      paymentStatus: booking.paymentStatus,
      refundEligible: booking.refundEligible,
      quotedPricePkr: booking.quotedPricePkr,
      area: booking.area,
      scheduledFor: booking.scheduledFor.toISOString(),
      service: booking.serviceId,
      provider: booking.providerId,
      history,
    });
  },
});

const createSupportTicketTool = tool<
  z.ZodObject<{
    subject: z.ZodString;
    message: z.ZodString;
    bookingTrackingId: z.ZodString;
  }>,
  ChatAgentContext
>({
  name: 'create_support_ticket',
  description:
    'Save a Customer Request / support ticket into MongoDB for the Sahulat support team. Pass "none" for bookingTrackingId if not tied to a booking.',
  parameters: z.object({
    subject: z.string().describe('Short subject line for the support ticket.'),
    message: z.string().describe('Detailed description of the customer issue.'),
    bookingTrackingId: z
      .string()
      .describe('Related booking tracking ID (e.g. SH-2026-0001) or "none".'),
  }),
  async execute(input, runContext?: RunContext<ChatAgentContext>) {
    const ctx = runContext?.context;
    if (!ctx?.isAuthenticated || !ctx.userId || !ctx.userEmail || !ctx.userName) {
      return JSON.stringify({
        error: 'Please sign in first so I can attach your account to a support ticket.',
      });
    }

    if (mongoose.connection.readyState !== 1) {
      return JSON.stringify({ error: 'Database is currently disconnected.' });
    }

    const tracking =
      input.bookingTrackingId.trim().toLowerCase() === 'none'
        ? null
        : input.bookingTrackingId.trim().toUpperCase();

    const linkedBooking = tracking
      ? await Booking.findOne({ trackingNumber: tracking })
      : null;

    const ticket = await CustomerRequest.create({
      customerName: ctx.userName,
      email: ctx.userEmail,
      bookingTrackingId: tracking,
      bookingId: linkedBooking?._id ?? null,
      userId: ctx.userId,
      subject: input.subject.trim(),
      message: input.message.trim(),
      submittedAt: new Date(),
    });

    return JSON.stringify({
      created: true,
      ticketId: ticket._id.toString(),
      status: ticket.status,
      bookingTrackingId: ticket.bookingTrackingId,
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
      return JSON.stringify({ error: 'Database is currently disconnected.' });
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
    'Search Sahulat policies and FAQs (stored in MongoDB policies collection) for booking lifecycle, refunds, provider verification, and wallet rules.',
  parameters: z.object({
    query: z
      .string()
      .describe('Keywords or question to search in Sahulat policies and FAQs.'),
  }),
  async execute(input) {
    const terms = input.query
      .toLowerCase()
      .split(/\s+/)
      .filter((t) => t.length > 1);

    let entries = FALLBACK_FAQ;
    if (mongoose.connection.readyState === 1) {
      const dbPolicies = await Policy.find({ isPublished: true }).select(
        'title content'
      );
      if (dbPolicies.length > 0) {
        entries = dbPolicies.map((p) => ({
          topic: p.title,
          answer: p.content,
        }));
      }
    }

    const scored = entries
      .map((entry) => {
        const haystack = `${entry.topic} ${entry.answer}`.toLowerCase();
        const score = terms.reduce(
          (acc, term) => (haystack.includes(term) ? acc + 1 : acc),
          0
        );
        return { entry, score };
      })
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score)
      .map((item) => item.entry);

    return JSON.stringify({
      matches: scored.length > 0 ? scored : entries,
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
    reason: z.string().describe('Short reason for checking system status.'),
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
    name: 'Sahulat Support Assistant',
    model,
    instructions: (runContext: RunContext<ChatAgentContext>) => {
      const ctx = runContext.context;
      const authSummary = ctx.isAuthenticated
        ? `The user is SIGNED IN as "${ctx.userName}" (${ctx.userEmail}), role: ${ctx.userRole}, wallet: Rs. ${ctx.walletBalancePkr ?? 0}.`
        : 'The visitor is a GUEST (not signed in yet).';

      return [
        'You are the helpful customer support AI assistant for Sahulat Services Marketplace.',
        authSummary,
        `Current frontend route: ${ctx.currentPage}.`,
        `Current request IP: ${ctx.requestIp}.`,
        '',
        'Guidelines:',
        '- Use `get_account_profile` for account details, wallet balance, role, or login timestamps/IP.',
        '- Use `list_available_services` when asked what services Sahulat offers or their PKR price ranges.',
        '- Use `lookup_booking` when asked about a booking tracking number like SH-2026-0001.',
        '- Use `create_support_ticket` when a signed-in customer wants to file a support/refund issue.',
        '- Use `check_email_registration` when troubleshooting whether an email is already registered.',
        '- Use `search_support_faq` for platform rules (cancellation, refunds, verification, wallet idempotency).',
        '- Use `get_system_status` for backend/MongoDB health or current IP.',
        '- Never fabricate database IDs, timestamps, or prices—always call the relevant tool first.',
      ].join('\n');
    },
    tools: [
      getAccountProfileTool,
      listAvailableServicesTool,
      lookupBookingTool,
      createSupportTicketTool,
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
