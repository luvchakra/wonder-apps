/* Compares a resume with a job advert, word by word. English only. It never guesses at a score an employer would give. */

const PHRASES = `account management|accounts payable|accounts receivable|adobe photoshop|after effects|agile methodology|anti money laundering|artificial intelligence|asset management|balance sheet|bank reconciliation|brand management|budget management|business analysis|business development|business intelligence|campaign management|cash flow|change management|child safeguarding|classroom management|clinical trials|cloud computing|cold calling|communication skills|computer science|computer vision|content creation|content marketing|content writing|continuous improvement|conversion rate|copy writing|cost accounting|credit control|crisis management|critical thinking|cross functional|customer experience|customer relationship management|customer service|customer success|customer support|cyber security|data analysis|data analytics|data engineering|data entry|data modelling|data science|data structures|data visualisation|data visualization|data warehouse|deep learning|demand planning|design thinking|digital marketing|due diligence|email marketing|employee engagement|employee relations|event management|event planning|exploratory testing|facebook ads|financial analysis|financial modelling|financial modeling|financial planning|financial reporting|first aid|food safety|front end|full stack|general ledger|google ads|google analytics|google sheets|graphic design|health and safety|human resources|income tax|industrial relations|information security|inside sales|internal audit|internal controls|inventory control|inventory management|key account|labour law|lead generation|lean manufacturing|learning and development|lesson planning|machine learning|management accounts|market research|media buying|medical coding|microsoft excel|microsoft office|mobile app|month end|natural language processing|object oriented|operations management|patient care|payroll processing|people management|performance management|performance marketing|power bi|pivot tables|preventive maintenance|problem solving|process improvement|procurement management|product design|product management|product marketing|project management|public relations|public speaking|purchase orders|quality assurance|quality control|quality management|quantity surveying|real estate|relationship management|report writing|requirements gathering|risk assessment|risk management|root cause analysis|sales operations|search engine optimisation|search engine optimization|six sigma|social media|social media marketing|software development|software engineering|software testing|solution architecture|spring boot|stakeholder management|statistical analysis|statutory compliance|statutory audit|stock management|strategic planning|supply chain|supply chain management|talent acquisition|talent management|tally erp|tally prime|tax returns|team leadership|team management|technical support|technical writing|test automation|time management|transfer pricing|unit testing|user experience|user interface|user research|variance analysis|vendor management|version control|vulnerability assessment|warehouse management|web design|web development|working capital|year end`.split("|");

const SKILLS = new Set(
  `accounting administration agile airflow analytics android angular ansible api apis arabic assembly auditing autocad automation aws azure backend banking bash bigquery billing blender bookkeeping branding budgeting canva cash catia ccna certification coaching collections compliance construction copywriting counselling cpa crm css customs databricks debugging design devops django docker documentation drafting electrical electronics elasticsearch english erp etl excel express fastapi figma finance firebase flask flutter forecasting french frontend fundraising gcp german git golang graphql gst hadoop hindi hiring html hvac illustrator indesign injection inspection insurance integration invoicing ios java javascript jenkins jira jquery kafka kanban keras kotlin kubernetes laravel leadership linux litigation logistics looker machining magento marketing matlab mechanical mentoring merchandising microservices mongodb mysql negotiation networking nextjs nlp node nodejs numpy nursing onboarding oracle outlook pandas payroll photography photoshop php phlebotomy physiotherapy plc plumbing postgresql powerpoint premiere presentation pricing procurement programming prospecting prototyping purchasing python pytorch quickbooks react recruiting recruitment redis redux reconciliation reporting research retail revit ruby rust salesforce sap sas scala scheduling scikit-learn scripting scrum selenium seo shopify simulation sketch snowflake solidworks sourcing spanish spark splunk spreadsheets spss sql sqlite stata storytelling swift tableau tally tax taxation tds teaching teamwork telesales tensorflow terraform testing training translation troubleshooting typescript underwriting unity unix upselling ux ui vba video vue warehousing welding wireframing wordpress writing xero zendesk zoho`.split(
    " ",
  ),
);

const COMMON = new Set(
  `a about above across after again all also am an and any apply applicant applicants application are around as at available b based be because been before being below benefits best better between both bring build building business but by c can candidate candidates career city clear client clients come company competitive complete core could country create daily day days deliver description desired detail details develop developing do does done don during each ensure environment equal etc every excellent expected experience experienced extensive few field for form from full fulltime fully further future gender get give go good great group grow growing growth had hands has have having he help her high highly him his hours how i idea ideal if immediate important in include includes including independent india individual industry information inside into is it its job join just keep key know knowledge large lead leading least level life like location long looking ltd ms made maintain major make making manage manager managing many market may me meet member members mid minimum more most multiple must my national need needed needs new no nor not notice now of off offer office on one ongoing only open opportunity or order organisation organization other our out over overall own part people per perform person place plus position possible preferred previous private process processes product products professional proficiency proficient project projects proven provide providing pvt qualification qualifications quality range ready relevant religion remote report required requirement requirements requires responsibilities responsibility responsible result results right role roles run s salary same section seeking self senior service services set several shall she should similar site skill skilled skills small so some specific staff standard standards start strong such support sure system systems take team teams than that the their them then there these they thing things this those through throughout time to today together tool tools top toward towards two type under understand understanding until up upon us use used user users using vacancy various very via want was way we week weekly well were what when where whether which while who will with within without word work worked working world would year years yes you your yourself bachelor bachelors degree master masters graduate email phone address date please resume cv cover letter shift monday friday saturday sunday january february march april june july august september october november december lpa ctc inr`.split(
    " ",
  ),
);

const SAME: Record<string, string> = {
  js: "javascript", ts: "typescript", "node.js": "nodejs", "react.js": "react", reactjs: "react", "vue.js": "vue", "next.js": "nextjs", k8s: "kubernetes", postgres: "postgresql", "ms-excel": "excel", spreadsheets: "spreadsheet", powerbi: "power bi",
  "e-commerce": "ecommerce", organisation: "organization", visualisation: "visualization", optimisation: "optimization", modelling: "modeling", ml: "machine learning", ai: "artificial intelligence", hr: "human resources", qa: "quality assurance",
  seo: "search engine optimization", crm: "customer relationship management", ux: "user experience", ui: "user interface",
};

const words = (text: string) => text.match(/[A-Za-z][A-Za-z0-9+#]*(?:[.\-/&][A-Za-z0-9+#]+)*/g) ?? [];

/** Forms of one word that count as the same: manage, manages, managed, managing. */
export function stem(word: string) {
  let w = word.toLowerCase();
  if (w.length <= 3 || /[+#.\d]/.test(w)) return w;
  w = w.replace(/ies$/, "y").replace(/(ss|us|is)$/, "$1!").replace(/s$/, "").replace(/!$/, "");
  for (const end of ["ing", "ed", "er", "ment"]) if (w.endsWith(end) && w.length - end.length >= 4) w = w.slice(0, -end.length);
  return w.replace(/(.)\1$/, "$1").replace(/e$/, "");
}

const flat = (text: string) => {
  const list = words(text).flatMap((w) => {
    const low = w.toLowerCase();
    return [SAME[low] ?? low].flatMap((x) => x.split(" ")).flatMap((x) => (x.includes("/") || (x.includes("-") && !SKILLS.has(x)) ? x.split(/[/-]/) : [x]));
  });
  return ` ${list.map(stem).join(" ")} `;
};

export type Term = { text: string; found: boolean };

/** The words an advert asks for, most telling first, each marked as found in the resume or not. */
export function compare(resume: string, advert: string): Term[] {
  const has = flat(resume);
  const wanted = flat(advert);
  const terms = new Map<string, { text: string; score: number }>();
  const add = (text: string, score: number) => {
    const key = flat(text);
    if (key.trim() && !terms.has(key)) terms.set(key, { text, score });
  };

  const covered = new Set<string>();
  for (const phrase of [...PHRASES].sort((a, b) => b.length - a.length)) {
    const key = flat(phrase);
    if (!wanted.includes(key) || [...covered].some((c) => c.includes(key))) continue;
    covered.add(key);
    add(phrase, 100 + wanted.split(key).length);
  }
  const inPhrase = new Set([...covered].flatMap((key) => key.trim().split(" ")));

  const counts = new Map<string, { text: string; n: number; known: boolean; name: boolean }>();
  for (const sentence of advert.split(/[\n.!?:;•]+\s*/)) {
    words(sentence).forEach((word, i) => {
      for (const part of SKILLS.has(word.toLowerCase()) || !/[/-]/.test(word) ? [word] : word.split(/[/-]/)) {
        const low = part.toLowerCase();
        if (COMMON.has(low) || (part.length < 2 && low !== "r")) continue;
        const key = stem(low);
        const entry = counts.get(key) ?? { text: part, n: 0, known: false, name: false };
        entry.n++;
        entry.known ||= SKILLS.has(low);
        // Short forms such as GST and odd capitals such as AutoCAD are nearly always names of something asked for.
        entry.name ||= /^[A-Z][A-Z0-9+#&]{1,6}$/.test(part) || /[a-z][A-Z]/.test(part) || (i > 0 && /[0-9+#]/.test(part));
        counts.set(key, entry);
      }
    });
  }
  for (const [key, { text, n, known, name }] of counts) {
    if (inPhrase.has(key)) continue;
    if (known || name || n >= 3) add(name ? text : text.toLowerCase(), (known ? 50 : name ? 40 : 0) + n);
  }
  return [...terms]
    .sort(([, a], [, b]) => b.score - a.score)
    .slice(0, 40)
    .map(([key, { text }]) => ({ text, found: has.includes(key) }));
}

export type Resume = { text: string; pages: number | null; outside: string };
export type Finding = { ok: boolean; text: string };

const EMAIL = /[\w.+-]+@[\w-]+(\.[\w-]+)+/;
const PHONE = /(?:\+?\d[\s().-]*){10,14}/;
const HEADINGS: [string, RegExp][] = [
  ["work experience", /^\W*((professional|work|career|employment|relevant)\s+)?(experience|history|employment)\b.{0,20}$/im],
  ["education", /^\W*(education|academic|qualifications?)\b.{0,30}$/im],
  ["skills", /^\W*((key|technical|core|professional)\s+)?(skills?|competenc(y|ies)|expertise)\b.{0,30}$/im],
];

/** Plain facts about the file that decide whether software can read it. */
export function inspect({ text, pages, outside }: Resume): Finding[] {
  const out: Finding[] = [];
  const count = words(text).length;
  const note = (ok: boolean, good: string, bad: string) => out.push({ ok, text: ok ? good : bad });
  const inBody = (pattern: RegExp) => pattern.test(text);
  note(inBody(EMAIL), "Your email address can be read.", EMAIL.test(outside) ? "Your email address is only in the page header or footer, which some systems skip. Put it in the page itself." : "No email address was found as text. If it is part of a picture or an icon, type it out.");
  note(inBody(PHONE), "Your phone number can be read.", PHONE.test(outside) ? "Your phone number is only in the page header or footer. Put it in the page itself." : "No phone number was found as text.");
  const missing = HEADINGS.filter(([, pattern]) => !pattern.test(text)).map(([name]) => name);
  note(!missing.length, "The usual headings are there: experience, education and skills.", `No plain heading was found for ${missing.join(" or ")}. Use ordinary words, each on its own line.`);
  note(count >= 150 && count <= 1100, `The length is fine, about ${count} words.`, count < 150 ? `There are only ${count} words of text. If your resume looks fuller than that, part of it is a picture.` : `It is long, about ${count} words. Keep what fits this job.`);
  if (pages !== null) note(pages <= 2, pages === 1 ? "It is one page." : `It is ${pages} pages.`, `It is ${pages} pages. Two are enough for most jobs.`);
  const strange = (text.match(/[\uE000-\uF8FF\uFFFD]/g) ?? []).length;
  if (strange > 3) note(false, "", "Some letters or icons come out as unknown signs. Use a common font and plain bullets.");
  return out;
}
