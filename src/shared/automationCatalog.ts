import type { AutomationDTO, OrchestrationMode } from './types.ts';

export type AppId =
  | 'gmail'
  | 'youtube'
  | 'linkedin'
  | 'github'
  | 'calendar'
  | 'drive_docs'
  | 'meet_tasks'
  | 'notion'
  | 'messaging'
  | 'hn_devto'
  | 'so_npm'
  | 'research'
  | 'finance'
  | 'creo';

export type TemplateGroup =
  | 'tools'
  | 'personal'
  | 'dev'
  | 'creovisia'
  | 'college'
  | 'hackathon'
  | 'ecosystem';

export type AutomationIconName =
  | 'Mail'
  | 'Youtube'
  | 'Linkedin'
  | 'GitBranch'
  | 'Calendar'
  | 'CalendarClock'
  | 'FileText'
  | 'CheckSquare'
  | 'BookMarked'
  | 'Send'
  | 'Flame'
  | 'Package'
  | 'GraduationCap'
  | 'Coins'
  | 'Command'
  | 'Sun'
  | 'BookOpen'
  | 'HeartPulse'
  | 'ClipboardList'
  | 'Bell'
  | 'Moon'
  | 'Code2'
  | 'Bug'
  | 'FolderCheck'
  | 'Newspaper'
  | 'Wrench'
  | 'Briefcase'
  | 'Target'
  | 'Headphones'
  | 'MessageSquareText'
  | 'Receipt'
  | 'BarChart2'
  | 'Clock'
  | 'FileQuestion'
  | 'Microscope'
  | 'Cpu'
  | 'Trophy'
  | 'AlertTriangle'
  | 'Lightbulb'
  | 'Users'
  | 'UserCheck'
  | 'TrendingUp'
  | 'Layers'
  | 'Brain'
  | 'Activity'
  | 'Database'
  | 'GitMerge'
  | 'Workflow'
  | 'ShieldCheck'
  | 'RefreshCw'
  | 'HelpCircle'
  | 'Library'
  | 'SpellCheck'
  | 'CloudSun'
  | 'Zap'
  | 'Globe'
  | 'Mic'
  | 'Rocket'
  | 'Video'
  | 'Scissors'
  | 'ListVideo'
  | 'Sparkles'
  | 'Share2'
  | 'Inbox'
  | 'Megaphone'
  | 'GitPullRequest'
  | 'Tag'
  | 'Timer'
  | 'ShieldAlert'
  | 'FileSpreadsheet'
  | 'Calculator'
  | 'CreditCard'
  | 'Bot'
  | 'SlidersHorizontal'
  | 'Hash';

export interface AutomationAppMeta {
  id: AppId;
  name: string;
  shortName: string;
  tagline: string;
  icon: AutomationIconName;
  badgeText: string;
  accentText: string;
  accentBg: string;
  accentBorder: string;
  keywords: string[];
}

export interface AutomationTemplateItem {
  id: string;
  number: number;
  app: AppId;
  group: TemplateGroup;
  title: string;
  description: string;
  mode: OrchestrationMode;
  triggerType: AutomationDTO['triggerType'];
  prompt: string;
  tag?: string;
  priority?: boolean;
  icon: AutomationIconName;
}

export const GROUP_LABELS: Record<TemplateGroup, string> = {
  tools: 'Free Web & Tools',
  personal: 'Personal Productivity',
  dev: 'AI Developer',
  creovisia: 'Creovisia Business',
  college: 'College & Learning',
  hackathon: 'Hackathon & Career',
  ecosystem: 'CREO AI Ecosystem',
};

export const AUTOMATION_APPS: readonly AutomationAppMeta[] = [
  {
    id: 'gmail',
    name: 'Gmail',
    shortName: 'Gmail',
    tagline: 'Inbox triage, reply drafts, follow-ups, newsletters, and daily mail digests.',
    icon: 'Mail',
    badgeText: 'Google Workspace',
    accentText: 'text-[#FCA5A5]',
    accentBg: 'bg-[#3A1F21]',
    accentBorder: 'border-[#5D2E32]',
    keywords: ['gmail', 'email', 'inbox', 'newsletter', 'outreach mail', 'follow-up', 'vip sender'],
  },
  {
    id: 'youtube',
    name: 'YouTube',
    shortName: 'YouTube',
    tagline: 'Video summaries, scripts, hooks, SEO titles, chapters, Shorts, and audits.',
    icon: 'Youtube',
    badgeText: 'Content & Video',
    accentText: 'text-[#FDA4AF]',
    accentBg: 'bg-[#3B1D24]',
    accentBorder: 'border-[#5E2A36]',
    keywords: ['youtube', 'video', 'thumbnail', 'shorts', 'playlist', 'channel', 'timestamp'],
  },
  {
    id: 'linkedin',
    name: 'LinkedIn',
    shortName: 'LinkedIn',
    tagline: 'Posts, carousels, profile polish, comments, build-in-public updates, and DMs.',
    icon: 'Linkedin',
    badgeText: 'Brand & Growth',
    accentText: 'text-[#93C5FD]',
    accentBg: 'bg-[#18293D]',
    accentBorder: 'border-[#274363]',
    keywords: ['linkedin', 'carousel', 'headline', 'dm outreach', 'build-in-public', 'content calendar'],
  },
  {
    id: 'github',
    name: 'GitHub',
    shortName: 'GitHub',
    tagline: 'Repo scout, commits, PR & code reviews, issues, release notes, and backups.',
    icon: 'GitBranch',
    badgeText: 'Live Public + Token',
    accentText: 'text-[#CBD5E1]',
    accentBg: 'bg-[#212830]',
    accentBorder: 'border-[#34404D]',
    keywords: ['github', 'repo', 'commit', 'pull request', 'readme', 'release notes', 'issue triage', 'bug detection', 'code review'],
  },
  {
    id: 'calendar',
    name: 'Google Calendar',
    shortName: 'Calendar',
    tagline: 'Daily time-blocking, college schedules, focus blocks, weather, and deadlines.',
    icon: 'Calendar',
    badgeText: 'Google Workspace',
    accentText: 'text-[#7DD3FC]',
    accentBg: 'bg-[#162936]',
    accentBorder: 'border-[#234357]',
    keywords: ['calendar', 'schedule', 'timetable', 'time-block', 'focus block', 'weather', 'deadline monitor'],
  },
  {
    id: 'drive_docs',
    name: 'Drive & Docs',
    shortName: 'Drive & Docs',
    tagline: 'Proposals, PRDs, SOPs, resumes, literature matrices, and milestone docs.',
    icon: 'FileText',
    badgeText: 'Google Workspace',
    accentText: 'text-[#6EE7B7]',
    accentBg: 'bg-[#162E25]',
    accentBorder: 'border-[#244D3E]',
    keywords: ['drive', 'docs', 'google docs', 'sheets', 'proposal', 'prd', 'sop', 'resume', 'literature review'],
  },
  {
    id: 'meet_tasks',
    name: 'Meet & Tasks',
    shortName: 'Meet & Tasks',
    tagline: 'Meeting recaps, reminders, assignments, shutdown rituals, and team splits.',
    icon: 'CheckSquare',
    badgeText: 'Google Workspace',
    accentText: 'text-[#5EEAD4]',
    accentBg: 'bg-[#152E2B]',
    accentBorder: 'border-[#224C47]',
    keywords: ['google meet', 'meeting recap', 'tasks', 'assignment', 'reminder', 'nightly shutdown', 'sunday reset', 'team task'],
  },
  {
    id: 'notion',
    name: 'Notion',
    shortName: 'Notion',
    tagline: 'Second brain hubs, CRMs, content trackers, project boards, and decision logs.',
    icon: 'BookMarked',
    badgeText: 'Knowledge OS',
    accentText: 'text-[#E4E4E7]',
    accentBg: 'bg-[#26272B]',
    accentBorder: 'border-[#3E4047]',
    keywords: ['notion', 'second brain', 'crm pipeline', 'decision log', 'project hub', 'content os'],
  },
  {
    id: 'messaging',
    name: 'Telegram & Discord',
    shortName: 'Telegram / Discord',
    tagline: 'Bot digests, community moderation, alerts, announcements, and standup pings.',
    icon: 'Send',
    badgeText: 'Bots & Communities',
    accentText: 'text-[#A5B4FC]',
    accentBg: 'bg-[#1F233D]',
    accentBorder: 'border-[#333A63]',
    keywords: ['telegram', 'discord', 'slack', 'bot digest', 'community q&a', 'announcement', 'incident summary', 'standup ping'],
  },
  {
    id: 'hn_devto',
    name: 'HN & Dev.to',
    shortName: 'HN & Dev.to',
    tagline: 'Free live Hacker News radar, Dev.to tutorials, market briefs, and tech digests.',
    icon: 'Flame',
    badgeText: 'Free Live API',
    accentText: 'text-[#FCD34D]',
    accentBg: 'bg-[#332917]',
    accentBorder: 'border-[#544323]',
    keywords: ['hacker news', 'hn ', 'dev.to', 'devto', 'tech news', 'competitor market'],
  },
  {
    id: 'so_npm',
    name: 'Stack Overflow & npm',
    shortName: 'SO & npm',
    tagline: 'Free live debugging threads, npm package audits, comparisons, and MVP stacks.',
    icon: 'Package',
    badgeText: 'Free Live API',
    accentText: 'text-[#FDBA74]',
    accentBg: 'bg-[#352417]',
    accentBorder: 'border-[#573A24]',
    keywords: ['stack overflow', 'npm', 'dependency', 'package comparison', 'security & env', 'mvp sprint'],
  },
  {
    id: 'research',
    name: 'Research & Study',
    shortName: 'Research',
    tagline: 'arXiv, OpenAlex, Open Library, Dictionary, quizzes, viva prep, and ECE tracks.',
    icon: 'GraduationCap',
    badgeText: 'Free Live API',
    accentText: 'text-[#D8B4FE]',
    accentBg: 'bg-[#2B1F38]',
    accentBorder: 'border-[#48335E]',
    keywords: ['arxiv', 'openalex', 'open library', 'dictionary', 'quiz', 'exam', 'viva', 'study', 'ece', 'textbook', 'vocab'],
  },
  {
    id: 'finance',
    name: 'Finance & FX',
    shortName: 'Finance & FX',
    tagline: 'Free live Frankfurter FX rates, quotes, invoices, rates, and business reports.',
    icon: 'Coins',
    badgeText: 'Free Live API',
    accentText: 'text-[#BEF264]',
    accentBg: 'bg-[#262F18]',
    accentBorder: 'border-[#3F4F25]',
    keywords: ['frankfurter', 'currency', 'fx ', 'quote', 'invoice', 'freelance rate', 'subscription', 'business analytics'],
  },
  {
    id: 'creo',
    name: 'CREO AI Core',
    shortName: 'CREO Core',
    tagline: 'Multi-agent orchestration, memory, safety gates, career prep, and daily habits.',
    icon: 'Command',
    badgeText: 'Built-in OS',
    accentText: 'text-[#5BE49B]',
    accentBg: 'bg-[#192A21]',
    accentBorder: 'border-[#2A4737]',
    keywords: ['creo', 'agent', 'memory', 'workflow', 'standup', 'approval gate', 'journal', 'habit', 'hackathon', 'internship', 'pitch deck', 'lead capture', 'support'],
  },
];

export const AUTOMATION_APP_MAP = new Map<AppId, AutomationAppMeta>(
  AUTOMATION_APPS.map((a) => [a.id, a])
);

export const AUTOMATION_TEMPLATES: AutomationTemplateItem[] = [
  // ================= GMAIL (7) =================
  {
    id: 'email-assistant',
    number: 19,
    app: 'gmail',
    group: 'creovisia',
    priority: true,
    title: 'Email Assistant',
    description: 'Classifies emails and prepares approval-gated reply drafts.',
    mode: 'auto',
    triggerType: 'approval_gated',
    prompt:
      'Scan recent Gmail threads, classify them into Urgent / Client / Billing / FYI / Low Priority, and draft clear responses behind human approval before sending.',
    tag: 'Gmail · Approval',
    icon: 'Mail',
  },
  {
    id: 'ai-daily-briefing',
    number: 1,
    app: 'gmail',
    group: 'personal',
    priority: true,
    title: 'AI Daily Briefing',
    description: 'Combines urgent Gmail updates, calendar events, tasks, and weather.',
    mode: 'sequential',
    triggerType: 'daily_brief',
    prompt:
      'Run my AI Daily Briefing: combine my open tasks, upcoming Google Calendar events, urgent Gmail updates, and live weather (Open-Meteo) into a crisp top-priorities briefing for today.',
    tag: 'Gmail · Calendar',
    icon: 'Sun',
  },
  {
    id: 'gmail-inbox-zero',
    number: 66,
    app: 'gmail',
    group: 'personal',
    title: 'Inbox Zero Triage',
    description: 'Sorts unread mail into archive, reply-now, delegate, and task buckets.',
    mode: 'auto',
    triggerType: 'daily_brief',
    prompt:
      'Run an Inbox Zero triage on my recent Gmail messages: group items into Reply Today, Convert to Task, Read Later, and Safe to Archive, with suggested 1-line actions.',
    tag: 'Gmail · Triage',
    icon: 'Inbox',
  },
  {
    id: 'gmail-followup-chaser',
    number: 67,
    app: 'gmail',
    group: 'creovisia',
    title: 'Follow-Up Chaser',
    description: 'Spots unanswered sent threads and drafts polite nudge emails.',
    mode: 'auto',
    triggerType: 'approval_gated',
    prompt:
      'Find sent Gmail threads or client conversations that still need a reply, summarize the context, and draft short polite follow-ups queued for approval before sending.',
    tag: 'Gmail · Approval',
    icon: 'RefreshCw',
  },
  {
    id: 'gmail-newsletter-digest',
    number: 68,
    app: 'gmail',
    group: 'personal',
    title: 'Newsletter Digest',
    description: 'Condenses noisy newsletters into one 2-minute summary brief.',
    mode: 'single',
    triggerType: 'weekly_review',
    prompt:
      'Summarize the key insights, links, and takeaways from my tech, AI, and business newsletters this week into a scannable 2-minute digest.',
    tag: 'Gmail · Digest',
    icon: 'Newspaper',
  },
  {
    id: 'gmail-vip-alerts',
    number: 69,
    app: 'gmail',
    group: 'creovisia',
    title: 'VIP Sender Alerts',
    description: 'Prioritizes messages from clients, professors, or investors.',
    mode: 'auto',
    triggerType: 'daily_brief',
    prompt:
      'Check for high-priority Gmail threads from VIP senders (clients, professors, hackathon organizers, or recruiters) and surface immediate action items with deadlines.',
    tag: 'Gmail · Priority',
    icon: 'Bell',
  },
  {
    id: 'gmail-cold-outreach',
    number: 70,
    app: 'gmail',
    group: 'creovisia',
    title: 'Cold Outreach Drafter',
    description: 'Writes crisp, personalized cold emails behind human approval.',
    mode: 'single',
    triggerType: 'approval_gated',
    prompt:
      'Ask for the recipient, company, and goal, then draft a concise 4-sentence personalized cold email plus 1 follow-up queued for approval before sending.',
    tag: 'Gmail · Sales',
    icon: 'Send',
  },

  // ================= YOUTUBE (8) =================
  {
    id: 'youtube-video-summarizer',
    number: 71,
    app: 'youtube',
    group: 'tools',
    priority: true,
    title: 'YouTube Video Summarizer',
    description: 'Turns a video transcript or link into structured key takeaways.',
    mode: 'single',
    triggerType: 'manual',
    prompt:
      'Ask me for a YouTube topic, video URL, or pasted transcript, then produce an executive summary, top 7 takeaways, quotable insights, and actionable next steps.',
    tag: 'YouTube · Summary',
    icon: 'Youtube',
  },
  {
    id: 'youtube-script-writer',
    number: 72,
    app: 'youtube',
    group: 'creovisia',
    priority: true,
    title: 'Script & Hook Writer',
    description: 'Drafts retention-focused scripts with 3 opening hook options.',
    mode: 'sequential',
    triggerType: 'manual',
    prompt:
      'Act as a YouTube scriptwriter. Ask my video idea and target audience, then deliver 3 scroll-stopping hooks, a structured script with visual B-roll cues, and a natural CTA.',
    tag: 'YouTube · Script',
    icon: 'Video',
  },
  {
    id: 'youtube-seo-titles',
    number: 73,
    app: 'youtube',
    group: 'creovisia',
    title: 'Title & SEO Optimizer',
    description: 'Generates CTR-tested titles, keyword tags, and video descriptions.',
    mode: 'single',
    triggerType: 'manual',
    prompt:
      'Ask about my YouTube video topic, then generate 10 clickable high-CTR titles (under 60 chars), an SEO-friendly description, and 15 relevant search tags.',
    tag: 'YouTube · SEO',
    icon: 'TrendingUp',
  },
  {
    id: 'youtube-thumbnail-brief',
    number: 74,
    app: 'youtube',
    group: 'creovisia',
    title: 'Thumbnail Brief Creator',
    description: 'Designs 3 punchy thumbnail concepts with text and framing cues.',
    mode: 'single',
    triggerType: 'manual',
    prompt:
      'Ask for my video title and angle, then propose 3 high-contrast YouTube thumbnail concepts specifying composition, focal subject, 2–4 word overlay text, and emotion.',
    tag: 'YouTube · Design',
    icon: 'Sparkles',
  },
  {
    id: 'youtube-chapters-builder',
    number: 75,
    app: 'youtube',
    group: 'tools',
    title: 'Chapters & Timestamps',
    description: 'Converts raw transcripts into clean YouTube chapter markers.',
    mode: 'single',
    triggerType: 'manual',
    prompt:
      'Ask me to paste a timestamped YouTube transcript or outline, then organize it into clean, keyword-rich YouTube chapters starting at 00:00 ready to paste into the description.',
    tag: 'YouTube · Chapters',
    icon: 'Clock',
  },
  {
    id: 'youtube-shorts-repurposer',
    number: 76,
    app: 'youtube',
    group: 'creovisia',
    title: 'Shorts Repurposer',
    description: 'Extracts 5 viral 45-second Short scripts from one long video.',
    mode: 'sequential',
    triggerType: 'manual',
    prompt:
      'Ask for my long-form video notes or transcript, then extract 5 standalone YouTube Shorts/Reels scripts with punchy 2-second hooks, captions, and loopable endings.',
    tag: 'YouTube · Shorts',
    icon: 'Scissors',
  },
  {
    id: 'youtube-playlist-curator',
    number: 77,
    app: 'youtube',
    group: 'college',
    title: 'Learning Playlist Curator',
    description: 'Maps a sequenced YouTube study roadmap for any tech or ECE skill.',
    mode: 'auto',
    triggerType: 'manual',
    prompt:
      'Ask what skill or subject I want to learn (e.g., Verilog, Next.js, LLMs), then design a structured YouTube learning path from beginner to project-ready with search queries and milestones.',
    tag: 'YouTube · Study',
    icon: 'ListVideo',
  },
  {
    id: 'youtube-competitor-audit',
    number: 78,
    app: 'youtube',
    group: 'creovisia',
    title: 'Competitor Channel Audit',
    description: 'Breaks down top videos, content gaps, and series ideas in a niche.',
    mode: 'parallel',
    triggerType: 'weekly_review',
    prompt:
      'Analyze my YouTube niche (ask my channel topic and 2–3 competitors) to spot winning formats, title patterns, underserved viewer questions, and 5 video ideas to publish next.',
    tag: 'YouTube · Strategy',
    icon: 'BarChart2',
  },

  // ================= LINKEDIN (8) =================
  {
    id: 'linkedin-content-assistant',
    number: 37,
    app: 'linkedin',
    group: 'hackathon',
    priority: true,
    title: 'LinkedIn Content Assistant',
    description: 'Writes authentic, high-engagement posts without cheesy buzzwords.',
    mode: 'single',
    triggerType: 'manual',
    prompt:
      'Write authentic, high-engagement LinkedIn posts about my projects, hackathons, Creovisia milestones, or ECE/AI learnings—without cheesy buzzwords. Ask what I want to share first.',
    tag: 'LinkedIn · Brand',
    icon: 'Linkedin',
  },
  {
    id: 'linkedin-carousel-builder',
    number: 79,
    app: 'linkedin',
    group: 'creovisia',
    priority: true,
    title: 'Carousel Slide Builder',
    description: 'Turns ideas into an 8–10 slide LinkedIn PDF carousel outline.',
    mode: 'sequential',
    triggerType: 'manual',
    prompt:
      'Ask for my topic or draft notes, then build a swipe-worthy 9-slide LinkedIn carousel (cover hook, clear visual copy per slide, key framework, and closing CTA) plus post caption.',
    tag: 'LinkedIn · Carousel',
    icon: 'Layers',
  },
  {
    id: 'linkedin-profile-optimizer',
    number: 80,
    app: 'linkedin',
    group: 'hackathon',
    title: 'Profile & Headline Optimizer',
    description: 'Polishes headline, About section, and featured project bullets.',
    mode: 'single',
    triggerType: 'manual',
    prompt:
      'Ask for my current LinkedIn headline/About section and target role, then rewrite them for recruiter searchability, strong founder/builder positioning, and clear proof of work.',
    tag: 'LinkedIn · Career',
    icon: 'UserCheck',
  },
  {
    id: 'linkedin-comment-helper',
    number: 81,
    app: 'linkedin',
    group: 'creovisia',
    title: 'Comment Engagement Helper',
    description: 'Drafts thoughtful, non-generic comments to grow network reach.',
    mode: 'single',
    triggerType: 'manual',
    prompt:
      'Ask me to paste a LinkedIn post I want to engage with, then draft 3 thoughtful, concise comments (insightful add-on, smart question, relatable builder take).',
    tag: 'LinkedIn · Growth',
    icon: 'MessageSquareText',
  },
  {
    id: 'linkedin-build-in-public',
    number: 82,
    app: 'linkedin',
    group: 'creovisia',
    title: 'Build-in-Public Post',
    description: 'Transforms weekly dev commits or wins into a transparent update.',
    mode: 'auto',
    triggerType: 'weekly_review',
    prompt:
      'Turn my weekly engineering milestones, shipped features, or lessons learned (check tasks/GitHub or ask me) into a compelling build-in-public LinkedIn update.',
    tag: 'LinkedIn · Founder',
    icon: 'Rocket',
  },
  {
    id: 'linkedin-dm-outreach',
    number: 83,
    app: 'linkedin',
    group: 'hackathon',
    title: 'Cold DM Outreach Drafter',
    description: 'Writes crisp referral, founder, and client DMs with high reply rates.',
    mode: 'single',
    triggerType: 'approval_gated',
    prompt:
      'Ask who I want to message on LinkedIn and why (internship referral, collaboration, client pitch), then write 2 short, respectful DM variants with zero fluff.',
    tag: 'LinkedIn · Outreach',
    icon: 'Send',
  },
  {
    id: 'linkedin-hackathon-story',
    number: 84,
    app: 'linkedin',
    group: 'hackathon',
    title: 'Hackathon Win Story',
    description: 'Shapes a project demo or hackathon finish into a viral story post.',
    mode: 'single',
    triggerType: 'manual',
    prompt:
      'Ask about my hackathon or project build (problem, stack, struggle, result, team), then craft an authentic LinkedIn story post with clear takeaways and a demo CTA.',
    tag: 'LinkedIn · Story',
    icon: 'Trophy',
  },
  {
    id: 'content-calendar-agent',
    number: 20,
    app: 'linkedin',
    group: 'creovisia',
    title: 'Content Calendar Agent',
    description: 'Plans 2 weeks of LinkedIn posts, carousels, and cross-posts.',
    mode: 'sequential',
    triggerType: 'weekly_review',
    prompt:
      'Create a 2-week Creovisia social media Content Calendar with post ideas, hooks, formats (LinkedIn post, Carousel, YouTube Short), CTAs, and best posting cadence.',
    tag: 'LinkedIn · Calendar',
    icon: 'Calendar',
  },

  // ================= GITHUB (9) =================
  {
    id: 'github-daily-activity',
    number: 8,
    app: 'github',
    group: 'dev',
    priority: true,
    title: 'GitHub Daily Activity',
    description: 'Tracks commits, PRs, issues, and repository activity.',
    mode: 'auto',
    triggerType: 'daily_brief',
    prompt:
      'Check my connected GitHub repositories and summarize recent commits, open pull requests, issues, and overall repo activity for today.',
    tag: 'GitHub · Live',
    icon: 'GitBranch',
  },
  {
    id: 'opensource-repo-scout',
    number: 49,
    app: 'github',
    group: 'tools',
    priority: true,
    title: 'Open-Source Repo Scout',
    description: 'Finds top-starred public GitHub repos with zero token required.',
    mode: 'auto',
    triggerType: 'manual',
    prompt:
      'Search public GitHub repositories for trending open-source AI agent starter kits and developer tools. Compare stars, languages, and pick the best one to fork or study.',
    tag: 'Free · GitHub Public',
    icon: 'Globe',
  },
  {
    id: 'ai-code-reviewer',
    number: 9,
    app: 'github',
    group: 'dev',
    priority: true,
    title: 'AI Code Reviewer',
    description: 'Reviews code diffs for bugs, edge cases, security, and refactors.',
    mode: 'single',
    triggerType: 'manual',
    prompt:
      'Act as an AI Code Reviewer (Forge + Shield Security style). Ask me to paste code or a PR diff, then review correctness, edge cases, security risks, performance, and cleaner refactors.',
    tag: 'GitHub · Forge',
    icon: 'Code2',
  },
  {
    id: 'bug-detection-agent',
    number: 10,
    app: 'github',
    group: 'dev',
    priority: true,
    title: 'Bug Detection Agent',
    description: 'Analyzes error logs and stack traces to suggest minimal fixes.',
    mode: 'single',
    triggerType: 'manual',
    prompt:
      'Act as a Bug Detection Agent. Ask for the error logs, stack trace, or failing snippet, isolate the root cause, and provide the minimal clean fix with verification steps.',
    tag: 'GitHub · Debug',
    icon: 'Bug',
  },
  {
    id: 'readme-generator',
    number: 12,
    app: 'github',
    group: 'dev',
    title: 'README Generator',
    description: 'Generates clean project documentation with setup and usage.',
    mode: 'single',
    triggerType: 'manual',
    prompt:
      'Generate a crisp, developer-ready README.md with overview, features, architecture, setup steps, env vars, and usage examples. Ask about the project or repo first.',
    tag: 'GitHub · Docs',
    icon: 'FileText',
  },
  {
    id: 'github-backup-monitor',
    number: 13,
    app: 'github',
    group: 'dev',
    title: 'GitHub Backup Monitor',
    description: 'Audits repos for stale commits, missing docs, and backup gaps.',
    mode: 'auto',
    triggerType: 'weekly_review',
    prompt:
      'Audit my GitHub repositories and cloud storage (Drive/Dropbox) backup status. Flag repos that have stale commits, missing README/license, or no documented backup plan.',
    tag: 'GitHub · Vault',
    icon: 'FolderCheck',
  },
  {
    id: 'github-release-notes',
    number: 85,
    app: 'github',
    group: 'dev',
    title: 'Release Notes Writer',
    description: 'Turns merged PRs and commit logs into polished changelogs.',
    mode: 'single',
    triggerType: 'manual',
    prompt:
      'Ask for my recent commits or merged PR titles, then format clean semantic-version release notes grouped into Features, Fixes, Performance, and Breaking Changes.',
    tag: 'GitHub · Changelog',
    icon: 'Tag',
  },
  {
    id: 'github-issue-triager',
    number: 86,
    app: 'github',
    group: 'dev',
    title: 'Issue Triager & Labeler',
    description: 'Classifies GitHub issues by severity, labels, and repro clarity.',
    mode: 'auto',
    triggerType: 'manual',
    prompt:
      'Ask me to paste open GitHub issue descriptions, then assign recommended labels (bug, enhancement, good-first-issue, P0/P1), identify missing repro steps, and suggest owners.',
    tag: 'GitHub · Issues',
    icon: 'ShieldAlert',
  },
  {
    id: 'github-pr-description',
    number: 87,
    app: 'github',
    group: 'dev',
    title: 'PR Description Builder',
    description: 'Writes clear pull request summaries with test checklists.',
    mode: 'single',
    triggerType: 'manual',
    prompt:
      'Ask for my git diff summary or changed files, then write a concise GitHub Pull Request description covering What Changed, Why, Screenshots/UI Impact, Risk, and Test Plan.',
    tag: 'GitHub · PRs',
    icon: 'GitPullRequest',
  },

  // ================= GOOGLE CALENDAR (6) =================
  {
    id: 'smart-daily-planner',
    number: 2,
    app: 'calendar',
    group: 'personal',
    priority: true,
    title: 'Smart Daily Planner',
    description: 'Creates a time-blocked schedule based on tasks and calendar.',
    mode: 'auto',
    triggerType: 'daily_brief',
    prompt:
      'Build a Smart Daily Planner time-blocked schedule based on my open Google Tasks/workspace tasks and today’s Google Calendar events. Protect focus blocks and include short breaks.',
    tag: 'Calendar · Tasks',
    icon: 'CalendarClock',
  },
  {
    id: 'college-schedule-assistant',
    number: 24,
    app: 'calendar',
    group: 'college',
    title: 'College Schedule Assistant',
    description: 'Balances lectures, labs, clubs, and deep study blocks.',
    mode: 'auto',
    triggerType: 'daily_brief',
    prompt:
      'Organize my college timetable, lab sessions, club activities, and study blocks using Google Calendar and tasks so nothing overlaps and I keep free recovery time.',
    tag: 'Calendar · College',
    icon: 'Clock',
  },
  {
    id: 'hackathon-deadline-monitor',
    number: 32,
    app: 'calendar',
    group: 'hackathon',
    title: 'Hackathon Deadline Monitor',
    description: 'Tracks registration cutoffs, freeze times, and judging slots.',
    mode: 'auto',
    triggerType: 'daily_brief',
    prompt:
      'Monitor my active hackathon registrations, prototype freeze dates, PPT/video submissions, and judging schedules. Warn me about any upcoming cutoffs.',
    tag: 'Calendar · Deadlines',
    icon: 'AlertTriangle',
  },
  {
    id: 'morning-weather-commute',
    number: 56,
    app: 'calendar',
    group: 'personal',
    title: 'Weather & Day Plan',
    description: 'Pairs live Open-Meteo weather with your tasks and schedule.',
    mode: 'auto',
    triggerType: 'daily_brief',
    prompt:
      'Check the live Open-Meteo weather forecast for my city (ask if unknown) and pair it with my calendar and tasks to suggest outfit, commute buffer, and outdoor window.',
    tag: 'Free · Open-Meteo',
    icon: 'CloudSun',
  },
  {
    id: 'calendar-weekly-audit',
    number: 88,
    app: 'calendar',
    group: 'personal',
    title: 'Weekly Time Audit',
    description: 'Breaks down meeting load vs deep work hours this week.',
    mode: 'auto',
    triggerType: 'weekly_review',
    prompt:
      'Audit my Google Calendar for this week: categorize hours into Deep Work, Meetings, Classes, Admin, and Recovery, then suggest 3 edits to reclaim focus time next week.',
    tag: 'Calendar · Audit',
    icon: 'BarChart2',
  },
  {
    id: 'calendar-focus-protector',
    number: 89,
    app: 'calendar',
    group: 'personal',
    title: 'Focus Block Protector',
    description: 'Plans uninterrupted 90-minute maker blocks around meetings.',
    mode: 'single',
    triggerType: 'weekly_review',
    prompt:
      'Inspect my upcoming calendar windows and recommend the best 90-minute uninterrupted focus blocks for coding, writing, or exam prep, plus polite decline replies for low-value invites.',
    tag: 'Calendar · Focus',
    icon: 'Timer',
  },

  // ================= DRIVE & DOCS (6) =================
  {
    id: 'proposal-generator',
    number: 21,
    app: 'drive_docs',
    group: 'creovisia',
    title: 'Proposal Generator',
    description: 'Creates crisp client proposals with scope, timeline, and pricing.',
    mode: 'sequential',
    triggerType: 'manual',
    prompt:
      'Generate a crisp, persuasive Creovisia client proposal including problem statement, scope, deliverables, timeline, pricing tiers, assumptions, and next steps. Ask for the client brief first.',
    tag: 'Docs · Sales',
    icon: 'MessageSquareText',
  },
  {
    id: 'project-progress-tracker',
    number: 11,
    app: 'drive_docs',
    group: 'dev',
    title: 'Project Progress Tracker',
    description: 'Builds milestone status reports across active repos and tasks.',
    mode: 'sequential',
    triggerType: 'weekly_review',
    prompt:
      'Review my active development projects and workspace tasks to build a clear milestone progress tracker showing completed work, blockers, and next sprint goals.',
    tag: 'Sheets · Tracker',
    icon: 'FileSpreadsheet',
  },
  {
    id: 'literature-review-matrix',
    number: 62,
    app: 'drive_docs',
    group: 'college',
    priority: true,
    title: 'Literature Review Matrix',
    description: 'Combines arXiv, OpenAlex, and Open Library into a study table.',
    mode: 'parallel',
    triggerType: 'weekly_review',
    prompt:
      'Build a structured literature review matrix using live arXiv papers, OpenAlex citations, and Open Library textbooks on my topic (ask the topic or use Edge AI). Include methods and research gaps.',
    tag: 'Docs · arXiv',
    icon: 'BookOpen',
  },
  {
    id: 'resume-improvement-agent',
    number: 35,
    app: 'drive_docs',
    group: 'hackathon',
    title: 'Resume Improvement Agent',
    description: 'Reviews your resume for ATS clarity, metrics, and positioning.',
    mode: 'single',
    triggerType: 'manual',
    prompt:
      'Review my resume for ATS clarity, strong action verbs, quantified project impact, and technical positioning (AI/Full-stack/ECE). Ask me to paste my resume or target role first.',
    tag: 'Docs · Career',
    icon: 'UserCheck',
  },
  {
    id: 'docs-sop-writer',
    number: 90,
    app: 'drive_docs',
    group: 'creovisia',
    title: 'SOP & Process Writer',
    description: 'Turns rough steps into a clean Google Doc standard procedure.',
    mode: 'single',
    triggerType: 'manual',
    prompt:
      'Ask for a messy workflow or checklist I want to standardize, then format it into a clear SOP document with Owner, Prerequisites, Step-by-Step Instructions, QA Checklist, and Rollback.',
    tag: 'Docs · Ops',
    icon: 'ClipboardList',
  },
  {
    id: 'docs-prd-drafter',
    number: 91,
    app: 'drive_docs',
    group: 'dev',
    title: 'Spec & PRD Drafter',
    description: 'Drafts crisp product requirement docs with scope and edge cases.',
    mode: 'sequential',
    triggerType: 'manual',
    prompt:
      'Ask for my product or feature idea, then draft a tight 1-page PRD covering Problem, Users, Goals/Non-Goals, User Flows, Data Model, Edge Cases, and Launch Criteria.',
    tag: 'Docs · Product',
    icon: 'FileText',
  },

  // ================= MEET & TASKS (6) =================
  {
    id: 'smart-reminder-agent',
    number: 6,
    app: 'meet_tasks',
    group: 'personal',
    priority: true,
    title: 'Smart Reminder Agent',
    description: 'Audits unfinished tasks and deadlines across Google Tasks & workspace.',
    mode: 'auto',
    triggerType: 'daily_brief',
    prompt:
      'Act as my Smart Reminder Agent: audit my unfinished tasks and upcoming deadlines across workspace tasks, Google Tasks, and Calendar, and surface urgent follow-ups in priority order.',
    tag: 'Tasks · Alerts',
    icon: 'Bell',
  },
  {
    id: 'assignment-deadline-tracker',
    number: 25,
    app: 'meet_tasks',
    group: 'college',
    title: 'Assignment Deadline Tracker',
    description: 'Tracks submissions, ranks by urgency, and suggests start times.',
    mode: 'auto',
    triggerType: 'daily_brief',
    prompt:
      'Track all upcoming college assignments, lab records, and submission deadlines. Rank them by urgency and effort, and propose when to start each one.',
    tag: 'Tasks · College',
    icon: 'CheckSquare',
  },
  {
    id: 'nightly-shutdown',
    number: 7,
    app: 'meet_tasks',
    group: 'personal',
    title: 'Nightly Shutdown',
    description: "Summarizes the day and prepares tomorrow's top 3 priorities.",
    mode: 'auto',
    triggerType: 'daily_brief',
    prompt:
      'Run my Nightly Shutdown ritual: summarize today’s accomplishments, close open loops, roll forward unfinished items, and lock in tomorrow’s top 3 priorities.',
    tag: 'Tasks · Daily',
    icon: 'Moon',
  },
  {
    id: 'sunday-reset-ritual',
    number: 57,
    app: 'meet_tasks',
    group: 'personal',
    title: 'Sunday Reset & Prep',
    description: 'Clears clutter and locks in next week’s top 3 outcomes.',
    mode: 'sequential',
    triggerType: 'weekly_review',
    prompt:
      'Guide me through a calm Sunday Reset: audit unfinished tasks, capture lingering thoughts into memory, review budget/habits, and define my top 3 focus outcomes for Monday.',
    tag: 'Tasks · Weekly',
    icon: 'RefreshCw',
  },
  {
    id: 'team-task-coordinator',
    number: 34,
    app: 'meet_tasks',
    group: 'hackathon',
    title: 'Team Task Coordinator',
    description: 'Splits work across owners with hourly checkpoints and deadlines.',
    mode: 'sequential',
    triggerType: 'manual',
    prompt:
      'Help coordinate our hackathon/project team: split work across backend, frontend, hardware/AI, and pitch deck with owners, hourly checkpoints, and integration deadlines.',
    tag: 'Tasks · Team',
    icon: 'Users',
  },
  {
    id: 'meet-recap-actions',
    number: 92,
    app: 'meet_tasks',
    group: 'creovisia',
    priority: true,
    title: 'Meeting Recap & Actions',
    description: 'Converts Google Meet notes into decisions, owners, and due dates.',
    mode: 'sequential',
    triggerType: 'manual',
    prompt:
      'Ask me to paste raw Google Meet notes or a transcript, then extract a concise summary, key decisions, open questions, and an action-item task list with owner and due date.',
    tag: 'Meet · Recap',
    icon: 'Mic',
  },

  // ================= NOTION (6) =================
  {
    id: 'notion-second-brain',
    number: 93,
    app: 'notion',
    group: 'personal',
    title: 'Second Brain Organizer',
    description: 'Structures scattered notes into a clean PARA Notion workspace.',
    mode: 'sequential',
    triggerType: 'weekly_review',
    prompt:
      'Ask for my active projects, areas, and notes, then design a minimal PARA Notion structure (Projects, Areas, Resources, Archive) with exact properties and linked views.',
    tag: 'Notion · PARA',
    icon: 'BookMarked',
  },
  {
    id: 'notion-project-hub',
    number: 94,
    app: 'notion',
    group: 'dev',
    title: 'Project Hub Builder',
    description: 'Designs a Notion database blueprint with sprints, bugs, and specs.',
    mode: 'single',
    triggerType: 'manual',
    prompt:
      'Ask about my software or hardware project, then generate a clean Notion Project Hub schema covering Tasks, Milestones, Specs, Risk Log, and Sprint Review views.',
    tag: 'Notion · Projects',
    icon: 'Layers',
  },
  {
    id: 'notion-content-os',
    number: 95,
    app: 'notion',
    group: 'creovisia',
    title: 'Content OS Tracker',
    description: 'Maps YouTube, LinkedIn, and blog drafts in one Notion pipeline.',
    mode: 'single',
    triggerType: 'manual',
    prompt:
      'Design a lightweight Notion Content OS database tracking Idea → Scripting → Recording → Edit → Scheduled → Published across YouTube, LinkedIn, and blogs with repurposing checkboxes.',
    tag: 'Notion · Content',
    icon: 'Calendar',
  },
  {
    id: 'notion-crm-pipeline',
    number: 96,
    app: 'notion',
    group: 'creovisia',
    title: 'Client CRM Pipeline',
    description: 'Sets up a founder-friendly Notion CRM for leads and retainers.',
    mode: 'single',
    triggerType: 'manual',
    prompt:
      'Create a streamlined Notion CRM pipeline template for Creovisia with database properties (Stage, Deal Value, Source, Next Follow-Up, Owner), views, and weekly review filters.',
    tag: 'Notion · CRM',
    icon: 'Target',
  },
  {
    id: 'notion-weekly-template',
    number: 97,
    app: 'notion',
    group: 'personal',
    title: 'Weekly Review Template',
    description: 'Generates a clean copy-paste Notion weekly reflection page.',
    mode: 'single',
    triggerType: 'weekly_review',
    prompt:
      'Generate a ready-to-paste Notion Weekly Review page template including Wins, Energy Check, Missed Goals, Lessons Learned, Next Week Top 3, and Gratitude.',
    tag: 'Notion · Review',
    icon: 'ClipboardList',
  },
  {
    id: 'notion-decision-log',
    number: 98,
    app: 'notion',
    group: 'ecosystem',
    title: 'Decision Log Creator',
    description: 'Documents key tech or business choices, trade-offs, and review dates.',
    mode: 'single',
    triggerType: 'manual',
    prompt:
      'Ask about a decision I am facing, then format an Architecture/Business Decision Record (ADR) for Notion with Context, Options, Trade-offs, Final Choice, and 30-day review criteria.',
    tag: 'Notion · ADR',
    icon: 'GitMerge',
  },

  // ================= TELEGRAM & DISCORD (6) =================
  {
    id: 'msg-daily-digest-bot',
    number: 99,
    app: 'messaging',
    group: 'personal',
    title: 'Daily Digest Bot Brief',
    description: 'Formats a punchy Telegram/Discord morning update under 15 lines.',
    mode: 'auto',
    triggerType: 'daily_brief',
    prompt:
      'Compile a mobile-friendly morning briefing formatted specifically for Telegram or Discord (compact bullets, top 3 tasks, urgent alerts, weather) under 15 lines.',
    tag: 'Telegram · Discord',
    icon: 'Send',
  },
  {
    id: 'msg-community-mod',
    number: 100,
    app: 'messaging',
    group: 'creovisia',
    title: 'Community Q&A Moderator',
    description: 'Drafts friendly, accurate Discord/Telegram answers and FAQ entries.',
    mode: 'single',
    triggerType: 'approval_gated',
    prompt:
      'Ask me to paste a community question from Discord or Telegram, then draft a concise, helpful reply plus a reusable FAQ snippet if the question is likely to repeat.',
    tag: 'Discord · Support',
    icon: 'Headphones',
  },
  {
    id: 'msg-announcement-writer',
    number: 101,
    app: 'messaging',
    group: 'creovisia',
    title: 'Server Announcement Writer',
    description: 'Creates crisp launch, update, and event announcements for channels.',
    mode: 'single',
    triggerType: 'manual',
    prompt:
      'Ask about my launch, feature drop, or event, then write a clear Discord/Telegram announcement formatted with scannable bullets, key link slot, and call to action.',
    tag: 'Telegram · Discord',
    icon: 'Megaphone',
  },
  {
    id: 'msg-incident-summary',
    number: 102,
    app: 'messaging',
    group: 'dev',
    title: 'Alert & Incident Summary',
    description: 'Translates raw error alerts into calm, actionable team pings.',
    mode: 'single',
    triggerType: 'manual',
    prompt:
      'Ask me to paste a Sentry/server error or downtime report, then craft a clear status alert for Discord/Telegram detailing Impact, Cause, Current Status, and Next Update ETA.',
    tag: 'Discord · Ops',
    icon: 'AlertTriangle',
  },
  {
    id: 'msg-hackathon-standup',
    number: 103,
    app: 'messaging',
    group: 'hackathon',
    title: 'Hackathon Standup Ping',
    description: 'Generates tight async check-in prompts for team chat channels.',
    mode: 'single',
    triggerType: 'manual',
    prompt:
      'Create a crisp async standup message for our hackathon Discord/Telegram group asking each member for Done, Doing Next, Blockers, and Demo Readiness score.',
    tag: 'Hackathon · Chat',
    icon: 'Hash',
  },
  {
    id: 'msg-bot-blueprint',
    number: 104,
    app: 'messaging',
    group: 'dev',
    title: 'Bot Command Blueprint',
    description: 'Designs slash commands and webhook handlers for Telegram or Discord.',
    mode: 'sequential',
    triggerType: 'manual',
    prompt:
      'Ask what workflow I want to trigger from Telegram or Discord, then design the bot command list, payload schema, auth guardrails, and minimal webhook implementation plan.',
    tag: 'Bot · Webhook',
    icon: 'Bot',
  },

  // ================= HACKER NEWS & DEV.TO (5) =================
  {
    id: 'hn-ai-radar',
    number: 48,
    app: 'hn_devto',
    group: 'tools',
    priority: true,
    title: 'Hacker News AI Radar',
    description: 'Pulls top live Hacker News stories on AI, tools, and engineering.',
    mode: 'auto',
    triggerType: 'daily_brief',
    prompt:
      'Search Hacker News for top AI and LLM stories today. Summarize the 5 most impactful discussions, key takeaways, and why they matter for developers and founders.',
    tag: 'Free · Hacker News',
    icon: 'Flame',
  },
  {
    id: 'devto-tutorial-curator',
    number: 51,
    app: 'hn_devto',
    group: 'tools',
    title: 'Dev.to Tutorial Curator',
    description: 'Curates practical Dev.to articles into a crisp reading path.',
    mode: 'auto',
    triggerType: 'weekly_review',
    prompt:
      'Pull top Dev.to tutorials on AI and React/TypeScript development, rank them by practical value and reading time, and build a focused weekend reading list.',
    tag: 'Free · Dev.to',
    icon: 'Newspaper',
  },
  {
    id: 'tech-news-digest',
    number: 14,
    app: 'hn_devto',
    group: 'dev',
    title: 'Tech News Digest',
    description: 'Summarizes important AI, ECE, and developer news.',
    mode: 'parallel',
    triggerType: 'daily_brief',
    prompt:
      'Compile a focused Tech News Digest covering the most important recent developments in AI/LLMs, ECE/embedded/VLSI, and software engineering (using arXiv & Hugging Face where helpful).',
    tag: 'Free · AI · ECE',
    icon: 'Globe',
  },
  {
    id: 'competitor-market-snapshot',
    number: 61,
    app: 'hn_devto',
    group: 'creovisia',
    title: 'Competitor Market Snapshot',
    description: 'Blends Hacker News, Wikipedia, and Wikidata into a market brief.',
    mode: 'parallel',
    triggerType: 'weekly_review',
    prompt:
      'Create a concise competitor and market snapshot using live Hacker News discussions, Wikipedia context, and Wikidata facts. Highlight positioning gaps and opportunities.',
    tag: 'Free · HN · Wiki',
    icon: 'TrendingUp',
  },
  {
    id: 'hn-viral-topics',
    number: 105,
    app: 'hn_devto',
    group: 'creovisia',
    title: 'Viral Dev Topic Miner',
    description: 'Turns trending HN & Dev.to debates into YouTube/LinkedIn angles.',
    mode: 'auto',
    triggerType: 'weekly_review',
    prompt:
      'Search Hacker News and Dev.to for hot AI and web engineering debates right now, then propose 5 original content angles ready for LinkedIn posts or YouTube videos.',
    tag: 'Free · Content Ideas',
    icon: 'Lightbulb',
  },

  // ================= STACK OVERFLOW & NPM (5) =================
  {
    id: 'stackoverflow-fix-finder',
    number: 50,
    app: 'so_npm',
    group: 'tools',
    priority: true,
    title: 'Stack Overflow Fix Finder',
    description: 'Pulls live Stack Overflow threads to solve coding bugs fast.',
    mode: 'single',
    triggerType: 'manual',
    prompt:
      'Search Stack Overflow for my error or coding issue (ask me for the exact error message first), then explain the root cause and provide the cleanest verified fix.',
    tag: 'Free · Stack Overflow',
    icon: 'HelpCircle',
  },
  {
    id: 'npm-dependency-auditor',
    number: 52,
    app: 'so_npm',
    group: 'tools',
    title: 'npm Dependency Auditor',
    description: 'Checks live npm package versions, scores, and lean alternatives.',
    mode: 'single',
    triggerType: 'manual',
    prompt:
      'Look up live npm Registry packages for my feature need (ask what I am building first), compare latest versions and scores, and recommend the cleanest lightweight option.',
    tag: 'Free · npm Registry',
    icon: 'Package',
  },
  {
    id: 'api-package-comparison',
    number: 58,
    app: 'so_npm',
    group: 'dev',
    title: 'API & Package Comparison',
    description: 'Compares libraries using live npm and public GitHub stats.',
    mode: 'parallel',
    triggerType: 'manual',
    prompt:
      'Compare 2–3 npm packages or open-source GitHub repositories for my project (ask which stack first) using live stars, versions, bundle trade-offs, and maintenance signals.',
    tag: 'Free · npm · GitHub',
    icon: 'Zap',
  },
  {
    id: 'six-hour-mvp-sprint',
    number: 64,
    app: 'so_npm',
    group: 'hackathon',
    priority: true,
    title: '6-Hour MVP Sprint Plan',
    description: 'Scouts public GitHub starters & npm libs for fast hackathon builds.',
    mode: 'sequential',
    triggerType: 'manual',
    prompt:
      'Design a ruthless 6-hour hackathon MVP architecture using live public GitHub starter repos and npm packages. Output an hourly checklist prioritizing a working live demo.',
    tag: 'Free · GitHub · npm',
    icon: 'Rocket',
  },
  {
    id: 'security-env-audit',
    number: 59,
    app: 'so_npm',
    group: 'dev',
    title: 'Security & Env Audit',
    description: 'Checks configs and snippets for leaked secrets or risky permissions.',
    mode: 'single',
    triggerType: 'manual',
    prompt:
      'Act as Shield Security and audit my project config, API route, or env setup (ask me to paste it) for leaked secrets, missing input validation, and overly broad rules.',
    tag: 'Shield · Safety',
    icon: 'ShieldCheck',
  },

  // ================= RESEARCH & STUDY (8) =================
  {
    id: 'research-paper-digest',
    number: 29,
    app: 'research',
    group: 'college',
    priority: true,
    title: 'Research Paper Digest',
    description: 'Searches arXiv & OpenAlex and summarizes key methods and results.',
    mode: 'auto',
    triggerType: 'weekly_review',
    prompt:
      'Search arXiv and OpenAlex for top papers on my chosen research topic and summarize problem, method, key results, limitations, and potential project ideas.',
    tag: 'Free · arXiv · OpenAlex',
    icon: 'Microscope',
  },
  {
    id: 'textbook-reading-finder',
    number: 54,
    app: 'research',
    group: 'tools',
    title: 'Textbook & Reading Finder',
    description: 'Finds classic books and study refs on Open Library for free.',
    mode: 'auto',
    triggerType: 'manual',
    prompt:
      'Search Open Library for foundational textbooks and reference books on digital electronics, embedded systems, or machine learning and list the top 5 with publication years.',
    tag: 'Free · Open Library',
    icon: 'Library',
  },
  {
    id: 'vocab-technical-glossary',
    number: 55,
    app: 'research',
    group: 'tools',
    title: 'Vocab & Technical Glossary',
    description: 'Pulls live Dictionary definitions, examples, and plain explanations.',
    mode: 'single',
    triggerType: 'manual',
    prompt:
      'Define the term "latency" using the Free Dictionary, then give a crisp technical engineering explanation, pronunciation guide, synonyms, and real-world example.',
    tag: 'Free · Dictionary',
    icon: 'SpellCheck',
  },
  {
    id: 'ai-study-planner',
    number: 26,
    app: 'research',
    group: 'college',
    title: 'AI Study Planner',
    description: 'Builds personalized spaced-repetition schedules around exam dates.',
    mode: 'sequential',
    triggerType: 'weekly_review',
    prompt:
      'Create a personalized AI Study Planner timetable based on my subjects, weak topics, available hours, and upcoming exam dates using spaced repetition and active recall.',
    tag: 'Chrono · Study',
    icon: 'GraduationCap',
  },
  {
    id: 'notes-to-quiz-generator',
    number: 27,
    app: 'research',
    group: 'college',
    title: 'Notes-to-Quiz Generator',
    description: 'Converts lecture notes into MCQs and conceptual practice questions.',
    mode: 'single',
    triggerType: 'manual',
    prompt:
      'Convert my lecture notes into an interactive practice quiz with MCQs, short-answer conceptual questions, and answer explanations. Ask me to paste the notes or topic first.',
    tag: 'Active Recall',
    icon: 'FileQuestion',
  },
  {
    id: 'exam-preparation-agent',
    number: 28,
    app: 'research',
    group: 'college',
    title: 'Exam Preparation Agent',
    description: 'Creates day-by-day revision plans and high-yield formula checklists.',
    mode: 'sequential',
    triggerType: 'manual',
    prompt:
      'Act as my Exam Preparation Agent: ask for my syllabus, exam date, and confidence level, then build a day-by-day revision plan with high-yield questions and formula checklists.',
    tag: 'Revision',
    icon: 'BookMarked',
  },
  {
    id: 'viva-oral-exam-coach',
    number: 63,
    app: 'research',
    group: 'college',
    title: 'Viva & Oral Exam Coach',
    description: 'Quizzes you like an examiner with probing follow-up questions.',
    mode: 'single',
    triggerType: 'manual',
    prompt:
      'Act as a strict but fair ECE/CS viva examiner. Ask what subject or project I am presenting, then quiz me one question at a time with feedback and concise model answers.',
    tag: 'Exam · Practice',
    icon: 'Mic',
  },
  {
    id: 'ece-learning-tracker',
    number: 30,
    app: 'research',
    group: 'college',
    title: 'ECE Learning Tracker',
    description: 'Tracks Analog/Digital, Embedded Systems, and VLSI progress.',
    mode: 'auto',
    triggerType: 'weekly_review',
    prompt:
      'Track my ECE learning progress across Analog/Digital Electronics, Embedded Systems (MCU/RTOS/IoT), and VLSI/Verilog. Review what I completed and recommend the next hands-on lab or module.',
    tag: 'ECE · VLSI',
    icon: 'Cpu',
  },

  // ================= FINANCE & FX (6) =================
  {
    id: 'currency-pricing-converter',
    number: 53,
    app: 'finance',
    group: 'tools',
    priority: true,
    title: 'Currency & Pricing Converter',
    description: 'Uses live ECB FX rates to convert USD, INR, EUR, and GBP.',
    mode: 'single',
    triggerType: 'manual',
    prompt:
      'Fetch live Frankfurter FX exchange rates for 100 USD and show conversions into INR, EUR, GBP, and SGD with rounded client-friendly pricing tiers.',
    tag: 'Free · Frankfurter FX',
    icon: 'Coins',
  },
  {
    id: 'international-quote-builder',
    number: 60,
    app: 'finance',
    group: 'creovisia',
    title: 'International Quote Builder',
    description: 'Builds multi-currency client quotes using live FX rates.',
    mode: 'sequential',
    triggerType: 'manual',
    prompt:
      'Using live Frankfurter FX rates for 1000 USD, convert a Creovisia project quote into INR, EUR, and GBP with clear milestone splits, deliverables, and validity notes.',
    tag: 'Free · FX · Billing',
    icon: 'Globe',
  },
  {
    id: 'invoice-reminder',
    number: 22,
    app: 'finance',
    group: 'creovisia',
    title: 'Invoice Reminder',
    description: 'Tracks unpaid invoices and drafts polite follow-ups for approval.',
    mode: 'auto',
    triggerType: 'approval_gated',
    prompt:
      'Help me track unpaid Creovisia invoices, flag overdue accounts, and draft polite follow-up reminder emails queued behind approval before sending.',
    tag: 'Billing · Approval',
    icon: 'Receipt',
  },
  {
    id: 'business-analytics',
    number: 23,
    app: 'finance',
    group: 'creovisia',
    title: 'Business Analytics',
    description: 'Generates weekly pipeline, revenue, and growth experiment reports.',
    mode: 'parallel',
    triggerType: 'weekly_review',
    prompt:
      'Generate a weekly Creovisia Business Analytics report covering pipeline health, delivery velocity, content performance, operational risks, and 3 data-backed growth experiments.',
    tag: 'Pulse · Weekly',
    icon: 'BarChart2',
  },
  {
    id: 'freelance-rate-calculator',
    number: 106,
    app: 'finance',
    group: 'creovisia',
    title: 'Freelance Rate Calculator',
    description: 'Computes hourly, sprint, and retainer pricing across USD & INR.',
    mode: 'single',
    triggerType: 'manual',
    prompt:
      'Ask about my project scope, estimated hours, and target monthly income, then calculate sustainable hourly, fixed-scope, and retainer pricing tiers in INR and USD (with live FX).',
    tag: 'Pricing · FX',
    icon: 'Calculator',
  },
  {
    id: 'subscription-audit',
    number: 107,
    app: 'finance',
    group: 'personal',
    title: 'Subscription & Cost Audit',
    description: 'Reviews SaaS/cloud tools to spot duplicates and free replacements.',
    mode: 'single',
    triggerType: 'weekly_review',
    prompt:
      'Ask me to list my recurring software, AI, and cloud subscriptions with monthly cost, then flag redundancies, unused seats, and high-quality free/open-source replacements.',
    tag: 'Savings · Audit',
    icon: 'CreditCard',
  },

  // ================= CREO AI CORE (21) =================
  {
    id: 'agent-daily-standup',
    number: 38,
    app: 'creo',
    group: 'ecosystem',
    priority: true,
    title: 'Agent Daily Standup',
    description: 'Collects updates and blockers from all specialist agents.',
    mode: 'parallel',
    triggerType: 'daily_brief',
    prompt:
      'Run a CREO Agent Daily Standup: gather quick status updates, blockers, and recommended next priorities from strategy, engineering, research, communications, and operations agents.',
    tag: 'Core · Parallel',
    icon: 'Users',
  },
  {
    id: 'creo-command-center',
    number: 47,
    app: 'creo',
    group: 'ecosystem',
    priority: true,
    title: 'CREO Command Center',
    description: 'Generates a unified executive report of agents, tasks, and alerts.',
    mode: 'sequential',
    triggerType: 'daily_brief',
    prompt:
      'Generate a unified CREO Command Center executive report combining active agents, open workspace tasks, pending approvals, recent automations, and recommended system actions.',
    tag: 'Core · Command',
    icon: 'Command',
  },
  {
    id: 'ai-task-delegator',
    number: 39,
    app: 'creo',
    group: 'ecosystem',
    title: 'AI Task Delegator',
    description: 'Routes your task list to the best-fit specialist CREO agents.',
    mode: 'auto',
    triggerType: 'manual',
    prompt:
      'Act as CREO Core’s AI Task Delegator: ask for my list of tasks/goals, map each one to the best specialist CREO agent with clear inputs, and propose an execution order.',
    tag: 'Core · Routing',
    icon: 'Layers',
  },
  {
    id: 'multi-agent-research',
    number: 40,
    app: 'creo',
    group: 'ecosystem',
    title: 'Multi-Agent Research',
    description: 'Dispatches Nova, Sage, Lex, and Pulse in parallel on one topic.',
    mode: 'parallel',
    triggerType: 'manual',
    prompt:
      'Launch a Multi-Agent Research panel combining Nova (synthesis), Sage Scholar (arXiv/OpenAlex), Lex Knowledge (Wikidata/Wikipedia), and Pulse (risks/trade-offs) on one topic. Ask the topic first.',
    tag: 'Core · Panel',
    icon: 'Brain',
  },
  {
    id: 'autonomous-workflow-builder',
    number: 44,
    app: 'creo',
    group: 'ecosystem',
    title: 'Autonomous Workflow Builder',
    description: 'Converts goals into blueprints for CREO, CrewAI, Dify, or n8n.',
    mode: 'sequential',
    triggerType: 'manual',
    prompt:
      'Convert my plain-English goal into an executable CREO multi-agent workflow blueprint (trigger, agent sequence, tools, guardrails, and approval gates) compatible with LangChain, CrewAI, Dify, or n8n.',
    tag: 'Core · Blueprint',
    icon: 'Workflow',
  },
  {
    id: 'human-approval-gate',
    number: 45,
    app: 'creo',
    group: 'ecosystem',
    title: 'Human Approval Gate',
    description: 'Audits sensitive external actions requiring human sign-off.',
    mode: 'auto',
    triggerType: 'approval_gated',
    prompt:
      'Review pending sensitive actions (emails, calendar invites, external posts, destructive deletes) and verify what requires explicit human approval before execution.',
    tag: 'Core · Safety',
    icon: 'ShieldCheck',
  },
  {
    id: 'ai-memory-manager',
    number: 42,
    app: 'creo',
    group: 'ecosystem',
    title: 'AI Memory Manager',
    description: 'Clusters long-term facts and flags stale or conflicting memories.',
    mode: 'auto',
    triggerType: 'weekly_review',
    prompt:
      'Audit my long-term memories and Space knowledge notes: cluster related facts, surface stale or conflicting items, and suggest crisp canonical entries to save.',
    tag: 'Core · Memory',
    icon: 'Database',
  },
  {
    id: 'agent-performance-monitor',
    number: 41,
    app: 'creo',
    group: 'ecosystem',
    title: 'Agent Performance Monitor',
    description: 'Evaluates agent output quality, latency, and routing health.',
    mode: 'sequential',
    triggerType: 'weekly_review',
    prompt:
      'Evaluate recent agent outputs and workflow reliability: identify response quality gaps, slow handoffs, prompt improvements, and routing adjustments to boost CREO AI OS performance.',
    tag: 'Core · QA',
    icon: 'Activity',
  },
  {
    id: 'agent-conflict-resolver',
    number: 43,
    app: 'creo',
    group: 'ecosystem',
    title: 'Agent Conflict Resolver',
    description: 'Synthesizes competing agent recommendations into one decision.',
    mode: 'sequential',
    triggerType: 'manual',
    prompt:
      'Act as CREO’s Agent Conflict Resolver: ask for the competing agent recommendations, compare assumptions, evidence, and trade-offs objectively, and synthesize one clear final decision.',
    tag: 'Core · Governance',
    icon: 'GitMerge',
  },
  {
    id: 'agent-error-recovery',
    number: 46,
    app: 'creo',
    group: 'ecosystem',
    title: 'Agent Error Recovery',
    description: 'Diagnoses failed runs and designs safe retry/fallback policies.',
    mode: 'single',
    triggerType: 'manual',
    prompt:
      'Diagnose a failed agent run, tool timeout, or integration error. Explain the root cause plainly, design a safe fallback/retry policy, and verify state consistency.',
    tag: 'Core · Resilience',
    icon: 'RefreshCw',
  },
  {
    id: 'daily-journal-assistant',
    number: 3,
    app: 'creo',
    group: 'personal',
    title: 'Daily Journal Assistant',
    description: 'Collects wins, lessons, and reflections saved to memory.',
    mode: 'single',
    triggerType: 'daily_brief',
    prompt:
      'Guide me through a quick Daily Journal check-in: ask about today’s wins, challenges, key lessons, and mood, then turn my answers into a clean journal note saved to memory.',
    tag: 'Personal · Memory',
    icon: 'BookOpen',
  },
  {
    id: 'habit-tracker',
    number: 4,
    app: 'creo',
    group: 'personal',
    title: 'Habit Tracker',
    description: 'Tracks streaks, friction points, and weekly habit progress.',
    mode: 'auto',
    triggerType: 'weekly_review',
    prompt:
      'Run my Habit Tracker check-in: review the habits I am tracking, ask for today’s completion status, highlight streaks and friction points, and generate a short progress report.',
    tag: 'Personal · Habits',
    icon: 'HeartPulse',
  },
  {
    id: 'weekly-life-review',
    number: 5,
    app: 'creo',
    group: 'personal',
    title: 'Weekly Life Review',
    description: 'Reviews milestones, energy patterns, and next week’s focus.',
    mode: 'sequential',
    triggerType: 'weekly_review',
    prompt:
      'Conduct my Weekly Life Review covering completed milestones, missed tasks, energy patterns, personal goals, and the top 3 focus priorities for next week.',
    tag: 'Personal · Weekly',
    icon: 'ClipboardList',
  },
  {
    id: 'learning-to-build-agent',
    number: 15,
    app: 'creo',
    group: 'dev',
    title: 'Learning-to-Build Agent',
    description: 'Turns topics you learn into 3 hands-on build projects.',
    mode: 'sequential',
    triggerType: 'manual',
    prompt:
      'Ask what concept or topic I just learned, then convert it into 3 practical hands-on build projects (Beginner, Intermediate, Portfolio-grade) with architecture and first steps.',
    tag: 'Dev · Builder',
    icon: 'Wrench',
  },
  {
    id: 'business-daily-briefing',
    number: 16,
    app: 'creo',
    group: 'creovisia',
    title: 'Business Daily Briefing',
    description: 'Summarizes Creovisia priorities, approvals, and execution risks.',
    mode: 'sequential',
    triggerType: 'daily_brief',
    prompt:
      'Deliver a Creovisia Business Daily Briefing summarizing top client priorities, pending approvals, inbox highlights, cashflow/invoice follow-ups, and key execution risks today.',
    tag: 'Creovisia',
    icon: 'Briefcase',
  },
  {
    id: 'lead-capture-agent',
    number: 17,
    app: 'creo',
    group: 'creovisia',
    title: 'Lead Capture Agent',
    description: 'Organizes raw prospects into a scored outreach pipeline.',
    mode: 'auto',
    triggerType: 'manual',
    prompt:
      'Act as Creovisia’s Lead Capture Agent: organize raw prospect details into a structured lead pipeline (name, company, need, budget signal, priority score, and next outreach action).',
    tag: 'Creovisia · Sales',
    icon: 'Target',
  },
  {
    id: 'customer-support-agent',
    number: 18,
    app: 'creo',
    group: 'creovisia',
    title: 'Customer Support Agent',
    description: 'Drafts empathetic support replies gated behind approval.',
    mode: 'auto',
    triggerType: 'approval_gated',
    prompt:
      'Draft helpful, empathetic, brand-aligned replies to common Creovisia customer questions. Ask for the customer message and queue any external reply for my approval.',
    tag: 'Creovisia · Approval',
    icon: 'Headphones',
  },
  {
    id: 'hackathon-finder',
    number: 31,
    app: 'creo',
    group: 'hackathon',
    title: 'Hackathon Finder',
    description: 'Discovers upcoming AI, software, and hardware/ECE hackathons.',
    mode: 'auto',
    triggerType: 'weekly_review',
    prompt:
      'Help me discover relevant upcoming AI, software, and hardware/ECE hackathons (online or in India/global). Outline tracks, eligibility, team size, and prep strategy.',
    tag: 'Hackathons',
    icon: 'Trophy',
  },
  {
    id: 'idea-validation-agent',
    number: 33,
    app: 'creo',
    group: 'hackathon',
    title: 'Idea Validation Agent',
    description: 'Stress-tests project ideas on novelty, feasibility, and wow-factor.',
    mode: 'parallel',
    triggerType: 'manual',
    prompt:
      'Run a brutal yet constructive Idea Validation check across novelty, problem severity, technical feasibility within hackathon hours, demo wow-factor, and winning pitch angle. Ask my idea first.',
    tag: 'Strategy · Risk',
    icon: 'Lightbulb',
  },
  {
    id: 'internship-finder',
    number: 36,
    app: 'creo',
    group: 'hackathon',
    title: 'Internship Finder',
    description: 'Targets AI, software, embedded, and VLSI internships.',
    mode: 'auto',
    triggerType: 'weekly_review',
    prompt:
      'Help me target high-fit internships in AI, software engineering, embedded systems, or VLSI. Suggest search strategies, target companies, outreach templates, and portfolio tweaks.',
    tag: 'Career · Research',
    icon: 'TrendingUp',
  },
  {
    id: 'pitch-deck-demo-script',
    number: 65,
    app: 'creo',
    group: 'hackathon',
    title: 'Pitch Deck & Demo Script',
    description: 'Drafts a 7-slide pitch, 3-minute demo script, and judge Q&A.',
    mode: 'sequential',
    triggerType: 'manual',
    prompt:
      'Ask for my hackathon project summary, then generate a tight 7-slide pitch deck outline, a 3-minute live demo script, and tough judge Q&A responses.',
    tag: 'Hackathon · Pitch',
    icon: 'SlidersHorizontal',
  },
];

export const STARTER_PACK_IDS = [
  'ai-daily-briefing',
  'youtube-video-summarizer',
  'linkedin-content-assistant',
  'opensource-repo-scout',
  'hn-ai-radar',
  'stackoverflow-fix-finder',
  'currency-pricing-converter',
  'literature-review-matrix',
];

const APP_TAG_REGEX = /^\[app:([a-z_]+)\]\s*/i;

export function encodeAppDescription(appId: AppId, description: string): string {
  const clean = description.replace(APP_TAG_REGEX, '').trim();
  return `[app:${appId}] ${clean}`.trim();
}

export function stripAppTag(description: string | null | undefined): string {
  if (!description) return '';
  return description.replace(APP_TAG_REGEX, '').trim();
}

export function parseAppTag(description: string | null | undefined): AppId | null {
  if (!description) return null;
  const match = description.match(APP_TAG_REGEX);
  if (!match) return null;
  const candidate = match[1].toLowerCase() as AppId;
  return AUTOMATION_APP_MAP.has(candidate) ? candidate : null;
}

const TEMPLATE_BY_TITLE = new Map<string, AppId>(
  AUTOMATION_TEMPLATES.map((t) => [t.title.trim().toLowerCase(), t.app])
);

export function inferAppIdForAutomation(item: Pick<AutomationDTO, 'name' | 'description' | 'promptTemplate'>): AppId {
  const explicit = parseAppTag(item.description);
  if (explicit) return explicit;

  const exactTitle = TEMPLATE_BY_TITLE.get(item.name.trim().toLowerCase());
  if (exactTitle) return exactTitle;

  const haystack = `${item.name} ${item.description || ''} ${item.promptTemplate}`.toLowerCase();
  for (const app of AUTOMATION_APPS) {
    if (app.id === 'creo') continue;
    if (app.keywords.some((kw) => haystack.includes(kw))) {
      return app.id;
    }
  }
  return 'creo';
}
