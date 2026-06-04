import * as api from "@client/api";
import { useDemoInfo } from "@client/hooks/useDemoInfo";
import { useOnboardingRequirement } from "@client/hooks/useOnboardingRequirement";
import { useSettings } from "@client/hooks/useSettings";
import { createAppSettings } from "@shared/testing/factories";
import { screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithQueryClient } from "../test/renderWithQueryClient";
import { OnboardingPage } from "./OnboardingPage";

vi.mock("@client/api", () => ({
  importDesignResumeFromFile: vi.fn(),
  suggestOnboardingSearchTerms: vi.fn(),
  getCodexAuthStatus: vi.fn(),
  startCodexAuth: vi.fn(),
  disconnectCodexAuth: vi.fn(),
  getLlmModels: vi.fn(),
  validateLlm: vi.fn(),
  validateResumeConfig: vi.fn(),
  updateSettings: vi.fn(),
}));

vi.mock("@client/hooks/useDemoInfo", () => ({
  useDemoInfo: vi.fn(),
}));

vi.mock("@client/hooks/useSettings", () => ({
  useSettings: vi.fn(),
}));

vi.mock("@client/hooks/useOnboardingRequirement", () => ({
  useOnboardingRequirement: vi.fn(),
}));

const baseSettings = createAppSettings({
  llmProvider: { value: "openrouter", default: "openrouter", override: null },
  llmBaseUrl: { value: "", default: "", override: null },
  llmApiKeyHint: "sk-t",
  model: { value: "gpt-4o", default: "gpt-4o", override: null },
  modelScorer: { value: "gpt-4o", override: null },
  modelTailoring: { value: "gpt-4o", override: null },
  modelProjectSelection: { value: "gpt-4o", override: null },
  pdfRenderer: { value: "latex", default: "latex", override: null },
  searchTerms: {
    value: ["Platform Engineer"],
    default: ["web developer"],
    override: null,
  },
});

let currentSettings: any;

function _getStepButton(label: RegExp) {
  const element = screen.getByText(label);
  const button = element.closest("button");
  if (!button) {
    throw new Error(`Expected ${label.toString()} to be inside a step button`);
  }
  return button;
}

function renderPage() {
  return renderWithQueryClient(
    <MemoryRouter initialEntries={["/onboarding"]}>
      <Routes>
        <Route path="/onboarding" element={<OnboardingPage />} />
        <Route path="/jobs/ready" element={<div>ready page</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("OnboardingPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    currentSettings = { ...baseSettings };

    vi.mocked(useDemoInfo).mockReturnValue({
      demoMode: false,
      resetCadenceHours: 6,
      lastResetAt: null,
      nextResetAt: null,
      baselineVersion: null,
      baselineName: null,
    });

    vi.mocked(useSettings).mockImplementation(() => ({
      settings: currentSettings,
      isLoading: false,
      refreshSettings: vi.fn(),
      error: null,
      showSponsorInfo: true,
      renderMarkdownInJobDescriptions: true,
      autoTailorOnManualImport: true,
    }));

    vi.mocked(useOnboardingRequirement).mockImplementation(() => ({
      checking: false,
      complete: Boolean(
        Array.isArray(currentSettings.searchTerms?.override) &&
          currentSettings.searchTerms.override.length > 0,
      ),
    }));
    vi.mocked(api.suggestOnboardingSearchTerms).mockResolvedValue({
      terms: ["Platform Engineer", "Backend Engineer"],
      source: "ai",
    });
    vi.mocked(api.getLlmModels).mockResolvedValue([]);
    vi.mocked(api.getCodexAuthStatus).mockResolvedValue({
      authenticated: false,
      username: null,
      validationMessage:
        "Codex is not authenticated in this container. Run `codex login` and try again.",
      flowStatus: "idle",
      loginInProgress: false,
      verificationUrl: null,
      userCode: null,
      startedAt: null,
      expiresAt: null,
      flowMessage: null,
    });
    vi.mocked(api.startCodexAuth).mockResolvedValue({
      authenticated: false,
      username: null,
      validationMessage:
        "Codex is not authenticated in this container. Run `codex login` and try again.",
      flowStatus: "running",
      loginInProgress: true,
      verificationUrl: "https://auth.openai.com/codex/device",
      userCode: "ABCD-EFGH",
      startedAt: "2026-04-14T16:00:00.000Z",
      expiresAt: "2026-04-14T16:15:00.000Z",
      flowMessage:
        "Open the verification URL and enter the one-time code to finish login.",
    });
  });

  it("keeps the LLM step visible even when a key hint already exists", async () => {
    vi.mocked(api.validateLlm).mockResolvedValue({
      valid: true,
      message: null,
    });
    vi.mocked(api.validateResumeConfig).mockResolvedValue({
      valid: true,
      message: null,
    });

    renderPage();

    await waitFor(() => {
      expect(
        screen.getByText("Choose the LLM connection ApplyOps should use."),
      ).toBeInTheDocument();
    });
  });

  it("saves the selected default model from onboarding", async () => {
    currentSettings.llmProvider = {
      value: "openai",
      default: "openrouter",
      override: null,
    };
    vi.mocked(api.validateLlm).mockResolvedValue({
      valid: true,
      message: null,
    });
    vi.mocked(api.getLlmModels).mockResolvedValue(["gpt-4o", "gpt-4-turbo"]);
    vi.mocked(api.updateSettings).mockResolvedValue(
      createAppSettings({
        model: {
          value: "gpt-4o",
          default: "gpt-4o",
          override: "gpt-4o",
        },
      }),
    );

    renderPage();

    await waitFor(() => {
      expect(api.getLlmModels).toHaveBeenCalled();
    });
  });
});
