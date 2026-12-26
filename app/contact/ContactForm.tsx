"use client";

import { useState, type FormEvent } from "react";
import { fieldInput, fieldLabel, primaryButton } from "../components/booking/styles";

type FormStatus =
  | { type: "idle"; message: "" }
  | { type: "success" | "error"; message: string };

const initialFields = {
  name: "",
  email: "",
  subject: "",
  message: "",
};

export default function ContactForm() {
  const [fields, setFields] = useState(initialFields);
  const [status, setStatus] = useState<FormStatus>({ type: "idle", message: "" });
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setStatus({ type: "idle", message: "" });

    try {
      const response = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(fields),
      });
      const result = (await response.json()) as { message?: string; error?: string };

      if (!response.ok) {
        setStatus({
          type: "error",
          message: result.error || "We could not send your message. Please try again.",
        });
        return;
      }

      setFields(initialFields);
      setStatus({
        type: "success",
        message: result.message || "Thanks! Your message has been sent.",
      });
    } catch {
      setStatus({
        type: "error",
        message: "We could not send your message. Please check your connection and try again.",
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form className="mt-5 grid gap-4" onSubmit={handleSubmit}>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block"><span className={fieldLabel}>Name</span>
          <input
            className={fieldInput}
            name="name"
            value={fields.name}
            onChange={(event) => setFields({ ...fields, name: event.target.value })}
            maxLength={100}
            autoComplete="name"
            required
          />
        </label>
        <label className="block"><span className={fieldLabel}>Email</span>
          <input
            className={fieldInput}
            name="email"
            type="email"
            value={fields.email}
            onChange={(event) => setFields({ ...fields, email: event.target.value })}
            maxLength={254}
            autoComplete="email"
            required
          />
        </label>
      </div>
      <label className="block"><span className={fieldLabel}>Subject</span>
        <input
          className={fieldInput}
          name="subject"
          value={fields.subject}
          onChange={(event) => setFields({ ...fields, subject: event.target.value })}
          maxLength={160}
          required
        />
      </label>
      <label className="block"><span className={fieldLabel}>Message</span>
        <textarea
          className={`${fieldInput} min-h-40 resize-y py-3`}
          name="message"
          value={fields.message}
          onChange={(event) => setFields({ ...fields, message: event.target.value })}
          maxLength={5_000}
          required
        />
      </label>

      {status.type !== "idle" && (
        <p
          className={`rounded-xl px-4 py-3 text-sm font-semibold ${
            status.type === "success"
              ? "bg-green-50 text-green-800"
              : "bg-red-50 text-red-800"
          }`}
          role="status"
          aria-live="polite"
        >
          {status.message}
        </p>
      )}

      <button
        className={`${primaryButton} w-full sm:w-auto sm:justify-self-start`}
        type="submit"
        disabled={submitting}
      >
        {submitting ? "Sending" : "Send message"}
      </button>
    </form>
  );
}
