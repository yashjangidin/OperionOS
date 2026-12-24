import type { Client } from "./types";

// What to find out about a new client. Everyone gets GENERAL, every service adds its own questions.
// An id is where the answer is kept, so never rename or reuse one. Labels are also what the client reads when you ask them.
export type Question = { id: string; label: string; kind?: "long" | "date" | "url" | "pick" | "many"; options?: string[]; hint?: string };
export type Section = { id: string; title: string; note?: string; own?: true; questions: Question[] }; // own = you find it out yourself
export type Service = { id: string; name: string; sections: Section[] };

const q = (id: string, label: string, hint?: string): Question => ({ id, label, hint });
const long = (id: string, label: string, hint?: string): Question => ({ id, label, hint, kind: "long" });
const url = (id: string, label: string, hint = "https://"): Question => ({ id, label, hint, kind: "url" });
const date = (id: string, label: string): Question => ({ id, label, kind: "date" });
const pick = (id: string, label: string, ...options: string[]): Question => ({ id, label, kind: "pick", options });
const many = (id: string, label: string, ...options: string[]): Question => ({ id, label, kind: "many", options });
const yes = (id: string, label: string) => pick(id, label, "Yes", "No", "Not sure");

// The same login can be needed for two services. It has one id, so it is asked once.
const ACCESS = {
  accSite: "Website admin (WordPress, Shopify, Wix)",
  accHost: "Hosting",
  accDomain: "Domain and DNS",
  accFtp: "FTP or file access",
  accGsc: "Google Search Console",
  accGa: "Google Analytics 4",
  accGtm: "Google Tag Manager",
  accGbp: "Google Business Profile",
  accBing: "Bing Webmaster Tools",
  accGads: "Google Ads",
  accMerchant: "Google Merchant Center",
  accMeta: "Meta Business Suite (Facebook, Instagram)",
  accPixel: "Meta Pixel and Events Manager",
  accLinkedin: "LinkedIn page",
  accYoutube: "YouTube channel",
  accX: "X, Pinterest or other social accounts",
  accScheduler: "Post scheduling tool",
  accSeoTool: "SEO tool (Ahrefs, Semrush, Rank Math)",
  accCall: "Call tracking",
  accCrm: "CRM or lead list",
  accMail: "Email tool (Mailchimp, Klaviyo, Brevo)",
  accShop: "Shop and payment settings",
  accDrive: "Shared folder with photos, videos and logo",
  accDesign: "Design files (Canva, Figma, Adobe)",
  accListings: "Local directories (Justdial, Bing Places, Yelp)",
};
const access = (service: string, ...ids: (keyof typeof ACCESS)[]): Section => ({
  id: `${service}-access`,
  title: "Access",
  note: "Only whether you have it. Usernames go under Access on this page, passwords only into your password manager.",
  questions: ids.map((id) => pick(id, ACCESS[id], "Asked", "Received", "Not needed")),
});

export const GENERAL: Section[] = [
  {
    id: "business",
    title: "The business",
    questions: [
      q("legalName", "Registered company name"),
      q("industry", "Industry", "Dental clinic, clothing shop, law firm"),
      long("whatTheySell", "What do you sell, in two sentences?"),
      long("bestSellers", "Which services or products earn the most?"),
      long("whyYou", "Why do customers choose you and not someone else?"),
      q("founded", "In business since"),
      q("teamSize", "Number of employees"),
      q("languages", "Languages of your customers"),
      long("addresses", "Office or shop addresses"),
      q("hours", "Opening hours"),
      q("priceRange", "Usual price, or value of one order"),
      long("proof", "Awards, certificates, numbers to be proud of"),
    ],
  },
  {
    id: "people",
    title: "People and communication",
    questions: [
      q("decider", "Who takes the decisions?", "Name and role"),
      q("approver", "Who approves work, and how fast?", "Name, usually within 2 days"),
      q("daily", "Daily contact person", "Name, phone, email"),
      q("techContact", "Technical contact", "Developer or IT person"),
      q("billingContact", "Contact for invoices", "Name and email"),
      many("channel", "How do we talk?", "WhatsApp", "Email", "Phone", "Video call", "In person"),
      q("callTimes", "Best days and times for a call"),
      q("timeZone", "Time zone"),
      long("holidays", "Holidays and days you are closed"),
    ],
  },
  {
    id: "contract",
    title: "Contract and payment",
    own: true,
    questions: [
      long("scope", "What is included every month?", "Pages, posts, hours, calls"),
      long("notIncluded", "What is not included?"),
      q("fee", "Fee"),
      pick("feeEvery", "Paid", "Monthly", "Every 3 months", "Yearly", "Once", "By result"),
      q("invoiceDay", "Invoice day"),
      q("taxNumber", "Tax number (GST, VAT)"),
      long("invoiceAddress", "Invoice address"),
      date("startDate", "Start date"),
      date("endDate", "Ends or renews on"),
      q("notice", "Notice period"),
      yes("contractSigned", "Contract signed?"),
      yes("ndaSigned", "Confidentiality agreement signed?"),
      q("cameFrom", "How did they find us?"),
    ],
  },
  {
    id: "goals",
    title: "Goals",
    questions: [
      many("goalKinds", "What should the work bring?", "More calls", "More enquiries", "More sales", "More visitors", "More visits to the shop", "A better known name", "New staff"),
      long("goal12", "What must be true in 12 months for this to be a success?"),
      long("goal90", "What matters most in the first 90 days?"),
      q("leadsNow", "Enquiries or sales a month now"),
      q("leadsGoal", "Enquiries or sales a month you want"),
      q("customerValue", "What is one new customer worth?"),
      q("budget", "Total marketing budget a month"),
      long("triedBefore", "What did you try before, and what happened?"),
      long("worries", "What worries you, or went wrong with an earlier agency?"),
    ],
  },
  {
    id: "audience",
    title: "Customers and competitors",
    questions: [
      long("idealCustomer", "Describe your best customer", "Age, job, place, income, family"),
      long("notCustomer", "Who is not a good customer?"),
      long("problems", "Which problems do you solve for them?"),
      long("customerQuestions", "Questions customers ask before they buy"),
      long("objections", "Reasons why people do not buy"),
      long("areas", "Cities, states or countries you serve"),
      long("season", "Busy and quiet months"),
      long("competitors", "Main competitors and their websites", "One per line"),
      long("betterThan", "What do they do better, and what do you do better?"),
    ],
  },
  {
    id: "brandBasics",
    title: "Brand basics",
    questions: [
      url("brandFolder", "Folder with logo, fonts and photos"),
      q("colors", "Brand colours", "#137247, #171717"),
      q("fonts", "Fonts"),
      many("tone", "How should you sound?", "Friendly", "Expert", "Formal", "Playful", "Direct", "Premium"),
      long("wordsNo", "Words, topics or claims to avoid"),
      long("likes", "Brands or websites you like, and why"),
      long("legalRules", "Legal rules for your advertising", "Medical, finance, alcohol"),
    ],
  },
  {
    id: "reporting",
    title: "Reports",
    own: true,
    questions: [
      pick("reportEvery", "Report", "Weekly", "Every 2 weeks", "Monthly"),
      q("reportDay", "Report day"),
      many("reportHow", "Sent as", "WhatsApp message", "PDF", "Live dashboard", "Call"),
      q("reportTo", "Who gets it?"),
      long("reportNumbers", "Numbers they care about"),
    ],
  },
];

export const SERVICES: Service[] = [
  {
    id: "seo",
    name: "SEO",
    sections: [
      {
        id: "seo-site",
        title: "The website",
        questions: [
          pick("cms", "Built with", "WordPress", "Shopify", "Wix", "Squarespace", "Webflow", "Framer", "Own code", "Other"),
          q("builder", "Theme or page builder", "Elementor, Bricks, Divi"),
          q("hosting", "Hosting company"),
          q("domainAt", "Domain bought at"),
          q("pageCount", "Number of pages"),
          url("blogUrl", "Blog address"),
          url("stagingUrl", "Test version of the site"),
          long("otherDomains", "Other websites or domains you own", "Old ones too"),
          q("siteLanguages", "Languages and countries of the site"),
          yes("sellsOnline", "Do you sell on the website?"),
          long("lastRedesign", "Last redesign or move, and when"),
          long("planned", "Changes planned for the website"),
          pick("whoEdits", "Who may change the website?", "We do", "Their developer", "Both, after approval"),
          q("changeRules", "Rules before we change something", "Backup, approval, only on weekdays"),
        ],
      },
      {
        id: "seo-keywords",
        title: "Search terms and pages",
        questions: [
          long("mainKeywords", "Main search terms", "One per line, most important first"),
          long("moreKeywords", "More search terms to grow into"),
          long("brandTerms", "How people write your name", "Short forms and wrong spellings too"),
          long("notKeywords", "Terms you do not want to be found for"),
          long("priorityPages", "Most important pages", "Address and search term, one per line"),
          long("newPages", "Services or products without a page"),
          long("rankIn", "Cities or countries to rank in"),
          long("highMargin", "What do you want to sell more of, and why?"),
          pick("intent", "Who should come?", "People ready to buy", "People looking for information", "Both"),
        ],
      },
      {
        id: "seo-now",
        title: "Where it stands today",
        note: "Write these down before the work starts. Later reports compare with them.",
        own: true,
        questions: [
          date("measuredOn", "Measured on"),
          q("organicVisits", "Visits from search a month"),
          q("organicLeads", "Enquiries or sales from search a month"),
          q("clicksImpressions", "Clicks and impressions, last 3 months", "Search Console"),
          q("top10", "Terms in the top 3, top 10, top 100"),
          long("bestTerms", "Terms that bring the most visits"),
          long("bestPages", "Pages that bring the most visits"),
          q("indexed", "Pages in Google, and pages left out"),
          q("domainRating", "Domain rating or authority", "Ahrefs DR 24"),
          q("refDomains", "Websites linking to it"),
          q("speedPhone", "Speed score on phone and computer", "PageSpeed 46 / 82"),
          pick("vitals", "Core Web Vitals", "Good", "Needs work", "Poor", "No data"),
          q("aiVisible", "Named by ChatGPT, Gemini or AI Overviews?"),
        ],
      },
      {
        id: "seo-technical",
        title: "Technical check",
        own: true,
        questions: [
          url("sitemap", "Sitemap"),
          q("robots", "robots.txt", "Anything blocked by mistake?"),
          pick("ssl", "Secure address (https)", "Works everywhere", "Partly", "Missing"),
          pick("oneAddress", "One address only (www or not)", "Yes", "No, needs redirects"),
          q("errors404", "Broken pages and links"),
          q("redirects", "Redirect chains"),
          long("duplicates", "Double or thin pages"),
          many("schema", "Structured data already there", "Organization", "Local business", "Product", "Article", "FAQ", "Breadcrumbs", "Reviews", "None"),
          q("titles", "Missing or double titles and descriptions"),
          q("headings", "Heading problems"),
          q("altTexts", "Images without description"),
          pick("mobile", "On the phone", "Good", "Small problems", "Bad"),
          q("hreflang", "Language versions (hreflang)"),
          q("seoPlugin", "SEO plugin", "Rank Math, Yoast"),
        ],
      },
      {
        id: "seo-competitors",
        title: "Competitors in search",
        questions: [
          url("seoRival1", "Competitor 1"),
          url("seoRival2", "Competitor 2"),
          url("seoRival3", "Competitor 3"),
          long("envyTerms", "Terms where they are found and you are not"),
          long("rivalLinks", "Websites that link to them and not to you"),
          long("rivalContent", "Pages of theirs worth beating"),
        ],
      },
      {
        id: "seo-history",
        title: "Earlier SEO work and risks",
        questions: [
          long("seoBefore", "Who did SEO before, and for how long?"),
          long("seoDone", "What was done?", "Pages, links, technical work"),
          yes("boughtLinks", "Were links ever bought?"),
          yes("penalty", "Any Google penalty or warning?"),
          long("trafficDrops", "Sudden drops in visits, and when"),
          yes("disavow", "Is there a disavow file?"),
          yes("oldReports", "Can we have the old reports?"),
        ],
      },
      {
        id: "seo-content",
        title: "Content",
        questions: [
          pick("writer", "Who writes?", "We do", "The client", "Both"),
          q("contentApprover", "Who approves texts?"),
          q("postsMonth", "Texts a month"),
          long("topics", "Topics you want"),
          long("topicsNo", "Topics to avoid"),
          long("experts", "Experts we can name or interview", "Name, title, short profile"),
          long("existingContent", "Material we can use", "Brochures, talks, case studies, videos"),
          yes("aiAllowed", "Is help from AI allowed for texts?"),
          pick("photos", "Pictures", "Own photos", "Stock photos", "We make them"),
        ],
      },
      {
        id: "seo-links",
        title: "Links and mentions",
        questions: [
          long("partners", "Partners, suppliers and clubs that could link to you"),
          long("press", "Articles or interviews about you"),
          long("directories", "Directories you are listed in"),
          long("socialProfiles", "Your social profiles", "One per line"),
          yes("guestPosts", "May we write for other websites in your name?"),
          q("linkBudget", "Budget for links or PR"),
          q("linkEmail", "Email address for asking for links"),
        ],
      },
      {
        id: "seo-tracking",
        title: "Counting results",
        questions: [
          many("conversions", "What counts as a result?", "Form sent", "Phone call", "WhatsApp message", "Booking", "Sale", "Newsletter sign-up", "Visit to the shop"),
          long("formPages", "Where are the forms, and who gets the emails?"),
          q("trackedPhone", "Phone number for tracking"),
          q("ga4Id", "Analytics ID", "G-XXXXXXX"),
          q("gtmId", "Tag Manager ID", "GTM-XXXXXX"),
          q("reportTool", "Tool for rankings"),
          q("rankPlace", "Rankings measured from", "City, phone or computer"),
        ],
      },
      access("seo", "accSite", "accHost", "accDomain", "accGsc", "accGa", "accGtm", "accBing", "accGbp", "accSeoTool", "accDrive"),
    ],
  },
  {
    id: "local",
    name: "Local SEO",
    sections: [
      {
        id: "local-profile",
        title: "Google Business Profile",
        questions: [
          url("gbpUrl", "Link to the profile"),
          pick("gbpState", "Profile", "Verified", "Not verified", "Suspended", "Does not exist"),
          q("gbpOwner", "Who owns the profile?", "Google account"),
          q("nap", "Exact name, address and phone", "The same everywhere"),
          q("gbpMain", "Main category"),
          long("gbpMore", "More categories"),
          pick("localType", "Customers", "Come to the shop", "We go to them", "Both"),
          long("serviceArea", "Service area", "Cities or postcodes"),
          long("gbpServices", "Services and prices for the profile"),
          long("gbpAttributes", "Extras", "Parking, wheelchair access, online appointments"),
          url("bookingLink", "Booking link"),
          long("holidayHours", "Holiday opening hours"),
        ],
      },
      {
        id: "local-branches",
        title: "Branches",
        questions: [
          q("branchCount", "Number of branches"),
          long("branchList", "Every branch", "Name, address, phone, manager, profile link"),
          long("doubleProfiles", "Double or old profiles to remove"),
          yes("branchPages", "Has every branch its own page?"),
        ],
      },
      {
        id: "local-reviews",
        title: "Reviews",
        questions: [
          q("reviewsNow", "Reviews and stars now", "86 reviews, 4.4"),
          q("reviewsGoal", "New reviews wanted a month"),
          url("reviewLink", "Link to write a review"),
          pick("reviewReplies", "Who answers reviews?", "We do", "The client", "Nobody yet"),
          long("reviewTone", "How to answer bad reviews"),
          long("reviewAsk", "When and how do you ask for a review today?"),
        ],
      },
      {
        id: "local-map",
        title: "Map rankings and listings",
        own: true,
        questions: [
          long("mapTerms", "Terms to rank for on the map"),
          long("mapNow", "Position today", "Term, place, position"),
          long("mapRivals", "Who is in the top 3?"),
          long("listingsNow", "Listings that exist"),
          long("listingsWrong", "Listings with a wrong name, address or phone"),
          long("localLinks", "Local clubs, news and events for links"),
        ],
      },
      access("local", "accGbp", "accListings", "accSite", "accGsc", "accGa", "accCall", "accDrive"),
    ],
  },
  {
    id: "website",
    name: "Website",
    sections: [
      {
        id: "web-project",
        title: "The project",
        questions: [
          pick("webKind", "What do you need?", "New website", "Redesign", "New pages", "Online shop", "Landing page", "Maintenance"),
          url("webNow", "Website today"),
          long("webProblems", "What is wrong with it?"),
          long("webKeep", "What must stay?", "Pages, texts, addresses"),
          many("webAction", "What should visitors do?", "Call", "Send a form", "Book", "Buy", "Visit the shop", "Download"),
          date("webDeadline", "Must be live on"),
          q("webBudget", "Budget"),
          yes("webRanks", "Does the old site have Google rankings to protect?"),
        ],
      },
      {
        id: "web-pages",
        title: "Pages and content",
        questions: [
          long("webPages", "Pages you need", "One per line"),
          pick("webTexts", "Texts", "Ready", "We write them", "The client writes them"),
          pick("webPhotos", "Photos and videos", "Ready", "Photo shoot needed", "Stock photos"),
          q("webLanguages", "Languages"),
          long("webTeam", "Team members to show", "Name, role, photo"),
          long("webReviews", "Reviews, logos and case studies to show"),
          long("webLegalPages", "Legal pages", "Privacy, terms, refund, imprint"),
        ],
      },
      {
        id: "web-design",
        title: "Design",
        questions: [
          long("webLike", "Three websites you like, and what you like"),
          long("webDislike", "What you do not like"),
          many("webFeel", "The site should feel", "Clean", "Bold", "Warm", "Luxurious", "Playful", "Serious"),
          yes("webGuide", "Is there a brand guide?"),
        ],
      },
      {
        id: "web-functions",
        title: "Functions",
        questions: [
          many("webFunctions", "Needed", "Contact form", "WhatsApp button", "Booking", "Payment", "Blog", "Member login", "Chat", "Map", "Search", "Newsletter", "Several languages"),
          q("webFormsTo", "Where do form messages go?", "Email addresses"),
          long("webConnect", "Tools to connect", "CRM, calendar, email tool"),
          long("webShop", "For a shop: products, delivery, returns, payment ways, tax"),
        ],
      },
      {
        id: "web-technical",
        title: "Technical",
        questions: [
          pick("webBuildWith", "Build with", "WordPress", "Shopify", "Webflow", "Framer", "Own code", "You decide"),
          q("webDomain", "Domain"),
          q("webHost", "Hosting"),
          q("webMail", "Email addresses on the domain", "They must keep working"),
          pick("webCare", "Care after launch", "We do it monthly", "The client", "Not decided"),
          yes("webTraining", "Training after launch?"),
        ],
      },
      access("website", "accSite", "accHost", "accDomain", "accFtp", "accGa", "accGsc", "accGtm", "accShop", "accDesign", "accDrive"),
    ],
  },
  {
    id: "social",
    name: "Social media",
    sections: [
      {
        id: "social-accounts",
        title: "Accounts",
        questions: [
          many("socialOn", "Where do we post?", "Instagram", "Facebook", "LinkedIn", "YouTube", "X", "Pinterest", "TikTok", "Threads", "Google Business Profile"),
          long("socialLinks", "Links to all accounts"),
          long("socialNumbers", "Followers and reach today"),
          long("socialBest", "Posts that worked best"),
          long("socialRivals", "Accounts to learn from"),
        ],
      },
      {
        id: "social-plan",
        title: "Posting plan",
        questions: [
          q("socialPosts", "Posts, reels and stories a week", "3 posts, 2 reels, 5 stories"),
          long("socialTopics", "Topics that come back every month"),
          many("socialFormats", "Formats", "Single picture", "Carousel", "Reel", "Story", "Long video", "Live"),
          long("socialDates", "Festivals, sales and events to post about"),
          q("socialLanguage", "Language of the captions"),
          long("socialTags", "Hashtags and accounts to mention"),
          q("socialApproval", "Approval", "Who, and how many days before"),
        ],
      },
      {
        id: "social-material",
        title: "Photos and people",
        questions: [
          pick("socialCamera", "Who takes photos and videos?", "We do", "The client", "Both"),
          q("socialShoot", "Days for a shoot"),
          long("socialFaces", "Who can be in front of the camera?"),
          yes("socialCustomers", "May we show customers?"),
          pick("socialReplies", "Who answers comments and messages?", "We do", "The client", "Both"),
          long("socialAnswers", "Standard answers", "Price, address, booking"),
          long("socialCrisis", "Whom to call when a post goes wrong"),
        ],
      },
      access("social", "accMeta", "accLinkedin", "accYoutube", "accX", "accScheduler", "accDrive", "accDesign"),
    ],
  },
  {
    id: "googleAds",
    name: "Google Ads",
    sections: [
      {
        id: "gads-account",
        title: "Account and budget",
        questions: [
          q("gadsId", "Account number", "123-456-7890"),
          pick("gadsState", "Account", "New", "Running", "Paused", "Suspended"),
          q("gadsBudget", "Ad money a month, without our fee"),
          pick("gadsPays", "Who pays Google?", "The client", "We do, and invoice it"),
          q("gadsCpa", "Highest price for one enquiry or sale"),
          long("gadsHistory", "What ran before, and results"),
        ],
      },
      {
        id: "gads-campaigns",
        title: "Campaigns",
        questions: [
          many("gadsKinds", "Kinds", "Search", "Performance Max", "Shopping", "Display", "YouTube", "Calls", "Remarketing"),
          long("gadsOffers", "Services or products to advertise"),
          long("gadsKeywords", "Search terms to buy"),
          long("gadsNegative", "Terms to block"),
          long("gadsPlaces", "Places, and places to leave out"),
          q("gadsTimes", "Days and hours for ads"),
          long("gadsPages", "Landing pages"),
          long("gadsPromo", "Offers, guarantees, prices to name"),
          yes("gadsPolicy", "Does Google limit your industry?"),
        ],
      },
      {
        id: "gads-tracking",
        title: "Counting results",
        questions: [
          many("gadsConversions", "What counts?", "Form sent", "Phone call", "WhatsApp message", "Booking", "Sale"),
          yes("gadsTracking", "Is it measured today?"),
          q("gadsLeadsTo", "Who gets the enquiries, and how fast do they answer?"),
          q("gadsClose", "How many enquiries become customers?", "1 of 4"),
        ],
      },
      access("googleAds", "accGads", "accGa", "accGtm", "accSite", "accMerchant", "accCall", "accCrm"),
    ],
  },
  {
    id: "metaAds",
    name: "Facebook and Instagram ads",
    sections: [
      {
        id: "meta-account",
        title: "Account and budget",
        questions: [
          q("metaId", "Ad account number"),
          pick("metaState", "Account", "New", "Running", "Paused", "Restricted"),
          yes("metaVerified", "Is the business verified?"),
          q("metaBudget", "Ad money a month, without our fee"),
          pick("metaPays", "Who pays Meta?", "The client", "We do, and invoice it"),
          q("metaCpa", "Highest price for one enquiry or sale"),
          long("metaHistory", "What ran before, and results"),
        ],
      },
      {
        id: "meta-campaigns",
        title: "Campaigns",
        questions: [
          many("metaGoals", "Goal", "Enquiry form", "WhatsApp messages", "Sales", "Website visits", "Reach", "Video views"),
          long("metaOffer", "Offer to advertise"),
          long("metaPeople", "People to reach", "Place, age, interests"),
          long("metaLists", "Customer lists for similar audiences"),
          long("metaOut", "People to leave out", "Existing customers, staff"),
          long("metaCreative", "Pictures and videos we can use"),
          q("metaTests", "Number of new ads a month"),
          url("metaPage", "Landing page"),
          q("metaLeadsTo", "Who gets the enquiries, and how fast do they answer?"),
        ],
      },
      access("metaAds", "accMeta", "accPixel", "accSite", "accGtm", "accCrm", "accDrive", "accDesign"),
    ],
  },
  {
    id: "content",
    name: "Content writing",
    sections: [
      {
        id: "content-plan",
        title: "Texts",
        questions: [
          many("contentKinds", "What do we write?", "Blog posts", "Service pages", "Product texts", "Case studies", "Newsletters", "Guides", "Scripts"),
          q("contentAmount", "Texts a month, and length"),
          long("contentReaders", "Who reads it, and what do they know already?"),
          long("contentAims", "What should readers do next?"),
          long("contentThemes", "Main topics"),
          long("contentExamples", "Texts you like"),
          pick("contentSpelling", "Spelling", "British English", "American English", "Indian English", "Hindi", "Hinglish", "Other"),
          long("contentFacts", "Where do facts come from, and who checks them?"),
          q("contentSteps", "Approval steps", "Outline, draft, final"),
          pick("contentUploads", "Who puts it online?", "We do", "The client"),
        ],
      },
      access("content", "accSite", "accGsc", "accGa", "accDrive"),
    ],
  },
  {
    id: "email",
    name: "Email marketing",
    sections: [
      {
        id: "email-plan",
        title: "List and plan",
        questions: [
          q("emailTool", "Tool"),
          q("emailList", "Contacts on the list"),
          yes("emailConsent", "Did all of them agree to get emails?"),
          long("emailSource", "Where do the contacts come from?"),
          q("emailNow", "Open and click rate today"),
          q("emailMonth", "Emails a month"),
          many("emailAuto", "Automatic emails", "Welcome", "Left in the cart", "After the purchase", "Win back", "Birthday", "Review request"),
          q("emailFrom", "Sender name and address"),
          pick("emailDns", "SPF, DKIM and DMARC", "Set", "Partly", "Missing", "Not checked"),
          long("emailGroups", "Groups of contacts"),
        ],
      },
      access("email", "accMail", "accDomain", "accSite", "accShop", "accCrm", "accDesign"),
    ],
  },
  {
    id: "brand",
    name: "Branding and design",
    sections: [
      {
        id: "brand-brief",
        title: "Design brief",
        questions: [
          many("brandNeeds", "What do you need?", "Logo", "Colours and fonts", "Brand guide", "Business cards", "Brochure", "Packaging", "Signs", "Social media designs", "Presentation"),
          long("brandStory", "The story behind the name"),
          long("brandValues", "Three words people should think of"),
          q("brandSlogan", "Slogan"),
          long("brandKeep", "What must stay from the old look?"),
          long("brandLook", "Looks you like, and looks you do not"),
          long("brandUse", "Where will it be used?", "Print, van, website, uniform"),
          q("brandRounds", "Rounds of changes included"),
          many("brandFiles", "Files you need", "PNG", "SVG", "PDF", "AI", "Canva", "Figma"),
          long("brandPrint", "Printer, sizes and amounts"),
          date("brandDeadline", "Needed on"),
        ],
      },
      access("brand", "accDesign", "accDrive"),
    ],
  },
  {
    id: "video",
    name: "Video",
    sections: [
      {
        id: "video-brief",
        title: "Video brief",
        questions: [
          many("videoKinds", "What do we make?", "Reels and shorts", "YouTube videos", "Ads", "Interviews", "Product videos", "Company film", "Podcast"),
          q("videoAmount", "Videos a month, and length"),
          many("videoShape", "Shape", "Upright 9:16", "Wide 16:9", "Square 1:1"),
          long("videoTopics", "Topics"),
          pick("videoFilms", "Who films?", "We do", "The client", "No filming, only editing"),
          long("videoFaces", "Who speaks on camera?"),
          long("videoStyle", "Videos you like", "Links"),
          q("videoVoice", "Voice and language"),
          yes("videoCaptions", "Text on the video?"),
          q("videoMusic", "Music", "Style, licence"),
          pick("videoPosts", "Who posts them?", "We do", "The client"),
          url("videoFootage", "Folder with raw footage"),
        ],
      },
      access("video", "accYoutube", "accMeta", "accDrive", "accDesign"),
    ],
  },
];

export const serviceName = (id: string) => SERVICES.find((service) => service.id === id)?.name ?? id;

// The sections for these services, in order. A question two services share is asked in the first one only.
export function sectionsFor(services: string[] = []) {
  const seen = new Set<string>();
  const fresh = (item: Question) => !seen.has(item.id) && Boolean(seen.add(item.id));
  const parts = [{ service: "", sections: GENERAL }, ...SERVICES.filter((service) => services.includes(service.id)).map((service) => ({ service: service.name, sections: service.sections }))];
  return parts.flatMap(({ service, sections }) => sections.map((section) => ({ ...section, service, questions: section.questions.filter(fresh) })).filter((section) => section.questions.length));
}

// "Asked" is not an answer yet: the login is still missing.
export const isAnswered = (brief: Client["brief"], id: string) => Boolean(brief?.[id]) && brief?.[id] !== "Asked";
export const missing = (brief: Client["brief"], questions: Question[]) => questions.filter((question) => !isAnswered(brief, question.id));
export function answered({ services, brief }: Pick<Client, "services" | "brief">) {
  const all = sectionsFor(services).flatMap((section) => section.questions);
  return { done: all.length - missing(brief, all).length, total: all.length };
}

export const askText = (client: Pick<Client, "contactName" | "brief">, section: Section, companyName: string) =>
  [
    `Hello${client.contactName ? ` ${client.contactName}` : ""},`,
    `${section.id.endsWith("-access") ? "please give us access to these" : `we need a few details from you (${section.title.toLowerCase()})`}:`,
    missing(client.brief, section.questions).map((question, index) => `${index + 1}. ${question.label}`).join("\n"),
    ...(section.id.endsWith("-access") ? ["Please invite us as a user where you can. Do not send passwords in this chat."] : []),
    `Thank you\n${companyName}`,
  ].join("\n\n");
