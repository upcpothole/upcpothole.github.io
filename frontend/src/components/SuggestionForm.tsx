import { useState } from "react";
import { submitSuggestion } from "../lib/api";
import type { SuggestedStatus } from "../types";

const ACTIONS: { status: SuggestedStatus; label: string; className: string }[] = [
  {
    status: "confirmed",
    label: "Sigue ahí",
    className: "bg-red-50 text-red-700 ring-red-200 hover:bg-red-100",
  },
  {
    status: "repaired",
    label: "Ya está reparado",
    className: "bg-emerald-50 text-emerald-700 ring-emerald-200 hover:bg-emerald-100",
  },
  {
    status: "not_a_pothole",
    label: "No es un bache",
    className: "bg-slate-100 text-slate-700 ring-slate-200 hover:bg-slate-200",
  },
];

export function SuggestionForm({ eventUuid }: { eventUuid: string }) {
  const [note, setNote] = useState("");
  const [website, setWebsite] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [message, setMessage] = useState("");

  async function handleClick(status: SuggestedStatus) {
    setState("sending");
    setMessage("");
    try {
      const result = await submitSuggestion(eventUuid, {
        suggested_status: status,
        note: note.trim() || undefined,
        website: website || undefined,
      });
      setState("sent");
      setMessage(
        result.status === "already_suggested"
          ? "Ya recibimos una sugerencia tuya para este bache hoy."
          : "Gracias. Tu sugerencia quedó pendiente de revisión del administrador.",
      );
    } catch (error) {
      setState("error");
      setMessage(error instanceof Error ? error.message : "No se pudo enviar la sugerencia");
    }
  }

  const disabled = state === "sending" || state === "sent";

  return (
    <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
      <p className="text-xs font-semibold text-slate-700">¿El estado sigue siendo correcto?</p>
      <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
        Tu sugerencia no cambia el estado oficial: el administrador la revisa.
      </p>

      <label className="mt-2 block">
        <span className="sr-only">Nota opcional</span>
        <textarea
          className="input min-h-[56px] resize-y text-xs"
          maxLength={500}
          placeholder="Nota opcional (por ejemplo: lo taparon ayer)"
          value={note}
          onChange={(event) => setNote(event.target.value)}
          disabled={disabled}
        />
      </label>

      {/* Honeypot: invisible para personas, tentador para bots. */}
      <div className="hidden" aria-hidden="true">
        <label>
          Website
          <input
            tabIndex={-1}
            autoComplete="off"
            value={website}
            onChange={(event) => setWebsite(event.target.value)}
          />
        </label>
      </div>

      <div className="mt-2 grid gap-1.5">
        {ACTIONS.map((action) => (
          <button
            key={action.status}
            type="button"
            className={`rounded-lg px-2.5 py-1.5 text-left text-xs font-semibold ring-1 ring-inset transition disabled:cursor-not-allowed disabled:opacity-50 ${action.className}`}
            onClick={() => handleClick(action.status)}
            disabled={disabled}
          >
            {action.label}
          </button>
        ))}
      </div>

      {message ? (
        <p
          className={`mt-2 text-[11px] leading-relaxed ${
            state === "error" ? "text-red-600" : "text-emerald-700"
          }`}
        >
          {message}
        </p>
      ) : null}
    </div>
  );
}
