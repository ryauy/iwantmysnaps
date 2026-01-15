'use client';

import { Download, Package } from 'lucide-react';
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

interface DownloadCardProps {
  onDownload: () => void;
  isPreparing: boolean;
}

export default function DownloadCard({ onDownload, isPreparing }: DownloadCardProps) {
  return (
    <Card className="w-full h-full flex flex-col justify-center items-center bg-[var(--bg-card)] border-[var(--border-subtle)]">
      <CardContent className="flex flex-col items-center justify-center p-12 text-center space-y-8 max-w-md">
        
        <div className="relative">
            <div className="absolute inset-0 bg-[var(--primary)] blur-2xl opacity-20 rounded-full" />
            <div className="relative w-32 h-32 bg-[var(--primary)] rounded-full flex items-center justify-center border-4 border-[var(--bg-card)] shadow-xl">
                 <Package className="w-16 h-16 text-black" />
            </div>
        </div>
        
        <div className="space-y-4">
            <h2 className="text-3xl font-bold tracking-tight">ready for download</h2>
            <p className="text-[var(--text-secondary)]">
                your memories have been successfully processed. click below to download your archive.
            </p>
        </div>

        <Button
            onClick={onDownload}
            disabled={isPreparing}
            size="lg"
            className="w-full h-16 text-lg font-bold shadow-lg hover:shadow-xl transition-all"
        >
            {isPreparing ? (
            <>creating zip...</>
            ) : (
            <>
                <Download className="w-5 h-5 mr-3" />
                download archive
            </>
            )}
        </Button>
      </CardContent>
    </Card>
  );
}
