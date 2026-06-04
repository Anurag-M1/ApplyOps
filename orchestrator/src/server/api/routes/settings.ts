import { badRequest, serviceUnavailable, upstreamError } from "@infra/errors";
import { asyncRoute, fail, ok } from "@infra/http";
import { logger } from "@infra/logger";
import { getRequestId } from "@infra/request-context";
import { isDemoMode, sendDemoBlocked } from "@server/config/demo";
import { getSetting } from "@server/repositories/settings";
import { enqueueAutoPdfRegenerationForSettingsChanges } from "@server/services/auto-pdf-regeneration";
import { setBackupSettings } from "@server/services/backup/index";
import { getOriginalEnvValue } from "@server/services/envSettings";
import {
  disconnectCodexAuth,
  getCodexDeviceAuthSnapshot,
  startCodexDeviceAuth,
} from "@server/services/llm/codex/login";
import { resolveLlmApiKey } from "@server/services/llm/credentials";
import { LlmService } from "@server/services/llm/service";

import { getEffectiveSettings } from "@server/services/settings";
import { applySettingsUpdates } from "@server/services/settings-update";
import {
  mapGlmProviderAlias,
  settingsRegistry,
} from "@shared/settings-registry";
import { updateSettingsSchema } from "@shared/settings-schema";
import { LLM_PURPOSE_VALUES, type LlmPurpose } from "@shared/types";
import { type Request, type Response, Router } from "express";

export const settingsRouter = Router();

function normalizeLlmProviderValue(
  provider: string | null | undefined,
): string | undefined {
  if (!provider) return undefined;
  const normalized = provider.trim().toLowerCase().replace(/[-.]/g, "_");
  return mapGlmProviderAlias(normalized);
}

function getDefaultValidationBaseUrl(
  provider: string | undefined,
): string | undefined {
  if (provider === "lmstudio") return "http://localhost:1234";
  if (provider === "ollama") return "http://localhost:11434";
  if (provider === "openai_compatible") return "https://api.openai.com";
  if (provider === "glm") return "https://api.z.ai/api/paas/v4";
  return undefined;
}

const CODEX_AUTH_VALIDATION_TTL_MS = 5_000;
let codexValidationCache: {
  value: { valid: boolean; message: string | null; username?: string | null };
  expiresAtMs: number;
} | null = null;
let codexValidationInFlight: Promise<{
  valid: boolean;
  message: string | null;
  username?: string | null;
}> | null = null;

function clearCodexValidationCache(): void {
  codexValidationCache = null;
  codexValidationInFlight = null;
}

async function validateCodexCredentials(): Promise<{
  valid: boolean;
  message: string | null;
  username?: string | null;
}> {
  return await new LlmService({ provider: "codex" }).validateCredentials();
}

async function getCachedCodexValidation(): Promise<{
  valid: boolean;
  message: string | null;
  username?: string | null;
}> {
  const now = Date.now();
  if (codexValidationCache && codexValidationCache.expiresAtMs > now) {
    return codexValidationCache.value;
  }

  if (codexValidationInFlight) {
    return await codexValidationInFlight;
  }

  codexValidationInFlight = (async () => {
    const validation = await validateCodexCredentials();
    codexValidationCache = {
      value: validation,
      expiresAtMs: Date.now() + CODEX_AUTH_VALIDATION_TTL_MS,
    };
    return validation;
  })();

  try {
    return await codexValidationInFlight;
  } finally {
    codexValidationInFlight = null;
  }
}

async function resolveLlmConfig(input: {
  provider?: string | null;
  apiKey?: string | null;
  baseUrl?: string | null;
  purpose?: LlmPurpose | null;
}): Promise<{
  provider: string | undefined;
  apiKey: string | null;
  baseUrl: string | undefined;
}> {
  const [storedApiKey, storedProvider, storedBaseUrl, storedPurposeApiKeys] =
    await Promise.all([
      getSetting("llmApiKey"),
      getSetting("llmProvider"),
      getSetting("llmBaseUrl"),
      getSetting("llmPurposeApiKeys"),
    ]);
  const purposeApiKeys =
    settingsRegistry.llmPurposeApiKeys.parse(
      storedPurposeApiKeys ?? undefined,
    ) ?? {};
  const storedPurposeApiKey = input.purpose
    ? purposeApiKeys[input.purpose]?.trim()
    : null;

  const provider = normalizeLlmProviderValue(
    input.provider?.trim() || storedProvider?.trim() || undefined,
  );
  const usesBaseUrl =
    provider === "lmstudio" ||
    provider === "ollama" ||
    provider === "glm" ||
    provider === "openai_compatible";
  const hasExplicitBaseUrlOverride =
    input.baseUrl !== undefined && input.baseUrl !== null;
  const baseUrl = usesBaseUrl
    ? hasExplicitBaseUrlOverride
      ? input.baseUrl?.trim() ||
        getOriginalEnvValue("LLM_BASE_URL")?.trim() ||
        getDefaultValidationBaseUrl(provider)
      : storedBaseUrl?.trim() ||
        getOriginalEnvValue("LLM_BASE_URL")?.trim() ||
        getDefaultValidationBaseUrl(provider)
    : undefined;

  return {
    provider,
    apiKey: resolveLlmApiKey({
      storedApiKey: input.apiKey ?? storedApiKey,
      purposeApiKey: storedPurposeApiKey,
      provider,
    }),
    baseUrl,
  };
}

function parseLlmPurpose(value: unknown): LlmPurpose | null {
  if (typeof value !== "string") return null;
  return (LLM_PURPOSE_VALUES as readonly string[]).includes(value)
    ? (value as LlmPurpose)
    : null;
}

async function getCodexAuthResponseData(): Promise<{
  authenticated: boolean;
  username: string | null;
  validationMessage: string | null;
  flowStatus: string;
  loginInProgress: boolean;
  verificationUrl: string | null;
  userCode: string | null;
  startedAt: string | null;
  expiresAt: string | null;
  flowMessage: string | null;
}> {
  const flow = getCodexDeviceAuthSnapshot();
  const validation = flow.loginInProgress
    ? await getCachedCodexValidation()
    : await validateCodexCredentials();
  if (!flow.loginInProgress) {
    clearCodexValidationCache();
  }

  return {
    authenticated: validation.valid,
    username: validation.username ?? null,
    validationMessage: validation.message,
    flowStatus: flow.status,
    loginInProgress: flow.loginInProgress,
    verificationUrl: flow.verificationUrl,
    userCode: flow.userCode,
    startedAt: flow.startedAt,
    expiresAt: flow.expiresAt,
    flowMessage: flow.message,
  };
}

/**
 * GET /api/settings - Get app settings (effective + defaults)
 */
settingsRouter.get(
  "/",
  asyncRoute(async (_req: Request, res: Response) => {
    const data = await getEffectiveSettings();
    ok(res, data);
  }),
);

/**
 * PATCH /api/settings - Update settings overrides
 */
settingsRouter.patch(
  "/",
  asyncRoute(async (req: Request, res: Response) => {
    if (isDemoMode()) {
      return sendDemoBlocked(
        res,
        "Saving settings is disabled in the public demo.",
        { route: "PATCH /api/settings" },
      );
    }

    const input = updateSettingsSchema.parse(req.body);
    const plan = await applySettingsUpdates(input);

    const data = await getEffectiveSettings();

    if (plan.shouldRefreshBackupScheduler) {
      setBackupSettings({
        enabled: data.backupEnabled.value,
        hour: data.backupHour.value,
        maxCount: data.backupMaxCount.value,
      });
    }
    ok(res, data);

    queueMicrotask(() => {
      void enqueueAutoPdfRegenerationForSettingsChanges({
        updatedSettingKeys: plan.updatedSettingKeys,
        requestedBy: "user",
      }).catch((error) => {
        logger.warn(
          "Failed to queue auto PDF regeneration for settings change",
          {
            route: "PATCH /api/settings",
            updatedSettingKeys: plan.updatedSettingKeys,
            error,
          },
        );
      });
    });
  }),
);

settingsRouter.post(
  "/llm-models",
  asyncRoute(async (req: Request, res: Response) => {
    if (isDemoMode()) {
      ok(res, { models: [] });
      return;
    }

    const provider =
      typeof req.body?.provider === "string" ? req.body.provider : undefined;
    const apiKey =
      typeof req.body?.apiKey === "string" ? req.body.apiKey : undefined;
    const baseUrl =
      typeof req.body?.baseUrl === "string" ? req.body.baseUrl : undefined;
    const purpose = parseLlmPurpose(req.body?.purpose);
    const resolved = await resolveLlmConfig({
      provider,
      apiKey,
      baseUrl,
      purpose,
    });

    const llm = new LlmService({
      provider: resolved.provider,
      apiKey: resolved.apiKey,
      baseUrl: resolved.baseUrl,
    });

    try {
      const models = await llm.listModels();
      ok(res, { models });
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Failed to fetch available LLM models.";
      logger.warn("LLM model discovery failed", {
        requestId: getRequestId() ?? null,
        route: "POST /api/settings/llm-models",
        provider: resolved.provider ?? null,
        hasBaseUrl: Boolean(resolved.baseUrl),
        hasApiKey: Boolean(resolved.apiKey),
        message,
      });
      fail(
        res,
        /api key is missing/i.test(message)
          ? badRequest(message)
          : upstreamError(message),
      );
    }
  }),
);

settingsRouter.get(
  "/codex-auth",
  asyncRoute(async (_req: Request, res: Response) => {
    const data = await getCodexAuthResponseData();
    ok(res, data);
  }),
);

settingsRouter.post(
  "/codex-auth/start",
  asyncRoute(async (req: Request, res: Response) => {
    if (isDemoMode()) {
      fail(
        res,
        serviceUnavailable("Codex sign-in is disabled in the public demo."),
      );
      return;
    }

    const forceRestart = req.body?.forceRestart === true;

    try {
      clearCodexValidationCache();
      await startCodexDeviceAuth(forceRestart);
      const data = await getCodexAuthResponseData();
      ok(res, data);
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Failed to start Codex sign-in.";
      logger.warn("Codex sign-in flow failed to start", {
        requestId: getRequestId() ?? null,
        route: "POST /api/settings/codex-auth/start",
        message,
      });
      fail(res, serviceUnavailable(message));
    }
  }),
);

settingsRouter.post(
  "/codex-auth/disconnect",
  asyncRoute(async (_req: Request, res: Response) => {
    if (isDemoMode()) {
      return sendDemoBlocked(
        res,
        "Codex sign-out is disabled in the public demo.",
        { route: "POST /api/settings/codex-auth/disconnect" },
      );
    }

    try {
      await disconnectCodexAuth();
      clearCodexValidationCache();
      const data = await getCodexAuthResponseData();
      ok(res, data);
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Unable to disconnect Codex right now.";
      logger.warn("Codex sign-out failed", {
        requestId: getRequestId(),
        route: "POST /api/settings/codex-auth/disconnect",
        message,
      });
      fail(res, serviceUnavailable(message));
    }
  }),
);
