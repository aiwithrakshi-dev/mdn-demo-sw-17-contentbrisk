import { eq } from "drizzle-orm";
import {
  activityLog,
  appMeta,
  approvals,
  batches,
  brands,
  clients,
  files,
  members,
  niches,
  reelComments,
  reelStageData,
  reels,
  schedules,
  topics,
  users,
  workspaces,
} from "../drizzle/schema";
import { addDays, brandCompletion, mondayOf, stageDate, todayStr } from "../shared/stages";
import { hashPassword } from "./auth";
import { db } from "./db";
import { brandRootFolder, reelStageFolder } from "./services/library";

const SEED_VERSION = "1";
export const DEMO_PASSWORD = "Demo@1234";

const MEDIA = {
  voiceover: { url: "/manus-storage/voiceover-kannada_513160d6.mp3", name: "voiceover-kannada.mp3", mimeType: "audio/mpeg", size: 72769, type: "audio" as const },
  presenter: { url: "/manus-storage/presenter-heygen_4dcaffdc.mp4", name: "presenter-heygen.mp4", mimeType: "video/mp4", size: 64275, type: "video" as const },
  demo: { url: "/manus-storage/demo-notebooklm_106454b7.mp4", name: "demo-notebooklm.mp4", mimeType: "video/mp4", size: 504651, type: "video" as const },
  roughCut: { url: "/manus-storage/roughcut-v1_d3a7cee0.mp4", name: "roughcut-v1.mp4", mimeType: "video/mp4", size: 83527, type: "video" as const },
};

const insertId = (r: unknown) => Number((r as { insertId: number }).insertId);

export async function runSeed() {
  const d = await db();
  const done = await d.select().from(appMeta).where(eq(appMeta.k, "seed_version")).limit(1);
  if (done[0]?.v === SEED_VERSION) return;
  const existingDemo = await d.select().from(users).where(eq(users.email, "demo@contentbrisk.app")).limit(1);
  if (existingDemo[0]) {
    await d.insert(appMeta).values({ k: "seed_version", v: SEED_VERSION }).onDuplicateKeyUpdate({ set: { v: SEED_VERSION } });
    return;
  }
  console.log("[seed] seeding demo studio…");
  const pw = await hashPassword(DEMO_PASSWORD);
  const mk = async (name: string, email: string) => insertId((await d.insert(users).values({ name, email, passwordHash: pw }))[0]);
  const adminId = await mk("Rakshith K", "demo@contentbrisk.app");
  const producerId = await mk("Priya Shetty", "producer@contentbrisk.app");
  const editorId = await mk("Kiran Rao", "editor@contentbrisk.app");
  const clientId = await mk("Anita Desai", "client@contentbrisk.app");

  const wsId = insertId((await d.insert(workspaces).values({ name: "MDN Studio", ownerId: adminId }))[0]);
  await d.update(users).set({ currentWorkspaceId: wsId }).where(eq(users.id, adminId));
  for (const id of [producerId, editorId, clientId]) await d.update(users).set({ currentWorkspaceId: wsId }).where(eq(users.id, id));

  const brandDefs = [
    {
      name: "AI with Rakshith – Kannada",
      logoUrl: "/seed/rakshith-kannada.svg",
      colors: { primary: "#FF5B2E", secondary: "#111318", accent: "#FFD166" },
      fonts: { heading: "Noto Sans Kannada", body: "Plus Jakarta Sans" },
      language: "Kannada" as const,
      platforms: ["Instagram", "YouTube"],
      audience: "Kannada-speaking students, small-business owners and working professionals in Karnataka who want practical AI tool tips.",
      tone: "Friendly, energetic, practical — like a tech-savvy elder brother",
      description: "Daily Kannada Reels that demo one AI tool at a time, in under 60 seconds, with a clear takeaway.",
      niches: [
        { name: "AI tools in Kannada", instructions: "Focus on free or freemium AI tools that work well for Kannada speakers. Prefer tools with a visual demo. Avoid crypto and stock tips." },
        { name: "AI news explainers", instructions: "Explain this week's biggest AI launches simply, with what it means for Karnataka's students and creators." },
      ],
    },
    {
      name: "AI with Rakshith – Global",
      logoUrl: "/seed/rakshith-global.svg",
      colors: { primary: "#1F6FEB", secondary: "#0B0C0E", accent: "#FF5B2E" },
      fonts: { heading: "Plus Jakarta Sans", body: "Inter" },
      language: "English" as const,
      platforms: ["Instagram", "YouTube", "LinkedIn", "X"],
      audience: "Global English-speaking creators, founders and knowledge workers curious about AI productivity.",
      tone: "Crisp, confident, no hype",
      description: "English short-form explainers on AI productivity tools and workflows.",
      niches: [{ name: "AI productivity tools", instructions: "Workflow-first: show how a tool saves 30+ minutes a week. Cite the official source." }],
    },
    {
      name: "AI with Panchami",
      logoUrl: null,
      colors: { primary: "#8B5CF6", secondary: "#111318", accent: "#F472B6" },
      fonts: { heading: "Poppins", body: "Plus Jakarta Sans" },
      language: "Hindi" as const,
      platforms: ["Instagram"],
      audience: "Hindi-speaking college students preparing for exams and placements.",
      tone: null,
      description: "AI study hacks for students, in Hindi.",
      niches: [
        { name: "AI for students", instructions: "Study, notes, exam prep and placement prep with AI. Keep it ethical — no cheating tools." },
        { name: "AI career tips", instructions: "Resume, interview practice and LinkedIn with AI tools." },
      ],
    },
    {
      name: "MDN Creatives",
      logoUrl: "/seed/mdn-creatives.svg",
      colors: { primary: "#111318", secondary: "#FF5B2E", accent: "#F5F5F4" },
      fonts: { heading: "Space Grotesk", body: "Plus Jakarta Sans" },
      language: "English" as const,
      platforms: ["Instagram", "LinkedIn", "YouTube"],
      audience: "Designers, agencies and brand teams adopting generative AI.",
      tone: "Design-literate, inspiring, precise",
      description: "Agency channel showcasing generative design and AI video workflows.",
      niches: [
        { name: "AI for designers", instructions: "Image generation, brand kits and design-system automation. Show before/after." },
        { name: "Generative video", instructions: "AI video tools (Runway, Veo, Kling, HeyGen) — focus on client-ready results." },
      ],
    },
  ];

  const brandIds: number[] = [];
  for (const b of brandDefs) {
    const { niches: ns, ...values } = b;
    const id = insertId((await d.insert(brands).values({ ...values, workspaceId: wsId, profileComplete: brandCompletion(values).percent }))[0]);
    brandIds.push(id);
    for (const n of ns) await d.insert(niches).values({ brandId: id, ...n });
    await brandRootFolder(id);
  }
  const kannadaId = brandIds[0];

  await d.insert(members).values([
    { workspaceId: wsId, userId: adminId, role: "admin", brandIds: null },
    { workspaceId: wsId, userId: producerId, role: "producer", brandIds: brandIds },
    { workspaceId: wsId, userId: editorId, role: "editor", brandIds: brandIds },
    { workspaceId: wsId, userId: clientId, role: "client", brandIds: [kannadaId] },
  ]);
  await d.insert(clients).values({
    workspaceId: wsId,
    company: "Rakshith Media LLP",
    contactName: "Anita Desai",
    contactEmail: "client@contentbrisk.app",
    brandIds: [kannadaId],
    userId: clientId,
  });

  /* ---------------------------------------------- seed batch: this week */
  const weekStart = mondayOf(todayStr());
  const batchId = insertId((await d.insert(batches).values({ brandId: kannadaId, weekStart }))[0]);

  const seedTopics = [
    { title: "NotebookLM can now turn your notes into Kannada audio summaries", url: "https://notebooklm.google.com/", publisher: "Google NotebookLM", hook: "ನಿಮ್ಮ ನೋಟ್ಸ್ ಈಗ ಪಾಡ್‌ಕಾಸ್ಟ್ ಆಗುತ್ತೆ!" },
    { title: "Gemini in Google Sheets: write formulas by just asking", url: "https://workspace.google.com/products/sheets/", publisher: "Google Workspace", hook: "Excel formula ನೆನಪಿಡೋ ಅವಶ್ಯಕತೆ ಇಲ್ಲ!" },
    { title: "ElevenLabs now speaks Kannada — clone your voice in minutes", url: "https://elevenlabs.io/", publisher: "ElevenLabs", hook: "ನಿಮ್ಮದೇ ಧ್ವನಿಯಲ್ಲಿ AI ಮಾತಾಡುತ್ತೆ!" },
    { title: "Perplexity for students: research with real citations", url: "https://www.perplexity.ai/", publisher: "Perplexity", hook: "Google ಬಿಟ್ಟು ಇದನ್ನ ಟ್ರೈ ಮಾಡಿ!" },
    { title: "Canva Magic Design: a full Instagram post from one line", url: "https://www.canva.com/magic-design/", publisher: "Canva", hook: "ಒಂದೇ ಲೈನ್, ಪೂರ್ತಿ ಪೋಸ್ಟ್ ರೆಡಿ!" },
    { title: "HeyGen avatars: make a talking video without a camera", url: "https://www.heygen.com/", publisher: "HeyGen", hook: "ಕ್ಯಾಮೆರಾ ಇಲ್ಲದೆ ವಿಡಿಯೋ ಮಾಡೋದು ಹೇಗೆ?" },
    { title: "ChatGPT voice mode as your spoken-English coach", url: "https://chatgpt.com/", publisher: "OpenAI", hook: "ಇಂಗ್ಲಿಷ್ ಮಾತಾಡೋಕೆ ಭಯನಾ? ಇದನ್ನ ನೋಡಿ!" },
  ];
  const topicIds: number[] = [];
  for (const [i, t] of seedTopics.entries()) {
    topicIds.push(
      insertId(
        (
          await d.insert(topics).values({
            brandId: kannadaId,
            runId: null,
            title: t.title,
            whyTrending: `${t.publisher} is being widely shared by Indian creators this week.`,
            hook: t.hook,
            sources: [{ title: `${t.publisher} — official page`, url: t.url, publisher: t.publisher }],
            factCheck: "verified",
            factCheckNote: "Checked against the official product page.",
            score: 92 - i * 3,
            status: "picked",
            origin: "seed",
          })
        )[0],
      ),
    );
  }

  // [currentStage, status]
  const plan: [number, "scheduled" | "approved" | "on_track" | "changes_requested"][] = [
    [7, "scheduled"],
    [7, "approved"],
    [6, "on_track"],
    [5, "changes_requested"],
    [4, "on_track"],
    [3, "on_track"],
    [2, "on_track"],
  ];
  const assignees = [[producerId, editorId], [producerId, editorId], [editorId], [editorId], [editorId, producerId], [producerId], [producerId]];

  for (let i = 0; i < 7; i++) {
    const t = seedTopics[i];
    const [stage, status] = plan[i];
    const reelId = insertId(
      (
        await d.insert(reels).values({
          batchId,
          brandId: kannadaId,
          topicId: topicIds[i],
          title: t.title,
          currentStage: stage,
          assigneeIds: assignees[i],
          status,
          position: i,
        })
      )[0],
    );
    const reel = { id: reelId, title: t.title };
    const shotList = [
      { line: t.hook, visual: "Presenter close-up, bold Kannada title card" },
      { line: "ಮೊದಲು ವೆಬ್‌ಸೈಟ್ ಓಪನ್ ಮಾಡಿ", visual: "Screen recording: opening the tool" },
      { line: "ಒಂದು ಪ್ರಾಂಪ್ಟ್ ಟೈಪ್ ಮಾಡಿ", visual: "Screen recording: typing the prompt" },
      { line: "ಫಲಿತಾಂಶ ನೋಡಿ!", visual: "Result reveal with zoom" },
    ];
    const addFile = async (s: number, m: (typeof MEDIA)[keyof typeof MEDIA]) => {
      const folderId = await reelStageFolder(kannadaId, weekStart, reel, s);
      const fid = insertId(
        (
          await d.insert(files).values({ brandId: kannadaId, folderId, reelId, stage: s, name: m.name, mimeType: m.mimeType, type: m.type, size: m.size, url: m.url, uploadedBy: s >= 4 ? editorId : producerId })
        )[0],
      );
      return { url: m.url, name: m.name, fileId: fid, mimeType: m.mimeType };
    };

    const stageFields: Record<number, Record<string, unknown>> = {
      1: { topic: t.title, sources: `${t.publisher} — official page\n${t.url}`, factCheckNotes: "Feature confirmed on the official product page; free tier available in India.", hook: t.hook },
    };
    if (stage >= 2 || i === 6) {
      stageFields[2] = {
        script: `${t.hook}\nಇವತ್ತು ನಾವು ${t.publisher} ಬಗ್ಗೆ ತಿಳ್ಕೊಳ್ಳೋಣ. ಇದು ಸಂಪೂರ್ಣ ಉಚಿತ ಮತ್ತು ತುಂಬಾ ಸುಲಭ.\nಮೊದಲು ವೆಬ್‌ಸೈಟ್ ಓಪನ್ ಮಾಡಿ, ಒಂದು ಪ್ರಾಂಪ್ಟ್ ಟೈಪ್ ಮಾಡಿ, ಫಲಿತಾಂಶ ನೋಡಿ!\nಇಂತಹ ಇನ್ನಷ್ಟು ಟಿಪ್ಸ್‌ಗಾಗಿ ಫಾಲೋ ಮಾಡಿ.`,
        hook: t.hook,
        takeaway: `${t.publisher} saves you time — try it today for free.`,
        shotList,
      };
    }
    if (stage >= 4) stageFields[3] = { voiceover: await addFile(3, MEDIA.voiceover), presenter: await addFile(3, MEDIA.presenter) };
    if (stage >= 5) {
      const demo = await addFile(4, MEDIA.demo);
      stageFields[4] = { clips: [{ media: demo, shotIndex: 1, note: "Opening the tool" }, { media: demo, shotIndex: 2, note: "Typing the prompt" }] };
    }
    if (stage >= 6 && status !== "changes_requested") stageFields[5] = { roughCut: await addFile(5, MEDIA.roughCut) };
    if (status === "changes_requested") stageFields[5] = { roughCut: await addFile(5, MEDIA.roughCut) };
    if (stage >= 6 && status !== "changes_requested") {
      stageFields[6] = {
        captions: `${t.hook}\nಇವತ್ತು ನಾವು ${t.publisher} ಬಗ್ಗೆ ತಿಳ್ಕೊಳ್ಳೋಣ.\nಫಾಲೋ ಮಾಡಿ!`,
        checklist: { pronunciation: true, demoAccuracy: true, captions: true },
      };
    }
    if (stage === 7) {
      const date = i === 0 ? addDays(weekStart, 6) : addDays(weekStart, 7);
      stageFields[7] = status === "scheduled" ? { date, platforms: ["Instagram", "YouTube"], commentQuestions: [{ text: "Does NotebookLM work offline?", sentToBacklog: false }] } : { commentQuestions: [] };
    }

    for (let s = 1; s <= 7; s++) {
      const f = stageFields[s];
      if (!f && s > stage) continue;
      const isDone = s < stage || (s === 7 && status === "scheduled");
      const doneBy = s >= 4 && s <= 6 ? editorId : s === 6 ? adminId : producerId;
      await d.insert(reelStageData).values({
        reelId,
        stage: s,
        fields: f ?? {},
        done: isDone,
        doneBy: isDone ? (s === 6 ? clientId : doneBy) : null,
        doneAt: isDone ? new Date(stageDate(weekStart, s) + "T12:00:00Z") : null,
      });
    }
    if (stage === 7) {
      await d.insert(approvals).values({ reelId, reviewerId: clientId, decision: "approved", comment: "Looks great — pronunciation is spot on." });
    }
    if (status === "scheduled") {
      await d.insert(schedules).values({ reelId, brandId: kannadaId, date: (stageFields[7] as { date: string }).date, platforms: ["Instagram", "YouTube"] });
    }
    if (status === "changes_requested") {
      const comment = "The demo section is too fast — slow down the prompt typing and add a zoom on the result.";
      await d.insert(approvals).values({ reelId, reviewerId: clientId, decision: "changes_requested", comment });
      await d.insert(reelComments).values({ reelId, userId: clientId, stage: 6, body: `Requested changes: ${comment}` });
    }
    await d.insert(activityLog).values({ workspaceId: wsId, brandId: kannadaId, userId: producerId, action: `created Reel “${t.title}” from Trending`, entity: "reel", entityId: reelId, reelId });
  }

  // A few backlog topics with real official sources.
  const backlog = [
    { title: "Google Lens translates Kannada signboards instantly", url: "https://lens.google/", publisher: "Google Lens", score: 78 },
    { title: "Microsoft Copilot free in Edge: summarize any web page", url: "https://www.microsoft.com/en-in/microsoft-copilot", publisher: "Microsoft", score: 74 },
    { title: "Meta AI on WhatsApp: what Indian users can do with it", url: "https://www.meta.ai/", publisher: "Meta AI", score: 71 },
  ];
  for (const b of backlog) {
    await d.insert(topics).values({
      brandId: kannadaId,
      runId: null,
      title: b.title,
      whyTrending: `${b.publisher} is trending among Indian users this month.`,
      hook: "ಇದು ನಿಮಗೆ ಗೊತ್ತಿತ್ತಾ?",
      sources: [{ title: `${b.publisher} — official page`, url: b.url, publisher: b.publisher }],
      factCheck: "verified",
      factCheckNote: "Checked against the official product page.",
      score: b.score,
      status: "backlog",
      origin: "seed",
    });
  }

  await d.insert(activityLog).values([
    { workspaceId: wsId, brandId: null, userId: adminId, action: "created the studio “MDN Studio”", entity: "workspace", entityId: wsId },
    { workspaceId: wsId, brandId: kannadaId, userId: adminId, action: `created the batch for the week of ${weekStart}`, entity: "batch", entityId: batchId },
  ]);

  await d.insert(appMeta).values({ k: "seed_version", v: SEED_VERSION }).onDuplicateKeyUpdate({ set: { v: SEED_VERSION } });
  console.log("[seed] done");
}
