"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Check,
  Copy,
  Loader2,
  MessageSquare,
  Moon,
  Sparkles,
  Sun,
  Users,
  Wand2,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { initials } from "@/lib/utils";
import { scoreVariant } from "@/lib/labels";
import type { CompatibilityResult } from "@/lib/compatibility";

interface Match {
  user: { id: string; name: string | null; email: string; image: string | null };
  profile: {
    budgetMin: number;
    budgetMax: number;
    sleepSchedule: string;
    city: string | null;
    bio: string | null;
    interests: string;
  };
  compatibility: CompatibilityResult;
}

interface DraftState {
  loading?: boolean;
  text?: string;
  error?: string;
  copied?: boolean;
}

export function RoommateMatches() {
  const router = useRouter();
  const [matches, setMatches] = useState<Match[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [drafts, setDrafts] = useState<Record<string, DraftState>>({});

  async function draftIntro(userId: string) {
    setDrafts((d) => ({ ...d, [userId]: { loading: true } }));
    try {
      const r = await fetch("/api/ai/icebreaker", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ matchUserId: userId }),
      });
      if (!r.ok) {
        const data = await r.json().catch(() => ({}));
        throw new Error(data.error || "Could not draft an intro right now.");
      }
      const data = await r.json();
      setDrafts((d) => ({ ...d, [userId]: { text: data.message } }));
    } catch (e) {
      setDrafts((d) => ({
        ...d,
        [userId]: {
          error: e instanceof Error ? e.message : "Could not draft an intro right now.",
        },
      }));
    }
  }

  async function copyDraft(userId: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setDrafts((d) => ({ ...d, [userId]: { ...d[userId], copied: true } }));
      setTimeout(() => {
        setDrafts((d) => ({ ...d, [userId]: { ...d[userId], copied: false } }));
      }, 2000);
    } catch {
      // Clipboard unavailable (e.g. insecure context); the text stays visible.
    }
  }

  useEffect(() => {
    fetch("/api/roommate/matches")
      .then(async (r) => {
        if (!r.ok) {
          const d = await r.json().catch(() => ({}));
          throw new Error(d.error || "Could not load matches.");
        }
        return r.json();
      })
      .then(setMatches)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 py-20 text-muted-foreground">
        <Loader2 className="h-5 w-5 animate-spin" /> Finding compatible roommates...
      </div>
    );
  }

  if (error) {
    return (
      <Card>
        <CardContent className="py-12 text-center">
          <p className="text-muted-foreground">{error}</p>
          <Button className="mt-4" onClick={() => router.push("/profile")}>
            Complete your profile
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (matches.length === 0) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center gap-2 py-16 text-center text-muted-foreground">
          <Users className="h-8 w-8" />
          No other roommate profiles yet. Check back as more people join.
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {matches.map((m) => (
        <Card key={m.user.id} className="overflow-hidden">
          <CardContent className="space-y-4 p-5">
            <div className="flex items-start gap-3">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">
                {initials(m.user.name, m.user.email)}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="truncate font-semibold">{m.user.name || "Anonymous"}</p>
                  <Badge variant={scoreVariant(m.compatibility.score)} className="gap-1">
                    <Sparkles className="h-3 w-3" />
                    {m.compatibility.score}% · {m.compatibility.rating}
                  </Badge>
                </div>
                <p className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                  <span>${m.profile.budgetMin}–${m.profile.budgetMax}/mo</span>
                  {m.profile.city && <span>{m.profile.city}</span>}
                  <span className="flex items-center gap-1">
                    {m.profile.sleepSchedule === "EARLY_BIRD" ? (
                      <Sun className="h-3 w-3" />
                    ) : m.profile.sleepSchedule === "NIGHT_OWL" ? (
                      <Moon className="h-3 w-3" />
                    ) : null}
                    {m.profile.sleepSchedule.replace("_", " ").toLowerCase()}
                  </span>
                </p>
              </div>
            </div>

            {m.profile.bio && (
              <p className="line-clamp-2 text-sm text-muted-foreground">{m.profile.bio}</p>
            )}

            <div className="space-y-1.5">
              {m.compatibility.factors.map((f) => (
                <div key={f.label} className="flex items-center gap-2 text-xs">
                  <span className="w-24 shrink-0 text-muted-foreground">{f.label}</span>
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-secondary">
                    <div
                      className="h-full rounded-full bg-primary"
                      style={{ width: `${f.score}%` }}
                    />
                  </div>
                  <span className="w-8 text-right tabular-nums text-muted-foreground">
                    {f.score}
                  </span>
                </div>
              ))}
            </div>

            {m.compatibility.sharedInterests.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {m.compatibility.sharedInterests.map((s) => (
                  <Badge key={s} variant="secondary" className="font-normal capitalize">
                    {s}
                  </Badge>
                ))}
              </div>
            )}

            <div className="flex gap-2">
              <Button
                variant="outline"
                className="flex-1 gap-2"
                disabled={drafts[m.user.id]?.loading}
                onClick={() => draftIntro(m.user.id)}
              >
                {drafts[m.user.id]?.loading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Wand2 className="h-4 w-4" />
                )}
                Draft an intro
              </Button>
              <Button
                variant="outline"
                className="flex-1 gap-2"
                onClick={() => router.push(`/messages?to=${m.user.id}`)}
              >
                <MessageSquare className="h-4 w-4" /> Message
              </Button>
            </div>

            {drafts[m.user.id]?.error && (
              <p className="text-xs text-destructive">{drafts[m.user.id].error}</p>
            )}

            {drafts[m.user.id]?.text && (
              <div className="space-y-2 rounded-lg border bg-muted/40 p-3">
                <p className="text-sm">{drafts[m.user.id].text}</p>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    className="gap-1.5"
                    onClick={() => copyDraft(m.user.id, drafts[m.user.id].text!)}
                  >
                    {drafts[m.user.id]?.copied ? (
                      <>
                        <Check className="h-3.5 w-3.5" /> Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" /> Copy
                      </>
                    )}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => router.push(`/messages?to=${m.user.id}`)}
                  >
                    Open conversation
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
