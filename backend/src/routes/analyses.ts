import { randomUUID } from "node:crypto";
import { raw, Router } from "express";
import { rateLimit } from "express-rate-limit";
import { and, desc, eq, gte, lt, sql } from "drizzle-orm";

import { getCurrentUser, isSameOriginRequest } from "../auth.js";
import { getHistoryMonthBounds } from "../analysis-history.js";
import { evaluateSpeechContent, type ContentEvaluation } from "../content-analysis.js";
import { db } from "../db.js";
import { buildBadges, buildDashboardSummary, buildGrowthReport, getGrowthReportRange } from "../insights.js";
import {
  GeminiConfigurationError,
  GeminiTranscriptionError,
  transcribeKoreanSpeech,
} from "../gemini-transcription.js";
import { parseMotionAnalysis, parseStoredMotionAnalysis, type MotionAnalysisResult } from "../motion-analysis.js";
import { analyses } from "../schema.js";
import { analyzeSpeech, isPracticeType } from "../speech-analysis.js";

export const analysesRouter = Router();

const analyzeRateLimit = rateLimit({
  windowMs: 60_000,
  limit: 5,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "AI 분석 요청이 너무 많습니다. 잠시 후 다시 시도해주세요." },
});

const audioBodyParser = raw({
  type: (req) => {
    const contentType = req.headers["content-type"];
    return typeof contentType === "string" && contentType.toLowerCase().startsWith("audio/");
  },
  limit: "3.5mb",
});

analysesRouter.post("/", analyzeRateLimit, audioBodyParser, async (req, res) => {
  if (!isSameOriginRequest(req)) return res.status(403).json({ error: "허용되지 않은 요청입니다." });
  const user = await getCurrentUser(req);
  if (!user) return res.status(401).json({ error: "로그인이 필요합니다." });

  const durationSeconds = Math.round(Number(singleQueryValue(req.query.durationSeconds)));
  const practiceTypeValue = singleQueryValue(req.query.practiceType);
  const practiceType = isPracticeType(practiceTypeValue) ? practiceTypeValue : "자유 말하기";
  const practicePrompt = practiceType === "자유 말하기"
    ? ""
    : sanitizePracticePrompt(singleQueryValue(req.query.prompt));
  const motion = parseMotionAnalysis(req.query as Record<string, string | string[] | undefined>);
  if (!Number.isFinite(durationSeconds) || durationSeconds < 3 || durationSeconds > 30 * 60) {
    return res.status(400).json({ error: "3초 이상 30분 이하의 연습만 분석할 수 있습니다." });
  }

  const contentType = req.get("content-type") ?? "";
  if (!isSupportedAudioType(contentType) || !Buffer.isBuffer(req.body) || req.body.length === 0) {
    return res.status(415).json({ error: "지원되는 녹음 파일을 전송해주세요." });
  }

  let transcript: string;
  try {
    transcript = await transcribeKoreanSpeech({
      audio: req.body,
      mimeType: contentType,
      context: [practiceType, practicePrompt].filter(Boolean).join(" "),
    });
  } catch (error) {
    if (error instanceof GeminiConfigurationError) {
      console.error("AI analysis is not configured", error.message);
      return res.status(503).json({ error: "AI 분석 기능이 아직 설정되지 않았습니다." });
    }
    if (error instanceof GeminiTranscriptionError) {
      return res.status(error.retryable ? 503 : 502).json({
        error: error.retryable
          ? "AI 음성 서버가 혼잡합니다. 녹음은 유지되어 있으니 잠시 후 다시 분석해주세요."
          : "음성을 분석하지 못했습니다. 녹음 상태를 확인한 뒤 다시 시도해주세요.",
      });
    }
    throw error;
  }

  if (transcript.length < 2 || transcript.length > 20_000) {
    return res.status(422).json({ error: "음성에서 분석할 말을 찾지 못했습니다." });
  }

  try {
    const created = await createAnalysis({
      userId: user.id,
      practiceType,
      practicePrompt,
      transcript,
      durationSeconds,
      motion,
    });
    return res.status(201).json(created);
  } catch (error) {
    console.error("Analysis persistence failed", error);
    return res.status(500).json({ error: "분석 결과를 저장하지 못했습니다. 잠시 후 다시 시도해주세요." });
  }
});

analysesRouter.post("/text", analyzeRateLimit, async (req, res) => {
  if (!isSameOriginRequest(req)) return res.status(403).json({ error: "허용되지 않은 요청입니다." });
  const user = await getCurrentUser(req);
  if (!user) return res.status(401).json({ error: "로그인이 필요합니다." });

  const body = isRecord(req.body) ? req.body : {};
  const durationSeconds = Math.round(Number(body.durationSeconds));
  const practiceTypeValue = typeof body.practiceType === "string" ? body.practiceType : "";
  const practiceType = isPracticeType(practiceTypeValue) ? practiceTypeValue : "자유 말하기";
  const practicePrompt = practiceType === "자유 말하기"
    ? ""
    : sanitizePracticePrompt(typeof body.prompt === "string" ? body.prompt : "");
  const transcript = typeof body.transcript === "string" ? body.transcript.trim().slice(0, 20_000) : "";
  const motion = parseMotionAnalysis(motionQueryFromBody(body.motion));

  if (!Number.isFinite(durationSeconds) || durationSeconds < 3 || durationSeconds > 30 * 60) {
    return res.status(400).json({ error: "3초 이상 30분 이하의 연습만 분석할 수 있습니다." });
  }
  if (transcript.length < 2) {
    return res.status(422).json({ error: "실시간 받아쓰기에서 분석할 말을 찾지 못했습니다." });
  }

  try {
    const created = await createAnalysis({
      userId: user.id,
      practiceType,
      practicePrompt,
      transcript,
      durationSeconds,
      motion,
    });
    return res.status(201).json({ ...created, usedLiveTranscript: true });
  } catch (error) {
    console.error("Live transcript analysis persistence failed", error);
    return res.status(500).json({ error: "받아쓰기 분석 결과를 저장하지 못했습니다. 잠시 후 다시 시도해주세요." });
  }
});

analysesRouter.get("/recent", async (req, res) => {
  const user = await getCurrentUser(req);
  if (!user) return res.status(401).json({ error: "로그인이 필요합니다." });
  const limitValue = singleQueryValue(req.query.limit);
  const requestedLimit = limitValue ? Number(limitValue) : Number.NaN;
  const limit = Number.isInteger(requestedLimit) ? Math.max(1, Math.min(20, requestedLimit)) : 5;
  const records = await selectFeedbackAnalyses()
    .where(eq(analyses.userId, user.id))
    .orderBy(desc(analyses.createdAt))
    .limit(limit);

  return res.json({ analyses: records.map(publicFeedbackAnalysis) });
});

analysesRouter.get("/history/months", async (req, res) => {
  const user = await getCurrentUser(req);
  if (!user) return res.status(401).json({ error: "로그인이 필요합니다." });
  const month = sql<string>`to_char(to_timestamp(${analyses.createdAt} / 1000.0) AT TIME ZONE 'Asia/Seoul', 'YYYY-MM')`;
  const rows = await db.selectDistinct({ month }).from(analyses)
    .where(eq(analyses.userId, user.id))
    .orderBy(desc(month));
  return res.json({ months: rows.map((row) => row.month) });
});

analysesRouter.get("/history", async (req, res) => {
  const user = await getCurrentUser(req);
  if (!user) return res.status(401).json({ error: "로그인이 필요합니다." });
  const bounds = getHistoryMonthBounds(singleQueryValue(req.query.month));
  const pageSize = 20;
  const page = req.query.page === undefined ? 1 : Number(singleQueryValue(req.query.page));
  const offset = (page - 1) * pageSize;
  if (!bounds || !Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(offset)) {
    return res.status(400).json({ error: "조회할 연·월 또는 페이지가 올바르지 않습니다." });
  }
  const records = await selectFeedbackAnalyses()
    .where(and(eq(analyses.userId, user.id), gte(analyses.createdAt, bounds.start), lt(analyses.createdAt, bounds.end)))
    .orderBy(desc(analyses.createdAt), desc(analyses.id))
    .limit(pageSize + 1)
    .offset(offset);
  return res.json({
    analyses: records.slice(0, pageSize).map(publicFeedbackAnalysis),
    hasNextPage: records.length > pageSize,
  });
});

function selectFeedbackAnalyses() {
  return db.select({
    id: analyses.id,
    practiceType: analyses.practiceType,
    transcript: analyses.transcript,
    durationSeconds: analyses.durationSeconds,
    wordCount: analyses.wordCount,
    fillerCount: analyses.fillerCount,
    fillerDetails: analyses.fillerDetails,
    speakingRate: analyses.speakingRate,
    score: analyses.score,
    feedback: analyses.feedback,
    motionMetrics: analyses.motionMetrics,
    createdAt: analyses.createdAt,
  }).from(analyses);
}

analysesRouter.get("/summary", async (req, res) => {
  const user = await getCurrentUser(req);
  if (!user) return res.status(401).json({ error: "로그인이 필요합니다." });
  const records = await loadAnalysisHistory(user.id);
  return res.json({ summary: buildDashboardSummary(records) });
});

analysesRouter.get("/report", async (req, res) => {
  const user = await getCurrentUser(req);
  if (!user) return res.status(401).json({ error: "로그인이 필요합니다." });
  const period = singleQueryValue(req.query.period) === "month" ? "month" : "week";
  if (period === "month") {
    const bounds = getHistoryMonthBounds(singleQueryValue(req.query.month));
    const now = Date.now();
    if (req.query.month !== undefined && (!bounds || bounds.start > now)) {
      return res.status(400).json({ error: "조회할 연·월이 올바르지 않습니다." });
    }
    const range = getGrowthReportRange(period, bounds?.start, now);
    const records = await selectAnalysisSnapshots()
      .where(and(eq(analyses.userId, user.id), gte(analyses.createdAt, range.previousStart), lt(analyses.createdAt, range.currentEnd)))
      .orderBy(desc(analyses.createdAt), desc(analyses.id));
    return res.json({ report: buildGrowthReport(records, period, range) });
  }
  const records = await loadAnalysisHistory(user.id);
  return res.json({ report: buildGrowthReport(records, period) });
});

analysesRouter.get("/badges", async (req, res) => {
  const user = await getCurrentUser(req);
  if (!user) return res.status(401).json({ error: "로그인이 필요합니다." });
  const records = await loadAnalysisHistory(user.id);
  return res.json({ badges: buildBadges(records) });
});

async function loadAnalysisHistory(userId: string) {
  return selectAnalysisSnapshots().where(eq(analyses.userId, userId)).orderBy(desc(analyses.createdAt)).limit(1_000);
}

function selectAnalysisSnapshots() {
  return db.select({
    id: analyses.id,
    practiceType: analyses.practiceType,
    durationSeconds: analyses.durationSeconds,
    wordCount: analyses.wordCount,
    fillerCount: analyses.fillerCount,
    fillerDetails: analyses.fillerDetails,
    speakingRate: analyses.speakingRate,
    score: analyses.score,
    motionMetrics: analyses.motionMetrics,
    createdAt: analyses.createdAt,
  }).from(analyses);
}

async function createAnalysis(input: {
  userId: string;
  practiceType: string;
  practicePrompt: string;
  transcript: string;
  durationSeconds: number;
  motion: MotionAnalysisResult | null;
}) {
  const speechResult = analyzeSpeech(input.transcript, input.durationSeconds);
  let contentEvaluation: ContentEvaluation | null = null;
  if (input.practicePrompt) {
    try {
      contentEvaluation = await evaluateSpeechContent({
        practiceType: input.practiceType,
        prompt: input.practicePrompt,
        transcript: input.transcript,
      });
    } catch (error) {
      console.error("Content relevance evaluation skipped", error instanceof Error ? error.message : error);
    }
  }

  const expectsContentEvaluation = Boolean(input.practicePrompt);
  const score = combinedScore(speechResult.score, input.motion, contentEvaluation, expectsContentEvaluation);
  const summary = overallSummary(score, contentEvaluation, expectsContentEvaluation);
  const result = {
    ...speechResult,
    summary,
    speechScore: speechResult.score,
    score,
    motion: input.motion,
    contentEvaluation,
  };
  const id = randomUUID();
  const createdAt = Date.now();
  const [previous] = await db.select({
    id: analyses.id,
    createdAt: analyses.createdAt,
    score: analyses.score,
    fillerCount: analyses.fillerCount,
    speakingRate: analyses.speakingRate,
    motionMetrics: analyses.motionMetrics,
    feedback: analyses.feedback,
  }).from(analyses).where(and(
    eq(analyses.userId, input.userId),
    eq(analyses.practiceType, input.practiceType),
  )).orderBy(desc(analyses.createdAt)).limit(1);

  await db.insert(analyses).values({
    id,
    userId: input.userId,
    practiceType: input.practiceType,
    transcript: input.transcript,
    durationSeconds: input.durationSeconds,
    wordCount: result.wordCount,
    fillerCount: result.fillerCount,
    fillerDetails: JSON.stringify(result.fillerDetails),
    speakingRate: result.speakingRate,
    score: result.score,
    feedback: JSON.stringify({
      summary: result.summary,
      speechScore: result.speechScore,
      goodPoints: result.goodPoints,
      improvements: result.improvements,
      prompt: input.practicePrompt || null,
      contentEvaluation,
    }),
    motionMetrics: input.motion ? JSON.stringify(input.motion) : null,
    createdAt,
  });
  const comparison = previous
    ? buildAnalysisComparison(previous, result, input.practiceType)
    : null;
  return {
    analysis: {
      id,
      practiceType: input.practiceType,
      transcript: input.transcript,
      durationSeconds: input.durationSeconds,
      createdAt,
      ...result,
    },
    comparison,
  };
}

function publicFeedbackAnalysis(record: {
  id: string;
  practiceType: string;
  transcript: string;
  durationSeconds: number;
  wordCount: number;
  fillerCount: number;
  fillerDetails: string;
  speakingRate: number;
  score: number;
  feedback: string;
  motionMetrics: string | null;
  createdAt: number;
}) {
  const stored = parseStoredFeedback(record.feedback);
  const recalculatedSpeech = analyzeSpeech(record.transcript, record.durationSeconds);
  return {
    id: record.id,
    practiceType: record.practiceType,
    transcript: record.transcript,
    durationSeconds: record.durationSeconds,
    wordCount: record.wordCount,
    fillerCount: record.fillerCount,
    fillerDetails: parseStoredFillerDetails(record.fillerDetails),
    speakingRate: record.speakingRate,
    score: record.score,
    summary: stored.summary || recalculatedSpeech.summary,
    speechScore: stored.speechScore ?? recalculatedSpeech.score,
    goodPoints: stored.goodPoints.length > 0 ? stored.goodPoints : recalculatedSpeech.goodPoints,
    improvements: stored.improvements.length > 0 ? stored.improvements : recalculatedSpeech.improvements,
    scenarioPrompt: stored.prompt,
    contentEvaluation: stored.contentEvaluation,
    motion: parseStoredMotionAnalysis(record.motionMetrics),
    createdAt: record.createdAt,
  };
}

function singleQueryValue(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function isSupportedAudioType(value: string): boolean {
  const mimeType = value.split(";", 1)[0]?.trim().toLowerCase();
  return [
    "audio/webm",
    "audio/ogg",
    "audio/mpeg",
    "audio/mp3",
    "audio/mp4",
    "audio/m4a",
    "audio/x-m4a",
    "audio/wav",
    "audio/x-wav",
  ].includes(mimeType);
}

type PreviousAnalysis = {
  id: string;
  createdAt: number;
  score: number;
  fillerCount: number;
  speakingRate: number;
  motionMetrics: string | null;
  feedback: string;
};

type CurrentAnalysis = {
  score: number;
  fillerCount: number;
  speakingRate: number;
  motion: MotionAnalysisResult | null;
  contentEvaluation: ContentEvaluation | null;
};

type ComparisonMetric = {
  key: string;
  label: string;
  before: number;
  after: number;
  unit: string;
  delta: number;
  improved: boolean | null;
};

function buildAnalysisComparison(previous: PreviousAnalysis, current: CurrentAnalysis, practiceType: string) {
  const previousMotion = parseStoredMotionAnalysis(previous.motionMetrics);
  const previousContent = parseStoredContentEvaluation(previous.feedback);
  const metrics: ComparisonMetric[] = [
    comparisonMetric("score", "종합 점수", previous.score, current.score, "점", "higher"),
    comparisonMetric("fillerCount", "추임새", previous.fillerCount, current.fillerCount, "회", "lower"),
    comparisonMetric("speakingRate", "말하기 속도", previous.speakingRate, current.speakingRate, "어절/분", "target"),
  ];

  if (previousMotion && current.motion) {
    metrics.push(
      comparisonMetric("motionScore", "영상 점수", previousMotion.score, current.motion.score, "점", "higher"),
      comparisonMetric("eyeContactRate", "카메라 응시", previousMotion.eyeContactRate, current.motion.eyeContactRate, "%", "higher"),
      comparisonMetric("postureRate", "상체 정렬", previousMotion.postureRate, current.motion.postureRate, "%", "higher"),
    );
    if (previousMotion.expressionScore !== null && current.motion.expressionScore !== null) {
      metrics.push(comparisonMetric(
        "expressionScore",
        "표정 자연스러움",
        previousMotion.expressionScore,
        current.motion.expressionScore,
        "점",
        "higher",
      ));
    }
  }
  if (previousContent && current.contentEvaluation) {
    metrics.push(comparisonMetric(
      "contentScore",
      "내용 적합성",
      previousContent.score,
      current.contentEvaluation.score,
      "점",
      "higher",
    ));
  }

  const improvedCount = metrics.filter((metric) => metric.improved === true).length;
  const summary = improvedCount >= 3
    ? `직전 ${practiceType} 연습보다 ${improvedCount}개 지표가 좋아졌어요.`
    : improvedCount > 0
      ? `직전 ${practiceType} 연습보다 좋아진 지표가 있어요. 다음 목표도 함께 확인해보세요.`
      : `직전 ${practiceType} 연습과 비교한 결과예요. 변화가 필요한 지표를 다음 연습 목표로 잡아보세요.`;

  return {
    previousId: previous.id,
    previousCreatedAt: previous.createdAt,
    practiceType,
    summary,
    metrics,
  };
}

function comparisonMetric(
  key: string,
  label: string,
  before: number,
  after: number,
  unit: string,
  direction: "higher" | "lower" | "target",
): ComparisonMetric {
  const delta = after - before;
  let improved: boolean | null;
  if (delta === 0) improved = null;
  else if (direction === "higher") improved = delta > 0;
  else if (direction === "lower") improved = delta < 0;
  else {
    const target = 125;
    const beforeDistance = Math.abs(before - target);
    const afterDistance = Math.abs(after - target);
    improved = beforeDistance === afterDistance ? null : afterDistance < beforeDistance;
  }
  return { key, label, before, after, unit, delta, improved };
}

function sanitizePracticePrompt(value: string): string {
  return value.trim().replace(/\s+/g, " ").slice(0, 300);
}

function combinedScore(
  speechScore: number,
  motion: MotionAnalysisResult | null,
  content: ContentEvaluation | null,
  expectsContentEvaluation = false,
): number {
  if (content && motion) {
    const weighted = Math.round(speechScore * 0.3 + content.score * 0.45 + motion.score * 0.25);
    return applyContentScoreCeiling(weighted, content);
  }
  if (content) {
    const weighted = Math.round(speechScore * 0.45 + content.score * 0.55);
    return applyContentScoreCeiling(weighted, content);
  }
  if (expectsContentEvaluation) {
    const deliveryScore = motion ? Math.round(speechScore * 0.7 + motion.score * 0.3) : speechScore;
    return Math.min(70, deliveryScore);
  }
  if (motion) return Math.round(speechScore * 0.7 + motion.score * 0.3);
  return speechScore;
}

function applyContentScoreCeiling(score: number, content: ContentEvaluation): number {
  if (content.dimensions?.questionRelevance !== undefined && content.dimensions.questionRelevance < 30) {
    return Math.min(score, 49);
  }
  if (content.dimensions?.logicalCoherence !== undefined && content.dimensions.logicalCoherence < 30) {
    return Math.min(score, 54);
  }
  if (content.score < 50) return Math.min(score, 64);
  return score;
}

function overallSummary(score: number, content: ContentEvaluation | null, expectsContentEvaluation = false): string {
  if (expectsContentEvaluation && !content) return "전달 방식은 분석했지만 AI 내용 평가는 일시적으로 제외됐어요. 잠시 후 다시 연습하면 주제 적합성과 개연성도 함께 확인할 수 있어요.";
  if (content && content.score < 50) return "말하기 습관과 함께 질문에 직접 답하는 구성을 보완해보세요.";
  if (score >= 85) return content
    ? "내용과 전달 방식이 모두 안정적이었어요. 지금의 흐름을 유지해보세요."
    : "말하기 습관과 전달 방식이 안정적이었어요. 지금의 흐름을 유지해보세요.";
  if (score >= 70) return "전체 흐름은 좋아요. 가장 낮은 지표 하나를 골라 다음 연습에서 다듬어보세요.";
  return "추임새, 내용 구성과 움직임을 하나씩 조절하면 전달력이 빠르게 좋아질 수 있어요.";
}

function parseStoredContentEvaluation(value: string): ContentEvaluation | null {
  return parseStoredFeedback(value).contentEvaluation;
}

function parseStoredFeedback(value: string): {
  summary: string;
  speechScore: number | null;
  goodPoints: string[];
  improvements: string[];
  prompt: string | null;
  contentEvaluation: ContentEvaluation | null;
} {
  try {
    const parsed = JSON.parse(value) as unknown;
    if (!isRecord(parsed)) throw new Error("Invalid stored feedback");
    return {
      summary: cleanStoredText(parsed.summary, 300),
      speechScore: nullableScore(parsed.speechScore),
      goodPoints: storedStringList(parsed.goodPoints, 4),
      improvements: storedStringList(parsed.improvements, 4),
      prompt: cleanStoredText(parsed.prompt, 400) || null,
      contentEvaluation: parseStoredContentObject(parsed.contentEvaluation),
    };
  } catch {
    return {
      summary: "",
      speechScore: null,
      goodPoints: [],
      improvements: [],
      prompt: null,
      contentEvaluation: null,
    };
  }
}

function parseStoredContentObject(value: unknown): ContentEvaluation | null {
  if (!isRecord(value)) return null;
  const score = nullableScore(value.score);
  if (score === null) return null;
  const rawDimensions = isRecord(value.dimensions) ? value.dimensions : null;
  const dimensions = rawDimensions ? {
    questionRelevance: nullableScore(rawDimensions.questionRelevance) ?? score,
    logicalCoherence: nullableScore(rawDimensions.logicalCoherence) ?? score,
    situationalFit: nullableScore(rawDimensions.situationalFit) ?? score,
    specificity: nullableScore(rawDimensions.specificity) ?? score,
  } : undefined;
  return {
    score,
    summary: cleanStoredText(value.summary, 300),
    goodPoints: storedStringList(value.goodPoints, 3),
    improvements: storedStringList(value.improvements, 4),
    dimensions,
  };
}

function parseStoredFillerDetails(value: string): Record<string, number> {
  try {
    const parsed = JSON.parse(value) as unknown;
    if (!isRecord(parsed)) return {};
    return Object.fromEntries(Object.entries(parsed).flatMap(([key, count]) => {
      return typeof count === "number" && Number.isFinite(count) && count > 0
        ? [[key, Math.round(count)]]
        : [];
    }));
  } catch {
    return {};
  }
}

function motionQueryFromBody(value: unknown): Record<string, string | undefined> {
  if (!isRecord(value)) return {};
  const asString = (key: string) => typeof value[key] === "number" ? String(value[key]) : undefined;
  return {
    motionSampleCount: asString("sampleCount"),
    facePresenceRate: asString("facePresenceRate"),
    eyeContactRate: asString("eyeContactRate"),
    postureRate: asString("postureRate"),
    stabilityScore: asString("stabilityScore"),
    smileRate: asString("smileRate"),
    tenseExpressionRate: asString("tenseExpressionRate"),
    expressionVariationScore: asString("expressionVariationScore"),
    shoulderTiltEvents: asString("shoulderTiltEvents"),
    headTurnEvents: asString("headTurnEvents"),
  };
}

function nullableScore(value: unknown): number | null {
  const score = Number(value);
  return Number.isFinite(score) ? Math.max(0, Math.min(100, Math.round(score))) : null;
}

function storedStringList(value: unknown, limit: number): string[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    const text = cleanStoredText(item, 240);
    return text ? [text] : [];
  }).slice(0, limit);
}

function cleanStoredText(value: unknown, limit: number): string {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ").slice(0, limit) : "";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
