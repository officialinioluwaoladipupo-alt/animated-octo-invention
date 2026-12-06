export interface BuildDayItem {
  code: string;
  title: string;
  body: string;
}

export const BUILD_DAY_ITEMS: BuildDayItem[] = [
  {
    code: "[CTRL] + DESIGN",
    title: "Computational and parametric workflows in practice",
    body: "A live build from first sketch to a model the rest of the team can open on normal hardware.",
  },
  {
    code: "[CTRL] + DELIVER",
    title: "Lean cloud coordination",
    body: "What a coordination meeting looks like when the model is the single source of truth, even over low-bandwidth links.",
  },
  {
    code: "[CTRL] + CONSTRUCT",
    title: "Site reality vs. the drawing board",
    body: "Contractors and site engineers walk through the moment the drawing stops matching the ground, and what they do next.",
  },
];

export interface Session {
  n: string;
  day: "Day 1" | "Day 2";
  startTimeWat: string;
  endTimeWat: string;
  title: string;
  body: string;
  africanAngle: string;
  walkthroughNote: string;
  stack: string[];
  partner?: string;
}

export const SUMMIT_SESSIONS: Session[] = [
  {
    n: "01",
    day: "Day 1",
    startTimeWat: "10:00",
    endTimeWat: "11:00",
    title: "AI Copilots in African Studios: Where Hours Actually Drop",
    body: "Where generative tools genuinely cut drawing and specification hours, where they add review risk, and how studios rewrote QA gates.",
    africanAngle:
      "How studios absorb USD AI subscriptions across teams, handle low-bandwidth cloud sync, and build QA checks for local building codes.",
    walkthroughNote: "10-minute labelled founding partner product walkthrough included.",
    stack: ["Autodesk Forma", "Claude", "Speckle"],
  },
  {
    n: "02",
    day: "Day 1",
    startTimeWat: "11:30",
    endTimeWat: "12:30",
    title: "4D/5D Coordination That Survives the Site",
    body: "Practical BIM sequencing and quantity take-off workflows that hold when materials arrive late or drawings change mid-pour.",
    africanAngle:
      "Managing mixed Revit/CAD supply chains, subcontracted MEP coordination, and upskilling site engineers without halting active projects.",
    walkthroughNote: "10-minute labelled founding partner product walkthrough included.",
    stack: ["Revit", "Navisworks", "IFC"],
  },
  {
    n: "03",
    day: "Day 1",
    startTimeWat: "13:30",
    endTimeWat: "14:30",
    title: "Reality Capture Across Multi-Site Builds",
    body: "Running drones, laser scans and 360 walkthroughs across live sites without an oversized survey overhead.",
    africanAngle:
      "Selecting capture hardware that handles heat, dust and intermittent uploads, and converting point clouds into clear client sign-offs.",
    walkthroughNote: "10-minute labelled founding partner product walkthrough included.",
    stack: ["Pix4D", "Trimble", "Cyclone"],
  },
  {
    n: "04",
    day: "Day 2",
    startTimeWat: "10:00",
    endTimeWat: "11:00",
    title: "Digital Twins That Outlive Handover Day",
    body: "Handover asset models and operations twins that facility managers actually keep open after month three.",
    africanAngle:
      "Lightweight IFC asset registers that run offline or on standard laptops, built for mixed-reliability power and FM budgets.",
    walkthroughNote: "10-minute labelled founding partner product walkthrough included.",
    stack: ["Autodesk Tandem", "IFC.js", "Azure IoT"],
  },
  {
    n: "05",
    day: "Day 2",
    startTimeWat: "11:30",
    endTimeWat: "12:30",
    title: "Factory Logic, Site Logic: Industrialised Building in Africa",
    body: "Tolerances, prefabrication logistics and assembly playbooks when components are fabricated off-site.",
    africanAngle:
      "Designing modular kits around local transport widths, crane availability, and supplier tolerances across West and East Africa.",
    walkthroughNote: "10-minute labelled founding partner product walkthrough included.",
    stack: ["Rhino.Inside", "Grasshopper", "Tekla"],
  },
  {
    n: "06",
    day: "Day 2",
    startTimeWat: "13:30",
    endTimeWat: "14:30",
    title: "Construction Fintech & Milestone Cash Flow",
    body: "Digital milestone verification, escrow, and faster contractor payments across fragmented project chains.",
    africanAngle:
      "Bridging bank disbursements, mobile money rails, and site photo verification when FX swings move material quotes weekly.",
    walkthroughNote: "10-minute labelled founding partner product walkthrough included.",
    stack: ["Paystack", "M-PESA", "Escrow"],
  },
];

export const AFTER_SUMMIT: { label: string; note: string }[] = [
  { label: "Session replays", note: "Full recordings of all summit sessions" },
  { label: "Tear-Down slide pack", note: "Tool stacks, costs and firm notes" },
  { label: "Workflow workshop", note: "Post-summit hands-on build session" },
  { label: "Downloads", note: "Templates, checklists and starter files" },
  { label: "Certificate", note: "Personalised certificate of attendance" },
  { label: "Builder Directory", note: "Pro pass holders & partners" },
];

export const SPEAKER_SLOTS: { session: string; focus: string }[] = [
  { session: "01", focus: "AI in African studios" },
  { session: "02", focus: "BIM & site coordination" },
  { session: "03", focus: "Reality capture" },
  { session: "04", focus: "Digital twins" },
  { session: "05", focus: "Industrialised building" },
  { session: "06", focus: "Construction fintech" },
];
