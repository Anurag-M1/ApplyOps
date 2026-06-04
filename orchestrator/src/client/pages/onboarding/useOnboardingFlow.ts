import * as api from "@client/api";
import { fileToDataUrl } from "@client/components/design-resume/utils";
import { useDemoInfo } from "@client/hooks/useDemoInfo";
import { useSettings } from "@client/hooks/useSettings";
import { isOnboardingComplete } from "@client/lib/onboarding";
import { queryKeys } from "@client/lib/queryKeys";
import {
  getLlmProviderConfig,
  normalizeLlmProvider,
} from "@client/pages/settings/utils";
import { getDefaultModelForProvider } from "@shared/settings-registry";
import type { UpdateSettingsInput } from "@shared/settings-schema.js";
import type {
  AppSettings,
  SearchTermsSuggestionResponse,
  ValidationResult,
} from "@shared/types.js";
import { normalizeSearchTerms } from "@shared/utils/search-terms";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { formatUserFacingError } from "@/client/lib/error-format";
import { showErrorToast } from "@/client/lib/error-toast";
import { EMPTY_VALIDATION_STATE, STEP_COPY } from "./content";
import type {
  OnboardingFormData,
  OnboardingStep,
  StepId,
  ValidationState,
} from "./types";

export function useOnboardingFlow() {
  const queryClient = useQueryClient();
  const { settings, isLoading: settingsLoading } = useSettings();
  const demoInfo = useDemoInfo();
  const demoMode = demoInfo?.demoMode ?? false;

  const [isSaving, setIsSaving] = useState(false);
  const [isValidatingLlm, setIsValidatingLlm] = useState(false);
  const [isValidatingBaseResume, setIsValidatingBaseResume] = useState(false);
  const [isImportingResume, setIsImportingResume] = useState(false);
  const [isGeneratingSearchTerms, setIsGeneratingSearchTerms] = useState(false);
  const [llmValidation, setLlmValidation] = useState<ValidationState>(
    EMPTY_VALIDATION_STATE,
  );
  const [baseResumeValidation, setBaseResumeValidation] =
    useState<ValidationState>(EMPTY_VALIDATION_STATE);
  const [searchTermsSaved, setSearchTermsSaved] = useState(false);
  const [hasSavedSearchTermsInSession, setHasSavedSearchTermsInSession] =
    useState(false);
  const [searchTermsSource, setSearchTermsSource] = useState<
    SearchTermsSuggestionResponse["source"] | null
  >(null);
  const [searchTermsStale, setSearchTermsStale] = useState(false);
  const [currentStep, setCurrentStep] = useState<StepId | null>(null);
  const searchTermsOverrideKeyRef = useRef<string | null>(null);
  const autoSuggestionAttemptedRef = useRef(false);

  const { control, getValues, reset, setValue, watch } =
    useForm<OnboardingFormData>({
      defaultValues: {
        llmProvider: "",
        llmBaseUrl: "",
        llmApiKey: "",
        model: "",
        pdfRenderer: "latex",
        searchTerms: [],
        searchTermDraft: "",
      },
    });

  const syncSettingsCache = useCallback(
    (nextSettings: AppSettings) => {
      queryClient.setQueryData(queryKeys.settings.current(), nextSettings);
    },
    [queryClient],
  );

  useEffect(() => {
    if (!settings) return;

    const searchTermsOverride = settings.searchTerms?.override ?? null;
    const hasExplicitSearchTermsOverride =
      Array.isArray(searchTermsOverride) && searchTermsOverride.length > 0;
    const searchTermsOverrideKey = JSON.stringify(searchTermsOverride);
    setLlmValidation(EMPTY_VALIDATION_STATE);
    setBaseResumeValidation(EMPTY_VALIDATION_STATE);
    reset({
      llmProvider: settings.llmProvider?.value || "",
      llmBaseUrl: settings.llmBaseUrl?.value || "",
      llmApiKey: "",
      model: settings.model?.override ?? "",
      pdfRenderer: "latex",
      searchTerms: settings.searchTerms?.value ?? [],
      searchTermDraft: "",
    });
    if (searchTermsOverrideKeyRef.current !== searchTermsOverrideKey) {
      searchTermsOverrideKeyRef.current = searchTermsOverrideKey;
      setSearchTermsSaved(hasExplicitSearchTermsOverride);
      setHasSavedSearchTermsInSession(hasExplicitSearchTermsOverride);
      setSearchTermsSource(null);
      setSearchTermsStale(false);
      autoSuggestionAttemptedRef.current = hasExplicitSearchTermsOverride;
    }
  }, [reset, settings]);

  const llmProvider = watch("llmProvider");
  const llmBaseUrlValue = watch("llmBaseUrl");
  const llmApiKeyValue = watch("llmApiKey");
  const modelDraftValue = watch("model");
  const selectedProvider = normalizeLlmProvider(
    llmProvider || settings?.llmProvider?.value || "openrouter",
  );
  const providerConfig = getLlmProviderConfig(selectedProvider);
  const {
    normalizedProvider,
    showApiKey,
    showBaseUrl,
    requiresApiKey: requiresLlmKey,
  } = providerConfig;

  const llmKeyHint = settings?.llmApiKeyHint ?? null;
  const hasLlmKey = Boolean(llmKeyHint);
  const llmValidated = llmValidation.valid;
  const searchTermsOverride = settings?.searchTerms?.override ?? null;
  const hasExplicitSearchTermsOverride = Boolean(
    Array.isArray(searchTermsOverride) && searchTermsOverride.length > 0,
  );
  const searchTermsComplete = searchTermsSaved && !searchTermsStale;

  const toValidationState = useCallback(
    (
      result: ValidationResult,
      options?: {
        markChecked?: boolean;
      },
    ): ValidationState => ({
      ...result,
      checked: options?.markChecked ?? true,
      hydrated: true,
    }),
    [],
  );

  const validateLlm = useCallback(
    async (options?: { markChecked?: boolean }) => {
      const values = getValues();

      setIsValidatingLlm(true);
      try {
        const result = await api.validateLlm({
          provider: selectedProvider,
          baseUrl: showBaseUrl
            ? values.llmBaseUrl.trim() || undefined
            : undefined,
          apiKey: requiresLlmKey
            ? values.llmApiKey.trim() || undefined
            : undefined,
        });
        setLlmValidation(toValidationState(result, options));
        return result;
      } catch (error) {
        const result = {
          valid: false,
          message: formatUserFacingError(error, "LLM validation failed"),
        };
        setLlmValidation(toValidationState(result, options));
        return result;
      } finally {
        setIsValidatingLlm(false);
      }
    },
    [
      getValues,
      requiresLlmKey,
      selectedProvider,
      showBaseUrl,
      toValidationState,
    ],
  );

  const validateBaseResume = useCallback(
    async (options?: { markChecked?: boolean }) => {
      setIsValidatingBaseResume(true);
      try {
        const result = await api.validateResumeConfig();
        setBaseResumeValidation(toValidationState(result, options));
        return result;
      } catch (error) {
        const result = {
          valid: false,
          message:
            error instanceof Error
              ? error.message
              : "Base resume validation failed",
        };
        setBaseResumeValidation(toValidationState(result, options));
        return result;
      } finally {
        setIsValidatingBaseResume(false);
      }
    },
    [toValidationState],
  );

  useEffect(() => {
    if (!showBaseUrl) {
      setValue("llmBaseUrl", "");
    }
  }, [setValue, showBaseUrl]);

  useEffect(() => {
    if (!selectedProvider) return;
    setLlmValidation(EMPTY_VALIDATION_STATE);
  }, [selectedProvider]);

  const runAllValidations = useCallback(async () => {
    if (!settings || demoMode) return;

    const validations: Promise<ValidationResult>[] = [
      validateLlm({ markChecked: false }),
      validateBaseResume({ markChecked: false }),
    ];
    await Promise.allSettled(validations);
  }, [demoMode, settings, validateBaseResume, validateLlm]);

  useEffect(() => {
    if (demoMode || !settings || settingsLoading) return;

    const needsValidation =
      !llmValidation.hydrated || !baseResumeValidation.hydrated;
    if (!needsValidation) return;

    void runAllValidations();
  }, [
    baseResumeValidation.hydrated,
    demoMode,
    llmValidation.hydrated,
    runAllValidations,
    settings,
    settingsLoading,
  ]);

  const steps = useMemo<OnboardingStep[]>(
    () => [
      {
        id: "llm",
        label: "LLM",
        subtitle: "Provider, credentials, and endpoint",
        complete: llmValidated,
        disabled: false,
      },
      {
        id: "baseresume",
        label: "Resume",
        subtitle: "Upload your resume file",
        complete: baseResumeValidation.valid,
        disabled: false,
      },
      {
        id: "searchterms",
        label: "Search terms",
        subtitle: "Titles to search for",
        complete: searchTermsComplete,
        disabled: false,
      },
    ],
    [baseResumeValidation.valid, llmValidated, searchTermsComplete],
  );

  useEffect(() => {
    if (!steps.length) return;

    setCurrentStep((existing) => {
      if (!existing) return steps[0].id;
      const existingStep = steps.find((step) => step.id === existing);
      if (!existingStep) return steps[0].id;
      return existing;
    });
  }, [steps]);

  const progressValue =
    steps.length > 0
      ? Math.round(
          (steps.filter((step) => step.complete).length / steps.length) * 100,
        )
      : 0;

  const complete = isOnboardingComplete({
    demoMode,
    settings,
    llmValid: llmValidated,
    baseResumeValid: baseResumeValidation.valid,
    searchTermsValid: searchTermsComplete,
  });

  const handleSaveLlm = useCallback(async () => {
    const values = getValues();
    const apiKeyValue = values.llmApiKey.trim();
    const baseUrlValue = values.llmBaseUrl.trim();
    const modelValue = values.model.trim();

    if (requiresLlmKey && !apiKeyValue && !hasLlmKey) {
      toast.info("Add your LLM API key to continue");
      return null;
    }

    const validation = await validateLlm();

    if (!validation.valid) {
      toast.error(validation.message || "LLM validation failed");
      return null;
    }

    const update: Partial<UpdateSettingsInput> = {
      llmProvider: normalizedProvider,
      llmBaseUrl: showBaseUrl ? baseUrlValue || null : null,
      model: modelValue || null,
      modelScorer: null,
      modelTailoring: null,
      modelProjectSelection: null,
    };

    if (showApiKey && apiKeyValue) {
      update.llmApiKey = apiKeyValue;
    }

    try {
      setIsSaving(true);
      const nextSettings = await api.updateSettings(update);
      syncSettingsCache(nextSettings);
      setValue("llmApiKey", "");
      const defaultModel = getDefaultModelForProvider(normalizedProvider);
      toast.success("LLM provider connected", {
        description: modelValue
          ? `Default model: ${modelValue}.`
          : normalizedProvider === "openai" ||
              normalizedProvider === "glm" ||
              normalizedProvider === "gemini" ||
              normalizedProvider === "gemini_cli"
            ? `Default for ${providerConfig.label}: ${defaultModel}.`
            : "You can fine-tune models later in Settings.",
      });
      return nextSettings;
    } catch (error) {
      showErrorToast(error, "Failed to save LLM settings");
      return null;
    } finally {
      setIsSaving(false);
    }
  }, [
    getValues,
    hasLlmKey,
    normalizedProvider,
    providerConfig.label,
    requiresLlmKey,
    setValue,
    showApiKey,
    showBaseUrl,
    syncSettingsCache,
    validateLlm,
  ]);

  const markSearchTermsStale = useCallback(() => {
    const currentTerms = getValues().searchTerms;
    if (currentTerms.length === 0 && !hasSavedSearchTermsInSession) return;
    setSearchTermsSaved(false);
    setSearchTermsStale(true);
    setSearchTermsSource(null);
  }, [getValues, hasSavedSearchTermsInSession]);

  const handleGenerateSearchTerms = useCallback(
    async (options?: { showToast?: boolean }) => {
      try {
        setIsGeneratingSearchTerms(true);
        const result = await api.suggestOnboardingSearchTerms();
        setValue("searchTerms", result.terms, { shouldDirty: true });
        setValue("searchTermDraft", "");
        setSearchTermsSaved(false);
        setSearchTermsSource(result.source);
        setSearchTermsStale(false);

        if (options?.showToast) {
          toast.success("Search terms refreshed", {
            description:
              result.source === "ai"
                ? "Job titles were generated from your current resume."
                : "Job titles were refreshed from a simpler resume-based fallback.",
          });
        }

        return result;
      } catch (error) {
        toast.error(
          error instanceof Error
            ? error.message
            : "Failed to suggest search terms",
        );
        return null;
      } finally {
        setIsGeneratingSearchTerms(false);
      }
    },
    [setValue],
  );

  useEffect(() => {
    if (currentStep !== "searchterms") return;
    if (hasExplicitSearchTermsOverride) return;
    if (!baseResumeValidation.valid) return;
    if (autoSuggestionAttemptedRef.current) return;

    autoSuggestionAttemptedRef.current = true;
    void handleGenerateSearchTerms();
  }, [
    baseResumeValidation.valid,
    currentStep,
    handleGenerateSearchTerms,
    hasExplicitSearchTermsOverride,
  ]);

  const handleSaveBaseResume = useCallback(async () => {
    try {
      const validation = await validateBaseResume();
      if (!validation.valid) {
        toast.error(validation.message || "Base resume validation failed");
        return null;
      }

      toast.success("Resume source is ready");
      return settings ?? null;
    } catch (error) {
      showErrorToast(error, "Failed to validate resume");
      return null;
    }
  }, [settings, validateBaseResume]);

  const handleImportResumeFile = useCallback(
    async (file: File) => {
      try {
        setIsImportingResume(true);
        const dataUrl = await fileToDataUrl(file);
        const match = /^data:([^;]+);base64,(.+)$/s.exec(dataUrl.trim());

        if (!match) {
          throw new Error("Resume file could not be encoded for upload.");
        }

        const document = await api.importDesignResumeFromFile({
          fileName: file.name,
          mediaType: file.type || match[1],
          dataBase64: match[2],
        });

        queryClient.setQueryData(queryKeys.designResume.current(), document);
        queryClient.setQueryData(queryKeys.designResume.status(), {
          exists: true,
          documentId: document.id,
          updatedAt: document.updatedAt,
        });

        if (settings?.pdfRenderer?.value !== "latex") {
          const nextSettings = await api.updateSettings({
            pdfRenderer: "latex",
          });
          syncSettingsCache(nextSettings);
          setValue("pdfRenderer", "latex");
        }

        const validation = await validateBaseResume();
        if (!validation.valid) {
          throw new Error(validation.message || "Resume validation failed.");
        }

        toast.success("Resume uploaded", {
          description:
            settings?.pdfRenderer?.value === "latex"
              ? "Your local Resume Studio document is ready."
              : "Your local Resume Studio document is ready and PDF rendering was switched to LaTeX.",
        });
        markSearchTermsStale();
      } catch (error) {
        toast.error(
          error instanceof Error
            ? error.message
            : "Failed to import resume file",
        );
      } finally {
        setIsImportingResume(false);
      }
    },
    [
      queryClient,
      markSearchTermsStale,
      settings?.pdfRenderer?.value,
      setValue,
      syncSettingsCache,
      validateBaseResume,
    ],
  );

  const handleSaveSearchTerms = useCallback(async () => {
    const nextTerms = normalizeSearchTerms(getValues().searchTerms);

    if (nextTerms.length === 0) {
      toast.info("Add at least one job title to continue");
      return null;
    }

    try {
      setIsSaving(true);
      const nextSettings = await api.updateSettings({
        searchTerms: nextTerms,
      });
      syncSettingsCache(nextSettings);
      setValue("searchTerms", nextTerms);
      setValue("searchTermDraft", "");
      setSearchTermsSaved(true);
      setHasSavedSearchTermsInSession(true);
      setSearchTermsStale(false);
      toast.success("Search terms saved");
      return nextSettings;
    } catch (error) {
      showErrorToast(error, "Failed to save search terms");
      return null;
    } finally {
      setIsSaving(false);
    }
  }, [getValues, setValue, syncSettingsCache]);

  const hasPendingLlmChanges = useMemo(() => {
    if (!settings) return true;

    const normalizedProviderDraft = normalizeLlmProvider(
      llmProvider || settings.llmProvider?.value || "openrouter",
    );
    const normalizedSavedProvider = normalizeLlmProvider(
      settings.llmProvider?.value || "openrouter",
    );
    const draftBaseUrl = llmBaseUrlValue.trim();
    const savedBaseUrl = settings.llmBaseUrl?.value?.trim() ?? "";
    const draftModel = modelDraftValue.trim();
    const savedModelOverride = settings.model?.override?.trim() ?? "";

    return (
      normalizedProviderDraft !== normalizedSavedProvider ||
      draftBaseUrl !== savedBaseUrl ||
      draftModel !== savedModelOverride ||
      llmApiKeyValue.trim().length > 0
    );
  }, [llmApiKeyValue, llmBaseUrlValue, llmProvider, modelDraftValue, settings]);

  const handlePrimaryAction = useCallback(async () => {
    if (!currentStep) return null;
    if (currentStep === "llm") {
      if (llmValidated && !hasPendingLlmChanges) {
        return settings ?? null;
      }
      return await handleSaveLlm();
    }
    if (currentStep === "baseresume") {
      return await handleSaveBaseResume();
    }
    if (currentStep === "searchterms") {
      return await handleSaveSearchTerms();
    }
    return null;
  }, [
    currentStep,
    handleSaveBaseResume,
    handleSaveLlm,
    handleSaveSearchTerms,
    hasPendingLlmChanges,
    llmValidated,
    settings,
  ]);

  const stepIndex = currentStep
    ? steps.findIndex((step) => step.id === currentStep)
    : 0;
  const canGoBack = stepIndex > 0;
  const isBusy =
    isSaving ||
    settingsLoading ||
    isImportingResume ||
    isGeneratingSearchTerms ||
    isValidatingLlm ||
    isValidatingBaseResume;

  const currentCopy = currentStep ? STEP_COPY[currentStep] : STEP_COPY.llm;

  const primaryLabel =
    currentStep === "llm"
      ? llmValidated
        ? hasPendingLlmChanges
          ? "Revalidate connection"
          : "Continue"
        : "Save connection"
      : currentStep === "baseresume"
        ? baseResumeValidation.valid
          ? "Recheck resume"
          : "Check resume"
        : currentStep === "searchterms"
          ? hasSavedSearchTermsInSession
            ? "Update search terms"
            : "Save search terms"
          : "Continue";

  return {
    baseResumeValidation,
    canGoBack,
    complete,
    control,
    currentCopy,
    currentStep,
    demoMode,
    handleImportResumeFile,
    isBusy,
    isGeneratingSearchTerms,
    isImportingResume,
    hasSavedSearchTermsInSession,
    llmKeyHint,
    llmValidated,
    llmValidation,
    primaryLabel,
    progressValue,
    searchTermsComplete,
    searchTermsSource,
    searchTermsStale,
    selectedProvider,
    settings,
    settingsLoading,
    steps,
    watch,
    setCurrentStep,
    setValue,
    handleRegenerateSearchTerms: async () => {
      await handleGenerateSearchTerms({ showToast: true });
    },
    handleBack: () => {
      if (!canGoBack) return;
      setCurrentStep(steps[stepIndex - 1]?.id ?? currentStep);
    },
    handlePrimaryAction,
  };
}
