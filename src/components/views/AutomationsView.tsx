import React, { useEffect, useState } from 'react';
import {
  Plus,
  Play,
  Trash2,
  Search,
  Briefcase,
  Home,
  LayoutGrid,
  CalendarClock,
  FileText,
  Microscope,
  BarChart2,
  ClipboardList,
  MessageSquareText,
  TrendingUp,
  Sun,
  BookOpen,
  HeartPulse,
  Sparkles,
  Mail,
  CheckSquare,
  Moon,
  Wallet,
  Code2,
  GitBranch,
  Bug,
  Layers,
  Workflow,
  Brain,
  Database,
  Lightbulb,
  Pencil,
  Copy,
  Pause,
  Check,
  X,
  Trophy,
  Cpu,
  ShieldCheck,
  Users,
  Bell,
  Newspaper,
  Wrench,
  Target,
  Headphones,
  Calendar,
  Receipt,
  GraduationCap,
  FileQuestion,
  BookMarked,
  Clock,
  UserCheck,
  Linkedin,
  AlertTriangle,
  Activity,
  GitMerge,
  RefreshCw,
  Command,
  ShieldAlert,
  FolderCheck,
  Flame,
  HelpCircle,
  Package,
  Coins,
  Library,
  SpellCheck,
  CloudSun,
  Globe,
  Mic,
  Zap,
  Rocket,
} from 'lucide-react';
import { authFetch } from '../../lib/firebase.ts';
import { GmailManagerPanel } from '../GmailManagerPanel.tsx';
import type { GmailReportFormat } from '../../shared/gmailManager.ts';
import type { AgentDTO, AutomationDTO, OrchestrationMode, WorkspaceDTO } from '../../shared/types.ts';

interface AutomationsViewProps {
  activeWorkspace: WorkspaceDTO;
  agents: AgentDTO[];
  onRunAutomation: (prompt: string, mode: OrchestrationMode) => void;
  onGmailReportCreated?: (payload: {
    reminderText: string;
    fileUrl: string;
    format: GmailReportFormat;
  }) => void;
  onTasksChanged?: () => void;
  initialTab?: ViewTab;
}

type TemplateGroup = 'tools' | 'personal' | 'dev' | 'creovisia' | 'college' | 'hackathon' | 'ecosystem';

interface TemplateItem {
  id: string;
  number: number;
  group: TemplateGroup;
  title: string;
  description: string;
  mode: OrchestrationMode;
  triggerType: AutomationDTO['triggerType'];
  prompt: string;
  tag?: string;
  priority?: boolean;
  Icon: React.FC<{ className?: string }>;
}

const TRIGGER_LABELS: Record<AutomationDTO['triggerType'], string> = {
  manual: 'Manual',
  daily_brief: 'Daily brief',
  weekly_review: 'Weekly review',
  approval_gated: 'Approval-gated',
};

const GROUP_LABELS: Record<TemplateGroup, string> = {
  tools: 'Free Web & Tools',
  personal: 'Personal Productivity',
  dev: 'AI Developer',
  creovisia: 'Creovisia Business',
  college: 'College & Learning',
  hackathon: 'Hackathon & Career',
  ecosystem: 'CREO AI Ecosystem',
};

const TEMPLATES: TemplateItem[] = [
  // ---- 1. PERSONAL PRODUCTIVITY AUTOMATIONS (1–7) ----
  {
    id: 'ai-daily-briefing',
    number: 1,
    group: 'personal',
    priority: true,
    title: 'AI Daily Briefing',
    description: 'Sends daily priorities, reminders and important updates.',
    mode: 'sequential',
    triggerType: 'daily_brief',
    prompt:
      'Run my AI Daily Briefing: combine my open tasks, upcoming Google Calendar events, urgent Gmail updates, and live weather (Open-Meteo) into a crisp top-priorities briefing for today.',
    tag: 'Priority · Calendar · Gmail',
    Icon: Sun,
  },
  {
    id: 'smart-daily-planner',
    number: 2,
    group: 'personal',
    priority: true,
    title: 'Smart Daily Planner',
    description: 'Creates a daily schedule based on tasks and calendar.',
    mode: 'auto',
    triggerType: 'daily_brief',
    prompt:
      'Build a Smart Daily Planner time-blocked schedule based on my open Google Tasks/workspace tasks and today’s Google Calendar events. Protect focus blocks and include short breaks.',
    tag: 'Priority · Tasks · Calendar',
    Icon: CalendarClock,
  },
  {
    id: 'daily-journal-assistant',
    number: 3,
    group: 'personal',
    priority: true,
    title: 'Daily Journal Assistant',
    description: 'Collects daily achievements, thoughts and reflections.',
    mode: 'single',
    triggerType: 'daily_brief',
    prompt:
      'Guide me through a quick Daily Journal check-in: ask about today’s wins, challenges, key lessons, and mood, then turn my answers into a clean journal note saved to memory.',
    tag: 'Priority · Memory',
    Icon: BookOpen,
  },
  {
    id: 'habit-tracker',
    number: 4,
    group: 'personal',
    priority: true,
    title: 'Habit Tracker',
    description: 'Tracks habits and generates progress reports.',
    mode: 'auto',
    triggerType: 'weekly_review',
    prompt:
      'Run my Habit Tracker check-in: review the habits I am tracking, ask for today’s completion status, highlight streaks and friction points, and generate a short progress report.',
    tag: 'Priority · Memory',
    Icon: HeartPulse,
  },
  {
    id: 'weekly-life-review',
    number: 5,
    group: 'personal',
    priority: true,
    title: 'Weekly Life Review',
    description: 'Reviews productivity, goals and missed tasks.',
    mode: 'sequential',
    triggerType: 'weekly_review',
    prompt:
      'Conduct my Weekly Life Review covering completed milestones, missed tasks, energy patterns, personal goals, and the top 3 focus priorities for next week.',
    tag: 'Priority · Weekly',
    Icon: ClipboardList,
  },
  {
    id: 'smart-reminder-agent',
    number: 6,
    group: 'personal',
    priority: true,
    title: 'Smart Reminder Agent',
    description: 'Reminds you about deadlines and unfinished tasks.',
    mode: 'auto',
    triggerType: 'daily_brief',
    prompt:
      'Act as my Smart Reminder Agent: audit my unfinished tasks and upcoming deadlines across workspace tasks, Google Tasks, and Calendar, and surface urgent follow-ups in priority order.',
    tag: 'Priority · Tasks',
    Icon: Bell,
  },
  {
    id: 'nightly-shutdown',
    number: 7,
    group: 'personal',
    priority: true,
    title: 'Nightly Shutdown',
    description: "Summarizes the day and prepares tomorrow's plan.",
    mode: 'auto',
    triggerType: 'daily_brief',
    prompt:
      'Run my Nightly Shutdown ritual: summarize today’s accomplishments, close open loops, roll forward unfinished items, and lock in tomorrow’s top 3 priorities.',
    tag: 'Priority · Daily',
    Icon: Moon,
  },

  // ---- 2. AI DEVELOPER AUTOMATIONS (8–15) ----
  {
    id: 'github-daily-activity',
    number: 8,
    group: 'dev',
    priority: true,
    title: 'GitHub Daily Activity',
    description: 'Tracks commits, PRs and repository activity.',
    mode: 'auto',
    triggerType: 'daily_brief',
    prompt:
      'Check my connected GitHub repositories and summarize recent commits, open pull requests, issues, and overall repo activity for today.',
    tag: 'Priority · GitHub',
    Icon: GitBranch,
  },
  {
    id: 'ai-code-reviewer',
    number: 9,
    group: 'dev',
    priority: true,
    title: 'AI Code Reviewer',
    description: 'Reviews submitted code and suggests improvements.',
    mode: 'single',
    triggerType: 'manual',
    prompt:
      'Act as an AI Code Reviewer (Forge + Shield Security style). Ask me to paste code or a PR diff, then review correctness, edge cases, security risks, performance, and cleaner refactors.',
    tag: 'Priority · Forge',
    Icon: Code2,
  },
  {
    id: 'bug-detection-agent',
    number: 10,
    group: 'dev',
    priority: true,
    title: 'Bug Detection Agent',
    description: 'Analyzes error logs and suggests fixes.',
    mode: 'single',
    triggerType: 'manual',
    prompt:
      'Act as a Bug Detection Agent. Ask for the error logs, stack trace, or failing snippet, isolate the root cause, and provide the minimal clean fix with verification steps.',
    tag: 'Priority · Debugging',
    Icon: Bug,
  },
  {
    id: 'project-progress-tracker',
    number: 11,
    group: 'dev',
    priority: true,
    title: 'Project Progress Tracker',
    description: 'Tracks development milestones.',
    mode: 'sequential',
    triggerType: 'weekly_review',
    prompt:
      'Review my active development projects and workspace tasks to build a clear milestone progress tracker showing completed work, blockers, and next sprint goals.',
    tag: 'Priority · Tasks · GitHub',
    Icon: CheckSquare,
  },
  {
    id: 'readme-generator',
    number: 12,
    group: 'dev',
    priority: true,
    title: 'README Generator',
    description: 'Generates project documentation.',
    mode: 'single',
    triggerType: 'manual',
    prompt:
      'Generate a crisp, developer-ready README.md with overview, features, architecture, setup steps, env vars, and usage examples. Ask about the project or repo first.',
    tag: 'Priority · Docs',
    Icon: FileText,
  },
  {
    id: 'github-backup-monitor',
    number: 13,
    group: 'dev',
    priority: true,
    title: 'GitHub Backup Monitor',
    description: 'Checks backup and repository status.',
    mode: 'auto',
    triggerType: 'weekly_review',
    prompt:
      'Audit my GitHub repositories and cloud storage (Drive/Dropbox) backup status. Flag repos that have stale commits, missing README/license, or no documented backup plan.',
    tag: 'Priority · GitHub · Vault',
    Icon: FolderCheck,
  },
  {
    id: 'tech-news-digest',
    number: 14,
    group: 'dev',
    priority: true,
    title: 'Tech News Digest',
    description: 'Summarizes important AI, ECE and developer news.',
    mode: 'parallel',
    triggerType: 'daily_brief',
    prompt:
      'Compile a focused Tech News Digest covering the most important recent developments in AI/LLMs, ECE/embedded/VLSI, and software engineering (using arXiv & Hugging Face where helpful).',
    tag: 'Priority · AI · ECE',
    Icon: Newspaper,
  },
  {
    id: 'learning-to-build-agent',
    number: 15,
    group: 'dev',
    priority: true,
    title: 'Learning-to-Build Agent',
    description: 'Converts topics you learn into practical projects.',
    mode: 'sequential',
    triggerType: 'manual',
    prompt:
      'Ask what concept or topic I just learned, then convert it into 3 practical hands-on build projects (Beginner, Intermediate, Portfolio-grade) with architecture and first steps.',
    tag: 'Priority · Builder',
    Icon: Wrench,
  },

  // ---- 3. CREOVISIA BUSINESS AUTOMATIONS (16–23) ----
  {
    id: 'business-daily-briefing',
    number: 16,
    group: 'creovisia',
    title: 'Business Daily Briefing',
    description: 'Summarizes business priorities.',
    mode: 'sequential',
    triggerType: 'daily_brief',
    prompt:
      'Deliver a Creovisia Business Daily Briefing summarizing top client priorities, pending approvals, inbox highlights, cashflow/invoice follow-ups, and key execution risks today.',
    tag: 'Creovisia',
    Icon: Briefcase,
  },
  {
    id: 'lead-capture-agent',
    number: 17,
    group: 'creovisia',
    title: 'Lead Capture Agent',
    description: 'Collects and organizes potential clients.',
    mode: 'auto',
    triggerType: 'manual',
    prompt:
      'Act as Creovisia’s Lead Capture Agent: organize raw prospect details into a structured lead pipeline (name, company, need, budget signal, priority score, and next outreach action).',
    tag: 'CRM · Sales',
    Icon: Target,
  },
  {
    id: 'customer-support-agent',
    number: 18,
    group: 'creovisia',
    title: 'Customer Support Agent',
    description: 'Answers common customer questions.',
    mode: 'auto',
    triggerType: 'approval_gated',
    prompt:
      'Draft helpful, empathetic, brand-aligned replies to common Creovisia customer questions. Ask for the customer message and queue any external reply for my approval.',
    tag: 'Approval-gated',
    Icon: Headphones,
  },
  {
    id: 'email-assistant',
    number: 19,
    group: 'creovisia',
    title: 'Email Assistant',
    description: 'Classifies emails and prepares replies.',
    mode: 'auto',
    triggerType: 'approval_gated',
    prompt:
      'Scan recent Gmail threads, classify them into Urgent / Client / Billing / FYI / Low Priority, and draft clear responses behind human approval before sending.',
    tag: 'Gmail · Approval',
    Icon: Mail,
  },
  {
    id: 'content-calendar-agent',
    number: 20,
    group: 'creovisia',
    title: 'Content Calendar Agent',
    description: 'Plans social media content.',
    mode: 'sequential',
    triggerType: 'weekly_review',
    prompt:
      'Create a 2-week Creovisia social media Content Calendar with post ideas, hooks, formats (Reel, Carousel, LinkedIn post), CTAs, and best posting cadence.',
    tag: 'Echo Growth',
    Icon: Calendar,
  },
  {
    id: 'proposal-generator',
    number: 21,
    group: 'creovisia',
    title: 'Proposal Generator',
    description: 'Creates client proposals.',
    mode: 'sequential',
    triggerType: 'manual',
    prompt:
      'Generate a crisp, persuasive Creovisia client proposal including problem statement, scope, deliverables, timeline, pricing tiers, assumptions, and next steps. Ask for the client brief first.',
    tag: 'Sales · Docs',
    Icon: MessageSquareText,
  },
  {
    id: 'invoice-reminder',
    number: 22,
    group: 'creovisia',
    title: 'Invoice Reminder',
    description: 'Tracks unpaid invoices and reminders.',
    mode: 'auto',
    triggerType: 'approval_gated',
    prompt:
      'Help me track unpaid Creovisia invoices, flag overdue accounts, and draft polite follow-up reminder emails queued behind approval before sending.',
    tag: 'Billing · Approval',
    Icon: Receipt,
  },
  {
    id: 'business-analytics',
    number: 23,
    group: 'creovisia',
    title: 'Business Analytics',
    description: 'Generates weekly business reports.',
    mode: 'parallel',
    triggerType: 'weekly_review',
    prompt:
      'Generate a weekly Creovisia Business Analytics report covering pipeline health, delivery velocity, content performance, operational risks, and 3 data-backed growth experiments.',
    tag: 'Pulse · Weekly',
    Icon: BarChart2,
  },

  // ---- 4. COLLEGE & LEARNING AUTOMATIONS (24–30) ----
  {
    id: 'college-schedule-assistant',
    number: 24,
    group: 'college',
    title: 'College Schedule Assistant',
    description: 'Organizes classes and activities.',
    mode: 'auto',
    triggerType: 'daily_brief',
    prompt:
      'Organize my college timetable, lab sessions, club activities, and study blocks using Google Calendar and tasks so nothing overlaps and I keep free recovery time.',
    tag: 'Calendar',
    Icon: Clock,
  },
  {
    id: 'assignment-deadline-tracker',
    number: 25,
    group: 'college',
    title: 'Assignment Deadline Tracker',
    description: 'Tracks assignments and submissions.',
    mode: 'auto',
    triggerType: 'daily_brief',
    prompt:
      'Track all upcoming college assignments, lab records, and submission deadlines. Rank them by urgency and effort, and propose when to start each one.',
    tag: 'Tasks · Deadlines',
    Icon: CheckSquare,
  },
  {
    id: 'ai-study-planner',
    number: 26,
    group: 'college',
    title: 'AI Study Planner',
    description: 'Creates personalized study schedules.',
    mode: 'sequential',
    triggerType: 'weekly_review',
    prompt:
      'Create a personalized AI Study Planner timetable based on my subjects, weak topics, available hours, and upcoming exam dates using spaced repetition and active recall.',
    tag: 'Chrono · Study',
    Icon: GraduationCap,
  },
  {
    id: 'notes-to-quiz-generator',
    number: 27,
    group: 'college',
    title: 'Notes-to-Quiz Generator',
    description: 'Converts notes into quizzes.',
    mode: 'single',
    triggerType: 'manual',
    prompt:
      'Convert my lecture notes into an interactive practice quiz with MCQs, short-answer conceptual questions, and answer explanations. Ask me to paste the notes or topic first.',
    tag: 'Active Recall',
    Icon: FileQuestion,
  },
  {
    id: 'exam-preparation-agent',
    number: 28,
    group: 'college',
    title: 'Exam Preparation Agent',
    description: 'Creates revision plans and practice questions.',
    mode: 'sequential',
    triggerType: 'manual',
    prompt:
      'Act as my Exam Preparation Agent: ask for my syllabus, exam date, and confidence level, then build a day-by-day revision plan with high-yield questions and formula checklists.',
    tag: 'Revision',
    Icon: BookMarked,
  },
  {
    id: 'research-paper-digest',
    number: 29,
    group: 'college',
    title: 'Research Paper Digest',
    description: 'Summarizes relevant research papers.',
    mode: 'auto',
    triggerType: 'weekly_review',
    prompt:
      'Search arXiv and OpenAlex for top papers on my chosen research topic and summarize problem, method, key results, limitations, and potential project ideas.',
    tag: 'arXiv · OpenAlex',
    Icon: Microscope,
  },
  {
    id: 'ece-learning-tracker',
    number: 30,
    group: 'college',
    title: 'ECE Learning Tracker',
    description: 'Tracks electronics, embedded and VLSI learning.',
    mode: 'auto',
    triggerType: 'weekly_review',
    prompt:
      'Track my ECE learning progress across Analog/Digital Electronics, Embedded Systems (MCU/RTOS/IoT), and VLSI/Verilog. Review what I completed and recommend the next hands-on lab or module.',
    tag: 'ECE · Embedded · VLSI',
    Icon: Cpu,
  },

  // ---- 5. HACKATHON & CAREER AUTOMATIONS (31–37) ----
  {
    id: 'hackathon-finder',
    number: 31,
    group: 'hackathon',
    title: 'Hackathon Finder',
    description: 'Finds relevant upcoming hackathons.',
    mode: 'auto',
    triggerType: 'weekly_review',
    prompt:
      'Help me discover relevant upcoming AI, software, and hardware/ECE hackathons (online or in India/global). Outline tracks, eligibility, team size, and prep strategy.',
    tag: 'Hackathons',
    Icon: Trophy,
  },
  {
    id: 'hackathon-deadline-monitor',
    number: 32,
    group: 'hackathon',
    title: 'Hackathon Deadline Monitor',
    description: 'Tracks registration and submission deadlines.',
    mode: 'auto',
    triggerType: 'daily_brief',
    prompt:
      'Monitor my active hackathon registrations, prototype freeze dates, PPT/video submissions, and judging schedules. Warn me about any upcoming cutoffs.',
    tag: 'Deadlines · Calendar',
    Icon: AlertTriangle,
  },
  {
    id: 'idea-validation-agent',
    number: 33,
    group: 'hackathon',
    title: 'Idea Validation Agent',
    description: 'Evaluates project ideas and feasibility.',
    mode: 'parallel',
    triggerType: 'manual',
    prompt:
      'Run a brutal yet constructive Idea Validation check across novelty, problem severity, technical feasibility within hackathon hours, demo wow-factor, and winning pitch angle. Ask my idea first.',
    tag: 'Strategy · Risk',
    Icon: Lightbulb,
  },
  {
    id: 'team-task-coordinator',
    number: 34,
    group: 'hackathon',
    title: 'Team Task Coordinator',
    description: 'Assigns and tracks team responsibilities.',
    mode: 'sequential',
    triggerType: 'manual',
    prompt:
      'Help coordinate our hackathon/project team: split work across backend, frontend, hardware/AI, and pitch deck with owners, hourly checkpoints, and integration deadlines.',
    tag: 'Atlas · Team',
    Icon: Users,
  },
  {
    id: 'resume-improvement-agent',
    number: 35,
    group: 'hackathon',
    title: 'Resume Improvement Agent',
    description: 'Reviews and improves your resume.',
    mode: 'single',
    triggerType: 'manual',
    prompt:
      'Review my resume for ATS clarity, strong action verbs, quantified project impact, and technical positioning (AI/Full-stack/ECE). Ask me to paste my resume or target role first.',
    tag: 'Career',
    Icon: UserCheck,
  },
  {
    id: 'internship-finder',
    number: 36,
    group: 'hackathon',
    title: 'Internship Finder',
    description: 'Finds relevant internships.',
    mode: 'auto',
    triggerType: 'weekly_review',
    prompt:
      'Help me target high-fit internships in AI, software engineering, embedded systems, or VLSI. Suggest search strategies, target companies, outreach templates, and portfolio tweaks.',
    tag: 'Career · Research',
    Icon: TrendingUp,
  },
  {
    id: 'linkedin-content-assistant',
    number: 37,
    group: 'hackathon',
    title: 'LinkedIn Content Assistant',
    description: 'Prepares professional posts.',
    mode: 'single',
    triggerType: 'manual',
    prompt:
      'Write authentic, high-engagement LinkedIn posts about my projects, hackathons, Creovisia milestones, or ECE/AI learnings—without cheesy buzzwords. Ask what I want to share first.',
    tag: 'LinkedIn · Brand',
    Icon: Linkedin,
  },

  // ---- 6. CREO AI AGENT ECOSYSTEM (38–47) ----
  {
    id: 'agent-daily-standup',
    number: 38,
    group: 'ecosystem',
    priority: true,
    title: 'Agent Daily Standup',
    description: 'Collects updates from all agents.',
    mode: 'parallel',
    triggerType: 'daily_brief',
    prompt:
      'Run a CREO Agent Daily Standup: gather quick status updates, blockers, and recommended next priorities from strategy, engineering, research, communications, and operations agents.',
    tag: 'Core · Parallel',
    Icon: Users,
  },
  {
    id: 'ai-task-delegator',
    number: 39,
    group: 'ecosystem',
    priority: true,
    title: 'AI Task Delegator',
    description: 'Assigns tasks to suitable agents.',
    mode: 'auto',
    triggerType: 'manual',
    prompt:
      'Act as CREO Core’s AI Task Delegator: ask for my list of tasks/goals, map each one to the best specialist CREO agent with clear inputs, and propose an execution order.',
    tag: 'Core · Routing',
    Icon: Layers,
  },
  {
    id: 'multi-agent-research',
    number: 40,
    group: 'ecosystem',
    priority: true,
    title: 'Multi-Agent Research',
    description: 'Multiple agents research one topic.',
    mode: 'parallel',
    triggerType: 'manual',
    prompt:
      'Launch a Multi-Agent Research panel combining Nova (synthesis), Sage Scholar (arXiv/OpenAlex), Lex Knowledge (Wikidata/Wikipedia), and Pulse (risks/trade-offs) on one topic. Ask the topic first.',
    tag: 'Core · Research Panel',
    Icon: Brain,
  },
  {
    id: 'agent-performance-monitor',
    number: 41,
    group: 'ecosystem',
    priority: true,
    title: 'Agent Performance Monitor',
    description: 'Evaluates agent output and reliability.',
    mode: 'sequential',
    triggerType: 'weekly_review',
    prompt:
      'Evaluate recent agent outputs and workflow reliability: identify response quality gaps, slow handoffs, prompt improvements, and routing adjustments to boost CREO AI OS performance.',
    tag: 'Core · QA',
    Icon: Activity,
  },
  {
    id: 'ai-memory-manager',
    number: 42,
    group: 'ecosystem',
    priority: true,
    title: 'AI Memory Manager',
    description: 'Organizes long-term knowledge and memories.',
    mode: 'auto',
    triggerType: 'weekly_review',
    prompt:
      'Audit my long-term memories and Space knowledge notes: cluster related facts, surface stale or conflicting items, and suggest crisp canonical entries to save.',
    tag: 'Core · Memory',
    Icon: Database,
  },
  {
    id: 'agent-conflict-resolver',
    number: 43,
    group: 'ecosystem',
    priority: true,
    title: 'Agent Conflict Resolver',
    description: 'Handles conflicting agent responses.',
    mode: 'sequential',
    triggerType: 'manual',
    prompt:
      'Act as CREO’s Agent Conflict Resolver: ask for the competing agent recommendations, compare assumptions, evidence, and trade-offs objectively, and synthesize one clear final decision.',
    tag: 'Core · Governance',
    Icon: GitMerge,
  },
  {
    id: 'autonomous-workflow-builder',
    number: 44,
    group: 'ecosystem',
    priority: true,
    title: 'Autonomous Workflow Builder',
    description: 'Converts instructions into workflows.',
    mode: 'sequential',
    triggerType: 'manual',
    prompt:
      'Convert my plain-English goal into an executable CREO multi-agent workflow blueprint (trigger, agent sequence, tools, guardrails, and approval gates) compatible with LangChain, CrewAI, Dify, or n8n.',
    tag: 'Core · LangChain · CrewAI',
    Icon: Workflow,
  },
  {
    id: 'human-approval-gate',
    number: 45,
    group: 'ecosystem',
    priority: true,
    title: 'Human Approval Gate',
    description: 'Requests approval before sensitive actions.',
    mode: 'auto',
    triggerType: 'approval_gated',
    prompt:
      'Review pending sensitive actions (emails, calendar invites, external posts, destructive deletes) and verify what requires explicit human approval before execution.',
    tag: 'Core · Safety',
    Icon: ShieldCheck,
  },
  {
    id: 'agent-error-recovery',
    number: 46,
    group: 'ecosystem',
    priority: true,
    title: 'Agent Error Recovery',
    description: 'Detects failures and retries safely.',
    mode: 'single',
    triggerType: 'manual',
    prompt:
      'Diagnose a failed agent run, tool timeout, or integration error. Explain the root cause plainly, design a safe fallback/retry policy, and verify state consistency.',
    tag: 'Core · Resilience',
    Icon: RefreshCw,
  },
  {
    id: 'creo-command-center',
    number: 47,
    group: 'ecosystem',
    priority: true,
    title: 'CREO Command Center',
    description: 'Provides a unified agent activity report.',
    mode: 'sequential',
    triggerType: 'daily_brief',
    prompt:
      'Generate a unified CREO Command Center executive report combining active agents, open workspace tasks, pending approvals, recent automations, and recommended system actions.',
    tag: 'Core · Command',
    Icon: Command,
  },

  // ---- 7. FREE WEB & LIVE TOOLS AUTOMATIONS (48–55) ----
  {
    id: 'hn-ai-radar',
    number: 48,
    group: 'tools',
    priority: true,
    title: 'Hacker News AI Radar',
    description: 'Pulls top live Hacker News stories on AI, tools, and engineering.',
    mode: 'auto',
    triggerType: 'daily_brief',
    prompt:
      'Search Hacker News for top AI and LLM stories today. Summarize the 5 most impactful discussions, key takeaways, and why they matter for developers and founders.',
    tag: 'Free · Hacker News',
    Icon: Flame,
  },
  {
    id: 'opensource-repo-scout',
    number: 49,
    group: 'tools',
    priority: true,
    title: 'Open-Source Repo Scout',
    description: 'Finds top-starred public GitHub repos with zero token required.',
    mode: 'auto',
    triggerType: 'manual',
    prompt:
      'Search public GitHub repositories for trending open-source AI agent starter kits and developer tools. Compare stars, languages, and pick the best one to fork or study.',
    tag: 'Free · GitHub Public',
    Icon: GitBranch,
  },
  {
    id: 'stackoverflow-fix-finder',
    number: 50,
    group: 'tools',
    priority: true,
    title: 'Stack Overflow Fix Finder',
    description: 'Pulls live Stack Overflow threads to solve coding bugs fast.',
    mode: 'single',
    triggerType: 'manual',
    prompt:
      'Search Stack Overflow for my error or coding issue (ask me for the exact error message first), then explain the root cause and provide the cleanest verified fix.',
    tag: 'Free · Stack Overflow',
    Icon: HelpCircle,
  },
  {
    id: 'devto-tutorial-curator',
    number: 51,
    group: 'tools',
    title: 'Dev.to Tutorial Curator',
    description: 'Curates practical Dev.to articles into a crisp learning path.',
    mode: 'auto',
    triggerType: 'weekly_review',
    prompt:
      'Pull top Dev.to tutorials on AI and React/TypeScript development, rank them by practical value and reading time, and build a focused weekend reading list.',
    tag: 'Free · Dev.to',
    Icon: Newspaper,
  },
  {
    id: 'npm-dependency-auditor',
    number: 52,
    group: 'tools',
    title: 'npm Dependency Auditor',
    description: 'Checks live npm package versions, scores, and lean alternatives.',
    mode: 'single',
    triggerType: 'manual',
    prompt:
      'Look up live npm Registry packages for my feature need (ask what I am building first), compare latest versions and scores, and recommend the cleanest lightweight option.',
    tag: 'Free · npm Registry',
    Icon: Package,
  },
  {
    id: 'currency-pricing-converter',
    number: 53,
    group: 'tools',
    priority: true,
    title: 'Currency & Pricing Converter',
    description: 'Uses live ECB FX rates to convert USD, INR, EUR, and GBP.',
    mode: 'single',
    triggerType: 'manual',
    prompt:
      'Fetch live Frankfurter FX exchange rates for 100 USD and show conversions into INR, EUR, GBP, and SGD with rounded client-friendly pricing tiers.',
    tag: 'Free · Frankfurter FX',
    Icon: Coins,
  },
  {
    id: 'textbook-reading-finder',
    number: 54,
    group: 'tools',
    title: 'Textbook & Reading Finder',
    description: 'Finds classic books and study refs on Open Library for free.',
    mode: 'auto',
    triggerType: 'manual',
    prompt:
      'Search Open Library for foundational textbooks and reference books on digital electronics, embedded systems, or machine learning and list the top 5 with publication years.',
    tag: 'Free · Open Library',
    Icon: Library,
  },
  {
    id: 'vocab-technical-glossary',
    number: 55,
    group: 'tools',
    title: 'Vocab & Technical Glossary',
    description: 'Pulls live Dictionary definitions, examples, and plain explanations.',
    mode: 'single',
    triggerType: 'manual',
    prompt:
      'Define the term "latency" using the Free Dictionary, then give a crisp technical engineering explanation, pronunciation guide, synonyms, and real-world example.',
    tag: 'Free · Dictionary',
    Icon: SpellCheck,
  },

  // ---- EXTRA HIGH-VALUE AUTOMATIONS (56–65) ----
  {
    id: 'morning-weather-commute',
    number: 56,
    group: 'personal',
    title: 'Weather & Day Plan',
    description: 'Pairs live Open-Meteo weather with your tasks and schedule.',
    mode: 'auto',
    triggerType: 'daily_brief',
    prompt:
      'Check the live Open-Meteo weather forecast for my city (ask if unknown) and pair it with my calendar and tasks to suggest outfit, commute buffer, and outdoor window.',
    tag: 'Free · Open-Meteo',
    Icon: CloudSun,
  },
  {
    id: 'sunday-reset-ritual',
    number: 57,
    group: 'personal',
    title: 'Sunday Reset & Prep',
    description: 'Clears mental clutter and locks in next week’s top 3 priorities.',
    mode: 'sequential',
    triggerType: 'weekly_review',
    prompt:
      'Guide me through a calm Sunday Reset: audit unfinished tasks, capture lingering thoughts into memory, review budget/habits, and define my top 3 focus outcomes for Monday.',
    tag: 'Weekly · Reset',
    Icon: RefreshCw,
  },
  {
    id: 'api-package-comparison',
    number: 58,
    group: 'dev',
    title: 'API & Package Comparison',
    description: 'Compares libraries using live npm and public GitHub stats.',
    mode: 'parallel',
    triggerType: 'manual',
    prompt:
      'Compare 2–3 npm packages or open-source GitHub repositories for my project (ask which stack first) using live stars, versions, bundle trade-offs, and maintenance signals.',
    tag: 'Free · npm · GitHub',
    Icon: Zap,
  },
  {
    id: 'security-env-audit',
    number: 59,
    group: 'dev',
    title: 'Security & Env Audit',
    description: 'Checks configs and snippets for leaked secrets or risky permissions.',
    mode: 'single',
    triggerType: 'manual',
    prompt:
      'Act as Shield Security and audit my project config, API route, or env setup (ask me to paste it) for leaked secrets, missing input validation, and overly broad rules.',
    tag: 'Shield · Safety',
    Icon: ShieldCheck,
  },
  {
    id: 'international-quote-builder',
    number: 60,
    group: 'creovisia',
    title: 'International Quote Builder',
    description: 'Builds multi-currency client quotes using live FX rates.',
    mode: 'sequential',
    triggerType: 'manual',
    prompt:
      'Using live Frankfurter FX rates for 1000 USD, convert a Creovisia project quote into INR, EUR, and GBP with clear milestone splits, deliverables, and validity notes.',
    tag: 'Free · FX · Billing',
    Icon: Globe,
  },
  {
    id: 'competitor-market-snapshot',
    number: 61,
    group: 'creovisia',
    title: 'Competitor Market Snapshot',
    description: 'Blends Hacker News, Wikipedia, and Wikidata into a market brief.',
    mode: 'parallel',
    triggerType: 'weekly_review',
    prompt:
      'Create a concise competitor and market snapshot using live Hacker News discussions, Wikipedia context, and Wikidata facts. Highlight positioning gaps and opportunities.',
    tag: 'Free · HN · Wiki',
    Icon: TrendingUp,
  },
  {
    id: 'literature-review-matrix',
    number: 62,
    group: 'college',
    priority: true,
    title: 'Literature Review Matrix',
    description: 'Combines arXiv, OpenAlex, and Open Library into a study table.',
    mode: 'parallel',
    triggerType: 'weekly_review',
    prompt:
      'Build a structured literature review matrix using live arXiv papers, OpenAlex citations, and Open Library textbooks on my topic (ask the topic or use Edge AI). Include methods and research gaps.',
    tag: 'Free · arXiv · Books',
    Icon: BookOpen,
  },
  {
    id: 'viva-oral-exam-coach',
    number: 63,
    group: 'college',
    title: 'Viva & Oral Exam Coach',
    description: 'Quizzes you like an examiner with follow-up probing questions.',
    mode: 'single',
    triggerType: 'manual',
    prompt:
      'Act as a strict but fair ECE/CS viva examiner. Ask what subject or project I am presenting, then quiz me one question at a time with feedback and concise model answers.',
    tag: 'Exam · Practice',
    Icon: Mic,
  },
  {
    id: 'six-hour-mvp-sprint',
    number: 64,
    group: 'hackathon',
    priority: true,
    title: '6-Hour MVP Sprint Plan',
    description: 'Scouts public GitHub starters & npm libs for fast hackathon builds.',
    mode: 'sequential',
    triggerType: 'manual',
    prompt:
      'Design a ruthless 6-hour hackathon MVP architecture using live public GitHub starter repos and npm packages. Output an hourly checklist prioritizing a working live demo.',
    tag: 'Free · GitHub · npm',
    Icon: Rocket,
  },
  {
    id: 'pitch-deck-demo-script',
    number: 65,
    group: 'hackathon',
    title: 'Pitch Deck & Demo Script',
    description: 'Drafts a 3-minute hackathon pitch, demo script, and judge Q&A.',
    mode: 'sequential',
    triggerType: 'manual',
    prompt:
      'Ask for my hackathon project summary, then generate a tight 7-slide pitch deck outline, a 3-minute live demo script, and tough judge Q&A responses.',
    tag: 'Hackathon · Pitch',
    Icon: Trophy,
  },
];

const STARTER_PACK_IDS = [
  'ai-daily-briefing',
  'hn-ai-radar',
  'opensource-repo-scout',
  'stackoverflow-fix-finder',
  'currency-pricing-converter',
  'literature-review-matrix',
];

const EMPTY_FORM = {
  name: '',
  description: '',
  triggerType: 'manual' as AutomationDTO['triggerType'],
  executionMode: 'auto' as OrchestrationMode,
  promptTemplate: '',
  requiresApproval: true,
  agentId: '',
};

type ViewTab = TemplateGroup | 'mine' | 'gmail_manager';

export const AutomationsView: React.FC<AutomationsViewProps> = ({
  activeWorkspace,
  agents,
  onRunAutomation,
  onGmailReportCreated,
  onTasksChanged,
  initialTab,
}) => {
  const [tab, setTab] = useState<ViewTab>(initialTab ?? 'gmail_manager');

  useEffect(() => {
    if (initialTab) setTab(initialTab);
  }, [initialTab]);
  const [search, setSearch] = useState('');
  const [items, setItems] = useState<AutomationDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [savedNoticeId, setSavedNoticeId] = useState<string | null>(null);
  const [installingPack, setInstallingPack] = useState(false);
  const [packNotice, setPackNotice] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/automations');
      if (!res.ok) throw new Error('Failed to load automations.');
      const data = await res.json();
      setItems(data.automations ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch automations.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const resetForm = () => {
    setForm(EMPTY_FORM);
    setEditingId(null);
    setShowForm(false);
  };

  const handleStartEdit = (item: AutomationDTO) => {
    setEditingId(item.id);
    setForm({
      name: item.name,
      description: item.description || '',
      triggerType: item.triggerType,
      executionMode: item.executionMode,
      promptTemplate: item.promptTemplate,
      requiresApproval: item.requiresApproval,
      agentId: item.agentId ? String(item.agentId) : '',
    });
    setShowForm(true);
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const payload = {
        workspaceId: activeWorkspace.id,
        name: form.name.trim(),
        description: form.description.trim(),
        triggerType: form.triggerType,
        executionMode: form.executionMode,
        promptTemplate: form.promptTemplate.trim(),
        requiresApproval: form.requiresApproval,
        agentId: form.agentId ? Number(form.agentId) : null,
      };
      const res = editingId
        ? await authFetch(`/api/automations/${editingId}`, {
            method: 'PATCH',
            body: JSON.stringify(payload),
          })
        : await authFetch('/api/automations', {
            method: 'POST',
            body: JSON.stringify(payload),
          });
      if (!res.ok) {
        throw new Error(editingId ? 'Failed to update automation.' : 'Failed to save automation.');
      }
      resetForm();
      setTab('mine');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save automation.');
    }
  };

  const handleSaveTemplate = async (tpl: TemplateItem) => {
    setSavingId(tpl.id);
    setError(null);
    try {
      const res = await authFetch('/api/automations', {
        method: 'POST',
        body: JSON.stringify({
          workspaceId: activeWorkspace.id,
          name: tpl.title,
          description: tpl.description,
          triggerType: tpl.triggerType,
          executionMode: tpl.mode,
          promptTemplate: tpl.prompt,
          requiresApproval: tpl.triggerType === 'approval_gated',
          agentId: null,
        }),
      });
      if (!res.ok) throw new Error('Could not save template.');
      await load();
      setSavedNoticeId(tpl.id);
      window.setTimeout(() => {
        setSavedNoticeId((cur) => (cur === tpl.id ? null : cur));
      }, 2200);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save template.');
    } finally {
      setSavingId(null);
    }
  };

  const handleInstallStarterPack = async () => {
    setInstallingPack(true);
    setError(null);
    setPackNotice(null);
    try {
      const existingNames = new Set(items.map((i) => i.name.trim().toLowerCase()));
      const targets = TEMPLATES.filter(
        (t) => STARTER_PACK_IDS.includes(t.id) && !existingNames.has(t.title.trim().toLowerCase())
      );
      if (targets.length === 0) {
        setPackNotice('Starter pack automations are already saved.');
        return;
      }
      for (const tpl of targets) {
        const res = await authFetch('/api/automations', {
          method: 'POST',
          body: JSON.stringify({
            workspaceId: activeWorkspace.id,
            name: tpl.title,
            description: tpl.description,
            triggerType: tpl.triggerType,
            executionMode: tpl.mode,
            promptTemplate: tpl.prompt,
            requiresApproval: tpl.triggerType === 'approval_gated',
            agentId: null,
          }),
        });
        if (!res.ok) throw new Error('Could not save starter pack.');
      }
      await load();
      setTab('mine');
      setPackNotice(`Added ${targets.length} free automation${targets.length === 1 ? '' : 's'} to My Automations.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to add starter pack.');
    } finally {
      setInstallingPack(false);
    }
  };

  const handleToggleEnabled = async (item: AutomationDTO) => {
    setError(null);
    try {
      const res = await authFetch(`/api/automations/${item.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isEnabled: !item.isEnabled }),
      });
      if (!res.ok) throw new Error('Failed to update automation status.');
      const data = await res.json();
      setItems((prev) => prev.map((a) => (a.id === item.id ? data.automation : a)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update automation.');
    }
  };

  const handleDuplicate = async (item: AutomationDTO) => {
    setError(null);
    try {
      const res = await authFetch('/api/automations', {
        method: 'POST',
        body: JSON.stringify({
          workspaceId: item.workspaceId,
          name: `${item.name} (Copy)`,
          description: item.description,
          triggerType: item.triggerType,
          executionMode: item.executionMode,
          promptTemplate: item.promptTemplate,
          requiresApproval: item.requiresApproval,
          agentId: item.agentId,
        }),
      });
      if (!res.ok) throw new Error('Could not duplicate automation.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not duplicate automation.');
    }
  };

  const handleDelete = async (id: number) => {
    setError(null);
    try {
      const res = await authFetch(`/api/automations/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Failed to delete automation.');
      setItems((prev) => prev.filter((a) => a.id !== id));
      setConfirmDeleteId((cur) => (cur === id ? null : cur));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete automation.');
    }
  };

  const q = search.trim().toLowerCase();
  const isGlobalSearch = q.length > 0 && tab !== 'mine';
  const visibleTemplates = TEMPLATES.filter((t) => {
    if (!isGlobalSearch && t.group !== tab) return false;
    if (!q) return true;
    return (
      t.title.toLowerCase().includes(q) ||
      t.description.toLowerCase().includes(q) ||
      (t.tag || '').toLowerCase().includes(q) ||
      GROUP_LABELS[t.group].toLowerCase().includes(q) ||
      String(t.number) === q
    );
  });
  const visibleMine = items.filter(
    (i) =>
      !q ||
      i.name.toLowerCase().includes(q) ||
      (i.description || '').toLowerCase().includes(q) ||
      i.promptTemplate.toLowerCase().includes(q)
  );

  const countGroup = (g: TemplateGroup) => TEMPLATES.filter((t) => t.group === g).length;

  const tabs: Array<{ id: ViewTab; label: string; Icon: React.FC<{ className?: string }> }> = [
    { id: 'gmail_manager', label: 'Gmail Manager (12pm & 6pm)', Icon: Mail },
    { id: 'mine', label: `My Automations (${items.length})`, Icon: LayoutGrid },
    { id: 'tools', label: `Free Tools (${countGroup('tools')})`, Icon: Zap },
    { id: 'personal', label: `Personal (${countGroup('personal')})`, Icon: Home },
    { id: 'dev', label: `AI Dev (${countGroup('dev')})`, Icon: Code2 },
    { id: 'creovisia', label: `Creovisia (${countGroup('creovisia')})`, Icon: Briefcase },
    { id: 'college', label: `College (${countGroup('college')})`, Icon: GraduationCap },
    { id: 'hackathon', label: `Hackathon & Career (${countGroup('hackathon')})`, Icon: Trophy },
    { id: 'ecosystem', label: `CREO Ecosystem (${countGroup('ecosystem')})`, Icon: ShieldAlert },
  ];

  return (
    <div className="p-6 sm:p-8 space-y-6">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-baseline gap-3">
          <h1 className="font-display text-lg font-semibold text-[#EBF2EE] pb-1.5 border-b-2 border-[#5BE49B]">
            Automations
          </h1>
          <span className="text-xs text-[#7F9187] font-mono tabular-nums">
            {TEMPLATES.length} templates
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-[#7F9187] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Search all ${TEMPLATES.length} templates...`}
              className="w-56 sm:w-64 rounded-full border border-[#28352E] bg-[#171F1B] pl-9 pr-4 py-2 text-xs text-[#EBF2EE] placeholder:text-[#788A80] focus:border-[#4ADE80]/50 focus:outline-none"
            />
          </div>
          <button
            type="button"
            disabled={installingPack}
            onClick={() => void handleInstallStarterPack()}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#2E4638] bg-[#18261E] px-3.5 py-2 text-xs font-medium text-[#7EEBA9] hover:bg-[#203328] disabled:opacity-50 whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {installingPack ? 'Adding...' : 'Add Free Pack'}
          </button>
          <button
            type="button"
            onClick={() => {
              if (showForm) {
                resetForm();
              } else {
                setEditingId(null);
                setForm(EMPTY_FORM);
                setShowForm(true);
              }
            }}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#D7F2DE] px-4 py-2 text-xs font-semibold text-[#0C1A12] hover:bg-[#C3E9CE] whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            New
          </button>
        </div>
      </div>

      {/* Category Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {tabs.map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
              tab === id
                ? 'bg-[#2C3A32] text-[#EBF2EE]'
                : 'text-[#96A79D] hover:bg-[#1A241E] hover:text-[#EBF2EE]'
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
            {label}
          </button>
        ))}
      </div>

      {showForm && (
        <form
          onSubmit={(e) => void handleSubmitForm(e)}
          className="rounded-2xl border border-[#2C3B33] bg-[#18201C] p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-semibold text-[#EBF2EE]">
              {editingId ? 'Edit Automation' : 'New Automation'}
            </h2>
            <button
              type="button"
              onClick={resetForm}
              className="text-[#7F9187] hover:text-white"
              aria-label="Close form"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-4">
            <input
              required
              placeholder="Workflow name"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="rounded-xl border border-[#2A3830] bg-[#101613] px-3 py-2 text-sm text-[#EBF2EE]"
            />
            <select
              value={form.triggerType}
              onChange={(e) =>
                setForm({ ...form, triggerType: e.target.value as AutomationDTO['triggerType'] })
              }
              className="rounded-xl border border-[#2A3830] bg-[#101613] px-3 py-2 text-sm text-[#EBF2EE]"
            >
              <option value="manual">Manual run</option>
              <option value="daily_brief">Daily brief</option>
              <option value="weekly_review">Weekly review</option>
              <option value="approval_gated">Approval-gated</option>
            </select>
            <select
              value={form.executionMode}
              onChange={(e) =>
                setForm({ ...form, executionMode: e.target.value as OrchestrationMode })
              }
              className="rounded-xl border border-[#2A3830] bg-[#101613] px-3 py-2 text-sm text-[#EBF2EE]"
            >
              <option value="auto">Auto routing</option>
              <option value="sequential">Sequential team</option>
              <option value="parallel">Parallel team</option>
              <option value="single">Single agent</option>
            </select>
            <select
              value={form.agentId}
              onChange={(e) => setForm({ ...form, agentId: e.target.value })}
              className="rounded-xl border border-[#2A3830] bg-[#101613] px-3 py-2 text-sm text-[#EBF2EE]"
            >
              <option value="">CREO Core default</option>
              {agents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </div>
          <input
            placeholder="Short description"
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            className="w-full rounded-xl border border-[#2A3830] bg-[#101613] px-3 py-2 text-sm text-[#EBF2EE]"
          />
          <textarea
            required
            rows={3}
            placeholder="Prompt template executed when this automation runs..."
            value={form.promptTemplate}
            onChange={(e) => setForm({ ...form, promptTemplate: e.target.value })}
            className="w-full rounded-xl border border-[#2A3830] bg-[#101613] px-3 py-2 text-sm text-[#EBF2EE]"
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-xs text-[#B6C7BD]">
              <input
                type="checkbox"
                checked={form.requiresApproval}
                onChange={(e) => setForm({ ...form, requiresApproval: e.target.checked })}
              />
              Pause external actions for approval
            </label>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={resetForm}
                className="rounded-full border border-[#2B3931] px-4 py-1.5 text-xs text-[#CBDAD1]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-full bg-[#D7F2DE] px-4 py-1.5 text-xs font-semibold text-[#0C1A12]"
              >
                {editingId ? 'Save Changes' : 'Save Workflow'}
              </button>
            </div>
          </div>
        </form>
      )}

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-sm text-rose-200">
          {error}
        </div>
      )}

      {packNotice && (
        <div className="rounded-xl border border-[#2E4638] bg-[#18261E] px-4 py-2.5 text-xs text-[#9EEAB9]">
          {packNotice}
        </div>
      )}

      {tab === 'gmail_manager' ? (
        <GmailManagerPanel
          activeWorkspace={activeWorkspace}
          onReportCreated={onGmailReportCreated}
          onTasksChanged={onTasksChanged}
        />
      ) : tab === 'mine' ? (
        loading ? (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            <div className="h-36 rounded-2xl bg-[#18201C] animate-pulse" />
            <div className="h-36 rounded-2xl bg-[#18201C] animate-pulse" />
          </div>
        ) : visibleMine.length === 0 ? (
          <div className="rounded-2xl border border-[#25312B] bg-[#151C18] p-10 text-center space-y-4">
            <p className="text-sm text-[#8FA097]">
              No saved automations yet. Add the 6-workflow Free Starter Pack in one click, save any template from Free Tools, Personal, AI Dev, Creovisia, College, Hackathon &amp; Career, or CREO Ecosystem, or click New.
            </p>
            <button
              type="button"
              disabled={installingPack}
              onClick={() => void handleInstallStarterPack()}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#D7F2DE] px-4 py-2 text-xs font-semibold text-[#0C1A12] hover:bg-[#C3E9CE] disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {installingPack ? 'Adding Free Pack...' : 'Add Free Starter Pack (6 workflows)'}
            </button>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {visibleMine.map((item) => {
              const confirming = confirmDeleteId === item.id;
              return (
                <div
                  key={item.id}
                  className={`flex flex-col justify-between rounded-2xl border p-5 transition-colors ${
                    item.isEnabled
                      ? 'border-[#25312B] bg-[#18201C]'
                      : 'border-[#212A25] bg-[#141916] opacity-70'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#24322B] text-[#9EEAB9]">
                        <Sparkles className="w-4 h-4" />
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void handleToggleEnabled(item)}
                          title={item.isEnabled ? 'Pause automation' : 'Enable automation'}
                          aria-label={item.isEnabled ? 'Pause automation' : 'Enable automation'}
                          className="p-1.5 rounded-lg text-[#7D9186] hover:bg-[#24322B] hover:text-[#EBF2EE]"
                        >
                          {item.isEnabled ? (
                            <Pause className="w-3.5 h-3.5" />
                          ) : (
                            <Play className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleStartEdit(item)}
                          title="Edit automation"
                          aria-label="Edit automation"
                          className="p-1.5 rounded-lg text-[#7D9186] hover:bg-[#24322B] hover:text-[#EBF2EE]"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDuplicate(item)}
                          title="Duplicate automation"
                          aria-label="Duplicate automation"
                          className="p-1.5 rounded-lg text-[#7D9186] hover:bg-[#24322B] hover:text-[#EBF2EE]"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        {confirming ? (
                          <div className="flex items-center gap-1 ml-1">
                            <button
                              type="button"
                              onClick={() => void handleDelete(item.id)}
                              aria-label="Confirm delete automation"
                              className="flex h-6 w-6 items-center justify-center rounded-full bg-rose-500 text-white"
                            >
                              <Check className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              aria-label="Cancel delete"
                              className="flex h-6 w-6 items-center justify-center rounded-full bg-[#24322B] text-[#CFE0D6]"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(item.id)}
                            className="p-1.5 rounded-lg text-[#7D9186] hover:bg-rose-500/15 hover:text-rose-400"
                            aria-label="Delete automation"
                            title="Delete automation"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                    <h3 className="mt-4 font-display text-[15px] font-semibold text-[#EBF2EE]">
                      {item.name}
                    </h3>
                    <p className="mt-1 text-xs text-[#95A69C] line-clamp-2">
                      {item.description || item.promptTemplate}
                    </p>
                  </div>
                  <div className="mt-5 pt-3 border-t border-[#222D27] flex items-center justify-between gap-2">
                    <span className="text-[11px] text-[#7F9187]">
                      {TRIGGER_LABELS[item.triggerType] ?? item.triggerType} ·{' '}
                      <span className="capitalize">{item.executionMode}</span>
                    </span>
                    <button
                      type="button"
                      disabled={!item.isEnabled}
                      onClick={() => onRunAutomation(item.promptTemplate, item.executionMode)}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#5BE49B] hover:text-[#86EFAC] disabled:opacity-40"
                    >
                      <Play className="w-3.5 h-3.5" />
                      Run
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : (
        <div className="space-y-3">
          {isGlobalSearch && (
            <p className="text-xs text-[#8FA097]">
              Showing {visibleTemplates.length} matching templates across all categories
            </p>
          )}
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {visibleTemplates.length === 0 ? (
              <div className="col-span-full rounded-2xl border border-[#25312B] bg-[#151C18] p-8 text-center text-sm text-[#8FA097]">
                No matching templates found.
              </div>
            ) : (
              visibleTemplates.map((tpl) => {
                const Icon = tpl.Icon;
                const justSaved = savedNoticeId === tpl.id;
                return (
                  <div
                    key={tpl.id}
                    className={`group flex flex-col justify-between rounded-2xl border p-5 transition-colors hover:border-[#394E42] hover:bg-[#1C2621] ${
                      tpl.priority
                        ? 'border-[#2E4036] bg-[#18221D]'
                        : 'border-[#25312B] bg-[#18201C]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onRunAutomation(tpl.prompt, tpl.mode)}
                      className="text-left"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#24322B] text-[#C8DCD0]">
                          <Icon className="w-4 h-4" />
                        </span>
                        <span className="flex items-center gap-2 text-[10px] font-medium text-[#8FA097] truncate">
                          {isGlobalSearch && <span>{GROUP_LABELS[tpl.group]} ·</span>}
                          {tpl.tag && <span className="truncate">{tpl.tag}</span>}
                          <span className="font-mono text-[#6F8277]">#{tpl.number}</span>
                        </span>
                      </div>
                      <h3 className="mt-4 font-display text-[15px] font-semibold text-[#EBF2EE]">
                        {tpl.title}
                      </h3>
                      <p className="mt-1 text-xs leading-relaxed text-[#95A69C]">
                        {tpl.description}
                      </p>
                    </button>
                    <div className="mt-4 pt-3 border-t border-[#222D27] flex items-center justify-between text-xs">
                      <button
                        type="button"
                        onClick={() => void handleSaveTemplate(tpl)}
                        disabled={savingId === tpl.id}
                        className={`inline-flex items-center gap-1 transition-colors disabled:opacity-50 ${
                          justSaved
                            ? 'text-[#5BE49B] font-medium'
                            : 'text-[#8FA097] hover:text-[#EBF2EE]'
                        }`}
                      >
                        {justSaved ? (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            Saved
                          </>
                        ) : savingId === tpl.id ? (
                          'Saving...'
                        ) : (
                          'Save to mine'
                        )}
                      </button>
                      <div className="flex items-center gap-3">
                        <span className="text-[11px] text-[#6F8277] capitalize">{tpl.mode}</span>
                        <button
                          type="button"
                          onClick={() => onRunAutomation(tpl.prompt, tpl.mode)}
                          className="inline-flex items-center gap-1 font-medium text-[#5BE49B] hover:text-[#86EFAC]"
                        >
                          <Play className="w-3.5 h-3.5" />
                          Run
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
