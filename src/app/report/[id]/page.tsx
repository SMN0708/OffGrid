import { Suspense } from "react";
import ReplayScorecard from "@/components/ReplayScorecard";
import {
  getIncidentRunByIdAction,
  getLeaderboardAndHistoryAction,
} from "@/app/actions/reports";

export const dynamic = "force-dynamic";

interface ReportPageProps {
  params: Promise<{ id: string }>;
}

export default async function ReportPage({ params }: ReportPageProps) {
  const { id } = await params;

  const [reportRes, historyRes] = await Promise.all([
    getIncidentRunByIdAction(id),
    getLeaderboardAndHistoryAction(id),
  ]);

  const initialReplay =
    reportRes.replay && historyRes.claimedHandle
      ? { ...reportRes.replay, candidateName: historyRes.claimedHandle }
      : reportRes.replay;

  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#F3EEFF] flex items-center justify-center font-mono text-sm text-[#24112B]">
          Loading SRE Incident Lab Report ({id})...
        </div>
      }
    >
      <ReplayScorecard
        reportId={id}
        initialReplay={initialReplay}
        initialNotFound={!initialReplay}
        initialHistoryData={historyRes}
      />
    </Suspense>
  );
}
