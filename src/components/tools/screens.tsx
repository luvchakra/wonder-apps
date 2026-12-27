import "@fontsource/caveat/latin-600.css";
import type { ReactNode } from "react";
import { examFor, exams } from "@/content/exams";
import type { ToolPage } from "@/content/tools";

/**
 * Each tool's controls. Plain server-rendered markup: src/lib/tools/<tool>.ts finds the data-* hooks and
 * does the work, so React never re-renders these elements and never sees the visitor's file.
 */
const IMAGES = "image/*,.heic,.heif";
const PDFS = "application/pdf,.pdf";

function Drop({ label, hint, accept, multiple = false }: { label: string; hint: string; accept: string; multiple?: boolean }) {
  return (
    <label className="drop" data-drop>
      <input type="file" accept={accept} multiple={multiple} />
      <span className="drop-button">{label}</span>
      <span>{hint}</span>
    </label>
  );
}

/** While a tool works, only this bar shows (`working` in ui.ts). Then the line says how it ended. */
const Status = ({ children }: { children?: ReactNode }) => (
  <>
    <div className="busy" data-busy hidden>
      <div>
        <span className="sr-only" role="status">
          Working…
        </span>
        <div className="bar" role="progressbar" aria-label="Progress" aria-valuemin={0} aria-valuemax={100}>
          <i />
        </div>
        <b data-busy-part aria-hidden="true" />
        <p data-busy-note />
        {children}
      </div>
    </div>
    <p className="status" data-status role="status" />
  </>
);

/** One tap choice in a row. A swatch or a brush dot shows what it does; its name is still read out. */
function Chip({ name, value, label, on, swatch, dot }: { name: string; value: string; label: string; on?: boolean; swatch?: string; dot?: number }) {
  return (
    <label className={swatch !== undefined ? "chip swatch-dot" : dot ? "chip brush-dot" : "chip"} title={swatch !== undefined || dot ? label : undefined}>
      <input type="radio" name={name} value={value} defaultChecked={on} />
      {swatch !== undefined ? <i style={swatch === "clear" ? undefined : { background: swatch }} /> : dot ? <i style={{ width: dot, height: dot }} /> : null}
      <span className={swatch !== undefined || dot ? "sr-only" : undefined}>{label}</span>
    </label>
  );
}

function Compress({ targetKb }: { targetKb: number }) {
  return (
    <>
      <div className="options first">
        <label>
          Size limit
          <span className="unit">
            <input type="number" data-target defaultValue={targetKb} min="3" max="20000" inputMode="numeric" /> KB
          </span>
        </label>
      </div>
      <Drop label="Choose images" hint="or drop JPG, PNG or WebP files here" accept={IMAGES} multiple />
      <Status />
      <div className="options ready" data-all hidden>
        <button className="go" type="button" data-zip>
          Download all
        </button>
      </div>
      <ul className="files" data-list />
    </>
  );
}

function ImagesToPdf() {
  return (
    <>
      <Drop label="Choose images" hint="or drop JPG, PNG or WebP files here" accept={IMAGES} multiple />
      <div data-work hidden>
        <ol className="files" data-list />
        <div className="options">
          <label>
            Page size
            <select data-paper>
              <option value="a4">A4</option>
              <option value="letter">Letter</option>
              <option value="image">Same as image</option>
            </select>
          </label>
          <label>
            Margin
            <select data-margin defaultValue="18">
              <option value="0">None</option>
              <option value="18">Small</option>
              <option value="45">Wide</option>
            </select>
          </label>
          <button className="go" type="button" data-go>
            Create PDF
          </button>
        </div>
      </div>
      <Status />
    </>
  );
}

function Merge() {
  return (
    <>
      <Drop label="Choose PDFs" hint="or drop two or more PDF files here" accept={PDFS} multiple />
      <div data-work hidden>
        <ol className="files" data-list />
        <div className="options">
          <button className="go" type="button" data-go>
            Merge PDFs
          </button>
        </div>
      </div>
      <Status />
    </>
  );
}

function Split() {
  return (
    <>
      <Drop label="Choose a PDF" hint="or drop one PDF file here" accept={PDFS} />
      <form data-work hidden>
        <p className="loaded" data-loaded />
        <fieldset className="choices">
          <legend>What do you want to save?</legend>
          <label>
            <input type="radio" name="mode" value="pages" defaultChecked /> Chosen pages as one PDF
          </label>
          <label>
            <input type="radio" name="mode" value="each" /> Every page as its own PDF
          </label>
        </fieldset>
        <div className="options">
          <label data-range>
            Pages <input type="text" data-pages placeholder="1-3, 5" autoComplete="off" />
          </label>
          <button className="go" type="submit" data-go>
            Split PDF
          </button>
        </div>
      </form>
      <Status />
    </>
  );
}

/** Value: width, height, minimum KB, maximum KB. */
const PRESETS = {
  photo: [
    ["413,531,0,300", "35 × 45 mm passport photo"],
    ["600,600,0,240", "2 × 2 inch passport photo"],
    ["200,230,20,50", "Form photo, 200 × 230, 20–50 KB"],
  ],
  /** Millimetres. */
  sheet: [
    ["35,45", "35 × 45 mm, used in many countries"],
    ["50.8,50.8", "2 × 2 inch, used in the US"],
  ],
  named: [
    ["200,230,20,50", "Form photo, 200 × 230, 20–50 KB"],
    ["413,531,0,300", "35 × 45 mm, up to 300 KB"],
  ],
  signature: [
    ["140,60,10,20", "Form signature, 140 × 60, 10–20 KB"],
    ["300,100,0,50", "Wide signature, 300 × 100, up to 50 KB"],
  ],
};

/** An exam's files as choices; `ink` ones are written on paper. */
const examChoices = (slug: string) => {
  const own = examFor(slug);
  return (own ? [own] : exams).map((e) => ({
    exam: e.name,
    files: e.files.map((f) => ({ value: [f.width, f.height, f.min, f.max].join(","), label: own ? f.what : `${e.name}: ${f.what.toLowerCase()}`, ink: f.ink })),
  }));
};

function Resize({ preset, slug }: { preset: NonNullable<ToolPage["preset"]>; slug: string }) {
  const groups = preset === "exam" ? examChoices(slug) : [];
  const presets: string[][] = preset === "exam" ? groups[0].files.map((f) => [f.value, f.label]) : PRESETS[preset];
  const ink = preset === "signature" || preset === "exam";
  const sheet = preset === "sheet";
  const side: [number, number, string] = sheet ? [10, 200, "mm"] : [16, 4000, "px"];
  const [width, height, min, max] = presets[0][0].split(",");
  const number = (label: string, hook: string, value: string, least: number, most: number, unit: string) => (
    <label>
      {label}{" "}
      <span className="unit">
        <input type="number" {...{ [`data-${hook}`]: "" }} defaultValue={value} min={least} max={most} step={unit === "mm" ? "any" : 1} /> {unit}
      </span>
    </label>
  );
  return (
    <>
      <Drop label={`Choose a ${preset === "signature" ? "signature photo" : preset === "exam" ? "picture" : "photo"}`} hint="or drop a JPG, PNG or WebP file here" accept={IMAGES} />
      <div className="split">
        <div className="stage" data-stage hidden>
          <canvas data-view tabIndex={0} role="img" aria-label="Crop preview. Drag, or use the arrow keys, to move the picture." />
          <label className="zoom">
            Zoom <input type="range" data-zoom min="0" max="1" step="0.005" />
          </label>
          {ink ? (
            <label className="check">
              <input type="checkbox" data-whiten defaultChecked={preset === "signature" || groups[0].files[0].ink} /> Whiten the paper
            </label>
          ) : null}
        </div>
        <div className="fields">
          {preset === "named" ? (
            <>
              <label className="wide">
                Name on the photo <input type="text" data-name autoComplete="name" />
              </label>
              <label className="wide">
                Date the photo was taken <input type="date" data-date />
              </label>
            </>
          ) : null}
          <label className="wide">
            {sheet ? "Photo size" : preset === "exam" ? "What are you uploading?" : "Size"}
            <select data-preset>
              {preset === "exam"
                ? groups.map((g) => {
                    const files = g.files.map((f) => (
                      <option key={f.label} value={f.value} data-ink={f.ink}>
                        {f.label}
                      </option>
                    ));
                    return groups.length > 1 ? (
                      <optgroup key={g.exam} label={g.exam}>
                        {files}
                      </optgroup>
                    ) : (
                      files
                    );
                  })
                : presets.map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
              <option value="">My own size</option>
            </select>
          </label>
          {number("Width", "width", width, ...side)}
          {number("Height", "height", height, ...side)}
          {sheet ? (
            <>
              <label>
                Paper
                <select data-paper>
                  <option value="4x6">4 × 6 inch photo paper</option>
                  <option value="5x7">5 × 7 inch photo paper</option>
                  <option value="a4">A4</option>
                </select>
              </label>
              <label>
                Save as
                <select data-format>
                  <option value="pdf">PDF, to print at home</option>
                  <option value="jpg">JPG, for a photo shop</option>
                </select>
              </label>
            </>
          ) : (
            <>
              {number("Minimum", "min", min, 0, 10000, "KB")}
              {number("Maximum", "max", max, 3, 10000, "KB")}
            </>
          )}
          <button className="go wide" type="button" data-go disabled>
            {sheet ? "Download the sheet" : "Download JPG"}
          </button>
        </div>
      </div>
      <Status />
    </>
  );
}

function Unlock() {
  return (
    <>
      <Drop label="Choose a PDF" hint="or drop one locked PDF here" accept={PDFS} />
      <form data-work hidden>
        <p className="loaded" data-loaded />
        <div className="options">
          <label>
            Its password <input type="password" data-password autoComplete="off" />
          </label>
          <label className="check">
            <input type="checkbox" data-show /> Show password
          </label>
          <button className="go" type="submit" data-go>
            Remove password
          </button>
        </div>
      </form>
      <Status />
    </>
  );
}

function Grow() {
  return (
    <>
      <Drop label="Choose an image" hint="or drop a JPG, PNG or WebP file here" accept={IMAGES} />
      <form data-work hidden>
        <p className="loaded" data-loaded />
        <div className="options">
          <label>
            Make it at least
            <span className="unit">
              <input type="number" data-target defaultValue={50} min="1" max="20000" inputMode="numeric" /> KB
            </span>
          </label>
          <button className="go" type="submit" data-go>
            Increase size
          </button>
        </div>
      </form>
      <Status />
    </>
  );
}

function Chat() {
  return (
    <>
      <Drop label="Choose the exported chat" hint="or drop the ZIP or TXT file from WhatsApp here" accept=".zip,.txt,application/zip,text/plain" />
      <div data-work hidden>
        <p className="loaded" data-loaded />
        <div className="options">
          <label>
            Which one is you? <select data-me />
          </label>
          <label className="check">
            <input type="checkbox" data-photos /> Include photos
          </label>
          <button className="go" type="button" data-go>
            Create PDF
          </button>
        </div>
      </div>
      <Status />
    </>
  );
}

function Labels() {
  return (
    <>
      <Drop label="Choose label PDFs" hint="or drop the files from your seller panel here" accept={PDFS} multiple />
      <div data-work hidden>
        <p className="loaded" data-loaded />
        <div className="label-check">
          <div>
            <canvas data-page aria-label="First label after the cut" role="img" />
            <label>
              Move the bottom edge
              <input type="range" data-lower min="-40" max="40" step="1" defaultValue="0" />
            </label>
          </div>
          <section className="totals" data-pick>
            <h2>Packing list</h2>
            <ul data-totals />
          </section>
        </div>
        <div className="options">
          <label>
            Paper
            <select data-paper>
              <option value="4x6">4 x 6 inch label</option>
              <option value="a4">A4, four on a sheet</option>
              <option value="own">Same size as the label</option>
            </select>
          </label>
          <label>
            Order
            <select data-sort>
              <option value="sku">By SKU</option>
              <option value="courier">By courier, then SKU</option>
              <option value="file">As in the file</option>
            </select>
          </label>
          <button className="go" type="button" data-go>
            Create PDF
          </button>
        </div>
      </div>
      <Status />
    </>
  );
}

function Bank() {
  return (
    <>
      <Drop label="Choose a statement" hint="or drop the PDF from your bank here" accept={PDFS} />
      <div className="options" data-locked hidden>
        <label>
          Password of the PDF
          <input type="password" data-password autoComplete="off" />
        </label>
        <button className="go" type="button" data-open>
          Open
        </button>
      </div>
      <Status />
      <div data-work hidden>
        <p className="loaded" data-loaded />
        <ul className="facts" data-totals />
        <div className="options">
          <label>
            Save as
            <select data-as>
              <option value="xlsx">Excel</option>
              <option value="csv">CSV</option>
              <option value="tally">Tally (XML)</option>
            </select>
          </label>
          <span className="pair" data-tally hidden>
            <label>
              Bank ledger in Tally
              <input type="text" data-bank autoComplete="off" />
            </label>
            <label>
              Other ledger
              <input type="text" data-other defaultValue="Suspense" autoComplete="off" />
            </label>
          </span>
          <button className="go" type="button" data-go>
            Save file
          </button>
        </div>
        <div className="first-rows">
          <table>
            <caption>The first rows</caption>
            <thead>
              <tr>
                <th>Date</th>
                <th>Description</th>
                <th>Withdrawal</th>
                <th>Deposit</th>
                <th>Balance</th>
              </tr>
            </thead>
            <tbody data-rows />
          </table>
        </div>
      </div>
    </>
  );
}

function ResumeChecker() {
  return (
    <>
      <Drop label="Choose your resume" hint="or drop a PDF, DOCX or TXT file here" accept=".pdf,.docx,.txt,application/pdf" />
      <div data-work hidden>
        <p className="loaded" data-loaded />
      </div>
      <label className="advert">
        Job advert
        <textarea data-advert rows={8} placeholder="Paste the job description here" />
      </label>
      <div className="options">
        <button className="go" type="button" data-go>
          Check my resume
        </button>
      </div>
      <Status />
      <div data-result hidden>
        <p className="loaded" data-score />
        <section data-missing-box>
          <h2>Not in your resume</h2>
          <ul className="words missing" data-missing />
        </section>
        <section data-found-box>
          <h2>Already there</h2>
          <ul className="words" data-found />
        </section>
        <section>
          <h2>Can software read it?</h2>
          <ul className="checks" data-facts />
        </section>
      </div>
    </>
  );
}

function RemoveBackground() {
  return (
    <>
      <Drop label="Choose a photo" hint="or drop a JPG, PNG or WebP file here" accept={IMAGES} />
      <p className="loaded">Your first photo also downloads the part that finds the subject, about 45 MB, from our separate file host. The photo itself never leaves your device.</p>
      <Status />
      <div className="fit" data-work hidden>
        <canvas className="vector" data-result role="img" aria-label="Your picture without its background" />
        <div className="kit">
          <fieldset className="chips tabs" data-sections>
            <legend className="sr-only">What do you want to change?</legend>
            <Chip name="section" value="way" label="Cut-out" on />
            <Chip name="section" value="backdrop" label="Background" />
            <Chip name="section" value="brush" label="Brush" />
          </fieldset>
          <fieldset className="chips" data-section="way">
            <legend className="sr-only">Cut-out</legend>
            <Chip name="way" value="auto" label="Automatic" on />
            <Chip name="way" value="all" label="Everything" />
            <Chip name="way" value="main" label="Main subject" />
          </fieldset>
          <fieldset className="chips" data-section="backdrop" hidden>
            <legend className="sr-only">Background</legend>
            <Chip name="backdrop" value="" label="See-through" swatch="clear" on />
            <Chip name="backdrop" value="#ffffff" label="White" swatch="#ffffff" />
            <Chip name="backdrop" value="#000000" label="Black" swatch="#000000" />
            <Chip name="backdrop" value="#cfe6fb" label="Light blue" swatch="#cfe6fb" />
            <Chip name="backdrop" value="#ffd400" label="Yellow" swatch="#ffd400" />
            <input type="color" data-colour defaultValue="#ff5a5f" aria-label="Any other colour" title="Any other colour" />
          </fieldset>
          <div className="chips" data-section="brush" hidden>
            <fieldset className="chips">
              <legend className="sr-only">Brush</legend>
              <Chip name="brush" value="erase" label="Erase" on />
              <Chip name="brush" value="keep" label="Bring back" />
            </fieldset>
            <fieldset className="chips">
              <legend className="sr-only">Brush size</legend>
              <Chip name="width" value="10" label="Small" dot={6} />
              <Chip name="width" value="24" label="Medium" dot={12} on />
              <Chip name="width" value="56" label="Large" dot={20} />
            </fieldset>
          </div>
          <div className="last">
            <button className="save" type="button" data-undo hidden disabled>
              Undo
            </button>
            <button className="go" type="button" data-go>
              Download PNG
            </button>
          </div>
        </div>
      </div>
    </>
  );
}

function QrCode() {
  return (
    <div className="qr">
      <div>
        <div className="options first">
          <label>
            What should it open?
            <select data-kind>
              <option value="link">A web link</option>
              <option value="upi">UPI payment</option>
              <option value="wifi">WiFi</option>
              <option value="whatsapp">WhatsApp chat</option>
              <option value="contact">Contact card</option>
              <option value="email">Email</option>
              <option value="text">Plain text</option>
            </select>
          </label>
        </div>
        <div className="options first" data-for="link">
          <label>
            Web address
            <input type="text" data-field="link" autoComplete="off" inputMode="url" placeholder="example.com/menu" />
          </label>
        </div>
        <div className="options first" data-for="upi" hidden>
          <label>
            UPI ID
            <input type="text" data-field="upi" autoComplete="off" inputMode="email" placeholder="name@bank" />
          </label>
          <label>
            Name shown to the payer
            <input type="text" data-field="payee" autoComplete="off" />
          </label>
          <label>
            Amount in rupees (optional)
            <input type="text" data-field="amount" autoComplete="off" inputMode="decimal" />
          </label>
          <label>
            Note (optional)
            <input type="text" data-field="note" autoComplete="off" />
          </label>
        </div>
        <div className="options first" data-for="wifi" hidden>
          <label>
            WiFi name
            <input type="text" data-field="network" autoComplete="off" />
          </label>
          <label>
            Password
            <input type="text" data-field="password" autoComplete="off" />
          </label>
        </div>
        <div className="options first" data-for="whatsapp" hidden>
          <label>
            Phone number
            <input type="text" data-field="number" autoComplete="off" inputMode="tel" placeholder="+91 98765 43210" />
          </label>
          <label>
            First message (optional)
            <input type="text" data-field="message" autoComplete="off" />
          </label>
        </div>
        <div className="options first" data-for="contact" hidden>
          <label>
            Name
            <input type="text" data-field="name" autoComplete="off" />
          </label>
          <label>
            Phone (optional)
            <input type="text" data-field="mobile" autoComplete="off" inputMode="tel" />
          </label>
          <label>
            Email (optional)
            <input type="text" data-field="mail" autoComplete="off" inputMode="email" />
          </label>
          <label>
            Company (optional)
            <input type="text" data-field="company" autoComplete="off" />
          </label>
          <label>
            Website (optional)
            <input type="text" data-field="site" autoComplete="off" inputMode="url" />
          </label>
        </div>
        <div className="options first" data-for="email" hidden>
          <label>
            Email address
            <input type="text" data-field="to" autoComplete="off" inputMode="email" />
          </label>
          <label>
            Subject (optional)
            <input type="text" data-field="subject" autoComplete="off" />
          </label>
        </div>
        <div className="options first" data-for="text" hidden>
          <label>
            Your words
            <input type="text" data-field="text" autoComplete="off" maxLength={2000} />
          </label>
        </div>
        <div className="options">
          <label className="swatch">
            Code colour
            <input type="color" data-ink defaultValue="#000000" />
          </label>
          <label className="swatch">
            Background
            <input type="color" data-paper defaultValue="#ffffff" />
          </label>
          <label>
            Logo in the middle (optional)
            <input type="file" data-logo accept={IMAGES} />
          </label>
          <button className="link" type="button" data-no-logo hidden>
            Remove logo
          </button>
        </div>
      </div>
      <div className="qr-out">
        <canvas data-result role="img" aria-label="Your QR code" hidden />
        <Status />
        <div className="options">
          <button className="go" type="button" data-go disabled>
            Download PNG
          </button>
          <button className="save" type="button" data-svg disabled>
            Download SVG
          </button>
        </div>
      </div>
    </div>
  );
}

function Sharpen() {
  return (
    <>
      <Drop label="Choose a photo" hint="or drop a JPG, PNG or WebP photo here" accept={IMAGES} />
      <Status />
      <div data-work hidden>
        <div className="options ready">
          <button className="go" type="button" data-go>
            Download JPG
          </button>
        </div>
        <div className="compare" data-compare>
          <canvas data-before role="img" aria-label="Your photo before" />
          <canvas data-after role="img" aria-label="Your photo after sharpening" />
        </div>
        <label className="zoom">
          Before
          <input type="range" data-slide min="0" max="100" defaultValue="50" aria-label="Compare before and after" />
          After
        </label>
        <p className="hint">Still soft? Choose Strong. Looks painted? Choose Light.</p>
        <div className="options">
          <label>
            Strength
            <select data-strength defaultValue="1">
              <option value="0.6">Light</option>
              <option value="1">Normal</option>
              <option value="1.7">Strong</option>
            </select>
          </label>
          <label>
            Save at
            <select data-size>
              <option value="1">Same size</option>
              <option value="2">Twice as wide</option>
            </select>
          </label>
        </div>
      </div>
    </>
  );
}

function Listen() {
  return (
    <>
      <Drop label="Choose a recording" hint="or drop an audio or video file here" accept="audio/*,video/*,.m4a,.opus,.ogg" />
      <Status>
        <button className="save" type="button" data-stop hidden>
          Stop
        </button>
      </Status>
      <div data-work hidden>
        <div className="options ready">
          <button className="save" type="button" data-copy>
            Copy text
          </button>
          <button className="save" type="button" data-txt>
            Save TXT
          </button>
          <button className="go" type="button" data-word>
            Save Word
          </button>
        </div>
        <label className="advert">
          What was said. Correct anything before you save.
          <textarea data-text rows={14} />
        </label>
        <div className="options">
          <label>
            Show
            <select data-layout>
              <option value="text">Text</option>
              <option value="times">Text with times</option>
            </select>
          </label>
        </div>
      </div>
    </>
  );
}

function Scan() {
  return (
    <>
      <div className="options first">
        <label>
          Language on the page
          <select data-lang>
            <option value="eng">English</option>
            <option value="eng+hin">Hindi, or Hindi and English</option>
          </select>
        </label>
        <label>
          What is on it
          <select data-layout>
            <option value="text">Text</option>
            <option value="table">A table, bill or list</option>
          </select>
        </label>
      </div>
      <Drop label="Choose photos or a PDF" hint="or drop JPG, PNG, WebP or PDF files here" accept={`${IMAGES},${PDFS}`} multiple />
      <Status />
      <div data-work hidden>
        <div className="options ready">
          <button className="save" type="button" data-copy>
            Copy text
          </button>
          <button className="save" type="button" data-excel>
            Save Excel
          </button>
          <button className="go" type="button" data-word>
            Save Word
          </button>
        </div>
        <label className="advert">
          What it says. Correct anything before you save.
          <textarea data-text rows={14} spellCheck={false} />
        </label>
        <div className="options">
          <label>
            Turn the photos
            <select data-turn>
              <option value="0">No turn</option>
              <option value="90">Right</option>
              <option value="270">Left</option>
              <option value="180">Upside down</option>
            </select>
          </label>
          <button className="save" type="button" data-again>
            Read again
          </button>
        </div>
      </div>
    </>
  );
}

function FillPdf() {
  return (
    <>
      <Drop label="Choose a PDF form" hint="or drop one PDF file here" accept={PDFS} />
      <Status />
      <div data-work hidden>
        <div className="options">
          <fieldset className="choices tabs">
            <legend>Tap the page to add</legend>
            <label>
              <input type="radio" name="add" value="text" defaultChecked /> Text
            </label>
            <label>
              <input type="radio" name="add" value="date" /> Date
            </label>
            <label>
              <input type="radio" name="add" value="tick" /> Tick
            </label>
            <label>
              <input type="radio" name="add" value="cross" /> Cross
            </label>
          </fieldset>
          <label>
            Text size
            <select data-size defaultValue="11">
              {[7, 8, 9, 10, 11, 12, 14, 16, 20, 26].map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </label>
        </div>
        <div className="pager">
          <button className="icon" type="button" data-prev aria-label="Previous page">
            ←
          </button>
          <span data-where />
          <button className="save" type="button" data-zoom>
            Zoom in
          </button>
          <button className="icon" type="button" data-next aria-label="Next page">
            →
          </button>
        </div>
        <div className="sheet-scroll">
          <div className="sheet" data-sheet>
            <canvas data-page />
          </div>
        </div>
        <div className="options">
          <label className="check" hidden>
            <input type="checkbox" data-lock defaultChecked /> Lock the answers
          </label>
          <button className="go" type="button" data-go>
            Save filled PDF
          </button>
        </div>
      </div>
    </>
  );
}

function PictureToSvg() {
  return (
    <>
      <Drop label="Choose a picture" hint="or drop a PNG, JPG or WebP file here" accept={IMAGES} />
      <Status />
      <div data-work hidden>
        <div className="options ready">
          <button className="go" type="button" data-go>
            Download SVG
          </button>
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element -- made in the browser from the visitor's own file */}
        <img className="vector" data-result alt="Your picture as an SVG" />
        <div className="options">
          <label>
            Colours
            <select data-colours defaultValue="8">
              <option value="1">Black only</option>
              <option value="2">Up to 2</option>
              <option value="4">Up to 4</option>
              <option value="8">Up to 8</option>
              <option value="16">Up to 16</option>
              <option value="32">Up to 32</option>
            </select>
          </label>
          <label>
            Small details
            <select data-tidy defaultValue="8">
              <option value="0">Keep all</option>
              <option value="8">Drop specks</option>
              <option value="40">Clean up</option>
            </select>
          </label>
          <label className="check">
            <input type="checkbox" data-clear /> Remove the background
          </label>
        </div>
      </div>
    </>
  );
}

function EmailToPdf() {
  return (
    <>
      <Drop label="Choose emails" hint="or drop EML or MSG files here" accept=".eml,.msg,message/rfc822,application/vnd.ms-outlook" multiple />
      <div data-work hidden>
        <ol className="files" data-list />
        <div className="options">
          <label>
            Save as
            <select data-mode>
              <option value="one">One PDF</option>
              <option value="each">A PDF for each email</option>
            </select>
          </label>
          <label>
            Order
            <select data-order>
              <option value="old">Oldest first</option>
              <option value="new">Newest first</option>
              <option value="list">As listed above</option>
            </select>
          </label>
          <label className="check">
            <input type="checkbox" data-attach defaultChecked /> Add attached PDFs and pictures
          </label>
          <button className="go" type="button" data-go>
            Create PDF
          </button>
        </div>
      </div>
      <Status />
    </>
  );
}

function Sign() {
  return (
    <>
      <Drop label="Choose a PDF" hint="or drop one PDF file here" accept={PDFS} />
      <div className="signing" data-work hidden>
        <div className="maker">
          <fieldset className="choices tabs">
            <legend>Your signature</legend>
            <label>
              <input type="radio" name="how" value="draw" defaultChecked /> Draw
            </label>
            <label>
              <input type="radio" name="how" value="type" /> Type
            </label>
            <label>
              <input type="radio" name="how" value="photo" /> Photo
            </label>
          </fieldset>
          <div data-how="draw">
            <canvas className="pad" data-pad width="800" height="320" aria-label="Draw your signature here" />
            <button className="link" type="button" data-clear>
              Clear
            </button>
          </div>
          <div data-how="type" hidden>
            <label>
              Your name <input className="typed" type="text" data-name autoComplete="name" />
            </label>
          </div>
          <div data-how="photo" hidden>
            <label>
              Photo of your signature on white paper <input type="file" data-photo accept="image/*" />
            </label>
          </div>
          <button className="go" type="button" data-add>
            Add to this page
          </button>
        </div>
        <div className="viewer">
          <div className="pager">
            <button className="icon" type="button" data-prev aria-label="Previous page">
              ←
            </button>
            <span data-where />
            <button className="icon" type="button" data-next aria-label="Next page">
              →
            </button>
          </div>
          <div className="sheet" data-sheet>
            <canvas data-page />
          </div>
          <button className="go" type="button" data-go disabled>
            Save signed PDF
          </button>
        </div>
      </div>
      <Status />
    </>
  );
}

export function ToolScreen({ page }: { page: ToolPage }) {
  switch (page.tool) {
    case "images-to-pdf":
      return <ImagesToPdf />;
    case "compress":
      return <Compress targetKb={page.targetKb!} />;
    case "resize":
      return <Resize preset={page.preset!} slug={page.slug} />;
    case "unlock":
      return <Unlock />;
    case "chat":
      return <Chat />;
    case "labels":
      return <Labels />;
    case "bank":
      return <Bank />;
    case "resume":
      return <ResumeChecker />;
    case "cutout":
      return <RemoveBackground />;
    case "qr":
      return <QrCode />;
    case "sharpen":
      return <Sharpen />;
    case "listen":
      return <Listen />;
    case "scan":
      return <Scan />;
    case "fill":
      return <FillPdf />;
    case "svg":
      return <PictureToSvg />;
    case "email":
      return <EmailToPdf />;
    case "grow":
      return <Grow />;
    case "merge":
      return <Merge />;
    case "split":
      return <Split />;
    case "sign":
      return <Sign />;
  }
}
