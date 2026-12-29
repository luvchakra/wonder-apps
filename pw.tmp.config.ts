import base from "/home/user/wonder-apps/playwright.config";
const exe = { launchOptions: { executablePath: "/opt/pw-browsers/chromium" } };
export default { ...base, testDir: "/home/user/wonder-apps/e2e", use: { ...base.use, ...exe }, projects: base.projects?.map((p) => ({ ...p, use: { ...p.use, ...exe } })) };
