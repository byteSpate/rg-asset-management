"use client"

import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"

import { Heading } from "@/components/ds/heading"
import { CARD } from "@/components/shell/page"
import type { DashboardCharts } from "@/lib/api/types"
import { formatBdt } from "@/lib/money"

const INK = "var(--color-ink-muted)"
const GRID = "var(--color-line)"
const BRAND = "var(--color-brand-strong)"
const DANGER = "var(--color-danger)"
const INFO = "var(--color-info)"

function Panel({ title, note, children, empty }: { title: string; note: string; children: React.ReactNode; empty: boolean }) {
  return (
    <section className={`${CARD} grid gap-2 p-4`}>
      <Heading level="card" as="h2">{title}</Heading>
      <p className="text-xs text-ink-muted">{note}</p>
      {empty ? <p className="py-10 text-center text-sm text-ink-muted">Nothing yet.</p> : <div className="h-56">{children}</div>}
    </section>
  )
}

const axis = { stroke: INK, fontSize: 11, tickLine: false }

/** Management at a glance (02 §2 charts): token colours, so they follow the theme. */
export function ChartsGrid({ c }: { c: DashboardCharts }) {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Panel title="Days per stage" note="Average days a requisition spent at each stage, last 90 days." empty={c.daysPerStage.length === 0}>
        <ResponsiveContainer><BarChart data={c.daysPerStage} layout="vertical" margin={{ left: 24 }}>
          <CartesianGrid stroke={GRID} horizontal={false} /><XAxis type="number" {...axis} /><YAxis type="category" dataKey="stage" width={120} {...axis} />
          <Tooltip formatter={(v: number) => [`${v} days`, "Average"]} /><Bar dataKey="days" fill={BRAND} radius={[0, 4, 4, 0]} />
        </BarChart></ResponsiveContainer>
      </Panel>
      <Panel title="QC by vendor" note="First inspections, last 90 days." empty={c.qcByVendor.length === 0}>
        <ResponsiveContainer><BarChart data={c.qcByVendor}>
          <CartesianGrid stroke={GRID} vertical={false} /><XAxis dataKey="vendor" {...axis} /><YAxis allowDecimals={false} {...axis} />
          <Tooltip /><Legend /><Bar dataKey="passed" name="Passed" stackId="q" fill={BRAND} /><Bar dataKey="failed" name="Failed" stackId="q" fill={DANGER} />
        </BarChart></ResponsiveContainer>
      </Panel>
      <Panel title="Warranties ending" note="Items whose warranty ends, by month." empty={c.warrantiesByMonth.every((m) => m.count === 0)}>
        <ResponsiveContainer><BarChart data={c.warrantiesByMonth}>
          <CartesianGrid stroke={GRID} vertical={false} /><XAxis dataKey="month" {...axis} /><YAxis allowDecimals={false} {...axis} />
          <Tooltip /><Bar dataKey="count" name="Items" fill={INFO} radius={[4, 4, 0, 0]} />
        </BarChart></ResponsiveContainer>
      </Panel>
      {c.purchasesByVendor && (
        <Panel title="Purchases by vendor" note="POs sent, last 90 days (BDT)." empty={c.purchasesByVendor.length === 0}>
          <ResponsiveContainer><BarChart data={c.purchasesByVendor}>
            <CartesianGrid stroke={GRID} vertical={false} /><XAxis dataKey="vendor" {...axis} /><YAxis {...axis} tickFormatter={(v: number) => `${Math.round(v / 1000)}k`} />
            <Tooltip formatter={(v: number) => [formatBdt(v), "Total"]} /><Bar dataKey="total" fill={BRAND} radius={[4, 4, 0, 0]} />
          </BarChart></ResponsiveContainer>
        </Panel>
      )}
    </div>
  )
}
