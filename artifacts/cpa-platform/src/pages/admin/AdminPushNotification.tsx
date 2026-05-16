import { AppLayout } from "@/components/layout/AppLayout";
import { useState } from "react";
import { Bell, Send, CheckCircle2, AlertCircle, Search, Radio } from "lucide-react";

const BASE = import.meta.env.BASE_URL;

type Mode = "broadcast" | "single";

type FoundUser = {
  id: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
};

export default function AdminPushNotification() {
  const [mode, setMode] = useState<Mode>("broadcast");

  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [url, setUrl] = useState("");

  const [emailQuery, setEmailQuery] = useState("");
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [foundUser, setFoundUser] = useState<FoundUser | null>(null);

  const [sendLoading, setSendLoading] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [sendSuccess, setSendSuccess] = useState<string | null>(null);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!emailQuery.trim()) return;
    setSearchLoading(true);
    setSearchError(null);
    setFoundUser(null);
    setSendSuccess(null);
    setSendError(null);
    try {
      const res = await fetch(
        `${BASE}api/admin/users?search=${encodeURIComponent(emailQuery.trim())}&limit=1`,
        { credentials: "include" }
      );
      if (!res.ok) throw new Error("Search failed");
      const data = await res.json();
      if (!data.items?.length) {
        setSearchError("No user found with that email.");
      } else {
        setFoundUser(data.items[0]);
      }
    } catch {
      setSearchError("Failed to search. Make sure you are logged in as admin.");
    } finally {
      setSearchLoading(false);
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !body.trim()) {
      setSendError("Title and message body are required.");
      return;
    }
    if (mode === "single" && !foundUser) {
      setSendError("Please search for and select a user first.");
      return;
    }

    setSendLoading(true);
    setSendError(null);
    setSendSuccess(null);

    try {
      const endpoint =
        mode === "broadcast"
          ? `${BASE}api/admin/push/broadcast`
          : `${BASE}api/admin/push/send-to-user`;

      const payload =
        mode === "broadcast"
          ? { title: title.trim(), body: body.trim(), url: url.trim() || undefined }
          : { userId: foundUser!.id, title: title.trim(), body: body.trim(), url: url.trim() || undefined };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.message ?? "Failed to send notification");

      if (mode === "broadcast") {
        setSendSuccess(
          `Broadcast sent successfully! Delivered to ${data.sent} device${data.sent !== 1 ? "s" : ""}.`
        );
      } else {
        setSendSuccess(`Push notification sent to ${foundUser!.email}.`);
      }

      setTitle("");
      setBody("");
      setUrl("");
    } catch (err) {
      setSendError(err instanceof Error ? err.message : "Failed to send push notification");
    } finally {
      setSendLoading(false);
    }
  };

  const charLimit = 120;

  return (
    <AppLayout requireAdmin>
      <div className="max-w-xl mx-auto space-y-8 pb-10">
        <div>
          <h1 className="text-4xl font-display font-bold mb-2 flex items-center gap-3">
            <Bell className="w-8 h-8 text-primary" />
            Push Notifications
          </h1>
          <p className="text-muted-foreground">
            Send push notifications to all users (broadcast) or a single user.
          </p>
        </div>

        {/* ── Mode selector ── */}
        <div className="flex gap-3">
          <button
            onClick={() => { setMode("broadcast"); setFoundUser(null); setSearchError(null); setSendSuccess(null); setSendError(null); }}
            className={`flex-1 flex items-center justify-center gap-2 py-3 rounded-2xl font-bold text-sm border-2 transition-all ${
              mode === "broadcast"
                ? "border-primary bg-primary/10 text-primary"
                : "border-border bg-card text-muted-foreground hover:border-primary/50"
            }`}
          >
            <Radio className="w-4 h-4" />
            Broadcast to All
          </button>
          <button
            onClick={() => { setMode("single"); setSendSuccess(null); setSendError(null); }}
            className={`flex-1 flex items-center justify-center gap-2 py-3 rounded-2xl font-bold text-sm border-2 transition-all ${
              mode === "single"
                ? "border-primary bg-primary/10 text-primary"
                : "border-border bg-card text-muted-foreground hover:border-primary/50"
            }`}
          >
            <Search className="w-4 h-4" />
            Send to User
          </button>
        </div>

        {/* ── User search (single mode) ── */}
        {mode === "single" && (
          <div className="bg-card border border-border rounded-3xl p-6 shadow-xl space-y-4">
            <h2 className="text-lg font-bold font-display flex items-center gap-2">
              <Search className="w-5 h-5 text-primary" />
              Step 1 — Find User
            </h2>
            <form onSubmit={handleSearch} className="flex gap-3">
              <input
                type="email"
                value={emailQuery}
                onChange={(e) => setEmailQuery(e.target.value)}
                placeholder="user@example.com"
                className="flex-1 bg-background border-2 border-border rounded-xl py-3 px-4 text-foreground focus:outline-none focus:border-primary focus:ring-4 focus:ring-primary/10 transition-all"
                required
              />
              <button
                type="submit"
                disabled={searchLoading}
                className="px-5 py-3 rounded-xl bg-primary text-primary-foreground font-bold text-sm hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed transition-opacity whitespace-nowrap"
              >
                {searchLoading ? "Searching…" : "Search"}
              </button>
            </form>
            {searchError && (
              <div className="flex items-center gap-2 text-destructive text-sm p-3 bg-destructive/10 border border-destructive/20 rounded-xl">
                <AlertCircle className="w-4 h-4 shrink-0" />
                {searchError}
              </div>
            )}
            {foundUser && (
              <div className="p-4 bg-primary/5 border border-primary/20 rounded-2xl">
                <p className="font-bold text-foreground">
                  {foundUser.firstName || foundUser.lastName
                    ? `${foundUser.firstName ?? ""} ${foundUser.lastName ?? ""}`.trim()
                    : "—"}
                </p>
                <p className="text-sm text-muted-foreground">{foundUser.email}</p>
                <p className="text-xs text-muted-foreground mt-1 font-mono opacity-60">{foundUser.id}</p>
              </div>
            )}
          </div>
        )}

        {/* ── Compose notification ── */}
        <div className="bg-card border border-border rounded-3xl p-6 shadow-xl space-y-5">
          <h2 className="text-lg font-bold font-display flex items-center gap-2">
            <Bell className="w-5 h-5 text-primary" />
            {mode === "broadcast" ? "Compose Broadcast" : "Step 2 — Compose Message"}
          </h2>

          <form onSubmit={handleSend} className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-sm font-semibold">Title</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. 🎁 New offers available!"
                maxLength={80}
                className="w-full bg-background border-2 border-border rounded-xl py-3 px-4 text-foreground focus:outline-none focus:border-primary focus:ring-4 focus:ring-primary/10 transition-all"
                required
              />
              <p className="text-xs text-muted-foreground pl-1">{title.length}/80</p>
            </div>

            <div className="space-y-1.5">
              <label className="text-sm font-semibold">Message body</label>
              <textarea
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder="e.g. Check out the latest offers and earn rewards today!"
                maxLength={charLimit}
                rows={3}
                className="w-full bg-background border-2 border-border rounded-xl py-3 px-4 text-foreground focus:outline-none focus:border-primary focus:ring-4 focus:ring-primary/10 transition-all resize-none"
                required
              />
              <p className={`text-xs pl-1 ${body.length >= charLimit ? "text-destructive" : "text-muted-foreground"}`}>
                {body.length}/{charLimit}
              </p>
            </div>

            <div className="space-y-1.5">
              <label className="text-sm font-semibold">
                Link URL <span className="font-normal text-muted-foreground">(optional — where to open on click)</span>
              </label>
              <input
                type="url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://winwi.site/offers"
                className="w-full bg-background border-2 border-border rounded-xl py-3 px-4 text-foreground focus:outline-none focus:border-primary focus:ring-4 focus:ring-primary/10 transition-all"
              />
            </div>

            {/* Preview card */}
            {(title || body) && (
              <div className="p-4 bg-background border-2 border-dashed border-border rounded-2xl space-y-1">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">Preview</p>
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
                    <Bell className="w-5 h-5 text-primary" />
                  </div>
                  <div className="min-w-0">
                    <p className="font-bold text-sm text-foreground truncate">{title || "Notification title"}</p>
                    <p className="text-xs text-muted-foreground line-clamp-2">{body || "Message body…"}</p>
                    <p className="text-xs text-muted-foreground/60 mt-0.5">winwi.site</p>
                  </div>
                </div>
              </div>
            )}

            {sendError && (
              <div className="flex items-center gap-2 text-destructive text-sm p-3 bg-destructive/10 border border-destructive/20 rounded-xl">
                <AlertCircle className="w-4 h-4 shrink-0" />
                {sendError}
              </div>
            )}
            {sendSuccess && (
              <div className="flex items-start gap-2 text-primary text-sm p-3 bg-primary/10 border border-primary/20 rounded-xl">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                {sendSuccess}
              </div>
            )}

            <button
              type="submit"
              disabled={sendLoading || !title.trim() || !body.trim() || (mode === "single" && !foundUser)}
              className="w-full py-4 rounded-xl bg-primary text-primary-foreground font-bold text-lg flex items-center justify-center gap-2 shadow-[0_0_20px_rgba(16,185,129,0.3)] hover:shadow-[0_0_30px_rgba(16,185,129,0.5)] disabled:opacity-50 disabled:cursor-not-allowed transition-shadow"
            >
              <Send className="w-5 h-5" />
              {sendLoading
                ? "Sending…"
                : mode === "broadcast"
                ? "Broadcast to All Users"
                : `Send to ${foundUser?.email ?? "User"}`}
            </button>
          </form>
        </div>
      </div>
    </AppLayout>
  );
}
