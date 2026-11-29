import { CONTACT_EMAIL } from "../config";
import { Display, SectionLabel } from "./ui";

const QUESTIONS: { q: string; a: string }[] = [
  {
    q: "Who is it for?",
    a: "Architects, engineers, quantity surveyors, contractors, students and AEC founders across Africa.",
  },
  {
    q: "Is it live or recorded?",
    a: "Live over two days, then recorded. Standard and Pro get replays.",
  },
  {
    q: "What's the difference between the tiers?",
    a: "Free is watch-only on YouTube. Standard adds the interactive Zoom room, replays, the workshop, downloads and a certificate. Pro adds the Roundtable, priority Q&A and the Builder Directory.",
  },
  {
    q: "Why are there sponsors?",
    a: "Sponsors fund the event and each gets a labelled 10-minute walkthrough. We mark every sponsored session so you know what you're watching.",
  },
  {
    q: "Can I get a refund?",
    a: "Yes, up to 14 days before the summit (by 3 September 2027). After that, passes are non-refundable and you keep access to replays and resources.",
  },
  {
    q: "Can I transfer my pass?",
    a: "You can change the name on a pass up to 48 hours before the summit.",
  },
  {
    q: "Do sponsors get my email?",
    a: "No. Your details are shared only if you click a sponsor's link or tick an opt-in box.",
  },
  {
    q: "I paid but I'm still locked out.",
    a: "Click \"My pass\" at the top right and enter the email you paid with.",
  },
];

export function Faq() {
  return (
    <section
      id="faq"
      className="border-t border-black/10 px-4 pt-[56px] pb-[64px] md:px-8 lg:px-[30px] lg:pt-[88px] lg:pb-[96px]"
    >
      <div className="grid gap-10 lg:grid-cols-12 lg:gap-16">
        <div className="lg:col-span-5">
          <SectionLabel>06 / FAQ</SectionLabel>
          <Display className="mt-6">
            <span className="block">Questions,</span>
            <span className="block">answered.</span>
          </Display>
          <p className="mt-5 max-w-[34ch] font-switzer text-[16px] leading-[1.4] tracking-[-0.32px] text-black/65 lg:text-[18px]">
            Still stuck? Email{" "}
            <a
              href={`mailto:${CONTACT_EMAIL}`}
              className="text-black underline decoration-black/25 underline-offset-4 hover:decoration-black"
            >
              {CONTACT_EMAIL}
            </a>{" "}
            and a person replies.
          </p>
        </div>

        <div className="lg:col-span-7">
          {QUESTIONS.map((item) => (
            <details key={item.q} className="border-b border-black/15 first:border-t">
              <summary className="flex items-start justify-between gap-6 py-5">
                <span className="font-jost text-[22px] leading-[1.25] font-normal tracking-[-0.5px] text-[#121212] lg:text-[26px] lg:tracking-[-0.65px]">
                  {item.q}
                </span>
                <span
                  aria-hidden="true"
                  className="faq-plus mt-1 shrink-0 font-space-grotesk text-[22px] leading-none text-[#6408cd] transition-transform duration-200"
                >
                  +
                </span>
              </summary>
              <p className="max-w-[62ch] pb-5 font-switzer text-[15px] leading-[1.5] tracking-[-0.3px] text-black/70 lg:text-[16px]">
                {item.a}
              </p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
