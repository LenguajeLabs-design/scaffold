// Preserve structured server distinctions in both generators, including 429s
// caused by a shared network and 503s caused by service/provider budgets.
export function generationErrorMessage(error: unknown): string {
  const api = error as { data?: { error?: string; code?: string }; message?: string; status?: number } | null;
  if (typeof api?.data?.error === "string") {
    if (api.data.code === "off_topic") return api.data.error;
    return `${api.data.error} Your inputs are still here.`;
  }
  if (api?.status && api.status >= 500) return "Scaffold’s generation service is temporarily unavailable. Try again in a few minutes. Your inputs are still here.";
  if (api?.status === 429) return "Scaffold is limiting requests from this network. Wait a few minutes and try again. Your inputs are still here.";
  return "We couldn’t reach the generation service. Check your connection and try again. Your inputs are still here.";
}
