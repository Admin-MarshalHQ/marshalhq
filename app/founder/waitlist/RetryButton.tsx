"use client";

import { useFormStatus } from "react-dom";
import { Button } from "@/components/ui";

export default function RetryButton() {
  const { pending } = useFormStatus();
  return <Button type="submit" variant="secondary" disabled={pending}>
    {pending ? "Retrying…" : "Retry confirmation"}
  </Button>;
}
