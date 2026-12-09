/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import React, { useMemo, useState } from "react";
import {
	Line,
	XAxis,
	YAxis,
	CartesianGrid,
	Tooltip,
	ResponsiveContainer,
	ReferenceLine,
	ReferenceDot,
	LineChart as RechartsLineChart,
} from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ChartData, MetricConfig, ProcedureData } from "@/types/patient";
import { format } from "date-fns";
import {
	Syringe,
	Zap,
	Scissors,
	Activity,
	Eye,
	Droplets,
	ScanLine,
	Calendar,
	AlertCircle,
} from "lucide-react";
import { convertNumericToSnellen } from "@/lib/utils/vision-utils";

interface LineChartProps {
	reData?: ChartData;
	leData?: ChartData;
	beData?: ChartData;
	data?: ChartData;
	metrics?: MetricConfig[];
	showVA?: boolean;
	showIOP?: boolean;
	showCMT?: boolean;
	showProcedures?: boolean;
	selectedEye?: "BE" | "RE" | "LE";
	hideCardWrapper?: boolean;
	onProcedureClick?: (date: string) => void;
}

// Helper to safely format dates without throwing
function formatDateSafe(dateStr?: string, formatStr: string = "dd MMM yyyy"): string {
	if (!dateStr) return "—";
	try {
		const d = new Date(dateStr);
		if (isNaN(d.getTime())) return dateStr;
		return format(d, formatStr);
	} catch {
		return dateStr;
	}
}

// Format numeric LogMAR value into standard clinical Snellen rating
function formatVATick(v: number): string {
	if (v >= 1.45) return "6/6";
	if (v >= 1.15 && v <= 1.25) return "6/12";
	if (v >= 0.85 && v <= 0.95) return "6/24";
	if (v >= 0.45 && v <= 0.55) return "6/60";
	if (v >= -0.15 && v <= 0.15) return "CF";
	if (v <= -0.5) return "HM";
	return convertNumericToSnellen(v);
}

export function LineChart({
	reData: rawREData,
	leData: rawLEData,
	beData: rawBEData,
	data: fallbackData,
	showVA = true,
	showIOP = true,
	showCMT = true,
	showProcedures = true,
	selectedEye = "BE",
	hideCardWrapper = true,
	onProcedureClick,
}: LineChartProps) {
	const reSource = rawREData || fallbackData || { procedures: [], visualAcuityData: [], iopData: [], cmtData: [] };
	const leSource = rawLEData || fallbackData || { procedures: [], visualAcuityData: [], iopData: [], cmtData: [] };
	const beSource = rawBEData || { procedures: [], visualAcuityData: [], iopData: [], cmtData: [] };

	const [hoveredProcedure, setHoveredProcedure] = useState<{
		proc: ProcedureData & { eyeTag: "RE" | "LE" | "BE"; position: number; offsetIndex: number };
		x: number;
		y: number;
	} | null>(null);
	const [hoveredChartDate, setHoveredChartDate] = useState<string | null>(null);

	// Chronologically sorted distinct date list across all eyes & modalities
	const chartDateStrings = useMemo(() => {
		return Array.from(
			new Set([
				...reSource.visualAcuityData.map((d) => d.x),
				...reSource.iopData.map((d) => d.x),
				...reSource.cmtData.map((d) => d.x),
				...reSource.procedures.map((d) => d.date),
				...leSource.visualAcuityData.map((d) => d.x),
				...leSource.iopData.map((d) => d.x),
				...leSource.cmtData.map((d) => d.x),
				...leSource.procedures.map((d) => d.date),
				...beSource.visualAcuityData.map((d) => d.x),
				...beSource.iopData.map((d) => d.x),
				...beSource.cmtData.map((d) => d.x),
				...beSource.procedures.map((d) => d.date),
			])
		)
			.filter((d) => d && !isNaN(new Date(d).getTime()))
			.sort((a, b) => new Date(a).getTime() - new Date(b).getTime());
	}, [reSource, leSource, beSource]);

	// Combined procedures with laterality tags
	const combinedProcedures = useMemo(() => {
		const procs: Array<ProcedureData & { eyeTag: "RE" | "LE" | "BE" }> = [];
		reSource.procedures.forEach((p) => procs.push({ ...p, eyeTag: "RE" }));
		leSource.procedures.forEach((p) => procs.push({ ...p, eyeTag: "LE" }));
		beSource.procedures.forEach((p) => procs.push({ ...p, eyeTag: "BE" }));
		return procs.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
	}, [reSource, leSource, beSource]);

	// Filtered procedures based on eye filter
	const activeProcedures = useMemo(() => {
		if (selectedEye === "RE") return combinedProcedures.filter((p) => p.eyeTag === "RE" || p.eyeTag === "BE");
		if (selectedEye === "LE") return combinedProcedures.filter((p) => p.eyeTag === "LE" || p.eyeTag === "BE");
		return combinedProcedures;
	}, [combinedProcedures, selectedEye]);

	// Position procedure icons along the horizontal timeline with overlap offsetting
	const positionedProcedures = useMemo(() => {
		if (!activeProcedures.length || !chartDateStrings.length) return [];

		const n = chartDateStrings.length;
		const chartTimes = chartDateStrings.map((d) => new Date(d).getTime());

		const getProcedurePosition = (dateStr: string): number => {
			if (n === 1) return 50;
			const exactIdx = chartDateStrings.indexOf(dateStr);
			if (exactIdx !== -1) {
				return (exactIdx / (n - 1)) * 100;
			}
			const t = new Date(dateStr).getTime();
			if (t <= chartTimes[0]) return 0;
			if (t >= chartTimes[n - 1]) return 100;
			for (let i = 0; i < n - 1; i++) {
				if (t >= chartTimes[i] && t <= chartTimes[i + 1]) {
					const frac = (t - chartTimes[i]) / (chartTimes[i + 1] - chartTimes[i]);
					return ((i + frac) / (n - 1)) * 100;
				}
			}
			return 100;
		};

		const procs = activeProcedures
			.map((proc) => ({
				...proc,
				position: getProcedurePosition(proc.date),
				offsetIndex: 0,
			}))
			.sort((a, b) => a.position - b.position);

		const OVERLAP_THRESHOLD = 3;
		for (let i = 0; i < procs.length; i++) {
			let maxOffsetInRange = 0;
			for (let j = 0; j < i; j++) {
				if (Math.abs(procs[i].position - procs[j].position) < OVERLAP_THRESHOLD) {
					maxOffsetInRange = Math.max(maxOffsetInRange, procs[j].offsetIndex + 1);
				}
			}
			procs[i].offsetIndex = maxOffsetInRange;
		}

		return procs;
	}, [activeProcedures, chartDateStrings]);

	// Unified dataset containing all tracks to synchronize crosshairs and tooltips
	const unifiedData = useMemo(() => {
		if (!chartDateStrings.length) return [];

		return chartDateStrings.map((date, idx) => {
			const reVA = reSource.visualAcuityData.find((d) => d.x === date) || beSource.visualAcuityData.find((d) => d.x === date);
			const leVA = leSource.visualAcuityData.find((d) => d.x === date) || beSource.visualAcuityData.find((d) => d.x === date);

			const reIOP = reSource.iopData.find((d) => d.x === date) || beSource.iopData.find((d) => d.x === date);
			const leIOP = leSource.iopData.find((d) => d.x === date) || beSource.iopData.find((d) => d.x === date);

			const reCMT = reSource.cmtData.find((d) => d.x === date) || beSource.cmtData.find((d) => d.x === date);
			const leCMT = leSource.cmtData.find((d) => d.x === date) || beSource.cmtData.find((d) => d.x === date);

			const procsOnDate = activeProcedures.filter((p) => p.date === date);

			return {
				date,
				visitIndex: idx + 1,
				reVA: reVA?.yNumeric ?? null,
				reVALabel: reVA?.y ?? null,
				reVASph: reVA?.sph ?? null,
				leValue: leVA?.yNumeric ?? null,
				leVALabel: leVA?.y ?? null,
				leVASph: leVA?.sph ?? null,
				reIOP: reIOP?.y ?? null,
				leIOP: leIOP?.y ?? null,
				reCMT: reCMT?.y ?? null,
				leCMT: leCMT?.y ?? null,
				procedures: procsOnDate,
				hasProcedure: procsOnDate.length > 0,
			};
		});
	}, [chartDateStrings, reSource, leSource, beSource, activeProcedures]);

	// Calculate clinical Y ranges
	const allVA = unifiedData
		.flatMap((d) => [selectedEye !== "LE" ? d.reVA : null, selectedEye !== "RE" ? d.leValue : null])
		.filter((v): v is number => v != null);

	const allIOP = unifiedData
		.flatMap((d) => [selectedEye !== "LE" ? d.reIOP : null, selectedEye !== "RE" ? d.leIOP : null])
		.filter((v): v is number => v != null);

	const allCMT = unifiedData
		.flatMap((d) => [selectedEye !== "LE" ? d.reCMT : null, selectedEye !== "RE" ? d.leCMT : null])
		.filter((v): v is number => v != null);

	// VA range
	const minVA = allVA.length ? Math.min(...allVA) : 0.2;
	const maxVA = allVA.length ? Math.max(...allVA) : 1.5;
	const vaMin = Math.min(0.0, Math.floor(minVA * 2) / 2);
	const vaMax = Math.max(1.5, Math.ceil(maxVA * 2) / 2);
	const vaTicks = [0.0, 0.5, 0.9, 1.2, 1.5].filter((t) => t >= vaMin - 0.05 && t <= vaMax + 0.05);

	// IOP range
	const maxIOP = allIOP.length ? Math.max(...allIOP) : 22;
	const minIOP = allIOP.length ? Math.min(...allIOP) : 8;
	const iopMin = Math.max(0, Math.min(6, Math.floor(minIOP / 4) * 4));
	const iopMax = Math.max(26, Math.ceil((maxIOP + 2) / 4) * 4);

	// CMT range
	const maxCMT = allCMT.length ? Math.max(...allCMT) : 320;
	const cmtMin = 0;
	const cmtMax = Math.max(450, Math.ceil((maxCMT + 40) / 100) * 100);

	// Geometry standards to guarantee 100% pixel-aligned vertical gridlines
	const YAXIS_WIDTH = 68;
	const CHART_HEIGHT = 145;
	const SYNC_ID = "clinicalMetricsTrendSync";
	const BASE_MARGIN = { top: 8, right: 30, left: 8, bottom: 4 };

	// Determine which visible chart is at the bottom to render the date X-Axis
	const isBottomMost = (metric: "VA" | "IOP" | "CMT") => {
		if (metric === "CMT") return true;
		if (metric === "IOP") return !showCMT;
		if (metric === "VA") return !showCMT && !showIOP;
		return false;
	};

	// Reusable metric block renderer for both chart tooltips and procedure hover tooltips
	const renderMetricBlock = (item: (typeof unifiedData)[number], metric: "VA" | "IOP" | "CMT") => {
		if (metric === "VA") {
			return (
				<div className="p-1.5 rounded-md bg-muted/30 border border-border/40 space-y-0.5">
					<div className="flex items-center justify-between text-[10px] text-muted-foreground font-semibold">
						<span className="flex items-center gap-1">
							<Eye className="w-3 h-3 text-primary" /> Visual Acuity (BCVA)
						</span>
					</div>
					<div className="flex items-center justify-between text-[11px] font-mono">
						{(selectedEye === "BE" || selectedEye === "RE") && (
							<div className="flex items-center gap-1 text-sky-700 dark:text-sky-400 font-bold">
								<span>RE:</span>
								<span>{item.reVALabel || (item.reVA != null ? convertNumericToSnellen(item.reVA) : "—")}</span>
								{item.reVASph && <span className="text-[9px] font-normal text-muted-foreground">({item.reVASph})</span>}
							</div>
						)}
						{selectedEye === "BE" && <span className="text-muted-foreground/30">|</span>}
						{(selectedEye === "BE" || selectedEye === "LE") && (
							<div className="flex items-center gap-1 text-purple-700 dark:text-purple-400 font-bold">
								<span>LE:</span>
								<span>{item.leVALabel || (item.leValue != null ? convertNumericToSnellen(item.leValue) : "—")}</span>
								{item.leVASph && <span className="text-[9px] font-normal text-muted-foreground">({item.leVASph})</span>}
							</div>
						)}
					</div>
				</div>
			);
		}

		if (metric === "IOP") {
			return (
				<div className="p-1.5 rounded-md bg-muted/30 border border-border/40 space-y-0.5">
					<div className="flex items-center justify-between text-[10px] text-muted-foreground font-semibold">
						<span className="flex items-center gap-1">
							<Droplets className="w-3 h-3 text-primary" /> IOP
						</span>
						<span className="text-[9px] text-muted-foreground font-medium">Safe: 10–21 mmHg</span>
					</div>
					<div className="flex items-center justify-between text-[11px] font-mono">
						{(selectedEye === "BE" || selectedEye === "RE") && (
							<div
								className={`flex items-center gap-1 font-bold ${
									item.reIOP && item.reIOP > 21
										? "text-[#b45a62] dark:text-rose-400"
										: "text-sky-700 dark:text-sky-400"
								}`}
							>
								<span>RE:</span>
								<span>{item.reIOP != null ? `${item.reIOP} mmHg` : "—"}</span>
								{item.reIOP && item.reIOP > 21 && (
									<AlertCircle className="w-2.5 h-2.5 text-[#b45a62] dark:text-rose-400 ml-0.5" />
								)}
							</div>
						)}
						{selectedEye === "BE" && <span className="text-muted-foreground/30">|</span>}
						{(selectedEye === "BE" || selectedEye === "LE") && (
							<div
								className={`flex items-center gap-1 font-bold ${
									item.leIOP && item.leIOP > 21
										? "text-[#b45a62] dark:text-rose-400"
										: "text-purple-700 dark:text-purple-400"
								}`}
							>
								<span>LE:</span>
								<span>{item.leIOP != null ? `${item.leIOP} mmHg` : "—"}</span>
								{item.leIOP && item.leIOP > 21 && (
									<AlertCircle className="w-2.5 h-2.5 text-[#b45a62] dark:text-rose-400 ml-0.5" />
								)}
							</div>
						)}
					</div>
				</div>
			);
		}

		return (
			<div className="p-1.5 rounded-md bg-muted/30 border border-border/40 space-y-0.5">
				<div className="flex items-center justify-between text-[10px] text-muted-foreground font-semibold">
					<span className="flex items-center gap-1">
						<ScanLine className="w-3 h-3 text-primary" /> Macular Thickness (CMT)
					</span>
					{/* <span className="text-[9px] text-muted-foreground font-medium">Normal: ≤ 280 µm</span> */}
				</div>
				<div className="flex items-center justify-between text-[11px] font-mono">
					{(selectedEye === "BE" || selectedEye === "RE") && (
						<div
							className={`flex items-center gap-1 font-bold ${
								item.reCMT && item.reCMT > 280
									? "text-primary dark:text-[#2990d8]"
									: "text-sky-700 dark:text-sky-400"
							}`}
						>
							<span>RE:</span>
							<span>{item.reCMT != null ? `${item.reCMT} µm` : "—"}</span>
							{item.reCMT && item.reCMT > 280 && (
								<span className="text-[9px] font-medium text-[#b45a62] dark:text-rose-400 ml-0.5">(Edema)</span>
							)}
						</div>
					)}
					{selectedEye === "BE" && <span className="text-muted-foreground/30">|</span>}
					{(selectedEye === "BE" || selectedEye === "LE") && (
						<div
							className={`flex items-center gap-1 font-bold ${
								item.leCMT && item.leCMT > 280
									? "text-primary dark:text-[#2990d8]"
									: "text-purple-700 dark:text-purple-400"
							}`}
						>
							<span>LE:</span>
							<span>{item.leCMT != null ? `${item.leCMT} µm` : "—"}</span>
							{item.leCMT && item.leCMT > 280 && (
								<span className="text-[9px] font-medium text-[#b45a62] dark:text-rose-400 ml-0.5">(Edema)</span>
							)}
						</div>
					)}
				</div>
			</div>
		);
	};

	// Unified clinical tooltip
	const UnifiedTrendTooltip = ({
		active,
		label,
		metric,
	}: {
		active?: boolean;
		label?: string;
		metric: "VA" | "IOP" | "CMT";
	}) => {
		if (!active || !label) return null;
		const item = unifiedData.find((d) => d.date === label);
		if (!item) return null;

		return (
			<div className="bg-popover/98 backdrop-blur-md border border-border/80 rounded-xl shadow-xl p-3 text-xs min-w-[260px] max-w-[340px] z-50 animate-in fade-in-0 duration-150">
				{/* Header: Date + Visit number */}
				<div className="flex items-center justify-between border-b border-border/60 pb-1.5 mb-2">
					<div className="flex items-center gap-1.5">
						<Calendar className="w-3.5 h-3.5 text-primary" />
						<span className="font-bold text-foreground text-xs">
							{formatDateSafe(item.date, "dd MMM yyyy")}
						</span>
					</div>
					<span className="text-[10px] font-semibold text-muted-foreground bg-muted/60 px-1.5 py-0.5 rounded">
						Visit #{item.visitIndex} of {unifiedData.length}
					</span>
				</div>

				{/* Metric Value (only the hovered chart's metric) */}
				<div className="space-y-1.5">
					{renderMetricBlock(item, metric)}
				</div>
			</div>
		);
	};

	const handleProcedureMouseEnter = (
		e: React.MouseEvent<HTMLDivElement>,
		proc: (typeof positionedProcedures)[number]
	) => {
		const target = e.currentTarget;
		const rect = target.getBoundingClientRect();
		const containerRect = target.closest(".procedures-overlay")?.getBoundingClientRect();
		if (!containerRect) return;

		setHoveredProcedure({
			proc,
			x: rect.left - containerRect.left + rect.width / 2,
			y: rect.top - containerRect.top,
		});
	};

	const hoveredVisitItem = hoveredProcedure
		? unifiedData.find((d) => d.date === hoveredProcedure.proc.date) || null
		: null;

	const hoveredChartProcs = useMemo(() => {
		if (hoveredProcedure || !hoveredChartDate || !showProcedures) return [];
		return positionedProcedures.filter((p) => p.date === hoveredChartDate);
	}, [hoveredProcedure, hoveredChartDate, showProcedures, positionedProcedures]);

	const hoveredChartVisitItem = hoveredChartProcs.length > 0
		? unifiedData.find((d) => d.date === hoveredChartDate) || null
		: null;

	if (!unifiedData.length) {
		return (
			<div className="p-8 text-center text-muted-foreground text-xs italic bg-muted/20 rounded-lg border border-border/60">
				No longitudinal visual metric observations recorded.
			</div>
		);
	}

	const chartTracks: Array<{
		id: "VA" | "IOP" | "CMT";
		label: string;
		visible: boolean;
		reKey: "reVA" | "reIOP" | "reCMT";
		leKey: "leValue" | "leIOP" | "leCMT";
		domain: [number, number];
		ticks?: number[];
		tickFormatter: (v: number) => string;
	}> = [
		{
			id: "VA",
			label: "BCVA",
			visible: showVA,
			reKey: "reVA",
			leKey: "leValue",
			domain: [vaMin, vaMax],
			ticks: vaTicks,
			tickFormatter: formatVATick,
		},
		{
			id: "IOP",
			label: "IOP",
			visible: showIOP,
			reKey: "reIOP",
			leKey: "leIOP",
			domain: [iopMin, iopMax],
			tickFormatter: (v) => `${v}`,
		},
		{
			id: "CMT",
			label: "CMT",
			visible: showCMT,
			reKey: "reCMT",
			leKey: "leCMT",
			domain: [cmtMin, cmtMax],
			tickFormatter: (v) => `${v}`,
		},
	];

	const visibleTracks = chartTracks.filter((t) => t.visible);

	const content = (
		<div className="select-none rounded-xl border border-border/80 bg-card shadow-xs overflow-visible">
			{/* Unified Section Header */}
			<div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 bg-slate-50/80 dark:bg-slate-900/60 border-b border-border/70 text-xs rounded-t-xl">
				<div className="flex items-center gap-2">
					<Activity className="w-3.5 h-3.5 text-primary" />
					<span className="font-bold text-foreground">Visual Acuity, IOP, and CMT Trends</span>
				</div>
				<div className="flex items-center gap-3 text-[11px]">
					{(selectedEye === "BE" || selectedEye === "RE") && (
						<span className="flex items-center gap-1.5 text-foreground font-semibold">
							<span className="w-3 h-0.5 bg-sky-600 rounded-full inline-block" /> RE (Right Eye)
						</span>
					)}
					{(selectedEye === "BE" || selectedEye === "LE") && (
						<span className="flex items-center gap-1.5 text-foreground font-semibold">
							<span className="w-3 h-0.5 bg-purple-600 border-b border-dashed rounded-full inline-block" /> LE (Left Eye)
						</span>
					)}
				</div>
			</div>

			{/* Unified Plot Area with Procedure Icons Overlay */}
			<div className="relative px-2 pt-3 pb-2 overflow-visible">
				{/* Procedures Icon Overlay above the timeline */}
				{showProcedures && positionedProcedures.length > 0 && (
					<div
						className="procedures-overlay relative h-[28px] z-50 mb-1"
						style={{
							marginLeft: `${BASE_MARGIN.left + YAXIS_WIDTH}px`,
							marginRight: `${BASE_MARGIN.right}px`,
						}}
					>
						{positionedProcedures.map((procedure, idx) => {
							const Icon =
								procedure.type === "injection"
									? Syringe
									: procedure.type === "laser"
									? Zap
									: procedure.type === "surgery"
									? Scissors
									: Activity;
							return (
								<div
									key={`${procedure.date}-${procedure.name}-${idx}`}
									role="button"
									tabIndex={0}
									className="absolute top-0.5 cursor-pointer transition-transform hover:scale-125 p-1 rounded-full hover:bg-muted/70"
									style={{
										left: `calc(${procedure.position}% + ${procedure.offsetIndex * 18}px)`,
										transform: "translateX(-50%)",
									}}
									onClick={() => onProcedureClick?.(procedure.date)}
									onKeyDown={(e) => {
										if (e.key === "Enter" || e.key === " ") {
											e.preventDefault();
											onProcedureClick?.(procedure.date);
										}
									}}
									onMouseEnter={(e) => handleProcedureMouseEnter(e, procedure)}
									onMouseLeave={() => setHoveredProcedure(null)}
								>
									<Icon
										className="w-4 h-4"
										style={{ color: procedure.color || "#0284c7" }}
									/>
								</div>
							);
						})}

						{/* Procedure Hover Tooltip (shown on icon hover OR when hovering a chart date with procedures) */}
						{(hoveredProcedure || hoveredChartProcs.length > 0) && (() => {
							const activeProcs = hoveredProcedure ? [hoveredProcedure.proc] : hoveredChartProcs;
							const firstProc = activeProcs[0];
							const activeVisit = hoveredProcedure ? hoveredVisitItem : hoveredChartVisitItem;
							const pos = firstProc.position;
							const transformStyle =
								pos > 65
									? pos > 85
										? "translateX(calc(-100% - 12px)) translateY(-2px)"
										: "translateX(14px) translateY(-2px)"
									: pos < 18
									? "translateX(14px) translateY(-2px)"
									: "translateX(calc(-100% - 14px)) translateY(-2px)";

							return (
								<div
									className="absolute pointer-events-none z-50 animate-in fade-in-0 zoom-in-95 duration-150"
									style={{
										left: hoveredProcedure ? `${hoveredProcedure.x}px` : `${pos}%`,
										top: hoveredProcedure ? `${hoveredProcedure.y}px` : "0px",
										transform: transformStyle,
									}}
								>
									<div
										className="bg-popover/98 backdrop-blur-md border border-border/80 rounded-xl shadow-xl p-2.5 text-xs min-w-[200px] max-w-[300px] space-y-1.5"
										style={{
											borderLeft: `4px solid ${firstProc.color || "#0284c7"}`,
										}}
									>
										<div className="text-[10px] text-muted-foreground flex items-center justify-between gap-2 border-b border-border/50 pb-1">
											<span className="flex items-center gap-1">
												<Calendar className="w-3 h-3 text-primary shrink-0" />
												<span>{formatDateSafe(firstProc.date, "dd MMM yyyy")}</span>
											</span>
											{activeVisit && (
												<span className="bg-muted/60 px-1.5 py-0.2 rounded font-semibold">
													Visit #{activeVisit.visitIndex}
												</span>
											)}
										</div>
										<div className="space-y-1">
											{activeProcs.map((proc, pIdx) => (
												<div key={pIdx} className="flex items-start justify-between gap-2">
													<span className="font-bold text-foreground text-xs break-words">
														{proc.name}
													</span>
													<span
														className={`px-1.5 py-0.5 rounded text-[9px] font-bold shrink-0 ${
															proc.eyeTag === "RE"
																? "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300"
																: proc.eyeTag === "LE"
																? "bg-purple-100 text-purple-800 dark:bg-purple-950 dark:text-purple-300"
																: "bg-muted text-foreground"
														}`}
													>
														{proc.eyeTag}
													</span>
												</div>
											))}
										</div>
									</div>
								</div>
							);
						})()}
					</div>
				)}

				{/* Stacked Synchronized VA, IOP, and CMT Curves inside the same section */}
				{visibleTracks.length === 0 ? (
					<div className="h-[220px] flex items-center justify-center text-xs text-muted-foreground">
						Please enable at least one metric (BCVA, IOP, or CMT) to view the trend curves.
					</div>
				) : (
					<div className="space-y-0">
						{visibleTracks.map((track) => {
							const bottomMost = isBottomMost(track.id);
							const hoveredREVal = hoveredVisitItem ? (hoveredVisitItem[track.reKey] as number | null) : null;
							const hoveredLEVal = hoveredVisitItem ? (hoveredVisitItem[track.leKey] as number | null) : null;
							const trackHasHoveredValue = hoveredREVal != null || hoveredLEVal != null;

							return (
								<div key={track.id} className="relative">
									{hoveredProcedure && hoveredVisitItem && trackHasHoveredValue && (
										<div
											className="absolute top-2 z-30 pointer-events-none"
											style={{
												left: `calc(${BASE_MARGIN.left + YAXIS_WIDTH}px + (100% - ${BASE_MARGIN.left + YAXIS_WIDTH + BASE_MARGIN.right}px) * ${hoveredProcedure.proc.position / 100})`,
												transform:
													hoveredProcedure.proc.position > 65
														? "translateX(calc(-100% - 12px))"
														: "translateX(12px)",
											}}
										>
											<UnifiedTrendTooltip
												active={true}
												label={hoveredProcedure.proc.date}
												metric={track.id}
											/>
										</div>
									)}
									<ResponsiveContainer width="100%" height={CHART_HEIGHT}>
										<RechartsLineChart
											syncId={SYNC_ID}
											data={unifiedData}
											onMouseMove={(state: any) => {
												const nextLabel = typeof state?.activeLabel === "string" ? state.activeLabel : null;
												if (nextLabel !== hoveredChartDate) {
													setHoveredChartDate(nextLabel);
												}
											}}
											onMouseLeave={() => setHoveredChartDate(null)}
											margin={
												bottomMost
													? { ...BASE_MARGIN, bottom: 22 }
													: BASE_MARGIN
											}
										>
											<CartesianGrid strokeDasharray="3 3" opacity={0.25} />
											<XAxis
												dataKey="date"
												hide={!bottomMost}
												tickFormatter={(date) => formatDateSafe(date, "MMM yy")}
												tick={{ fontSize: 10, fill: "currentColor" }}
												interval="preserveStartEnd"
											/>
											<YAxis
												width={YAXIS_WIDTH}
												domain={track.domain}
												ticks={track.ticks}
												tick={{ fontSize: 10, fill: "currentColor" }}
												tickFormatter={track.tickFormatter}
											/>
											<Tooltip
												allowEscapeViewBox={{ x: true, y: true }}
												wrapperStyle={{ zIndex: 100, pointerEvents: "none" }}
												content={(props: any) => <UnifiedTrendTooltip {...props} metric={track.id} />}
											/>

											{/* Subtle vertical milestone lines for procedures */}
											{showProcedures &&
												unifiedData
													.filter((d) => d.hasProcedure)
													.map((d) => (
														<ReferenceLine
															key={`proc-${track.id}-${d.date}`}
															x={d.date}
															stroke="#818cf8"
															strokeDasharray="2 2"
															strokeWidth={1}
															strokeOpacity={0.5}
														/>
													))}

											{/* Active vertical crosshair when hovering a procedure icon */}
											{hoveredProcedure && (
												<ReferenceLine
													x={hoveredProcedure.proc.date}
													stroke="#94a3b8"
													strokeWidth={1.5}
												/>
											)}

											{/* Right Eye Line (Sky Blue, solid) */}
											{(selectedEye === "BE" || selectedEye === "RE") && (
												<Line
													type="monotone"
													dataKey={track.reKey}
													stroke="#0284c7"
													strokeWidth={2.2}
													dot={{ r: 3, fill: "#0284c7", stroke: "#ffffff", strokeWidth: 1.5 }}
													activeDot={{ r: 5, fill: "#0284c7", stroke: "#ffffff", strokeWidth: 2 }}
													connectNulls
													isAnimationActive={false}
													name="RE"
												/>
											)}

											{/* Left Eye Line (Purple, dashed) */}
											{(selectedEye === "BE" || selectedEye === "LE") && (
												<Line
													type="monotone"
													dataKey={track.leKey}
													stroke="#9333ea"
													strokeWidth={2.2}
													strokeDasharray="5 5"
													dot={{ r: 3, fill: "#9333ea", stroke: "#ffffff", strokeWidth: 1.5 }}
													activeDot={{ r: 5, fill: "#9333ea", stroke: "#ffffff", strokeWidth: 2 }}
													connectNulls
													isAnimationActive={false}
													name="LE"
												/>
											)}

											{/* Highlighted dots on RE/LE when hovering a procedure icon */}
											{hoveredProcedure && (selectedEye === "BE" || selectedEye === "RE") && hoveredREVal != null && (
												<ReferenceDot
													x={hoveredProcedure.proc.date}
													y={hoveredREVal}
													r={5}
													fill="#0284c7"
													stroke="#ffffff"
													strokeWidth={2}
												/>
											)}
											{hoveredProcedure && (selectedEye === "BE" || selectedEye === "LE") && hoveredLEVal != null && (
												<ReferenceDot
													x={hoveredProcedure.proc.date}
													y={hoveredLEVal}
													r={5}
													fill="#9333ea"
													stroke="#ffffff"
													strokeWidth={2}
												/>
											)}
										</RechartsLineChart>
									</ResponsiveContainer>
								</div>
							);
						})}
					</div>
				)}
			</div>
		</div>
	);

	if (hideCardWrapper) {
		return content;
	}

	return (
		<Card className="overflow-visible">
			<CardHeader className="pb-1 pt-3">
				<CardTitle className="text-sm font-bold">Bilateral Visual Acuity, IOP, and CMT Trends</CardTitle>
			</CardHeader>
			<CardContent className="p-3">{content}</CardContent>
		</Card>
	);
}
