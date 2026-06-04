import { beforeEach, describe, expect, it, vi } from "vitest";
import { getCurrentDesignResume } from "./design-resume";
import { generatePdf } from "./pdf";
import { getProfile } from "./profile";

process.env.DATA_DIR = "/tmp";

// Define mock data in hoisted block
const { currentPdfRenderer, mocks, mockProfile, mockResumeRenderer } =
  vi.hoisted(() => {
    const emptySection = (title: string) => ({
      title,
      columns: 1,
      hidden: false,
      items: [] as any[],
    });

    const profile = {
      picture: {
        hidden: true,
        url: "",
        size: 96,
        rotation: 0,
        aspectRatio: 1,
        borderRadius: 0,
        borderColor: "#000000",
        borderWidth: 0,
        shadowColor: "#000000",
        shadowWidth: 0,
      },
      basics: {
        name: "",
        headline: "Original Headline",
        email: "",
        phone: "",
        location: "",
        website: { url: "", label: "" },
        customFields: [],
      },
      summary: {
        title: "Summary",
        columns: 1,
        hidden: false,
        content: "Original Summary",
      },
      sections: {
        profiles: emptySection("Profiles"),
        experience: emptySection("Experience"),
        education: emptySection("Education"),
        projects: emptySection("Projects"),
        skills: {
          title: "Skills",
          columns: 1,
          hidden: false,
          items: [
            {
              id: "s1",
              hidden: false,
              icon: "",
              name: "Existing Skill",
              proficiency: "",
              level: 3,
              keywords: ["k1"],
            },
          ],
        },
        languages: emptySection("Languages"),
        interests: emptySection("Interests"),
        awards: emptySection("Awards"),
        certifications: emptySection("Certifications"),
        publications: emptySection("Publications"),
        volunteer: emptySection("Volunteer"),
        references: emptySection("References"),
      },
      customSections: [],
      metadata: {
        template: "onyx" as const,
        layout: {
          sidebarWidth: 35,
          pages: [
            {
              fullWidth: false,
              main: ["summary", "experience", "education", "projects"],
              sidebar: ["profiles", "skills", "languages"],
            },
          ],
        },
        css: { enabled: false, value: "" },
        page: {
          gapX: 4,
          gapY: 6,
          marginX: 14,
          marginY: 12,
          format: "a4" as const,
          locale: "en-US",
          hideIcons: false,
        },
        design: {
          colors: {
            primary: "#dc2626",
            text: "#000000",
            background: "#ffffff",
          },
          level: { icon: "star", type: "circle" as const },
        },
        typography: {
          body: {
            fontFamily: "IBM Plex Serif",
            fontWeights: ["400"],
            fontSize: 10,
            lineHeight: 1.5,
          },
          heading: {
            fontFamily: "IBM Plex Serif",
            fontWeights: ["600"],
            fontSize: 14,
            lineHeight: 1.5,
          },
        },
        notes: "",
      },
    };

    let lastResumeJson: any = null;
    const renderer = {
      renderResumePdf: vi.fn().mockImplementation(async (args: any) => {
        lastResumeJson = JSON.parse(JSON.stringify(args.resumeJson));
      }),
      getLastResumeJson: () => lastResumeJson,
      clearLastResumeJson: () => {
        lastResumeJson = null;
      },
    };

    return {
      currentPdfRenderer: { value: "latex" as "latex" | "typst" },
      mockProfile: profile,
      mocks: {
        readFile: vi.fn(),
        writeFile: vi.fn(),
        mkdir: vi.fn().mockResolvedValue(undefined),
        access: vi.fn().mockResolvedValue(undefined),
        unlink: vi.fn().mockResolvedValue(undefined),
      },
      mockResumeRenderer: renderer,
    };
  });

// Configure base mock implementations
mocks.readFile.mockResolvedValue(JSON.stringify(mockProfile));
mocks.writeFile.mockResolvedValue(undefined);

vi.mock("fs/promises", async () => {
  return {
    default: mocks,
    ...mocks,
  };
});

vi.mock("node:fs/promises", async () => {
  return {
    default: mocks,
    ...mocks,
  };
});

vi.mock("fs", () => ({
  existsSync: vi.fn().mockReturnValue(true),
  mkdirSync: vi.fn(),
  createWriteStream: vi.fn().mockReturnValue({
    on: vi.fn(),
    write: vi.fn(),
    end: vi.fn(),
  }),
  default: {
    existsSync: vi.fn().mockReturnValue(true),
    mkdirSync: vi.fn(),
    createWriteStream: vi.fn().mockReturnValue({
      on: vi.fn(),
      write: vi.fn(),
      end: vi.fn(),
    }),
  },
}));

vi.mock("node:fs", () => ({
  existsSync: vi.fn().mockReturnValue(true),
  mkdirSync: vi.fn(),
  createWriteStream: vi.fn().mockReturnValue({
    on: vi.fn(),
    write: vi.fn(),
    end: vi.fn(),
  }),
  default: {
    existsSync: vi.fn().mockReturnValue(true),
    mkdirSync: vi.fn(),
    createWriteStream: vi.fn().mockReturnValue({
      on: vi.fn(),
      write: vi.fn(),
      end: vi.fn(),
    }),
  },
}));

vi.mock("../repositories/settings", () => ({
  getSetting: vi.fn().mockImplementation((key: string) => {
    if (key === "pdfRenderer") return Promise.resolve(currentPdfRenderer.value);
    return Promise.resolve(null);
  }),
  getAllSettings: vi.fn().mockResolvedValue({}),
}));

vi.mock("./profile", () => ({
  getProfile: vi.fn().mockResolvedValue(mockProfile),
}));

vi.mock("./projectSelection", () => ({
  pickProjectIdsForJob: vi.fn().mockResolvedValue([]),
}));

vi.mock("./tracer-links", () => ({
  getTracerReadiness: vi.fn().mockResolvedValue({
    status: "ready",
    isPubliclyAvailable: true,
    canEnable: true,
    publicBaseUrl: "https://applyops.example",
    healthUrl: "https://applyops.example/health",
    checkedAt: 1,
    lastSuccessAt: 1,
    reason: null,
  }),
  getApplyOpsPublicAvailability: vi.fn().mockResolvedValue({
    status: "ready",
    isPubliclyAvailable: true,
    publicBaseUrl: "https://applyops.example",
    healthUrl: "https://applyops.example/health",
    checkedAt: 1,
    lastSuccessAt: 1,
    reason: null,
  }),
  resolveTracerPublicBaseUrl: vi
    .fn()
    .mockReturnValue("https://applyops.example"),
  rewriteResumeLinksWithTracer: vi
    .fn()
    .mockResolvedValue({ rewrittenLinks: 0 }),
}));

vi.mock("./resumeProjects", () => ({
  extractProjectsFromProfile: vi
    .fn()
    .mockReturnValue({ catalog: [], selectionItems: [] }),
  resolveResumeProjectsSettings: vi.fn().mockReturnValue({
    resumeProjects: {
      lockedProjectIds: [],
      aiSelectableProjectIds: [],
      maxProjects: 2,
    },
  }),
}));

vi.mock("./resume-renderer", () => ({
  renderResumePdf: mockResumeRenderer.renderResumePdf,
}));

vi.mock("./design-resume", () => ({
  getCurrentDesignResume: vi.fn().mockResolvedValue({
    id: "design-resume-1",
    title: "Resume Studio",
    sourceResumeId: null,
    sourceMode: "v5",
    importedAt: "2026-05-02T00:00:00.000Z",
    updatedAt: "2026-05-02T00:00:00.000Z",
    revision: 1,
    resumeJson: mockProfile,
  }),
}));

describe("PDF Service Skills Validation", () => {
  /** Helper: override the design resume mock to use a custom profile for a single test. */
  function overrideDesignResume(customProfile: any) {
    vi.mocked(getCurrentDesignResume).mockResolvedValueOnce({
      id: "design-resume-1",
      title: "Resume Studio",
      sourceResumeId: null,
      sourceMode: "v5",
      importedAt: "2026-05-02T00:00:00.000Z",
      updatedAt: "2026-05-02T00:00:00.000Z",
      revision: 1,
      resumeJson: customProfile,
    } as any);
  }

  beforeEach(() => {
    vi.clearAllMocks();
    currentPdfRenderer.value = "latex";
    vi.mocked(getProfile).mockResolvedValue(mockProfile as any);
    mockResumeRenderer.clearLastResumeJson();
  });

  it("should add required schema fields (visible, description) to new skills", async () => {
    // AI often returns just name and keywords
    const newSkills = [
      { name: "New Skill", keywords: ["k2"] },
      { name: "Existing Skill", keywords: ["k3", "k4"] }, // Should merge with s1
    ];

    const tailoredContent = { skills: newSkills };

    await generatePdf("job-skills-1", tailoredContent, "Job Desc");

    expect(mockResumeRenderer.renderResumePdf).toHaveBeenCalled();
    const savedResumeJson = mockResumeRenderer.getLastResumeJson();

    const skillItems = savedResumeJson.sections.skills.items;

    // Check "New Skill"
    const newSkill = skillItems.find((s: any) => s.name === "New Skill");
    expect(newSkill).toBeDefined();

    // These are the validations failing in user report:
    expect(newSkill.hidden).toBe(false); // Should default from template
    expect(typeof newSkill.proficiency).toBe("string"); // Should default to ""
    // Optional but good to check
    expect(newSkill.id).toBeDefined();
    // "New Skill" doesn't match any existing item, so falls back to template
    // (the first existing skill "Existing Skill" which has level: 3).
    expect(newSkill.level).toBe(3);

    // Check "Existing Skill" - should preserve existing fields if not overwritten
    const existingSkill = skillItems.find(
      (s: any) => s.name === "Existing Skill",
    );
    expect(existingSkill.hidden).toBe(false);
    expect(existingSkill.proficiency).toBe("");
    expect(existingSkill.level).toBe(3);
    expect(existingSkill.keywords).toEqual(["k3", "k4"]);
  });

  it("should sanitize base resume even if no skills are tailored", async () => {
    const invalidProfile = {
      ...mockProfile,
      sections: {
        ...mockProfile.sections,
        skills: {
          ...mockProfile.sections.skills,
          items: [
            {
              id: "invalid-1",
              hidden: false,
              icon: "",
              name: "Invalid Skill",
              proficiency: "",
              level: 1,
              keywords: [],
            },
          ],
        },
      },
    } as any;
    overrideDesignResume(invalidProfile);

    await generatePdf("job-no-tailor", {}, "Job Desc");

    expect(mockResumeRenderer.renderResumePdf).toHaveBeenCalled();
    const savedResumeJson = mockResumeRenderer.getLastResumeJson();

    const item = savedResumeJson.sections.skills.items[0];

    // Ensure defaults are applied even if we didn't use the tailoring logic block
    expect(item.hidden).toBe(false);
    expect(item.proficiency).toBe("");
    expect(item.id).toBeDefined();
  });

  it("should generate CUID2-compatible IDs for skills without IDs", async () => {
    // Profile with skills missing IDs (common when AI generates them)
    const profileWithoutIds = {
      ...mockProfile,
      sections: {
        ...mockProfile.sections,
        skills: {
          ...mockProfile.sections.skills,
          items: [
            {
              id: "",
              hidden: false,
              icon: "",
              name: "Skill 1",
              proficiency: "",
              level: 1,
              keywords: ["a"],
            },
            {
              id: "",
              hidden: false,
              icon: "",
              name: "Skill 2",
              proficiency: "",
              level: 1,
              keywords: ["b"],
            },
            {
              id: "",
              hidden: false,
              icon: "",
              name: "Skill 3",
              proficiency: "",
              level: 1,
              keywords: ["c"],
            },
          ],
        },
      },
    } as any;
    overrideDesignResume(profileWithoutIds);

    // Pass tailored skills to trigger applyTailoredSkills where createId() is
    // invoked for empty IDs
    const tailoredSkills = [
      { name: "Skill 1", keywords: ["a"] },
      { name: "Skill 2", keywords: ["b"] },
      { name: "Skill 3", keywords: ["c"] },
    ];
    await generatePdf("job-cuid2-test", { skills: tailoredSkills }, "Job Desc");

    expect(mockResumeRenderer.renderResumePdf).toHaveBeenCalled();
    const savedResumeJson = mockResumeRenderer.getLastResumeJson();

    const skillItems = savedResumeJson.sections.skills.items;

    // All skills should have IDs
    skillItems.forEach((skill: any, _index: number) => {
      expect(skill.id).toBeDefined();
      expect(typeof skill.id).toBe("string");
      expect(skill.id.length).toBeGreaterThanOrEqual(20);

      // CUID2 format: starts with a letter, lowercase alphanumeric
      expect(skill.id).toMatch(/^[a-z][a-z0-9]+$/);
    });

    // IDs should be unique
    const ids = skillItems.map((s: any) => s.id);
    const uniqueIds = new Set(ids);
    expect(uniqueIds.size).toBe(ids.length);
  });

  it('should NOT generate IDs like "skill-0" which are invalid CUID2', async () => {
    const profileWithoutIds = {
      ...mockProfile,
      sections: {
        ...mockProfile.sections,
        skills: {
          ...mockProfile.sections.skills,
          items: [
            {
              id: "",
              hidden: false,
              icon: "",
              name: "Skill Without ID",
              proficiency: "",
              level: 1,
              keywords: ["test"],
            },
          ],
        },
      },
    } as any;
    overrideDesignResume(profileWithoutIds);

    // Pass tailored skills to trigger applyTailoredSkills where createId() runs
    const tailoredSkills = [{ name: "Skill Without ID", keywords: ["test"] }];
    await generatePdf(
      "job-no-skill-prefix",
      { skills: tailoredSkills },
      "Job Desc",
    );

    expect(mockResumeRenderer.renderResumePdf).toHaveBeenCalled();
    const savedResumeJson = mockResumeRenderer.getLastResumeJson();

    const skill = savedResumeJson.sections.skills.items[0];

    // ID should NOT be in the old invalid format
    expect(skill.id).not.toMatch(/^skill-\d+$/);

    // Should be valid CUID2 format
    expect(skill.id).toMatch(/^[a-z][a-z0-9]+$/);
  });

  it("should preserve existing valid IDs and not regenerate them", async () => {
    const validCuid2Id = "ck9w4ygzq0000xmn5h0jt7l5c";
    const profileWithValidId = {
      ...mockProfile,
      sections: {
        ...mockProfile.sections,
        skills: {
          ...mockProfile.sections.skills,
          items: [
            {
              id: validCuid2Id,
              hidden: false,
              icon: "",
              name: "Skill With Valid ID",
              proficiency: "",
              level: 1,
              keywords: ["test"],
            },
          ],
        },
      },
    };
    overrideDesignResume(profileWithValidId);

    await generatePdf("job-preserve-id", {}, "Job Desc");

    expect(mockResumeRenderer.renderResumePdf).toHaveBeenCalled();
    const savedResumeJson = mockResumeRenderer.getLastResumeJson();

    const skill = savedResumeJson.sections.skills.items[0];

    // Should preserve the original valid ID
    expect(skill.id).toBe(validCuid2Id);
  });
});
