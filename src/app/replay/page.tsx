import { Suspense } from "react";
import ReplayScorecard from "@/components/ReplayScorecard";
import { getLeaderboardAndHistoryAction } from "@/app/actions/reports";

export const dynamic = "force-dynamic";

export default async function ReplayPage() {
  const historyRes = await getLeaderboardAndHistoryAction();

  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#F3EEFF] flex items-center justify-center font-mono text-sm text-[#24112B]">
          Decoding OffGrid Decision Replay scorecard...
        </div>
      }
    >
      <ReplayScorecard initialHistoryData={historyRes} />
    </Suspense>
  );
}

