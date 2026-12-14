"use client";

import { Award, Sparkles, TrendingDown, TrendingUp } from "lucide-react";
import { useEffect, useState } from "react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { WorkspaceError, WorkspaceLayout, WorkspaceLoading } from "@/components/dashboard/workspace-layout";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useCurrentUser } from "@/hooks/use-current-user";
import type { AnalysisSummaryItem, DailyAnalysisPoint } from "@/lib/workspace";

type Period = "week" | "month";
type GrowthReport = {
  period: Period;
  count: number;
  previousCount: number;
  averages: { score: number; fillerCount: number; speakingRate: number };
  previousAverages: { score: number; fillerCount: number; speakingRate: number };
  changes: { score: number; fillerReduction: number; speakingRate: number };
  streakDays: number;
  daily: DailyAnalysisPoint[];
  recent: AnalysisSummaryItem[];
};
type BadgeItem = { id: string; title: string; description: string; target: number; unit: string; progress: number; earned: boolean; earnedAt: number | null };
const seoulMonth = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", timeZone: "Asia/Seoul" });

function monthLabel(value: string) {
  const [year, month] = value.split("-").map(Number);
  return `${year}년 ${month}월`;
}

export default function ReportPage() {
  const { user, loading: userLoading, error: userError } = useCurrentUser();
  const [period, setPeriod] = useState<Period>("week");
  const [selectedMonth, setSelectedMonth] = useState("");
  const [monthList, setMonthList] = useState<string[] | null>();
  const monthParts = seoulMonth.formatToParts();
  const currentMonth = `${monthParts.find(({ type }) => type === "year")?.value}-${monthParts.find(({ type }) => type === "month")?.value}`;
  const month = selectedMonth || currentMonth;
  const monthQuery = period === "month" ? `&month=${month}` : "";
  const request = `period=${period}${monthQuery}`;
  const [result, setResult] = useState<{ request: string; report: GrowthReport | null }>();
  const [badges, setBadges] = useState<BadgeItem[]>([]);

  useEffect(() => {
    if (!user) return;
    const controller = new AbortController();
    fetch("/api/analyses/history/months", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("load_failed");
        const { months } = await response.json() as { months: string[] };
        if (!controller.signal.aborted) setMonthList(months);
      }).catch(() => {
        if (!controller.signal.aborted) setMonthList(null);
      });
    fetch("/api/analyses/badges", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) return;
        const { badges } = await response.json() as { badges: BadgeItem[] };
        if (!controller.signal.aborted) setBadges(badges);
      }).catch(() => {});
    return () => controller.abort();
  }, [user]);

  useEffect(() => {
    if (!user) return;
    const controller = new AbortController();
    fetch(`/api/analyses/report?${request}`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("load_failed");
        const { report } = await response.json() as { report: GrowthReport };
        if (!controller.signal.aborted) setResult({ request, report });
      }).catch(() => {
        if (!controller.signal.aborted) setResult({ request, report: null });
      });
    return () => controller.abort();
  }, [request, user]);

  if (userError) return <WorkspaceError message={userError} />;
  if (userLoading || !user) return <WorkspaceLoading label="성장 리포트를 계산하는 중입니다…" />;

  const periodLabel = period === "week" ? "이번 주" : monthLabel(month);
  const months = [...new Set([currentMonth, ...(monthList ?? [])])].filter((value) => value <= currentMonth).sort().reverse();
  const earnedBadges = badges.filter((badge) => badge.earned).slice(0, 3);

  return (
    <WorkspaceLayout active="report" user={user} eyebrow="GROWTH REPORT" title="성장 리포트" description="저장된 분석 기록을 비교해 말하기 습관의 변화를 보여드립니다.">
      <Tabs value={period} onValueChange={(value) => setPeriod(value as Period)} className="mm-report-tabs">
        <TabsList className="mm-period-tabs"><TabsTrigger value="week">주간 리포트</TabsTrigger><TabsTrigger value="month">월간 리포트</TabsTrigger></TabsList>
      </Tabs>

      {period === "month" && (
        <>
          <label className="history-month-picker">
            <span>리포트 연·월 선택</span>
            <select value={month} disabled={monthList === undefined} onChange={(event) => setSelectedMonth(event.target.value)}>
              {months.map((value) => <option key={value} value={value}>{monthLabel(value)}{value === currentMonth ? " (이번 달)" : ""}</option>)}
            </select>
          </label>
          {monthList === null && <p className="history-intro" role="alert">이전 달 목록을 불러오지 못했습니다. 페이지를 새로고침해 주세요.</p>}
        </>
      )}

      {result?.request !== request ? (
        <section className="mm-card mm-empty-copy mm-report-empty" role="status">성장 리포트를 계산하는 중입니다…</section>
      ) : !result.report ? (
        <section className="mm-card mm-empty-copy mm-report-empty" role="alert">성장 리포트를 불러오지 못했습니다.</section>
      ) : <ReportDetails report={result.report} periodLabel={periodLabel} />}

      <section className="mm-card mm-report-badges">
        <div className="mm-card-heading"><div><span>전체 기간의 성취</span><h2>획득한 배지</h2></div><a href="/badges">전체 배지 보기</a></div>
        {earnedBadges.length > 0 ? (
          <div className="mm-earned-row">{earnedBadges.map((badge, index) => <article key={badge.id}><span className={`mm-mini-medal medal-${index % 3}`}><Award /></span><div><strong>{badge.title}</strong><small>{badge.description}</small></div></article>)}</div>
        ) : (
          <div className="mm-empty-copy"><Award /><span>획득한 배지가 여기에 표시됩니다.</span></div>
        )}
      </section>
    </WorkspaceLayout>
  );
}

function ReportDetails({ report, periodLabel }: { report: GrowthReport; periodLabel: string }) {
  const headline = report.count > 0 && report.previousCount > 0 && report.changes.fillerReduction > 0
    ? `${periodLabel} 말버릇 ${report.changes.fillerReduction}% 감소!`
    : report.count > 0
      ? `${periodLabel} ${report.count}번 연습했어요!`
      : `${periodLabel} 연습 기록이 없어요.`;
  return (
    <>
      <section className="mm-card mm-report-summary">
        <span><Sparkles /> {periodLabel} 요약</span>
        <h2>{headline}</h2>
        <div className="mm-comparison-grid">
          <Comparison label="평균 점수" previous={report.previousAverages.score} current={report.averages.score} unit="점" hasPrevious={report.previousCount > 0} hasCurrent={report.count > 0} />
          <Comparison label="평균 추임새" previous={report.previousAverages.fillerCount} current={report.averages.fillerCount} unit="회" reverse hasPrevious={report.previousCount > 0} hasCurrent={report.count > 0} />
          <Comparison label="말하기 속도" previous={report.previousAverages.speakingRate} current={report.averages.speakingRate} unit="어절/분" hasPrevious={report.previousCount > 0} hasCurrent={report.count > 0} />
        </div>
      </section>

      {report.count > 0 ? (
        <section className="mm-chart-grid mm-report-charts">
          <ReportChart title="말버릇 횟수 변화" data={report.daily} dataKey="fillerCount" color="#f08a72" unit="회" />
          <ReportChart title="말하기 점수 추이" data={report.daily} dataKey="score" color="#6552ed" unit="점" domain={[0, 100]} />
        </section>
      ) : (
        <section className="mm-card mm-empty-copy mm-report-empty"><Sparkles /><span>{periodLabel} 분석 기록이 아직 없습니다. 연습을 완료하면 변화 그래프가 표시됩니다.</span></section>
      )}

    </>
  );
}

function Comparison({ label, previous, current, unit, reverse = false, hasPrevious, hasCurrent }: { label: string; previous: number; current: number; unit: string; reverse?: boolean; hasPrevious: boolean; hasCurrent: boolean }) {
  const comparable = hasPrevious && hasCurrent;
  const improved = comparable && (reverse ? current < previous : current > previous);
  const changeCopy = !hasCurrent
    ? "이번 기간 기록 없음"
    : !hasPrevious
      ? "이전 기록 없음"
      : `${Math.abs(current - previous)}${unit} 변화`;
  return (
    <article><span>{label}</span><strong>{hasPrevious ? previous : "—"}<small>{hasPrevious ? unit : ""}</small><i>→</i>{hasCurrent ? current : "—"}<small>{hasCurrent ? unit : ""}</small></strong><em className={improved ? "is-positive" : ""}>{improved ? <TrendingUp /> : <TrendingDown />}{changeCopy}</em></article>
  );
}

function ReportChart({ title, data, dataKey, color, unit, domain }: { title: string; data: Array<DailyAnalysisPoint | (DailyAnalysisPoint & { score: number })>; dataKey: "fillerCount" | "score"; color: string; unit: string; domain?: [number, number] }) {
  return (
    <article className="mm-card mm-chart-card">
      <div className="mm-card-heading"><div><span>기간별 변화</span><h2>{title}</h2></div></div>
      <div className="mm-chart-wrap">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 10, right: 10, left: -24, bottom: 0 }}>
            <CartesianGrid stroke="#eeeafa" vertical={false} />
            <XAxis dataKey="label" interval="preserveStartEnd" axisLine={false} tickLine={false} tick={{ fill: "#8b879b", fontSize: 11 }} />
            <YAxis domain={domain} axisLine={false} tickLine={false} tick={{ fill: "#aaa5b5", fontSize: 11 }} />
            <Tooltip contentStyle={{ borderRadius: 12, border: "1px solid #e7e2f8" }} formatter={(value) => [`${value}${unit}`, title]} />
            <Line type="monotone" dataKey={dataKey} stroke={color} strokeWidth={3} dot={{ r: 3, fill: color, strokeWidth: 0 }} connectNulls />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </article>
  );
}
