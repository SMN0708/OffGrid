# OffGrid

[![Live Demo](https://img.shields.io/badge/Live_Demo-Launch_OffGrid-00C853?style=for-the-badge&logo=vercel&logoColor=white)](https://off-grid-pied.vercel.app/)

Interactive incident simulator and visual debugging sandbox for learning how real backend systems fail—and how to fix them safely.

---

## 1. Overview & Problem Statement

OffGrid is an interactive incident simulator and visual training sandbox built for beginners—including 1st-year CS students, bootcamp learners, and entry-level IT support trainees. Users investigate realistic production outages, run real CLI commands in a safe sandbox, inspect live logs, and patch faulty code while watching how the whole system responds.

Beginners learning terminals and backend systems often guess commands blindly without understanding how servers, caches, and databases affect each other. In real systems, those blind guesses turn small slowdowns into bigger crashes. OffGrid fixes this by making cause-and-effect visible before and after every command.

---

## 2. Target Audience

- **1st- and 2nd-year CS/IT students** learning Linux CLI and debugging basics.
- **Coding bootcamp and self-taught beginners** building their first backends.
- **Entry-level IT support trainees** transitioning into junior cloud or sysadmin roles.

---

## 3. Unique Selling Points (USPs)

- **Predict Before You Run:** Requires users to choose what they expect a command to do before running it, building careful debugging habits instead of blind trial-and-error.
- **Live Visual Blast-Radius Map:** Displays live traffic flowing across `Users → Edge → Pods → Cache → DB` so beginners can see where a bottleneck forms and preview what a command will affect.
- **Real Sandboxed Workspace:** Executes real Linux and Git commands safely inside an isolated temporary workspace with live code editing and automated test verification.

---

## 4. Core Features

- **Pre-Execution Prediction Gate:** Predict latency, error rate, and blast-radius impact before executing any command—including a neutral option for basic workspace navigation.
- **Interactive Architecture Canvas:** Click or hover failing logs to highlight broken nodes, click any node to inspect its source file in the terminal, and preview command impact badges before hitting Enter.
- **Stateful Terminal & Node `vm` Test Runner:** Run real OS and Git commands (`ls`, `cd`, `cat`, `git diff`, `ipconfig`) inside a jailed per-session workspace, patch buggy code inline, and verify fixes with live `npm test` latency benchmarks.
- **Calibration Score & Shareable Lab Reports:** Scores prediction accuracy across every step, saves user-bound runs via Supabase Auth, and creates permanent `/report/[id]` links alongside a Top 5 Global Leaderboard.

---

## 5. Tech Stack

- **Frontend:** Next.js (App Router), React, TypeScript, Tailwind CSS, Custom Interactive SVG Canvas
- **Execution & Simulation Engine:** Node.js (`child_process` isolated `/tmp` sandbox + `vm` code benchmark runner), Fine-tuned Qwen2.5-Coder-3B (`kiawebutkiawer/offgrid-terminal-sim`) with deterministic physics fallback
- **Database & Auth:** Supabase (PostgreSQL + Row Level Security + Email/Password Auth)
- **Deployment:** Vercel

---

## 6. Quick Local Setup

1. **Clone the repository**
   ```bash
   git clone <your-repo-url>
   cd OffGrid
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Configure environment variables** — create `.env.local` in the project root (server-only, never exposed to browser JS):
   ```env
   SUPABASE_URL=your_supabase_project_url
   SUPABASE_ANON_KEY=your_supabase_anon_key
   ```

4. **Start the development server**
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000) in your browser.
