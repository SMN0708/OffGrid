import { Suspense } from "react";
import ReplayScorecard from "@/components/ReplayScorecard";

interface ReportPageProps {
  params: Promise<{ id: string }>;
}

export default async function ReportPage({ params }: ReportPageProps) {
  const { id } = await params;

  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#F3EEFF] flex items-center justify-center font-mono text-sm text-[#24112B]">
          Loading SRE Incident Lab Report ({id})...
        </div>
      }
    >
      <ReplayScorecard reportId={id} />
    </Suspense>
  );
}
