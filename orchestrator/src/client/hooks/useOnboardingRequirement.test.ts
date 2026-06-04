import * as api from "@client/api";
import { useDemoInfo } from "@client/hooks/useDemoInfo";
import { useSettings } from "@client/hooks/useSettings";
import { waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderHookWithQueryClient } from "../test/renderWithQueryClient";
import { useOnboardingRequirement } from "./useOnboardingRequirement";

vi.mock("@client/api", () => ({
  validateLlm: vi.fn(),
  validateResumeConfig: vi.fn(),
}));

vi.mock("@client/hooks/useDemoInfo", () => ({
  useDemoInfo: vi.fn(),
}));

vi.mock("@client/hooks/useSettings", () => ({
  useSettings: vi.fn(),
}));

describe("useOnboardingRequirement", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    vi.mocked(useDemoInfo).mockReturnValue({
      demoMode: false,
      resetCadenceHours: 6,
      lastResetAt: null,
      nextResetAt: null,
      baselineVersion: null,
      baselineName: null,
    });

    vi.mocked(api.validateResumeConfig).mockResolvedValue({
      valid: true,
      message: null,
    });
    vi.mocked(api.validateLlm).mockResolvedValue({
      valid: true,
      message: null,
    });
  });

  it("treats saved search terms as the onboarding completion source of truth", async () => {
    const currentSettings: any = {
      llmProvider: { value: "lmstudio", default: "lmstudio", override: null },
      llmBaseUrl: {
        value: "http://localhost:1234",
        default: "",
        override: null,
      },
      searchTerms: {
        value: ["Platform Engineer"],
        default: ["web developer"],
        override: ["Platform Engineer"],
      },
    };

    vi.mocked(useSettings).mockImplementation(() => ({
      settings: currentSettings,
      isLoading: false,
      refreshSettings: vi.fn(),
      error: null,
      showSponsorInfo: true,
      renderMarkdownInJobDescriptions: true,
      autoTailorOnManualImport: true,
    }));

    const { result } = renderHookWithQueryClient(() =>
      useOnboardingRequirement(),
    );

    await waitFor(() => {
      expect(result.current.checking).toBe(false);
      expect(result.current.complete).toBe(true);
    });
  });
});
