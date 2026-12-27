/**
 * Each app's own page (/startups/<slug>), written for the people who would use it: what it does for them, how it
 * goes and what is good to know. Every line is something the app does today. No markets, money raised, progress
 * numbers or decks here: those are on /portfolio/<slug>. WonderID's says only what its own public page says,
 * because its marketing is on hold.
 */
export type AppPage = {
  headline: string;
  lede: string;
  benefits: { title: string; body: string }[];
  steps: { title: string; body: string }[];
  /** Screens, by name or by path, with a caption. */
  shots: { shot: string; alt: string; caption: string }[];
  goodToKnow: string[];
};

export const appPages: Record<string, AppPage> = {
  wonderworks: {
    headline: "Your next opportunity is out there. Wonder finds it.",
    lede: "Say what you are looking for in your own words. WonderWorks searches real job sources, tells you why each match fits you and gets your application ready.",
    benefits: [
      { title: "Stop checking ten job sites", body: "One search covers employers’ own career sites and job boards. Duplicates are removed, and every listing names its source." },
      { title: "Know which jobs are worth it", body: "Every match says why it suits you and what to weigh up, so your time goes to the right ones." },
      { title: "Never start an application from zero", body: "Fill in one career profile. You get a résumé, cover letter and answers for each job, ready to edit." },
      { title: "Walk in prepared", body: "Practise with AI mock interviews, and keep every application, follow-up and interview in one place." },
      { title: "Learn what the job asks for", body: "Free video courses with certificates, from AI and Python to design and English for work." },
      { title: "Don’t do it alone", body: "Meet people in your field, join communities and find someone to build with." },
    ],
    steps: [
      { title: "Say what you want", body: "A job, an internship, a teaching post or a scholarship, in plain words." },
      { title: "Pick your matches", body: "See where each one came from and why it fits. Compare them side by side." },
      { title: "Send it when you’re happy", body: "WonderWorks prepares the application. You check it, change it and decide." },
    ],
    shots: [
      { shot: "kinds-desktop", alt: "The kinds of things WonderWorks can search for and track", caption: "Jobs, internships, teaching, scholarships and more, all searched the same way." },
      { shot: "control-desktop", alt: "WonderWorks settings for how much it does for you", caption: "You choose how much Wonder handles for you." },
    ],
    goodToKnow: ["Works on your phone and your computer", "You choose who can find you and what they see", "Course certificates show that you finished; they aren’t an industry qualification"],
  },
  waysofwise: {
    headline: "Cartoons that teach. Stories worth keeping.",
    lede: "Short animated stories that make science, maths, English, computers and money easy to enjoy, and leave children with one small lesson to keep.",
    benefits: [
      { title: "School subjects, told as stories", body: "A talking zero teaches counting, a hungry goat eats the English words, and two friends tumble inside a computer." },
      { title: "Kindness, patience and courage", body: "Whisker, a sleepy alley cat with good advice, leaves one small lesson in every story." },
      { title: "Children who ask “how do we know?”", body: "Kaalu the cat and Tara put superstitions to the test instead of just believing them." },
      { title: "Old wisdom, simply told", body: "Baby asks the big questions, and Baba answers with stories from the Vedas." },
      { title: "An easier “one more”", body: "Episodes last about five minutes, at a gentle pace. A better choice than endless scrolling." },
      { title: "A calm way to end the day", body: "Turn on audio only and let the story play with the screen off." },
    ],
    steps: [
      { title: "Join free", body: "Make an account with your email. No card needed." },
      { title: "Pick a friend", body: "Whisker, Baba & Baby, Kaalu & Tara and five more, each with their own series." },
      { title: "Watch, then talk", body: "One short story, one lesson, and something to chat about together." },
    ],
    shots: [
      { shot: "/screenshots/waysofwise/friends-desktop.webp", alt: "The eight pairs of friends in The Ways of the Wise", caption: "Eight sets of friends, one for each series." },
      { shot: "/screenshots/waysofwise/features-desktop.webp", alt: "What The Ways of the Wise offers: short episodes, resume anywhere and audio for bedtime", caption: "Stop on one device and carry on from the same place on another." },
    ],
    goodToKnow: ["No ads, and no ad or analytics trackers", "No chat, no comments and no strangers", "In English, with some Hindi words"],
  },
  wonderhome: {
    headline: "WonderHome takes care, so you can live more.",
    lede: "Bills, meals, school dates, groceries and repairs in one place, with an assistant the whole family can talk to.",
    benefits: [
      { title: "No more “it’s due tomorrow?”", body: "Add a school circular, and every date, fee and item in it becomes its own entry." },
      { title: "Bills paid on time", body: "See what is due in your day’s list, and mark it paid when it’s done." },
      { title: "An answer to “what’s for dinner?”", body: "Plan the week’s meals and keep the grocery list right beside them." },
      { title: "Not all in one person’s head", body: "Everyone at home sees the same plan: school, help, repairs, pets and family time." },
      { title: "Talk while you cook", body: "Type, or speak hands-free and hear the answer." },
      { title: "It asks before it acts", body: "Payments and deletions always wait for your yes." },
    ],
    steps: [
      { title: "Add your family", body: "One home, with everyone who lives in it." },
      { title: "Tell it what’s going on", body: "Type it, say it, or add a notice, a bill or a photo." },
      { title: "Get on with your day", body: "WonderHome keeps track, and asks only when a decision is needed." },
    ],
    shots: [
      { shot: "features-desktop", alt: "The parts of family life that WonderHome covers", caption: "School, meals, bills, repairs, pets and more, in one app." },
      { shot: "security-desktop", alt: "How WonderHome keeps a household private", caption: "Only the people in your household can see it." },
    ],
    goodToKnow: ["In eight languages, including Hindi and Marathi", "On iPhone, Android and the web", "Children get a view that suits their age"],
  },
  wondercreator: {
    headline: "Everything begins with a little wonder.",
    lede: "Keep your notes, photos and voice memos in one place. When you’re ready, turn them into a story, a carousel, a podcast or something else you’re proud to share.",
    benefits: [
      { title: "Never lose an idea", body: "Keep notes, photos, voice memos, PDFs and links together, even the half-formed ones." },
      { title: "Help when you’re stuck", body: "CreativeMind, the AI helper, can suggest a direction or tidy a draft. Nothing changes until you say so." },
      { title: "Make it in the form that suits it", body: "A story, a carousel, a photo story, a podcast or a presentation, or a shot-by-shot plan for your film." },
      { title: "Try things without fear", body: "Your words are saved as you go, and you can go back to any version you kept." },
      { title: "Give your work a home", body: "Get a page of your own with one link to share, and choose exactly what appears on it." },
      { title: "Feedback, not applause", body: "Ask other makers what they think, or talk it through live. No likes and no ranking." },
    ],
    steps: [
      { title: "Keep it", body: "Write a note, record your voice, or add photos, files and links." },
      { title: "Make it", body: "Start from something you kept, or from a blank page." },
      { title: "Share it", body: "Send a private link or publish it on your page. You can take it down at any time." },
    ],
    shots: [
      { shot: "studio-desktop", alt: "What you can make in Wonder Creator: writing, carousels, images, video plans, audio and presentations", caption: "Six things to make, from the same notes and photos." },
      { shot: "publish-desktop", alt: "A creator’s public page in Wonder Creator", caption: "A public page for finished work." },
    ],
    goodToKnow: ["What you bring in stays private until you share it", "Works on your phone and your computer", "Keeps a record of who made what, and who may use it"],
  },
  wonderark: {
    headline: "Run your whole business from one login.",
    lede: "Customers, stock, field jobs, messages and accounts share the same records in WonderArk, so nothing is typed twice and nothing gets lost in between.",
    benefits: [
      { title: "Always know what’s in stock", body: "One count for every warehouse, order, return and job." },
      { title: "Invoices that match the work", body: "Parts used on a job are already on the invoice and out of your stock." },
      { title: "Keep the crew on track", body: "Plan jobs on a calendar. The team records time, notes and signatures on their phones." },
      { title: "Books that keep up", body: "Sales and purchases post themselves, and GST return figures come from your real sales." },
      { title: "Follow up every enquiry", body: "A shared inbox and a follow-up list, tied to each customer’s record." },
      { title: "Find your next customer", body: "Get a list of likely customers, with the reason each one is worth a call." },
    ],
    steps: [
      { title: "Create your business once", body: "One sign-up, one business record, one team." },
      { title: "Turn on what you need", body: "Start with one part, such as stock or accounts. Add more when you’re ready." },
      { title: "Carry on working", body: "Each new part already knows your customers and your items." },
    ],
    shots: [
      { shot: "discovery-desktop", alt: "WonderArk’s list of possible customers with reasons", caption: "Possible customers, and why each is worth a conversation." },
      { shot: "how-it-works-desktop", alt: "How the parts of WonderArk connect", caption: "Add a part later, and your records are already there." },
    ],
    goodToKnow: ["Each person sees only what their role allows", "Export your data to CSV or Excel", "Turning a part off never deletes its data"],
  },
  wonderid: {
    headline: "Govern every identity. Verify every access.",
    lede: "People, service accounts, API keys and AI agents in one directory. Each has an owner, access it can justify and a record of how that access was used.",
    benefits: [
      { title: "Every account has an owner", body: "Orphaned and dormant accounts are flagged, so somebody always answers for each one." },
      { title: "Access that ends when it should", body: "Joiners, movers and leavers run as tasks with approvals, for employees and outside partners." },
      { title: "Requests with real approvals", body: "People ask for the access they need, for a limited time, and nobody approves their own." },
      { title: "Know what your AI agents do", body: "Compare what an agent is approved to do, what it can do and what it did." },
      { title: "One review for everyone", body: "People and machines are checked in the same campaigns, with the same audit trail." },
      { title: "Evidence behind every finding", body: "Risk is scored by clear rules, and each finding shows what led to it." },
    ],
    steps: [
      { title: "Connect", body: "Bring in identities and access from the systems you already use, read-only to start." },
      { title: "Compare", body: "See where access goes further than its purpose." },
      { title: "Put it right", body: "A person confirms every recommended removal, and it is recorded." },
    ],
    shots: [
      { shot: "product-desktop", alt: "WonderID’s list of risks and its agent inventory", caption: "Risks in the order to deal with them." },
      { shot: "model-desktop", alt: "A finding in WonderID with its evidence", caption: "A finding, with its evidence attached." },
    ],
    goodToKnow: ["Your identity and HR systems stay the system of record", "Credentials are never stored or shown", "Decisions follow rules; AI only summarises"],
  },
};

/** The order the apps are shown in to visitors: the two that are ready to promote come first. */
const order = ["wonderworks", "waysofwise"];
export const inShowOrder = <T extends { slug: string }>(apps: T[]): T[] => {
  const place = (a: T) => (order.indexOf(a.slug) + order.length + 1) % (order.length + 1);
  return [...apps].sort((a, b) => place(a) - place(b));
};
