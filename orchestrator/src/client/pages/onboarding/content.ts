import type { StepId, ValidationState } from "./types";

export const EMPTY_VALIDATION_STATE: ValidationState = {
  valid: false,
  message: null,
  checked: false,
  hydrated: false,
};

export const STEP_COPY: Record<
  StepId,
  {
    eyebrow: string;
    title: string;
    description: string;
  }
> = {
  llm: {
    eyebrow: "Step 1",
    title: "Choose the LLM connection ApplyOps should use.",
    description:
      "Pick the provider, confirm the endpoint, and validate the credentials this workspace will use for scoring and tailoring.",
  },
  baseresume: {
    eyebrow: "Step 2",
    title: "Import your current resume.",
    description:
      "Choose how to bring your base resume into ApplyOps. Upload a PDF, DOCX, or Resume Studio JSON to create a local Design Resume document.",
  },
  searchterms: {
    eyebrow: "Step 3",
    title: "Choose the job titles to search for.",
    description:
      "Start from titles generated from your current resume, then edit the list so ApplyOps searches for the roles you actually want next.",
  },
};
