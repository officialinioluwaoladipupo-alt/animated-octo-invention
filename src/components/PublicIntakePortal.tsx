import { useEffect, useState, type FormEvent } from "react";
import { BRAND_LOGOS } from "../data/media";
import { resolveImageAssetUrl } from "../lib/media";

function countWords(text: string): number {
  return text.trim() ? text.trim().split(/\s+/).length : 0;
}

export function PublicIntakePortal({
  mode,
  token,
}: {
  mode: "speaker" | "sponsor";
  token: string;
}) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [submittedAt, setSubmittedAt] = useState("");

  // Speaker intake fields
  const [sessionCode, setSessionCode] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState("");
  const [firm, setFirm] = useState("");
  const [location, setLocation] = useState("");
  const [bio, setBio] = useState("");
  const [photoUrl, setPhotoUrl] = useState("");
  const [socials, setSocials] = useState("");
  const [releaseSigned, setReleaseSigned] = useState(false);
  const [releaseFileUrl, setReleaseFileUrl] = useState("");

  // Sponsor upload fields
  const [company, setCompany] = useState("");
  const [publicName, setPublicName] = useState("");
  const [publicLogoUrl, setPublicLogoUrl] = useState("");
  const [publicTagline, setPublicTagline] = useState("");
  const [bio50, setBio50] = useState("");
  const [demoOutline, setDemoOutline] = useState("");
  const [demoDeckUrl, setDemoDeckUrl] = useState("");
  const [presenterName, setPresenterName] = useState("");
  const [presenterRole, setPresenterRole] = useState("");
  const [compNames, setCompNames] = useState("");

  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    const url =
      mode === "speaker"
        ? `/api/public/speaker-intake?token=${encodeURIComponent(token)}`
        : `/api/public/sponsor-upload?token=${encodeURIComponent(token)}`;
    fetch(url)
      .then(async (res) => {
        const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
        if (!active) return;
        if (!res.ok) {
          setError(String(data.error || "Link is invalid or expired."));
          setLoading(false);
          return;
        }
        if (mode === "speaker") {
          setSessionCode(String(data.session || ""));
          const p = (data.profile || {}) as Record<string, unknown>;
          setName(String(p.name || ""));
          setRole(String(p.role || ""));
          setFirm(String(p.firm || ""));
          setLocation(String(p.location || ""));
          setBio(String(p.bio || ""));
          setPhotoUrl(String(p.photoUrl || ""));
          setSocials(String(p.socials || ""));
          setReleaseSigned(Boolean(p.releaseSigned));
          setReleaseFileUrl(String(p.releaseFileUrl || ""));
          if (data.submitted && p.submittedAt) setSubmittedAt(String(p.submittedAt));
        } else {
          setCompany(String(data.company || ""));
          setSessionCode(String(data.sessionN || ""));
          const s = (data.submission || {}) as Record<string, unknown>;
          setPublicName(String(s.publicName || data.company || ""));
          setPublicLogoUrl(String(s.publicLogoUrl || ""));
          setPublicTagline(String(s.publicTagline || ""));
          setBio50(String(s.bio50 || ""));
          setDemoOutline(String(s.demoOutline || ""));
          setDemoDeckUrl(String(s.demoDeckUrl || ""));
          setPresenterName(String(s.presenterName || ""));
          setPresenterRole(String(s.presenterRole || ""));
          setCompNames(String(s.compNames || ""));
          if (data.submitted && s.submittedAt) setSubmittedAt(String(s.submittedAt));
        }
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setError("Could not reach server. Please retry.");
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [mode, token]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setSaving(true);
    try {
      const endpoint =
        mode === "speaker" ? "/api/public/speaker-intake" : "/api/public/sponsor-upload";
      const body =
        mode === "speaker"
          ? {
              token,
              name,
              role,
              firm,
              location,
              bio,
              photoUrl,
              socials,
              releaseSigned,
              releaseFileUrl,
            }
          : {
              token,
              publicName,
              publicLogoUrl,
              publicTagline,
              bio50,
              demoOutline,
              demoDeckUrl,
              presenterName,
              presenterRole,
              compNames,
            };
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        submittedAt?: string;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error || "Submission failed. Please check all required fields.");
      } else {
        setSubmittedAt(data.submittedAt || new Date().toISOString());
      }
    } catch {
      setError("Network error while submitting.");
    } finally {
      setSaving(false);
    }
  }

  const bioWords = mode === "speaker" ? countWords(bio) : countWords(bio50);

  return (
    <div className="min-h-screen bg-[#f6f6f6] px-4 py-10 text-black sm:px-6">
      <div className="mx-auto max-w-[740px] border-2 border-black bg-white p-6 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/15 pb-5">
          <img
            src={BRAND_LOGOS.wordmarkHorizontalBlack}
            alt="[CTRL] + BUILD"
            className="h-6 w-auto"
          />
          <span className="border border-[#6408cd] bg-[#f4ebff] px-2.5 py-1 font-space-mono text-[12px] font-bold uppercase text-[#6408cd]">
            {mode === "speaker" ? "Speaker Intake Portal" : "Founding Partner Asset Upload"}
            {sessionCode ? ` · Session ${sessionCode}` : ""}
          </span>
        </div>

        {loading ? (
          <p className="py-12 text-center font-space-mono text-[13px] text-black/70">
            Verifying your 30-day upload link…
          </p>
        ) : error && !name && !publicName ? (
          <div className="mt-6 border-2 border-red-700 bg-red-50 p-5">
            <p className="font-space-mono text-[12px] font-bold uppercase text-red-800">
              Link Unavailable
            </p>
            <p className="mt-1 font-switzer text-[15px] text-red-950">{error}</p>
            <a
              href="/"
              className="mt-4 inline-block border border-black px-4 py-2 font-space-mono text-[12px] uppercase hover:bg-black hover:text-white"
            >
              Return to [CTRL] + BUILD
            </a>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-6 space-y-5">
            {submittedAt ? (
              <div className="border-2 border-emerald-700 bg-emerald-50 p-4">
                <p className="font-space-mono text-[12px] font-bold uppercase text-emerald-900">
                  Submission Received ({submittedAt.slice(0, 16).replace("T", " ")} UTC)
                </p>
                <p className="mt-1 font-switzer text-[14px] text-emerald-950">
                  Thank you. The programme team has received your updates and will review before
                  publishing. You can edit and re-submit using this link anytime within the 30-day
                  window.
                </p>
              </div>
            ) : null}

            {error ? (
              <div className="border border-red-700 bg-red-50 p-3 font-space-mono text-[12px] text-red-900">
                {error}
              </div>
            ) : null}

            {mode === "speaker" ? (
              <>
                <div>
                  <h1 className="font-jost text-[26px] font-medium">Speaker Details & Bio</h1>
                  <p className="mt-1 font-switzer text-[14px] text-black/70">
                    No login required. Submit your public speaker profile, 1:1 headshot link, and
                    recording release sign-off.
                  </p>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block">
                    <span className="font-space-mono text-[12px] uppercase">Full Name *</span>
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="mt-1 w-full border border-[#383838] px-3 py-2 text-[14px] outline-none focus:border-[#6408cd]"
                    />
                  </label>
                  <label className="block">
                    <span className="font-space-mono text-[12px] uppercase">Role / Title *</span>
                    <input
                      type="text"
                      required
                      value={role}
                      onChange={(e) => setRole(e.target.value)}
                      placeholder="e.g. BIM Lead"
                      className="mt-1 w-full border border-[#383838] px-3 py-2 text-[14px] outline-none focus:border-[#6408cd]"
                    />
                  </label>
                  <label className="block">
                    <span className="font-space-mono text-[12px] uppercase">Firm / Studio *</span>
                    <input
                      type="text"
                      required
                      value={firm}
                      onChange={(e) => setFirm(e.target.value)}
                      className="mt-1 w-full border border-[#383838] px-3 py-2 text-[14px] outline-none focus:border-[#6408cd]"
                    />
                  </label>
                  <label className="block">
                    <span className="font-space-mono text-[12px] uppercase">City / Country</span>
                    <input
                      type="text"
                      value={location}
                      onChange={(e) => setLocation(e.target.value)}
                      placeholder="e.g. Lagos, Nigeria"
                      className="mt-1 w-full border border-[#383838] px-3 py-2 text-[14px] outline-none focus:border-[#6408cd]"
                    />
                  </label>
                </div>

                <label className="block">
                  <div className="flex items-center justify-between">
                    <span className="font-space-mono text-[12px] uppercase">
                      Bio (60 words max) *
                    </span>
                    <span
                      className={`font-space-mono text-[12px] ${
                        bioWords > 60 ? "font-bold text-red-700" : "text-black/60"
                      }`}
                    >
                      {bioWords} / 60 words
                    </span>
                  </div>
                  <textarea
                    rows={4}
                    required
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    className="mt-1 w-full border border-[#383838] px-3 py-2 text-[14px] outline-none focus:border-[#6408cd]"
                  />
                </label>

                <div className="grid gap-4 sm:grid-cols-[1fr_112px]">
                  <div className="space-y-3">
                    <label className="block">
                      <span className="font-space-mono text-[12px] uppercase">
                        1:1 Headshot URL (https:// or public Google Drive link)
                      </span>
                      <input
                        type="url"
                        value={photoUrl}
                        onChange={(e) => setPhotoUrl(e.target.value)}
                        placeholder="https://... or https://drive.google.com/file/d/..."
                        className="mt-1 w-full border border-[#383838] px-3 py-2 text-[14px] outline-none focus:border-[#6408cd]"
                      />
                    </label>
                    <label className="block">
                      <span className="font-space-mono text-[12px] uppercase">
                        LinkedIn / Website
                      </span>
                      <input
                        type="text"
                        value={socials}
                        onChange={(e) => setSocials(e.target.value)}
                        placeholder="https://linkedin.com/in/..."
                        className="mt-1 w-full border border-[#383838] px-3 py-2 text-[14px] outline-none focus:border-[#6408cd]"
                      />
                    </label>
                  </div>
                  <div className="flex size-28 items-center justify-center overflow-hidden border border-black bg-[#f6f6f6]">
                    {resolveImageAssetUrl(photoUrl) ? (
                      <img
                        src={resolveImageAssetUrl(photoUrl)}
                        alt="Headshot preview"
                        referrerPolicy="no-referrer"
                        className="size-full object-cover"
                      />
                    ) : (
                      <span className="px-2 text-center font-space-mono text-[11px] text-black/45">
                        1:1 Preview
                      </span>
                    )}
                  </div>
                </div>

                <label className="block">
                  <span className="font-space-mono text-[12px] uppercase">
                    Signed Release File Link (optional https://)
                  </span>
                  <input
                    type="url"
                    value={releaseFileUrl}
                    onChange={(e) => setReleaseFileUrl(e.target.value)}
                    placeholder="https://..."
                    className="mt-1 w-full border border-[#383838] px-3 py-2 text-[14px] outline-none focus:border-[#6408cd]"
                  />
                </label>

                <label className="flex items-start gap-2.5 border border-black/20 bg-[#f8f8f8] p-3 font-switzer text-[14px]">
                  <input
                    type="checkbox"
                    checked={releaseSigned}
                    onChange={(e) => setReleaseSigned(e.target.checked)}
                    className="mt-1 size-4 accent-[#6408cd]"
                  />
                  <span>
                    I grant [CTRL] + BUILD permission to record my session, publish my bio and
                    headshot, and share replays inside the Pro &amp; Standard attendee vault. *
                  </span>
                </label>
              </>
            ) : (
              <>
                <div>
                  <h1 className="font-jost text-[26px] font-medium">
                    Founding Partner Asset Upload — {company}
                  </h1>
                  <p className="mt-1 font-switzer text-[14px] text-black/70">
                    Upload your logo, 50-word company summary, 5-minute practical walkthrough
                    outline, presenter details, and complimentary pass names.
                  </p>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block">
                    <span className="font-space-mono text-[12px] uppercase">Public Name *</span>
                    <input
                      type="text"
                      required
                      value={publicName}
                      onChange={(e) => setPublicName(e.target.value)}
                      className="mt-1 w-full border border-[#383838] px-3 py-2 text-[14px] outline-none focus:border-[#6408cd]"
                    />
                  </label>
                  <label className="block">
                    <span className="font-space-mono text-[12px] uppercase">
                      Logo SVG/PNG URL (https:// or public Google Drive link)
                    </span>
                    <input
                      type="url"
                      value={publicLogoUrl}
                      onChange={(e) => setPublicLogoUrl(e.target.value)}
                      placeholder="https://... or https://drive.google.com/file/d/..."
                      className="mt-1 w-full border border-[#383838] px-3 py-2 text-[14px] outline-none focus:border-[#6408cd]"
                    />
                  </label>
                  {resolveImageAssetUrl(publicLogoUrl) ? (
                    <div className="flex items-center gap-3 border border-black/15 bg-[#f6f6f6] px-3 py-2 sm:col-span-2">
                      <img
                        src={resolveImageAssetUrl(publicLogoUrl)}
                        alt={publicName || company || "Partner logo preview"}
                        referrerPolicy="no-referrer"
                        className="h-8 max-w-[120px] object-contain"
                      />
                      <span className="font-space-mono text-[11px] uppercase text-black/70">
                        Logo Preview (set Google Drive sharing to Anyone with the link)
                      </span>
                    </div>
                  ) : null}
                  <label className="block sm:col-span-2">
                    <span className="font-space-mono text-[12px] uppercase">One-Line Tagline</span>
                    <input
                      type="text"
                      value={publicTagline}
                      onChange={(e) => setPublicTagline(e.target.value)}
                      className="mt-1 w-full border border-[#383838] px-3 py-2 text-[14px] outline-none focus:border-[#6408cd]"
                    />
                  </label>
                </div>

                <label className="block">
                  <div className="flex items-center justify-between">
                    <span className="font-space-mono text-[12px] uppercase">
                      50-Word Partner Bio *
                    </span>
                    <span
                      className={`font-space-mono text-[12px] ${
                        bioWords > 55 ? "font-bold text-red-700" : "text-black/60"
                      }`}
                    >
                      {bioWords} / 50 words
                    </span>
                  </div>
                  <textarea
                    rows={3}
                    required
                    value={bio50}
                    onChange={(e) => setBio50(e.target.value)}
                    className="mt-1 w-full border border-[#383838] px-3 py-2 text-[14px] outline-none focus:border-[#6408cd]"
                  />
                </label>

                <label className="block">
                  <span className="font-space-mono text-[12px] uppercase">
                    5-Minute Practical Walkthrough Outline
                  </span>
                  <textarea
                    rows={3}
                    value={demoOutline}
                    onChange={(e) => setDemoOutline(e.target.value)}
                    placeholder="What real workflow or problem will your practitioner show? (No sales pitches)"
                    className="mt-1 w-full border border-[#383838] px-3 py-2 text-[14px] outline-none focus:border-[#6408cd]"
                  />
                </label>

                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block sm:col-span-2">
                    <span className="font-space-mono text-[12px] uppercase">
                      Demo Deck / Rehearsal Video URL (https://)
                    </span>
                    <input
                      type="url"
                      value={demoDeckUrl}
                      onChange={(e) => setDemoDeckUrl(e.target.value)}
                      placeholder="https://..."
                      className="mt-1 w-full border border-[#383838] px-3 py-2 text-[14px] outline-none focus:border-[#6408cd]"
                    />
                  </label>
                  <label className="block">
                    <span className="font-space-mono text-[12px] uppercase">Presenter Name *</span>
                    <input
                      type="text"
                      required
                      value={presenterName}
                      onChange={(e) => setPresenterName(e.target.value)}
                      className="mt-1 w-full border border-[#383838] px-3 py-2 text-[14px] outline-none focus:border-[#6408cd]"
                    />
                  </label>
                  <label className="block">
                    <span className="font-space-mono text-[12px] uppercase">
                      Presenter Role / Title *
                    </span>
                    <input
                      type="text"
                      required
                      value={presenterRole}
                      onChange={(e) => setPresenterRole(e.target.value)}
                      placeholder="Solutions Engineer / Architect"
                      className="mt-1 w-full border border-[#383838] px-3 py-2 text-[14px] outline-none focus:border-[#6408cd]"
                    />
                  </label>
                </div>

                <label className="block">
                  <span className="font-space-mono text-[12px] uppercase">
                    2 Complimentary Pro Pass Holder Emails / Names
                  </span>
                  <input
                    type="text"
                    value={compNames}
                    onChange={(e) => setCompNames(e.target.value)}
                    placeholder="Ada Obi (ada@firm.com), Musa Bello (musa@firm.com)"
                    className="mt-1 w-full border border-[#383838] px-3 py-2 text-[14px] outline-none focus:border-[#6408cd]"
                  />
                </label>
              </>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-black/15 pt-4">
              <a
                href="/"
                className="font-space-mono text-[12px] uppercase text-black/65 underline"
              >
                ← Back to main site
              </a>
              <button
                type="submit"
                disabled={saving}
                className="cursor-pointer bg-black px-5 py-2.5 font-space-mono text-[12px] font-bold uppercase text-[#e2ff51] hover:bg-[#6408cd] hover:text-white disabled:opacity-50"
              >
                {saving ? "Submitting…" : "Submit Assets"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
