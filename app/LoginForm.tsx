"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export default function LoginForm({ next }: { next: string | null }) {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState<"password" | "sso" | null>(null);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    setLoading("password");
    try {
      const response = await fetch("/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username, password }) });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        setError(data.error ?? "登录失败，请检查学校账号");
        return;
      }
      router.push(next && next.startsWith("/") && !next.startsWith("//") ? next : "/home");
      router.refresh();
    } catch {
      setError("网络错误，请稍后重试");
    } finally {
      setLoading(null);
    }
  }

  async function handleSchoolEmailLogin() {
    setError("");
    setLoading("sso");
    try {
      const returnTo = next && next.startsWith("/") && !next.startsWith("//") ? next : "/home";
      const response = await fetch(`/api/v1/auth/oidc/start?return_to=${encodeURIComponent(returnTo)}`, {
        method: "GET",
        headers: { Accept: "application/json" },
      });
      const payload: unknown = await response.json().catch(() => null);
      const value = payload && typeof payload === "object" ? payload as Record<string, unknown> : null;
      const errorValue = value?.error && typeof value.error === "object"
        ? value.error as Record<string, unknown>
        : null;
      const dataValue = value?.data && typeof value.data === "object"
        ? value.data as Record<string, unknown>
        : null;
      if (!response.ok || typeof dataValue?.authorizationUrl !== "string") {
        setError(typeof errorValue?.message === "string" ? errorValue.message : "学校邮箱登录暂不可用");
        return;
      }
      window.location.assign(dataValue.authorizationUrl);
    } catch {
      setError("网络错误，请稍后重试");
    } finally {
      setLoading(null);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="mt-8 space-y-3">
      <label className="block"><span className="sr-only">账号</span><input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" placeholder="账号" className="min-h-12 w-full border-[1.5px] border-black px-4 text-base" required /></label>
      <label className="block"><span className="sr-only">密码</span><input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" placeholder="密码" className="min-h-12 w-full border-[1.5px] border-black px-4 text-base" required /></label>
      {error && <p role="alert" className="font-bold text-red-600">{error}</p>}
      <button className="ow-btn" disabled={loading !== null || !username || !password}>{loading === "password" ? "登录中…" : <>账号密码登录 <span aria-hidden="true">→</span></>}</button>
      <div className="flex items-center gap-3 py-2" aria-hidden="true">
        <span className="h-px flex-1 bg-[var(--line)]" />
        <span className="ow-muted text-xs font-bold">或</span>
        <span className="h-px flex-1 bg-[var(--line)]" />
      </div>
      <button type="button" className="ow-btn ow-btn-outline" disabled={loading !== null} onClick={handleSchoolEmailLogin}>
        {loading === "sso" ? "正在前往 Microsoft…" : <>使用学校 Outlook 邮箱登录 <span aria-hidden="true">↗</span></>}
      </button>
    </form>
  );
}
