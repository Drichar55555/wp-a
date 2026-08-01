"use client";

import { useEffect, useState } from "react";

export default function BrowseRulesButton() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [open]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="min-h-11 shrink-0 rounded-[var(--radius-btn)] px-2 font-black text-[var(--orange)] transition-colors active:bg-[var(--orange-soft)]"
      >
        查看规则
      </button>

      {open && (
        <div
          className="ow-scrim fixed inset-0 z-50 flex items-center justify-center p-5"
          role="dialog"
          aria-modal="true"
          aria-labelledby="browse-rules-title"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setOpen(false);
          }}
        >
          <div className="ow-modal w-full max-w-xl p-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="ow-kicker">BROWSE</p>
                <h2 id="browse-rules-title" className="mt-2 text-3xl font-black tracking-[-.04em]">浏览规则</h2>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                autoFocus
                aria-label="关闭浏览规则"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--radius-btn)] border-[1.5px] border-[var(--line)] text-3xl font-medium text-[var(--orange)]"
              >
                ×
              </button>
            </div>

            <ol className="mt-7 space-y-3">
              <li className="border-l-[3px] border-[var(--orange)] bg-[var(--paper)] p-4">
                <b>01 · 提交 DAY 1</b>
                <p className="ow-muted mt-1 text-sm leading-6">解锁其他成员的 DAY 1 分区。</p>
              </li>
              <li className="border-l-[3px] border-[var(--orange)] bg-[var(--paper)] p-4">
                <b>02 · 提交 DAY 3</b>
                <p className="ow-muted mt-1 text-sm leading-6">解锁其他成员的 DAY 3 分区。</p>
              </li>
              <li className="border-l-[3px] border-[var(--foreground)] bg-[var(--paper)] p-4">
                <b>03 · 分区独立解锁</b>
                <p className="ow-muted mt-1 text-sm leading-6">只会显示你已经提交过的分区；对方尚未发布时会显示暂无内容。</p>
              </li>
            </ol>

            <button type="button" onClick={() => setOpen(false)} className="ow-btn mt-7">知道了</button>
          </div>
        </div>
      )}
    </>
  );
}
