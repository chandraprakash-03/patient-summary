/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import { useParams } from "next/navigation";
import * as React from "react";
import { useEffect, useState, useMemo, useCallback } from "react";
import { loadPatientWithClinicalSummary } from "@/lib/services/patient-data.service";
import {
	PatientData,
	MetricConfig,
	PatientClinicalSummary,
} from "@/types/patient";
import { AppHeader } from "@/components/app-header";
import { VisitSummary } from "@/components/patient/visit-summary";
import { ClinicalMetricsView } from "@/components/charts/clinical-metrics-view";
import { ObservationsView } from "@/components/patient/observations-view";
import { PatientContextSidebar } from "@/components/patient/patient-context-sidebar";
import {
	Sheet,
	SheetContent,
	SheetDescription,
	SheetHeader,
	SheetTitle,
	SheetTrigger,
} from "@/components/ui/sheet";
import {
	getDiseases,
	getProcedures,
	getGanttData,
	getMedicationsGanttData,
	getLineChartData,
} from "@/lib/utils/data-processing";
import { resetProcedureColors } from "@/lib/utils/chart-utils";
import Link from "next/link";
import { ArrowLeft, Stethoscope, Activity, Circle, FileText } from "lucide-react";

export default function PatientDetailPage() {
	const params = useParams();
	const uid = params.uid as string;
	const [patientData, setPatientData] = useState<PatientData | null>(null);
	const [clinicalSummary, setClinicalSummary] =
		useState<PatientClinicalSummary | null>(null);
	const [loading, setLoading] = useState(true);
	const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
	const [sidebarWidth, setSidebarWidth] = useState(440);
	const [resizing, setResizing] = useState(false);
	const [isSummaryStreaming, setIsSummaryStreaming] = useState(false);
	const [summaryStreamVersion, setSummaryStreamVersion] = useState(0);
	const fallbackSummaryRef = React.useRef<PatientClinicalSummary | null>(null);
	const streamFailedRef = React.useRef(false);
	const [selectedProcedureVisit, setSelectedProcedureVisit] = useState<{ date: string; nonce: number } | null>(null);

	const startResize = useCallback(
		(e: React.PointerEvent<HTMLDivElement>) => {
			e.preventDefault();
			const startX = e.clientX;
			const startW = sidebarWidth;
			setResizing(true);
			const onMove = (ev: PointerEvent) => {
				const next = startW + (ev.clientX - startX);
				setSidebarWidth(Math.min(800, Math.max(280, next)));
			};
			const onUp = () => {
				setResizing(false);
				window.removeEventListener("pointermove", onMove);
				window.removeEventListener("pointerup", onUp);
			};
			window.addEventListener("pointermove", onMove);
			window.addEventListener("pointerup", onUp);
		},
		[sidebarWidth]
	);

	useEffect(() => {
		const loadData = async () => {
			setLoading(true);
			setClinicalSummary(null);
			fallbackSummaryRef.current = null;
			streamFailedRef.current = false;
			resetProcedureColors();
			const result = await loadPatientWithClinicalSummary(uid);
			if (result) {
				setPatientData(result.patientData);
				fallbackSummaryRef.current = result.clinicalSummary;
				if (streamFailedRef.current) {
					setClinicalSummary(result.clinicalSummary);
				}
			}
			setLoading(false);
		};

		loadData();
	}, [uid]);

	// Strip markdown ### artifacts from streamed summary fields before storing/displaying
	const cleanSummaryField = (text?: string | null) =>
		text ? text.replace(/#{2,}/g, "").replace(/\n{3,}/g, "\n\n").trim() : "";

	// Stream latest clinical summary via SSE in background for Patient Context sidebar
	useEffect(() => {
		if (!uid) return;

		setIsSummaryStreaming(true);
		const eventSource = new EventSource(
			`/api/stream/summary?uid=${encodeURIComponent(uid)}`
		);
		let isFinished = false;

		eventSource.onmessage = (event) => {
			try {
				const payload = JSON.parse(event.data);

				if (payload?.type === "status") {
					setIsSummaryStreaming(true);
				} else if (
					(payload?.type === "chunk" ||
						payload?.type === "token" ||
						payload?.type === "delta") &&
					payload?.data
				) {
					const d = payload.data;
					setClinicalSummary((prev) => ({
						uid: d.uid ?? prev?.uid ?? uid,
						visitCount: d.visit_count ?? prev?.visitCount ?? 0,
						firstVisit: d.first_visit ?? prev?.firstVisit ?? "",
						lastVisit: d.last_visit ?? prev?.lastVisit ?? "",
						mrNo: d.mr_no ?? prev?.mrNo ?? "",
						reSummary: d.re_summary != null ? cleanSummaryField(d.re_summary) : prev?.reSummary ?? "",
						leSummary: d.le_summary != null ? cleanSummaryField(d.le_summary) : prev?.leSummary ?? "",
						beSummary: d.be_summary != null ? cleanSummaryField(d.be_summary) : prev?.beSummary ?? "",
						clinicalNote: d.clinical_note != null ? cleanSummaryField(d.clinical_note) : prev?.clinicalNote ?? "",
						createdAt: d.created_at ?? prev?.createdAt ?? "",
					}));
				} else if (payload?.type === "complete" && payload?.data) {
					const d = payload.data;
					setClinicalSummary({
						uid: d.uid ?? uid,
						visitCount: d.visit_count ?? 0,
						firstVisit: d.first_visit ?? "",
						lastVisit: d.last_visit ?? "",
						mrNo: d.mr_no ?? "",
						reSummary: cleanSummaryField(d.re_summary),
						leSummary: cleanSummaryField(d.le_summary),
						beSummary: cleanSummaryField(d.be_summary),
						clinicalNote: cleanSummaryField(d.clinical_note),
						createdAt: d.created_at ?? "",
					});
					setSummaryStreamVersion((v) => v + 1);
					isFinished = true;
					setIsSummaryStreaming(false);
					eventSource.close();
				} else if (payload?.type === "error") {
					isFinished = true;
					streamFailedRef.current = true;
					if (fallbackSummaryRef.current) {
						setClinicalSummary((prev) => prev ?? fallbackSummaryRef.current);
					}
					setIsSummaryStreaming(false);
					eventSource.close();
				}
			} catch (err) {
				console.error("Failed to parse summary stream event:", err);
			}
		};

		eventSource.onerror = () => {
			if (!isFinished) {
				streamFailedRef.current = true;
				if (fallbackSummaryRef.current) {
					setClinicalSummary((prev) => prev ?? fallbackSummaryRef.current);
				}
				setIsSummaryStreaming(false);
				eventSource.close();
			}
		};

		return () => {
			isFinished = true;
			setIsSummaryStreaming(false);
			eventSource.close();
		};
	}, [uid]);

	// Compute bilateral data for patient without requiring eye toggle
	const computedData = useMemo(() => {
		if (!patientData) return null;
		const mrno = patientData.p.mr;
		const diseases = getDiseases(patientData);

		// Combine procedures across both eyes
		const reProcedures = getProcedures(patientData, 0);
		const leProcedures = getProcedures(patientData, 1);
		const procedures = [
			...reProcedures.map((p) => ({ ...p, item: `RE: ${p.item}` })),
			...leProcedures.map((p) => ({ ...p, item: `LE: ${p.item}` })),
		];

		// Longitudinal chart data for RE, LE, and BE
		const reChartData = getLineChartData(patientData, 0);
		const leChartData = getLineChartData(patientData, 1);
		const beChartData = getLineChartData(patientData, 2);

		// Bilateral Gantt data (eyeIndex = 2 includes both eyes)
		const diagnosisData = getGanttData(patientData, "diagnosis", 2);
		const medicationsData = getMedicationsGanttData(patientData, 2);
		const lensData = getGanttData(patientData, "lens", 2);
		const backgroundRetinaData = getGanttData(
			patientData,
			"background_retina",
			2
		);
		const maculaFovealReflexData = getGanttData(
			patientData,
			"foveal_reflex",
			2
		);
		const conjunctivaData = getGanttData(patientData, "conjunctiva", 2);
		const mediaData = getGanttData(patientData, "media", 2);
		const anteriorChamberData = getGanttData(
			patientData,
			"anterior_chamber",
			2
		);
		const irisData = getGanttData(patientData, "iris", 2);
		const discData = getGanttData(patientData, "disc", 2);
		const pupilData = getGanttData(patientData, "pupil", 2);
		const vesselsData = getGanttData(patientData, "vessels", 2);
		const undilatedFundusData = getGanttData(
			patientData,
			"undilated_fundus",
			2
		);

		// Helper function to format summary text as bulleted list
		const formatSummaryText = (text: string) => {
			const lines = text
				.split("\n")
				.map((line) => line.trim())
				.filter((line) => line);

			const fullText = lines.join(" ");
			const sections: { heading: string; content: string }[] = [];
			const headingPattern = /(CURRENT STATUS|COURSE|DETAILS):\s*/g;

			let currentMatch;
			const matches: { heading: string; index: number }[] = [];

			while ((currentMatch = headingPattern.exec(fullText)) !== null) {
				matches.push({
					heading: currentMatch[1],
					index: currentMatch.index + currentMatch[0].length,
				});
			}

			matches.forEach((match, idx) => {
				const nextMatch = matches[idx + 1];
				const content = fullText
					.substring(
						match.index,
						nextMatch
							? fullText.lastIndexOf(nextMatch.heading)
							: fullText.length
					)
					.trim();

				sections.push({
					heading: match.heading,
					content: content,
				});
			});

			return (
				<ul className="list-disc pl-5 space-y-1.5">
					{sections.map((section, idx) => (
						<li key={idx} className="text-[13.5px] leading-relaxed text-slate-900 dark:text-slate-100">
							<strong className="text-foreground font-bold">{section.heading}:</strong>{" "}
							<span className="text-slate-900 dark:text-slate-100 font-medium">{section.content}</span>
						</li>
					))}
				</ul>
			);
		};

		// Get all clinical summaries formatted together with bold labels
		const getAllClinicalSummaries = () => {
			if (!clinicalSummary) return null;

			const summaryElements = [];

			if (clinicalSummary.beSummary) {
				summaryElements.push(
					<div key="bilateral" className="space-y-1.5">
						<div className="flex items-center gap-1.5 text-sm font-extrabold uppercase tracking-wider text-[#1176bc]">
							<Circle className="w-2 h-2 fill-[#1176bc]" />
							Bilateral
						</div>
						<div className="text-[13.5px] font-medium text-slate-900 dark:text-slate-100 leading-relaxed pl-1">{clinicalSummary.beSummary}</div>
					</div>
				);
			}

			if (clinicalSummary.reSummary) {
				const formattedRE = formatSummaryText(clinicalSummary.reSummary);
				summaryElements.push(
					<div key="re" className="space-y-1.5">
						<div className="flex items-center gap-1.5 text-sm font-extrabold uppercase tracking-wider text-sky-800 dark:text-sky-300">
							<Circle className="w-2 h-2 fill-sky-500" />
							Right Eye (RE)
						</div>
						<div className="text-slate-800 dark:text-slate-200 pl-1">{formattedRE}</div>
					</div>
				);
			}

			if (clinicalSummary.leSummary) {
				const formattedLE = formatSummaryText(clinicalSummary.leSummary);
				summaryElements.push(
					<div key="le" className="space-y-1.5">
						<div className="flex items-center gap-1.5 text-sm font-extrabold uppercase tracking-wider text-purple-800 dark:text-purple-300">
							<Circle className="w-2 h-2 fill-purple-500" />
							Left Eye (LE)
						</div>
						<div className="text-slate-800 dark:text-slate-200 pl-1">{formattedLE}</div>
					</div>
				);
			}

			if (clinicalSummary.clinicalNote) {
				summaryElements.push(
					<div key="clinical-note" className="space-y-1.5">
						<div className="flex items-center gap-1.5 text-sm font-extrabold uppercase tracking-wider text-foreground">
							<FileText className="w-3.5 h-3.5 text-[#1176bc]" />
							Clinical Note
						</div>
						<div className="text-[13.5px] font-medium text-slate-900 dark:text-slate-100 leading-relaxed pl-1">{clinicalSummary.clinicalNote}</div>
					</div>
				);
			}

			return summaryElements.length > 0 ? (
				<div className="divide-y divide-border/60">
					{summaryElements.map((el, i) => (
						<div key={i} className={i === 0 ? "pb-4" : i === summaryElements.length - 1 ? "pt-4" : "py-4"}>{el}</div>
					))}
				</div>
			) : null;
		};

		const summary = getAllClinicalSummaries();

		const hasLineChartData =
			reChartData.visualAcuityData.length > 0 ||
			reChartData.iopData.length > 0 ||
			reChartData.cmtData.length > 0 ||
			leChartData.visualAcuityData.length > 0 ||
			leChartData.iopData.length > 0 ||
			leChartData.cmtData.length > 0;

		return {
			mrno,
			diseases,
			procedures,
			reChartData,
			leChartData,
			beChartData,
			diagnosisData,
			medicationsData,
			lensData,
			backgroundRetinaData,
			maculaFovealReflexData,
			conjunctivaData,
			mediaData,
			anteriorChamberData,
			irisData,
			discData,
			pupilData,
			vesselsData,
			undilatedFundusData,
			summary,
			hasLineChartData,
		};
	}, [patientData, clinicalSummary]);

	const lineChartMetrics: MetricConfig[] = [
		{
			name: "Dist : BCVA / Near : BCVA",
			color: "#1176bc",
			colorLight: "#2990d8",
			colorDark: "#60a5fa",
			min: -2.0,
			max: 1.6,
			step: 0.3,
			yAxisId: "y1",
		},
		{
			name: "IOP",
			color: "#0d9488",
			colorLight: "#14b8a6",
			colorDark: "#2dd4bf",
			min: 0,
			max: 20,
			step: 5,
			yAxisId: "y2",
		},
		{
			name: "CMT",
			color: "#4f46e5",
			colorLight: "#6366f1",
			colorDark: "#818cf8",
			min: 0,
			max: 1000,
			step: 250,
			yAxisId: "y3",
		},
	];

	if (loading) {
		return (
			<div className="min-h-screen bg-background flex items-center justify-center">
				<div className="text-center">
					<div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto mb-4"></div>
					<p className="text-muted-foreground">Loading patient data...</p>
				</div>
			</div>
		);
	}

	if (!patientData || !computedData) {
		return (
			<div className="min-h-screen bg-background flex items-center justify-center">
				<div className="text-center">
					<h2 className="text-2xl font-bold mb-2">Patient Not Found</h2>
					<p className="text-muted-foreground mb-4">
						No data found for UID: {uid}
					</p>
					<Link
						href="/"
						className="inline-flex items-center gap-2 text-primary hover:underline"
					>
						<ArrowLeft className="h-4 w-4" />
						Back to Patient List
					</Link>
				</div>
			</div>
		);
	}

	const getGlimpse = (data: any[]) => {
		if (!data || data.length === 0) return "No records";
		const uniqueTasks = Array.from(new Set(data.map((d: any) => d.task || d.name || ''))).filter(Boolean);
		if (uniqueTasks.length === 0) return `${data.length} records`;
		return uniqueTasks.slice(0, 3).join(', ') + (uniqueTasks.length > 3 ? '...' : '');
	};

	return (
		<div className="min-h-screen lg:h-screen w-full lg:overflow-hidden bg-background flex flex-col animate-in fade-in duration-700">
			{/* Top Header Bar */}
			<AppHeader
				showPatientInfo
				patientUID={uid}
				mrNo={computedData.mrno}
				patientName={patientData.p.name ?? ""}
				ageSex={
					[
						patientData.p.age !== undefined && patientData.p.age !== ""
							? `${patientData.p.age}Y`
							: "",
						patientData.p.sex ?? "",
					]
						.filter(Boolean)
						.join("/")
				}
			/>

			{/* Mobile Summary Toggle (below header) */}
			<div className="lg:hidden flex items-center px-4 py-2 border-b bg-background shrink-0">
				<button
					onClick={() => setMobileSidebarOpen(!mobileSidebarOpen)}
					className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border text-xs font-semibold bg-background hover:bg-muted text-foreground transition-colors"
					title="Toggle Patient Summary"
				>
					<Stethoscope className="w-3.5 h-3.5 text-[#1176bc]" />
					<span>{mobileSidebarOpen ? "Hide Summary" : "Patient Summary"}</span>
				</button>
			</div>

			{/* Main Split-Screen Layout */}
			<div className="flex-1 min-h-0 flex flex-col lg:flex-row w-full lg:overflow-hidden">

				{/* LEFT SIDEBAR: Redesigned Patient Context Accordion */}
				<PatientContextSidebar
					clinicalSummary={clinicalSummary}
					diseases={computedData.diseases}
					isStreaming={isSummaryStreaming}
					streamVersion={summaryStreamVersion}
					sidebarWidth={sidebarWidth}
					setSidebarWidth={setSidebarWidth}
					mobileOpen={mobileSidebarOpen}
					setMobileOpen={setMobileSidebarOpen}
					resizing={resizing}
					startResize={startResize}
				/>

				{/* RIGHT MAIN WORKSPACE */}
				<main className="flex-1 min-h-0 overflow-y-auto box-scroll p-2 space-y-5 sm:space-y-6 w-full max-w-[3840px] mx-auto bg-[#dcebf5] dark:bg-background">

					{/* Clinical Metrics */}
					{computedData.hasLineChartData && (
						<div className="w-full">
							<ClinicalMetricsView
								reData={computedData.reChartData}
								leData={computedData.leChartData}
								beData={computedData.beChartData}
								metrics={lineChartMetrics}
								defaultMode="matrix"
								onProcedureClick={(date) => setSelectedProcedureVisit({ date, nonce: Date.now() })}
							/>
						</div>
					)}

					{/* Observations Dashboard */}
					<ObservationsView
						patientData={patientData}
						computedData={computedData}
						selectedVisitRequest={selectedProcedureVisit}
					/>
				</main>
			</div>
		</div>
	);
}
