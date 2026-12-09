/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import React, { useState, useMemo, useEffect, useRef } from "react";
import { PatientData, GanttData } from "@/types/patient";
import { format, parseISO } from "date-fns";
import {
	Activity,
	Pill,
	Eye,
	Layers,
	ScanLine,
	Circle,
	AlertTriangle,
	CheckCircle2,
	Calendar,
	Columns,
	Table as TableIcon,
	ListFilter,
	History,
	Sparkles,
	Clock,
	CheckCircle,
	Search,
	X,
	Filter,
	RotateCcw,
	LayoutList,
	ChevronDown,
	ChevronUp,
	ChevronRight,
	ArrowRight,
	ArrowLeft,
	ArrowLeftRight,
	LayoutGrid,
	SlidersHorizontal,
	Zap,
	GitCommit,
	ChevronsLeft,
	ChevronsRight,
	ShieldCheck,
	FileText,
	Stethoscope,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { ObservationCard } from "./observation-card";
import { GanttChart } from "@/components/charts/gantt-chart";
import {
	Tooltip,
	TooltipContent,
	TooltipProvider,
	TooltipTrigger,
} from "@/components/ui/tooltip";
import { extractObservationValue, calculateOnsetDate, formatDurationBreakdown } from "@/lib/utils/data-processing";

export type ObservationMode =
	| "bilateralExam"
	| "longitudinalMatrix"
	| "pathologyMatrix"
	| "legacyGantt";

interface ObservationsViewProps {
	patientData: PatientData;
	computedData: {
		diagnosisData: GanttData[];
		medicationsData: GanttData[];
		lensData: GanttData[];
		backgroundRetinaData: GanttData[];
		maculaFovealReflexData: GanttData[];
		conjunctivaData: GanttData[];
		mediaData: GanttData[];
		anteriorChamberData: GanttData[];
		irisData: GanttData[];
		discData: GanttData[];
		pupilData: GanttData[];
		vesselsData: GanttData[];
		undilatedFundusData: GanttData[];
	};
	selectedVisitRequest?: { date: string; nonce: number } | null;
}

// Helper to determine clinical severity of an observation text
function evaluateFindingSeverity(text?: string): {
	severity: "normal" | "watch" | "pathology" | "unknown";
	badgeClass: string;
	textClass: string;
	dotClass: string;
	label: string;
} {
	const trimmed = (text || "").trim();
	if (!trimmed || trimmed === "-" || trimmed === "—" || trimmed === "–" || trimmed === "0" || trimmed === "N/A" || trimmed === "na") {
		return {
			severity: "unknown",
			badgeClass: "bg-muted/30 text-muted-foreground border-border/40",
			textClass: "text-muted-foreground/60 italic",
			dotClass: "bg-muted-foreground/30",
			label: "Not Recorded",
		};
	}

	const lower = trimmed.toLowerCase();

	// Normal keywords
	if (
		lower.includes("normal") ||
		lower.includes("clear") ||
		lower.includes("quiet") ||
		lower.includes("deep & quiet") ||
		lower.includes("wnl") ||
		lower.includes("round") ||
		lower.includes("regular") ||
		lower.includes("intact") ||
		lower.includes("healthy") ||
		lower.includes("flat")
	) {
		return {
			severity: "normal",
			badgeClass: "bg-muted/40 text-foreground border-border/60",
			textClass: "text-foreground font-normal",
			dotClass: "bg-muted-foreground/40",
			label: "Normal / Quiet",
		};
	}

	// Post-op / Monitored keywords
	if (
		lower.includes("pseudophaki") ||
		lower.includes("pciol") ||
		lower.includes("aciol") ||
		lower.includes("scar") ||
		lower.includes("post-op") ||
		lower.includes("operated") ||
		lower.includes("haze") ||
		lower.includes("drusen")
	) {
		return {
			severity: "watch",
			badgeClass: "bg-amber-500/[0.08] text-amber-800 dark:text-amber-300 border-amber-500/25",
			textClass: "text-foreground font-medium",
			dotClass: "bg-amber-500",
			label: "Monitored / Post-Op",
		};
	}

	// High priority / Clinical finding keywords
	return {
		severity: "pathology",
		badgeClass: "bg-primary/[0.08] text-primary border-primary/30 font-semibold",
		textClass: "text-primary dark:text-[#2990d8] font-semibold",
		dotClass: "bg-primary",
		label: "Clinical Finding / Alteration",
	};
}

// Helper to check whether two clinical findings represent a meaningful change
export function isMeaningfulChange(v1?: string, v2?: string): boolean {
	const normalize = (v?: string) => {
		const s = (v || "").trim().toLowerCase();
		if (!s || s === "—" || s === "-" || s === "0" || s === "n/a" || s === "na") return "empty";
		if (s === "normal" || s === "wnl" || s === "quiet") return "normal";
		return s;
	};
	const n1 = normalize(v1);
	const n2 = normalize(v2);
	if (n1 === "empty" && n2 === "empty") return false;
	if (n1 === "normal" && n2 === "normal") return false;
	return n1 !== n2;
}

// Helper for mild, professional laterality badge and accent colors in clinical records
export function getLateralityStyles(eye: "RE" | "LE" | "BE" | string) {
	const normalized = (eye || "").toUpperCase().trim();
	if (normalized === "RE" || normalized === "0") {
		return {
			badge: "bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800 font-semibold",
			card: "bg-sky-50/50 dark:bg-sky-950/20 border-sky-200/80 dark:border-sky-800/50",
			headerText: "text-sky-900 dark:text-sky-200",
			dot: "bg-sky-500",
			bullet: "fill-sky-500 text-sky-500",
			label: "Right Eye (RE)",
		};
	}
	if (normalized === "LE" || normalized === "1") {
		return {
			badge: "bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-800 font-semibold",
			card: "bg-purple-50/50 dark:bg-purple-950/20 border-purple-200/80 dark:border-purple-800/50",
			headerText: "text-purple-900 dark:text-purple-200",
			dot: "bg-purple-500",
			bullet: "fill-purple-500 text-purple-500",
			label: "Left Eye (LE)",
		};
	}
	// BE, Both Eyes, or general
	return {
		badge: "bg-teal-50 dark:bg-teal-950/40 text-teal-700 dark:text-teal-300 border-teal-200 dark:border-teal-800 font-semibold",
		card: "bg-teal-50/50 dark:bg-teal-950/20 border-teal-200/80 dark:border-teal-800/50",
		headerText: "text-teal-900 dark:text-teal-200",
		dot: "bg-teal-500",
		bullet: "fill-teal-500 text-teal-500",
		label: "Bilateral (BE)",
	};
}

export function ObservationsView({
	patientData,
	computedData,
	selectedVisitRequest,
}: ObservationsViewProps) {
	const [activeMode, setActiveMode] = useState<ObservationMode>("longitudinalMatrix");
	const [showBaselineComparison, setShowBaselineComparison] = useState<boolean>(false);
	const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({
		"RE-Anterior Segment": true,
		"RE-Posterior Segment": true,
		"LE-Anterior Segment": true,
		"LE-Posterior Segment": true,
		diagnosis: true,
		medications: true,
		procedures: true,
		other: true,
	});
	const toggleSection = (key: string) => {
		setExpandedSections((prev) => ({ ...prev, [key]: !prev[key] }));
	};

	// Sorted visits from oldest to latest
	const visits = useMemo(() => {
		return [...(patientData.visits || [])].sort((a, b) =>
			a.d.localeCompare(b.d)
		);
	}, [patientData]);
	const baselineVisit = visits[0];

	// State for Longitudinal Structure Progression (Timeline Inspector)
	const [progressionEye, setProgressionEye] = useState<"BE" | "RE" | "LE">("BE");
	const [timelineScope, setTimelineScope] = useState<"milestones" | "all">("all");
	const [inspectorVisitIndex, setInspectorVisitIndex] = useState<number>(() => {
		return visits.length > 0 ? visits.length - 1 : 0;
	});
	const inspectedVisit = visits[inspectorVisitIndex] || visits[visits.length - 1];
	const currentVisit = inspectedVisit;
	const selectedVisitIndex = inspectorVisitIndex;
	const isLatestSelected = inspectorVisitIndex === visits.length - 1;
	const isBaselineSelected = inspectorVisitIndex === 0;

	// State for Anterior & Posterior Comparison Filter (Compare up to 3 visits: selected + 2 others within ±3 visits or Baseline)
	const [isCompareMode, setIsCompareMode] = useState<boolean>(false);
	const [compareVisitIndices, setCompareVisitIndices] = useState<number[]>([]);

	const getDefaultCompareIndices = (anchorIndex: number, totalVisits: number): number[] => {
		if (totalVisits <= 1) return [];
		if (totalVisits === 2) return [anchorIndex === 0 ? 1 : 0];
		if (anchorIndex === 0) return [1, 2];
		if (anchorIndex === totalVisits - 1) return [totalVisits - 3, totalVisits - 2];
		return [anchorIndex - 1, anchorIndex + 1];
	};

	const validCompareIndices = useMemo(() => {
		const unique = Array.from(new Set(compareVisitIndices));
		return unique
			.filter((idx) => idx >= 0 && idx < visits.length && idx !== inspectorVisitIndex)
			.slice(0, 2);
	}, [compareVisitIndices, visits.length, inspectorVisitIndex]);

	const isComparing = isCompareMode && validCompareIndices.length > 0;
	const comparedVisitIndices = useMemo(() => {
		if (!isComparing) return [inspectorVisitIndex];
		return Array.from(new Set([inspectorVisitIndex, ...validCompareIndices])).sort((a, b) => a - b);
	}, [isComparing, inspectorVisitIndex, validCompareIndices]);

	const formatShortVisitLabel = (idx: number) =>
		idx === 0 ? "Initial" : idx === visits.length - 1 ? "Latest" : `V${idx + 1}`;

	const handleSelectVisit = (newIdx: number) => {
		setInspectorVisitIndex(newIdx);
		setCompareVisitIndices(
			isCompareMode ? getDefaultCompareIndices(newIdx, visits.length) : []
		);
	};

	// Check if any filter or non-default state is active (for Reset button)
	const isResetAvailable = !isLatestSelected || isCompareMode || validCompareIndices.length > 0 || timelineScope !== "all";

	// Reset inspector visit when visits change
	useEffect(() => {
		if (visits.length > 0) {
			setInspectorVisitIndex(visits.length - 1);
			setCompareVisitIndices([]);
			setIsCompareMode(false);
		}
	}, [visits]);

	// Auto-scroll selected visit into view inside the 5-item filmstrip viewport
	const containerRef = useRef<HTMLDivElement | null>(null);
	const scrubberContainerRef = useRef<HTMLDivElement | null>(null);
	const selectedScrubberRef = useRef<HTMLButtonElement | null>(null);

	useEffect(() => {
		if (!selectedVisitRequest?.date || visits.length === 0) return;
		const targetDate = selectedVisitRequest.date.slice(0, 10);
		const matchedIndex = visits.findIndex(
			(v) => v.d === selectedVisitRequest.date || (v.d && v.d.slice(0, 10) === targetDate)
		);
		if (matchedIndex !== -1) {
			setActiveMode("longitudinalMatrix");
			setInspectorVisitIndex(matchedIndex);
			setCompareVisitIndices(
				isCompareMode ? getDefaultCompareIndices(matchedIndex, visits.length) : []
			);
			containerRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
		}
	}, [selectedVisitRequest, visits]);

	useEffect(() => {
		if (selectedScrubberRef.current && scrubberContainerRef.current) {
			const container = scrubberContainerRef.current;
			const button = selectedScrubberRef.current;
			const scrollLeft = button.offsetLeft - container.offsetWidth / 2 + button.offsetWidth / 2;
			container.scrollTo({ left: Math.max(0, scrollLeft), behavior: "smooth" });
		}
	}, [inspectorVisitIndex]);



	// Extract helper to parse visit field safely, checking raw_fields first
	const getVisitValue = (
		parent: string,
		field: string,
		eyeIdx: number,
		visitObj = currentVisit,
		sectionKey?: string
	): string => {
		if (!visitObj) return "—";

		// 1. Primary: Extract from raw_fields or normality flags if sectionKey provided
		if (sectionKey) {
			const extracted = extractObservationValue(visitObj, sectionKey, eyeIdx);
			if (extracted && extracted !== "-" && extracted !== "0") {
				return extracted;
			}
		}

		// 2. Structured fallback: parent[field]
		const parentData = (visitObj as any)[parent];
		if (!parentData) return "—";
		const val = parentData[field];
		if (!val) return "—";
		if (Array.isArray(val)) {
			return val[eyeIdx] || val[0] || "—";
		}
		if (typeof val === "string") {
			const parts = val.split(";");
			if (parts.length > 1) {
				return parts[eyeIdx]?.trim() || parts[0]?.trim() || "—";
			}
			return val.trim();
		}
		return String(val);
	};

	// Format date nicely
	const formatVisitDate = (dateStr: string) => {
		try {
			return format(parseISO(dateStr), "dd-MMM-yyyy");
		} catch {
			return dateStr;
		}
	};



	// Anatomical Rows Definition for clinical exam
	const anatomicalLayers = useMemo(() => [
		{
			category: "Anterior Segment",
			icon: Eye,
			items: [
				{ id: "conjunctiva", label: "Conjunctiva / Cornea", parent: "at", field: "cj", sectionKey: "conjunctiva" },
				{ id: "anterior_chamber", label: "Anterior Chamber (AC)", parent: "at", field: "ac", sectionKey: "anterior_chamber" },
				{ id: "iris", label: "Iris", parent: "at", field: "ir", sectionKey: "iris" },
				{ id: "pupil", label: "Pupil & Reactivity", parent: "at", field: "pu", sectionKey: "pupil" },
				{ id: "lens", label: "Crystalline Lens / IOL", parent: "at", field: "lens", sectionKey: "lens" },
			],
		},
		{
			category: "Posterior Segment & Fundus",
			icon: ScanLine,
			items: [
				{ id: "disc", label: "Optic Disc (C/D Ratio)", parent: "fu", field: "di", sectionKey: "disc" },
				{ id: "macula", label: "Macula / Foveal Reflex", parent: "fu", field: "mf", sectionKey: "foveal_reflex" },
				{ id: "retina", label: "Background Retina", parent: "fu", field: "br", sectionKey: "background_retina" },
				{ id: "media", label: "Media / Vitreous", parent: "fu", field: "me", sectionKey: "media" },
				{ id: "vessels", label: "Retinal Vessels", parent: "fu", field: "ve", sectionKey: "vessels" },
				{ id: "undilated", label: "Fundus Remarks", parent: "fu", field: "rem", sectionKey: "undilated_fundus" },
			],
		},
	], []);



	// Visit Details Helpers (reusable across single-visit & comparison modes)
	const getVisitDiagnoses = (visit: any) => {
		if (!visit) return { re: [] as string[], le: [] as string[], be: [] as string[], totalCount: 0 };
		const diag = visit.diag;
		if (!diag) return { re: [] as string[], le: [] as string[], be: [] as string[], totalCount: 0 };

		const extractList = (val: any): string[] => {
			if (!val) return [];
			if (Array.isArray(val)) return val.filter(Boolean).map(String);
			if (typeof val === "string") {
				return val.split(";").map((s) => s.trim()).filter((s) => s && s !== "-");
			}
			return [String(val)];
		};

		const re = extractList(diag.re || diag[0]);
		const le = extractList(diag.le || diag[1]);
		const be = extractList(diag.be || diag.all || diag.general);

		return { re, le, be, totalCount: re.length + le.length + be.length };
	};

	const getVisitMedications = (visit: any) => {
		if (!visit || !visit.m) return [] as Array<{ name: string; eye: "RE" | "LE" | "BE"; frequency: string; dosage: string }>;
		return visit.m.map((med: any) => {
			if (typeof med === "string") {
				const eyeMatch = med.match(/\[(RE|LE|BE)\]/i);
				const eye = eyeMatch ? eyeMatch[1].toUpperCase() : "BE";
				const cleanName = med.replace(/\[(RE|LE|BE)\]/i, "").trim();
				return {
					name: cleanName,
					eye: eye as "RE" | "LE" | "BE",
					frequency: "",
					dosage: "",
				};
			}
			const name = med.n || med.name || "Medication";
			const eye: "RE" | "LE" | "BE" = med.e === 0 ? "RE" : med.e === 1 ? "LE" : "BE";
			return {
				name,
				eye,
				frequency: med.f || med.freq || "",
				dosage: med.d || med.dose || "",
			};
		});
	};

	const getVisitProcedures = (visit: any) => {
		if (!visit) return [] as Array<{ type: string; name: string; eye: string; details?: string }>;
		const procs: Array<{ type: string; name: string; eye: string; details?: string }> = [];

		const pr = visit.pr as any;
		if (pr) {
			if (Array.isArray(pr.Las)) {
				[0, 1].forEach((eyeIdx) => {
					const eye = eyeIdx === 0 ? "RE" : "LE";
					const list = pr.Las[eyeIdx];
					if (Array.isArray(list)) {
						list.forEach((p: any) => {
							if (p && p.procedure_type) {
								procs.push({
									type: "Laser",
									name: p.laser_type ? `${p.procedure_type} - ${p.laser_type}` : p.procedure_type,
									eye,
									details: p.power ? `Power: ${p.power}` : undefined,
								});
							}
						});
					}
				});
			}
			if (Array.isArray(pr.inj)) {
				[0, 1].forEach((eyeIdx) => {
					const eye = eyeIdx === 0 ? "RE" : "LE";
					const list = pr.inj[eyeIdx];
					if (Array.isArray(list)) {
						list.forEach((p: any) => {
							const name = p.Injection_name || p.procedure_type || "Intravitreal Injection";
							if (p && name) {
								procs.push({
									type: "Injection",
									name,
									eye,
									details: p.batch_no ? `Batch: ${p.batch_no}` : undefined,
								});
							}
						});
					}
				});
			}
			if (Array.isArray(pr.surg)) {
				[0, 1].forEach((eyeIdx) => {
					const eye = eyeIdx === 0 ? "RE" : "LE";
					const list = pr.surg[eyeIdx];
					if (Array.isArray(list)) {
						list.forEach((p: any) => {
							const name = p.surgery_name || p.procedure_type || "Surgery";
							if (p && name) {
								procs.push({
									type: "Surgery",
									name,
									eye,
									details: p.anesthesia ? `Anesthesia: ${p.anesthesia}` : undefined,
								});
							}
						});
					}
				});
			}
			if (Array.isArray(pr.min)) {
				pr.min.forEach((p: any) => {
					if (p?.procedure_type) {
						procs.push({ type: "Minor Procedure", name: p.procedure_type, eye: "BE" });
					}
				});
			}
			if (Array.isArray(pr.oth)) {
				pr.oth.forEach((p: any) => {
					if (p?.procedure_type) {
						procs.push({ type: "Other Procedure", name: p.procedure_type, eye: "BE" });
					}
				});
			}
		}

		if (Array.isArray(visit.treatments)) {
			visit.treatments.forEach((t: any) => {
				const name = t.treatment || t.name || t.procedure;
				if (name) {
					const eye = t.eye === 0 ? "RE" : t.eye === 1 ? "LE" : "BE";
					procs.push({
						type: "Treatment",
						name,
						eye,
						details: t.duration ? `Duration: ${t.duration}` : undefined,
					});
				}
			});
		}

		return procs;
	};

	const getVisitOtherItems = (visit: any) => {
		if (!visit) return [] as Array<{ id: string; label: string; value: string }>;
		const items: Array<{ id: string; label: string; value: string }> = [];

		if (visit.fup && (visit.fup.date || visit.fup.adv || visit.fup.loc || visit.fup.placename || visit.fup.place)) {
			const main = visit.fup.date ? formatVisitDate(visit.fup.date) : visit.fup.adv || "As advised";
			const clinic = visit.fup.loc || visit.fup.placename || visit.fup.place;
			items.push({
				id: "fup",
				label: "Next Follow-Up Plan",
				value: clinic ? `${main} (${clinic})` : main,
			});
		}

		if (visit.op && (visit.op.ref || visit.op.cl || visit.op.dept || visit.op.oc || visit.op.comm_desc || visit.op.rem)) {
			const parts: string[] = [];
			if (visit.op.ref) parts.push(`Ref: ${visit.op.ref}`);
			if (visit.op.cl || visit.op.dept) parts.push(`Dept: ${visit.op.cl || visit.op.dept}`);
			if (visit.op.oc || visit.op.comm_desc || visit.op.rem) parts.push(visit.op.oc || visit.op.comm_desc || visit.op.rem);
			items.push({
				id: "op",
				label: "Opinion & Referral",
				value: parts.join(" • "),
			});
		}

		if (visit.adv && (visit.adv.txt || visit.adv.lens || visit.adv.prim)) {
			const parts: string[] = [];
			if (visit.adv.txt) parts.push(visit.adv.txt);
			if (visit.adv.lens) parts.push(`Lens: ${Array.isArray(visit.adv.lens) ? visit.adv.lens.join(", ") : String(visit.adv.lens)}`);
			if (visit.adv.prim) parts.push(`Primary: ${Array.isArray(visit.adv.prim) ? visit.adv.prim.join(", ") : String(visit.adv.prim)}`);
			items.push({
				id: "adv",
				label: "Clinical Advice",
				value: parts.join(" • "),
			});
		}

		if (visit.vi && ((visit.vi as any).re || (visit.vi as any).le || (visit.vi as any).rem)) {
			const parts: string[] = [];
			const reVi = (visit.vi as any).re;
			const leVi = (visit.vi as any).le;
			if (reVi) {
				const va = reVi.va || reVi.ucva || "—";
				const iop = reVi.iop || reVi.t;
				parts.push(`RE: VA ${va}${iop ? `, IOP ${iop} mmHg` : ""}`);
			}
			if (leVi) {
				const va = leVi.va || leVi.ucva || "—";
				const iop = leVi.iop || leVi.t;
				parts.push(`LE: VA ${va}${iop ? `, IOP ${iop} mmHg` : ""}`);
			}
			if ((visit.vi as any).rem?.rr) {
				parts.push((visit.vi as any).rem.rr);
			}
			if (parts.length > 0) {
				items.push({
					id: "vi",
					label: "VA & IOP at Visit",
					value: parts.join(" | "),
				});
			}
		}

		return items;
	};

	const inspectedDiagnoses = useMemo(() => getVisitDiagnoses(inspectedVisit), [inspectedVisit]);
	const inspectedMedications = useMemo(() => getVisitMedications(inspectedVisit), [inspectedVisit]);
	const inspectedProcedures = useMemo(() => getVisitProcedures(inspectedVisit), [inspectedVisit]);
	const inspectedOtherItems = useMemo(() => getVisitOtherItems(inspectedVisit), [inspectedVisit]);


	// Comprehensive longitudinal analysis by anatomical structure across all patient visits
	const structuresAnalysis = useMemo(() => {
		const dataByStructure: {
			[id: string]: {
				item: any;
				category: string;
				timeline: Array<{
					visit: any;
					date: string;
					isBaseline: boolean;
					isLatest: boolean;
					reVal: string;
					leVal: string;
					evalRe: ReturnType<typeof evaluateFindingSeverity>;
					evalLe: ReturnType<typeof evaluateFindingSeverity>;
					hasChangedFromPrev: boolean;
					isAbnormal: boolean;
				}>;
				hasAnyAbnormal: boolean;
				hasAnyChange: boolean;
				latestRe: string;
				latestLe: string;
				latestEvalRe: ReturnType<typeof evaluateFindingSeverity>;
				latestEvalLe: ReturnType<typeof evaluateFindingSeverity>;
			};
		} = {};

		let totalCount = 0;
		let abnormalCount = 0;
		let normalCount = 0;

		anatomicalLayers.forEach((cat) => {
			cat.items.forEach((item: any) => {
				totalCount++;
				const timeline: any[] = [];
				let prevRe = "";
				let prevLe = "";

				visits.forEach((v, idx) => {
					const reVal = getVisitValue(item.parent, item.field, 0, v, item.sectionKey);
					const leVal = getVisitValue(item.parent, item.field, 1, v, item.sectionKey);
					const evalRe = evaluateFindingSeverity(reVal);
					const evalLe = evaluateFindingSeverity(leVal);
					const isAbnormal =
						evalRe.severity === "watch" ||
						evalRe.severity === "pathology" ||
						evalLe.severity === "watch" ||
						evalLe.severity === "pathology";
					const hasChangedFromPrev =
						idx > 0 && (isMeaningfulChange(reVal, prevRe) || isMeaningfulChange(leVal, prevLe));

					timeline.push({
						visit: v,
						date: v.d,
						isBaseline: idx === 0,
						isLatest: idx === visits.length - 1,
						reVal,
						leVal,
						evalRe,
						evalLe,
						hasChangedFromPrev,
						isAbnormal,
					});

					prevRe = reVal;
					prevLe = leVal;
				});

				const hasAnyAbnormal = timeline.some((t) => t.isAbnormal);
				const hasAnyChange = timeline.some((t) => t.hasChangedFromPrev);
				const latestEntry = timeline[timeline.length - 1] || {
					reVal: "—",
					leVal: "—",
					evalRe: evaluateFindingSeverity("—"),
					evalLe: evaluateFindingSeverity("—"),
				};

				if (hasAnyAbnormal) {
					abnormalCount++;
				} else {
					normalCount++;
				}

				dataByStructure[item.id] = {
					item,
					category: cat.category,
					timeline,
					hasAnyAbnormal,
					hasAnyChange,
					latestRe: latestEntry.reVal,
					latestLe: latestEntry.leVal,
					latestEvalRe: latestEntry.evalRe,
					latestEvalLe: latestEntry.evalLe,
				};
			});
		});

		return { totalCount, abnormalCount, normalCount, dataByStructure };
	}, [anatomicalLayers, visits]);

	// Milestone visits for Timeline Inspector (Design 2)
	const milestoneVisitIndices = useMemo(() => {
		if (visits.length <= 1) return [0];
		const milestoneSet = new Set<number>();
		milestoneSet.add(0); // Baseline
		milestoneSet.add(visits.length - 1); // Latest

		Object.values(structuresAnalysis.dataByStructure).forEach((struct) => {
			struct.timeline.forEach((t, vIdx) => {
				if (t.hasChangedFromPrev || t.isAbnormal) {
					milestoneSet.add(vIdx);
				}
			});
		});

		return Array.from(milestoneSet).sort((a, b) => a - b);
	}, [visits, structuresAnalysis]);

	// Filtered visits for the scrubber filmstrip based on timelineScope
	const scrubberVisits = useMemo(() => {
		if (timelineScope === "milestones") {
			return visits
				.map((v, idx) => ({ visit: v, originalIndex: idx }))
				.filter((item) => milestoneVisitIndices.includes(item.originalIndex));
		}
		return visits.map((v, idx) => ({ visit: v, originalIndex: idx }));
	}, [visits, timelineScope, milestoneVisitIndices]);

	// Delta Stream Analysis (Design 3: Changes & Active Findings Only)
	const deltaAnalysis = useMemo(() => {
		const changedStructures: Array<{
			id: string;
			label: string;
			category: string;
			hasAnyAbnormal: boolean;
			milestones: Array<{
				visit: any;
				date: string;
				isBaseline: boolean;
				isLatest: boolean;
				reVal: string;
				leVal: string;
				evalRe: ReturnType<typeof evaluateFindingSeverity>;
				evalLe: ReturnType<typeof evaluateFindingSeverity>;
				hasChangedFromPrev: boolean;
				isAbnormal: boolean;
			}>;
			latestRe: string;
			latestLe: string;
			latestEvalRe: ReturnType<typeof evaluateFindingSeverity>;
			latestEvalLe: ReturnType<typeof evaluateFindingSeverity>;
		}> = [];

		const normalStructures: Array<{
			id: string;
			label: string;
			category: string;
			latestRe: string;
			latestLe: string;
		}> = [];

		anatomicalLayers.forEach((cat) => {
			cat.items.forEach((item: any) => {
				const struct = structuresAnalysis.dataByStructure[item.id];
				if (!struct) return;

				if (struct.hasAnyAbnormal || struct.hasAnyChange) {
					const milestones = struct.timeline.filter(
						(t, idx) =>
							idx === 0 ||
							idx === struct.timeline.length - 1 ||
							(t.hasChangedFromPrev && (t.reVal !== "—" || t.leVal !== "—")) ||
							t.isAbnormal
					);
					changedStructures.push({
						id: item.id,
						label: item.label,
						category: cat.category,
						hasAnyAbnormal: struct.hasAnyAbnormal,
						milestones,
						latestRe: struct.latestRe,
						latestLe: struct.latestLe,
						latestEvalRe: struct.latestEvalRe,
						latestEvalLe: struct.latestEvalLe,
					});
				} else {
					normalStructures.push({
						id: item.id,
						label: item.label,
						category: cat.category,
						latestRe: struct.latestRe,
						latestLe: struct.latestLe,
					});
				}
			});
		});

		return { changedStructures, normalStructures };
	}, [anatomicalLayers, structuresAnalysis]);

	// Pathology triage aggregation across all structures
	const pathologyOverview = useMemo(() => {
		const activeAbnormalities: Array<{
			structure: string;
			eye: "RE" | "LE" | "BE";
			finding: string;
			firstSeen: string;
			latestSeen: string;
		}> = [];

		const monitoredFindings: Array<{
			structure: string;
			eye: "RE" | "LE" | "BE";
			finding: string;
			status: string;
		}> = [];

		const normalStructures: Array<{
			structure: string;
			reStatus: string;
			leStatus: string;
		}> = [];

		// Analyze current visit findings
		anatomicalLayers.forEach((cat) => {
			cat.items.forEach((item: any) => {
				const reVal = getVisitValue(item.parent, item.field, 0, currentVisit, item.sectionKey);
				const leVal = getVisitValue(item.parent, item.field, 1, currentVisit, item.sectionKey);

				const reEval = evaluateFindingSeverity(reVal);
				const leEval = evaluateFindingSeverity(leVal);

				if (reEval.severity === "pathology") {
					activeAbnormalities.push({
						structure: item.label,
						eye: "RE",
						finding: reVal,
						firstSeen: visits[0]?.d || "",
						latestSeen: currentVisit?.d || "",
					});
				} else if (reEval.severity === "watch") {
					monitoredFindings.push({
						structure: item.label,
						eye: "RE",
						finding: reVal,
						status: "Monitored",
					});
				}

				if (leEval.severity === "pathology") {
					activeAbnormalities.push({
						structure: item.label,
						eye: "LE",
						finding: leVal,
						firstSeen: visits[0]?.d || "",
						latestSeen: currentVisit?.d || "",
					});
				} else if (leEval.severity === "watch") {
					monitoredFindings.push({
						structure: item.label,
						eye: "LE",
						finding: leVal,
						status: "Monitored",
					});
				}

				if (reEval.severity === "normal" && leEval.severity === "normal") {
					normalStructures.push({
						structure: item.label,
						reStatus: reVal,
						leStatus: leVal,
					});
				}
			});
		});

		return { activeAbnormalities, monitoredFindings, normalStructures };
	}, [anatomicalLayers, currentVisit, visits]);

	return (
		<div ref={containerRef} className="w-full rounded-xl border border-border bg-card shadow-xs overflow-hidden transition-all">
			{/* Top Header */}
			<div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 border-b">
				<div className="flex items-center gap-2.5">
					<div className="h-5 w-1 rounded-full bg-[#1176bc]" />
					<h3 className="text-sm font-semibold text-foreground">
						Structure Progression &amp; History
					</h3>
				</div>
			</div>

			{/* ========================================================================= */}
			{/* STRUCTURE PROGRESSION & HISTORY (ANTERIOR/FUNDUS + VISIT TABS)            */}
			{/* ========================================================================= */}
			{activeMode === "longitudinalMatrix" && (
				<div className="p-5 sm:p-6 space-y-6">
					{/* UNIFIED TIMELINE INSPECTOR & HISTORICAL SCRUBBER */}
					<div className="rounded-xl border border-border bg-card shadow-xs overflow-hidden">
						{/* Consolidated Header Row */}
						<div className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5 border-b border-border bg-slate-50/80 dark:bg-slate-900/60">
							{/* Left: Filter Controls (Laterality Filter + Scope Filter + Compare Visits Filter) */}
							<div className="flex flex-wrap items-center gap-2">
								{/* Laterality Filter (BE / RE / LE) */}
								<div className="inline-flex items-center rounded-lg bg-muted/60 p-0.5 border border-border/80 shadow-2xs">
									<button
										onClick={() => setProgressionEye("BE")}
										className={`h-7.5 px-2.5 sm:px-3 text-xs font-semibold rounded-md transition-all flex items-center gap-1 ${progressionEye === "BE"
											? "bg-primary text-primary-foreground shadow-xs font-bold border border-primary"
											: "text-muted-foreground hover:text-foreground hover:bg-background/50"
											}`}
										title="Both Eyes (BE)"
									>
										<span className="hidden md:inline">Both </span>
										<span>(BE)</span>
									</button>
									<button
										onClick={() => setProgressionEye("RE")}
										className={`h-7.5 px-2.5 sm:px-3 text-xs font-semibold rounded-md transition-all flex items-center gap-1 ${progressionEye === "RE"
											? "bg-primary text-primary-foreground shadow-xs font-bold border border-primary"
											: "text-muted-foreground hover:text-foreground hover:bg-background/50"
											}`}
										title="Right Eye (RE)"
									>
										<span className="hidden md:inline">Right </span>
										<span>(RE)</span>
									</button>
									<button
										onClick={() => setProgressionEye("LE")}
										className={`h-7.5 px-2.5 sm:px-3 text-xs font-semibold rounded-md transition-all flex items-center gap-1 ${progressionEye === "LE"
											? "bg-primary text-primary-foreground shadow-xs font-bold border border-primary"
											: "text-muted-foreground hover:text-foreground hover:bg-background/50"
											}`}
										title="Left Eye (LE)"
									>
										<span className="hidden md:inline">Left </span>
										<span>(LE)</span>
									</button>
								</div>

								{/* Scope Filter: All Visits vs Events */}
								<div className="inline-flex items-center rounded-lg bg-muted/60 p-0.5 border border-border/80 shadow-2xs">
									<button
										onClick={() => setTimelineScope("all")}
										className={`h-7.5 px-2.5 sm:px-3 text-xs font-semibold rounded-md transition-all flex items-center gap-1.5 ${timelineScope === "all"
											? "bg-primary text-primary-foreground shadow-xs font-bold border border-primary"
											: "text-muted-foreground hover:text-foreground hover:bg-background/50"
											}`}
									>
										<span>All Visits ({visits.length})</span>
									</button>
									<button
										onClick={() => setTimelineScope("milestones")}
										className={`h-7.5 px-2.5 sm:px-3 text-xs font-semibold rounded-md transition-all flex items-center gap-1.5 ${timelineScope === "milestones"
											? "bg-primary text-primary-foreground shadow-xs font-bold border border-primary"
											: "text-muted-foreground hover:text-foreground hover:bg-background/50"
											}`}
									>
										<span>Events ({milestoneVisitIndices.length})</span>
									</button>
								</div>

								{/* Compare Toggle Button */}
								<button
									type="button"
									onClick={() => {
										const next = !isCompareMode;
										setIsCompareMode(next);
										setCompareVisitIndices(
											next ? getDefaultCompareIndices(inspectorVisitIndex, visits.length) : []
										);
									}}
									className={`h-7.5 px-3 text-xs font-semibold rounded-lg border transition-all flex items-center gap-1.5 shadow-2xs ${isCompareMode
										? "bg-primary text-primary-foreground border-primary font-bold shadow-xs ring-2 ring-primary/20"
										: "bg-card text-muted-foreground border-border/80 hover:text-foreground hover:bg-muted/50"
										}`}
									title={isCompareMode ? "Exit comparison mode" : "Compare up to 3 visits (selected with previous & next by default, or any within ±3 / Initial)"}
								>
									<ArrowLeftRight className="w-3.5 h-3.5" />
									<span>Compare</span>
									{isCompareMode && (
										<span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse ml-0.5" />
									)}
								</button>
							</div>

							{/* Right: Visit Navigation Stepper & Reset to Latest */}
							<div className="flex items-center gap-2">
								{isResetAvailable && (
									<button
										onClick={() => {
											setInspectorVisitIndex(visits.length - 1);
											setCompareVisitIndices([]);
											setIsCompareMode(false);
											setTimelineScope("all");
										}}
										className="h-7.5 flex items-center gap-1 px-2.5 text-xs font-semibold rounded-lg border border-primary/30 bg-primary/10 text-primary hover:bg-primary/20 transition-all shadow-2xs whitespace-nowrap"
										title="Reset view to latest examination, clear filters, and exit comparison mode"
									>
										<RotateCcw className="w-3.5 h-3.5" />
										<span>Reset</span>
									</button>
								)}

								{/* Unified Clinical Stepper Controller */}
								<div className="inline-flex items-center h-7.5 rounded-lg border border-border/80 bg-card shadow-2xs overflow-hidden">
									<button
										onClick={() => handleSelectVisit(0)}
										disabled={inspectorVisitIndex === 0}
										className="h-full px-2 text-xs font-medium hover:bg-muted text-muted-foreground hover:text-foreground disabled:opacity-30 disabled:pointer-events-none transition-colors border-r border-border/60 flex items-center gap-0.5"
										title="Go to Initial Visit"
									>
										<ChevronsLeft className="w-3.5 h-3.5" />
										<span className="hidden 2xl:inline text-[11px] font-semibold">Initial</span>
									</button>
									<button
										onClick={() => {
											if (timelineScope === "milestones") {
												const prevMilestones = milestoneVisitIndices.filter((idx) => idx < inspectorVisitIndex);
												if (prevMilestones.length > 0) {
													handleSelectVisit(prevMilestones[prevMilestones.length - 1]);
												}
											} else {
												handleSelectVisit(Math.max(0, inspectorVisitIndex - 1));
											}
										}}
										disabled={
											timelineScope === "milestones"
												? !milestoneVisitIndices.some((idx) => idx < inspectorVisitIndex)
												: inspectorVisitIndex === 0
										}
										className="h-full w-7 hover:bg-muted text-muted-foreground hover:text-foreground disabled:opacity-30 disabled:pointer-events-none transition-colors border-r border-border/60 flex items-center justify-center"
										title="Previous visit"
									>
										<ArrowLeft className="w-3.5 h-3.5" />
									</button>
									<div className="h-full px-2.5 flex items-center justify-center text-xs font-semibold text-foreground whitespace-nowrap bg-muted/20">
										<span className="text-muted-foreground mr-1 font-normal">Visit</span>
										<span className="text-primary font-bold">{inspectorVisitIndex + 1}</span>
										<span className="text-muted-foreground/50 mx-1">/</span>
										<span className="text-muted-foreground font-medium">{visits.length}</span>
									</div>
									<button
										onClick={() => {
											if (timelineScope === "milestones") {
												const nextMilestone = milestoneVisitIndices.find((idx) => idx > inspectorVisitIndex);
												if (nextMilestone !== undefined) {
													handleSelectVisit(nextMilestone);
												}
											} else {
												handleSelectVisit(Math.min(visits.length - 1, inspectorVisitIndex + 1));
											}
										}}
										disabled={
											timelineScope === "milestones"
												? !milestoneVisitIndices.some((idx) => idx > inspectorVisitIndex)
												: inspectorVisitIndex === visits.length - 1
										}
										className="h-full w-7 hover:bg-muted text-muted-foreground hover:text-foreground disabled:opacity-30 disabled:pointer-events-none transition-colors border-l border-border/60 flex items-center justify-center"
										title="Next visit"
									>
										<ArrowRight className="w-3.5 h-3.5" />
									</button>
									<button
										onClick={() => handleSelectVisit(visits.length - 1)}
										disabled={inspectorVisitIndex === visits.length - 1}
										className="h-full px-2 text-xs font-medium hover:bg-muted text-muted-foreground hover:text-foreground disabled:opacity-30 disabled:pointer-events-none transition-colors border-l border-border/60 flex items-center gap-0.5"
										title="Go to Latest Visit"
									>
										<span className="hidden 2xl:inline text-[11px] font-semibold">Latest</span>
										<ChevronsRight className="w-3.5 h-3.5" />
									</button>
								</div>
							</div>
						</div>

						{/* Scrollable Scrubber Filmstrip (Shows 5 visits at a time, rest scrolls horizontally) */}
						<div className="border-t border-border/80 bg-muted/10 px-4 pt-3 pb-2">
							<div ref={scrubberContainerRef} className="flex items-center gap-2 overflow-x-auto pt-1 pb-3 box-scroll">
								{scrubberVisits.map(({ visit: v, originalIndex: vIdx }) => {
									const isSelected = vIdx === inspectorVisitIndex;
									const isBaseline = vIdx === 0;
									const isLatest = vIdx === visits.length - 1;
									const isMilestone = milestoneVisitIndices.includes(vIdx);

									// Compare Mode eligibility: Initial Visit (0), or within 3 visits of inspectorVisitIndex
									const offset = vIdx - inspectorVisitIndex;
									const isWithin3Visits = Math.abs(offset) <= 3;
									const isAllowedInCompare = isBaseline || isWithin3Visits;
									const isDisabledInCompare = isCompareMode && !isAllowedInCompare;
									const isCompareTarget = isCompareMode && validCompareIndices.includes(vIdx);

									const offsetTag = isBaseline && !isSelected
										? "Initial"
										: offset > 0
											? `+${offset}`
											: `${offset}`;

									return (
										<button
											key={v.d || vIdx}
											ref={isSelected ? selectedScrubberRef : null}
											disabled={isDisabledInCompare}
											onClick={() => {
												if (isCompareMode) {
													if (isSelected) {
														// Clicking the base visit unselects comparison targets (show single visit)
														setCompareVisitIndices([]);
													} else if (isCompareTarget) {
														// Clicking already selected comparison target unselects it
														setCompareVisitIndices((prev) => prev.filter((idx) => idx !== vIdx));
													} else if (isAllowedInCompare) {
														// Add this visit as comparison target (up to 2 other visits, 3 total)
														setCompareVisitIndices((prev) => {
															const filtered = prev.filter((idx) => idx !== inspectorVisitIndex && idx !== vIdx);
															if (filtered.length < 2) return [...filtered, vIdx];
															// Prefer replacing a visit on the same side (before/after) of the selected visit
															const isBefore = vIdx < inspectorVisitIndex;
															const sameSideIdx = filtered.findIndex((idx) =>
																isBefore ? idx < inspectorVisitIndex : idx > inspectorVisitIndex
															);
															if (sameSideIdx !== -1) {
																return filtered.map((idx, i) => (i === sameSideIdx ? vIdx : idx));
															}
															return [...filtered.slice(-1), vIdx];
														});
													}
												} else {
													handleSelectVisit(vIdx);
												}
											}}
											className={`flex-shrink-0 w-[calc((100%-32px)/5)] min-w-[120px] px-3.5 py-2.5 rounded-xl border text-[13px] font-medium transition-all flex flex-col items-center gap-1 group ${isDisabledInCompare
												? "opacity-25 cursor-not-allowed pointer-events-none bg-muted/20 border-dashed border-border/40 text-muted-foreground/40 select-none"
												: isCompareTarget
													? "bg-primary text-primary-foreground border-primary shadow-xs font-bold ring-2 ring-primary/40 scale-[1.02]"
													: isSelected
														? "bg-primary text-primary-foreground border-primary shadow-xs font-bold scale-[1.02]"
														: isCompareMode && isAllowedInCompare
															? "bg-primary/10 text-primary border-primary/40 hover:bg-primary/20 hover:border-primary cursor-pointer"
															: "bg-card text-foreground border-border/80 hover:bg-primary hover:text-primary-foreground hover:border-primary"
												}`}
											title={
												isDisabledInCompare
													? `Disabled in Compare Mode (Only Initial Visit and ±3 visits from Visit ${inspectorVisitIndex + 1} are selectable)`
													: isCompareTarget
														? `Comparing with Visit ${vIdx + 1} (Click to unselect)`
														: isSelected
															? `Selected Visit (Visit ${vIdx + 1})`
															: isCompareMode && isAllowedInCompare
																? `Click to compare Visit ${vIdx + 1} (${offsetTag}) with Visit ${inspectorVisitIndex + 1} (up to 3 visits total)`
																: `Select Visit ${vIdx + 1}`
											}
										>
											<span className="text-[13px] font-bold">
												{formatVisitDate(v.d)}
											</span>
											<div className="flex items-center gap-1.5 text-[13px]">
												{isCompareTarget ? (
													<span className="text-white font-extrabold uppercase tracking-wider text-[13px]">
														Compare
													</span>
												) : isSelected ? (
													<span className="text-primary-foreground font-bold text-[13px]">
														{isCompareMode ? "Selected" : isLatest ? "Latest" : isBaseline ? "Initial" : `#${vIdx + 1}`}
													</span>
												) : isCompareMode && isAllowedInCompare ? (
													<span className="font-bold text-primary text-[13px]">
														{vIdx}
													</span>
												) : isLatest ? (
													<span className="text-primary group-hover:text-white font-bold text-[13px]">Latest</span>
												) : isBaseline ? (
													<span className="font-semibold text-muted-foreground group-hover:text-white text-[13px]">Initial Visit</span>
												) : (
													<span className="text-muted-foreground/75 group-hover:text-white text-[13px]">#{vIdx + 1}</span>
												)}
												{isMilestone && !isSelected && !isCompareTarget && !isDisabledInCompare && (
													<span className="w-2 h-2 rounded-full bg-primary/50 group-hover:bg-white/80 inline-block ml-0.5" title="Clinical events/procedures" />
												)}
											</div>
										</button>
									);
								})}
							</div>
						</div>

						{/* Compare Mode Active Banner / Guidance */}
						{isCompareMode && (
							<div className="px-3.5 py-2 bg-primary/10 border-t border-primary/20 flex flex-wrap items-center justify-between gap-2.5 text-xs">
								<div className="flex items-center gap-2 text-foreground min-w-0">
									<div className="w-5 h-5 rounded-md bg-primary/20 text-primary flex items-center justify-center font-bold shrink-0">
										<ArrowLeftRight className="w-3 h-3" />
									</div>
									{isComparing ? (
										<span className="leading-snug">
											Comparing{" "}
											{comparedVisitIndices.map((idx, i) => (
												<span key={idx}>
													{i > 0 && " ➔ "}
													<strong>Visit {idx + 1}</strong> ({formatVisitDate(visits[idx]?.d || "")})
												</span>
											))}
										</span>
									) : (
										<span className="leading-snug">
											<strong>Compare Mode Active:</strong> Showing <strong>Visit {inspectorVisitIndex + 1}</strong> ({formatVisitDate(inspectedVisit?.d || "")}). Click up to 2 enabled visits above to compare.
										</span>
									)}
								</div>
								<div className="flex items-center gap-2">
									{isComparing && (
										<button
											type="button"
											onClick={() => setCompareVisitIndices([])}
											className="text-xs font-semibold text-primary hover:underline px-2.5 py-1 rounded-md hover:bg-primary/10 transition-colors"
										>
											Clear Comparison (Single Visit)
										</button>
									)}
									<button
										type="button"
										onClick={() => {
											setIsCompareMode(false);
											setCompareVisitIndices([]);
										}}
										className="text-xs font-semibold text-muted-foreground hover:text-foreground px-2.5 py-1 rounded-md hover:bg-muted/60 transition-colors border border-border/60"
									>
										Exit Compare Mode
									</button>
								</div>
							</div>
						)}
					</div>

					{/* ========================================================================= */}
					{/* VISIT CLINICAL RECORDS (COLLAPSIBLE LIST VIEW WITH COMPARE SUPPORT)       */}
					{/* ========================================================================= */}
					{(() => {
						const hasMeaningfulValue = (val: string) => {
							const trimmed = (val || "").trim();
							return Boolean(trimmed && trimmed !== "—" && trimmed !== "-" && trimmed !== "0");
						};

						const renderComparisonRow = (
							rowKey: string,
							label: string,
							valuesByVisit: Array<{ idx: number; value: string }>,
							badge?: React.ReactNode
						) => {
							const nonEmptyValues = valuesByVisit.filter((v) => hasMeaningfulValue(v.value));
							if (nonEmptyValues.length === 0) return null;

							const hasChanged = nonEmptyValues.some(
								(v, i) => i > 0 && v.value.trim() !== nonEmptyValues[i - 1].value.trim()
							);

							return (
								<div
									key={rowKey}
									className="flex flex-col sm:flex-row sm:items-start justify-between gap-2 sm:gap-4 py-2.5 px-3.5 rounded-xl text-xs transition-colors border bg-card hover:bg-muted/40 border-border/80 shadow-2xs"
								>
									<div className="flex items-center gap-2 min-w-[150px] sm:w-[170px] lg:w-[190px] 2xl:w-[210px] shrink-0 pt-0.5">
										<span className="w-2 h-2 rounded-full shrink-0 bg-primary/70" />
										<span className="font-semibold text-foreground break-words leading-tight">{label}</span>
										{badge}
									</div>
									<div className="flex flex-wrap items-center gap-x-2 gap-y-1 flex-1 min-w-0 justify-start">
										{nonEmptyValues.map((v, i) => {
											const isAnchor = v.idx === inspectorVisitIndex;
											const isLast = i === nonEmptyValues.length - 1;
											return (
												<React.Fragment key={v.idx}>
													{i > 0 && (
														<ArrowRight className="w-3.5 h-3.5 text-muted-foreground/40 shrink-0 self-center" />
													)}
													<div className="flex items-baseline gap-1 text-xs min-w-0 flex-wrap">
														<span
															className={`text-xs font-bold uppercase tracking-wider shrink-0 ${
																isAnchor ? "text-primary font-extrabold" : "text-muted-foreground/60"
															}`}
														>
															{formatShortVisitLabel(v.idx)}:
														</span>
														<span
															className={`break-words leading-snug ${
																isLast || isAnchor ? "font-semibold text-foreground" : "font-medium text-foreground/80"
															}`}
														>
															{v.value}
														</span>
													</div>
												</React.Fragment>
											);
										})}
										{hasChanged && (
											<span className="inline-flex items-center px-2 py-0.5 text-xs font-bold rounded uppercase tracking-wider bg-primary/10 text-primary border border-primary/30 shrink-0 self-center shadow-2xs">
												Changed
											</span>
										)}
									</div>
								</div>
							);
						};

						const renderCollapsibleHeader = (
							sectionKey: string,
							icon: React.ReactNode,
							title: string,
							rightMeta?: React.ReactNode
						) => {
							const isExpanded = expandedSections[sectionKey] ?? true;
							return (
								<button
									type="button"
									onClick={() => toggleSection(sectionKey)}
									aria-expanded={isExpanded}
									data-no-hover
									className="w-full flex items-center justify-between text-left group gap-2 px-1 pb-1.5 border-b border-border/50 bg-transparent hover:bg-transparent"
								>
									<div className="flex items-center gap-2 min-w-0">
										{icon}
										<span className="text-xs font-bold text-muted-foreground uppercase tracking-wider truncate">
											{title}
										</span>
									</div>
									<div className="flex items-center gap-2 shrink-0">
										{rightMeta}
										<span className="text-muted-foreground group-hover:text-foreground transition-colors">
											{isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
										</span>
									</div>
								</button>
							);
						};

						// Precompute data for Diagnosis, Medications, Procedures, Other Data (for both single & compare)
						const diagnosisRows = isComparing
							? (["re", "le", "be"] as const)
									.filter((lat) => {
										if (progressionEye === "RE" && lat === "le") return false;
										if (progressionEye === "LE" && lat === "re") return false;
										return comparedVisitIndices.some((idx) => getVisitDiagnoses(visits[idx])[lat].length > 0);
									})
									.map((lat) => ({
										lat,
										label: lat === "re" ? "Right Eye (RE)" : lat === "le" ? "Left Eye (LE)" : "Bilateral (BE)",
										values: comparedVisitIndices.map((idx) => {
											const list = getVisitDiagnoses(visits[idx])[lat];
											return { idx, value: list.length > 0 ? list.join(", ") : "—" };
										}),
									}))
							: (["re", "le", "be"] as const)
									.filter((lat) => {
										if (progressionEye === "RE" && lat === "le") return false;
										if (progressionEye === "LE" && lat === "re") return false;
										return inspectedDiagnoses[lat].length > 0;
									})
									.map((lat) => ({
										lat,
										label: lat === "re" ? "Right Eye (RE)" : lat === "le" ? "Left Eye (LE)" : "Bilateral (BE)",
										list: inspectedDiagnoses[lat],
									}));

						const comparedMedValues = isComparing
							? comparedVisitIndices.map((idx) => {
									const meds = getVisitMedications(visits[idx]).filter(
										(m: { eye: string; }) => progressionEye === "BE" || m.eye === "BE" || m.eye === progressionEye
									);
									return {
										idx,
										value:
											meds.length > 0
												? meds.map((m: { name: any; frequency: any; eye: any; }) => `${m.name}${m.frequency ? ` (${m.frequency})` : ""} [${m.eye}]`).join(", ")
												: "—",
									};
							  })
							: [];
						const hasAnyComparedMeds = comparedMedValues.some((v) => hasMeaningfulValue(v.value));

						const visibleInspectedMeds = inspectedMedications.filter(
							(m: any) => progressionEye === "BE" || m.eye === "BE" || m.eye === progressionEye
						);

						const comparedProcValues = isComparing
							? comparedVisitIndices.map((idx) => {
									const procs = getVisitProcedures(visits[idx]).filter(
										(p) => progressionEye === "BE" || p.eye === "BE" || p.eye === progressionEye
									);
									return {
										idx,
										value:
											procs.length > 0
												? procs.map((p) => `${p.name} [${p.eye}]`).join(", ")
												: "—",
									};
							  })
							: [];
						const hasAnyComparedProcs = comparedProcValues.some((v) => hasMeaningfulValue(v.value));

						const visibleInspectedProcs = inspectedProcedures.filter(
							(p) => progressionEye === "BE" || p.eye === "BE" || p.eye === progressionEye
						);

						const allOtherFieldIds = isComparing
							? Array.from(
									new Set(
										comparedVisitIndices.flatMap((idx) =>
											getVisitOtherItems(visits[idx]).map((item) => item.id)
										)
									)
							  )
							: [];

						const comparisonHeaderLabel = comparedVisitIndices
							.map((idx) => formatShortVisitLabel(idx))
							.join(" ➔ ");

						return (
							<>
								{/* Visit Clinical Records (Collapsible List Sections) */}
								<div className="rounded-xl border border-border bg-card shadow-xs overflow-hidden">
									<div className="px-4 py-2.5 bg-slate-50/80 dark:bg-slate-900/60 border-b border-border flex flex-wrap items-center justify-between gap-3">
										<div className="flex items-center gap-2.5 min-w-0">
											<div className="w-8 h-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
												<FileText className="w-4 h-4" />
											</div>
											<div className="flex items-center gap-2 flex-wrap min-w-0">
												<span className="text-xs font-bold text-foreground whitespace-nowrap">
													Visit Clinical Records
												</span>
												<span className="inline-flex flex-wrap items-center gap-1.5">
													<span className="text-xs px-2.5 py-1 rounded-full font-bold bg-primary text-primary-foreground shadow-xs">
														{isComparing ? `Comparing ${comparedVisitIndices.length} Visits` : `Viewing Visit #${inspectorVisitIndex + 1}`}
													</span>
													<span className="text-xs px-2.5 py-1 rounded-full font-bold bg-primary/10 text-primary border border-primary/40">
														{isComparing
															? comparisonHeaderLabel
															: inspectedVisit
																? formatVisitDate(inspectedVisit.d)
																: ""}
													</span>
												</span>
											</div>
										</div>
									</div>

									<div className="p-4 sm:p-5 space-y-5">
										{/* 1. DIAGNOSIS */}
										<div className="space-y-2">
											{renderCollapsibleHeader(
												"diagnosis",
												<Activity className="w-3.5 h-3.5 text-primary shrink-0" />,
												`Diagnosis${!isComparing && inspectedDiagnoses.totalCount > 0 ? ` (${inspectedDiagnoses.totalCount})` : ""}`,
												<span className="text-xs text-muted-foreground/70 font-normal">
													{isComparing ? comparisonHeaderLabel : `Visit ${inspectorVisitIndex + 1}`}
												</span>
											)}
											{(expandedSections.diagnosis ?? true) && (
												<div className="space-y-2">
													{diagnosisRows.length > 0 ? (
														isComparing
															? diagnosisRows.map((row: any) =>
																	renderComparisonRow(`diag-${row.lat}`, row.label, row.values)
															  )
															: diagnosisRows.map((row: any) => {
																	const latKey = row.lat.toUpperCase() as "RE" | "LE" | "BE";
																	const latStyle = getLateralityStyles(latKey);
																	return (
																		<div
																			key={row.lat}
																			className="flex flex-col sm:flex-row sm:items-start justify-between gap-2 sm:gap-4 py-2.5 px-3.5 rounded-xl text-xs border bg-card hover:bg-muted/40 border-border/80 shadow-2xs"
																		>
																			<div className="flex items-center gap-2 min-w-[150px] sm:w-[170px] lg:w-[190px] 2xl:w-[210px] shrink-0 pt-0.5">
																				<span className={`w-2 h-2 rounded-full shrink-0 ${latStyle.dot}`} />
																				<span className="font-semibold text-foreground">{row.label}</span>
																			</div>
																			<div className="flex flex-wrap items-center gap-1.5 flex-1 min-w-0">
																				{row.list.map((d: string, i: number) => (
																					<span
																						key={i}
																						className="font-semibold text-foreground break-words leading-snug"
																					>
																						{i > 0 && <span className="text-muted-foreground mr-1.5">•</span>}
																						{d}
																					</span>
																				))}
																			</div>
																		</div>
																	);
															  })
													) : (
														<p className="text-xs text-muted-foreground/75 italic px-1 py-1">
															No ocular diagnoses recorded.
														</p>
													)}
												</div>
											)}
										</div>

										{/* 2. MEDICATIONS */}
										<div className="space-y-2">
											{renderCollapsibleHeader(
												"medications",
												<Pill className="w-3.5 h-3.5 text-primary shrink-0" />,
												`Medications${!isComparing && visibleInspectedMeds.length > 0 ? ` (${visibleInspectedMeds.length})` : ""}`,
												<span className="text-xs text-muted-foreground/70 font-normal">
													{isComparing ? comparisonHeaderLabel : `Visit ${inspectorVisitIndex + 1}`}
												</span>
											)}
											{(expandedSections.medications ?? true) && (
												<div className="space-y-2">
													{isComparing ? (
														hasAnyComparedMeds ? (
															renderComparisonRow("meds-all", "Prescribed Rx", comparedMedValues)
														) : (
															<p className="text-xs text-muted-foreground/75 italic px-1 py-1">
																No medications recorded in compared visits.
															</p>
														)
													) : visibleInspectedMeds.length > 0 ? (
														visibleInspectedMeds.map((med: any, i: number) => {
															const lat = getLateralityStyles(med.eye);
															return (
																<div
																	key={i}
																	className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-4 py-2.5 px-3.5 rounded-xl text-xs border bg-card hover:bg-muted/40 border-border/80 shadow-2xs"
																>
																	<div className="flex items-center gap-2 min-w-[150px] sm:w-[170px] lg:w-[190px] 2xl:w-[210px] shrink-0">
																		<span className={`w-2 h-2 rounded-full shrink-0 ${lat.dot}`} />
																		<Badge variant="outline" className={`text-[10px] font-bold px-2 py-0.5 border ${lat.badge}`}>
																			{med.eye}
																		</Badge>
																	</div>
																	<div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 flex-1 min-w-0">
																		<span className="font-semibold text-foreground break-words">{med.name}</span>
																		{med.frequency && (
																			<span className="text-muted-foreground font-medium">• {med.frequency}</span>
																		)}
																		{med.dosage && (
																			<span className="text-muted-foreground">• {med.dosage}</span>
																		)}
																	</div>
																</div>
															);
														})
													) : (
														<p className="text-xs text-muted-foreground/75 italic px-1 py-1">
															No medications prescribed on this visit.
														</p>
													)}
												</div>
											)}
										</div>

										{/* 3. PROCEDURES */}
										<div className="space-y-2">
											{renderCollapsibleHeader(
												"procedures",
												<Zap className="w-3.5 h-3.5 text-primary shrink-0" />,
												`Procedures${!isComparing && visibleInspectedProcs.length > 0 ? ` (${visibleInspectedProcs.length})` : ""}`,
												<span className="text-xs text-muted-foreground/70 font-normal">
													{isComparing ? comparisonHeaderLabel : `Visit ${inspectorVisitIndex + 1}`}
												</span>
											)}
											{(expandedSections.procedures ?? true) && (
												<div className="space-y-2">
													{isComparing ? (
														hasAnyComparedProcs ? (
															renderComparisonRow("procs-all", "Interventions", comparedProcValues)
														) : (
															<p className="text-xs text-muted-foreground/75 italic px-1 py-1">
																No procedures recorded in compared visits.
															</p>
														)
													) : visibleInspectedProcs.length > 0 ? (
														visibleInspectedProcs.map((proc, i) => {
															const lat = getLateralityStyles(proc.eye);
															return (
																<div
																	key={i}
																	className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-4 py-2.5 px-3.5 rounded-xl text-xs border bg-card hover:bg-muted/40 border-border/80 shadow-2xs"
																>
																	<div className="flex items-center gap-2 min-w-[150px] sm:w-[170px] lg:w-[190px] 2xl:w-[210px] shrink-0">
																		<span className={`w-2 h-2 rounded-full shrink-0 ${lat.dot}`} />
																		<span className="font-semibold text-foreground">{proc.type}</span>
																		<Badge variant="outline" className={`text-[10px] font-bold px-1.5 py-0.2 border ${lat.badge}`}>
																			{proc.eye}
																		</Badge>
																	</div>
																	<div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 flex-1 min-w-0">
																		<span className="font-semibold text-foreground break-words">{proc.name}</span>
																		{proc.details && (
																			<span className="text-muted-foreground">• {proc.details}</span>
																		)}
																	</div>
																</div>
															);
														})
													) : (
														<p className="text-xs text-muted-foreground/75 italic px-1 py-1">
															No procedures, surgeries, or lasers recorded on this visit.
														</p>
													)}
												</div>
											)}
										</div>

										{/* 4. OTHER DATA */}
										<div className="space-y-2">
											{renderCollapsibleHeader(
												"other",
												<Layers className="w-3.5 h-3.5 text-primary shrink-0" />,
												"Other Data",
												<span className="text-xs text-muted-foreground/70 font-normal">
													{isComparing ? comparisonHeaderLabel : `Visit ${inspectorVisitIndex + 1}`}
												</span>
											)}
											{(expandedSections.other ?? true) && (
												<div className="space-y-2">
													{isComparing ? (
														allOtherFieldIds.length > 0 ? (
															allOtherFieldIds.map((fieldId) => {
																const firstFound = comparedVisitIndices
																	.map((idx) => getVisitOtherItems(visits[idx]).find((it) => it.id === fieldId))
																	.find(Boolean);
																const label = firstFound?.label || fieldId;
																const values = comparedVisitIndices.map((idx) => {
																	const match = getVisitOtherItems(visits[idx]).find((it) => it.id === fieldId);
																	return { idx, value: match?.value || "—" };
																});
																return renderComparisonRow(`other-${fieldId}`, label, values);
															})
														) : (
															<p className="text-xs text-muted-foreground/75 italic px-1 py-1">
																No additional clinical notes recorded in compared visits.
															</p>
														)
													) : inspectedOtherItems.length > 0 ? (
														inspectedOtherItems.map((item) => (
															<div
																key={item.id}
																className="flex flex-col sm:flex-row sm:items-start justify-between gap-2 sm:gap-4 py-2.5 px-3.5 rounded-xl text-xs border bg-card hover:bg-muted/40 border-border/80 shadow-2xs"
															>
																<div className="flex items-center gap-2 min-w-[150px] sm:w-[170px] lg:w-[190px] 2xl:w-[210px] shrink-0 pt-0.5">
																	<span className="w-2 h-2 rounded-full shrink-0 bg-primary/70" />
																	<span className="font-semibold text-foreground">{item.label}</span>
																</div>
																<div className="flex-1 min-w-0 font-semibold text-foreground break-words leading-snug">
																	{item.value}
																</div>
															</div>
														))
													) : (
														<p className="text-xs text-muted-foreground/75 italic px-1 py-1">
															No additional clinical opinion, advice, or remarks documented on this visit.
														</p>
													)}
												</div>
											)}
										</div>
									</div>
								</div>

								{/* Main Bilateral Progression Board (Side-by-Side RE & LE Anterior & Posterior Segments) */}
								<div className={`grid gap-3 sm:gap-4 ${progressionEye === "BE" ? "grid-cols-1 xl:grid-cols-2" : "grid-cols-1"}`}>
									{(["RE", "LE"] as const)
										.filter((eye) => (eye === "RE" ? progressionEye !== "LE" : progressionEye !== "RE"))
										.map((eye) => {
											const isRE = eye === "RE";
											const comparisonShortTitle = comparedVisitIndices.map((idx) => `V${idx + 1}`).join(" ➔ ");
											const comparisonHeaderDates = comparedVisitIndices
												.map((idx) => `${formatShortVisitLabel(idx)} (${visits[idx] ? formatVisitDate(visits[idx].d) : ""})`)
												.join(" ➔ ");
											const comparisonCategoryLabel = comparedVisitIndices
												.map((idx) => formatShortVisitLabel(idx))
												.join(" ➔ ");

											return (
												<div key={eye} className="rounded-xl border border-border/80 bg-card overflow-hidden shadow-xs">
													<div className="px-3.5 py-2.5 bg-muted/40 border-b border-border/70 flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
														<div className="flex items-center gap-2 min-w-0">
															<span className="text-xs font-bold text-foreground uppercase tracking-wider flex items-center gap-1.5 leading-snug">
																<Circle className={`w-2 h-2 shrink-0 ${isRE ? "fill-primary text-primary" : "fill-muted-foreground/60 text-muted-foreground/60"}`} />
																<span>
																	{isRE ? "Right Eye (RE)" : "Left Eye (LE)"} — {isComparing
																		? `${comparisonShortTitle} Comparison`
																		: `Visit ${inspectorVisitIndex + 1} Findings`}
																</span>
															</span>
														</div>
														<span className={`text-xs font-bold ${isComparing ? "text-muted-foreground break-words" : "whitespace-nowrap shrink-0 px-2.5 py-1 rounded-md bg-primary text-primary-foreground shadow-xs"}`}>
															{isComparing
																? comparisonHeaderDates
																: `Visit ${inspectorVisitIndex + 1} (${inspectedVisit ? formatVisitDate(inspectedVisit.d) : ""})`}
														</span>
													</div>

													<div className="p-4 sm:p-5 space-y-5">
														{anatomicalLayers.map((cat, cIdx) => {
															const sectionKey = `${eye}-${cat.category}`;
															const isExpanded = expandedSections[sectionKey] ?? true;

															const visibleItems = cat.items.filter((item: any) => {
																const struct = structuresAnalysis.dataByStructure[item.id];
																const timeline = struct?.timeline || [];
																if (isComparing) {
																	return comparedVisitIndices.some((idx) => {
																		const entry = timeline[idx];
																		const val = (isRE ? entry?.reVal : entry?.leVal) || "";
																		return hasMeaningfulValue(val);
																	});
																}
																const inspectedEntry = timeline[inspectorVisitIndex] || timeline[timeline.length - 1];
																const inspectedVal = (isRE ? inspectedEntry?.reVal : inspectedEntry?.leVal) || "";
																return hasMeaningfulValue(inspectedVal);
															});

															return (
																<div key={cIdx} className="space-y-2">
																	{renderCollapsibleHeader(
																		sectionKey,
																		null,
																		cat.category,
																		<span className="text-xs text-muted-foreground/70 font-normal">
																			{isComparing
																				? comparisonCategoryLabel
																				: `Visit ${inspectorVisitIndex + 1} Exam`}
																		</span>
																	)}
																	{isExpanded && (
																		<div className="space-y-2">
																			{visibleItems.length > 0 ? (
																				visibleItems.map((item: any) => {
																					const struct = structuresAnalysis.dataByStructure[item.id];
																					const timeline = struct?.timeline || [];

																					const inspectedEntry = timeline[inspectorVisitIndex] || timeline[timeline.length - 1];
																					const inspectedVal = (isRE ? inspectedEntry?.reVal : inspectedEntry?.leVal) || "";
																					const inspectedEval = (isRE ? inspectedEntry?.evalRe : inspectedEntry?.evalLe) || evaluateFindingSeverity(inspectedVal);

																					const comparedItems = isComparing
																						? comparedVisitIndices
																							.map((idx) => {
																								const entry = timeline[idx];
																								const val = (isRE ? entry?.reVal : entry?.leVal) || "";
																								const evalResult = (isRE ? entry?.evalRe : entry?.evalLe) || evaluateFindingSeverity(val);
																								return { idx, val, eval: evalResult };
																							})
																							.filter((c) => hasMeaningfulValue(c.val))
																						: [];

																					const latestComparedEval = comparedItems[comparedItems.length - 1]?.eval ?? inspectedEval;
																					const activeEval = isComparing
																						? ([...comparedItems].reverse().find((c) => c.eval.severity === "pathology")?.eval
																							?? [...comparedItems].reverse().find((c) => c.eval.severity === "watch")?.eval
																							?? latestComparedEval)
																						: inspectedEval;

																					const hasChanged = isComparing && comparedItems.some(
																						(c, i) => i > 0 && isMeaningfulChange(c.val, comparedItems[i - 1].val)
																					);

																					return (
																						<div
																							key={item.id}
																							className={`flex flex-col sm:flex-row sm:items-start justify-between gap-2 sm:gap-4 py-2.5 px-3.5 rounded-xl text-xs transition-colors border ${activeEval.severity === "pathology" || activeEval.severity === "watch"
																								? "bg-[#dc3545]/[0.06] border-[#dc3545]/40 shadow-2xs"
																								: "bg-card hover:bg-muted/40 border-border/80 shadow-2xs"
																								}`}
																						>
																							{/* Structure Label with Severity Dot */}
																							<div className="flex items-center gap-2 min-w-[150px] sm:w-[170px] lg:w-[190px] 2xl:w-[210px] shrink-0 pt-0.5">
																								<span className={`w-2 h-2 rounded-full shrink-0 ${activeEval.severity === "pathology" || activeEval.severity === "watch" ? "bg-[#dc3545]" : activeEval.dotClass}`} />
																								<span className="font-semibold text-foreground break-words leading-tight">{item.label}</span>
																							</div>

																							{/* Progression / Comparison Values */}
																							<div className="flex flex-wrap items-center gap-x-2 gap-y-1 flex-1 min-w-0 justify-start">
																								{isComparing ? (
																									<>
																										{comparedItems.map((c, i) => {
																											const isAnchor = c.idx === inspectorVisitIndex;
																											const isLast = i === comparedItems.length - 1;
																											const isAlert = c.eval.severity === "pathology" || c.eval.severity === "watch";

																											return (
																												<React.Fragment key={c.idx}>
																													{i > 0 && (
																														<ArrowRight className="w-3.5 h-3.5 text-muted-foreground/40 shrink-0 self-center" />
																													)}
																													<div className="flex items-baseline gap-1 text-xs min-w-0 flex-wrap">
																														<span className={`text-xs font-bold uppercase tracking-wider shrink-0 ${isAnchor
																															? "text-primary font-extrabold"
																															: "text-muted-foreground/60"
																															}`}>
																															{formatShortVisitLabel(c.idx)}:
																														</span>
																														<span
																															className={`break-words leading-snug ${isLast || isAnchor ? "font-semibold" : "font-medium"} ${isAlert
																																? "text-[#dc3545]"
																																: isLast || isAnchor
																																	? "text-foreground"
																																	: "text-foreground/80"
																																}`}
																															title={c.val}
																														>
																															{c.val}
																														</span>
																													</div>
																												</React.Fragment>
																											);
																										})}

																										{/* Changed Badge */}
																										{hasChanged && (
																											<span className="inline-flex items-center px-2 py-0.5 text-xs font-bold rounded uppercase tracking-wider bg-primary/10 text-primary border border-primary/30 shrink-0 self-center shadow-2xs">
																												Changed
																											</span>
																										)}
																									</>
																								) : (
																									/* Single Visit Mode (no comparison active) */
																									<div className="flex items-baseline gap-1.5 text-xs min-w-0 flex-wrap">
																										<span
																											className={`font-semibold break-words leading-snug ${inspectedEval.severity === "pathology" || inspectedEval.severity === "watch"
																												? "text-[#dc3545]"
																												: "text-foreground"
																												}`}
																											title={inspectedVal}
																										>
																											{inspectedVal}
																										</span>
																									</div>
																								)}
																							</div>
																						</div>
																					);
																				})
																			) : (
																				<p className="text-xs text-muted-foreground/75 italic px-1 py-1">
																					No {cat.category.toLowerCase()} findings recorded.
																				</p>
																			)}
																		</div>
																	)}
																</div>
															);
														})}
													</div>
												</div>
											);
										})}
								</div>
							</>
						);
					})()}


				</div>
			)}

			{/* ========================================================================= */}
			{/* MODE 3: PATHOLOGY & FINDINGS MATRIX (PROBLEM-ORIENTED TRIAGE)             */}
			{/* ========================================================================= */}
			{activeMode === "pathologyMatrix" && (
				<div className="p-3.5 space-y-3">
					<div className="text-xs text-muted-foreground">
						Problem-oriented clinical breakdown categorizing active pathologies, post-operative conditions, and normal structures.
					</div>

					<div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
						{/* 1. Active Pathologies */}
						<div className="rounded-xl border border-border/80 bg-card overflow-hidden shadow-xs">
							<div className="px-3.5 py-2.5 bg-muted/40 border-b border-border/70 flex items-center justify-between">
								<div className="flex items-center gap-1.5">
									<AlertTriangle className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
									<span className="text-xs font-bold text-foreground">
										Active Pathologies ({pathologyOverview.activeAbnormalities.length})
									</span>
								</div>
							</div>
							<div className="p-2.5 space-y-2 max-h-[320px] overflow-y-auto box-scroll">
								{pathologyOverview.activeAbnormalities.length > 0 ? (
									pathologyOverview.activeAbnormalities.map((item, idx) => (
										<div key={idx} className="p-2.5 rounded-lg bg-card border border-border/80 space-y-1">
											<div className="flex items-center justify-between text-xs">
												<span className="font-bold text-foreground">{item.structure}</span>
												<Badge variant="outline" className="text-[10px] font-bold bg-muted/40 text-foreground border-border/80">
													{item.eye}
												</Badge>
											</div>
											<div className="text-xs font-semibold text-indigo-800 dark:text-indigo-300 break-words leading-snug">
												{item.finding}
											</div>
										</div>
									))
								) : (
									<div className="text-xs text-muted-foreground italic p-3 text-center">
										No active acute pathologies recorded.
									</div>
								)}
							</div>
						</div>

						{/* 2. Monitored / Post-Op */}
						<div className="rounded-xl border border-border/80 bg-card overflow-hidden shadow-xs">
							<div className="px-3.5 py-2.5 bg-muted/40 border-b border-border/70 flex items-center justify-between">
								<div className="flex items-center gap-1.5">
									<Eye className="w-4 h-4 text-amber-600 dark:text-amber-400" />
									<span className="text-xs font-bold text-foreground">
										Monitored / Post-Op ({pathologyOverview.monitoredFindings.length})
									</span>
								</div>
							</div>
							<div className="p-2.5 space-y-2 max-h-[320px] overflow-y-auto box-scroll">
								{pathologyOverview.monitoredFindings.length > 0 ? (
									pathologyOverview.monitoredFindings.map((item, idx) => (
										<div key={idx} className="p-2.5 rounded-lg bg-card border border-border/80 space-y-1">
											<div className="flex items-center justify-between text-xs">
												<span className="font-bold text-foreground">{item.structure}</span>
												<Badge variant="outline" className="text-[10px] font-bold bg-muted/40 text-foreground border-border/80">
													{item.eye}
												</Badge>
											</div>
											<div className="text-xs font-bold text-amber-800 dark:text-amber-300 break-words leading-snug">
												{item.finding}
											</div>
										</div>
									))
								) : (
									<div className="text-xs text-muted-foreground italic p-3 text-center">
										No post-operative/monitored features recorded.
									</div>
								)}
							</div>
						</div>

						{/* 3. Normal / Quiet Structures */}
						<div className="rounded-xl border border-border/80 bg-card overflow-hidden shadow-xs">
							<div className="px-3.5 py-2.5 bg-muted/40 border-b border-border/70 flex items-center justify-between">
								<div className="flex items-center gap-1.5">
									<CheckCircle2 className="w-4 h-4 text-primary" />
									<span className="text-xs font-bold text-foreground">
										Unremarkable Structures ({pathologyOverview.normalStructures.length})
									</span>
								</div>
							</div>
							<div className="p-2.5 space-y-1.5 max-h-[320px] overflow-y-auto box-scroll">
								{pathologyOverview.normalStructures.length > 0 ? (
									pathologyOverview.normalStructures.map((item, idx) => (
										<div key={idx} className="flex items-center justify-between p-2 rounded-lg bg-muted/40 text-xs">
											<span className="text-foreground font-semibold">{item.structure}</span>
											<span className="text-[11px] text-muted-foreground font-semibold">
												Bilateral Normal
											</span>
										</div>
									))
								) : (
									<div className="text-xs text-muted-foreground italic p-3 text-center">
										All structures examined have findings.
									</div>
								)}
							</div>
						</div>
					</div>
				</div>
			)}

			{/* ========================================================================= */}
			{/* MODE 4: LEGACY GANTT MODAL CARDS                                          */}
			{/* ========================================================================= */}
			{activeMode === "legacyGantt" && (
				<div className="p-3.5 space-y-3">
					<div className="text-xs text-muted-foreground">
						Legacy modal dialog cards containing chronological Gantt timeline graphs for each observation category.
					</div>

					<div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
						{computedData.diagnosisData.length > 0 && (
							<ObservationCard
								title="Diagnoses"
								summary={`${computedData.diagnosisData.length} records`}
								icon={Activity}
								badgeCount={computedData.diagnosisData.length}
							>
								<GanttChart
									data={computedData.diagnosisData}
									title="Diagnoses"
								/>
							</ObservationCard>
						)}

						{computedData.medicationsData.length > 0 && (
							<ObservationCard
								title="Medications"
								summary={`${computedData.medicationsData.length} records`}
								icon={Pill}
								badgeCount={computedData.medicationsData.length}
							>
								<GanttChart
									data={computedData.medicationsData}
									title="Medications"
								/>
							</ObservationCard>
						)}

						{computedData.lensData.length > 0 && (
							<ObservationCard
								title="Lens"
								summary={`${computedData.lensData.length} records`}
								icon={Eye}
								badgeCount={computedData.lensData.length}
							>
								<GanttChart data={computedData.lensData} title="Lens" />
							</ObservationCard>
						)}

						{computedData.maculaFovealReflexData.length > 0 && (
							<ObservationCard
								title="Macula / Foveal Reflex"
								summary={`${computedData.maculaFovealReflexData.length} records`}
								icon={ScanLine}
								badgeCount={computedData.maculaFovealReflexData.length}
							>
								<GanttChart data={computedData.maculaFovealReflexData} title="Macula Foveal Reflex" />
							</ObservationCard>
						)}

						{computedData.backgroundRetinaData.length > 0 && (
							<ObservationCard
								title="Background Retina"
								summary={`${computedData.backgroundRetinaData.length} records`}
								icon={Layers}
								badgeCount={computedData.backgroundRetinaData.length}
							>
								<GanttChart data={computedData.backgroundRetinaData} title="Background Retina" />
							</ObservationCard>
						)}

						{computedData.anteriorChamberData.length > 0 && (
							<ObservationCard
								title="Anterior Chamber"
								summary={`${computedData.anteriorChamberData.length} records`}
								icon={Eye}
								badgeCount={computedData.anteriorChamberData.length}
							>
								<GanttChart data={computedData.anteriorChamberData} title="Anterior Chamber" />
							</ObservationCard>
						)}
					</div>
				</div>
			)}
		</div>
	);
}
