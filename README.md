# nodejs-reactjs-chat-frontend

Front end for a realtime end-to-end chat app built with React + Vite and PubNub.

## Live demo
- **App:** https://nodejs-reactjs-chat-frontend.onrender.com  
  _(Free tier: first request may take a few seconds while the backend wakes up.)_
- **API health:** https://nodejs-reactjs-chat-backend.onrender.com/health → `ok`

## Deploy notes

### Frontend (Render Static Site)
- **Repo:** `nodejs-reactjs-chat-frontend`
- **Build Command:** `npm ci; npm run build`
- **Publish Directory:** `dist`
- **Env Vars (Render → Environment)**
  - `VITE_API_BASE_URL=https://nodejs-reactjs-chat-backend.onrender.com`
  - `VITE_PUBNUB_PUBLISH_KEY=<your-publish-key>`
  - `VITE_PUBNUB_SUBSCRIBE_KEY=<your-subscribe-key>`
- **SPA Rewrite:** `/*  →  /index.html` (Action: **Rewrite**)
- **URL:** `https://nodejs-reactjs-chat-frontend.onrender.com`

### Backend (Render Web Service, Node)
- **Repo:** `nodejs-reactjs-chat-backend`
- **Start Command:** `npm start`
- **Env Vars**
  - `NODE_ENV=production`
  - `CORS_ORIGIN=https://nodejs-reactjs-chat-frontend.onrender.com, http://localhost:5173`
  - `PUBNUB_PUBLISH_KEY=<your-publish-key>`
  - `PUBNUB_SUBSCRIBE_KEY=<your-subscribe-key>`
  - `PUBNUB_SECRET_KEY=<your-secret-key>` _(optional but enables Objects writes)_
- **Health:** `GET /health` → `ok`
- **URL:** `https://nodejs-reactjs-chat-backend.onrender.com`

### Smoke test
1. Open the frontend and enter a username.
2. DevTools → Network:
   - `OPTIONS /authenticate` → 204 with correct `access-control-allow-origin`.
   - `POST /authenticate` → 200 with `{ user: … }`.
3. Send a message in **#General** and see it appear.

---

Currently, two official Vite plugins are available:
- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses Babel for Fast Refresh
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses SWC for Fast Refresh

## Expanding the ESLint configuration
If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and [`typescript-eslint`](https://typescript-eslint.io) in your project.
