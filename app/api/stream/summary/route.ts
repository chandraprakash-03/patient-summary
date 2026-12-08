import { NextRequest, NextResponse } from "next/server";

const SUMMARY_STREAM_BASE_URL =
	process.env.SUMMARY_STREAM_API_URL || "";

export const dynamic = "force-dynamic";

// GET /api/stream/summary?uid=... - Proxy SSE clinical summary stream
export async function GET(request: NextRequest) {
	const uid = request.nextUrl.searchParams.get("uid")?.trim();

	if (!uid) {
		return NextResponse.json(
			{ success: false, error: "Missing uid parameter" },
			{ status: 400 }
		);
	}

	const upstreamUrl = `${SUMMARY_STREAM_BASE_URL}/api/stream/summary?uid=${encodeURIComponent(uid)}`;

	try {
		const upstreamResponse = await fetch(upstreamUrl, {
			method: "GET",
			headers: {
				Accept: "text/event-stream",
			},
			cache: "no-store",
			signal: request.signal,
		});

		if (!upstreamResponse.ok || !upstreamResponse.body) {
			return NextResponse.json(
				{
					success: false,
					error: `Upstream summary stream failed with status ${upstreamResponse.status}`,
				},
				{ status: upstreamResponse.status || 502 }
			);
		}

		return new NextResponse(upstreamResponse.body, {
			status: 200,
			headers: {
				"Content-Type": "text/event-stream; charset=utf-8",
				"Cache-Control": "no-cache, no-transform",
				Connection: "keep-alive",
				"X-Accel-Buffering": "no",
			},
		});
	} catch (error) {
		if (request.signal.aborted) {
			return new NextResponse(null, { status: 499 });
		}
		console.error("Error proxying summary stream:", error);
		return NextResponse.json(
			{ success: false, error: "Failed to connect to summary stream" },
			{ status: 502 }
		);
	}
}
