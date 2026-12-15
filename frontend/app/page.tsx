"use client";

import { ArrowRight, BarChart3, Bot, CheckCircle2, Mic2 } from "lucide-react";

import { SiteHeader } from "@/components/dashboard/sidebar";
import { Button } from "@/components/ui/button";
import { useCurrentUser } from "@/hooks/use-current-user";

const features = [
  { icon: "analysis", title: "실시간 분석", description: "말하는 순간 반복한 단어와 말하기 속도를 분석해요.", href: "/practice" },
  { icon: "feedback", title: "AI 피드백", description: "개인 맞춤형 구체적인 피드백을 받아보세요.", href: "/coach" },
  { icon: "situations", title: "상황별 연습", description: "면접, 발표, 회의 등 상황에 맞는 연습을 시작해요.", href: "/practice?mode=interview" },
  { icon: "growth", title: "성장 리포트", description: "주간·월간 리포트로 한눈에 성장을 확인해요.", href: "/report" },
];

const practiceSteps = [
  {
    number: "01",
    icon: Mic2,
    title: "말하기를 녹음해요",
    description: "음성만 빠르게 녹음하거나 카메라를 켜고 시선과 자세까지 함께 확인해요.",
  },
  {
    number: "02",
    icon: Bot,
    title: "AI 분석을 확인해요",
    description: "반복한 말버릇, 말하기 속도와 전달력, 표정과 자세를 한 화면에서 확인해요.",
  },
  {
    number: "03",
    icon: BarChart3,
    title: "피드백대로 다시 연습해요",
    description: "AI 코치의 제안과 상황별 질문으로 연습하고 성장 리포트에서 변화를 확인해요.",
  },
];

const stories = [
  {
    tag: "말하기 분석",
    quote: "말할 때 버벅거리는 순간들이 많은데 마디마디는 그런 말투를 개선하는 걸 도와주는 것 같아요.",
    name: "마디마디 사용자",
  },
  {
    tag: "성장 리포트",
    quote: "주간 리포트로 변화를 확인하면서 무의식적으로 쓰던 추임새를 알게 되었어요.",
    name: "마디마디 사용자",
  },
  {
    tag: "상황별 연습",
    quote: "주제가 다양해서 어떤 상황에서도 잘 말할 수 있을 거란 자신감이 붙었어요.",
    name: "마디마디 사용자",
  },
];

const plans = [
  {
    name: "베이직",
    price: "0원",
    period: "베타 기간",
    description: "마디마디의 핵심 기능으로 말하기 연습을 시작하는 플랜",
    features: ["음성·영상 분석", "상황별 말하기 연습", "AI 피드백", "주간·월간 성장 리포트"],
    action: "베이직으로 시작하기",
    href: "/signup",
  },
  {
    name: "프로",
    price: "출시 예정",
    period: "정식 출시 후 안내",
    description: "더 깊은 분석과 꾸준한 코칭이 필요한 사용자를 위한 플랜",
    features: ["베이직의 모든 기능", "고급 말하기 분석", "맞춤 훈련 추천", "리포트 장기 보관"],
    action: "베타에서 먼저 시작하기",
    href: "/signup",
    featured: true,
  },
];

function AnalysisExample() {
  return (
    <figure className="madi-example" aria-label="말하기 분석 결과 예시">
      <div className="madi-dots" aria-hidden="true"><i /><i /><i /></div>
      <div className="madi-preview">
        <div>
          <strong>오늘의 연습 점수</strong>
          <div className="madi-score"><span>82</span></div>
        </div>
        <div>
          <strong>가장 많이 사용한 말버릇</strong>
          <dl>
            <div><dt>-음…</dt><dd>8회</dd></div>
            <div><dt>-그…</dt><dd>7회</dd></div>
            <div><dt>-어…</dt><dd>5회</dd></div>
          </dl>
          <div className="madi-recording" aria-hidden="true">
            <span><i /><i /><i /><i /><i /></span>
          </div>
        </div>
      </div>
    </figure>
  );
}

export default function Home() {
  const { user, loading } = useCurrentUser(false);
  return (
    <main id="top" className="site-shell">
      <div className="madi-intro">
        <SiteHeader user={user} loading={loading} />
        <section className="madi-hero" aria-labelledby="hero-title">
          <div>
            <h1 id="hero-title">당신의 말버릇을 분석하고<br />더 나은 말하기 습관을<br />만들어드립니다!</h1>
            <p>AI가 음성을 분석해 불필요한 말과 단어를<br />발견하고 말하기 습관 개선을 돕습니다.</p>
            <div className="madi-actions">
              {user ? <><a href="/dashboard">대시보드</a><a href="/practice">연습 시작</a></> :
                <><a href="/login">로그인</a><a href="/signup">회원 가입</a></>}
            </div>
          </div>
          <AnalysisExample />
        </section>
        <section id="features" className="madi-features" aria-label="핵심 기능">
          {features.map(({ icon, title, description, href }) => (
            <a key={icon} href={href}>
              <i aria-hidden="true" className={`madi-icon ${icon}`} />
              <h2>{title}</h2>
              <p>{description}</p>
            </a>
          ))}
        </section>
      </div>
      <nav className="madi-explore" aria-label="서비스 소개">
        <a href="#features">기능 소개</a><a href="#how-it-works">사용 방법</a>
        <a href="#stories">후기</a><a href="#pricing">요금제</a>
      </nav>

      <section id="how-it-works" className="how-section" aria-labelledby="how-title">
        <div className="section-heading">
          <span>HOW IT WORKS</span>
          <h2 id="how-title">녹음하고, 확인하고, 다시 말해보세요</h2>
          <p>복잡한 설정 없이 세 단계로 말하기 연습을 이어갈 수 있어요.</p>
        </div>
        <div className="step-grid">
          {practiceSteps.map(({ number, icon: Icon, title, description }) => (
            <article key={number} className="step-card">
              <div className="step-card-top">
                <span>{number}</span>
                <div><Icon aria-hidden="true" /></div>
              </div>
              <h3>{title}</h3>
              <p>{description}</p>
            </article>
          ))}
        </div>
      </section>

      <section id="stories" className="story-section" aria-labelledby="story-title">
        <div className="section-heading">
          <span>USER STORIES</span>
          <h2 id="story-title">마디마디 사용자 후기</h2>
          <p>마디마디를 직접 사용해 본 사용자들의 의견입니다.</p>
        </div>
        <div className="story-grid">
          {stories.map(({ tag, quote, name }) => (
            <article key={tag} className="story-card">
              <span>{tag}</span>
              <blockquote>“{quote}”</blockquote>
              <p>{name}</p>
            </article>
          ))}
        </div>
      </section>

      <section id="pricing" className="pricing-section" aria-labelledby="pricing-title">
        <div className="section-heading">
          <span>PLANS</span>
          <h2 id="pricing-title">나에게 맞는 방식으로 시작하세요</h2>
          <p>현재 베타 기간에는 베이직 기능을 이용할 수 있으며, 프로 플랜은 정식 출시와 함께 안내됩니다.</p>
        </div>
        <div className="pricing-grid">
          {plans.map((plan) => (
            <article key={plan.name} className={`pricing-card ${plan.featured ? "is-featured" : ""}`}>
              {plan.featured && <span className="plan-badge">COMING SOON</span>}
              <h3>{plan.name}</h3>
              <div className="plan-price">
                <strong>{plan.price}</strong>
                <span>{plan.period}</span>
              </div>
              <p>{plan.description}</p>
              <ul>
                {plan.features.map((feature) => (
                  <li key={feature}><CheckCircle2 aria-hidden="true" />{feature}</li>
                ))}
              </ul>
              <Button asChild size="lg" className={plan.featured ? "primary-button plan-button" : "plan-button plan-button-outline"}>
                <a href={user ? "/practice" : plan.href}>{user ? "연습 시작하기" : plan.action}<ArrowRight aria-hidden="true" /></a>
              </Button>
            </article>
          ))}
        </div>
      </section>

      <section className="practice-banner">
        <div>
          <span>첫 연습은 1분이면 충분해요</span>
          <h2>완벽하게 말하려고 하지 말고, 일단 말해보세요.</h2>
        </div>
        <Button asChild size="lg" className="light-button">
          <a href={user ? "/practice" : "/signup"}>내 말버릇 확인하기 <ArrowRight /></a>
        </Button>
      </section>

      <footer className="site-footer">
        <a className="madi-brand" href="#top">마디마디</a>
        <p>말 한마디, 몸의 한마디까지. 더 나은 소통을 위한 연습.</p>
        <span>© 2026 마디마디</span>
      </footer>
    </main>
  );
}
