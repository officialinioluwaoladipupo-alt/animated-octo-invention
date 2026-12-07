import { useFlow } from "../flow";
import { nat } from "../lib/text";
import { useSummit } from "../store";
import { Button, Display, SectionLabel } from "./ui";

export function CommunityPulse() {
  const { communityStats, studios, attendee, phase, configFlags, topicsReleased } = useSummit();
  const { open } = useFlow();

  const approvedStudios = studios.filter((s) => s.approved);
  const countryEntries = Object.entries(communityStats.countryCounts || {})
    .filter(([, count]) => count > 0)
    .sort((a, b) => b[1] - a[1]);
  const cityEntries = Object.entries(communityStats.cityCounts || {})
    .filter(([, count]) => count > 0)
    .sort((a, b) => b[1] - a[1]);

  const countriesSet = new Set<string>(countryEntries.map(([c]) => c));
  approvedStudios.forEach((s) => {
    if (s.country) countriesSet.add(s.country);
  });

  const citiesSet = new Set<string>(cityEntries.map(([c]) => c));
  approvedStudios.forEach((s) => {
    if (s.city) citiesSet.add(s.city);
  });

  const maxCountryCount = Math.max(1, countryEntries[0]?.[1] || 1);
  const leaderboard = (communityStats.leaderboard || []).slice(0, 8);
  const totalBuilders = communityStats.totalRegistrations;

  function handlePrimaryPulseCta() {
    if (attendee.status !== "unregistered") {
      open({ kind: "lookup" });
      return;
    }
    if (phase === "waitlist") {
      open({ kind: "waitlist" });
      return;
    }
    if (configFlags.freeSummitMode) {
      open({ kind: "free" });
      return;
    }
    open({ kind: "free" });
  }

  return (
    <section
      id="community-pulse"
      aria-label="Live continental attendance pulse"
      className="border-t border-black/15 bg-[#f6f6f6] px-4 py-[56px] md:px-8 lg:px-[30px] lg:py-[72px]"
    >
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <SectionLabel>
            {topicsReleased ? "01B // LIVE CONTINENTAL PULSE" : "01 // LIVE CONTINENTAL PULSE"}
          </SectionLabel>
          <Display className="mt-4">Who is in the room so far.</Display>
        </div>
        <p className="max-w-[44ch] font-switzer text-[16px] leading-[1.4] text-black/75">
          Real-time attendance footprint across Africa and the diaspora. Join and invite three
          colleagues to unlock VIP Ambassador status.
        </p>
      </div>

      {/* Live KPI strip */}
      <div className="mt-8 grid grid-cols-2 border border-[#383838] bg-white lg:grid-cols-4">
        <div className="border-r border-b border-[#383838] p-5 lg:border-b-0">
          <p className="font-space-mono text-[11px] uppercase text-black/65">Builders Registered</p>
          <p className="mt-2 font-jost text-[38px] leading-none font-medium tabular-nums text-black lg:text-[44px]">
            {nat(totalBuilders)}
          </p>
        </div>
        <div className="border-b border-[#383838] p-5 lg:border-r lg:border-b-0">
          <p className="font-space-mono text-[11px] uppercase text-black/65">
            Countries Represented
          </p>
          <p className="mt-2 font-jost text-[38px] leading-none font-medium tabular-nums text-[#6408cd] lg:text-[44px]">
            {nat(countriesSet.size)}
          </p>
        </div>
        <div className="border-r border-[#383838] p-5">
          <p className="font-space-mono text-[11px] uppercase text-black/65">Cities Active</p>
          <p className="mt-2 font-jost text-[38px] leading-none font-medium tabular-nums text-black lg:text-[44px]">
            {nat(citiesSet.size)}
          </p>
        </div>
        <div className="p-5">
          <p className="font-space-mono text-[11px] uppercase text-black/65">
            Participating Studios
          </p>
          <p className="mt-2 font-jost text-[38px] leading-none font-medium tabular-nums text-black lg:text-[44px]">
            {nat(approvedStudios.length)}
          </p>
        </div>
      </div>

      {/* Breakdown & Leaderboard */}
      <div className="mt-6 grid gap-6 lg:grid-cols-12">
        {/* Left: Countries & Cities Breakdown */}
        <div className="flex flex-col justify-between border border-[#383838] bg-white p-5 lg:col-span-6 lg:p-6">
          <div>
            <div className="flex items-center justify-between border-b border-black/15 pb-3">
              <p className="font-space-mono text-[12px] font-bold uppercase text-[#6408cd]">
                Countries &amp; Cities Counter
              </p>
              <span className="font-space-mono text-[11px] uppercase text-black/60">
                Live Firestore tally
              </span>
            </div>

            {countryEntries.length === 0 ? (
              <div className="py-8">
                <p className="font-jost text-[22px] leading-snug text-black">
                  Be the first builder to put your city on the board.
                </p>
                <p className="mt-2 font-switzer text-[14px] text-black/75">
                  Registrations automatically tally your country and city in real time.
                </p>
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                {countryEntries.slice(0, 7).map(([country, count]) => {
                  const pct = Math.max(6, Math.round((count / maxCountryCount) * 100));
                  return (
                    <div key={country}>
                      <div className="flex items-baseline justify-between font-space-mono text-[12px] text-black">
                        <span className="font-bold uppercase">{country}</span>
                        <span className="tabular-nums text-black/75">{nat(count)}</span>
                      </div>
                      <div className="mt-1 h-[8px] w-full bg-[#ececec]">
                        <div className="h-full bg-[#6408cd]" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {cityEntries.length > 0 ? (
            <div className="mt-6 border-t border-black/15 pt-4">
              <p className="font-space-mono text-[11px] uppercase text-black/60">
                Active Cities ({citiesSet.size})
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {cityEntries.slice(0, 12).map(([cityName, count]) => (
                  <span
                    key={cityName}
                    className="border border-black/25 bg-[#f6f6f6] px-2.5 py-1 font-space-mono text-[11px] uppercase text-black"
                  >
                    {cityName} · <strong className="tabular-nums">{count}</strong>
                  </span>
                ))}
              </div>
            </div>
          ) : null}
        </div>

        {/* Right: Anonymized Referral Leaderboard */}
        <div className="flex flex-col justify-between border border-[#383838] bg-white p-5 lg:col-span-6 lg:p-6">
          <div>
            <div className="flex items-center justify-between border-b border-black/15 pb-3">
              <p className="font-space-mono text-[12px] font-bold uppercase text-[#6408cd]">
                Community Referral Leaderboard
              </p>
              <span className="font-space-mono text-[11px] uppercase text-black/60">
                3/3 unlocks VIP rewards
              </span>
            </div>

            {leaderboard.length === 0 ? (
              <div className="py-8">
                <p className="font-jost text-[22px] leading-snug text-black">
                  Top ambassadors appear here first.
                </p>
                <p className="mt-2 font-switzer text-[14px] text-black/75">
                  Share your referral link from <strong>My pass</strong>. When 3 colleagues join,
                  you automatically unlock the Bonus Tech Starter Kit, VIP Share Card, and 25% off
                  Pro.
                </p>
              </div>
            ) : (
              <div className="mt-3 divide-y divide-black/10">
                {leaderboard.map((entry, idx) => {
                  const unlocked = entry.referralCount >= 3;
                  return (
                    <div
                      key={entry.code}
                      className="flex items-center justify-between gap-3 py-2.5"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="w-7 shrink-0 font-space-mono text-[12px] font-bold tabular-nums text-black/60">
                          #{String(idx + 1).padStart(2, "0")}
                        </span>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="truncate font-space-grotesk text-[15px] font-bold text-black">
                              {entry.alias}
                            </p>
                            {unlocked ? (
                              <span className="border border-[#121212] bg-[#e2ff51] px-1.5 py-0.5 font-space-mono text-[10px] font-bold uppercase text-black">
                                VIP 3/3
                              </span>
                            ) : null}
                          </div>
                          <p className="truncate font-space-mono text-[11px] uppercase text-black/65">
                            {entry.discipline} · {entry.country}
                          </p>
                        </div>
                      </div>
                      <span className="shrink-0 font-space-mono text-[13px] font-bold tabular-nums text-[#6408cd]">
                        {entry.referralCount} ref{entry.referralCount === 1 ? "" : "s"}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="mt-6 flex flex-col gap-3 border-t border-black/15 pt-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="font-switzer text-[13px] text-black/75">
              {attendee.status !== "unregistered"
                ? attendee.referralUnlocked
                  ? "3/3 Ambassador rewards unlocked — grab your VIP badge in My pass."
                  : `Your progress: ${Math.min(3, attendee.referralCount)}/3 referrals joined.`
                : "Join the summit to claim your referral link and Share Card."}
            </p>
            <Button type="button" onClick={handlePrimaryPulseCta} className="shrink-0 whitespace-nowrap">
              {attendee.status !== "unregistered"
                ? "Open My pass →"
                : phase === "waitlist"
                  ? "Join waitlist →"
                  : configFlags.freeSummitMode
                    ? "Claim free pass →"
                    : "Claim your spot →"}
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
}
