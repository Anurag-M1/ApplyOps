import { Upload } from "lucide-react";
import type React from "react";
import { useRef } from "react";
import { Button } from "@/components/ui/button";
import type { ResumeSetupMode, ValidationState } from "../types";
import { InlineValidation } from "./InlineValidation";

export const BaseResumeStep: React.FC<{
  baseResumeValidation: ValidationState;
  baseResumeValue: string | null;
  isBusy: boolean;
  isImportingResume: boolean;
  isResumeReady: boolean;
  resumeSetupMode: ResumeSetupMode;
  onImportResumeFile: (file: File) => Promise<void>;
  onResumeSetupModeChange: (mode: ResumeSetupMode) => void;
}> = ({
  baseResumeValidation,
  isBusy,
  isImportingResume,
  onImportResumeFile,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);

  return (
    <div className="space-y-6">
      <input
        ref={fileInputRef}
        type="file"
        accept="application/pdf,.pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,.docx,application/json,.json"
        className="hidden"
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          if (file) {
            void onImportResumeFile(file);
          }
          event.currentTarget.value = "";
        }}
      />

      <div className="rounded-xl border border-border/60 bg-muted/10 p-5">
        <div className="space-y-2">
          <div className="text-sm font-medium">Upload a resume file</div>
          <p className="text-sm text-muted-foreground">
            ApplyOps imports Resume Studio JSON directly. PDF and DOCX files are
            sent to your configured AI model and stored as a local Design
            Resume.
          </p>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isBusy || isImportingResume}
          >
            <Upload className="h-4 w-4" />
            {isImportingResume ? "Importing resume..." : "Upload resume file"}
          </Button>
          <div className="text-xs text-muted-foreground">
            Supported formats: PDF, DOCX, and Resume Studio JSON.
          </div>
        </div>
      </div>

      <InlineValidation
        state={baseResumeValidation}
        successMessage="Your base resume is loaded and ready."
      />
    </div>
  );
};
