# 💼 ApplyOps

> **One search across every board. One click to tailor your CV. One place to track it all.**
> 
> *Your ironman suit for job hunting. You still apply to every job yourself. ApplyOps just makes you ten times faster.*

---

## 🧭 System Flow Diagram

The application operates as an orchestrator that triggers target-specific scrapers, processes the scraped details through AI services, and updates the application tracker dashboard in real-time.

```mermaid
flowchart TD
    %% Styling
    classDef primary fill:#2563eb,stroke:#1d4ed8,stroke-width:2px,color:#fff;
    classDef engine fill:#059669,stroke:#047857,stroke-width:2px,color:#fff;
    classDef storage fill:#7c3aed,stroke:#6d28d9,stroke-width:2px,color:#fff;
    classDef external fill:#d97706,stroke:#b45309,stroke-width:2px,color:#fff;

    A[User Search UI Dashboard]:::primary --> B[Orchestrator Backend Server]:::primary
    
    %% Scraping Block
    B -->|Task Dispatch| C[Extractor System / Scrapers]:::engine
    C -->|Run Scrape Tasks| D[Job Boards: LinkedIn, Indeed, Glassdoor, etc.]:::external
    D -->|Raw Job JSON Payloads| B
    
    %% Pipeline Processing
    B -->|Pipeline Run Execution| E[AI Pipeline Engine]:::engine
    E -->|Analyze & Parse JDs| F[Calculate Job Fit Score 0-100]:::engine
    E -->|Verify Sponsorship Registry| G[Sponsorship Matcher]:::engine
    
    %% Database Sync
    F --> H[(SQLite Database)]:::storage
    G --> H
    
    %% Resume Tailoring
    B -->|Request Tailoring| I[AI CV Rewriter Engine]:::engine
    I -->|Tailored Markdown/YAML| J[PDF Generator: LaTeX / Typst]:::engine
    
    %% Application Tracking
    B -->|Gmail OAuth Listener| K[Gmail Mailbox Tracker]:::engine
    K -->|Monitor Replies| L[Recruiter Email Responses]:::external
    L -->|Auto-Update Status: Interview / Reject| H
```

---

## 📂 Repository Workspace Structure

```
apply-ops/
├── career-boards/             # Extractor configurations for enterprise ATS (Workday, BambooHR)
├── docs-site/                 # Docusaurus-based documentation website
├── extractors/                # Specialized source-specific scraper modules (TypeScript & Python)
│   ├── linkedin/              # LinkedIn scraper engine
│   ├── indeed/                # Indeed scraper engine
│   ├── ukvisajobs/            # UK Visa Jobs crawler
│   ├── adzuna/                # Adzuna API integration
│   ├── gradcracker/           # STEM graduate recruiter scraper
│   └── ...                    # Other boards (Seek, Wazzuf, Hiring Cafe, etc.)
├── orchestrator/              # Main web application & orchestrator
│   ├── src/client/            # Frontend Single Page App (React, Vite, Tailwind CSS)
│   └── src/server/            # Backend API Server (Express, Drizzle ORM, SQLite)
├── shared/                    # Shared TypeScript types, schemas, and validation utilities
├── visa-sponsor-providers/    # Utilities & metadata to verify visa sponsorship status
├── docker-compose.yml         # Container configuration for quick self-hosting deployment
└── Dockerfile                 # Multi-stage production build container setup
```

---

## 🚀 Quick Start & Installation

### Option 1: Docker Self-Hosting (Recommended)
Launch the application and database immediately with Docker Compose:

```bash
# Clone the repository
git clone https://github.com/DaKheera47/apply-ops.git
cd apply-ops

# Start all containers in the background
docker compose up -d
```
The web dashboard is now accessible at **`http://localhost:3005`**.

---

### Option 2: Local Development Setup
If you want to run, modify, or debug the code directly on your host machine:

#### Prerequisites
- **Node.js**: Version 22 (or higher)
- **npm**: Version 10 (or higher)

#### Setup Steps

1. **Install workspace dependencies**:
   ```bash
   npm install
   ```

2. **Configure Environment Variables**:
   Copy `.env.example` to create a new `.env` file:
   ```bash
   cp .env.example .env
   ```
   *Edit `.env` to configure your AI providers (e.g. OpenAI key, Gemini key) and tracking endpoints.*

3. **Database Migration**:
   Prepare your local SQLite database:
   ```bash
   npm --workspace orchestrator run db:migrate
   ```

4. **Launch Dev Servers**:
   Boot up both backend API servers and frontend client concurrently:
   ```bash
   npm --workspace orchestrator run dev
   ```

---

## 🛠 Core Feature Breakdown

### 🔍 Unified Search Extractor
Aggregate listings across a diverse spectrum of platforms (LinkedIn, Indeed, Glassdoor, Hiring Cafe, Working Nomads, Seek, and others) using a unified UI filter interface.

### 🧠 AI Fit Scoring
Analyze incoming job postings against your profile. The orchestrator prompts LLMs to evaluate matches and assign a fit percentage score (0-100%) so you can prioritize high-probability opportunities.

### 📄 One-Click CV Tailoring
Instantly adjust your resume bullet points and summaries to match the target job description. Integrates with local LaTeX or Typst templates to generate tailored PDF resumes.

### 📬 Auto-Inbox Email Tracking
Integrate with Gmail OAuth to run background scanning. ApplyOps matches recruiter replies automatically:
- "We would love to schedule a interview..." ➔ Moves stage to **Interviewing**.
- "Unfortunately, we decided to progress with other candidates..." ➔ Moves stage to **Rejected**.

---

## 🤖 Supported LLM Providers
Configure any of the following backends inside your dashboard settings:
- **Local Codex Server** (Free, local dockerized model)
- **OpenAI** (GPT-4o, GPT-3.5-Turbo)
- **Google Gemini** (Gemini 1.5 Pro/Flash)
- **OpenRouter** (For Anthropic Claude, Mistral, and open-source models)
- **Ollama / LM Studio** (Any local OpenAI-compatible endpoint)

---

## ⚖ License
Distributed under the **AGPLv3 + Commons Clause**. You are free to self-host, modify, and run ApplyOps for personal use. You may not sell the software itself or offer commercial hosted versions of this software.

---

<div align="center">

Designed and developed by **[Anurag Singh](https://magnence.com)** at **[Magnence](https://magnence.com)**.

</div>

