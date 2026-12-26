import type { Brand, Wording } from "../../src/lib/promotions/schema";

/** Made up. Real wording and recipients never go in this public repository. */
export const sampleBrand = (over: Partial<Brand> = {}): Brand => ({ name: "Sample App", site: "https://app.example", color: "#2b3fae", logo: "", about: "Sample App is a sample.", hold: false, ...over });
export const sampleWording = (over: Partial<Wording> = {}): Wording => ({
  app: "wonderworks", title: "Colleges", subject: "For {org}", body: "Hello,\n\nYou help {org}.\n\n- **Courses:** free\n- Jobs", button: "Have a look", link: "https://app.example/start", why: "We found this address on your website.", archived: false, ...over,
});
