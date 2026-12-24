import type { Template } from "./types";

type Starter = Omit<Template, "createdAt">;
const task = (days: number, title: string, description: string, ...subtasks: string[]) => ({ title, description, days, subtasks });

// Ready-made plans every workspace starts with. A manager's own ones are saved in the database.
export const STARTER_TEMPLATES: Starter[] = [
  {
    id: "starter-onboarding",
    name: "Client onboarding",
    description: "Everything to collect and set up in a new client's first week.",
    tasks: [
      task(1, "Collect access and profile links", "Website, social profiles, map links and basic client details.", "Confirm website URL", "Collect social profiles", "Collect map links", "Save passwords in the password manager"),
      task(2, "Set up the client's workspace", "Project, WhatsApp group, folders and first documents.", "Create project", "Create WhatsApp group", "Invite team", "Add default documents"),
      task(3, "Hold the kickoff call", "Agree goals, contacts, approval steps and reporting days.", "Send agenda", "Note decisions", "Share next steps"),
      task(5, "Send the first status report", "What is collected, what is missing, what is planned.", "Summarise details", "List pending items", "Share with the client"),
    ],
  },
  {
    id: "starter-retainer",
    name: "Monthly retainer",
    description: "One month of recurring marketing work.",
    tasks: [
      task(2, "Build the monthly calendar", "This month's deliverables, owners, approvals and publishing dates.", "Plan themes", "Set publishing dates", "Assign owners"),
      task(4, "Prepare content and creative briefs", "Clear briefs from client data and current priorities.", "Write briefs", "Attach references", "Internal review"),
      task(14, "Mid-month check", "Compare work done with the plan and fix gaps.", "Check overdue work", "Update the client"),
      task(28, "Send the monthly report", "Completed work, results and next month's plan.", "Collect numbers", "Write summary", "Send to client"),
    ],
  },
  {
    id: "starter-website",
    name: "Website project",
    description: "From brief to handover.",
    tasks: [
      task(2, "Finalise brief and sitemap", "Pages, goals, content owner and references.", "Review client brief", "List pages", "Get sitemap approved"),
      task(7, "Design the main pages", "Home page first, then the inner page style.", "Home page", "Inner page", "Client feedback"),
      task(16, "Build the website", "All approved pages, forms and phone layout.", "Build pages", "Connect forms", "Check on phone"),
      task(19, "Test everything", "Links, forms, speed, search settings.", "Links and forms", "Speed", "Titles and descriptions"),
      task(21, "Approval and handover", "Go live and hand over documents.", "Client approval", "Go live", "Share handover notes"),
    ],
  },
  {
    id: "starter-social",
    name: "Social media campaign",
    description: "A two-week campaign from idea to report.",
    tasks: [
      task(2, "Define goal and audience", "One goal, one audience, one message.", "Goal", "Audience", "Message"),
      task(5, "Write and design posts", "All posts for the campaign.", "Captions", "Designs", "Client approval"),
      task(7, "Schedule the posts", "Set dates and times for every channel.", "Schedule", "Double-check links"),
      task(14, "Report results", "Reach, engagement and what to repeat.", "Collect numbers", "Write learnings"),
    ],
  },
  {
    id: "starter-seo",
    name: "SEO setup",
    description: "First month of search work for a website.",
    tasks: [
      task(4, "Site audit", "Technical faults, titles, speed and indexing.", "Crawl site", "List faults", "Rank by impact"),
      task(8, "Keyword plan", "Terms per page, by intent and difficulty.", "Research terms", "Map to pages"),
      task(16, "Fix on-page items", "Titles, headings, descriptions and internal links.", "Titles", "Headings", "Internal links"),
      task(28, "First ranking report", "Positions, traffic and next steps.", "Collect numbers", "Plan next month"),
    ],
  },
];
