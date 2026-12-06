import { useSummit } from "../store";
import { Display, SectionLabel } from "./ui";

export function Faq() {
  const {
    contactEmail,
    refundCutoff,
    buildDayDate,
    summitDate,
    phase,
    topicsReleased,
    speakersReleased,
    configFlags,
    seatCaps,
  } = useSummit();

  let num = 4;
  if (topicsReleased) num += 1;
  if (speakersReleased) num += 1;
  const sectionNum = String(num).padStart(2, "0");

  const questions: { q: string; a: string; waitlistOnly?: boolean }[] = [
    {
      q: "Who is it for?",
      a: "Architects, civil and structural engineers, quantity surveyors, BIM leads, contractors, students and AEC founders across Africa and the diaspora.",
    },
    {
      q: "Is it live or recorded?",
      a: `Both Build Day (${buildDayDate}) and the Main Summit (${summitDate}) run live online. ${
        configFlags.freeSummitMode
          ? "Registered attendees keep full indexed replays afterwards."
          : "Standard and Pro pass holders keep full indexed replays afterwards."
      }`,
    },
    {
      q: "What's the difference between Free Live, Standard and Pro?",
      a: configFlags.freeSummitMode
        ? "This edition is 100% free to attend (₦0) — payments are turned off. Free pass holders receive live broadcast access, interactive Zoom Q&A rooms, replays, downloadable resource packs and a certificate."
        : `Free Live lets the first ${seatCaps.free.toLocaleString("en-NG")} registrants watch the live broadcast on YouTube. Standard adds the interactive Zoom room, Q&A, all replays, the post-summit workflow workshop, downloadable packs and a certificate. Pro adds a live roundtable with speakers and founders, priority questions and the Builder Directory.`,
    },
    {
      q: "When will the programme be announced?",
      a: "The full programme and confirmed speakers are released to the waitlist first before opening to the public.",
      waitlistOnly: true,
    },
    {
      q: "Why are there session sponsors?",
      a: "Founding session partners fund the summit so Free Live stays free and ticket prices stay low. Each session has one partner with a clearly labelled 10-minute walkthrough.",
    },
    {
      q: "How do I pay and in what currency?",
      a: configFlags.freeSummitMode
        ? "Ticket payments are currently turned off — attendance is completely free (₦0) for all sessions and replays."
        : phase === "waitlist"
          ? "Prices are shared with the waitlist first when registration opens. Checkout runs in Nigerian Naira via Paystack using African or international cards, bank transfer or USSD."
          : "Tickets are priced in Nigerian Naira (₦2,500–₦10,000) and processed via Paystack using African or international cards, bank transfer or USSD.",
    },
    {
      q: "Can I get a refund?",
      a: `Yes, up to 14 days before the summit (${refundCutoff}). After that date, passes are non-refundable and you still keep replays, downloads and resources.`,
    },
    {
      q: "Can I transfer my pass to a colleague?",
      a: "Yes. You can update the attendee name on your registration up to 48 hours before the summit inside My pass.",
    },
    {
      q: "Do session partners get my email?",
      a: "No. Your details are never shared with partners unless you explicitly tick the partner opt-in box during checkout or click a partner's link.",
    },
    {
      q: "I already paid — how do I find my room or vault link?",
      a: "Click \"My pass\" (or \"Sign in\") at the top of the page with the Google account you registered with to view your pass, receipt, stream links and vault.",
    },
  ].filter((item) => !item.waitlistOnly || phase === "waitlist");

  return (
    <section
      id="faq"
      className="border-t border-black/10 px-4 pt-[56px] pb-[64px] md:px-8 lg:px-[30px] lg:pt-[88px] lg:pb-[96px]"
    >
      <div className="grid gap-10 lg:grid-cols-12 lg:gap-16">
        <div className="lg:col-span-5">
          <SectionLabel>{sectionNum} // FAQ</SectionLabel>
          <Display className="mt-6">
            <span className="block">Questions,</span>
            <span className="block">answered.</span>
          </Display>
          <p className="mt-5 max-w-[34ch] font-switzer text-[16px] leading-[1.4] tracking-[-0.32px] text-black/75 lg:text-[18px]">
            Still stuck? Email{" "}
            <a
              href={`mailto:${contactEmail}`}
              className="text-black underline decoration-black/25 underline-offset-4 hover:decoration-black"
            >
              {contactEmail}
            </a>{" "}
            and a person replies.
          </p>
        </div>

        <div className="lg:col-span-7">
          {questions.map((item) => (
            <details key={item.q} className="border-b border-black/15 first:border-t">
              <summary className="flex cursor-pointer items-start justify-between gap-6 py-5">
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
              <p className="max-w-[62ch] pb-5 font-switzer text-[15px] leading-[1.5] tracking-[-0.3px] text-black/75 lg:text-[16px]">
                {item.a}
              </p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
