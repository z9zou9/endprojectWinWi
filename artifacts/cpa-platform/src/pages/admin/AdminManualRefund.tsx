import { AppLayout } from "@/components/layout/AppLayout";
import { useAdminManualRefund } from "@workspace/api-client-react";
import {
  RotateCcw, Search, MinusCircle, PlusCircle, CheckCircle2, AlertCircle, Loader2,
} from "lucide-react";
import { useState } from "react";

type Mode = "remove" | "add";

export default function AdminManualRefund() {
  const [lookup, setLookup]     = useState("");
  const [mode, setMode]         = useState<Mode>("remove");
  const [amount, setAmount]     = useState("");
  const [note, setNote]         = useState("");
  const [success, setSuccess]   = useState<{
    email: string | null;
    mode: Mode;
    amountUsd: number;
    newBalance: number;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const mutation = useAdminManualRefund();

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSuccess(null);
    setErrorMsg(null);

    const amt = parseFloat(amount);
    if (!lookup.trim()) {
      setErrorMsg("Please enter an email or wallet address.");
      return;
    }
    if (!Number.isFinite(amt) || amt <= 0) {
      setErrorMsg("Please enter a positive amount.");
      return;
    }

    try {
      const res = await mutation.mutateAsync({
        data: {
          lookup: lookup.trim(),
          mode,
          amountUsd: amt,
          note: note.trim() || null,
        },
      });
      setSuccess({
        email: res.user?.email ?? null,
        mode: res.mode as Mode,
        amountUsd: res.amountUsd,
        newBalance: res.newBalance,
      });
      setAmount("");
      setNote("");
    } catch (err: any) {
      const msg =
        err?.response?.data?.error ??
        err?.message ??
        "Adjustment failed. Please try again.";
      setErrorMsg(String(msg));
    }
  };

  const isRemove = mode === "remove";

  return (
    <AppLayout>
      <div className="max-w-3xl mx-auto px-3 sm:px-6 py-6 space-y-6">
        {/* Header */}
        <div className="flex items-center gap-3">
          <div className="size-11 rounded-xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center">
            <RotateCcw className="size-5 text-indigo-400" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Manual Refund / Credit Adjustment</h1>
            <p className="text-sm text-muted-foreground">
              Find a user by email or wallet address and remove (or add) credits manually.
              Use this to fix over-credited postbacks.
            </p>
          </div>
        </div>

        {/* Form Card */}
        <form
          onSubmit={submit}
          className="rounded-2xl border border-border bg-card/60 backdrop-blur p-5 sm:p-7 space-y-5"
        >
          {/* Lookup */}
          <div>
            <label className="block text-sm font-medium mb-2">
              Email or Wallet Address
            </label>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
              <input
                value={lookup}
                onChange={(e) => setLookup(e.target.value)}
                placeholder="user@example.com  or  0xabc... / TRX wallet"
                className="w-full h-11 pl-10 pr-3 rounded-lg bg-secondary/40 border border-border focus:border-indigo-500/60 focus:ring-2 focus:ring-indigo-500/20 outline-none text-sm"
                data-testid="input-lookup"
              />
            </div>
            <p className="text-xs text-muted-foreground mt-1.5">
              Wallet match looks at addresses from the user's withdrawal requests.
            </p>
          </div>

          {/* Mode Toggle */}
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setMode("remove")}
              className={`h-12 rounded-lg border text-sm font-semibold flex items-center justify-center gap-2 transition ${
                isRemove
                  ? "bg-rose-500/15 border-rose-500/50 text-rose-400"
                  : "bg-secondary/30 border-border text-muted-foreground hover:text-foreground"
              }`}
              data-testid="button-mode-remove"
            >
              <MinusCircle className="size-4" />
              Remove Credits
            </button>
            <button
              type="button"
              onClick={() => setMode("add")}
              className={`h-12 rounded-lg border text-sm font-semibold flex items-center justify-center gap-2 transition ${
                !isRemove
                  ? "bg-emerald-500/15 border-emerald-500/50 text-emerald-400"
                  : "bg-secondary/30 border-border text-muted-foreground hover:text-foreground"
              }`}
              data-testid="button-mode-add"
            >
              <PlusCircle className="size-4" />
              Add Credits
            </button>
          </div>

          {/* Amount */}
          <div>
            <label className="block text-sm font-medium mb-2">Amount (USD)</label>
            <input
              type="number"
              inputMode="decimal"
              step="0.0001"
              min="0"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="e.g. 356.36"
              className="w-full h-11 px-3 rounded-lg bg-secondary/40 border border-border focus:border-indigo-500/60 focus:ring-2 focus:ring-indigo-500/20 outline-none text-sm font-mono"
              data-testid="input-amount"
            />
            <p className="text-xs text-muted-foreground mt-1.5">
              Enter a positive number. The mode above decides whether it's added or removed.
            </p>
          </div>

          {/* Note */}
          <div>
            <label className="block text-sm font-medium mb-2">
              Note / Reason <span className="text-muted-foreground font-normal">(optional)</span>
            </label>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={3}
              placeholder="e.g. Over-credit from Ovnix postback bug"
              className="w-full px-3 py-2.5 rounded-lg bg-secondary/40 border border-border focus:border-indigo-500/60 focus:ring-2 focus:ring-indigo-500/20 outline-none text-sm resize-none"
              data-testid="input-note"
            />
          </div>

          {/* Submit */}
          <button
            type="submit"
            disabled={mutation.isPending}
            className={`w-full h-12 rounded-lg font-semibold text-sm flex items-center justify-center gap-2 transition disabled:opacity-50 disabled:cursor-not-allowed ${
              isRemove
                ? "bg-rose-500 hover:bg-rose-600 text-white"
                : "bg-emerald-500 hover:bg-emerald-600 text-white"
            }`}
            data-testid="button-submit"
          >
            {mutation.isPending ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                Applying…
              </>
            ) : (
              <>
                {isRemove ? <MinusCircle className="size-4" /> : <PlusCircle className="size-4" />}
                {isRemove ? "Remove Credits" : "Add Credits"}
              </>
            )}
          </button>

          {/* Error */}
          {errorMsg && (
            <div className="flex items-start gap-2 rounded-lg border border-rose-500/40 bg-rose-500/10 text-rose-300 px-3 py-2.5 text-sm">
              <AlertCircle className="size-4 mt-0.5 shrink-0" />
              <span data-testid="text-error">{errorMsg}</span>
            </div>
          )}

          {/* Success */}
          {success && (
            <div
              className="flex items-start gap-3 rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-emerald-200 px-3 py-3 text-sm"
              data-testid="card-success"
            >
              <CheckCircle2 className="size-5 mt-0.5 shrink-0 text-emerald-400" />
              <div className="space-y-0.5">
                <div className="font-semibold">
                  {success.mode === "add" ? "Added" : "Removed"} ${success.amountUsd.toFixed(2)}{" "}
                  {success.mode === "add" ? "to" : "from"}{" "}
                  <span className="font-mono">{success.email ?? "user"}</span>
                </div>
                <div className="text-emerald-300/80 text-xs">
                  New balance: <span className="font-mono">${success.newBalance.toFixed(2)}</span>
                </div>
              </div>
            </div>
          )}
        </form>
      </div>
    </AppLayout>
  );
}
