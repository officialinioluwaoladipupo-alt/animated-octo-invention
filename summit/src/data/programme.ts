export interface BuildDayItem {
  code: string;
  title: string;
  body: string;
}

export const BUILD_DAY_ITEMS: BuildDayItem[] = [
  {
    code: "[CTRL] + DESIGN",
    title: "Computational and parametric workflows in practice",
    body: "A live build with our Rhino education partner, from first sketch to a model the rest of the team can actually open.",
  },
  {
    code: "[CTRL] + DELIVER",
    title: "Lean cloud coordination",
    body: "What a coordination meeting looks like when the model is the single source of truth, and who owns the clash that never should have existed.",
  },
  {
    code: "[CTRL] + CONSTRUCT",
    title: "Site reality vs. the drawing board",
    body: "Contractors and site engineers walk through the moment the drawing stops matching the ground, and what they do next.",
  },
  {
    code: "OPEN FLOOR",
    title: "40-minute live pan-African Q&A",
    body: "No slides. Bring the licence quote, the broken IFC export, the team that won't switch tools.",
  },
];

export interface Session {
  n: string;
  title: string;
  body: string;
  stack: string[];
  partner?: string;
}

/** Draft programme copy — replace titles, descriptions and stacks with the confirmed line-up. */
export const SUMMIT_SESSIONS: Session[] = [
  {
    n: "01",
    title: "The Copilot Divide: What AI Actually Does on African Projects",
    body: "Where generative tools genuinely cut hours, where they quietly add review work, and how three studios rewrote their QA gates to cope.",
    stack: ["Autodesk Forma", "Claude", "Speckle"],
  },
  {
    n: "02",
    title: "4D/5D in the Wild: Sequencing That Survives Site",
    body: "Coordination that holds when the truck is late, the client moves a handover and the programme was written in a different country.",
    stack: ["Navisworks", "Powerproject", "Revit"],
  },
  {
    n: "03",
    title: "Reality Capture at Fleet Scale",
    body: "Running drones, scans and 360 walkthroughs across sites without a dedicated survey team, and turning the output into decisions.",
    stack: ["Pix4D", "Trimble", "Cyclone"],
  },
  {
    n: "04",
    title: "Digital Twins Without the Boilerplate",
    body: "Handover twins that outlive the project: what facilities teams will open, and what they will quietly abandon after month three.",
    stack: ["Autodesk Tandem", "Azure IoT", "IFC.js"],
  },
  {
    n: "05",
    title: "Factory Logic, Site Logic: Industrialised Building in Africa",
    body: "Tolerances, logistics and cash flow when a building is manufactured off-site and assembled on a road that floods in June.",
    stack: ["Rhino.Inside", "Grasshopper", "Tekla"],
  },
  {
    n: "06",
    title: "Money at Site Speed: Construction Fintech",
    body: "Milestone verification, escrow and instant payments, and why the last mile of construction cash still moves by phone call.",
    stack: ["Paystack", "M-PESA", "SAP Business One"],
  },
];

export const AFTER_SUMMIT: { label: string; note: string }[] = [
  { label: "Session replays", note: "Full recordings, indexed by session" },
  { label: "Workflow workshop", note: "One hands-on session after the summit" },
  { label: "Resource packs", note: "Templates, checklists and model files" },
  { label: "Certificates", note: "Certificate of attendance" },
  { label: "AEC Tech 2027 report", note: "State of African AEC Tech" },
  { label: "Builder Directory", note: "Pro pass holders only" },
];

/** Placeholder speaker slots until the line-up is confirmed. */
export const SPEAKER_SLOTS: { session: string; focus: string }[] = [
  { session: "01", focus: "AI in practice" },
  { session: "02", focus: "BIM & delivery" },
  { session: "03", focus: "Reality capture" },
  { session: "04", focus: "Digital twins" },
  { session: "05", focus: "Industrialised building" },
  { session: "06", focus: "Construction fintech" },
];
