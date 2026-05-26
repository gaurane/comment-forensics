# COMMENT::FORENSICS

A cyberpunk forensic terminal that detects fake YouTube comments — genuine humans, AI-generated, bots, or covert promo — using Claude.

## Quick start

Already set up? Just run:
```
npm run dev
```
Then open http://localhost:5173 → click **LOAD SAMPLES** → click **INITIATE SCAN**.

To stop the server: press `Ctrl+C` in the terminal (or `kill <pid>` if it's backgrounded).

First time on this machine? Follow the 4 setup steps below.

## Setup (4 steps)

### 1. Install Node.js
Download from https://nodejs.org (the LTS version). Verify install:
```
node --version
```

### 2. Install dependencies
Open a terminal in this folder and run:
```
npm install
```
This downloads everything (~1-2 min).

### 3. Add your Anthropic API key
- Get a key from https://console.anthropic.com/settings/keys (free $5 credit on signup)
- Rename `.env.local.example` → `.env.local`
- Open `.env.local` and replace the placeholder with your real key:
  ```
  VITE_ANTHROPIC_API_KEY=sk-ant-api03-actual-key-here
  ```
- ⚠️ Make sure there's NO trailing space, newline, or quotes around the key.

### 4. Run it
```
npm run dev
```
The browser should auto-open at http://localhost:5173. If not, open it manually.

---

## How to use

1. Click **LOAD SAMPLES** to populate with example comments (or paste your own — one per line)
2. Click **INITIATE SCAN**
3. Watch the classifier process each comment and reveal verdicts

---

## Troubleshooting

**"NO API KEY DETECTED" banner shows up**
- Your `.env.local` file is missing or named wrong
- The variable name MUST start with `VITE_` (Vite requirement)
- Restart `npm run dev` after editing the file — env vars load on startup

**"The string did not match the expected pattern"**
- Trailing newline or whitespace in the API key — re-copy it carefully
- Or the key has invisible characters from copy-paste

**HTTP 401**
- Wrong key, or the key was revoked

**HTTP 429**
- Rate limit / out of credits — check your Anthropic console

**HTTP 400 with "model" error**
- The model name in `src/App.jsx` (line ~127) needs updating. Latest stable: `claude-sonnet-4-5-20250929`. Check https://docs.claude.com/en/docs/about-claude/models for current list.

---

## Security note

This app puts your API key in client-side JS. Anyone with browser dev tools can see it. **Never deploy this publicly with the key embedded.** For local personal use it's fine. For deployment, build a tiny backend (Express, Cloudflare Worker) that holds the key and proxies the request.

---

## Folder structure

```
comment-forensics/
├── index.html              # HTML entry
├── package.json            # Dependencies
├── vite.config.js          # Vite config
├── tailwind.config.js      # Tailwind config
├── postcss.config.js       # PostCSS config
├── .env.local.example      # → rename to .env.local and add your key
├── .gitignore
└── src/
    ├── main.jsx            # React entry
    ├── App.jsx             # Main app + UI + Claude API call
    └── index.css           # Tailwind base
```
