import * as api from "@client/api";
import { PageHeader } from "@client/components/layout";
import {
  type SectionWorkspaceBadge,
  SectionWorkspaceNav,
  SectionWorkspacePanel,
  sectionWorkspaceItemMatchesSearch,
} from "@client/components/section-workspace/SectionWorkspace";
import { useUpdateSettingsMutation } from "@client/hooks/queries/useSettingsMutation";

import { useTracerReadiness } from "@client/hooks/useTracerReadiness";

import { BackupSettingsSection } from "@client/pages/settings/components/BackupSettingsSection";
import { ChatSettingsSection } from "@client/pages/settings/components/ChatSettingsSection";
import { DangerZoneSection } from "@client/pages/settings/components/DangerZoneSection";
import { DisplaySettingsSection } from "@client/pages/settings/components/DisplaySettingsSection";
import { EnvironmentSettingsSection } from "@client/pages/settings/components/EnvironmentSettingsSection";
import { ModelSettingsSection } from "@client/pages/settings/components/ModelSettingsSection";
import { PromptTemplatesSection } from "@client/pages/settings/components/PromptTemplatesSection";

import { ScoringSettingsSection } from "@client/pages/settings/components/ScoringSettingsSection";
import { TracerLinksSettingsSection } from "@client/pages/settings/components/TracerLinksSettingsSection";
import { WebhooksSection } from "@client/pages/settings/components/WebhooksSection";
import {
  type LlmProviderId,
  normalizeLlmProvider,
  resumeProjectsEqual,
} from "@client/pages/settings/utils";
import { zodResolver } from "@hookform/resolvers/zod";
import { normalizeStringArray } from "@shared/normalize-string-array.js";
import {
  type UpdateSettingsInput,
  updateSettingsSchema,
} from "@shared/settings-schema.js";
import type {
  AppSettings,
  JobStatus,
  ResumeProjectCatalogItem,
  ResumeProjectsSettings,
} from "@shared/types.js";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Settings } from "lucide-react";
import type React from "react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { FormProvider, type Resolver, useForm } from "react-hook-form";
import { useLocation } from "react-router-dom";
import { toast } from "sonner";
import { useQueryErrorToast } from "@/client/hooks/useQueryErrorToast";
import { showErrorToast } from "@/client/lib/error-toast";
import { queryKeys } from "@/client/lib/queryKeys";
import { Button } from "@/components/ui/button";

const DEFAULT_FORM_VALUES: UpdateSettingsInput = {
  model: "",
  modelScorer: "",
  modelTailoring: "",
  modelProjectSelection: "",
  llmProvider: null,
  llmBaseUrl: "",
  llmApiKey: "",
  llmPurposeOverrides: {},
  llmPurposeApiKeys: {},
  pipelineWebhookUrl: "",
  jobCompleteWebhookUrl: "",
  resumeProjects: null,
  pdfRenderer: "typst",
  typstTheme: "classic",
  showSponsorInfo: null,
  renderMarkdownInJobDescriptions: null,
  autoTailorOnManualImport: null,
  chatStyleTone: "",
  chatStyleFormality: "",
  chatStyleConstraints: "",
  chatStyleDoNotUse: "",
  ghostwriterStopSlopEnabled: null,
  chatStyleSummaryMaxWords: null,
  chatStyleMaxKeywordsPerSkill: null,
  chatStyleLanguageMode: null,
  chatStyleManualLanguage: null,

  ukvisajobsEmail: "",
  ukvisajobsPassword: "",
  adzunaAppId: "",
  adzunaAppKey: "",
  webhookSecret: "",
  backupEnabled: null,
  backupHour: null,
  backupMaxCount: null,
  penalizeMissingSalary: null,
  missingSalaryPenalty: null,
  autoSkipScoreThreshold: null,
  blockedCompanyKeywords: [],
  scoringInstructions: "",
  ghostwriterSystemPromptTemplate: "",
  tailoringPromptTemplate: "",
  scoringPromptTemplate: "",
};

type LlmProviderValue = LlmProviderId | null;

type SettingsSectionId =
  | "model"
  | "chat"
  | "prompt-templates"
  | "scoring"
  | "webhooks"
  | "tracer-links"
  | "environment"
  | "display"
  | "backup"
  | "danger-zone";

type SettingsGroupId =
  | "ai"
  | "scoring"
  | "integrations"
  | "workspaces"
  | "display"
  | "backups"
  | "danger";

type SettingsSectionDescriptor = {
  id: SettingsSectionId;
  label: string;
  description: string;
  searchTerms: string[];
};

type SettingsNavGroup = {
  id: SettingsGroupId;
  items: SettingsSectionDescriptor[];
  label: string;
};

const SETTINGS_NAV_GROUPS: SettingsNavGroup[] = [
  {
    id: "ai",
    label: "AI",
    items: [
      {
        id: "model",
        label: "Models",
        description: "Provider, API credentials, and task-specific overrides.",
        searchTerms: [
          "llm",
          "provider",
          "openai",
          "glm",
          "gemini",
          "gemini_cli",
          "ollama",
          "codex",
        ],
      },
      {
        id: "chat",
        label: "Writing Style",
        description: "Tone, language, presets, and writing constraints.",
        searchTerms: ["ghostwriter", "language", "tone", "formality"],
      },
      {
        id: "prompt-templates",
        label: "Prompt Templates",
        description:
          "Base AI instructions for Ghostwriter, tailoring, and scoring.",
        searchTerms: ["prompt", "templates", "system prompt", "instructions"],
      },
    ],
  },
  {
    id: "scoring",
    label: "Scoring",
    items: [
      {
        id: "scoring",
        label: "Rules & Filters",
        description:
          "Salary penalties, thresholds, keywords, and scorer hints.",
        searchTerms: ["threshold", "salary", "keywords", "instructions"],
      },
    ],
  },
  {
    id: "integrations",
    label: "Integrations",
    items: [
      {
        id: "webhooks",
        label: "Webhooks",
        description: "Pipeline and job completion event destinations.",
        searchTerms: ["hooks", "notifications", "pipeline", "applied"],
      },
      {
        id: "tracer-links",
        label: "Tracer Links",
        description: "Public URL readiness and verification state.",
        searchTerms: ["public url", "verify", "readiness", "health"],
      },
    ],
  },
  {
    id: "workspaces",
    label: "Workspaces & Security",
    items: [
      {
        id: "environment",
        label: "Workspace Access",
        description: "Service credentials and authentication protection.",
        searchTerms: ["security", "auth", "adzuna", "ukvisajobs"],
      },
    ],
  },
  {
    id: "display",
    label: "Display",
    items: [
      {
        id: "display",
        label: "Display Preferences",
        description: "Sponsor badges and markdown rendering behavior.",
        searchTerms: ["markdown", "sponsor", "rendering", "appearance"],
      },
    ],
  },
  {
    id: "backups",
    label: "Backups",
    items: [
      {
        id: "backup",
        label: "Backups",
        description: "Automatic schedules, retention, and manual snapshots.",
        searchTerms: ["recovery", "database", "restore", "schedule"],
      },
    ],
  },
  {
    id: "danger",
    label: "Danger Zone",
    items: [
      {
        id: "danger-zone",
        label: "Danger Zone",
        description: "Delete jobs, runs, or the full local database.",
        searchTerms: ["delete", "clear", "cleanup", "destructive"],
      },
    ],
  },
];

const SECTION_FIELD_MAP: Record<
  SettingsSectionId,
  Array<keyof UpdateSettingsInput>
> = {
  model: [
    "llmProvider",
    "llmBaseUrl",
    "llmApiKey",
    "llmPurposeOverrides",
    "llmPurposeApiKeys",
    "model",
    "modelScorer",
    "modelTailoring",
    "modelProjectSelection",
  ],
  chat: [
    "chatStyleTone",
    "chatStyleFormality",
    "chatStyleConstraints",
    "chatStyleDoNotUse",
    "ghostwriterStopSlopEnabled",
    "chatStyleLanguageMode",
    "chatStyleManualLanguage",
  ],
  "prompt-templates": [
    "ghostwriterSystemPromptTemplate",
    "tailoringPromptTemplate",
    "scoringPromptTemplate",
  ],
  scoring: [
    "penalizeMissingSalary",
    "missingSalaryPenalty",
    "autoSkipScoreThreshold",
    "blockedCompanyKeywords",
    "scoringInstructions",
  ],
  webhooks: ["pipelineWebhookUrl", "jobCompleteWebhookUrl", "webhookSecret"],
  "tracer-links": [],
  environment: [
    "ukvisajobsEmail",
    "ukvisajobsPassword",
    "adzunaAppId",
    "adzunaAppKey",
  ],
  display: [
    "showSponsorInfo",
    "renderMarkdownInJobDescriptions",
    "autoTailorOnManualImport",
  ],
  backup: ["backupEnabled", "backupHour", "backupMaxCount"],
  "danger-zone": [],
};

function matchesSettingsSearch(
  searchTerm: string,
  item: SettingsSectionDescriptor,
): boolean {
  return sectionWorkspaceItemMatchesSearch(searchTerm, item);
}

const normalizeLlmProviderValue = (
  value: string | null | undefined,
): LlmProviderValue => (value ? normalizeLlmProvider(value) : null);

const LEGACY_MODEL_KEYS = {
  scoring: "modelScorer",
  tailoring: "modelTailoring",
  projectSelection: "modelProjectSelection",
} as const;

const mapPurposeOverridesToForm = (data: AppSettings) => {
  const overrides = { ...(data.llmPurposeOverrides.override ?? {}) };
  for (const [purpose, modelKey] of Object.entries(LEGACY_MODEL_KEYS)) {
    const typedPurpose = purpose as keyof typeof LEGACY_MODEL_KEYS;
    const legacyModel = data[modelKey].override;
    if (legacyModel && !overrides[typedPurpose]?.model) {
      overrides[typedPurpose] = {
        ...overrides[typedPurpose],
        model: legacyModel,
      };
    }
  }
  return overrides;
};

const NULL_SETTINGS_PAYLOAD: UpdateSettingsInput = {
  model: null,
  modelScorer: null,
  modelTailoring: null,
  modelProjectSelection: null,
  llmProvider: null,
  llmBaseUrl: null,
  llmApiKey: null,
  llmPurposeOverrides: null,
  llmPurposeApiKeys: null,
  pipelineWebhookUrl: null,
  jobCompleteWebhookUrl: null,
  resumeProjects: null,
  pdfRenderer: null,
  typstTheme: null,
  showSponsorInfo: null,
  renderMarkdownInJobDescriptions: null,
  autoTailorOnManualImport: null,
  chatStyleTone: null,
  chatStyleFormality: null,
  chatStyleConstraints: null,
  chatStyleDoNotUse: null,
  ghostwriterStopSlopEnabled: null,
  chatStyleSummaryMaxWords: null,
  chatStyleMaxKeywordsPerSkill: null,
  chatStyleLanguageMode: null,
  chatStyleManualLanguage: null,
  ukvisajobsEmail: null,
  ukvisajobsPassword: null,
  adzunaAppId: null,
  adzunaAppKey: null,
  adzunaMaxJobsPerTerm: null,
  webhookSecret: null,
  backupEnabled: null,
  backupHour: null,
  backupMaxCount: null,
  penalizeMissingSalary: null,
  missingSalaryPenalty: null,
  autoSkipScoreThreshold: null,
  blockedCompanyKeywords: null,
  scoringInstructions: null,
  ghostwriterSystemPromptTemplate: null,
  tailoringPromptTemplate: null,
  scoringPromptTemplate: null,
};

const mapSettingsToForm = (data: AppSettings): UpdateSettingsInput => ({
  model: data.model.override ?? "",
  modelScorer: data.modelScorer.override ?? "",
  modelTailoring: data.modelTailoring.override ?? "",
  modelProjectSelection: data.modelProjectSelection.override ?? "",
  llmProvider: normalizeLlmProviderValue(
    data.llmProvider.override ?? data.llmProvider.value,
  ),
  llmBaseUrl: data.llmBaseUrl.override ?? "",
  llmApiKey: "",
  llmPurposeOverrides: mapPurposeOverridesToForm(data),
  llmPurposeApiKeys: {},
  pipelineWebhookUrl: data.pipelineWebhookUrl.override ?? "",
  jobCompleteWebhookUrl: data.jobCompleteWebhookUrl.override ?? "",
  resumeProjects: data.resumeProjects.override,
  pdfRenderer: data.pdfRenderer.override ?? data.pdfRenderer.value,
  typstTheme: data.typstTheme.override ?? data.typstTheme.value,
  showSponsorInfo: data.showSponsorInfo.override,
  renderMarkdownInJobDescriptions:
    data.renderMarkdownInJobDescriptions.override,
  autoTailorOnManualImport: data.autoTailorOnManualImport.override,
  chatStyleTone: data.chatStyleTone.override ?? "",
  chatStyleFormality: data.chatStyleFormality.override ?? "",
  chatStyleConstraints: data.chatStyleConstraints.override ?? "",
  chatStyleDoNotUse: data.chatStyleDoNotUse.override ?? "",
  ghostwriterStopSlopEnabled: data.ghostwriterStopSlopEnabled.override,
  chatStyleSummaryMaxWords: data.chatStyleSummaryMaxWords.override ?? null,
  chatStyleMaxKeywordsPerSkill:
    data.chatStyleMaxKeywordsPerSkill.override ?? null,
  chatStyleLanguageMode: data.chatStyleLanguageMode.override ?? null,
  chatStyleManualLanguage: data.chatStyleManualLanguage.override ?? null,
  ukvisajobsEmail: data.ukvisajobsEmail ?? "",
  ukvisajobsPassword: "",
  adzunaAppId: data.adzunaAppId ?? "",
  adzunaAppKey: "",
  webhookSecret: "",
  backupEnabled: data.backupEnabled.override,
  backupHour: data.backupHour.override,
  backupMaxCount: data.backupMaxCount.override,
  penalizeMissingSalary: data.penalizeMissingSalary.override,
  missingSalaryPenalty: data.missingSalaryPenalty.override,
  autoSkipScoreThreshold: data.autoSkipScoreThreshold.override,
  blockedCompanyKeywords: data.blockedCompanyKeywords.override ?? [],
  scoringInstructions: data.scoringInstructions.override ?? "",
  ghostwriterSystemPromptTemplate:
    data.ghostwriterSystemPromptTemplate.value ?? "",
  tailoringPromptTemplate: data.tailoringPromptTemplate.value ?? "",
  scoringPromptTemplate: data.scoringPromptTemplate.value ?? "",
});

const normalizeString = (value: string | null | undefined) => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
};

const normalizePrivateInput = (value: string | null | undefined) => {
  const trimmed = value?.trim();
  if (trimmed === "") return null;
  return trimmed || undefined;
};

const normalizePurposeOverrides = (
  value: UpdateSettingsInput["llmPurposeOverrides"],
  options: { dropInheritedProviderOverrides?: boolean } = {},
) => {
  if (!value) return null;
  const out: NonNullable<UpdateSettingsInput["llmPurposeOverrides"]> = {};
  for (const purpose of Object.keys(LEGACY_MODEL_KEYS) as Array<
    keyof typeof LEGACY_MODEL_KEYS
  >) {
    const override = value[purpose];
    if (!override) continue;
    const provider = normalizeLlmProviderValue(override.provider ?? null);
    const baseUrl = normalizeString(override.baseUrl ?? null);
    const model = normalizeString(override.model ?? null);
    if (options.dropInheritedProviderOverrides && !provider) {
      continue;
    }
    if (provider || baseUrl || model) {
      out[purpose] = {
        ...(provider ? { provider } : {}),
        ...(baseUrl ? { baseUrl } : {}),
        ...(model ? { model } : {}),
      };
    }
  }
  return Object.keys(out).length > 0 ? out : null;
};

const normalizePurposeApiKeys = (
  value: UpdateSettingsInput["llmPurposeApiKeys"],
) => {
  if (!value) return null;
  const out: NonNullable<UpdateSettingsInput["llmPurposeApiKeys"]> = {};
  for (const purpose of Object.keys(LEGACY_MODEL_KEYS) as Array<
    keyof typeof LEGACY_MODEL_KEYS
  >) {
    if (!Object.hasOwn(value, purpose)) continue;
    const normalized = normalizePrivateInput(value[purpose] ?? null);
    if (typeof normalized === "string") {
      out[purpose] = normalized;
    }
  }
  return out;
};

const stringArraysEqual = (left: string[], right: string[]): boolean => {
  if (left.length !== right.length) return false;
  return left.every((value, index) => value === right[index]);
};

const nullIfSame = <T,>(value: T | null | undefined, defaultValue: T) =>
  value === defaultValue ? null : (value ?? null);

const _normalizeResumeProjectsForCatalog = (
  catalog: ResumeProjectCatalogItem[],
  current: ResumeProjectsSettings | null,
): ResumeProjectsSettings | null => {
  const allowed = new Set(catalog.map((project) => project.id));

  const base = current ?? {
    maxProjects: 0,
    lockedProjectIds: catalog
      .filter((project) => project.isVisibleInBase)
      .map((project) => project.id),
    aiSelectableProjectIds: [],
  };

  const lockedProjectIds = base.lockedProjectIds.filter((id) =>
    allowed.has(id),
  );
  const lockedSet = new Set(lockedProjectIds);
  const aiSelectableProjectIds = (
    current ? base.aiSelectableProjectIds : catalog.map((project) => project.id)
  )
    .filter((id) => allowed.has(id))
    .filter((id) => !lockedSet.has(id));
  const maxProjectsRaw = Number.isFinite(base.maxProjects)
    ? base.maxProjects
    : 0;
  const maxProjectsInt = Math.max(0, Math.floor(maxProjectsRaw));
  const maxProjects = Math.min(
    catalog.length,
    Math.max(lockedProjectIds.length, maxProjectsInt, 3),
  );
  return { maxProjects, lockedProjectIds, aiSelectableProjectIds };
};

const getDerivedSettings = (settings: AppSettings | null) => {
  const profileProjects = settings?.profileProjects ?? [];

  return {
    model: {
      effective: settings?.model?.value ?? "",
      default: settings?.model?.default ?? "",
      scorer: settings?.modelScorer?.value ?? "",
      tailoring: settings?.modelTailoring?.value ?? "",
      projectSelection: settings?.modelProjectSelection?.value ?? "",
      llmProvider: settings?.llmProvider?.value ?? "",
      llmBaseUrl: settings?.llmBaseUrl?.value ?? "",
      llmApiKeyHint: settings?.llmApiKeyHint ?? null,
      llmPurposeOverrides: settings?.llmPurposeOverrides?.value ?? {},
      llmPurposeApiKeyHints: settings?.llmPurposeApiKeyHints ?? {},
    },
    pipelineWebhook: {
      effective: settings?.pipelineWebhookUrl?.value ?? "",
      default: settings?.pipelineWebhookUrl?.default ?? "",
    },
    jobCompleteWebhook: {
      effective: settings?.jobCompleteWebhookUrl?.value ?? "",
      default: settings?.jobCompleteWebhookUrl?.default ?? "",
    },
    resume: {
      pdfRenderer: {
        effective: settings?.pdfRenderer?.value ?? "typst",
        default: settings?.pdfRenderer?.default ?? "typst",
      },
      typstTheme: {
        effective: settings?.typstTheme?.value ?? "classic",
        default: settings?.typstTheme?.default ?? "classic",
      },
    },
    display: {
      showSponsorInfo: {
        effective: settings?.showSponsorInfo?.value ?? true,
        default: settings?.showSponsorInfo?.default ?? true,
      },
      renderMarkdownInJobDescriptions: {
        effective: settings?.renderMarkdownInJobDescriptions?.value ?? true,
        default: settings?.renderMarkdownInJobDescriptions?.default ?? true,
      },
      autoTailorOnManualImport: {
        effective: settings?.autoTailorOnManualImport?.value ?? true,
        default: settings?.autoTailorOnManualImport?.default ?? true,
      },
    },
    chat: {
      tone: {
        effective: settings?.chatStyleTone?.value ?? "professional",
        default: settings?.chatStyleTone?.default ?? "professional",
      },
      formality: {
        effective: settings?.chatStyleFormality?.value ?? "medium",
        default: settings?.chatStyleFormality?.default ?? "medium",
      },
      constraints: {
        effective: settings?.chatStyleConstraints?.value ?? "",
        default: settings?.chatStyleConstraints?.default ?? "",
      },
      doNotUse: {
        effective: settings?.chatStyleDoNotUse?.value ?? "",
        default: settings?.chatStyleDoNotUse?.default ?? "",
      },
      stopSlopEnabled: {
        effective: settings?.ghostwriterStopSlopEnabled?.value ?? false,
        default: settings?.ghostwriterStopSlopEnabled?.default ?? false,
      },
      languageMode: {
        effective: settings?.chatStyleLanguageMode?.value ?? "manual",
        default: settings?.chatStyleLanguageMode?.default ?? "manual",
      },
      manualLanguage: {
        effective: settings?.chatStyleManualLanguage?.value ?? "english",
        default: settings?.chatStyleManualLanguage?.default ?? "english",
      },
      summaryMaxWords: {
        effective: settings?.chatStyleSummaryMaxWords?.value ?? null,
        default: settings?.chatStyleSummaryMaxWords?.default ?? null,
      },
      maxKeywordsPerSkill: {
        effective: settings?.chatStyleMaxKeywordsPerSkill?.value ?? null,
        default: settings?.chatStyleMaxKeywordsPerSkill?.default ?? null,
      },
    },
    envSettings: {
      readable: {
        ukvisajobsEmail: settings?.ukvisajobsEmail ?? "",
        adzunaAppId: settings?.adzunaAppId ?? "",
      },
      private: {
        ukvisajobsPasswordHint: settings?.ukvisajobsPasswordHint ?? null,
        adzunaAppKeyHint: settings?.adzunaAppKeyHint ?? null,
        webhookSecretHint: settings?.webhookSecretHint ?? null,
      },
    },
    defaultResumeProjects: settings?.resumeProjects?.default ?? null,

    profileProjects,
    maxProjectsTotal: profileProjects.length,

    backup: {
      backupEnabled: {
        effective: settings?.backupEnabled?.value ?? false,
        default: settings?.backupEnabled?.default ?? false,
      },
      backupHour: {
        effective: settings?.backupHour?.value ?? 2,
        default: settings?.backupHour?.default ?? 2,
      },
      backupMaxCount: {
        effective: settings?.backupMaxCount?.value ?? 5,
        default: settings?.backupMaxCount?.default ?? 5,
      },
    },
    scoring: {
      penalizeMissingSalary: {
        effective: settings?.penalizeMissingSalary?.value ?? false,
        default: settings?.penalizeMissingSalary?.default ?? false,
      },
      missingSalaryPenalty: {
        effective: settings?.missingSalaryPenalty?.value ?? 10,
        default: settings?.missingSalaryPenalty?.default ?? 10,
      },
      autoSkipScoreThreshold: {
        effective: settings?.autoSkipScoreThreshold?.value ?? null,
        default: settings?.autoSkipScoreThreshold?.default ?? null,
      },
      blockedCompanyKeywords: {
        effective: settings?.blockedCompanyKeywords?.value ?? [],
        default: settings?.blockedCompanyKeywords?.default ?? [],
      },
      scoringInstructions: {
        effective: settings?.scoringInstructions?.value ?? "",
        default: settings?.scoringInstructions?.default ?? "",
      },
    },
    promptTemplates: {
      ghostwriterSystemPromptTemplate: {
        effective: settings?.ghostwriterSystemPromptTemplate?.value ?? "",
        default: settings?.ghostwriterSystemPromptTemplate?.default ?? "",
      },
      tailoringPromptTemplate: {
        effective: settings?.tailoringPromptTemplate?.value ?? "",
        default: settings?.tailoringPromptTemplate?.default ?? "",
      },
      scoringPromptTemplate: {
        effective: settings?.scoringPromptTemplate?.value ?? "",
        default: settings?.scoringPromptTemplate?.default ?? "",
      },
    },
  };
};

export const SettingsPage: React.FC = () => {
  const queryClient = useQueryClient();
  const location = useLocation();
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [activeSection, setActiveSection] =
    useState<SettingsSectionId>("model");
  const [openGroups, setOpenGroups] = useState<SettingsGroupId[]>([]);

  useEffect(() => {
    const hash = location.hash.replace(/^#/, "");
    const allSectionIds = SETTINGS_NAV_GROUPS.flatMap((g) =>
      g.items.map((i) => i.id),
    );
    if (hash && allSectionIds.includes(hash as SettingsSectionId)) {
      setActiveSection(hash as SettingsSectionId);
      const parentGroup = SETTINGS_NAV_GROUPS.find((g) =>
        g.items.some((i) => i.id === hash),
      );
      if (parentGroup) {
        setOpenGroups((prev) =>
          prev.includes(parentGroup.id) ? prev : [...prev, parentGroup.id],
        );
      }
    }
  }, [location.hash]);

  const [settingsSearch, setSettingsSearch] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [statusesToClear, setStatusesToClear] = useState<JobStatus[]>([
    "discovered",
  ]);

  // Backup state
  const [isCreatingBackup, setIsCreatingBackup] = useState(false);
  const [isDeletingBackup, setIsDeletingBackup] = useState(false);
  const {
    readiness: tracerReadiness,
    isLoading: isTracerReadinessLoading,
    isChecking: isTracerReadinessChecking,
    refreshReadiness,
  } = useTracerReadiness();

  const methods = useForm<UpdateSettingsInput>({
    resolver: zodResolver(
      updateSettingsSchema,
    ) as Resolver<UpdateSettingsInput>,
    mode: "onChange",
    defaultValues: DEFAULT_FORM_VALUES,
  });

  const {
    handleSubmit,
    reset,
    formState: { isDirty, errors, isValid, dirtyFields },
  } = methods;

  const settingsQuery = useQuery({
    queryKey: queryKeys.settings.current(),
    queryFn: api.getSettings,
  });
  const backupsQuery = useQuery({
    queryKey: queryKeys.backups.list(),
    queryFn: api.getBackups,
  });
  const updateSettingsMutation = useUpdateSettingsMutation();
  const isLoading = settingsQuery.isLoading;
  const backups = backupsQuery.data?.backups ?? [];
  const nextScheduled = backupsQuery.data?.nextScheduled ?? null;
  const isLoadingBackups = backupsQuery.isLoading;
  useQueryErrorToast(backupsQuery.error, "Failed to load backups");

  useEffect(() => {
    if (!settingsQuery.data) return;
    setSettings(settingsQuery.data);
    reset(mapSettingsToForm(settingsQuery.data));
  }, [settingsQuery.data, reset]);

  useQueryErrorToast(settingsQuery.error, "Failed to load settings");

  const derived = getDerivedSettings(settings);
  const {
    model,
    pipelineWebhook,
    jobCompleteWebhook,
    resume,
    display,
    chat,
    envSettings,
    defaultResumeProjects,
    backup,
    scoring,
    promptTemplates,
  } = derived;

  const handleCreateBackup = async () => {
    setIsCreatingBackup(true);
    try {
      await api.createManualBackup();
      toast.success("Backup created successfully");
      await queryClient.invalidateQueries({ queryKey: queryKeys.backups.all });
    } catch (error) {
      showErrorToast(error, "Failed to create backup");
    } finally {
      setIsCreatingBackup(false);
    }
  };

  const handleDeleteBackup = async (filename: string) => {
    const confirmed = window.confirm(
      `Delete backup "${filename}"? This action cannot be undone.`,
    );
    if (!confirmed) {
      return;
    }
    setIsDeletingBackup(true);
    try {
      await api.deleteBackup(filename);
      toast.success("Backup deleted successfully");
      await queryClient.invalidateQueries({ queryKey: queryKeys.backups.all });
    } catch (error) {
      showErrorToast(error, "Failed to delete backup");
    } finally {
      setIsDeletingBackup(false);
    }
  };

  const handleVerifyTracerReadiness = useCallback(async () => {
    try {
      const readiness = await refreshReadiness(true);
      if (!readiness) {
        toast.error("Tracer links are unavailable. Verify your public URL.");
      } else if (readiness.canEnable) {
        toast.success("Tracer links are ready");
      } else {
        toast.error(
          readiness.reason ??
            "Tracer links are unavailable. Verify your public URL.",
        );
      }
    } catch (error) {
      showErrorToast(error, "Failed to verify tracer-link readiness");
    }
  }, [refreshReadiness]);

  const canSave = isDirty && isValid;

  const onSave = async (data: UpdateSettingsInput) => {
    if (!settings) return;
    try {
      setIsSaving(true);

      // Prepare payload: nullify if equal to default
      const resumeProjectsData = data.resumeProjects;
      const resumeProjectsOverride =
        resumeProjectsData &&
        defaultResumeProjects &&
        resumeProjectsEqual(resumeProjectsData, defaultResumeProjects)
          ? null
          : resumeProjectsData;

      const envPayload: Partial<UpdateSettingsInput> = {};

      if (dirtyFields.ukvisajobsEmail || dirtyFields.ukvisajobsPassword) {
        envPayload.ukvisajobsEmail = normalizeString(data.ukvisajobsEmail);
      }

      if (dirtyFields.adzunaAppId || dirtyFields.adzunaAppKey) {
        envPayload.adzunaAppId = normalizeString(data.adzunaAppId);
      }

      if (dirtyFields.llmProvider) {
        envPayload.llmProvider = data.llmProvider ?? null;
      }

      if (dirtyFields.llmBaseUrl) {
        envPayload.llmBaseUrl = normalizeString(data.llmBaseUrl);
      }

      if (dirtyFields.llmApiKey) {
        const value = normalizePrivateInput(data.llmApiKey);
        if (value !== undefined) envPayload.llmApiKey = value;
      }

      if (dirtyFields.ukvisajobsPassword) {
        const value = normalizePrivateInput(data.ukvisajobsPassword);
        if (value !== undefined) envPayload.ukvisajobsPassword = value;
      }

      if (dirtyFields.adzunaAppKey) {
        const value = normalizePrivateInput(data.adzunaAppKey);
        if (value !== undefined) envPayload.adzunaAppKey = value;
      }

      if (dirtyFields.webhookSecret) {
        const value = normalizePrivateInput(data.webhookSecret);
        if (value !== undefined) envPayload.webhookSecret = value;
      }

      const payload: Partial<UpdateSettingsInput> = {
        model: dirtyFields.llmProvider
          ? dirtyFields.model
            ? normalizeString(data.model)
            : null
          : normalizeString(data.model),
        ...(dirtyFields.llmProvider
          ? {
              modelScorer: null,
              modelTailoring: null,
              modelProjectSelection: null,
              llmPurposeOverrides: normalizePurposeOverrides(
                data.llmPurposeOverrides,
                { dropInheritedProviderOverrides: true },
              ),
            }
          : {}),
        ...(dirtyFields.llmPurposeOverrides
          ? {
              llmPurposeOverrides: normalizePurposeOverrides(
                data.llmPurposeOverrides,
              ),
              modelScorer: null,
              modelTailoring: null,
              modelProjectSelection: null,
            }
          : {}),
        ...(dirtyFields.llmPurposeApiKeys
          ? {
              llmPurposeApiKeys: normalizePurposeApiKeys(
                data.llmPurposeApiKeys,
              ),
            }
          : {}),
        pipelineWebhookUrl: normalizeString(data.pipelineWebhookUrl),
        jobCompleteWebhookUrl: normalizeString(data.jobCompleteWebhookUrl),
        resumeProjects: resumeProjectsOverride,
        pdfRenderer: nullIfSame(data.pdfRenderer, resume.pdfRenderer.default),
        typstTheme: nullIfSame(data.typstTheme, resume.typstTheme.default),
        showSponsorInfo: nullIfSame(
          data.showSponsorInfo,
          display.showSponsorInfo.default,
        ),
        renderMarkdownInJobDescriptions: nullIfSame(
          data.renderMarkdownInJobDescriptions,
          display.renderMarkdownInJobDescriptions.default,
        ),
        autoTailorOnManualImport: nullIfSame(
          data.autoTailorOnManualImport,
          display.autoTailorOnManualImport.default,
        ),
        chatStyleTone: normalizeString(data.chatStyleTone),
        chatStyleFormality: normalizeString(data.chatStyleFormality),
        chatStyleConstraints: normalizeString(data.chatStyleConstraints),
        chatStyleDoNotUse: normalizeString(data.chatStyleDoNotUse),
        ghostwriterStopSlopEnabled: nullIfSame(
          data.ghostwriterStopSlopEnabled,
          chat.stopSlopEnabled.default,
        ),
        chatStyleSummaryMaxWords: Number.isNaN(data.chatStyleSummaryMaxWords)
          ? null
          : (data.chatStyleSummaryMaxWords ?? null),
        chatStyleMaxKeywordsPerSkill: Number.isNaN(
          data.chatStyleMaxKeywordsPerSkill,
        )
          ? null
          : (data.chatStyleMaxKeywordsPerSkill ?? null),
        chatStyleLanguageMode: data.chatStyleLanguageMode ?? null,
        chatStyleManualLanguage: data.chatStyleManualLanguage ?? null,
        backupEnabled: nullIfSame(
          data.backupEnabled,
          backup.backupEnabled.default,
        ),
        backupHour: nullIfSame(data.backupHour, backup.backupHour.default),
        backupMaxCount: nullIfSame(
          data.backupMaxCount,
          backup.backupMaxCount.default,
        ),
        penalizeMissingSalary: nullIfSame(
          data.penalizeMissingSalary,
          scoring.penalizeMissingSalary.default,
        ),
        missingSalaryPenalty: nullIfSame(
          data.missingSalaryPenalty,
          scoring.missingSalaryPenalty.default,
        ),
        autoSkipScoreThreshold: nullIfSame(
          data.autoSkipScoreThreshold,
          scoring.autoSkipScoreThreshold.default,
        ),
        blockedCompanyKeywords: (() => {
          const normalized = normalizeStringArray(data.blockedCompanyKeywords);
          const normalizedDefault = normalizeStringArray(
            scoring.blockedCompanyKeywords.default,
          );
          return stringArraysEqual(normalized, normalizedDefault)
            ? null
            : normalized;
        })(),
        scoringInstructions: nullIfSame(
          normalizeString(data.scoringInstructions),
          scoring.scoringInstructions.default,
        ),
        ghostwriterSystemPromptTemplate: nullIfSame(
          normalizeString(data.ghostwriterSystemPromptTemplate),
          promptTemplates.ghostwriterSystemPromptTemplate.default,
        ),
        tailoringPromptTemplate: nullIfSame(
          normalizeString(data.tailoringPromptTemplate),
          promptTemplates.tailoringPromptTemplate.default,
        ),
        scoringPromptTemplate: nullIfSame(
          normalizeString(data.scoringPromptTemplate),
          promptTemplates.scoringPromptTemplate.default,
        ),
        ...envPayload,
      };

      const updated = await updateSettingsMutation.mutateAsync(payload);
      setSettings(updated);
      reset(mapSettingsToForm(updated));
      toast.success("Settings saved");
    } catch (error) {
      showErrorToast(error, "Failed to save settings");
    } finally {
      setIsSaving(false);
    }
  };

  const handleClearDatabase = async () => {
    try {
      setIsSaving(true);
      const result = await api.clearDatabase();
      toast.success("Database cleared", {
        description: `Deleted ${result.jobsDeleted} jobs.`,
      });
    } catch (error) {
      showErrorToast(error, "Failed to clear database");
    } finally {
      setIsSaving(false);
    }
  };

  const handleClearByStatuses = async () => {
    if (statusesToClear.length === 0) {
      toast.error("No statuses selected");
      return;
    }
    try {
      setIsSaving(true);
      let totalDeleted = 0;
      const results: string[] = [];

      for (const status of statusesToClear) {
        const result = await api.deleteJobsByStatus(status);
        totalDeleted += result.count;
        if (result.count > 0) {
          results.push(`${result.count} ${status}`);
        }
      }

      if (totalDeleted > 0) {
        toast.success("Jobs cleared", {
          description: `Deleted ${totalDeleted} jobs: ${results.join(", ")}`,
        });
      } else {
        toast.info("No jobs found", {
          description: `No jobs with selected statuses found`,
        });
      }
    } catch (error) {
      showErrorToast(error, "Failed to clear jobs");
    } finally {
      setIsSaving(false);
    }
  };

  const handleClearByScore = async (threshold: number) => {
    try {
      setIsSaving(true);
      const result = await api.deleteJobsBelowScore(threshold);

      if (result.count > 0) {
        toast.success("Jobs cleared", {
          description: `Deleted ${result.count} jobs with score below ${threshold}. Applied jobs were preserved.`,
        });
      } else {
        toast.info("No jobs found", {
          description: `No jobs with score below ${threshold} found`,
        });
      }
    } catch (error) {
      showErrorToast(error, "Failed to clear jobs by score");
    } finally {
      setIsSaving(false);
    }
  };

  const toggleStatusToClear = (status: JobStatus) => {
    setStatusesToClear((prev) =>
      prev.includes(status)
        ? prev.filter((s) => s !== status)
        : [...prev, status],
    );
  };
  const handleReset = async () => {
    try {
      setIsSaving(true);
      const updated = await updateSettingsMutation.mutateAsync(
        NULL_SETTINGS_PAYLOAD,
      );
      setSettings(updated);
      reset(mapSettingsToForm(updated));
      toast.success("Reset to default");
    } catch (error) {
      showErrorToast(error, "Failed to reset settings");
    } finally {
      setIsSaving(false);
    }
  };

  const handleDiscardChanges = () => {
    if (!settings) return;
    reset(mapSettingsToForm(settings));
    toast.success("Discarded unsaved changes");
  };

  const filteredNavGroups = useMemo(
    () =>
      SETTINGS_NAV_GROUPS.map((group) => ({
        ...group,
        items: group.items.filter((item) =>
          matchesSettingsSearch(settingsSearch, item),
        ),
      })).filter((group) => group.items.length > 0),
    [settingsSearch],
  );

  const visibleSectionIds = useMemo(
    () =>
      filteredNavGroups.flatMap((group) => group.items.map((item) => item.id)),
    [filteredNavGroups],
  );

  useEffect(() => {
    if (visibleSectionIds.length === 0) return;
    if (!visibleSectionIds.includes(activeSection)) {
      setActiveSection(visibleSectionIds[0]);
    }
  }, [activeSection, visibleSectionIds]);

  const activeSectionMeta =
    SETTINGS_NAV_GROUPS.flatMap((group) => group.items).find(
      (item) => item.id === activeSection,
    ) ?? SETTINGS_NAV_GROUPS[0].items[0];
  const activeGroup =
    SETTINGS_NAV_GROUPS.find((group) =>
      group.items.some((item) => item.id === activeSection),
    ) ?? SETTINGS_NAV_GROUPS[0];

  const sectionHasDirtyState = (sectionId: SettingsSectionId) =>
    SECTION_FIELD_MAP[sectionId].some((field) => Boolean(dirtyFields[field]));
  const sectionHasErrors = (sectionId: SettingsSectionId) =>
    SECTION_FIELD_MAP[sectionId].some((field) => Boolean(errors[field]));

  const getSectionBadge = (
    sectionId: SettingsSectionId,
  ): SectionWorkspaceBadge | null => {
    if (sectionId === "danger-zone") {
      return { label: "Sensitive", variant: "destructive" as const };
    }
    if (sectionHasErrors(sectionId)) {
      return { label: "Needs attention", variant: "destructive" as const };
    }
    if (sectionHasDirtyState(sectionId)) {
      return { label: "Unsaved", variant: "secondary" as const };
    }

    switch (sectionId) {
      case "model":
        return model.llmProvider
          ? { label: "Configured", variant: "outline" as const }
          : { label: "Using defaults", variant: "secondary" as const };
      case "chat":
        return chat.tone.effective || chat.constraints.effective
          ? { label: "Ready", variant: "outline" as const }
          : { label: "Using defaults", variant: "secondary" as const };
      case "prompt-templates":
        return promptTemplates.ghostwriterSystemPromptTemplate.effective !==
          promptTemplates.ghostwriterSystemPromptTemplate.default ||
          promptTemplates.tailoringPromptTemplate.effective !==
            promptTemplates.tailoringPromptTemplate.default ||
          promptTemplates.scoringPromptTemplate.effective !==
            promptTemplates.scoringPromptTemplate.default
          ? { label: "Customized", variant: "outline" as const }
          : { label: "Using defaults", variant: "secondary" as const };
      case "scoring":
        return scoring.autoSkipScoreThreshold.effective != null ||
          scoring.blockedCompanyKeywords.effective.length > 0 ||
          scoring.scoringInstructions.effective
          ? { label: "Customized", variant: "outline" as const }
          : { label: "Default rules", variant: "secondary" as const };
      case "webhooks":
        return pipelineWebhook.effective || jobCompleteWebhook.effective
          ? { label: "Configured", variant: "outline" as const }
          : { label: "Optional", variant: "secondary" as const };
      case "tracer-links":
        return tracerReadiness?.status === "ready"
          ? { label: "Ready", variant: "outline" as const }
          : tracerReadiness
            ? { label: "Check required", variant: "secondary" as const }
            : { label: "Not configured", variant: "secondary" as const };
      case "environment":
        return envSettings.readable.ukvisajobsEmail ||
          envSettings.readable.adzunaAppId
          ? { label: "Configured", variant: "outline" as const }
          : null;
      case "display":
        return { label: "Active", variant: "secondary" as const };
      case "backup":
        return backup.backupEnabled.effective
          ? { label: "Scheduled", variant: "outline" as const }
          : { label: "Manual only", variant: "secondary" as const };
      default:
        return { label: "Ready", variant: "outline" as const };
    }
  };

  const selectedSectionBadge = getSectionBadge(activeSection);
  const dirtySectionCount = SETTINGS_NAV_GROUPS.flatMap(
    (group) => group.items,
  ).filter((item) => sectionHasDirtyState(item.id)).length;
  const activeSectionIsDirty = sectionHasDirtyState(activeSection);

  let activeSectionContent: React.ReactNode;
  switch (activeSection) {
    case "model":
      activeSectionContent = (
        <ModelSettingsSection
          values={model}
          isLoading={isLoading}
          isSaving={isSaving}
          layoutMode="panel"
        />
      );
      break;
    case "chat":
      activeSectionContent = (
        <ChatSettingsSection
          values={chat}
          isLoading={isLoading}
          isSaving={isSaving}
          layoutMode="panel"
        />
      );
      break;
    case "prompt-templates":
      activeSectionContent = (
        <PromptTemplatesSection
          values={promptTemplates}
          isLoading={isLoading}
          isSaving={isSaving}
          layoutMode="panel"
        />
      );
      break;
    case "scoring":
      activeSectionContent = (
        <ScoringSettingsSection
          values={scoring}
          isLoading={isLoading}
          isSaving={isSaving}
          layoutMode="panel"
        />
      );
      break;
    case "webhooks":
      activeSectionContent = (
        <WebhooksSection
          pipelineWebhook={pipelineWebhook}
          jobCompleteWebhook={jobCompleteWebhook}
          webhookSecretHint={envSettings.private.webhookSecretHint}
          isLoading={isLoading}
          isSaving={isSaving}
          layoutMode="panel"
        />
      );
      break;
    case "tracer-links":
      activeSectionContent = (
        <TracerLinksSettingsSection
          readiness={tracerReadiness}
          isLoading={isLoading || isTracerReadinessLoading}
          isChecking={isTracerReadinessChecking}
          onVerifyNow={handleVerifyTracerReadiness}
          layoutMode="panel"
        />
      );
      break;
    case "environment":
      activeSectionContent = (
        <EnvironmentSettingsSection
          values={envSettings}
          isLoading={isLoading}
          isSaving={isSaving}
          layoutMode="panel"
        />
      );
      break;
    case "display":
      activeSectionContent = (
        <DisplaySettingsSection
          values={display}
          isLoading={isLoading}
          isSaving={isSaving}
          layoutMode="panel"
        />
      );
      break;
    case "backup":
      activeSectionContent = (
        <BackupSettingsSection
          values={backup}
          backups={backups}
          nextScheduled={nextScheduled}
          isLoading={isLoading || isLoadingBackups}
          isSaving={isSaving}
          onCreateBackup={handleCreateBackup}
          onDeleteBackup={handleDeleteBackup}
          isCreatingBackup={isCreatingBackup}
          isDeletingBackup={isDeletingBackup}
          layoutMode="panel"
        />
      );
      break;
    case "danger-zone":
      activeSectionContent = (
        <DangerZoneSection
          statusesToClear={statusesToClear}
          toggleStatusToClear={toggleStatusToClear}
          handleClearByStatuses={handleClearByStatuses}
          handleClearDatabase={handleClearDatabase}
          handleClearByScore={handleClearByScore}
          isLoading={isLoading}
          isSaving={isSaving}
          layoutMode="panel"
        />
      );
      break;
    default:
      activeSectionContent = null;
  }

  return (
    <FormProvider {...methods}>
      <PageHeader
        icon={Settings}
        title="Settings"
        subtitle="Configure AI, scoring, integrations, and recovery from one focused workspace."
      />

      <main className="container mx-auto px-4 py-6 pb-12">
        <div className="grid gap-6 lg:grid-cols-[300px_minmax(0,1fr)]">
          <SectionWorkspaceNav
            groups={filteredNavGroups}
            activeSectionId={activeSection}
            openGroupIds={openGroups}
            onOpenGroupIdsChange={setOpenGroups}
            onSectionSelect={setActiveSection}
            searchValue={settingsSearch}
            onSearchValueChange={setSettingsSearch}
            searchPlaceholder="Search settings"
            searchEmptyLabel="No settings matched"
          />

          <SectionWorkspacePanel
            groupLabel={activeGroup.label}
            sectionLabel={activeSectionMeta.label}
            sectionDescription={activeSectionMeta.description}
            badge={selectedSectionBadge}
            secondaryBadge={
              dirtySectionCount > 0
                ? {
                    label: `${dirtySectionCount} unsaved section${dirtySectionCount !== 1 ? "s" : ""}`,
                    variant: "secondary",
                  }
                : null
            }
            actions={
              <>
                {activeSectionIsDirty ? (
                  <Button
                    type="button"
                    variant="outline"
                    className="whitespace-nowrap"
                    onClick={handleDiscardChanges}
                    disabled={isLoading || isSaving || !isDirty}
                  >
                    Discard changes
                  </Button>
                ) : null}
                <Button
                  type="button"
                  variant="outline"
                  className="whitespace-nowrap"
                  onClick={handleReset}
                  disabled={isLoading || isSaving || !settings}
                >
                  Reset to defaults
                </Button>
                <Button
                  type="button"
                  className="whitespace-nowrap"
                  onClick={handleSubmit(onSave)}
                  disabled={isLoading || isSaving || !canSave}
                >
                  {isSaving ? "Saving..." : "Save changes"}
                </Button>
              </>
            }
            footer={
              Object.keys(errors).length > 0 ? (
                <div className="rounded-xl border border-destructive/30 bg-destructive/[0.03] px-4 py-3 text-sm text-destructive">
                  Please fix the highlighted errors before saving.
                </div>
              ) : null
            }
          >
            {activeSectionContent}
          </SectionWorkspacePanel>
        </div>
      </main>
    </FormProvider>
  );
};
