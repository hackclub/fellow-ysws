"use client";

import { useEffect } from "react";
import { clearDraft } from "@/lib/applications/draft";

/**
 * Removes the answers kept from before sign-in. Rendered wherever they can no longer be used: the
 * portal (the application is in, or this account can't apply) and the closed apply page.
 */
export function ClearApplyDraft() {
  useEffect(clearDraft, []);
  return null;
}
