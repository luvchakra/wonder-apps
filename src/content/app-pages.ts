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
      { shot: "kinds-desktop", alt: "What WonderWorks does for finding work: jobs, teaching jobs, résumés, mock interviews, scholarships and tracking", caption: "From the first search to the interview, in one place." },
      { shot: "control-desktop", alt: "WonderWorks settings for how much it does for you", caption: "You choose how much Wonder handles for you." },
    ],
    goodToKnow: ["Works on your phone and your computer", "You choose who can find you and what they see", "Course certificates show that you finished; they aren’t an industry qualification"],
  },
  waysofwise: {
    headline: "Learning as fun as cartoons.",
    lede: "Science, maths, English, computers and more, told as short animated stories. Something children enjoy watching and learn from, instead of endless scrolling.",
    benefits: [
      { title: "School subjects, told as stories", body: "From magnets and sums to grammar, saving money and how a computer follows steps, going from Basic to Advanced." },
      { title: "Kindness, patience and courage", body: "Whisker, a sleepy alley cat with good advice, leaves one small lesson in every story." },
      { title: "Children who ask “how do we know?”", body: "Kaalu the cat and Tara put superstitions to the test instead of just believing them." },
      { title: "Old wisdom, simply told", body: "Baby asks the big questions, and Baba answers with stories from the Vedas." },
      { title: "An easier “one more”", body: "Most stories last about five minutes, so one fits in after homework or before bed." },
      { title: "Good for trips and bedtime", body: "Turn the picture off and just listen, or keep a few stories in the app to watch without internet." },
    ],
    steps: [
      { title: "Join free", body: "Make an account with your email. No card needed." },
      { title: "Pick a friend", body: "Whisker, Baba & Baby, Kaalu & Tara and five more, each with their own series." },
      { title: "Watch, then talk", body: "One short story, one lesson, and something to chat about together." },
    ],
    shots: [
      { shot: "/screenshots/waysofwise/friends-desktop.webp", alt: "What a child can learn in The Ways of the Wise: science, maths, English, computers, money, kindness, old Indian wisdom and clear thinking", caption: "Eight series, each with its own friends to follow." },
      { shot: "/screenshots/waysofwise/features-desktop.webp", alt: "How The Ways of the Wise fits family life, and its promises to parents", caption: "Every story shows an age, and your place is saved on every device." },
    ],
    goodToKnow: ["No ads, and no ad or analytics trackers", "No chat, no comments and no strangers", "In English, with some Hindi words"],
  },
  wonderhome: {
    headline: "WonderHome takes care, so you can live more.",
    lede: "School notices, bills, meals, groceries and doctor visits in one place. WonderHome reminds the right person in time, so nobody has to remember it all.",
    benefits: [
      { title: "No more “it’s due tomorrow?”", body: "Send a photo of a school notice or a bill. WonderHome reads it and saves the dates and amounts for you." },
      { title: "Bills on time", body: "See what is due and what you spend each month, with a reminder before the date." },
      { title: "An answer to “what’s for dinner?”", body: "Plan the week’s meals and put what’s missing on the shopping list." },
      { title: "Not all in one person’s head", body: "One family calendar for everyone’s plans, with a warning when two of them clash." },
      { title: "Talk while you cook", body: "Say “add milk” or “remind me to call the plumber at 5”, and it’s done." },
      { title: "You stay in charge", body: "It never pays or orders anything for you, and you can undo what it adds." },
    ],
    steps: [
      { title: "Add your family", body: "One home, with everyone who lives in it." },
      { title: "Tell it what’s going on", body: "Type, talk or send a photo. It tells you what it added." },
      { title: "Get on with your day", body: "The right person gets a reminder when it matters." },
    ],
    shots: [
      { shot: "features-desktop", alt: "What WonderHome does for a family: school, meals, bills, health, the house and more", caption: "School, meals, bills, repairs, pets and more, in one app." },
      { shot: "security-desktop", alt: "How WonderHome works in three steps, and how you stay in charge", caption: "Three steps to set up, and you decide what stays." },
    ],
    goodToKnow: ["In eight languages, including Hindi and Marathi", "Works in your browser, on phone and computer", "Children get their own simpler view, without the bills", "Meals, bills, school, health and voice chat are in the Pro plan. Choose it in Settings; nothing is charged"],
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
    headline: "Run your whole business in one place.",
    lede: "Find customers, schedule jobs, track stock, send invoices and see how the money is doing. You spend less time copying things from one app to another.",
    benefits: [
      { title: "Always know what’s in stock", body: "See what you have, what is already promised and what is running low, so you can reorder in time." },
      { title: "Invoices that match the work", body: "Start the invoice from the estimate your customer approved. Parts used on the job come off your stock." },
      { title: "Keep the crew on track", body: "Pick who goes and when. Your team sees their day on their phones." },
      { title: "See where your money stands", body: "Check who owes you, what you owe and whether you’re making a profit. GST figures are ready to download when it’s time to file." },
      { title: "Follow up on time", body: "Keep leads, deals and follow-ups together, and see a customer’s history before you call." },
      { title: "Find your next customer", body: "WonderArk suggests companies that fit and drafts a first email for you to check and send." },
    ],
    steps: [
      { title: "Create your business once", body: "One sign-up, one business record, one team." },
      { title: "Turn on what you need", body: "Start with one part, such as stock or accounts. Add more when you’re ready." },
      { title: "Carry on working", body: "Each new part already knows your customers and your items." },
    ],
    shots: [
      { shot: "discovery-desktop", alt: "What WonderArk helps with: finding customers, following up, jobs, stock and money", caption: "Use one part or all five." },
      { shot: "how-it-works-desktop", alt: "One job in WonderArk from the customer’s yes to the invoice, beside the job calendar", caption: "One job, from the customer’s yes to the invoice." },
    ],
    goodToKnow: ["Each person sees only what their role allows", "Export your data to CSV or Excel", "Turning a part off never deletes its data"],
  },
  wonderid: {
    headline: "Govern every identity. Verify every access.",
    lede: "See every person, partner, service account and AI agent that can reach your systems, who is responsible for each, and whether their access still makes sense.",
    benefits: [
      { title: "Every account has an owner", body: "One list of people and machines, each with someone responsible. Accounts left behind by leavers are flagged." },
      { title: "Access that ends when it should", body: "New people get the right access, movers lose what they no longer need, and leavers are removed." },
      { title: "Requests with real approvals", body: "People ask for the access they need, for a limited time, and nobody approves their own." },
      { title: "Know what your AI agents do", body: "Compare what an agent is approved to do, what it can do and what it did." },
      { title: "One review for everyone", body: "Reviewers see exactly what to check, for people and machines alike. No spreadsheets." },
      { title: "Evidence behind every finding", body: "Each risk comes with the reason and a suggested fix, and every decision is kept on record." },
    ],
    steps: [
      { title: "Connect", body: "Bring in identities and access from the systems you already use, read-only to start." },
      { title: "Compare", body: "See where access goes further than its purpose." },
      { title: "Put it right", body: "A person confirms every recommended removal, and it is recorded." },
    ],
    shots: [
      { shot: "product-desktop", alt: "WonderID’s screens: every identity in one directory, people, roles and policies", caption: "People, partners, service accounts and AI agents, side by side." },
      { shot: "model-desktop", alt: "What an AI agent is meant to do, what its access allows and what it did, side by side", caption: "When the three answers disagree, a person decides what to do." },
    ],
    goodToKnow: ["Your identity and HR systems stay the system of record", "Passwords and keys are kept encrypted", "Decisions follow rules; AI only summarises"],
  },
};

/** The order the apps are shown in to visitors: the two that are ready to promote come first. */
const order = ["wonderworks", "waysofwise"];
export const inShowOrder = <T extends { slug: string }>(apps: T[]): T[] => {
  const place = (a: T) => (order.indexOf(a.slug) + order.length + 1) % (order.length + 1);
  return [...apps].sort((a, b) => place(a) - place(b));
};
