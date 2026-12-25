/** Words that say what a cell is about and can't be a credential on their own. Everything else in free text is hidden. */
const words = (s: string) => s.trim().split(/\s+/);

/** Words that name a field: a cell made of known words with one of these in it is a label, not a value. */
export const FIELD_WORDS = new Set(words(`
  app apps application applications product project platform platforms service services tool tools tech technology stack
  provider vendor category type environment env purpose usage url urls uri link links website site console dashboard domain host
  hostname port user username userid login signin email mail account accounts password passwords passcode pwd pass passphrase
  secret secrets key keys token tokens credential credentials pin otp code codes recovery backup phrase value notes note remarks
  remark comments comment description status name id region plan tier owner phone mobile number expiry expires renewal cost
  price billing webhook endpoint
`));

const OTHER_WORDS = words(`
  a about access active actual add added admin administrator agent ai all also an and android annual anon any api apis apple are as at
  auth authentication authenticator authorization automation basic be beta bot branch browser build bucket business but by calendar
  callback can card cdn certificate change channel chat check ci client cli cloud cluster company config configuration connect
  connected connection connections console contact container content create created cron customer daily data database databases date
  db default delete deploy deployed deployment desktop dev developer developers development details direct disabled dns do docs
  document documentation done download drive email enabled enterprise error events example expired external factor false feature file
  files folder for free from frontend function functions general get github global go google group has have help home hosted hosting
  i if image images in inactive info integration internal is issue it its job jobs limit list live local log logs main manage
  management manager market marketing master max member members message messaging method model models monitoring month monthly
  more my na needed network new no node none not number of off old on once online only open option or org organisation organization
  other our owner page pages paid panel password payment payments pending personal phone please policy pooler portal post preview
  primary private pro prod production profile progress public publishable read ready reader registered registrar registration remote
  repo repos repository required reset restricted role root run runner sandbox schema scope script search second secondary secure
  security see self send sender sent server session set settings setup shared sheet sign sms smtp social software source sql ssh ssl
  staging start storage store string studio subscription support sync system table team test testing tests text that the these this
  to todo tls tracking trial true two up update updated upload use used user users using variable variables verification verified
  version via video view voice we web website when where which will with within work workspace write yearly yes you your 2fa mfa oauth mcp
  sso s3 v1 v2 no. sr sl serial ref reference signed through same as above details app's not applicable
`);

const NAMES = words(`
  wonder apps wonderapps wonderhome wonderjobs wonderworks wondercreator wonderark wonderid wonderagent creator ark works ways wise
  supabase vercel github gitlab bitbucket google gmail workspace firebase gcp aws amazon azure microsoft office outlook cloudflare
  godaddy namecheap hostinger netlify render railway heroku digitalocean linode neon planetscale mongodb atlas redis upstash postgres
  postgresql mysql sqlite prisma drizzle stripe razorpay paypal cashfree payu phonepe paddle lemonsqueezy resend sendgrid mailgun
  mailchimp postmark brevo ses twilio msg91 gupshup whatsapp telegram slack discord notion linear jira trello asana figma canva
  anthropic claude openai chatgpt gemini mistral groq perplexity deepseek huggingface replicate elevenlabs kling runway heygen
  synthesia midjourney deepgram assemblyai pinecone qdrant weaviate langchain langfuse sentry datadog grafana posthog mixpanel
  amplitude segment plausible analytics hotjar clarity logrocket betterstack uptimerobot pagerduty meta facebook instagram threads
  linkedin twitter x youtube tiktok pinterest reddit apple appstore playstore play expo react nextjs next native testflight
  revenuecat onesignal auth0 clerk okta keycloak bitwarden 1password lastpass vault hashicorp docker kubernetes terraform npm
  pypi playwright browserstack cypress zapier make n8n hubspot zoho salesforce intercom freshdesk zendesk crisp calendly zoom
  algolia meilisearch elasticsearch mapbox maps places bing wordpress shopify webflow framer adobe icloud onedrive dropbox box
  turnstile recaptcha hcaptcha vapid fcm apns ngrok postman swagger retool airtable typeform tally greenhouse alexa cursor vscode
`);

const KNOWN = new Set([...FIELD_WORDS, ...OTHER_WORDS, ...NAMES]);

/** Splits "SUPABASE_SERVICE_KEY", "Login / URL" and "serviceKey" alike. */
const split = (s: string) => s.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase().split(/[\s_\-/.,&()+:;|'"#*?!>–]+/).filter(Boolean);

export const knownWord = (w: string) => split(w).every((p) => KNOWN.has(p) || /^\d{1,2}$/.test(p));
/** The joined word is tried too, because "GitHub" and "WhatsApp" split at their capital. */
export const allKnown = (s: string) => /[a-z]/i.test(s) && s.trim().split(/\s+/).every((w) => KNOWN.has(w.toLowerCase().replace(/^\W+|\W+$/g, "")) || knownWord(w));
export const hasFieldWord = (s: string) => split(s).some((p) => FIELD_WORDS.has(p)) || FIELD_WORDS.has(s.trim().toLowerCase());
