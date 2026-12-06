import { Router, type Request } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import {
  clearChatSession,
  runSupportChat,
  type ChatAgentContext,
} from '../agent/supportAgent.js';
import { extractAuthToken } from '../middleware/authMiddleware.js';
import { User } from '../models/User.js';
import { verifyAuthToken } from '../utils/auth.js';
import { getClientIp } from '../utils/ip.js';

const router = Router();

const chatMessageSchema = z.object({
  message: z
    .string()
    .trim()
    .min(1, 'Please enter a message.')
    .max(2000, 'Message must be 2000 characters or fewer.'),
  sessionId: z
    .string()
    .trim()
    .min(4)
    .max(100)
    .default('default-session'),
  currentPage: z.string().trim().max(100).default('/'),
});

const resetSessionSchema = z.object({
  sessionId: z.string().trim().min(4).max(100).default('default-session'),
});

async function resolveChatContext(
  req: Request,
  currentPage: string
): Promise<ChatAgentContext> {
  const requestIp = getClientIp(req);
  const token = extractAuthToken(req);

  if (!token) {
    return {
      userId: null,
      isAuthenticated: false,
      userName: null,
      userEmail: null,
      userRole: null,
      walletBalancePkr: null,
      requestIp,
      currentPage,
    };
  }

  try {
    const payload = verifyAuthToken(token);
    if (mongoose.connection.readyState === 1) {
      const user = await User.findById(payload.userId);
      if (user) {
        return {
          userId: user._id.toString(),
          isAuthenticated: true,
          userName: user.name,
          userEmail: user.email,
          userRole: user.role,
          walletBalancePkr: user.walletBalancePkr,
          requestIp,
          currentPage,
        };
      }
    }
  } catch {
    // Fall back to guest context when cookie is absent or expired.
  }

  return {
    userId: null,
    isAuthenticated: false,
    userName: null,
    userEmail: null,
    userRole: null,
    walletBalancePkr: null,
    requestIp,
    currentPage,
  };
}

function buildSessionKey(ctx: ChatAgentContext, sessionId: string): string {
  const scope = ctx.userId ? `user:${ctx.userId}` : `guest:${ctx.requestIp}`;
  return `${scope}:${sessionId}`;
}

router.post('/', async (req, res) => {
  try {
    const parsed = chatMessageSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        message: parsed.error.issues[0]?.message || 'Invalid chat request.',
      });
      return;
    }

    if (!process.env.GEMINI_API_KEY?.trim()) {
      res.status(503).json({
        message:
          'GEMINI_API_KEY is missing in server/.env. Add your Gemini API key to enable the AI assistant.',
      });
      return;
    }

    const { message, sessionId, currentPage } = parsed.data;
    const context = await resolveChatContext(req, currentPage);
    const sessionKey = buildSessionKey(context, sessionId);

    const { reply, toolsUsed } = await runSupportChat({
      message,
      sessionKey,
      context,
    });

    res.json({
      reply,
      sessionId,
      toolsUsed,
      contextSummary: {
        isAuthenticated: context.isAuthenticated,
        userName: context.userName,
      },
    });
  } catch (err) {
    console.error('AI chat error:', err);
    const errorMessage =
      err instanceof Error ? err.message : 'Failed to get AI response.';
    res.status(502).json({
      message: `AI assistant error: ${errorMessage}`,
    });
  }
});

router.post('/reset', async (req, res, next) => {
  try {
    const parsed = resetSessionSchema.safeParse(req.body);
    const sessionId = parsed.success ? parsed.data.sessionId : 'default-session';
    const context = await resolveChatContext(req, '/');
    const sessionKey = buildSessionKey(context, sessionId);
    await clearChatSession(sessionKey);
    res.json({ message: 'Chat history cleared.' });
  } catch (err) {
    next(err);
  }
});

export default router;
