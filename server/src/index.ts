import http from 'node:http';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { createApp, createVercelHandler } from './app.js';
import { connectDatabase } from './config/db.js';
import { initSocketServer } from './realtime/socket.js';

dotenv.config({ path: fileURLToPath(new URL('../.env', import.meta.url)) });

const PORT = Number(process.env.PORT) || 5000;
const MONGODB_URI = process.env.MONGODB_URI?.trim();

async function startServer() {
  if (!MONGODB_URI) {
    console.error(
      'Missing MONGODB_URI in server/.env. Add your MongoDB connection string before starting the server.'
    );
    process.exit(1);
  }

  const app = createApp();
  const httpServer = http.createServer(app);
  initSocketServer(httpServer);

  // Start HTTP + Socket.IO server immediately so frontend proxy requests don't hit ECONNREFUSED
  httpServer.listen(PORT, () => {
    console.log(`Express + Socket.IO server listening on http://localhost:${PORT}`);
  });

  try {
    await connectDatabase(MONGODB_URI);
    console.log('Connected to MongoDB');
  } catch (err) {
    console.error('Failed to connect to MongoDB:', err);
    process.exit(1);
  }
}

if (!process.env.VERCEL) {
  void startServer();
}

export default createVercelHandler();
