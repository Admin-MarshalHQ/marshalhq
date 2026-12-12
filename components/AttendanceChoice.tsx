"use client";

import { useState } from "react";
import { attendanceLabels } from "@/lib/attendance";

// A server action can advance the date while the same people remain on screen.
// Only a choice made for this person and call may satisfy the required field.
export function AttendanceChoice({ applicationId, callDate, resolving }: {
  applicationId: string;
  callDate?: string;
  resolving: boolean;
}) {
  const [choice, setChoice] = useState<{ date?: string; id: string; value: string }>();
  const value = choice?.id === applicationId && choice.date === callDate ? choice.value : "";

  return (
    <select className="mt-1 block w-full rounded border p-2" name={applicationId} required
      value={value} onChange={event => setChoice({ date: callDate, id: applicationId, value: event.target.value })}>
      <option value="" disabled>Select the outcome</option>
      {Object.entries(attendanceLabels).map(([key, label]) => (
        <option key={key} value={key}>
          {key === "WORKED_FLAGGED" && !resolving ? "Worked — concern for review" : label}
        </option>
      ))}
    </select>
  );
}
