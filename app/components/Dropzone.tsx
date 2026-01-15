'use client';

import { UploadCloud, File, Ghost } from 'lucide-react';
import { useCallback, useState, useRef } from 'react';
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

interface DropzoneProps {
  onFileSelect: (file: File) => void;
  useNativePicker?: boolean;
  onNativeClick?: () => void;
}

export default function Dropzone({ onFileSelect, useNativePicker, onNativeClick }: DropzoneProps) {
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  }, []);

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setIsDragging(false);
      const files = Array.from(e.dataTransfer.files);
      if (files.length > 0) {
        onFileSelect(files[0]);
      }
    },
    [onFileSelect]
  );

  const handleFileInput = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const files = e.target.files;
      if (files && files.length > 0) {
        onFileSelect(files[0]);
      }
    },
    [onFileSelect]
  );

  const handleClick = () => {
    if (useNativePicker && onNativeClick) {
      onNativeClick();
    } else {
      fileInputRef.current?.click();
    }
  };

  return (
    <div
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      onClick={handleClick}
      className={cn(
        "cursor-pointer group relative h-full w-full min-h-[400px] rounded-3xl border-2 border-dashed transition-all duration-300 overflow-hidden",
        isDragging
          ? "border-[var(--primary)] bg-[var(--primary)]/5"
          : "border-[var(--border-subtle)] hover:border-[var(--text-primary)] hover:bg-[var(--accent)]"
      )}
    >
        <input
          ref={fileInputRef}
          type="file"
          className="hidden"
          accept=".json,.zip,.html"
          onChange={handleFileInput}
        />
        
        <div className="absolute inset-0 flex flex-col items-center justify-center p-8 text-center gap-8">
            <div className={cn(
                "w-24 h-24 rounded-2xl flex items-center justify-center transition-all duration-300 border-2",
                isDragging 
                    ? "bg-[var(--primary)] border-[var(--primary)] text-black rotate-12 scale-110 shadow-lg" 
                    : "bg-[var(--bg-card)] border-[var(--border-subtle)] text-[var(--text-secondary)] group-hover:scale-105 group-hover:border-[var(--text-primary)] group-hover:text-[var(--text-primary)]"
            )}>
                {isDragging ? (
                    <Ghost className="w-12 h-12 animate-bounce fill-black" />
                ) : (
                    <UploadCloud className="w-12 h-12" />
                )}
            </div>

            <div className="space-y-2 max-w-sm">
                <h3 className="text-2xl font-bold tracking-tight">
                    {isDragging ? "drop it like it's hot!" : "drag & drop memories"}
                </h3>
                <p className="text-[var(--text-secondary)]">
                    upload your <code className="text-[var(--text-primary)] font-mono text-xs bg-[var(--border-subtle)] px-1 py-0.5 rounded">memories_history.json</code> or <code className="text-[var(--text-primary)] font-mono text-xs bg-[var(--border-subtle)] px-1 py-0.5 rounded">zip</code> file here.
                </p>
            </div>

            <Button variant="outline" className="pointer-events-none mt-4 font-bold hover:bg-transparent">
                <File className="w-4 h-4 mr-2" />
                select file
            </Button>
        </div>

        {/* Decorative corner accents */}
        <div className="absolute top-0 left-0 w-8 h-8 border-t-2 border-l-2 border-[var(--text-primary)] rounded-tl-2xl opacity-0 group-hover:opacity-100 transition-opacity m-4" />
        <div className="absolute top-0 right-0 w-8 h-8 border-t-2 border-r-2 border-[var(--text-primary)] rounded-tr-2xl opacity-0 group-hover:opacity-100 transition-opacity m-4" />
        <div className="absolute bottom-0 left-0 w-8 h-8 border-b-2 border-l-2 border-[var(--text-primary)] rounded-bl-2xl opacity-0 group-hover:opacity-100 transition-opacity m-4" />
        <div className="absolute bottom-0 right-0 w-8 h-8 border-b-2 border-r-2 border-[var(--text-primary)] rounded-br-2xl opacity-0 group-hover:opacity-100 transition-opacity m-4" />
    </div>
  );
}
