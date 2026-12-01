import type { components } from "@happengo/api-client";

const phaseLabels = {
  before: "comments.before",
  during: "comments.during",
  after: "comments.after",
} as const;

export function commentPhaseLabel(phase: components["schemas"]["CommentPhase"]) {
  return phaseLabels[phase];
}

export function commentBody(value: string) {
  const body = value.trim();
  return body.length > 0 && body.length <= 1000 ? body : null;
}
