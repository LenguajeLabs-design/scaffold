const INVITED_KEY = "scaffold-survey-invited-v1";

/** Teachers are invited to the survey once per browser, then left alone. */
export function hasBeenInvited(): boolean {
  try {
    return localStorage.getItem(INVITED_KEY) !== null;
  } catch {
    // Without browser storage we can't tell, so don't risk asking repeatedly.
    return true;
  }
}

export function rememberInvitation(): void {
  try {
    localStorage.setItem(INVITED_KEY, "true");
  } catch {
    // The invitation still closes for this visit.
  }
}
