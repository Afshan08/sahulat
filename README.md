# AuthPortal — Express + MongoDB + React + shadcn/ui

Full-stack TypeScript authentication application with Sign Up, Login, protected Dashboard, and login telemetry (`firstLoggedInAt`, `lastLoggedInAt`, and `lastLoginIp`).

## Structure

- `server/` — Express + TypeScript + Mongoose REST API
- `client/` — Vite + React + TypeScript + Tailwind CSS + shadcn/ui

## Setup

1. Add your MongoDB connection string and Gemini API key to `server/.env`:
   ```env
   PORT=5000
   MONGODB_URI=your-mongodb-connection-string
   JWT_SECRET=your-secret-key
   CLIENT_URL=http://localhost:5173
   GEMINI_API_KEY=your-gemini-api-key
   GEMINI_MODEL=gemini-2.5-flash
   ```

2. Install dependencies (if not already installed):
   ```bash
   npm install
   npm run install:all
   ```

3. Run both backend and frontend in development mode:
   ```bash
   npm run dev
   ```

- Frontend: `http://localhost:5173`
- Backend: `http://localhost:5000`
